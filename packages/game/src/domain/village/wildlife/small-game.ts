// Ryby a oka vesničanů (wildlife.md – Drobná zvěř a ryby – vesničané sami; Odpovědi Martina
// 26. 10. 2026): z práce, která zbude po polní práci, stavbách a seči navíc, chytají vesničané
// duben–listopad ryby a prosinec–březen zajíce do ok – vždy, kdy je volná práce (diet.md – Ryby a drobná zvěř).
// Maso se jí čerstvé (bez práce porážky). Bez náhody: ubývá biomasa ryb a zajíci, nejvýš do roční
// kvóty podle přírůstku.

import { dateOfDayIndex, dayIndexOf, isLeapYear, monthLength } from '../../calendar';
import { foxCount } from './fox-eggs';
import { addWildFurs } from '../wares/wares';
import { addMeatOrigin } from '../core/meat-stocks';
import { SMALL_GAME, WILDLIFE_CAPS, WILDLIFE_YEAR } from '../rules/rules-wildlife';
import type {
  LaborActivity,
  LaborTarget,
  MeatOrigin,
  SmallGameState,
  VillageState,
} from '../types';

const EPSILON = 1e-9;

/** Podíl práce na rybolov nebo oka (rozdělení práce – scéna ukáže rybáře u tůně s prutem). */
export interface SmallGameShare {
  activity: Extract<LaborActivity, 'fish' | 'snare'>;
  target: LaborTarget;
  manDays: number;
}

/** Dnešní chytání: člověkodny a podíly práce po tůních. */
export interface SmallGameResult {
  manDays: number;
  shares: SmallGameShare[];
}

const NONE: SmallGameResult = { manDays: 0, shares: [] };

/** Co se dnes chytá: ryby (duben–listopad), jinak oka (prosinec–březen). */
function kindOf(day: number): 'fish' | 'snare' {
  const month = dateOfDayIndex(day).month;
  return month >= SMALL_GAME.fish.fromMonth && month <= SMALL_GAME.fish.toMonth ? 'fish' : 'snare';
}

/** Zásoba dnešní zvěře (ryby: biomasa, oka: zajíci) a její strop. */
function stockOf(state: VillageState, kind: 'fish' | 'snare'): { stock: number; cap: number } {
  const w = state.wildlife;
  if (!w) return { stock: 0, cap: 0 };
  return kind === 'fish'
    ? { stock: w.fishKg, cap: w.land.waterHa * WILDLIFE_CAPS.fishKgPerHa }
    : { stock: w.hares, cap: (w.land.openHa * WILDLIFE_CAPS.haresPer100Ha) / 100 };
}

/** Lišky dnes a jejich strop (chybí stav = strop). */
function foxStock(w: NonNullable<VillageState['wildlife']>): { stock: number; cap: number } {
  const cap = foxCount(w.land);
  return { stock: w.foxes ?? cap, cap };
}

/**
 * Roční kvóta (kg ryb, kusy zajíců): jen tolik, kolik za rok přiroste (návrh Clauda). Ryby: zásoba
 * nad polovinou stropu, nejvýš čtvrtina stropu (vrchol logistického přírůstku). Zajíci: zásoba nad
 * polovinou stropu a nad tím, co za rok zdvojnásobí. Lišky: zásoba nad polovinou stropu.
 */
export function yearlyQuota(
  w: NonNullable<VillageState['wildlife']>,
  fishKg: number,
  hares: number,
  foxes: number,
): { fishKg: number; hares: number; foxes: number } {
  const fishCap = w.land.waterHa * WILDLIFE_CAPS.fishKgPerHa;
  const hareCap = (w.land.openHa * WILDLIFE_CAPS.haresPer100Ha) / 100;
  const fish = Math.min(
    fishCap * SMALL_GAME.fishMaxYieldShare,
    fishKg - fishCap * SMALL_GAME.minStockShare,
  );
  const hareKeep = Math.max(hareCap * SMALL_GAME.minStockShare, hares / WILDLIFE_YEAR.haresGrowth);
  const foxKeep = foxCount(w.land) * SMALL_GAME.minStockShare;
  return {
    fishKg: Math.max(0, fish),
    hares: Math.max(0, hares - hareKeep),
    foxes: Math.max(0, foxes - foxKeep),
  };
}

