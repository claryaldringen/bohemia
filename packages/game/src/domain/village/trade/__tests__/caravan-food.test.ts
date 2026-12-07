import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  DIET,
  daysUntilMeatEnd,
  fruitEnergy,
  honeyEnergy,
  meatEnergy,
  wineEnergy,
} from '../../core/diet';
import { legumeEnergy } from '../../fields/legumes';
import { DAIRY } from '../../livestock/dairy';
import { CARAVANS, FOOD_NEED_KG_PER_YEAR, HONEY, MARKET, MERCHANTS, WINE } from '../../rules';
import type { VillageEvent, VillageEventBody } from '../../core/inbox';
import { advanceVillage } from '../../core/simulate';
import type { CaravanHandout, MarketVisitor, MerchantStop, VillageState } from '../../types';
import { newMarket } from '../coin-rate';
import { marketDay } from '../market';
import { initialPrice, priceOf } from '../market-prices';
import { marketStance } from '../market-stance';
import { nextMerchantVisit } from '../merchant-plan';
import {
  caravanFoodNeedKg,
  caravanFoodPlan,
  caravanHayWants,
  caravanMerchantsArrive,
} from '../merchants';
import { addTripFoodOwed, tripFoodOwedKg } from '../trip-food-owed';
import { D, marketVillage } from './market-fixtures';

// Jídlo kupců karavany na cestu (markets.md – Karavana jí, Jídlo na cestu; Martin 6. 12. 2026: „O něco
// více …“, „A na místě ať pro sebe kupci kupují jídlo v takovém pořadí jako ho jí nobilita.“, „Ok.
// Dejme strop.“): potřeba 8 lidí na dny cesty, nejvýš 30, v pořadí víno (příděl šlechty) → med
// (pevný příděl) → jablka (do 5 % energie, jen do zkažení) → uzené maso → sýr → luštěniny → obilí.

const PER_DAY = (CARAVANS.people * FOOD_NEED_KG_PER_YEAR.adult) / 365;
const PLENTY = {
  wine: 10_000,
  honey: 1_000,
  apples: 10_000,
  meat: 10_000,
  cheese: 10_000,
  legumes: 10_000,
  grain: 10_000,
};

describe('potřeba na cestu (caravanFoodNeedKg)', () => {
  it('8 lidí jako dospělí ve vsi na dny cesty, nejvýš 30 dní', () => {
    expect(caravanFoodNeedKg(1)).toBeCloseTo(PER_DAY, 12);
    expect(caravanFoodNeedKg(4)).toBeCloseTo(4 * PER_DAY, 12);
    expect(CARAVANS.foodDaysMax).toBe(30);
    expect(caravanFoodNeedKg(818)).toBeCloseTo(30 * PER_DAY, 12);
    expect(caravanFoodNeedKg(0)).toBe(0);
  });

  // Otroci karavany jedí (Úloha 4; markets.md – Kupecká karavana, bod 2 – Martin 6. 12. 2026: „Jenže
  // také každého otroka musí živit“): jedlíci = lidé karavany + otroci, jako dospělí ve vsi
  it('otroci jedí – potřeba roste s jedlíky', () => {
    expect(caravanFoodNeedKg(30, 18)).toBeCloseTo((caravanFoodNeedKg(30) * 18) / 8, 9);
    expect(caravanFoodNeedKg(30, CARAVANS.people)).toBe(caravanFoodNeedKg(30));
    expect(caravanFoodNeedKg(818, 12)).toBeCloseTo(30 * 12 * (PER_DAY / 8), 9);
  });
});

