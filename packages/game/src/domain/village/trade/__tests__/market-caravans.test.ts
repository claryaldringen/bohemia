import { describe, expect, it } from 'vitest';
import { dayIndexOf, dateOfDayIndex } from '../../../calendar';
import type { TidingFact } from '../../../world/tidings';
import type { VillageEvent, VillageEventBody } from '../../core/inbox';
import { discoveryDayOf, knowsDiscovery } from '../../core/discoveries';
import { withMerchantCaravans } from '../../core/migrations';
import { advanceVillage } from '../../core/simulate';
import {
  CARAVANS,
  FOOD_NEED_KG_PER_YEAR,
  HONEY,
  HORSES,
  MARKET,
  MERCHANTS,
  WINE,
} from '../../rules';
import { defaultChurchDims } from '../../buildings/church-geometry';
import { smithBarsTargetKg } from '../../crafts/crafts';
import type {
  CaravanHandout,
  Church,
  MarketArrival,
  MarketVisitor,
  MerchantStop,
  TradeGoods,
  VillageState,
} from '../../types';
import { waxYearNeedKg } from '../../wares/candles';
import { newMarket } from '../coin-rate';
import { caravanPurse } from '../caravan-purse';
import { joinMarket, marketDay } from '../market';
import { initialPrice } from '../market-prices';
import { marketStance } from '../market-stance';
import { nextMerchantVisit } from '../merchant-plan';
import {
  caravanFoodNeedKg,
  caravanHayWants,
  caravanMerchantsArrive,
  caravanTurned,
  merchantsArrive,
  nextScheduledMerchants,
  tollPaid,
} from '../merchants';
import { villageReport } from '../village-report';
import { villageGoodStock } from '../trade';
import { D, marketVillage, report } from './market-fixtures';

// Kupci jen z dálkových karavan, mýto a jídlo karavany (plán mostů – Úloha 6, Rozhodnutí plánu 5, 8,
// 11 a 23; Martin 4. 12. 2026: „budou se zastavovat v každé vsi na trase“): od dne převodu
// `merchantsFromInbox` přijede kupec jen se zápisem schránky `merchants-arrive`, dny před ním podle
// jízdního řádu; zaplacené mýto přidá vsi mince.

const STOP: MerchantStop = { key: '0,0,E', seed: 7, index: 0, length: 1 };
const VISIT = nextMerchantVisit([STOP], D)!;
const DAY = VISIT.day;
const KEY = 'caravan:601:3';

/** Lhota u stezky dopočítaná do dne před příjezdem kupců – obilí `spareKg` nad pojistkou. */
function host(spareKg = 0, fromInbox?: number): VillageState {
  const s = marketVillage(0);
  s.lastDay = DAY - 1;
  s.livestock!.herds.cow = 3;
  // jídlo na cestu jen z obilí (pořadí šlechty hlídá caravan-food.test.ts)
  delete s.meatKg;
  delete s.cheeseKg;
  delete s.legumesKg;
  delete s.applesKg;
  delete s.wineL;
  if (s.wares) s.wares.honeyKg = 0;
  s.storesKg = 0;
  s.storesKg = marketStance(s, DAY).wants.grain! + spareKg;
  s.merchantStops = [{ ...STOP }];
  if (fromInbox !== undefined) s.merchantsFromInbox = fromInbox;
  return s;
}

let seq = 0;
/** Zápis schránky vsi v den `day`. */
function event(day: number, body: VillageEventBody): VillageEvent {
  seq += 1;
  return { id: `e${seq}`, villageId: 'm', day, seq, body };
}

const arrive = (day: number, key = KEY, foodDays = 3, trade?: CaravanHandout): VillageEvent =>
  event(day, { kind: 'merchants-arrive', key, foodDays, ...(trade ? { trade } : {}) });

const merchantsOf = (s: VillageState): MarketVisitor[] =>
  (s.market?.visitors ?? []).filter((v) => v.merchant);

/** Klíče kupců, kteří přijeli (paměť příjezdů nemá klíč – podle dne). */
const arrivalDays = (s: VillageState): number[] =>
  (s.market?.arrivals ?? []).filter((a) => a.merchants).map((a) => a.day);

describe('jídlo karavany (caravanFoodNeedKg)', () => {
  it('lidé karavany na dny cesty jako dospělí – seno zvlášť (caravanHayWants)', () => {
    const perDay = (CARAVANS.people * FOOD_NEED_KG_PER_YEAR.adult) / 365;
    expect(caravanFoodNeedKg(1)).toBe(perDay);
    expect(caravanFoodNeedKg(4)).toBeCloseTo(4 * perDay, 9);
    expect(caravanFoodNeedKg(0)).toBe(0);
  });
});

/** Seznam obilí kupce z vsi jen s obilím na `days` dní cesty. */
const grainFor = (days: number): TradeGoods => ({ grain: caravanFoodNeedKg(days) });

