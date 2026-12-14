import { continuationsOf, mapFordsClosed, marchGrid, type MarchGrid } from '../domain/war';
import type { RaidHostState } from '../domain/war/raid-host';
import type { GridCell } from '../domain/village/people/world-grid';
import type { CampaignCells } from './campaigns';
import type { HouseRepository } from './houses';
import type { KnowledgeRepository } from './knowledge';
import type { VillageRepository } from './villages';
import { mapHostId } from '../domain/war/map-host';

// Dohled a znalost cizí mapy (war.md – Mlha války; journey.md – Dohled): mřížka pochodu mapy
// políčka v den (dohled v lese) a co rod hráče o mapě ví – pro válku ve scéně a výpravy.

/** Mezipaměť mřížek pochodu mapy – pohled se ptá často, mřížka se mění po dnech. */
export interface SightGridCache {
  get(key: string): MarchGrid | undefined;
  set(key: string, grid: MarchGrid): void;
}

/** Porty mřížky mapy: mapy políček, vsi a volitelná mezipaměť mřížek. */
export interface MapGridDeps {
  cells: CampaignCells;
  villages: Pick<VillageRepository, 'find'>;
  grids?: SightGridCache;
}

/** Porty znalosti rodu pro pohled útočníka na mapu cíle (plán 2026-11-13 – Úloha 11). */
export interface KnowledgeOfTargetDeps {
  /** Úložiště znalosti rodu; bez něj rod nic neví – pohled jako před Úlohou 11. */
  knowledge?: Pick<KnowledgeRepository, 'of'>;
  /** Rod hráče – vazal ve službě a body bez `houseId`; bez něj jen rod vůdce ze stavu. */
  houses?: Pick<HouseRepository, 'activeOf'>;
}

/** Mřížka mapy cíle v den tažení (dohled v lese) – jako ji bere boj (`gridOf`). */
export function sightGrid(
  deps: MapGridDeps,
  state: Pick<RaidHostState, 'target' | 'day'>,
): Promise<MarchGrid> {
  return mapGrid(deps, state.target.cell, state.day);
}

/**
 * Mřížka pochodu mapy políčka v den `day` – krajina, překážky, první ves na mapě a osy pokračování
 * stezek sousedních vsí (`continuationsOf`; jako `gridOf`).
 */
export async function mapGrid(deps: MapGridDeps, cell: GridCell, day: number): Promise<MarchGrid> {
  const key = `${cell.x},${cell.y}@${day}`;
  const cached = deps.grids?.get(key);
  if (cached) return cached;
  const map = await deps.cells.mapOf(cell);
  const villageId = mapHostId(map);
  const village = villageId === undefined ? null : await deps.villages.find(villageId);
  const state = village?.state ?? null;
  const grid = marchGrid(map.landscape, map.obstacles, state, {
    day,
    trailContinuations: continuationsOf(map, state, day),
    fordsClosed: mapFordsClosed(map, state, day),
  });
  deps.grids?.set(key, grid);
  return grid;
}
