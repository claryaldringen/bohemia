// Svíčky v kostele a ve dvorci (hides-honey.md – Spotřeba vosku – svíčky; Martin 6. 12. 2026:
// „Vosk se bude používat na svíčky do kostela a pro nobilitu“, k návrhu „K tomu vosku ano - takhle
// to sedí“): kostel s živým knězem (jako přijímání – `wine-need.ts`) a obydlený dvorec pálí vosk
// každý den, napřed kostel. Martin 7. 12. 2026: „Dvorec může svítit loučemi, kahany atd., ale pokud
// bude k dispozici vosk, ať svítí svíčkami. Bez svící se nedá provozovat kostel“ – dvorec pálí jen
// vosk nad roční potřebu kostelů, bez něj nic nechybí; kostel bez svíček neslouží
// (`churchCandlesLit`). Vesničané svítí lojem a loučemi – vosk nepálí.
import { TOTAL_GAME_DAYS, dateOfDayIndex, monthLength } from '../../calendar';
import { churchServes } from '../buildings/church-roof';
import { villageManorId } from '../people/manor';
import { CANDLES } from '../rules/rules-wares';
import type { Church, VillageState } from '../types';

/** Tolerance proti chybám desetinných čísel – zásoba kratší o šum není „chybí“. */
const EPSILON = 1e-9;

/** Měsíců v roce. */
const MONTHS = 12;

/** Dnešní svíčky vsi (kg vosku) – kolik spálí kostely s knězem a kolik dvorec. */
export interface CandlesToday {
  churchKg: number;
  manorKg: number;
}

/**
 * Co ves dnes spálila (kg); `missing` – vosk nestačil na dnešní svíčky kostelů (dvorec bez vosku
 * svítí loučemi a kahany – nechybí mu nic).
 */
export interface CandleBurn extends CandlesToday {
  missing: boolean;
}

/** Roční potřeba vosku po místech (kg). */
export interface WaxNeed {
  churchKg: number;
  manorKg: number;
}

type CandleState = Pick<
  VillageState,
  'churches' | 'people' | 'manorId' | 'dwellings' | 'constructions'
>;

/** Kostely, vosk a lidé – kostely mají svíčky (`churchCandlesLit`). */
type ChurchCandleState = Pick<VillageState, 'churches' | 'people' | 'wares'>;

/** Roční svíčky kostela (kg vosku): kostel `churchKgPerYear`, bazilika `basilicaKgPerYear`. */
export function churchCandleKgPerYear(church: Pick<Church, 'type'>): number {
  return church.type === 'basilica' ? CANDLES.basilicaKgPerYear : CANDLES.churchKgPerYear;
}

/**
 * Roční potřeba vosku kostelů, které slouží (kg – `churchServes`): kostel s živým knězem a se
 * střechou pálí svíčky – bez kněze se mše nekoná (jako přijímání – `wine-need.ts`), vyhořelý
 * kostel neslouží (plán 2026-12-10-church-attack – Otázka 5, návrh Clauda 10. 12. 2026).
 */
function churchWaxKgPerYear(state: Pick<VillageState, 'churches' | 'people'>): number {
  let kg = 0;
  for (const church of state.churches ?? []) {
    if (churchServes(church, state)) kg += churchCandleKgPerYear(church);
  }
  return kg;
}

/**
 * Roční potřeba vosku po místech (kg): kostely s knězem `churchKgPerYear`, bazilika
 * `basilicaKgPerYear`; dvorec (`villageManorId`) `manorKgPerYear`, jen když v něm někdo žije
 * (návrh Clauda – prázdný dvorec ani vymřelá ves svíčky nepálí).
 */
export function waxNeedKg(state: CandleState): WaxNeed {
  const churchKg = churchWaxKgPerYear(state);
  const manorId = villageManorId(state);
  const manorLived = manorId !== null && state.people.some((p) => p.dwellingId === manorId);
  return { churchKg, manorKg: manorLived ? CANDLES.manorKgPerYear : 0 };
}

/** Roční potřeba vosku vsi na svíčky (kg) – kostely s knězem a obydlený dvorec. */
export function waxYearNeedKg(state: CandleState): number {
  const need = waxNeedKg(state);
  return need.churchKg + need.manorKg;
}

/** Zimní měsíc dvorce – říjen až březen přes Nový rok (`CANDLES.winterFromMonth`–`winterToMonth`). */
function isWinterMonth(month: number): boolean {
  return month >= CANDLES.winterFromMonth || month <= CANDLES.winterToMonth;
}

/** Váha dne dvorce v měsíci `month`: zima `winterWeight`, jinak 1. */
function manorWeight(month: number): number {
  return isWinterMonth(month) ? CANDLES.winterWeight : 1;
}

/** Dní v roce `year` a součet vah dnů dvorce v něm. */
function yearWeights(year: number): { days: number; weights: number } {
  let days = 0;
  let weights = 0;
  for (let month = 1; month <= MONTHS; month++) {
    const length = monthLength(year, month);
    days += length;
    weights += length * manorWeight(month);
  }
  return { days, weights };
}

/**
 * Dnešní svíčky (kg vosku): kostely roční potřeba ÷ dny roku, dvorec roční × váha dne ÷ součet vah
 * dnů roku – rok svíček tak spálí přesně roční potřebu i v přestupném roce.
 */
export function candlesTodayKg(state: CandleState, day: number): CandlesToday {
  return candlesOfDay(waxNeedKg(state), day);
}

