import { describeWorld, surroundingCells } from '../domain/world';
import type { CellReport, WorldDescription } from '../domain/world';
import type { HouseRepository } from './houses';
import type { SettlementRepository } from './settlements';
import type { VillageRepository } from './villages';
import type { WorldDirectory } from './world-directory';
import { snapshotsOn, type WorldReportRepository } from './world-reports';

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
  const cells = surroundingCells([...own, { x: home.worldCell.x, y: home.worldCell.y }]);
  const snapshots = await snapshotsOn(deps, cells, input.today);
  const near: CellReport[] = cells.map((cell) => ({
    cell,
    day: input.today,
    source: 'near',
    settlement: snapshots.get(`${cell.x},${cell.y}`) ?? null,
  }));
  await deps.reports.merge(house.id, near);

  const description = describeWorld({
    worldSeed: deps.worldSeed,
    home: { x: home.worldCell.x, y: home.worldCell.y },
    today: input.today,
    reports: await deps.reports.ofHouse(house.id),
  });
  return { ok: true, description };
}
