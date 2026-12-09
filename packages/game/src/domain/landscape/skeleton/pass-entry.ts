import type { EdgeSide } from '../terrain';
import { portTile } from './ports-map';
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
