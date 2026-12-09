import type { EdgeSide } from '../terrain';
import { portTile } from './ports-map';
import { MOUNTAIN_WALL } from './rules-map';
import type { MapSide, SkeletonSlice, SkeletonTrailPort } from './types';

// Průlom horského průsmyku na kostře (premium/relief.ts, skeleton/terrain.ts – `passStream`):
// u kterého bodu stezky smí být a kde v něm pramení potok. Sdílí terén typu (jen server)
// i hledání prvků (server i prohlížeč) – jen celočíselná matematika.

/** Strana okraje terénu u strany mapy – sever = +y = poslední řádek políček (`portTile`). */
const EDGE_SIDE: Readonly<Record<MapSide, EdgeSide>> = { S: 0, N: 1, W: 2, E: 3 };

/** Strana okraje terénu (`EdgeSide`) u strany mapy (`MapSide`). */
export function edgeSideOf(side: MapSide): EdgeSide {
  return EDGE_SIDE[side];
}

/**
 * Body stezky výřezu, kde smí být průlom průsmyku: na své straně mapy samy a aspoň `cornerGap`
 * políček od rohu (masiv po obou stranách průlomu).
 */
export function passEntryTrails(
  slice: SkeletonSlice,
  size: number,
  cornerGap: number,
): SkeletonTrailPort[] {
  return slice.trails.filter(
    (t) =>
      t.at >= cornerGap &&
      t.at <= size - 1 - cornerGap &&
      slice.trails.every((o) => o === t || o.side !== t.side),
  );
}

/**
 * Body stezky výřezu, kde smí být průlom průsmyku (`passEntryTrails`), na stranách k horám
 * (`SkeletonSlice.mountains` – brána: masivy průsmyku na straně hor, world-skeleton.md – Hranice
 * po horách); [] = žádný – průlom se losuje ze všech jako na mapě bez hor.
 */
export function mountainPassEntries(
  slice: SkeletonSlice,
  size: number,
  cornerGap: number,
): SkeletonTrailPort[] {
  const mountains = slice.mountains ?? [];
  return passEntryTrails(slice, size, cornerGap).filter((t) => mountains.includes(t.side));
}

/**
 * Body stezky, ze kterých se losuje průlom průsmyku (`dryTerrain` v `terrain.ts`): na straně
 * k horám (`mountainPassEntries`), když tam některý je, jinak všechny (`passEntryTrails`).
 */
export function passEntryCandidates(
  slice: SkeletonSlice,
  size: number,
  cornerGap: number,
): SkeletonTrailPort[] {
  const toMountains = mountainPassEntries(slice, size, cornerGap);
  return toMountains.length > 0 ? toMountains : passEntryTrails(slice, size, cornerGap);
}

/** Protější strana mapy. */
const OPPOSITE: Readonly<Record<MapSide, MapSide>> = { N: 'S', S: 'N', E: 'W', W: 'E' };

/** Sousední strany u začátku a konce strany – `at` roste od západu (N, S) a od jihu (E, W). */
export const SIDE_ENDS: Readonly<Record<MapSide, readonly [MapSide, MapSide]>> = {
  N: ['W', 'E'],
  S: ['W', 'E'],
  E: ['S', 'N'],
  W: ['S', 'N'],
};

/** Leží bod stezky ve stopě stěny sousední strany k horám (`MOUNTAIN_WALL.footprintCells` od rohu)? */
function underNeighbourWall(
  trail: SkeletonTrailPort,
  mountains: readonly MapSide[],
  size: number,
): boolean {
  const [low, high] = SIDE_ENDS[trail.side];
  const wall = MOUNTAIN_WALL.footprintCells;
  return (
    (mountains.includes(low) && trail.at < wall) ||
    (mountains.includes(high) && trail.at > size - 1 - wall)
  );
}

/**
 * Vejde se na mapu výřezu průsmyk? Průlom se losuje z `passEntryCandidates` – žádný bod = průsmyk
 * nevznikne; průlom naproti horám také ne – ves musí stát `PASS_STREAM.villageEdgeCells` od
 * průlomu i `MOUNTAIN_WALL.villageEdgeCells` od hor (76 + 76 > 127) –, ani ve stopě stěny sousední
 * strany k horám (roh kotliny – potok z průlomu pramení pod masivem a okraje se v mezeře nedotkne,
 * pásmo `water-edges`). Brána, kde se nevejde, průsmyk nenabízí (`worldSeatSlot`; plán
 * 2026-12-09-mountain-border, otázka 3).
 */
export function passFits(slice: SkeletonSlice, size: number, cornerGap: number): boolean {
  const mountains = slice.mountains ?? [];
  const candidates = passEntryCandidates(slice, size, cornerGap);
  return (
    candidates.length > 0 &&
    candidates.every(
      (t) => !mountains.includes(OPPOSITE[t.side]) && !underNeighbourWall(t, mountains, size),
    )
  );
}

/** Bod stezky na okraji terénu: strana a souřadnice podél okraje (políčka). */
export function trailEdgePoint(
  trail: SkeletonTrailPort,
  size: number,
): { side: EdgeSide; along: number } {
  const side = EDGE_SIDE[trail.side];
  const tile = portTile(trail.side, trail.at, size);
  return { side, along: side < 2 ? tile.x : tile.y };
}

/** Pramen potoka průlomu: `gap` políček od bodu stezky ke středu strany. */
export function passStreamStart(
  trail: SkeletonTrailPort,
  size: number,
  gap: number,
): { side: EdgeSide; along: number } {
  const { side, along } = trailEdgePoint(trail, size);
  return { side, along: along + (along < (size - 1) / 2 ? gap : -gap) };
}
