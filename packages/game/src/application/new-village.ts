import { CURRENT_LAYER_VERSIONS, generateAcceptedLandscape } from '../domain/landscape';
import {
  cellLandscapeSeed,
  createSkeletonCache,
  isolatedLandscapeSeed,
  skeletonSlice,
  sonCellNear,
  type OccupiedCell,
  type SkeletonCache,
} from '../domain/world';
import { cellSkeletonVersions, emptyCellLandscape } from './cell-landscape';
import type { HouseRepository } from './houses';
import { DIRECTIONS, SEAT_CELL, neighbourCell, sameCell, type Direction8 } from '../domain/village';
import type { GridCell } from '../domain/village/people/world-grid';
import { routeMaps } from '../domain/war/patrol-route';
import type { NewSettlement, Settlement, SettlementRepository, WorldCell } from './settlements';
import type { VillageRepository } from './villages';

// Sídlo nové mapy pro odchod do nové vsi (migration.md – fáze 4) – sdílí ho odchod hráče
// (`leaveVillage`) i vybavení schránky odchodu syna (`settleStewardDepartures`).

/** Tím směrem už leží vlastní ves hráče. */
export const OWN_MAP_THERE = 'Tím směrem už leží tvoje ves – stěhování mezi vsemi zatím není.';
/** Na cílovém políčku leží mapa jiného hráče. */
export const FOREIGN_MAP_THERE = 'Tam leží ves jiného rodu.';
/** Sídlo, ze kterého se odchází, nemá polohu v mřížce (jen sídelní ji dostane). */
export const NO_WORLD_CELL = 'Tahle mapa nemá místo ve světě – na novou mapu odtud nejde odejít.';
/** Tím směrem vede řeka kostry a v dosahu není volná mapa bez ní (suchá, nebo se stezkou). */
export const NO_DRY_MAP_THERE = 'Tím směrem není volná krajina bez řeky.';

/**
 * Sídlo nové mapy a mapy cesty k němu (`routeMaps(výchozí mapa, mapa sídla)` – ves syna se může
 * uhnout z řeky jinam než na souseda ve směru), nebo důvod, proč tam odejít nejde.
 */
type TargetResult =
  { ok: true; settlement: Settlement; route: GridCell[] } | { ok: false; reason: string };

/**
 * Cíl odchodu bez zápisu: políčko nové mapy, mapy cesty k němu (`routeMaps`) a vlastní sídlo bez
 * vsí na něm (`existing` – použije se znovu; null – sídlo se založí), nebo důvod, proč tam odejít
 * nejde. Sdílí ho odchod (`targetSettlement`) i náhled v okně odchodu (`leaveTargets`).
 */
export type LeaveTarget =
  | { ok: true; cell: GridCell; route: GridCell[]; existing: Settlement | null }
  | { ok: false; reason: string };

type TargetDeps = {
  settlements: SettlementRepository;
  villages: VillageRepository;
  worldSeed: number;
  /** Rod hráče – seed krajiny vsi v místní mřížce odříznutého rodu; bez něj podle hráče. */
  houses?: Pick<HouseRepository, 'activeOf'>;
};

/** Co výběr cíle ve světě čte – jednou pro všechny směry. */
interface WorldLookup {
  /** Mapy všech hráčů s polohou (`occupiedCells`). */
  occupied: readonly OccupiedCell[];
  /** Aktivní sídla hráče (`listActive`). */
  active: readonly Settlement[];
  skeleton: SkeletonCache;
}

/**
 * Sídlo nové mapy ve směru `direction` od sídla `from`: sídelní sídlo bez polohy dostane
 * (0, 0); na sousedním políčku mřížky vznikne nové sídlo s novou krajinou, nebo se použije
 * vlastní sídlo bez vsí, které tam už je (tak, jak je uložené). Vlastní ves tím směrem →
 * OWN_MAP_THERE. Ves syna je jen na suché mapě, nebo na stezce bez řeky (world-skeleton.md –
 * Otevřené otázky 3; markets.md – Rozhodnutí plánu 4, bod 11): na volné políčko s řekou kostry se
 * nejde – ves vznikne na nejbližším bez ní (`sonCell`); krajina a výřez nového sídla `newMap`.
 * Odříznutý rod (newcomers.md) zakládá v místní mřížce – `isolatedTarget`. Se sídlem vrací mapy
 * cesty k němu (`route`) – podle nich jdou lidé, ne podle směru (`migrationRoute`). Cíl vybírá
 * `worldTarget` / `localTarget` – tytéž jako náhled (`leaveTargets`).
 */