describe('pořadí jídla jako šlechta (caravanFoodPlan)', () => {
  it('víno na příděl šlechty, pevný příděl medu, jablka do 5 % a zbytek uzené maso', () => {
    const plan = caravanFoodPlan(30, PLENTY, 365);
    const wine = CARAVANS.people * WINE.ration.noble * 30;
    const honey = ((CARAVANS.people * HONEY.kgPerPersonYear) / 365) * 30;
    const apples = (DIET.fruitShare * PER_DAY * 30) / fruitEnergy(1);
    expect(plan.wine).toBeCloseTo(wine, 9);
    expect(plan.honey).toBeCloseTo(honey, 9);
    expect(plan.apples).toBeCloseTo(apples, 9);
    const rest = 30 * PER_DAY - wineEnergy(wine) - honeyEnergy(honey) - fruitEnergy(apples);
    expect(plan.meat).toBeCloseTo(rest / meatEnergy(1), 9);
    expect(Object.keys(plan).sort()).toEqual(['apples', 'honey', 'meat', 'wine']);
  });

  it('s otroky – víno a med jen na příděl lidí karavany, zbytek energie všech jedlíků dál v pořadí', () => {
    const plan = caravanFoodPlan(
      30,
      { wine: 10_000, honey: 1_000, grain: Infinity },
      0,
      undefined,
      18,
    );
    const wine = CARAVANS.people * WINE.ration.noble * 30;
    const honey = ((CARAVANS.people * HONEY.kgPerPersonYear) / 365) * 30;
    expect(plan.wine).toBeCloseTo(wine, 9);
    expect(plan.honey).toBeCloseTo(honey, 9);
    // 18 jedlíků (8 lidí + 10 otroků) jako dospělí ve vsi
    const rest = (30 * PER_DAY * 18) / 8 - wineEnergy(wine) - honeyEnergy(honey);
    expect(plan.grain).toBeCloseTo(rest, 9);
    // bez jedlíků jako lidé karavany
    expect(caravanFoodPlan(30, PLENTY, 365, undefined, CARAVANS.people)).toEqual(
      caravanFoodPlan(30, PLENTY, 365),
    );
  });

  it('strop 30 dní – cesta na 818 dní chce totéž co na 30', () => {
    expect(caravanFoodPlan(818, PLENTY, 365)).toEqual(caravanFoodPlan(30, PLENTY, 365));
  });

  it('co ves nemá, nahradí další potravina v pořadí – nakonec obilí', () => {
    const need = 10 * PER_DAY;
    // jen sýr 10 kg a luštěniny 5 kg – zbytek obilí
    const plan = caravanFoodPlan(10, { cheese: 10, legumes: 5, grain: 10_000 }, 365);
    expect(plan.cheese).toBe(10);
    expect(plan.legumes).toBe(5);
    const rest = need - 10 * DAIRY.cheeseEnergy - legumeEnergy(5);
    expect(plan.grain).toBeCloseTo(rest, 9);
    // ves jen s obilím: obilí na celou potřebu
    expect(caravanFoodPlan(10, { grain: 10_000 }, 365)).toEqual({ grain: need });
  });

  it('co nepokryje nic, mají kupci z domova', () => {
    expect(caravanFoodPlan(10, {}, 365)).toEqual({});
    expect(caravanFoodPlan(10, { grain: 7 }, 365)).toEqual({ grain: 7 });
  });

  it('jablka jen na dny, než se zkazí (kupec nemá nádoby)', () => {
    const plan = caravanFoodPlan(20, PLENTY, 4);
    expect(plan.apples).toBeCloseTo((DIET.fruitShare * PER_DAY * 4) / fruitEnergy(1), 9);
    expect(caravanFoodPlan(20, PLENTY, 0)).not.toHaveProperty('apples');
  });
});

// Náhrada levnějším jídlem (markets.md – Kupecká karavana, bod 6: „zboží, kterého má ves málo vůči
// vlastní potřebě, zdraží a kupci ho koupí méně (za levnější jídlo – Karavana jí)“; plán kupecké
// ekonomiky – Rozhodnutí plánu 3): potravina se plánuje jako dřív, ale energie se jí započte jen
// × min(1, P0 ÷ P) – zbytek přejde na další potravinu, nakonec obilí. Kolik kupec za cenu dne opravdu
// koupí, krátí `merchantDemand` stejným poměrem.
describe('jídlo na cestu podle cen trhu (caravanFoodPlan)', () => {
  it('drahé maso – energii, kterou za cenu nekoupí, plánuje v obilí', () => {
    const need = caravanFoodNeedKg(30);
    const plan = caravanFoodPlan(30, { meat: 1_000, grain: Infinity }, 0, {
      meat: 2 * initialPrice('meat'),
    });
    expect(plan.meat).toBeCloseTo(need / meatEnergy(1), 9);
    expect(plan.grain).toBeCloseTo(need / 2, 9);
  });

  it('za výchozí ceny plán jako dřív', () => {
    const initial = Object.fromEntries(
      (['wine', 'honey', 'meat', 'cheese', 'legumes', 'grain'] as const).map((g) => [
        g,
        initialPrice(g),
      ]),
    );
    expect(caravanFoodPlan(30, PLENTY, 10, undefined)).toEqual(caravanFoodPlan(30, PLENTY, 10));
    expect(caravanFoodPlan(30, PLENTY, 10, initial)).toEqual(caravanFoodPlan(30, PLENTY, 10));
  });

  it('jablka se počítají cenou obilí – kupec je platí jako obilí', () => {
    const need = caravanFoodNeedKg(30);
    const plan = caravanFoodPlan(30, { apples: 10_000, grain: Infinity }, 365, {
      grain: 2 * initialPrice('grain'),
    });
    const apples = (DIET.fruitShare * need) / fruitEnergy(1);
    expect(plan.apples).toBeCloseTo(apples, 9);
    // obilí za polovinu energie jablek a celý zbytek – ani obilí za dvojnásobek kupec celé nekoupí
    expect(plan.grain).toBeCloseTo(need - fruitEnergy(apples) / 2, 9);
  });
});

