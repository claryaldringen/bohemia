// Kdy jde vinici založit (docs/design/wine.md – Kdy víno přijde): jakmile ves zná novinku
// `vineyard` – rok poznání podle mapy (discoveries.md; prostřední rok 850, Martin 3. 12. 2026:
// „850“). Čistá funkce bez I/O – vzor `dwellingYearReason`.
import { knowsDiscovery, NOT_YET_KNOWN, type KnownDiscoveries } from '../core/discoveries';

/** Důvod, proč vinice v den `day` ještě nejde (ves vinici nezná – `NOT_YET_KNOWN`), jinak null. */
export function vineyardYearReason(day: number, known: KnownDiscoveries): string | null {
  return knowsDiscovery(known, 'vineyard', day) ? null : NOT_YET_KNOWN;
}
