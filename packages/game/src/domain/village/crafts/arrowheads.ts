import { ARROWHEAD } from '../rules';
import type { VillageState } from '../types';
import { bowyerTargets } from './bowyer';
import { FORGE } from './iron-rates';

// Hroty od kováře (archery.md – Lukař, Hroty; plán luku – Úloha 9): lukař výheň nemá, hroty mu kove
// kovář vlastní vsi z hřiven a uhlí jako zakázku před nástroji (`workSmith` v crafts.ts), ves bez
// kováře je koupí výpravou vesničanů u kováře vsi okolí jako nástroje (`villager-trips.ts` –
// `MarketTrip.arrowheads`). Hotové hroty leží v dílně lukaře (`CraftStocks.arrowheads`).

/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;

/** Kg železa jednoho hrotu. */
const HEAD_KG = ARROWHEAD.ironG / 1000;

/**
 * Hroty, které lukař potřebuje na šípy do potřeby, bez hrotů v dílně (archery.md – Pravidla 6.10):
 * jeden hrot na šíp, který vsi chybí (`bowyerTargets`). Ves bez obývané dílny lukaře nechce nic.
 */
export function arrowheadsWanted(state: VillageState, day: number): number {
  // obývaná dílna lukaře (bez importu `crafts.ts` – cyklus modulů)
  const occupied = new Set(state.people.map((p) => p.dwellingId));
  if (!state.dwellings.some((d) => d.workshop?.craft === 'bowyer' && occupied.has(d.id))) return 0;
  return Math.max(0, bowyerTargets(state, day).arrows - Math.floor(state.crafts?.arrowheads ?? 0));
}

/** Hřivny na `count` hrotů (kg – 8 g železa na hrot, 1,2 kg hřiven na kg výrobku). */
export function arrowheadBarsKg(count: number): number {
  return count * HEAD_KG * FORGE.barsKgPerKg;
}

/** Kg železa v `count` hrotech (cena na trhu jako nástroje na kg). */
export function arrowheadKg(count: number): number {
  return count * HEAD_KG;
}

/** Uhlí na `count` hrotů (kg – jako kování nástrojů, 2,5 kg na kg výrobku). */
export function arrowheadCharcoalKg(count: number): number {
  return count * HEAD_KG * FORGE.charcoalKgPerKg;
}

/** Kolik hrotů je v `kg` železa (celé kusy; zaokrouhlení proti chybám desetinných čísel). */
export function arrowheadsInKg(kg: number): number {
  return Math.floor(kg / HEAD_KG + 1e-6);
}

/** Práce kováře na `count` hrotů (čd vyučeného; výkon dílny ji prodlouží). */
export function arrowheadManDays(count: number, skill = 1): number {
  return count / ARROWHEAD.perManDay / Math.max(EPSILON, skill);
}

/** Výsledek kování hrotů za den: kolik kusů, práce (čd) a spálené uhlí (kg). */
export interface ArrowheadStep {
  count: number;
  labor: number;
  charcoalKg: number;
}

/**
 * Kování hrotů z hřiven (mutuje se až ve volající dílně): nejvýš `wanted` kusů, kolik dovolí práce
 * `labor` při výkonu `skill`, hřivny `barsKg` a uhlí `charcoalKg` (Infinity = kolik by spálil).
 */
export function arrowheadStep(input: {
  labor: number;
  skill: number;
  wanted: number;
  barsKg: number;
  charcoalKg: number;
}): ArrowheadStep {
  const perHead = arrowheadManDays(1, input.skill);
  const count = Math.max(
    0,
    Math.min(
      Math.floor(input.wanted + EPSILON),
      Math.floor(input.labor / perHead + EPSILON),
      Math.floor(input.barsKg / arrowheadBarsKg(1) + EPSILON),
      Math.floor(input.charcoalKg / (HEAD_KG * FORGE.charcoalKgPerKg) + EPSILON),
    ),
  );
  return { count, labor: count * perHead, charcoalKg: arrowheadCharcoalKg(count) };
}

/**
 * Kolik hrotů ves ještě shání nákupem (kusy – archery.md – Hroty): potřeba lukaře (`arrowheadsWanted`)
 * bez hrotů, které vezou výpravy vesničanů na cestě (`MarketTrip.arrowheads`).
 */
export function arrowheadsShort(state: VillageState, day: number): number {
  let heads = arrowheadsWanted(state, day);
  if (heads <= 0) return 0;
  for (const e of state.trade?.expeditions ?? []) {
    if (e.kind === 'market' && e.by === 'villagers') heads -= e.market?.arrowheads ?? 0;
  }
  return Math.max(0, heads);
}