describe('ves prodá kupcům karavany jídlo na cestu', () => {
  const STOP: MerchantStop = { key: '0,0,E', seed: 7, index: 0, length: 1 };
  // podzim – jablka z letošní sklizně
  const AUTUMN = dayIndexOf({ year: 601, month: 10, day: 1 });
  const DAY = nextMerchantVisit([STOP], Math.max(D, AUTUMN))!.day;
  const KEY = 'caravan:601:3';

  /** Lhota u stezky v den před příjezdem kupců – obilí `spareKg` nad pojistku, jídlo `food`. */
  function host(
    spareKg: number,
    food: { meatKg?: number; cheeseKg?: number; applesKg?: number } = {},
  ): VillageState {
    const s = marketVillage(0);
    s.lastDay = DAY - 1;
    s.livestock!.herds.cow = 3;
    delete s.meatKg;
    delete s.cheeseKg;
    delete s.legumesKg;
    delete s.applesKg;
    delete s.wineL;
    if (s.wares) s.wares.honeyKg = 0;
    Object.assign(s, food);
    s.storesKg = 0;
    s.storesKg = marketStance(s, DAY).wants.grain! + spareKg;
    s.merchantStops = [{ ...STOP }];
    s.merchantsFromInbox = DAY;
    return s;
  }
  const merchant = (s: VillageState): MarketVisitor => s.market!.visitors.find((v) => v.merchant)!;
  let seq = 0;
  /** Příjezd kupců karavany ze schránky vsi v den `day`. */
  const arrive = (
    day: number,
    key: string,
    foodDays: number,
    trade: CaravanHandout,
  ): VillageEvent => {
    seq += 1;
    const body: VillageEventBody = { kind: 'merchants-arrive', key, foodDays, trade };
    return { id: `e${seq}`, villageId: 'm', day, seq, body };
  };

  // Maso, sýr a luštěniny vsi (Martin 7. 12. 2026 – Otázka 1: „To si musí vyhodnotit vesnice - vyžije
  // i z obilí a kupci mohou za maso nabídnout zajímavou cenu“; návrh Clauda – plán kupecké ekonomiky,
  // Otázka 1): ves je kupcům prodá (`CARAVANS.hostTripFoods`), nejvýš tolik, kolik energie nahradí obilí
  // nad pojistkou (`hostTripFoodOffer` – obilí, které je nahradí, už neprodá), za cenu dne; vlastní
  // potřebou zůstává celá zásoba (`hostPriceTotals`), takže s každým prodejem zdraží – tím víc, čím
  // méně ho ves má, a kupci ho pak koupí méně a za víc.
  it('ves s obilím nad pojistkou prodá kupcům uzené místo obilí (Martin 7. 12. 2026 – Otázka 1)', () => {
    const s = host(1_000, { meatKg: 200, cheeseKg: 200 });
    caravanMerchantsArrive(s, DAY, KEY, 30);
    const meat = caravanFoodNeedKg(30) / meatEnergy(1);
    expect(merchant(s).wants).toEqual({ ...MERCHANTS.wants, meat, ...caravanHayWants(1) });
    const m = merchant(s);
    const stores = s.storesKg;
    const held = marketDay(s, DAY).find((e) => e.kind === 'market-held');
    expect(held).toMatchObject({ sold: { meat: expect.closeTo(meat, 6) } });
    expect(m.bought.meat).toBeCloseTo(meat, 6);
    expect(200 - s.meatKg!).toBeCloseTo(meat, 6);
    expect(s.cheeseKg).toBe(200);
    expect(s.storesKg).toBe(stores);
    // obilí za prodané maso ves sní sama – do konce masa ho nikomu neprodá
    expect(s.tripFoodOwed).toEqual({ day: DAY, grainKg: expect.closeTo(caravanFoodNeedKg(30), 9) });
  });

  it('nejvýš tolik masa, kolik energie nahradí obilí nad pojistkou – to obilí ves už neprodá', () => {
    // 60 kg obilí nad pojistkou nahradí 100 kg uzeného; zbytek potřeby chce kupec v obilí
    const s = host(60, { meatKg: 200 });
    caravanMerchantsArrive(s, DAY, KEY, 30);
    const meat = 60 / meatEnergy(1);
    expect(merchant(s).wants).toEqual({
      ...MERCHANTS.wants,
      meat: expect.closeTo(meat, 9),
      grain: expect.closeTo(caravanFoodNeedKg(30) - 60, 9),
      ...caravanHayWants(1),
    });
    const stores = s.storesKg;
    marketDay(s, DAY);
    expect(200 - s.meatKg!).toBeCloseTo(meat, 6);
    // obilí nad pojistkou ves sní místo prodaného masa – kupcům ho neprodá
    expect(s.storesKg).toBeCloseTo(stores, 6);
  });

  it('obilí, které ves sní za prodané maso, už nazbyt není – další kupci dostanou jen zbytek', () => {
    // 60 kg obilí nad pojistkou nahradí 100 kg uzeného: první kupci je koupí, druzí týž den už ne
    const s = host(60, { meatKg: 300 });
    caravanMerchantsArrive(s, DAY, KEY, 30);
    marketDay(s, DAY);
    expect(300 - s.meatKg!).toBeCloseTo(100, 6);
    expect(s.tripFoodOwed).toEqual({ day: DAY, grainKg: expect.closeTo(60, 9) });
    s.market!.visitors = s.market!.visitors.filter((v) => !v.merchant);
    const stores = s.storesKg;
    caravanMerchantsArrive(s, DAY, 'caravan:601:4', 30);
    expect(merchant(s).wants.meat ?? 0).toBe(0);
    marketDay(s, DAY);
    expect(300 - s.meatKg!).toBeCloseTo(100, 6);
    expect(s.storesKg).toBe(stores);
  });

  it('cena masa roste, jak ho ubývá – vlastní potřebou zůstává celá zásoba', () => {
    // kupci na 10 dní cesty chtějí ≈ 66 kg uzeného: ves se 400 kg ho zdraží méně než ves se 100 kg
    const priceAfter = (meatKg: number): number => {
      const s = host(1_000, { meatKg });
      caravanMerchantsArrive(s, DAY, KEY, 10);
      const wanted = merchant(s).wants.meat!;
      const p0 = priceOf(s.market?.prices, 'meat');
      marketDay(s, DAY);
      // P' = P × (1 + krok × (D − S) ÷ (D + S)), S = zásoba, D = zásoba + seznam kupce
      const step = (MARKET.priceStep * wanted) / (2 * meatKg + wanted);
      expect(priceOf(s.market?.prices, 'meat')).toBeCloseTo(p0 * (1 + step), 12);
      return priceOf(s.market?.prices, 'meat') / p0;
    };
    const plenty = priceAfter(400);
    const scarce = priceAfter(100);
    expect(plenty).toBeGreaterThan(1);
    expect(scarce).toBeGreaterThan(plenty);
  });

  it('dražší maso kupci koupí méně – energii, kterou za cenu nekoupí, chtějí v obilí', () => {
    const s = host(1_000, { meatKg: 200 });
    s.market = { ...(s.market ?? newMarket()), prices: { meat: 2 * initialPrice('meat') } };
    caravanMerchantsArrive(s, DAY, KEY, 10);
    const planned = caravanFoodNeedKg(10) / meatEnergy(1);
    expect(merchant(s).wants.meat).toBeCloseTo(planned, 9);
    expect(merchant(s).wants.grain).toBeCloseTo(caravanFoodNeedKg(10) / 2, 9);
    marketDay(s, DAY);
    expect(200 - s.meatKg!).toBeCloseTo(planned / 2, 6);
  });

  it('ves prodá kupcům uzené po dnech s JSON = vcelku', () => {
    const inbox = [
      arrive(DAY + 1, 'caravan:601:1', 30, { coins: 100 }),
      arrive(DAY + 4, 'caravan:601:2', 30, { coins: 100 }),
    ];
    const start = (): VillageState => host(1_000, { meatKg: 300 });
    const whole = advanceVillage(start(), DAY + 6, null, null, inbox);
    let pieces = start();
    for (let to = DAY; to <= DAY + 6; to++) {
      pieces = JSON.parse(JSON.stringify(advanceVillage(pieces, to, null, null, inbox)));
    }
    expect(pieces).toStrictEqual(JSON.parse(JSON.stringify(whole)));
    expect(whole.caravanLedger!.map((e) => e.key)).toEqual(['caravan:601:1', 'caravan:601:2']);
    for (const entry of whole.caravanLedger!) expect(entry.bought.meat ?? 0).toBeGreaterThan(0);
  });

  it('ves jen s obilím prodá obilí na celou potřebu (nejvýš 30 dní)', () => {
    const s = host(1_000);
    caravanMerchantsArrive(s, DAY, KEY, 818);
    expect(merchant(s).wants.grain).toBeCloseTo(caravanFoodNeedKg(30), 9);
    const stores = s.storesKg;
    marketDay(s, DAY);
    expect(stores - s.storesKg).toBeCloseTo(caravanFoodNeedKg(30), 6);
  });

  it('kupec karavany s otroky (`trade.eaters`) chce obilí na všechny jedlíky; zápis bez jedlíků – lidé karavany', () => {
    const s = host(1_000);
    caravanMerchantsArrive(s, DAY, KEY, 818, false, { coins: 0, eaters: 12 });
    expect(merchant(s).wants.grain).toBeCloseTo((caravanFoodNeedKg(30) * 12) / 8, 9);
    const old = host(1_000);
    caravanMerchantsArrive(old, DAY, KEY, 818, false, { coins: 0 });
    expect(merchant(old).wants.grain).toBeCloseTo(caravanFoodNeedKg(30), 9);
  });

  it('bez obilí nad pojistku ves maso, sýr ani jablka neprodá – nevyžila by z obilí (Otázka 1)', () => {
    const s = host(0, { meatKg: 500, cheeseKg: 200, applesKg: 300 });
    caravanMerchantsArrive(s, DAY, KEY, 30);
    // zbytek potřeby kupec chce v obilí vždy – kolik ho dostane, rozhodne trh
    expect(merchant(s).wants).toEqual({
      ...MERCHANTS.wants,
      grain: caravanFoodNeedKg(30),
      ...caravanHayWants(1),
    });
    marketDay(s, DAY);
    expect(s.meatKg).toBe(500);
    expect(s.cheeseKg).toBe(200);
  });

  it('jablka do 5 % energie – ves za ně dostane zaplaceno jako za obilí stejné energie', () => {
    const s = host(1_000, { applesKg: 300 });
    caravanMerchantsArrive(s, DAY, KEY, 30);
    const apples = (DIET.fruitShare * caravanFoodNeedKg(30)) / fruitEnergy(1);
    const grain = caravanFoodNeedKg(30) - fruitEnergy(apples);
    expect(merchant(s).wants.grain).toBeCloseTo(grain + fruitEnergy(apples), 9);
    const m = merchant(s);
    const stores = s.storesKg;
    const held = marketDay(s, DAY).find((e) => e.kind === 'market-held');
    // obilí ubylo jen o skutečné obilí, jablka o 5 % energie
    expect(stores - s.storesKg).toBeCloseTo(grain, 6);
    expect(300 - s.applesKg!).toBeCloseTo(apples, 6);
    expect(held).toMatchObject({ sold: { grain: expect.closeTo(grain, 6) } });
    expect(m.bought.grain).toBeCloseTo(grain, 6);
    expect(m).not.toHaveProperty('appleGrainKg');
  });
});