export async function targetSettlement(
  deps: TargetDeps,
  from: Settlement,
  playerId: string,
  direction: Direction8,
): Promise<TargetResult> {
  if (from.worldCell === null && from.localCell) {
    return isolatedTarget(deps, from, from.localCell, playerId, direction);
  }
  let cell = from.worldCell;
  if (cell === null) {
    if (!from.isSeat) return { ok: false, reason: NO_WORLD_CELL };
    const placed = await deps.settlements.assignWorldCell(from.id, SEAT_CELL);
    cell = placed?.worldCell ?? null;
    if (cell === null) return { ok: false, reason: NO_WORLD_CELL };
  }
  const lookup = await worldLookup(deps, playerId);
  const target = await worldTarget(deps, lookup, cell, playerId, direction);
  if (!target.ok) return target;
  const { route } = target;
  if (target.existing) return { ok: true, settlement: target.existing, route };
  const created = await deps.settlements.create({
    ownerId: playerId,
    ...newMap(lookup.skeleton, target.cell),
    worldCell: target.cell,
  });
  if (created) return { ok: true, settlement: created, route };
  // souběžný odchod týmž směrem mezitím sídlo založil
  const again = (await deps.settlements.listActive(playerId)).find(
    (s) => s.worldCell !== null && sameCell(s.worldCell, target.cell),
  );
  if (again) return { ok: true, settlement: again, route };
  // políčko mezitím zabral jiný hráč
  return { ok: false, reason: FOREIGN_MAP_THERE };
}

/**
 * Cíle odchodu do všech směrů bez zápisu – náhled v okně odchodu (`leaveRoutes`): totéž políčko,
 * tytéž mapy cesty i tentýž důvod, proč tam odejít nejde, jako pak odchod (`targetSettlement`).
 * Sídelní sídlo bez polohy jde z (0, 0) – polohu dostane až odchodem.
 */
export async function leaveTargets(
  deps: TargetDeps,
  from: Settlement,
  playerId: string,
): Promise<Record<Direction8, LeaveTarget>> {
  const targets = {} as Record<Direction8, LeaveTarget>;
  if (from.worldCell === null && from.localCell) {
    const active = await deps.settlements.listActive(playerId);
    for (const d of DIRECTIONS) targets[d] = await localTarget(deps, active, from.localCell, d);
    return targets;
  }
  const cell = from.worldCell ?? (from.isSeat ? SEAT_CELL : null);
  const lookup = cell === null ? null : await worldLookup(deps, playerId);
  for (const d of DIRECTIONS) {
    targets[d] =
      cell === null || lookup === null
        ? { ok: false, reason: NO_WORLD_CELL }
        : await worldTarget(deps, lookup, cell, playerId, d);
  }
  return targets;
}

/** Mapy hráčů, sídla hráče a kostra světa pro výběr cíle (`worldTarget`). */
async function worldLookup(deps: TargetDeps, playerId: string): Promise<WorldLookup> {
  return {
    occupied: await deps.settlements.occupiedCells(),
    active: await deps.settlements.listActive(playerId),
    skeleton: createSkeletonCache(deps.worldSeed),
  };
}

/**
 * Cíl odchodu ve světě ve směru `direction` od políčka `cell` (`sonCell` – ves se uhne z řeky),
 * bez zápisu: vlastní sídlo s vsí → OWN_MAP_THERE, cizí mapa → FOREIGN_MAP_THERE, v dosahu nic
 * bez řeky → NO_DRY_MAP_THERE.
 */
async function worldTarget(
  deps: Pick<TargetDeps, 'villages'>,
  lookup: WorldLookup,
  cell: GridCell,
  playerId: string,
  direction: Direction8,
): Promise<LeaveTarget> {
  const { occupied, active, skeleton } = lookup;
  const targetCell = sonCell(skeleton, cell, neighbourCell(cell, direction), occupied, playerId);
  if (targetCell === null) return { ok: false, reason: NO_DRY_MAP_THERE };
  const route = routeMaps(cell, targetCell);
  const existing = active.find((s) => s.worldCell !== null && sameCell(s.worldCell, targetCell));
  if (existing) {
    const villages = await deps.villages.listBySettlement(existing.id);
    return villages.length > 0
      ? { ok: false, reason: OWN_MAP_THERE }
      : { ok: true, cell: targetCell, route, existing };
  }
  const foreign = occupied.some((o) => o.ownerId !== playerId && sameCell(o.cell, targetCell));
  if (foreign) return { ok: false, reason: FOREIGN_MAP_THERE };
  return { ok: true, cell: targetCell, route, existing: null };
}

/**
 * Cíl odchodu v místní mřížce odříznutého rodu – soused ve směru `direction` od `from` (cizí mapy
 * tu nejsou), bez zápisu: vlastní sídlo s vsí → OWN_MAP_THERE.
 */
