// Správce zavírá a otevírá ves při moru (disasters.md – Mor, Zavřená ves; plán
// 2026-12-04-plagues.md – Rozhodnutí plánu, bod 12; Martin 4. 12. 2026 – Otázka 2: „ok“ – za hráče
// zavírá správce, když ví o moru do `PLAGUE.newsMaps` map). Kontrola je levná, běží každý den
// (i mimo den správce): zpráva o moru do 3 map (`plagueNews`) nebo mor ve vsi → ves se zavře týž
// den (`by: 'steward'`). Otevře jen ves, kterou zavřel sám, po `PLAGUE.reopenDays` dnech bez
// zprávy a bez moru (první čistý den si ves zapíše do `closed.clearSince`; návrh Clauda). Ves
// zavřenou hlídkami (`closed.patrol` – patrols.md, Rozhodnutí plánu 10) správce nechá – otevře ji jen
// odchod hlídek.

import { PLAGUE } from '../rules/rules-contagion';
import { closeVillage, isVillageClosed, openVillage } from '../disasters/village-closed';
import type { VillageState } from '../types';

/** Hrozí ves mor: zpráva o moru do `newsMaps` map, nebo mor ve vsi? */
export function plagueThreat(state: Pick<VillageState, 'plague' | 'plagueNews'>): boolean {
  if (state.plague) return true;
  return state.plagueNews?.some((n) => n.cells <= PLAGUE.newsMaps) ?? false;
}

/** Denní kontrola správce (mutuje stav, kroniku doplní); ves s vypnutým správcem se nemění. */
export function plagueGateStep(state: VillageState, day: number): void {
  if (state.steward?.on !== true) return;
  const threat = plagueThreat(state);
  if (!isVillageClosed(state)) {
    if (threat) state.chronicle.push(...closeVillage(state, day, 'steward'));
    return;
  }
  const closed = state.closed;
  if (closed?.by !== 'steward' || closed.patrol === true) return;
  if (threat) {
    delete closed.clearSince;
    return;
  }
  closed.clearSince ??= day;
  if (day - closed.clearSince >= PLAGUE.reopenDays) {
    state.chronicle.push(...openVillage(state, day, 'steward'));
  }
}
