// Provoz ke stavbám (abandonment.md – Opuštěné stavby): cesty za den ke stavbám (hřbitov, modla,
// svatyně, ohrada – `VillageRoutes.visits`, `villageVisits`) se sčítají × dny do
// `VillageRoads.visits` po intervalech sčtu cest (`settleVillageRoads`), takže dopočet po kouscích
// dá totéž.

import type { VillageRoads, VillageState } from '../types';

/**
 * Provoz ke stavbám za interval `days` dní (mutuje `roads.visits`): cesty za den po klíči stavby
 * (`visits`, setiny) × dny. Chybí-li `roads.visits`, založí se od začátku roku cest (`labor.from`).
 */
export function accrueVisits(
  roads: VillageRoads,
  visits: readonly (readonly [string, number])[],
  days: number,
): void {
  const total = (roads.visits ??= { from: roads.labor.from, byKey: [] });
  if (days <= 0) return;
  const sums = new Map(total.byKey);
  for (const [key, trips] of visits) sums.set(key, (sums.get(key) ?? 0) + trips * days);
  total.byKey = [...sums].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

/**
 * Provoz ke stavbám staré vsi (plán cest v2, Úloha 6): chybí-li `visits`, založí se od dalšího dne
 * dopočtu – chátrání staveb pak rozhodne až po roce dat (návrh Clauda – stavby nezačnou chátrat
 * naslepo). Ves bez cest nebo s provozem vrátí týž stav (jednou a idempotentně).
 */
export function withVisitsSeed(state: VillageState): VillageState {
  const roads = state.roads;
  if (!roads || roads.visits) return state;
  return { ...state, roads: { ...roads, visits: { from: state.lastDay + 1, byKey: [] } } };
}