describe('seno je zboží trhu – zvířata karavany (caravanHayWants)', () => {
  // markets.md – Rozhodnutí plánu mostů, bod 6, Seno je zboží trhu (Martin 5. 12. 2026): kupec
  // karavany koupí seno pro zvířata na každý den, kdy karavana ve vsi stojí; ves prodá jen seno nad
  // zimní potřebu svých stád; výchozí cena z hodnoty sena mezi vsemi; koupit ho smí i výpravy.
  const PER_DAY = CARAVANS.animals * HORSES.hayKg.horse;

  /** Lhota se stohem: seno `spareKg` nad zimní potřebu stád (`haySpareKg`). */
  function hayHost(grainSpareKg: number, spareKg: number): VillageState {
    const s = host(grainSpareKg, DAY);
    s.hay = { kg: 0, mowing: null };
    s.hay.kg = 100_000;
    // zásoba = zimní potřeba (nabídka nad ní) + `spareKg`
    s.hay.kg += spareKg - (marketStance(s, DAY).offer.hay ?? 0);
    return s;
  }

  /** Výprava jiné vsi na trhu – `stayDays` dní, se zbožím `goods` a seznamem `wants`. */
  function trip(
    key: string,
    stayDays: number,
    goods: TradeGoods = {},
    wants: TradeGoods = {},
  ): MarketArrival {
    const from = key.split(':')[1]!;
    return {
      key,
      fromVillageId: from,
      fromName: 'Vlkov',
      stayDays,
      travelDays: 0,
      goods,
      horses: [],
      wants,
      report,
    };
  }

  it('8 zvířat po 6 kg (jako kůň doma) na den pobytu; žádné dny – nic', () => {
    expect(PER_DAY).toBe(48);
    expect(caravanHayWants(1)).toEqual({ hay: PER_DAY });
    expect(caravanHayWants(2)).toEqual({ hay: 2 * PER_DAY });
    expect(caravanHayWants(0)).toEqual({});
  });

  it('cena: 0,25 kg obilí za kg sena – 360 kg za minci', () => {
    expect(initialPrice('hay')).toBeCloseTo(0.25 / MARKET.grainKgPerCoin, 12);
    expect(360 * initialPrice('hay')).toBeCloseTo(1, 12);
  });

  it('ves nabízí jen seno nad zimní potřebu stád, nikdy ho neshání', () => {
    expect(marketStance(hayHost(0, 500), DAY).offer.hay).toBe(500);
    expect(marketStance(hayHost(0, 0), DAY).offer).not.toHaveProperty('hay');
    expect(marketStance(hayHost(0, 0), DAY).wants).not.toHaveProperty('hay');
  });

  it('kupec karavany stojící 2 dny koupí seno na 2 dny × 8 zvířat', () => {
    // obilí na 30 dní cesty (118 kg – strop) – první den ho ves má 150 kg nad pojistku, druhý den
    // víno (zásilka), které kupci shánějí: seno na den samo je pod minci (48 kg ≈ 0,13 mince) a samo
    // by se neprodalo
    const s = hayHost(150, 1_000);
    // tři výpravy na den příjezdu – rušný trh, kupec zůstane ještě den (`extendMerchants`)
    for (let i = 0; i < MERCHANTS.busyVisitors; i++) joinMarket(s, DAY, trip(`market:p${i}:1`, 1));
    caravanMerchantsArrive(s, DAY, KEY, 100);
    const hay0 = s.hay!.kg;
    marketDay(s, DAY);
    expect(hay0 - s.hay!.kg).toBeCloseTo(PER_DAY, 9);
    // pobyt na další den přidá seno na ten den
    expect(merchantsOf(s)[0]).toMatchObject({ lastDay: DAY + 1, wants: { hay: PER_DAY } });
    s.wineL = 100_000;
    marketDay(s, DAY + 1);
    expect(hay0 - s.hay!.kg).toBeCloseTo(2 * PER_DAY, 9);
    // odjel
    expect(merchantsOf(s)).toEqual([]);
  });

  it('ves bez přebytku sena kupci seno neprodá – obilí ano', () => {
    const s = hayHost(1_000, 0);
    caravanMerchantsArrive(s, DAY, KEY, 30);
    const hay0 = s.hay!.kg;
    const stores0 = s.storesKg;
    const held = marketDay(s, DAY).find((e) => e.kind === 'market-held');
    expect(held).toMatchObject({ sold: { grain: caravanFoodNeedKg(30) } });
    expect(s.hay!.kg).toBe(hay0);
    expect(stores0 - s.storesKg).toBeCloseTo(caravanFoodNeedKg(30), 9);
  });

  it('výprava jiné vsi koupí seno na trhu za mince', () => {
    const s = hayHost(0, 1_000);
    joinMarket(s, DAY, trip('market:p0:1', 1, { coins: 2 }, { hay: 400 }));
    const hay0 = s.hay!.kg;
    marketDay(s, DAY);
    // po celých mincích dolů: za minci 360 kg (400 kg by bylo 1,1 mince)
    expect(hay0 - s.hay!.kg).toBeCloseTo(360, 9);
    expect(s.coins).toBe(1);
  });
});

