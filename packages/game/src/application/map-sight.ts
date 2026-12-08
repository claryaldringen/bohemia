import {
  continuationsOf,
  mapFordsClosed,
  marchGrid,
  type CampaignState,
  type MarchGrid,
  type SeenCell,
} from '../domain/war';
import type { GridCell } from '../domain/village/people/world-grid';
import type { CampaignCells } from './campaigns';
import type { HouseRepository } from './houses';
import type { KnowledgeRepository } from './knowledge';
import type { VillageRepository } from './villages';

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

/**
 * Znalost rodu hráče o mapě cíle tažení (plán 2026-11-13 – Úloha 11) – jeden dotaz na pohled. Rod
 * vůdce je ve stavu tažení (`houseId`); vazal ve službě vidí znalost svého rodu, bod bez `houseId`
 * rod hráče. Bez úložiště znalosti nebo rodu null.
 */
export function knowledgeOfTarget(
  deps: KnowledgeOfTargetDeps,
  state: CampaignState,
  playerId: string,
): Promise<SeenCell | null> {
  return knowledgeOfCell(deps, state, playerId, state.target.cell);
}

/**
 * Znalost rodu hráče o mapě `cell` (Úloha 12b – mapa po cestě, kde vojsko stojí) – jeden dotaz,
 * rod jako u `knowledgeOfTarget`.
 */
export async function knowledgeOfCell(
  deps: KnowledgeOfTargetDeps,
  state: CampaignState,
  playerId: string,
  cell: GridCell,
): Promise<SeenCell | null> {
  if (!deps.knowledge) return null;
  const own = state.playerId === playerId ? state.houseId : undefined;
  const houseId = own ?? (await deps.houses?.activeOf(playerId))?.id;
  return houseId === undefined ? null : deps.knowledge.of(houseId, cell);
}

/** Mřížka mapy cíle v den tažení (dohled v lese) – jako ji bere boj (`gridOf`). */
export function sightGrid(
  deps: MapGridDeps,
  state: Pick<CampaignState, 'target' | 'day'>,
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
  const villageId = map.villageIds[0];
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
