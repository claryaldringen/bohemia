import {
  TRAVEL_MAP_MILLI_DAYS,
  travelStages,
  villageCrossingMilliDays,
} from '../../world/travel-tempo';
import { TEAM_TRAVEL } from '../rules/rules-roads';
import type { VillageState } from '../types';
import { villageTravelFacts } from './trail-crossing';

// Úseky cesty od domovské vsi a dny člunem (travel.md – Pravidla 1; plán 2026-12-05-travel-tempo –
// Návrh Clauda 1, 2 a 4). Domovskou mapu zná ves ze svého stavu (stezka kostry), ostatní mapy
// dostane volající z faktů jejich souhrnů (`villageCrossingMilliDays`).

/**
 * Úseky cesty z domovské vsi (`travelStages`): přejezd domovské mapy ze stezky kostry vsi
 * (`villageTravelFacts`, bez ní typická mapa) a přejezdy dalších map cesty `crossings` v pořadí
 * cesty – poslední je cílová mapa. Bez dalších map cesta uvnitř domovské mapy (jedna polovina).
 */
export function homeTravelStages(
  state: Pick<VillageState, 'trails' | 'roads'>,
  crossings: readonly number[],
): number[] {
  return travelStages([villageCrossingMilliDays(villageTravelFacts(state)), ...crossings]);
}

/**
 * Dny cesty člunem jedním směrem po `riverCells` mapách řeky rychlostí `mps` (Návrh Clauda 4;
 * boats.md – Čísla; Martin 28. 11. 2026: „Realistická čísla“): chůze přes tytéž mapy tempem výprav
 * (`TRAVEL_MAP_MILLI_DAYS` na mapu) v metrech tempa nosičů (`TEAM_TRAVEL.speedMps`) přepočtená
 * rychlostí člunu – člun drží poměr k chůzi. Celé dny nahoru, nejméně 1. Jedno místo pro výpravu
 * na trh i zásilku.
 */
export function boatLegDays(riverCells: number, mps: number): number {
  const walk = Math.max(0, riverCells) * TRAVEL_MAP_MILLI_DAYS * TEAM_TRAVEL.speedMps;
  return Math.max(1, Math.ceil(walk / mps / 1000 - 1e-9));
}