describe('kupci jen z karavan (merchantsFromInbox)', () => {
  it('po převodu jízdní řád nic nepřiveze – kupec jen se zápisem schránky, s jídlem na cestu', () => {
    const s = host(0, DAY);
    const before = structuredClone(s);
    expect(merchantsArrive(s, DAY)).toEqual([]);
    expect(s).toStrictEqual(before);
    expect(caravanMerchantsArrive(s, DAY, KEY, 3)).toStrictEqual([
      {
        day: DAY,
        kind: 'merchants-arrived',
        sells: { ...MERCHANTS.goods },
        buys: { ...MERCHANTS.wants, ...grainFor(3), ...caravanHayWants(1) },
      },
    ]);
    const [merchant, ...others] = merchantsOf(s);
    expect(others).toEqual([]);
    expect(merchant).toMatchObject({
      key: KEY,
      arrivedDay: DAY,
      lastDay: DAY,
      foodDays: 3,
      wants: { ...MERCHANTS.wants, ...grainFor(3), ...caravanHayWants(1) },
      goods: { ...MERCHANTS.goods },
    });
    // zpráva o vsi: kupci karavany shánějí jídlo (panel trhu ukáže ikonu)
    expect(s.market?.arrivals.at(-1)).toMatchObject({ merchants: true, buysFood: true });
    // týž klíč podruhé ne
    expect(caravanMerchantsArrive(s, DAY, KEY, 3)).toEqual([]);
    expect(merchantsOf(s)).toHaveLength(1);
  });

  it('kupci karavany přinesou zprávy – ves zná vinici ode dne příjezdu (plán zpráv – Úloha 2)', () => {
    const vine: TidingFact = { kind: 'discovery', discovery: 'vineyard' };
    const s = host(0, DAY);
    caravanMerchantsArrive(s, DAY, KEY, 3, false, undefined, [vine]);
    expect(knowsDiscovery(s, 'vineyard', DAY - 1)).toBe(false);
    expect(knowsDiscovery(s, 'vineyard', DAY)).toBe(true);
    expect(s.chronicle.filter((e) => e.kind === 'tiding')).toEqual([
      { day: DAY, kind: 'tiding', fact: vine, source: 'merchants' },
    ]);
    // ves před převodem kupce ze zápisu nepřijme – ani jejich zprávy
    const unconverted = host(0, DAY + 1);
    caravanMerchantsArrive(unconverted, DAY, KEY, 3, false, undefined, [vine]);
    expect(unconverted.tidings).toBeUndefined();
    // dopočet se zápisem schránky na den příjezdu
    const after = advanceVillage(host(0, DAY), DAY + 2, null, null, [
      event(DAY, { kind: 'merchants-arrive', key: KEY, foodDays: 3, tidings: [vine] }),
    ]);
    expect(discoveryDayOf(after, 'vineyard')).toBe(DAY);
  });

  it('před dnem převodu jízdní řád a zápis schránky se přeskočí; ves bez převodu taky', () => {
    for (const s of [host(0, DAY + 1), host()]) {
      const before = structuredClone(s);
      expect(caravanMerchantsArrive(s, DAY, KEY, 3)).toEqual([]);
      expect(s).toStrictEqual(before);
      expect(merchantsArrive(s, DAY)).toHaveLength(1);
      expect(merchantsOf(s).map((m) => m.key)).toEqual([VISIT.key]);
    }
  });

  it('dopočet: kupec karavany koupí obilí na cestu z měšce bez dna – po celých mincích', () => {
    // 30 dní cesty = 118 kg obilí – za minci (90 kg) koupí jednu minci obilí, mince vznikne
    const s = host(1_000, DAY);
    const stores = s.storesKg;
    const next = advanceVillage(s, DAY, null, null, [arrive(DAY, KEY, 30)]);
    expect(arrivalDays(next)).toEqual([DAY]);
    const held = next.chronicle.find((e) => e.kind === 'market-held');
    expect(held).toEqual({
      day: DAY,
      kind: 'market-held',
      sold: { grain: caravanFoodNeedKg(30) },
      bought: { coins: 2 },
    });
    // mince vznikly z měšce bez dna, obilí ubylo o prodané a o snědené dne
    expect(next.coins).toBe(2);
    expect(stores - next.storesKg).toBeGreaterThan(caravanFoodNeedKg(30));
    // krátká cesta (3 dny = 12 kg obilí) je pod minci – kupec nekoupí nic, jí ze zásob z domova
    const short = advanceVillage(host(1_000, DAY), DAY, null, null, [arrive(DAY, KEY, 3)]);
    expect(arrivalDays(short)).toEqual([DAY]);
    expect(short.chronicle.some((e) => e.kind === 'market-held')).toBe(false);
    expect(short).not.toHaveProperty('coins');
  });

  it('bez převodu přijede kupec z jízdního řádu a zápis schránky nic nepřidá – jako dnes', () => {
    const plain = advanceVillage(host(1_000), DAY, null, null);
    const withEvent = advanceVillage(host(1_000), DAY, null, null, [arrive(DAY)]);
    expect(withEvent).toStrictEqual(plain);
    expect(arrivalDays(plain)).toEqual([DAY]);
  });

  it('zpráva o vsi a den příštích kupců: po převodu ho ves nezná, před ním jen příjezd před převodem', () => {
    expect(nextScheduledMerchants(host(), DAY - 5)).toBe(DAY);
    expect(nextScheduledMerchants(host(0, DAY + 1), DAY - 5)).toBe(DAY);
    expect(nextScheduledMerchants(host(0, DAY), DAY - 5)).toBeNull();
    expect(nextScheduledMerchants(host(0, DAY - 10), DAY - 5)).toBeNull();
    expect(villageReport(host(0, DAY), DAY - 5)).not.toHaveProperty('merchants');
    expect(villageReport(host(), DAY - 5).merchants).toBe(DAY);
  });

  it('dopočet po kouscích přes příjezd a mýto = vcelku', () => {
    const inbox = [
      arrive(DAY + 2, 'caravan:601:1', 2),
      event(DAY + 3, { kind: 'toll-paid', key: 'caravan:601:1', coins: 4 }),
      arrive(DAY + 5, 'caravan:601:2', 1),
      event(DAY + 6, { kind: 'caravan-turned', key: 'caravan:601:4', coins: 4 }),
    ];
    const whole = advanceVillage(host(1_000, DAY), DAY + 8, null, null, inbox);
    let pieces = host(1_000, DAY);
    for (const to of [DAY + 2, DAY + 4, DAY + 8])
      pieces = advanceVillage(pieces, to, null, null, inbox);
    expect(pieces).toStrictEqual(whole);
    expect(arrivalDays(whole)).toEqual([DAY + 2, DAY + 5]);
    expect(whole.toll).toEqual({ year: dateOfDayIndex(DAY).year, coins: 4, paid: 1, turned: 1 });
  });
});

