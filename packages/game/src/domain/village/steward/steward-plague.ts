// Správce při moru chce hlídky (disasters.md – Mor, Zavřená ves; patrols.md – Pravidla 10,
// Rozhodnutí plánu 11; plán 2026-12-05-patrols – Úloha 7; Martin 4. 12. 2026 – Otázka 2: „ok“ – za
// hráče zavírá správce, když ví o moru do `PLAGUE.newsMaps` map). Kontrola je levná, běží každý den
// (i mimo den správce): zpráva o moru do 3 map (`plagueNewsNear` – zprávy vsi) nebo mor ve vsi → správce týž den chce
// hlídky (`stewardGuards.wanted`); po `PLAGUE.reopenDays` dnech bez zprávy a bez moru (první čistý
// den `clearSince`; návrh Clauda) je odvolává. Hlídky posílá a odvolává úloha světa
// (`stepStewardGuards`) a ves zavře a otevře teprve hlídka (`patrol-closure` – village-closed.ts).
// Odvolání skončí, až ves nezavírají hlídky správce – pak `stewardGuards` zmizí. Vypnutý správce
// nové hlídky nechce, ale ty své po konci moru odvolá a ves, kterou zavřel, otevře (patrols.md –
// Pravidla 11 „po konci moru je odvolá“; disasters.md – Mor, bod 12; CR 2026-12-15).

import { PLAGUE } from '../rules/rules-contagion';
import { plagueNewsNear } from '../disasters/plague-news';
import { openVillage } from '../disasters/village-closed';
import type { VillageState } from '../types';

/**
 * Hrozí ves mor: ves ví o moru do `PLAGUE.newsMaps` map (poslední zpráva o té vsi – news.md – Mor,
 * bod 3), nebo mor ve vsi?
 */
export function plagueThreat(state: Pick<VillageState, 'plague' | 'tidings'>): boolean {
  if (state.plague) return true;
  return plagueNewsNear(state);
}

/**
 * Denní kontrola správce (mutuje stav, kroniku doplní). Vypnutý správce jen dokončí, co začal: hlídky,
 * které chtěl, po `PLAGUE.reopenDays` dnech bez hrozby odvolá a ves, kterou zavřel, otevře; nové
 * nechce. Ves s vypnutým správcem bez jeho hlídek a jeho zavření se nemění.
 */
export function plagueGateStep(state: VillageState, day: number): void {
  const on = state.steward?.on === true;
  if (!on && state.stewardGuards === undefined && state.closed?.by !== 'steward') return;
  adoptLoneClosure(state);
  const guards = state.stewardGuards;
  if (plagueThreat(state)) {
    if (guards?.wanted === true) delete guards.clearSince;
    else if (on) state.stewardGuards = { wanted: true, since: day };
    return;
  }
  if (guards === undefined) return;
  if (guards.wanted) {
    guards.clearSince ??= day;
    if (day - guards.clearSince >= PLAGUE.reopenDays) {
      state.stewardGuards = { wanted: false, since: day };
    }
    return;
  }
  const closed = state.closed;
  if (closed?.by === 'steward' && closed.patrol === true) return; // hlídky správce ještě stojí
  // ves zavřenou správcem bez hlídek (před Úlohou 7) otevře správce sám
  if (closed?.by === 'steward') state.chronicle.push(...openVillage(state, day, 'steward'));
  delete state.stewardGuards;
}

/**
 * Ves zavřená správcem bez hlídek (`plagueGateStep` před Úlohou 7): odpočet otevření převezmou hlídky
 * správce – chce je od zavření, s prvním čistým dnem zavření. Jinak nic.
 */
function adoptLoneClosure(state: VillageState): void {
  const closed = state.closed;
  if (closed?.by !== 'steward' || closed.patrol === true || state.stewardGuards) return;
  const { clearSince } = closed;
  delete closed.clearSince;
  state.stewardGuards = {
    wanted: true,
    since: closed.since,
    ...(clearSince !== undefined ? { clearSince } : {}),
  };
}