/** Dnešní svíčky z roční potřeby `need` (`candlesTodayKg`). */
function candlesOfDay(need: WaxNeed, day: number): CandlesToday {
  if (!(need.churchKg > 0) && !(need.manorKg > 0)) return { churchKg: 0, manorKg: 0 };
  const { year, month } = dateOfDayIndex(day);
  const { days, weights } = yearWeights(year);
  return {
    churchKg: need.churchKg / days,
    manorKg: (need.manorKg * manorWeight(month)) / weights,
  };
}

/**
 * Rozdělí zásobu `stockKg` na dnešní svíčky – napřed kostel, pak dvorec (hides-honey.md – Pořadí při
 * nedostatku). Dvorec pálí jen vosk nad roční potřebu kostelů `reserveKg` (návrh Clauda – Martin
 * 7. 12. 2026: „Dvorec může svítit loučemi, kahany atd., ale pokud bude k dispozici vosk, ať svítí
 * svíčkami“), takže kostelu vosk nesebere; `missing`, když nevyjde na dnešní svíčky kostelů. Stav
 * nemění.
 */
function splitWax(stockKg: number, today: CandlesToday, reserveKg: number): CandleBurn {
  const left = Math.max(0, stockKg);
  const churchKg = Math.min(left, today.churchKg);
  const manorKg = Math.min(Math.max(0, left - churchKg - reserveKg), today.manorKg);
  const missing = churchKg < today.churchKg - EPSILON;
  return { churchKg, manorKg, missing };
}

/**
 * Svíčky dne (`waresDay` na konci): spálí dnešní díl kostelů a dvorce ze zásoby `wares.waxKg`,
 * napřed kostel, dvorec jen nad roční potřebu kostelů (`splitWax`). Chybí-li vosk kostelu, spálí,
 * co je, a vrátí `missing` – kostel bez svíček neslouží (`churchCandlesLit`). Ves bez zboží nic
 * nespálí a zboží nezaloží. Mutuje stav.
 */
export function burnCandles(state: VillageState, day: number): CandleBurn {
  const need = waxNeedKg(state);
  const burn = splitWax(state.wares?.waxKg ?? 0, candlesOfDay(need, day), need.churchKg);
  const wares = state.wares;
  if (wares && burn.churchKg + burn.manorKg > 0) {
    wares.waxKg = Math.max(0, wares.waxKg - burn.churchKg - burn.manorKg);
  }
  return burn;
}

/**
 * Mají kostely vsi v den `day` svíčky? (Martin 7. 12. 2026: „Bez svící se nedá provozovat kostel“.)
 * Ano, když zásoba vosku v tu chvíli pokryje dnešní díl kostelů s knězem (roční potřeba ÷ dny roku –
 * jako `candlesTodayKg`); ves bez kostela s knězem svíčky do kostela nepotřebuje. Kostel bez svíček
 * neslouží jako kostel bez kněze – štěstí, obrácení a pohřby (`church-life.ts`, návrh Clauda).
 */
export function churchCandlesLit(state: ChurchCandleState, day: number): boolean {
  const yearKg = churchWaxKgPerYear(state);
  if (!(yearKg > 0)) return true;
  const { days } = yearWeights(dateOfDayIndex(day).year);
  return (state.wares?.waxKg ?? 0) >= yearKg / days - EPSILON;
}

/**
 * Vosk, který kostelům chybí na rok svíček (kg): roční potřeba kostelů s knězem nad zásobou; ves
 * ho shání na trhu (`market-stance.ts` – Martin 7. 12. 2026: „Vosk se dá normálně nakupovat
 * i prodávat“). Dvorec vosk neshání – svítí loučemi.
 */
export function churchWaxMissingKg(state: ChurchCandleState): number {
  return Math.max(0, churchWaxKgPerYear(state) - Math.max(0, state.wares?.waxKg ?? 0));
}

/** Svíčky pro panel zboží (hides-honey.md – Spotřeba vosku – svíčky). */
export interface CandlesSummary {
  /** Zásoba vosku (kg). */
  stockKg: number;
  /** Roční potřeba kostelů s knězem (kg). */
  churchKgPerYear: number;
  /** Roční potřeba dvorce (kg). */
  manorKgPerYear: number;
  /**
   * Na zítřejší svíčky kostelů vosk nestačí – kostel bez svíček neslouží (červeně jako víno na
   * přijímání); dvorec bez vosku svítí loučemi, kvůli němu nic nechybí.
   */
  missing: boolean;
}

/**
 * Svíčky pro souhrn v den `day` (stav dopočítaný do `day`): zásoba, roční potřeba a zda vosk
 * nestačí na svíčky kostelů příští den – jako víno na přijímání (`wineSummary`). Ves bez potřeby nic.
 */
export function candlesSummary(state: VillageState, day: number): CandlesSummary | undefined {
  const need = waxNeedKg(state);
  if (!(need.churchKg > 0) && !(need.manorKg > 0)) return undefined;
  const next = Math.min(day + 1, TOTAL_GAME_DAYS - 1);
  const stockKg = Math.max(0, state.wares?.waxKg ?? 0);
  return {
    stockKg,
    churchKgPerYear: need.churchKg,
    manorKgPerYear: need.manorKg,
    missing: splitWax(stockKg, candlesOfDay(need, next), need.churchKg).missing,
  };
}