describe('mýto (tollPaid, caravanTurned)', () => {
  it('zaplacené mýto přidá vsi mince a mýtu roku; kronika jen první v roce, nový rok od nuly', () => {
    const s = host();
    s.coins = 5;
    expect(tollPaid(s, DAY, 3)).toEqual([{ day: DAY, kind: 'toll-paid', coins: 3 }]);
    expect(tollPaid(s, DAY + 1, 4)).toEqual([]);
    expect(caravanTurned(s, DAY + 2, 9)).toEqual([
      { day: DAY + 2, kind: 'caravan-turned', coins: 9 },
    ]);
    expect(caravanTurned(s, DAY + 3, 9)).toEqual([]);
    const { year } = dateOfDayIndex(DAY);
    expect(s.coins).toBe(12);
    expect(s.toll).toEqual({ year, coins: 7, paid: 2, turned: 2 });
    const nextYear = dayIndexOf({ year: year + 1, month: 1, day: 1 });
    expect(tollPaid(s, nextYear, 2)).toEqual([{ day: nextYear, kind: 'toll-paid', coins: 2 }]);
    expect(s.toll).toEqual({ year: year + 1, coins: 2, paid: 1, turned: 0 });
    expect(s.coins).toBe(14);
  });

  it('mýto nula: karavana projela zdarma – mince nevzniknou, počet ano', () => {
    const s = host();
    tollPaid(s, DAY, 0);
    expect(s).not.toHaveProperty('coins');
    expect(s.toll).toEqual({ year: dateOfDayIndex(DAY).year, coins: 0, paid: 1, turned: 0 });
  });
});

describe('převod načtení merchant-caravans (withMerchantCaravans)', () => {
  it('den převodu = max(lastDay + 1, den prvního kroku světa); jednou, idempotentně', () => {
    const behind = withMerchantCaravans(host(), DAY + 30);
    expect(behind.merchantsFromInbox).toBe(DAY + 30);
    expect(withMerchantCaravans(behind, DAY + 60)).toBe(behind);
    expect(withMerchantCaravans(host(), DAY - 30).merchantsFromInbox).toBe(DAY);
  });

  it('svět karavan neznámý, ves bez zastávek nebo se zastávkami nezjištěnými – týž stav', () => {
    const dry = host();
    dry.merchantStops = [];
    const unknown = host();
    delete unknown.merchantStops;
    for (const [s, start] of [
      [host(), null],
      [dry, DAY],
      [unknown, DAY],
    ] as const) {
      expect(withMerchantCaravans(s, start)).toBe(s);
    }
  });
});

