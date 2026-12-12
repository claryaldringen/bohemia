import type { VillageState } from '../types';
import { gateStands, type FortGate } from './gates';
import { segmentBuilt } from './life';
import type { Fortification } from './types';

// Stav brány otevřená / zavřená (fortifications.md – Kdo zavírá bránu; plán 2026-12-12-gate-control
// – Rozhodnutí plánu 1, 10 a 11): zavřít a otevřít jde jen bránu, která stojí na postaveném dílu;
// správce zavírá všechny takové otevřené a otevírá jen ty, které zavřel sám.

/** Jde bránu zavřít a otevřít – stojí (není zbořená) a její díl je postavený a nezbořený? */
export function gateUsable(fort: Pick<Fortification, 'segments'>, gate: FortGate): boolean {
  if (!gateStands(gate)) return false;
  const seg = fort.segments.find((s) => s.index === gate.segment);
  return seg !== undefined && segmentBuilt(seg) && seg.demolishedDay === undefined;
}

/** Má ves bránu, o které správce rozhoduje – použitelnou a nezavřenou hráčem (`gateUsable`)? */
export function stewardHasGate(state: Pick<VillageState, 'fortifications'>): boolean {
  return (state.fortifications ?? []).some((f) =>
    f.gates.some((g) => g.closed !== 'player' && gateUsable(f, g)),
  );
}

/**
 * Správce zavře nebo otevře brány vsi (událost `steward-gates`; mutuje stav): `closed` – každá
 * použitelná otevřená brána dostane `closed: 'steward'`; jinak se otevřou jen brány zavřené
 * správcem – brána zavřená hráčem zůstane zavřená. Idempotentní.
 */
export function stewardGates(state: VillageState, closed: boolean): void {
  for (const fort of state.fortifications ?? []) {
    for (const gate of fort.gates) {
      if (closed && gate.closed === undefined && gateUsable(fort, gate)) gate.closed = 'steward';
      if (!closed && gate.closed === 'steward') delete gate.closed;
    }
  }
}
