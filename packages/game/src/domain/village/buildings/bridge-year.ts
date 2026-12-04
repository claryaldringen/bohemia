// Kdy jde most postavit (docs/design/bridges.md): dřevěný od novinky `woodenBridge` (prostřední rok
// 800), kamenný od `stoneBridge` (1130) – Martin 4. 12. 2026. Čistá funkce bez I/O – vzor
// `vineyardYearReason`.
import { knowsDiscovery, NOT_YET_KNOWN, type KnownDiscoveries } from '../core/discoveries';
import { BRIDGE_DISCOVERY } from '../rules/rules-bridges';
import type { BridgeKind } from '../types/types-bridges';

/** Důvod, proč most druhu `kind` v den `day` ještě nejde (ves novinku nezná), jinak null. */
export function bridgeYearReason(
  kind: BridgeKind,
  day: number,
  known: KnownDiscoveries,
): string | null {
  return knowsDiscovery(known, BRIDGE_DISCOVERY[kind], day) ? null : NOT_YET_KNOWN;
}