describe('kupec karavany s dílem měšce (caravanCoins, caravanLedger)', () => {
  // plán kupecké ekonomiky 2026-12-06 – Úloha 2a, Rozhodnutí plánu 5, 6 a 12; markets.md – Kupecká
  // karavana, body 3 a 4 (Martin 6. 12. 2026: „Ano, rozděl měšec na zastávky“)

  /** Lhota s obilím nad pojistkou, 50 kg medu a 5 kg vosku na prodej. */
  function honeyHost(): VillageState {
    const s = host(1_000, DAY);
    s.wares = {
      honeyKg: 50 + HONEY.kgPerPersonYear * s.people.length,
      // 7. 12. 2026 – 5 kg vosku nad roční potřebu svíček (hides-honey.md – Spotřeba vosku)
      waxKg: 5 + waxYearNeedKg(s),
      sheepFurs: 0,
      wildFurs: 0,
      hides: 0,
    };
    return s;
  }

  /** Hodnota seznamu kupce za výchozí ceny (mince). */
  const LIST_VALUE = Object.entries(MERCHANTS.wants).reduce(
    (sum, [good, amount]) => sum + amount * initialPrice(good as keyof TradeGoods),
    0,
  );

  /** Mince zaplacené kupcem po zboží dohromady. */
  const coinsPaid = (paid: TradeGoods): number => Object.values(paid).reduce((a, c) => a + c, 0);

  it('kupec karavany nezaplatí víc, než má, a při odjezdu zapíše vyúčtování', () => {
    const next = advanceVillage(honeyHost(), DAY + 1, null, null, [
      arrive(DAY, KEY, 10, { coins: 50 }),
    ]);
    expect(merchantsOf(next)).toEqual([]);
    const [entry, ...rest] = next.caravanLedger!;
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({ key: KEY, day: DAY, cargo: {} });
    expect(entry!.coins).toBeGreaterThanOrEqual(0);
    // bez prodeje zbroje: mince v ruce + zaplacené = díl
    expect(entry!.coins + coinsPaid(entry!.paid)).toBeCloseTo(50, 9);
    // z 50 mincí bez jídla na cestu (obilí na 10 dní a seno ≈ 0,6 mince) dá za med ≈ 0,7 mince
    // (váha seznamu 1,4 %) – ≈ 10 kg, ne celých 100 kg seznamu; obilí, med a vosk (≈ 2 mince)
    // zaplatí 2 mincemi nahoru
    const share = (50 * 100 * initialPrice('honey')) / LIST_VALUE / initialPrice('honey');
    expect(entry!.bought.honey).toBeGreaterThan(share - 0.2);
    expect(entry!.bought.honey).toBeLessThan(share);
    // obilí na cestu (bez energie medu na cestu z nabídky vsi)
    expect(entry!.bought.grain).toBeGreaterThan(caravanFoodNeedKg(10) - 1);
    expect(entry!.coins).toBe(48);
    // ves dostala zaplacené mince – vznikly jen ty, které kupec dal
    expect(next.coins ?? 0).toBe(50 - entry!.coins);
  });

  it('dřív × teď: kupec z měšce bez dna koupí víc medu než kupec s dílem', () => {
    const plain = advanceVillage(honeyHost(), DAY + 1, null, null, [arrive(DAY, KEY, 10)]);
    const purse = advanceVillage(honeyHost(), DAY + 1, null, null, [
      arrive(DAY, KEY, 10, { coins: 336 }),
    ]);
    // dřív: med a vosk celé (ves nabízí 50 kg medu a 5 kg vosku, kupec chce 100 a 24)
    const sold = (s: VillageState): TradeGoods =>
      (s.chronicle.find((e) => e.kind === 'market-held') as { sold: TradeGoods }).sold;
    expect(sold(plain).honey).toBe(50);
    expect(sold(plain).wax).toBe(5);
    expect(plain).not.toHaveProperty('caravanLedger');
    // teď: díl 336 mincí (měšec ÷ 10 zastávek) – med ≈ 4,7 mince ≈ 70 kg za výchozí cenu
    expect(sold(purse).honey).toBe(50);
    expect(sold(purse).wax).toBe(5);
    const [entry] = purse.caravanLedger!;
    expect(entry!.bought).toMatchObject({ honey: 50, wax: 5 });
    // do nákladu karavany jen naložené – med bez jídla na cestu, vosk; obilí na cestu ne
    expect(entry!.bought.grain).toBeGreaterThan(0);
    expect(Object.keys(entry!.loaded!).sort()).toEqual(['honey', 'wax']);
    expect(entry!.loaded!.wax).toBe(5);
    expect(entry!.loaded!.honey).toBeLessThan(50);
    expect(entry!.loaded!.honey).toBeGreaterThan(49);
    expect(entry!.coins + coinsPaid(entry!.paid)).toBeCloseTo(336, 9);
    // cena medu po dni: poptávka dílu je menší než seznam – roste méně
    expect(purse.market!.prices.honey!).toBeLessThan(plain.market!.prices.honey!);
    expect(purse.market!.prices.honey!).toBeGreaterThan(initialPrice('honey'));
  });

  it.each([
    // měšec 3 350 ÷ 10 zastávek: po jídle na cestu zbude na kožešiny ≈ 2,8 mince ≈ 210 kusů
    [300, { coins: 335 }, 210, 3],
    // 60 kožešin je 0,8 mince – pod minci kupec nekoupí ani s celým měšcem
    [60, { coins: caravanPurse() }, 0, 0],
    // jediná ves na trase
    [300, { coins: caravanPurse() }, 300, 4],
  ] as const)(
    'samotné kožešiny: z %i kusů s dílem %o koupí %i za %i mincí',
    (furs, trade, sold, coins) => {
      const s = host(0, DAY);
      joinMarket(s, DAY, {
        key: 'market:a:1',
        fromVillageId: 'a',
        fromName: 'Vlkov',
        stayDays: 1,
        travelDays: 0,
        goods: { furs },
        horses: [],
        wants: {},
        report,
      });
      caravanMerchantsArrive(s, DAY, KEY, 3, false, trade);
      const merchant = merchantsOf(s)[0]!;
      marketDay(s, DAY);
      expect(merchant.bought.furs ?? 0).toBe(sold);
      expect(merchant.paid?.furs ?? 0).toBeCloseTo(coins, 9);
    },
  );

  it('zápis bez `trade` – kupec s měšcem bez dna jako dřív', () => {
    const s = honeyHost();
    caravanMerchantsArrive(s, DAY, KEY, 10);
    const [merchant] = merchantsOf(s);
    expect(merchant).not.toHaveProperty('caravanCoins');
    expect(merchant!.goods).not.toHaveProperty('coins');
    marketDay(s, DAY);
    expect(merchant).not.toHaveProperty('paid');
    expect(s).not.toHaveProperty('caravanLedger');
  });

  it('díl pro klíč, který na trhu už stojí, se přičte k němu', () => {
    const s = honeyHost();
    caravanMerchantsArrive(s, DAY, KEY, 10, false, { coins: 5 });
    expect(caravanMerchantsArrive(s, DAY, KEY, 10, false, { coins: 7 })).toEqual([]);
    const [merchant, ...others] = merchantsOf(s);
    expect(others).toEqual([]);
    expect(merchant).toMatchObject({ caravanCoins: 12, goods: { coins: 12 } });
  });

  it('prodaná zbroj přidá mince do měšce kupce, ne do prázdna', () => {
    const s = honeyHost();
    s.coins = 100;
    s.armsOrder = { swords: 1 };
    caravanMerchantsArrive(s, DAY, KEY, 10, false, { coins: 0 });
    marketDay(s, DAY);
    const [entry] = s.caravanLedger!;
    // ves zaplatila meč – mince má kupec, s prázdným dílem nic nekoupil
    expect(s.arms?.swords).toBe(1);
    expect(entry!.coins).toBe(100 - (s.coins ?? 0));
    expect(entry!.coins).toBeGreaterThan(0);
    expect(entry!.paid).toEqual({});
    expect(entry!.bought).toEqual({});
  });

  it('vyúčtování starší než CARAVANS.ledgerDays ves zapomene', () => {
    const s = honeyHost();
    s.caravanLedger = [
      {
        key: 'caravan:600:1',
        day: DAY - CARAVANS.ledgerDays - 1,
        coins: 1,
        bought: {},
        paid: {},
        cargo: {},
      },
      {
        key: 'caravan:600:2',
        day: DAY - CARAVANS.ledgerDays,
        coins: 2,
        bought: {},
        paid: {},
        cargo: {},
      },
    ];
    caravanMerchantsArrive(s, DAY, KEY, 10, false, { coins: 5 });
    marketDay(s, DAY);
    expect(s.caravanLedger!.map((e) => e.key)).toEqual(['caravan:600:2', KEY]);
  });

  it('ves s kupcem karavany po dnech s JSON = vcelku', () => {
    const inbox = [
      arrive(DAY + 1, 'caravan:601:1', 10, { coins: 40 }),
      arrive(DAY + 4, 'caravan:601:2', 30, { coins: 9 }),
    ];
    const whole = advanceVillage(honeyHost(), DAY + 6, null, null, inbox);
    let pieces = honeyHost();
    for (let to = DAY; to <= DAY + 6; to++) {
      pieces = JSON.parse(JSON.stringify(advanceVillage(pieces, to, null, null, inbox)));
    }
    expect(pieces).toStrictEqual(JSON.parse(JSON.stringify(whole)));
    expect(whole.caravanLedger!.map((e) => e.key)).toEqual(['caravan:601:1', 'caravan:601:2']);
    expect(villageGoodStock(whole, 'honey', DAY + 6)).toBeLessThan(50);
  });
});

