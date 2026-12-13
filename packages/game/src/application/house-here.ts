import type { GridCell } from '../domain/village/people/world-grid';
import type { JourneyState } from '../domain/war';
import type { BuildingHandDeps } from './building-hand';

// Ves vlastního rodu výpravy na mapě skupiny (plán Dobytí vsi, fáze 1 – Úloha 5): kam se neozbrojení
// nastěhují a kde stojí „Vejít neozbrojených“. Táž otázka jako `houseVillageOn` jádra – ves na mapě
// `cell`, jejíž vlastník je v rodu výpravy (`JourneyState.houseId`); první taková.

/** Rod vsi `villageId` (rod vlastníka sídla – jako `alarmOf(v).houseId` jádra); neznámá ves či bez rodu – null. */
export async function villageHouseId(
  deps: Pick<BuildingHandDeps, 'villages' | 'settlements' | 'houses'>,
  villageId: string,
): Promise<string | null> {
  const host = await deps.villages.find(villageId);
  const settlement = host ? await deps.settlements.find(host.settlementId) : null;
  const house = settlement ? await deps.houses.activeOf(settlement.ownerId) : null;
  return house?.id ?? null;
}

/** Ves rodu výpravy na mapě `cell`; žádná (nebo výprava místní mřížky) – null. */
export async function houseVillageHere(
  deps: Pick<BuildingHandDeps, 'villages' | 'settlements' | 'houses' | 'cells'>,
  journey: Pick<JourneyState, 'houseId' | 'localGrid'>,
  cell: GridCell,
): Promise<string | null> {
  if (journey.localGrid) return null;
  for (const villageId of (await deps.cells.mapOf(cell)).villageIds) {
    const houseId = await villageHouseId(deps, villageId);
    if (houseId !== null && houseId === journey.houseId) return villageId;
  }
  return null;
}
