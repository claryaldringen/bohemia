import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { defaultChurchDims } from '../../buildings/church-geometry';
import { foundVillage } from '../../core/actions';
import { villageDigest } from '../../core/digest';
import { advanceVillage } from '../../core/simulate';
import { summarizeVillage } from '../../core/summary';
import { CANDLES } from '../../rules/rules-wares';
import { joinMarket, marketDay } from '../../trade/market';
import { coinPriceOf } from '../../trade/market-prices';
import { marketStance } from '../../trade/market-stance';
import { hostPriceTotals } from '../../trade/price-stance';
import { D, marketVillage, report } from '../../trade/__tests__/market-fixtures';
import type { Church, ChurchType, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { burnCandles, candlesTodayKg, churchCandlesLit, waxYearNeedKg } from '../candles';

// Svíčky v kostele a ve dvorci (hides-honey.md – Spotřeba vosku – svíčky, Martin 6. 12. 2026):
// kostel s knězem 2 kg, bazilika 4 kg, dvorec 1 kg vosku ročně, dvorec víc v zimě; při nedostatku
// napřed kostel. Postoj trhu nabízí vosk nad roční potřebu.

const at = (month: number, day: number, year = 601): number => dayIndexOf({ year, month, day });

/** Zakladatelé od 1. 3. 601 v první zemnici (dvorec), bez zboží. */
function founded(): VillageState {
  return withBuiltFirstDwelling(
    foundVillage({ seed: 7, day: at(3, 1), dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
}

function church(s: VillageState, id: number, type: ChurchType, priest: boolean): Church {
  return {
    id,
    type,
    dims: defaultChurchDims(type),
    position: { x: 40 * id, z: 40, rotation: 0 },
    finishedDay: s.foundedDay,
    ...(priest ? { priestId: s.people[0]!.id } : {}),
  };
}

/** Ves s kostely (`priest` – kněz je první člověk vsi) a s dvorcem, nebo s prázdným dvorcem. */
function villageWith(opts: {
  churches?: ChurchType[];
  priest?: boolean;
  manor?: boolean;
}): VillageState {
  const s = founded();
  s.churches = (opts.churches ?? []).map((type, i) => church(s, i + 1, type, opts.priest ?? true));
  if (opts.manor === false) {
    // všichni se odstěhují do jiného obydlí – dvorec stojí prázdný
    const other = { ...s.dwellings[0]!, id: 900, position: { x: 60, z: 0, rotation: 0 } };
    s.dwellings.push(other);
    for (const p of s.people) p.dwellingId = other.id;
  }
  return s;
}

/** Součet `f` přes všechny dny roku `year`. */
function sumOverYear(f: (day: number) => number, year = 601): number {
  let sum = 0;
  for (let d = at(1, 1, year); d < at(1, 1, year + 1); d++) sum += f(d);
  return sum;
}

describe('roční potřeba vosku', () => {
  it('kostel s knězem 2 kg, bazilika 4 kg, dvorec 1 kg ročně', () => {
    expect(waxYearNeedKg(villageWith({ churches: ['chancel', 'basilica'], manor: true }))).toBe(7);
    expect(waxYearNeedKg(villageWith({ churches: ['chancel'], priest: false, manor: true }))).toBe(
      1,
    );
    expect(waxYearNeedKg(villageWith({ churches: ['rotunda'], manor: false }))).toBe(2);
    expect(waxYearNeedKg(villageWith({ manor: false }))).toBe(0);
  });

  it('ves bez obydlí (vymřelá) svíčky nepálí', () => {
    const s = villageWith({});
    s.people = [];
    expect(waxYearNeedKg(s)).toBe(0);
  });
});

describe('svíčky po dnech', () => {
  const s = villageWith({ churches: ['chancel'], manor: true });

  it('rok svíček spotřebuje roční potřebu, zimní den dvorce dvojnásob letního', () => {
    expect(sumOverYear((d) => candlesTodayKg(s, d).manorKg)).toBeCloseTo(CANDLES.manorKgPerYear);
    expect(sumOverYear((d) => candlesTodayKg(s, d).churchKg)).toBeCloseTo(CANDLES.churchKgPerYear);
    // přestupný rok 600 – součet zase přesně roční potřeba
    expect(sumOverYear((d) => candlesTodayKg(s, d).manorKg, 600)).toBeCloseTo(1, 10);
    expect(candlesTodayKg(s, at(1, 15)).manorKg).toBeCloseTo(
      2 * candlesTodayKg(s, at(7, 15)).manorKg,
    );
    expect(candlesTodayKg(s, at(10, 1)).manorKg).toBeCloseTo(candlesTodayKg(s, at(3, 31)).manorKg);
    expect(candlesTodayKg(s, at(4, 1)).manorKg).toBeCloseTo(candlesTodayKg(s, at(9, 30)).manorKg);
    // kostel rovnoměrně
    expect(candlesTodayKg(s, at(1, 15)).churchKg).toBeCloseTo(
      candlesTodayKg(s, at(7, 15)).churchKg,
    );
  });

  it('dost vosku – spálí dnešní díl, nic nechybí', () => {
    const v = structuredClone(s);
    v.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 3 };
    const today = candlesTodayKg(v, at(1, 15));
    const burn = burnCandles(v, at(1, 15));
    expect(burn).toEqual({ ...today, missing: false });
    expect(v.wares.waxKg).toBeCloseTo(3 - today.churchKg - today.manorKg);
  });

  it('dvorec nesebere vosk kostelu – pálí jen vosk nad roční potřebu kostelů (Martin 7. 12. 2026)', () => {
    const v = structuredClone(s);
    const today = candlesTodayKg(v, at(1, 15));
    // zásoba pod roční potřebou kostela – dvorec svítí loučemi, kostel spálí svůj díl
    v.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 1.5 };
    expect(burnCandles(v, at(1, 15))).toEqual({
      churchKg: today.churchKg,
      manorKg: 0,
      missing: false,
    });
    expect(v.wares.waxKg).toBeCloseTo(1.5 - today.churchKg);
    // nad roční potřebu kostela jen půl dnešního dílu dvorce – dvorec spálí jen ten
    v.wares.waxKg = today.churchKg + CANDLES.churchKgPerYear + today.manorKg / 2;
    const burn = burnCandles(v, at(1, 15));
    expect(burn.churchKg).toBeCloseTo(today.churchKg);
    expect(burn.manorKg).toBeCloseTo(today.manorKg / 2);
    expect(burn.missing).toBe(false);
    expect(v.wares.waxKg).toBeCloseTo(CANDLES.churchKgPerYear);
  });

  it('dvorec bez vosku svítí loučemi a kahany – nic nechybí', () => {
    const v = villageWith({ manor: true });
    v.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 0 };
    expect(burnCandles(v, at(1, 15))).toEqual({ churchKg: 0, manorKg: 0, missing: false });
    expect(summarizeVillage(v, v.lastDay).candles).toEqual({
      stockKg: 0,
      churchKgPerYear: 0,
      manorKgPerYear: CANDLES.manorKgPerYear,
      missing: false,
    });
    // dvorec bez zboží vůbec – taky nic nechybí
    delete v.wares;
    expect(burnCandles(v, at(1, 16)).missing).toBe(false);
  });

  it('málo vosku na kostel – spálí, co je, chybí → missing; dvorec nic', () => {
    const v = structuredClone(s);
    const today = candlesTodayKg(v, at(1, 15));
    v.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: today.churchKg / 2 };
    const short = burnCandles(v, at(1, 15));
    expect(short.churchKg).toBeCloseTo(today.churchKg / 2);
    expect(short.manorKg).toBe(0);
    expect(short.missing).toBe(true);
    expect(v.wares.waxKg).toBe(0);
    // bez zboží vůbec – chybí, zboží nevznikne
    delete v.wares;
    expect(burnCandles(v, at(1, 17))).toEqual({ churchKg: 0, manorKg: 0, missing: true });
    expect(v.wares).toBeUndefined();
  });

  it('vosk 0 a žádná potřeba – missing false, souhrn bez candles', () => {
    const v = villageWith({ manor: false });
    v.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 0 };
    expect(burnCandles(v, at(1, 15))).toEqual({ churchKg: 0, manorKg: 0, missing: false });
    expect(summarizeVillage(v, v.lastDay).candles).toBeUndefined();
  });

  it('souhrn: zásoba, roční potřeba kostelů a dvorce, chybí-li zítra vosk kostelu', () => {
    const v = structuredClone(s);
    v.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 0 };
    expect(summarizeVillage(v, v.lastDay).candles).toEqual({
      stockKg: 0,
      churchKgPerYear: CANDLES.churchKgPerYear,
      manorKgPerYear: CANDLES.manorKgPerYear,
      missing: true,
    });
    // na kostel stačí, na dvorec ne – nic nechybí
    v.wares.waxKg = 0.5;
    expect(summarizeVillage(v, v.lastDay).candles?.missing).toBe(false);
    expect(summarizeVillage(v, v.lastDay).candles?.stockKg).toBe(0.5);
  });

  it('kostely mají dnes svíčky, jen když zásoba pokryje jejich dnešní díl', () => {
    const v = structuredClone(s);
    const today = candlesTodayKg(v, at(1, 15));
    expect(churchCandlesLit(v, at(1, 15))).toBe(false);
    v.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: today.churchKg / 2 };
    expect(churchCandlesLit(v, at(1, 15))).toBe(false);
    v.wares.waxKg = today.churchKg;
    expect(churchCandlesLit(v, at(1, 15))).toBe(true);
    // ves bez kostela s knězem svíčky do kostela nepotřebuje
    expect(churchCandlesLit(villageWith({ churches: ['chancel'], priest: false }), at(1, 15))).toBe(
      true,
    );
  });
});