describe('náklad a nosnost kupce karavany (cargo, capacityKg)', () => {
  // plán kupecké ekonomiky 2026-12-06 – Úloha 3a, Rozhodnutí plánu 9 a 10; markets.md – Kupecká
  // karavana, body 1 a 5 (Martin 6. 12. 2026: „Kupec může víno nakupovat i prodávat. … je to jen
  // otázkou preferencí“, „snaží se tedy naložit to nejdražší vůči objemu či hmotnosti“)

  /**
   * Lhota s kostelem a knězem bez vína, 50 mincemi a cenou vína `winePrice` (mince za litr); obilí
   * jen na pojistku – víno na přijímání platí mincemi, ne obilím v zápočtu.
   */
  function churchHost(winePrice: number): VillageState {
    const s = host(0, DAY);
    const church: Church = {
      id: 50,
      type: 'chancel',
      dims: defaultChurchDims('chancel'),
      position: { x: 0, z: 0, rotation: 0 },
      finishedDay: DAY - 100,
      priestId: s.people.find((p) => p.id !== s.people[0]!.id)!.id,
    };
    s.churches = [church];
    s.coins = 50;
    (s.market ??= newMarket()).prices.wine = winePrice;
    return s;
  }

  /** Lhota s obilím nad pojistkou, 50 kg medu a 5 kg vosku na prodej. */
  function honeyHost(): VillageState {
    const s = host(1_000, DAY);
    s.wares = {
      honeyKg: 50 + HONEY.kgPerPersonYear * s.people.length,
      // 7. 12. 2026 – 5 kg vosku nad roční potřebu svíček (hides-honey.md – Spotřeba vosku)
      waxKg: 5 + waxYearNeedKg(s),
      sheepFurs: 0,
      wildFurs: 0,
      hides: 0,
    };
    return s;
  }

  const P0_WINE = initialPrice('wine');

  it('víno koupené levně prodá ve vsi, kde je dráž – napřed z nákladu', () => {
    const s = churchHost(1.5 * P0_WINE);
    caravanMerchantsArrive(s, DAY, KEY, 10, false, {
      coins: 0,
      cargo: { wine: 200 },
      costs: { wine: P0_WINE },
    });
    const [merchant] = merchantsOf(s);
    // dovoz 180 l a 200 l nákladu na prodej
    expect(merchant!.goods.wine).toBeCloseTo(MERCHANTS.goods.wine + 200, 9);
    expect(merchant).toMatchObject({ cargoForSale: { wine: 200 } });
    expect(merchant).not.toHaveProperty('cargo');
    marketDay(s, DAY);
    const [entry] = s.caravanLedger!;
    expect(entry!.cargo.wine).toBeLessThan(200);
    expect(entry!.coins).toBeGreaterThan(0);
    // co ves koupila, je z nákladu – vrátí se zbytek
    expect(entry!.cargo.wine).toBeCloseTo(200 - (s.wineL ?? 0), 6);
  });

  it('vosk z nákladu prodá vsi s kostelem bez vosku, kde je dráž (Martin 7. 12. 2026)', () => {
    const s = churchHost(P0_WINE);
    s.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 0 };
    // víno na rok přijímání ves má – za mince kupuje jen vosk
    s.wineL = WINE.communionLPerYear;
    const P0_WAX = initialPrice('wax');
    s.market!.prices.wax = 1.5 * P0_WAX;
    caravanMerchantsArrive(s, DAY, KEY, 10, false, {
      coins: 0,
      cargo: { wax: 20 },
      costs: { wax: P0_WAX },
    });
    const [merchant] = merchantsOf(s);
    expect(merchant).toMatchObject({ cargoForSale: { wax: 20 } });
    marketDay(s, DAY);
    // chybí 2 kg na rok kostela – za cenu 0,5 mince/kg právě celá mince
    expect(s.wares.waxKg).toBeCloseTo(2, 6);
    expect(s.coins).toBe(49);
    const [entry] = s.caravanLedger!;
    expect(entry!.cargo.wax).toBeCloseTo(18, 6);
  });

  it('pod nákupní cenou náklad nenabídne a vrátí ho celý; otroky nikdy', () => {
    const s = churchHost(1.5 * P0_WINE);
    caravanMerchantsArrive(s, DAY, KEY, 10, false, {
      coins: 0,
      cargo: { wine: 200, slaves: 2 },
      costs: { wine: 2 * P0_WINE },
    });
    const [merchant] = merchantsOf(s);
    expect(merchant!.goods.wine).toBe(MERCHANTS.goods.wine);
    expect(merchant!.goods).not.toHaveProperty('slaves');
    expect(merchant).toMatchObject({ cargo: { wine: 200, slaves: 2 } });
    marketDay(s, DAY);
    const [entry] = s.caravanLedger!;
    expect(entry!.cargo).toEqual({ wine: 200, slaves: 2 });
    // ves víno na přijímání koupila – z dovozu
    expect(s.wineL ?? 0).toBeGreaterThan(0);
  });

  it('cena dne rovná nákupní – nenabídne; náklad bez nákupní ceny nabídne', () => {
    const s = churchHost(P0_WINE);
    caravanMerchantsArrive(s, DAY, KEY, 10, false, {
      coins: 0,
      cargo: { wine: 200, honey: 10 },
      costs: { wine: P0_WINE },
    });
    const [merchant] = merchantsOf(s);
    expect(merchant).toMatchObject({ cargo: { wine: 200 }, cargoForSale: { honey: 10 } });
    expect(merchant!.goods.honey).toBe(10);
  });

  it('díl pro klíč, který stojí na trhu – náklad a nosnost se přičtou', () => {
    const s = honeyHost();
    caravanMerchantsArrive(s, DAY, KEY, 10, false, { coins: 5, cargo: { furs: 3 }, capacityKg: 4 });
    caravanMerchantsArrive(s, DAY, KEY, 10, false, { coins: 7, cargo: { furs: 2 }, capacityKg: 6 });
    const [merchant] = merchantsOf(s);
    expect(merchant).toMatchObject({
      caravanCoins: 12,
      capacityKg: 10,
      cargoForSale: { furs: 5 },
      goods: { coins: 12, furs: 5 },
    });
  });

  it('nosnost 3 kg: naloží 3 kg vosku (nejdražší na kg), med ne – ani druhý den', () => {
    const s = honeyHost();
    caravanMerchantsArrive(s, DAY, KEY, 10, false, { coins: 336, capacityKg: 3 });
    const [merchant] = merchantsOf(s);
    merchant!.lastDay = DAY + 1;
    marketDay(s, DAY);
    expect(merchant!.bought.wax).toBeCloseTo(3, 9);
    expect(Object.keys(merchant!.loaded!)).toEqual(['wax']);
    expect(merchant!.loaded!.wax).toBeCloseTo(3, 9);
    // med jen na cestu (příděl) – do nákladu nic, nosnost neubral
    expect(merchant!.wants.honey).toBeCloseTo(MERCHANTS.wants.honey, 9);
    const tripHoney = merchant!.bought.honey ?? 0;
    marketDay(s, DAY + 1);
    const [entry] = s.caravanLedger!;
    expect(entry!.bought.wax).toBeCloseTo(3, 9);
    expect(entry!.bought.honey ?? 0).toBeCloseTo(tripHoney, 9);
    // obilí na cestu nosnost neubírá
    expect(entry!.bought.grain).toBeGreaterThan(caravanFoodNeedKg(10) - 1);
    // do nákladu karavany jde jen naložený vosk – med na cestu a obilí ne
    expect(Object.keys(entry!.loaded!)).toEqual(['wax']);
    expect(entry!.loaded!.wax).toBeCloseTo(3, 9);
  });

  it('nosnost 10 kg ve vsi s 5 kg vosku a medem: vosk celý, zbytek med', () => {
    const s = honeyHost();
    caravanMerchantsArrive(s, DAY, KEY, 10, false, { coins: 336, capacityKg: 10 });
    const [merchant] = merchantsOf(s);
    const tripHoney = merchant!.wants.honey! - MERCHANTS.wants.honey;
    marketDay(s, DAY);
    const [entry] = s.caravanLedger!;
    expect(entry!.bought.wax).toBeCloseTo(5, 9);
    // med na cestu a 5 kg do nákladu
    expect(entry!.bought.honey).toBeCloseTo(tripHoney + 5, 9);
  });

  it('ves s kupcem s nákladem a nosností po dnech s JSON = vcelku', () => {
    const inbox = [
      arrive(DAY + 1, 'caravan:601:1', 10, { coins: 40, cargo: { furs: 3 }, capacityKg: 2 }),
      arrive(DAY + 4, 'caravan:601:2', 30, {
        coins: 9,
        cargo: { wine: 50, wax: 1 },
        costs: { wax: 1 },
        capacityKg: 20,
      }),
    ];
    const whole = advanceVillage(honeyHost(), DAY + 6, null, null, inbox);
    let pieces = honeyHost();
    for (let to = DAY; to <= DAY + 6; to++) {
      pieces = JSON.parse(JSON.stringify(advanceVillage(pieces, to, null, null, inbox)));
    }
    expect(pieces).toStrictEqual(JSON.parse(JSON.stringify(whole)));
    const [first, second] = whole.caravanLedger!;
    // vosk za 1 minci/kg ves nekoupí dráž – kupec ho drží a vrátí
    expect(second!.cargo.wax).toBe(1);
    expect(first!.bought.wax ?? 0).toBeLessThanOrEqual(2 + 1e-9);
  });
});