async function localTarget(
  deps: Pick<TargetDeps, 'villages'>,
  active: readonly Settlement[],
  from: GridCell,
  direction: Direction8,
): Promise<LeaveTarget> {
  const cell = neighbourCell(from, direction);
  const route = [{ x: from.x, y: from.y }, cell];
  const existing = active.find((s) => s.localCell && sameCell(s.localCell, cell));
  if (existing) {
    const villages = await deps.villages.listBySettlement(existing.id);
    return villages.length > 0
      ? { ok: false, reason: OWN_MAP_THERE }
      : { ok: true, cell, route, existing };
  }
  return { ok: true, cell, route, existing: null };
}

/**
 * Políčko vsi syna ve směru `target`: obsazené políčko (vlastní sídlo k použití, nebo cizí mapa),
 * suché políčko a políčko se stezkou bez řeky zůstanou; volné políčko s řekou nahradí nejbližší bez
 * řeky a bez cizí mapy (`sonCellNear`) – vlastní sídlo na něm se použije jako na sousedním políčku.
 * Null – v dosahu žádné.
 */
function sonCell(
  skeleton: SkeletonCache,
  from: GridCell,
  target: GridCell,
  occupied: readonly OccupiedCell[],
  playerId: string,
): GridCell | null {
  if (occupied.some((o) => sameCell(o.cell, target))) return target;
  const foreign = (c: GridCell): boolean =>
    occupied.some((o) => o.ownerId !== playerId && sameCell(o.cell, c));
  return sonCellNear(skeleton.worldSeed, from, target, (c) => !foreign(c), skeleton);
}

/**
 * Krajina nové mapy na políčku světa `cell`: se stezkou kostry nebo u hor (suchá mapa se stranami
 * k horám – world-skeleton.md – Hranice po horách) výřez políčka a krajina z něj – tatáž, jakou
 * mělo prázdné políčko (`emptyCellLandscape` – pochod vojska); suchá mapa jako dřív, bez výřezu.
 */
function newMap(
  skeleton: SkeletonCache,
  cell: GridCell,
): Pick<NewSettlement, 'landscapeSeed' | 'layerVersions' | 'skeleton'> {
  const { worldSeed } = skeleton;
  const slice = skeletonSlice(worldSeed, cell, skeleton);
  if (slice === null || slice.rivers.length > 0) {
    const accepted = generateAcceptedLandscape(cellLandscapeSeed(worldSeed, cell));
    return { landscapeSeed: accepted.seed, layerVersions: CURRENT_LAYER_VERSIONS };
  }
  const empty = emptyCellLandscape(worldSeed, cell, CURRENT_LAYER_VERSIONS, skeleton);
  return {
    landscapeSeed: empty.seed,
    layerVersions: cellSkeletonVersions(slice),
    skeleton: slice,
  };
}

/**
 * Odchod v odříznuté krajině (newcomers.md – Odříznutá krajina): soused v místní mřížce rodu,
 * krajina z vlastního seedu (`isolated:<rod>:x,y`); cizí mapy tu nejsou. Při umístění na mapu
 * světa se celý shluk přesune se zachováním vzájemných poloh.
 */
async function isolatedTarget(
  deps: TargetDeps,
  fromSettlement: Settlement,
  from: WorldCell,
  playerId: string,
  direction: Direction8,
): Promise<TargetResult> {
  const target = await localTarget(
    deps,
    await deps.settlements.listActive(playerId),
    from,
    direction,
  );
  if (!target.ok) return target;
  const { cell: targetCell, route } = target;
  if (target.existing) return { ok: true, settlement: target.existing, route };
  const key = (await deps.houses?.activeOf(playerId))?.id ?? playerId;
  const accepted = generateAcceptedLandscape(
    isolatedLandscapeSeed(deps.worldSeed, `${key}:${targetCell.x},${targetCell.y}`),
  );
  const created = await deps.settlements.create({
    ownerId: playerId,
    landscapeSeed: accepted.seed,
    layerVersions: CURRENT_LAYER_VERSIONS,
    localCell: targetCell,
  });
  if (created) return { ok: true, settlement: created, route };
  // rod mezitím umístěn na mapu světa (podmíněný zápis – newcomers.md): odchod pokračuje ve světě
  const moved = await deps.settlements.find(fromSettlement.id);
  if (moved && moved.worldCell !== null) {
    return targetSettlement(deps, moved, playerId, direction);
  }
  // souběžný odchod týmž směrem mezitím sídlo založil (unikátní index místní mřížky)
  const again = (await deps.settlements.listActive(playerId)).find(
    (s) => s.localCell && sameCell(s.localCell, targetCell),
  );
  return again ? { ok: true, settlement: again, route } : { ok: false, reason: OWN_MAP_THERE };
}
