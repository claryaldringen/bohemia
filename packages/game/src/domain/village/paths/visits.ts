// Provoz ke stavbám (abandonment.md – Opuštěné stavby): trasy s `visit` (hřbitov, modla, svatyně,
// ohrada – `StoredRoute.visit`) sčítají cesty za den × dny do `VillageRoads.visits` po intervalech
// sčtu cest (`settleVillageRoads`), takže dopočet po kouscích dá totéž. Dočasně ze stálých tras –
// s trasami domácností přejde na `VillageRoutes.visits` (plán cest ke stavbám – Úloha 13).

import type { StoredRoute, VillageRoads, VillageState } from '../types';

/**
 * Provoz ke stavbám za interval `days` dní (mutuje `roads.visits`): trasy s `visit` přičtou cesty
 * za den × dny. Chybí-li `visits`, založí se od začátku roku cest (`labor.from`).
 */
export function accrueVisits(
  roads: VillageRoads,
  routes: readonly StoredRoute[],
  days: number,
): void {
  const visits = (roads.visits ??= { from: roads.labor.from, byKey: [] });
  if (days <= 0) return;
  const sums = new Map(visits.byKey);
  for (const route of routes) {
    if (!route.visit) continue;
    sums.set(route.visit, (sums.get(route.visit) ?? 0) + route.trips * days);
  }
  visits.byKey = [...sums].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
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