describe('přeprodej skladného zboží (resalePrices, prices)', () => {
  // markets.md – Rozhodnutí plánu kupecké ekonomiky, bod 16 (Martin 7. 12. 2026 k otázce 3: „Ať ho
  // klidně nakoupí. Zrovna železo je skaldné“): kupec koupí železo, kde je levnější než známá cena ve
  // vsi dál na trase, a prodá ho jako ostatní náklad tam, kde je dráž, než ho koupil

  const IRON = initialPrice('ironBars');

  /** Lhota s obilím nad pojistkou a `spareKg` hřiven nad zásobu kováře na prodej. */
  function ironHost(spareKg = 30): VillageState {
    const s = host(1_000, DAY);
    s.crafts = { charcoalKg: 0, potteryKg: 0, ironBarsKg: 0 };
    s.crafts.ironBarsKg = smithBarsTargetKg(s, DAY) + spareKg;
    return s;
  }

  /** Výprava jiné vsi na trhu na den, se zbožím `goods` a seznamem `wants`. */
  const trip = (key: string, goods: TradeGoods, wants: TradeGoods): MarketArrival => ({
    key,
    fromVillageId: key.split(':')[1]!,
    fromName: 'Vlkov',
    stayDays: 1,
    travelDays: 0,
    goods,
    horses: [],
    wants,
    report,
  });

  const knows = (price: number): CaravanHandout => ({
    coins: 336,
    capacityKg: 340,
    resalePrices: { ironBars: price },
  });

  it('koupí železo, kde je levné, když ví o vsi dál na trase, kde je dražší – naloží ho', () => {
    const s = ironHost(30);
    expect(marketStance(s, DAY).offer.ironBars).toBe(30);
    caravanMerchantsArrive(s, DAY, KEY, 10, false, knows(1.5 * IRON));
    const [merchant] = merchantsOf(s);
    expect(merchant).toMatchObject({ resalePrices: { ironBars: 1.5 * IRON } });
    marketDay(s, DAY);
    const [entry] = s.caravanLedger!;
    // celou nabídku vsi (díl bez zlata ≈ 44 mincí by stačil na ≈ 87 kg)
    expect(entry!.bought.ironBars).toBeCloseTo(30, 9);
    expect(entry!.loaded!.ironBars).toBeCloseTo(30, 9);
    expect(entry!.paid.ironBars).toBeGreaterThanOrEqual(30 * IRON - 1e-9);
    expect(s.crafts!.ironBarsKg).toBeCloseTo(smithBarsTargetKg(s, DAY), 6);
    // poptávka kupce železo ve vsi zdražila – cena dne ve vyúčtování
    expect(entry!.prices!.ironBars).toBeGreaterThan(IRON);
  });

  it('bez znalosti ceny dál ani se známou cenou ne vyšší než cena dne železo nekoupí', () => {
    for (const trade of [{ coins: 336, capacityKg: 340 }, knows(IRON)]) {
      const s = ironHost(30);
      caravanMerchantsArrive(s, DAY, KEY, 10, false, trade);
      marketDay(s, DAY);
      const [entry] = s.caravanLedger!;
      expect(entry!.bought).not.toHaveProperty('ironBars');
      expect(entry!.loaded ?? {}).not.toHaveProperty('ironBars');
    }
  });

  it('prodá železo tam, kde je dráž, než ho koupil – výpravě, která ho shání', () => {
    const s = host(0, DAY);
    s.crafts = { charcoalKg: 0, potteryKg: 0, ironBarsKg: 0 };
    (s.market ??= newMarket()).prices.ironBars = 1.5 * IRON;
    joinMarket(s, DAY, trip('market:p0:1', { coins: 20 }, { ironBars: 20 }));
    caravanMerchantsArrive(s, DAY, KEY, 10, false, {
      coins: 0,
      cargo: { ironBars: 30 },
      costs: { ironBars: IRON },
      capacityKg: 0,
    });
    const [merchant] = merchantsOf(s);
    expect(merchant).toMatchObject({ cargoForSale: { ironBars: 30 } });
    marketDay(s, DAY);
    const [entry] = s.caravanLedger!;
    expect(entry!.cargo.ironBars).toBeCloseTo(10, 9);
    expect(entry!.coins).toBeGreaterThanOrEqual(Math.floor(20 * 1.5 * IRON));
  });

  it('vyúčtování nese ceny dne skladného zboží, na které má trh cenu – i s hladinou', () => {
    const s = ironHost(0);
    const market = (s.market ??= newMarket());
    market.prices.tools = 2 * initialPrice('tools');
    market.level = 1.5;
    caravanMerchantsArrive(s, DAY, KEY, 10, false, { coins: 0, capacityKg: 0 });
    marketDay(s, DAY);
    const [entry] = s.caravanLedger!;
    expect(entry!.prices!.tools).toBeCloseTo(s.market!.prices.tools! * (s.market!.level ?? 1), 9);
    // keramika ani kůže tu cenu nemají – kupec o nich nic neviděl
    expect(entry!.prices).not.toHaveProperty('pottery');
    expect(entry!.prices).not.toHaveProperty('hides');
    expect(entry!.prices).not.toHaveProperty('honey');
  });

  it('díl pro klíč, který stojí na trhu – známé ceny vezme vyšší', () => {
    const s = ironHost(0);
    caravanMerchantsArrive(s, DAY, KEY, 10, false, {
      ...knows(1.5 * IRON),
      resalePrices: { ironBars: 1.5 * IRON, tools: 1 },
    });
    caravanMerchantsArrive(s, DAY, KEY, 10, false, knows(2 * IRON));
    const [merchant] = merchantsOf(s);
    expect(merchant!.resalePrices).toEqual({ ironBars: 2 * IRON, tools: 1 });
  });

  it('ves s kupcem, který přeprodává, po dnech s JSON = vcelku', () => {
    const inbox = [
      arrive(DAY + 1, 'caravan:601:1', 10, knows(1.5 * IRON)),
      arrive(DAY + 4, 'caravan:601:2', 30, {
        ...knows(3 * IRON),
        cargo: { ironBars: 5 },
        costs: { ironBars: IRON },
      }),
    ];
    const whole = advanceVillage(ironHost(30), DAY + 6, null, null, inbox);
    let pieces = ironHost(30);
    for (let to = DAY; to <= DAY + 6; to++) {
      pieces = JSON.parse(JSON.stringify(advanceVillage(pieces, to, null, null, inbox)));
    }
    expect(pieces).toStrictEqual(JSON.parse(JSON.stringify(whole)));
    const [first] = whole.caravanLedger!;
    expect(first!.loaded!.ironBars).toBeGreaterThan(0);
  });
});