/** Roční kvóta stavu vsi (stará uložená kvóta bez lišek se dopočte). */
function quotaOf(w: NonNullable<VillageState['wildlife']>): {
  fishKg: number;
  hares: number;
  foxes: number;
} {
  const sg = w.smallGame;
  const caught = sg?.year ?? { fishKg: 0, hares: 0 };
  const foxesCaught = sg?.year.foxes ?? 0;
  const computed = yearlyQuota(
    w,
    w.fishKg + caught.fishKg,
    w.hares + caught.hares,
    foxStock(w).stock + foxesCaught,
  );
  const q = sg?.quota;
  return q ? { fishKg: q.fishKg, hares: q.hares, foxes: q.foxes ?? computed.foxes } : computed;
}

/** Kolik se letos ještě smí chytit (kg ryb, kusy zajíců, kusy lišek): kvóta roku bez chycených. */
function quotaLeft(state: VillageState, kind: 'fish' | 'hares' | 'foxes'): number {
  const w = state.wildlife;
  if (!w) return 0;
  const caught = w.smallGame?.year ?? { fishKg: 0, hares: 0 };
  const quota = quotaOf(w);
  if (kind === 'fish') return quota.fishKg - caught.fishKg;
  if (kind === 'hares') return quota.hares - caught.hares;
  return quota.foxes - (w.smallGame?.year.foxes ?? 0);
}

/** Dá se dnes chytit aspoň něco z daného druhu (nad polovinou stropu a v kvótě)? */
function catchable(state: VillageState, kind: 'fish' | 'hares' | 'foxes'): boolean {
  const w = state.wildlife;
  if (!w) return false;
  const { stock, cap } =
    kind === 'fish'
      ? stockOf(state, 'fish')
      : kind === 'hares'
        ? stockOf(state, 'snare')
        : foxStock(w);
  if (cap <= EPSILON || stock <= cap * SMALL_GAME.minStockShare + EPSILON) return false;
  return quotaLeft(state, kind) > EPSILON;
}

/** Loviště dne: tůně do 1 km (mělčina, když tůně nejsou, ale voda ano). */
function pools(state: VillageState): number {
  const w = state.wildlife;
  if (!w) return 0;
  return w.land.pools > 0 ? w.land.pools : w.land.waterHa > 0 ? 1 : 0;
}

/**
 * Kolik člověkodní dnes dá chytání nejvýš (0 = dnes nemá smysl): nejvýš 3 rybáři na tůň, oka
 * stejně; pod polovinou stropu a po vyčerpání roční kvóty se nechytá (oka: zajíci ani lišky).
 */
export function smallGameCapacity(state: VillageState, day: number): number {
  const can =
    kindOf(day) === 'fish'
      ? catchable(state, 'fish')
      : catchable(state, 'hares') || catchable(state, 'foxes');
  return can ? pools(state) * SMALL_GAME.maxPerPool : 0;
}

/** Dny rybářské sezóny (SMALL_GAME.fish – duben až listopad) od dne `from` do `to` včetně. */
function fishSeasonDays(from: number, to: number): number {
  if (to < from) return 0;
  const { fromMonth, toMonth } = SMALL_GAME.fish;
  let days = 0;
  for (let year = dateOfDayIndex(from).year; year <= dateOfDayIndex(to).year; year++) {
    const first = dayIndexOf({ year, month: fromMonth, day: 1 });
    const last = dayIndexOf({ year, month: toMonth, day: monthLength(year, toMonth) });
    days += Math.max(0, Math.min(to, last) - Math.max(from, first) + 1);
  }
  return days;
}

/**
 * Ryby, které ves ještě chytí od zítřka do konce výhledu do sklizně (kg masa – diet.md, Strava po
 * vrstvách a porážka celý rok, Výhled do sklizně; návrh Clauda): letošní průměrný úlovek na den
 * rybářské sezóny × rybářské dny od zítřka do konce výhledu (`daysToHarvest` – dnešek je první
 * den výhledu), nejvýš zbytek letošní kvóty ryb (i nad polovinou stropu – co ves smí chytit),
 * jedlý podíl jako u dnešního úlovku (SMALL_GAME.fish.edible). Letos = rok kvóty od 1. 5.
 * (WILDLIFE_YEAR – úlovek roku `SmallGameState.year`) a letošní sezóna ryb, nejdéle do 30. 11.;
 * kvóta příštího roku se nepočítá (opatrně – v dubnu jen do 30. 4.). Mimo sezónu ryb (prosinec
 * až březen) a bez letošního úlovku 0. Dnešní úlovek je v čerstvém mase dne, tady ne.
 */
