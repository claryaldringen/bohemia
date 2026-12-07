// Svíčky v kostele a ve dvorci (hides-honey.md – Spotřeba vosku – svíčky; Martin 6. 12. 2026:
// „Vosk se bude používat na svíčky do kostela a pro nobilitu“, k návrhu „K tomu vosku ano - takhle
// to sedí“): kostel s živým knězem (jako přijímání – `wine-need.ts`) a obydlený dvorec pálí vosk
// každý den, při nedostatku napřed kostel. Vesničané svítí lojem a loučemi – vosk nepálí.
import { TOTAL_GAME_DAYS, dateOfDayIndex, monthLength } from '../../calendar';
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

/** Co ves dnes spálila (kg); `missing` – vosk nestačil na plnou dnešní spotřebu. */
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

/** Kostel s živým knězem pálí svíčky – bez kněze se mše nekoná (jako přijímání – `wine-need.ts`). */
function hasPriest(church: Church, state: Pick<VillageState, 'people'>): boolean {
  return church.priestId !== undefined && state.people.some((p) => p.id === church.priestId);
}

/**
 * Roční potřeba vosku po místech (kg): kostely s knězem `churchKgPerYear`, bazilika
 * `basilicaKgPerYear`; dvorec (`villageManorId`) `manorKgPerYear`, jen když v něm někdo žije
 * (návrh Clauda – prázdný dvorec ani vymřelá ves svíčky nepálí).
 */
export function waxNeedKg(state: CandleState): WaxNeed {
  let churchKg = 0;
  for (const church of state.churches ?? []) {
    if (!hasPriest(church, state)) continue;
    churchKg += church.type === 'basilica' ? CANDLES.basilicaKgPerYear : CANDLES.churchKgPerYear;
  }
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
  const need = waxNeedKg(state);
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
 * nedostatku); `missing`, když na plnou spotřebu nevyjde. Stav nemění.
 */
function splitWax(stockKg: number, today: CandlesToday): CandleBurn {
  let left = Math.max(0, stockKg);
  const churchKg = Math.min(left, today.churchKg);
  left -= churchKg;
  const manorKg = Math.min(left, today.manorKg);
  const missing = churchKg + manorKg < today.churchKg + today.manorKg - EPSILON;
  return { churchKg, manorKg, missing };
}

/**
 * Svíčky dne (`waresDay` na konci): spálí dnešní díl kostelů a dvorce ze zásoby `wares.waxKg`,
 * napřed kostel. Chybí-li vosk, spálí, co je, a vrátí `missing` – jiný trest není (návrh Clauda).
 * Ves bez zboží nic nespálí a zboží nezaloží. Mutuje stav.
 */
export function burnCandles(state: VillageState, day: number): CandleBurn {
  const today = candlesTodayKg(state, day);
  const burn = splitWax(state.wares?.waxKg ?? 0, today);
  const wares = state.wares;
  if (wares && burn.churchKg + burn.manorKg > 0) {
    wares.waxKg = Math.max(0, wares.waxKg - burn.churchKg - burn.manorKg);
  }
  return burn;
}

/** Svíčky pro panel zboží (hides-honey.md – Spotřeba vosku – svíčky). */
export interface CandlesSummary {
  /** Zásoba vosku (kg). */
  stockKg: number;
  /** Roční potřeba kostelů s knězem (kg). */
  churchKgPerYear: number;
  /** Roční potřeba dvorce (kg). */
  manorKgPerYear: number;
  /** Na zítřejší svíčky vosk nestačí (červeně jako víno na přijímání – jiný trest ne). */
  missing: boolean;
}

/**
 * Svíčky pro souhrn v den `day` (stav dopočítaný do `day`): zásoba, roční potřeba a zda vosk
 * nestačí na příští den – jako víno na přijímání (`wineSummary`). Ves bez potřeby nic.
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
    missing: splitWax(stockKg, candlesTodayKg(state, next)).missing,
  };
}
