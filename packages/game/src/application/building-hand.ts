import { buildingsAtHand } from '../domain/war/building-access';
import type { GridCell } from '../domain/village/people/world-grid';
import type { CaptureRef } from '../domain/village/types';
import type { JourneyState } from '../domain/war';
import type { JourneyCells } from './campaigns';
import type { HouseRepository } from './houses';
import type { JourneyRepository } from './journeys';
import { partiesOnCell } from './party-presence';
import type { PlayerVillagesDeps } from './player-villages';
import type { VillageRecord } from './villages';
import type { WarRepository } from './wars';

// Budovy cizí vsi k dispozici na mapě výpravy (plán Dobývání budov – Úloha 4 a 6; Rozhodnutí plánu
// 1): ověření Vejít a Zapálit a pohled `ExpeditionView.atHand`. Táž pravidla jako `buildingsAtHand`
// jádra – ves je na mapě, její rod je ve válce s rodem výpravy a uvnitř nejsou lidé jiného rodu.

export interface BuildingHandDeps {
  villages: { find(villageId: string): Promise<VillageRecord | null> };
  settlements: PlayerVillagesDeps['settlements'];
  houses: Pick<HouseRepository, 'activeOf'>;
  cells: JourneyCells;
  wars: Pick<WarRepository, 'activeBetween'>;
  journeys: Pick<JourneyRepository, 'onCell' | 'checkpoint'>;
}

/**
 * Budovy vsi `villageId` na mapě `cell` k dispozici výpravě `journey` (`buildingsAtHand` v pořadí
 * `enterableBuildings`); `elsewhere` – ves není na té mapě, nemá rod, patří rodu výpravy, nebo jde
 * o výpravu místní mřížky; `not-at-war` – rod vsi není ve válce s rodem výpravy.
 */
export async function buildingsAtHandOn(
  deps: BuildingHandDeps,
  journey: JourneyState,
  cell: GridCell,
  villageId: string,
): Promise<{ ok: true; refs: CaptureRef[] } | { ok: false; reason: 'elsewhere' | 'not-at-war' }> {
  if (journey.localGrid) return { ok: false, reason: 'elsewhere' };
  const map = await deps.cells.mapOf(cell);
  if (!map.villageIds.includes(villageId)) return { ok: false, reason: 'elsewhere' };
  const host = await deps.villages.find(villageId);
  const settlement = host ? await deps.settlements.find(host.settlementId) : null;
  const house = settlement ? await deps.houses.activeOf(settlement.ownerId) : null;
  if (!host || !house || house.id === journey.houseId) return { ok: false, reason: 'elsewhere' };
  if ((await deps.wars.activeBetween(journey.houseId, house.id)) === null) {
    return { ok: false, reason: 'not-at-war' };
  }
  const facts = await partiesOnCell(deps, cell, journey.id);
  return { ok: true, refs: buildingsAtHand(journey, villageId, host.state, facts) };
}
