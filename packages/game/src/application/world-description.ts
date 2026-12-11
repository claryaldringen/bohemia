import { describeWorld, landscapeGist, surroundingCells } from '../domain/world';
import type { CellGist, CellReport, WorldDescription } from '../domain/world';
import type { CellLandscapeLookup } from './caravans';
import type { GridCell } from '../domain/village';
import type { HouseRepository } from './houses';
import { relationsOf } from './house-relations';
import type { VassalageRepository } from './vassalages';
import type { WarRepository } from './wars';
import type { SettlementRepository } from './settlements';
import type { VillageRepository } from './villages';
import type { WorldDirectory } from './world-directory';
import {
  gistOf,
  snapshotsOfRows,
  type CellSettlementRow,
  type WorldReportRepository,
} from './world-reports';

// Popis světa pro hráče (world-description.md; plán 2026-12-04 – Úloha 5): při každém otevření
// se zapíše okolí živých vsí rodu (zprávy `near`) a z mapy vsi a znalosti celého rodu se složí
// popis. Znalost rodu je soukromá – správce cizí vsi popis nevidí (jako přehled trhu).

export interface WorldDescriptionDeps {
  readonly worldSeed: number;
  readonly reports: WorldReportRepository;
  readonly worldDirectory: Pick<WorldDirectory, 'entriesOf'>;
  readonly houses: Pick<HouseRepository, 'activeOf'>;
  readonly settlements: Pick<SettlementRepository, 'find' | 'listActive'>;
  readonly villages: Pick<VillageRepository, 'find'>;
  /**
   * Krajina mapy pro ráz krajiny okolí (Úloha 12) – jen políčkům, jejichž zpráva ho ještě nemá;
   * krajina se nikde nedrží (ráz se zapíše do zprávy). Bez něj okolí ráz nenese.
   */
  readonly cellLandscape?: CellLandscapeLookup;
  /** Vazalství a války pro vztah vsí k rodu (`relationsOf`); bez nich popis vztah neříká. */
  readonly vassalages?: Pick<VassalageRepository, 'activeOf'>;
  readonly wars?: Pick<WarRepository, 'activeOf'>;
}

export type WorldDescriptionResult =
  | { readonly ok: true; readonly description: WorldDescription }
  | { readonly ok: false; readonly reason: 'not-house' | 'isolated' };

/**
 * Zapíše okolí živých vsí rodu (`near`, dnešní den) a vrátí popis z mapy vsi `villageId`.
 * Ves není rodu hráče (i správce cizí vsi – `actorId` ≠ `playerId`) – `not-house`; ves bez
 * políčka světa (odříznutá krajina) – `isolated`. Jeden `ofHouse` a jeden `settlementsOn`.
 */
export async function describeWorldFor(
  deps: WorldDescriptionDeps,
  input: { playerId: string; villageId: string; today: number; actorId?: string },
): Promise<WorldDescriptionResult> {
  if (input.actorId !== undefined && input.actorId !== input.playerId) {
    return { ok: false, reason: 'not-house' };
  }
  const record = await deps.villages.find(input.villageId);
  const home = record ? await deps.settlements.find(record.settlementId) : null;
  if (!home || home.ownerId !== input.playerId) return { ok: false, reason: 'not-house' };
  const house = await deps.houses.activeOf(input.playerId);
  if (!house) return { ok: false, reason: 'not-house' };
  if (home.worldCell === null) return { ok: false, reason: 'isolated' };

  // okolí: mapa každé živé vsi rodu s 8 sousedy (odříznutá sídla políčko světa nemají)
  const own = (await deps.settlements.listActive(input.playerId)).flatMap((s) =>
    s.worldCell === null ? [] : [{ x: s.worldCell.x, y: s.worldCell.y }],
  );
  const cells = surroundingCells(deps.worldSeed, [
    ...own,
    { x: home.worldCell.x, y: home.worldCell.y },
  ]);
  const rows = await deps.reports.settlementsOn(cells);
  const snapshots = await snapshotsOfRows(deps, rows, cells, input.today);
  const gists = await missingGists(deps, house.id, cells, own, rows);
  const near: CellReport[] = cells.map((cell) => ({
    cell,
    day: input.today,
    source: 'near',
    settlement: snapshots.get(`${cell.x},${cell.y}`) ?? null,
    ...gistOf(gists, cell),
  }));
  await deps.reports.merge(house.id, near);

  const description = describeWorld({
    worldSeed: deps.worldSeed,
    home: { x: home.worldCell.x, y: home.worldCell.y },
    today: input.today,
    reports: await deps.reports.ofHouse(house.id),
    // vztah je dnešní (živá vazalství a války), ne ze staré zprávy
    ...(deps.vassalages && deps.wars
      ? { relations: await relationsOf({ vassalages: deps.vassalages, wars: deps.wars }, house.id) }
      : {}),
  });
  return { ok: true, description };
}

/**
 * Ráz krajiny políček okolí, jejichž zpráva ho nemá (Úloha 12): krajina přes `cellLandscape`
 * (mapa se sídlem z uloženého seedu, prázdná z kostry světa), vlastní mapy vsí rodu se přeskočí –
 * ráz se píše jen o sousedech. Druhé otevření už krajinu nezjišťuje.
 */
async function missingGists(
  deps: Pick<WorldDescriptionDeps, 'reports' | 'cellLandscape'>,
  houseId: string,
  cells: readonly GridCell[],
  own: readonly GridCell[],
  rows: readonly CellSettlementRow[],
): Promise<Map<string, CellGist>> {
  const gists = new Map<string, CellGist>();
  const lookup = deps.cellLandscape;
  if (lookup === undefined) return gists;
  const known = new Set(
    (await deps.reports.ofHouse(houseId)).flatMap((r) =>
      r.gist === undefined ? [] : [`${r.cell.x},${r.cell.y}`],
    ),
  );
  const ownKeys = new Set(own.map((c) => `${c.x},${c.y}`));
  const settlementIds = new Map(rows.map((r) => [`${r.cell.x},${r.cell.y}`, r.settlementId]));
  for (const cell of cells) {
    const key = `${cell.x},${cell.y}`;
    if (known.has(key) || ownKeys.has(key)) continue;
    const landscape = await lookup(cell, settlementIds.get(key) ?? null);
    if (landscape !== null) gists.set(key, landscapeGist(landscape));
  }
  return gists;
}