export function fishAheadKg(state: VillageState, day: number, daysToHarvest: number): number {
  const w = state.wildlife;
  const caught = w?.smallGame?.year.fishKg ?? 0;
  if (!w || kindOf(day) !== 'fish' || caught <= EPSILON) return 0;
  const { stock, cap } = stockOf(state, 'fish');
  const left = Math.min(quotaLeft(state, 'fish'), stock - cap * SMALL_GAME.minStockShare);
  if (left <= EPSILON) return 0;
  const { year } = dateOfDayIndex(day);
  // rok kvóty od 1. 5. – v dubnu ještě loňský (od loňského 1. 5., do 30. 4.)
  const may = dayIndexOf({ year, month: WILDLIFE_YEAR.month, day: WILDLIFE_YEAR.day });
  const before = day < may;
  const quotaStart = before ? Math.max(0, may - 365 - (isLeapYear(year) ? 1 : 0)) : may;
  const seasonEnd = dayIndexOf({
    year,
    month: SMALL_GAME.fish.toMonth,
    day: monthLength(year, SMALL_GAME.fish.toMonth),
  });
  const last = Math.min(
    day + Math.max(1, daysToHarvest) - 1,
    seasonEnd,
    before ? may - 1 : seasonEnd,
  );
  const ahead = fishSeasonDays(day + 1, last);
  if (ahead <= 0) return 0;
  const perDay = caught / Math.max(1, fishSeasonDays(quotaStart, day));
  return Math.min(left, perDay * ahead) * SMALL_GAME.fish.edible;
}

/**
 * Odhad zítřejšího úlovku pro výhled nasycení (kg masa ryb a zvěřiny z ok v den `day` – diet.md, Co
 * hráč vidí; Martin 8. 12. 2026): ryby i oka se chytají z volné práce až ten den, výhled je proto
 * odhadne průměrem toho, co ves skutečně chytila za posledních 7 dní před `day`
 * (`SmallGameState.recent` ÷ `SMALL_GAME.outlookDays`) – jen druh, který se v den `day` chytá
 * (duben–listopad ryby, prosinec–březen oka), a 0, když v den `day` není co chytit (pod polovinou
 * stropu, po kvótě – `smallGameCapacity`). Jen pro zobrazení: simulace ani rozhodování vsi ho nečtou.
 */
export function smallGameOutlookKg(state: VillageState, day: number): MeatOrigin {
  const recent = state.wildlife?.smallGame?.recent;
  if (!recent || smallGameCapacity(state, day) <= EPSILON) return { fishKg: 0, gameKg: 0 };
  const kind = kindOf(day);
  const from = day - SMALL_GAME.outlookDays;
  let kg = 0;
  for (const r of recent) {
    if (r.kind === kind && r.day >= from && r.day < day) kg += r.meatKg;
  }
  const perDay = kg / SMALL_GAME.outlookDays;
  return kind === 'fish' ? { fishKg: perDay, gameKg: 0 } : { fishKg: 0, gameKg: perDay };
}

/** Úlovek posledních dní (výhled nasycení): dny starší než 7 dní před `day` vypadnou. */
function pruneRecent(sg: SmallGameState | undefined, day: number): void {
  if (!sg?.recent) return;
  const kept = sg.recent.filter((r) => r.day > day - SMALL_GAME.outlookDays);
  if (kept.length > 0) sg.recent = kept;
  else delete sg.recent;
}

function ensureState(w: NonNullable<VillageState['wildlife']>): SmallGameState {
  return (w.smallGame ??= {
    today: null,
    year: { fishKg: 0, hares: 0, meatKg: 0, days: 0 },
  });
}