describe('svíčky ve dni vsi', () => {
  it('dvorec pálí vosk každý den; dopočet vcelku a po 7 dnech dá totéž', () => {
    const s = villageWith({ churches: ['basilica'] });
    // nad roční potřebu baziliky (4 kg) – dvorec pálí celý svůj díl
    s.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 6 };
    const start = advanceVillage(s, at(3, 2), null);
    const waxBefore = start.wares!.waxKg;
    const to = at(4, 30);
    const whole = advanceVillage(structuredClone(start), to, null);
    let burned = 0;
    for (let d = at(3, 3); d <= to; d++) {
      const today = candlesTodayKg(start, d);
      burned += today.churchKg + today.manorKg;
    }
    // před květnem klát nic nedá – ubylo jen svíčkami (kněz i dvorec žijí)
    expect(whole.wares!.waxKg).toBeCloseTo(waxBefore - burned);
    let chunked = structuredClone(start);
    while (chunked.lastDay < to) {
      chunked = advanceVillage(
        JSON.parse(JSON.stringify(chunked)) as VillageState,
        Math.min(chunked.lastDay + 7, to),
        null,
      );
    }
    expect(chunked.wares).toEqual(whole.wares);
    expect(villageDigest(chunked)).toEqual(villageDigest(whole));
  });
});