describe('obilí za prodané jídlo (tripFoodOwedKg)', () => {
  it('ubývá rovnoměrně od prodeje do konce masa', () => {
    const day = dayIndexOf({ year: 601, month: 3, day: 1 });
    const span = daysUntilMeatEnd(day);
    const s = { tripFoodOwed: { day, grainKg: 60 } };
    expect(tripFoodOwedKg(s, day)).toBe(60);
    expect(tripFoodOwedKg(s, day + 10)).toBeCloseTo((60 * (span - 10)) / span, 12);
    expect(tripFoodOwedKg(s, day + span)).toBe(0);
    expect(tripFoodOwedKg({}, day)).toBe(0);
  });

  it('další prodej se přičte ke zbytku', () => {
    const day = dayIndexOf({ year: 601, month: 3, day: 1 });
    const s = marketVillage(0);
    addTripFoodOwed(s, day, 60);
    addTripFoodOwed(s, day + 10, 30);
    expect(s.tripFoodOwed).toEqual({
      day: day + 10,
      grainKg: expect.closeTo(30 + (60 * (daysUntilMeatEnd(day) - 10)) / daysUntilMeatEnd(day), 12),
    });
    addTripFoodOwed(s, day + 11, 0);
    expect(s.tripFoodOwed!.day).toBe(day + 10);
  });
});
