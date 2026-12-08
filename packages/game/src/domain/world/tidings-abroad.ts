// Novinky z ciziny (docs/design/news.md – Objevy z ciziny; plán zpráv 2026-12-08 – Úloha 2) –
// čisté funkce. Cizina za hranicí zná novinku od roku jejího vzniku (`discoveryOrigin`) s návazností
// (discoveries.md – Návaznost); karavana vjede s novinkami, které cizina zná v roce vjezdu.

import { dateOfDayIndex } from '../calendar';
import { discoveryYearsAt, type DiscoveryYears } from './discoveries';
import { DISCOVERIES, type Discovery } from './rules-discoveries';
import type { TidingFact } from './tidings';

/** Roky ciziny podle seedu světa – pro seed pevné, počítá se jednou. */
const abroadYearsBySeed = new Map<number, DiscoveryYears>();

/**
 * Roky ciziny všech novinek: rok vzniku, nejméně rok předchůdkyně – týž výpočet jako mapa
 * odříznutého nováčka (`discoveryYearsAt` bez políčka).
 */
function abroadYears(worldSeed: number): DiscoveryYears {
  let years = abroadYearsBySeed.get(worldSeed);
  if (years === undefined) {
    years = discoveryYearsAt(worldSeed, null);
    abroadYearsBySeed.set(worldSeed, years);
  }
  return years;
}

/**
 * Rok, od kterého novinku zná cizina (news.md – Objevy z ciziny): rok vzniku
 * (`discoveryOrigin(...).year`), nejméně rok předchůdkyně (`DISCOVERY_PREREQUISITE`).
 */
export function abroadDiscoveryYear(worldSeed: number, d: Discovery): number {
  return abroadYears(worldSeed)[d];
}

/**
 * Novinky, které cizina zná v den `day` – s rokem ciziny ≤ rok dne, v pořadí `DISCOVERIES`
 * (s novinkou i její předchůdkyně).
 */
export function abroadTidings(worldSeed: number, day: number): TidingFact[] {
  const year = dateOfDayIndex(day).year;
  const years = abroadYears(worldSeed);
  return DISCOVERIES.filter((d) => years[d] <= year).map((d) => ({
    kind: 'discovery',
    discovery: d,
  }));
}