/**
 * Chytání dne z volné práce `labor` (člověkodny; mutuje stav): kdo chytá, jde po tůních (nejvýš 3
 * na tůň), úlovek podle stavu zvěře (× zásoba ÷ strop), biomasa a zajíci ubydou, maso jde jako čerstvé
 * (`freshMeatKg`, jí se dnes napřed) bez práce porážky; chytá se jen do roční kvóty. Ryby i oka se chytají vždy (diet.md – Ryby a drobná zvěř). Vrací, kolik
 * práce spotřebovalo a jak se rozdělila po tůních.
 */
export function smallGameDay(state: VillageState, day: number, labor: number): SmallGameResult {
  const w = state.wildlife;
  pruneRecent(w?.smallGame, day);
  if (!w || labor <= EPSILON) return NONE;
  const capacity = smallGameCapacity(state, day);
  if (capacity <= EPSILON) return NONE;
  const kind = kindOf(day);
  // ryby i oka se chytají vždy, kdykoli je čas (diet.md – Ryby a drobná zvěř; kožešiny hides-honey.md)
  const manDays = Math.min(labor, capacity);
  const hours = manDays * SMALL_GAME.hoursPerManDay;
  const sg = ensureState(w);
  sg.quota = { ...quotaOf(w) };
  let meat = 0;
  let kg = 0;
  if (kind === 'fish') {
    const { stock, cap } = stockOf(state, 'fish');
    const share = Math.min(1, stock / cap);
    // loví se jen do roční kvóty a nad polovinu stropu – vodu ves nevyloví
    kg = Math.min(
      hours * SMALL_GAME.fish.kgPerHour * share,
      stock - cap * SMALL_GAME.minStockShare,
      quotaLeft(state, 'fish'),
    );
    w.fishKg -= kg;
    meat = kg * SMALL_GAME.fish.edible;
    sg.year.fishKg += kg;
  } else {
    // oka chytají zajíce i lišky ze stejných hodin, každý druh svým vzorcem a do své kvóty
    let hares = 0;
    if (catchable(state, 'hares')) {
      const { stock, cap } = stockOf(state, 'snare');
      hares = Math.min(
        hours * SMALL_GAME.snares.perHour * Math.min(1, stock / cap),
        stock - cap * SMALL_GAME.minStockShare,
        quotaLeft(state, 'hares'),
      );
      w.hares -= hares;
      sg.year.hares += hares;
    }
    let foxes = 0;
    if (catchable(state, 'foxes')) {
      const { stock, cap } = foxStock(w);
      foxes = Math.min(
        hours * SMALL_GAME.snares.foxPerHour * Math.min(1, stock / cap),
        stock - cap * SMALL_GAME.minStockShare,
        quotaLeft(state, 'foxes'),
      );
      w.foxes = stock - foxes;
      sg.year.foxes = (sg.year.foxes ?? 0) + foxes;
    }
    kg = hares;
    meat = hares * SMALL_GAME.snares.meatKg;
    addWildFurs(state, hares + foxes);
  }
  state.freshMeatKg = (state.freshMeatKg ?? 0) + meat;
  // původ pro rozpis nasycení – ryby, oka zvěřina (diet.md – Co hráč vidí)
  addMeatOrigin(state, 'fresh', kind === 'fish' ? 'fish' : 'game', meat);
  sg.year.meatKg += meat;
  sg.year.days += 1;
  // úlovek dne pro odhad zítřka ve výhledu nasycení (jen zobrazení – simulace ho nečte)
  if (meat > EPSILON) (sg.recent ??= []).push({ day, kind, meatKg: meat });
  // rybáři po tůních (nejvýš 3 na tůň, nejbližší ke vsi napřed); oka po tůních stejně
  const count = Math.min(capacity, Math.max(1, Math.ceil(manDays - EPSILON)));
  const perPool: number[] = [];
  for (let left = count, i = 0; left > 0; i++, left -= SMALL_GAME.maxPerPool) {
    perPool[i] = Math.min(SMALL_GAME.maxPerPool, left);
  }
  sg.today = { day, kind, pools: perPool, kg };
  const shares: SmallGameShare[] = perPool.map((n, index) => ({
    activity: kind,
    target: kind === 'fish' ? { kind: 'pool', index } : { kind: 'village' },
    manDays: (manDays * n) / count,
  }));
  return { manDays, shares };
}