describe('postoj trhu – vosk', () => {
  it('trh nabízí vosk nad roční potřebu svíček', () => {
    const s = marketVillage(0);
    s.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 10.4 };
    const need = waxYearNeedKg(s);
    expect(need).toBe(CANDLES.manorKgPerYear);
    expect(marketStance(s, D).offer.wax).toBe(Math.floor(s.wares.waxKg - need));
    s.wares.waxKg = 0.9;
    expect(marketStance(s, D).offer.wax).toBeUndefined();
    expect(marketStance(s, D).wants.wax).toBeUndefined();
  });

  it('roční potřeba svíček jde do poptávky ceny dne (markets.md – Kupecká karavana, bod 6)', () => {
    const s = marketVillage(0);
    s.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 10.4 };
    const stance = marketStance(s, D);
    const { offered, wanted } = hostPriceTotals(s, D, stance);
    expect(offered.wax).toBe(10);
    // zásoba 10 kg (celé kg) − nabídka 9 kg = 1 kg vlastní potřeby
    expect(wanted.wax).toBeCloseTo(10 - Math.floor(10.4 - waxYearNeedKg(s)));
    expect(wanted.wax).toBeGreaterThanOrEqual(waxYearNeedKg(s));
  });
});

describe('vosk na svíčky kostela na trhu (Martin 7. 12. 2026)', () => {
  /** Ves M s kostelem a knězem (druhý člověk vsi) a se zbožím, vosk `waxKg`. */
  function churchVillage(waxKg: number, priest = true): VillageState {
    const s = marketVillage(0);
    const c: Church = {
      id: 50,
      type: 'chancel',
      dims: defaultChurchDims('chancel'),
      position: { x: 0, z: 0, rotation: 0 },
      finishedDay: D - 100,
      ...(priest ? { priestId: s.people[1]!.id } : {}),
    };
    s.churches = [c];
    s.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg };
    return s;
  }

  it('ves s kostelem bez vosku shání chybějící vosk na rok za celou minci; bez kostela nic', () => {
    // výchozí cena 1/3 mince za kg – chybí 2 kg, jedna mince dá 3 kg
    expect(marketStance(churchVillage(0), D).wants.wax).toBeCloseTo(3, 9);
    expect(marketStance(churchVillage(0.5), D).wants.wax).toBeCloseTo(3, 9);
    // dražší vosk na trhu vsi – za minci méně (0,5 mince za kg: 2 kg za minci)
    const dear = churchVillage(0);
    dear.market = {
      visitors: [],
      prices: { wax: 1.5 * coinPriceOf(undefined, 1, 'wax') },
    } as never;
    expect(marketStance(dear, D).wants.wax).toBeCloseTo(2, 9);
    // vosk na rok kostela má – neshání; dvorec ani kostel bez kněze vosk neshánějí
    expect(marketStance(churchVillage(CANDLES.churchKgPerYear), D).wants.wax).toBeUndefined();
    expect(marketStance(churchVillage(0, false), D).wants.wax).toBeUndefined();
    const manorOnly = marketVillage(0);
    manorOnly.wares = { hides: 0, sheepFurs: 0, wildFurs: 0, honeyKg: 0, waxKg: 0 };
    expect(marketStance(manorOnly, D).wants.wax).toBeUndefined();
  });

  it('od výpravy souseda koupí vosk za celou minci (mincovní fáze)', () => {
    const s = churchVillage(0);
    s.coins = 50;
    joinMarket(s, D, {
      key: 'market:v:1',
      fromVillageId: 'v',
      fromName: 'Vlkov',
      stayDays: 1,
      travelDays: 0,
      goods: { wax: 10 },
      horses: [],
      wants: {},
      report,
    });
    marketDay(s, D);
    expect(s.wares!.waxKg).toBeCloseTo(3, 9);
    expect(s.coins).toBe(49);
    expect(churchCandlesLit(s, D + 1)).toBe(true);
  });

  it('bez mincí vosk za mince nekoupí', () => {
    const s = churchVillage(0);
    delete s.coins;
    joinMarket(s, D, {
      key: 'market:v:1',
      fromVillageId: 'v',
      fromName: 'Vlkov',
      stayDays: 1,
      travelDays: 0,
      goods: { wax: 10 },
      horses: [],
      wants: {},
      report,
    });
    marketDay(s, D);
    expect(s.wares!.waxKg).toBe(0);
  });
});
