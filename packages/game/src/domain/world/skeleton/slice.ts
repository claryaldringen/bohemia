import {
  comparePorts,
  type MapSide,
  type SkeletonRiverPort,
  type SkeletonSlice,
  type SkeletonTrailPort,
} from '../../landscape/skeleton/types';
import type { GridCell } from '../../village/people/world-grid';
import {
  Drain,
  drainOf,
  drainTargetOf,
  riverWidthM,
  type SkeletonCache,
  skeletonContext,
  upstreamOf,
} from './drainage';
import { SIDE_ENDS } from '../../landscape/skeleton/pass-entry';
import { MOUNTAIN_WALL } from '../../landscape/skeleton/rules-map';
import { LANDSCAPE_SIZE } from '../../landscape/types';
import { type PortRange, riverPortAtBase, sideTowards, trailPortAt } from './ports';
import { SKELETON } from './rules-skeleton';
import { trailSides } from './trail-mask';
import { insideWorld, mountainSides } from './world-mask';

// Výřez kostry políčka (world-skeleton.md – Kostra jako čistá funkce světa): body řek (a od
// Úlohy 2 stezek) na okraji mapy. Spočítá se z okolí políčka, bez ohledu na to, co už ve světě je.

/**
 * Sousedé, kteří do políčka mohou odtékat: sever (odtéká na jih), východ (na západ), západ (na
 * východ) a jih (na sever – odtok nad maskou míří do všech čtyř stran).
 */
const UPSTREAM_NEIGHBOURS: readonly (readonly [dx: number, dy: number, into: Drain])[] = [
  [0, 1, Drain.S],
  [1, 0, Drain.W],
  [-1, 0, Drain.E],
  [0, -1, Drain.N],
];

/**
 * Body řek na okraji mapy políčka: vtok od každého souseda s řekou, který sem odtéká, a výtok,
 * když políčkem teče řeka. Šířka bodu je šířka horního políčka hrany.
 */
export function riverPorts(ctx: SkeletonCache, cell: GridCell): SkeletonRiverPort[] {
  const ports: SkeletonRiverPort[] = [];
  for (const [dx, dy, into] of UPSTREAM_NEIGHBOURS) {
    const nx = cell.x + dx;
    const ny = cell.y + dy;
    if (drainOf(ctx, nx, ny) !== into) continue;
    const widthM = riverWidthM(upstreamOf(ctx, nx, ny));
    if (widthM === null) continue;
    const neighbour = { x: nx, y: ny };
    ports.push({
      side: sideTowards(cell, neighbour),
      at: riverPortAtBase(ctx.base, cell, neighbour),
      widthM,
      flow: 'in',
    });
  }
  const widthM = riverWidthM(upstreamOf(ctx, cell.x, cell.y));
  const target = widthM === null ? null : drainTargetOf(ctx, cell.x, cell.y);
  if (widthM !== null && target !== null) {
    ports.push({
      side: sideTowards(cell, target),
      at: riverPortAtBase(ctx.base, cell, target),
      widthM,
      flow: 'out',
    });
  }
  return ports.sort(comparePorts);
}

const SIDE_STEP: Readonly<Record<MapSide, readonly [number, number]>> = {
  N: [0, 1],
  E: [1, 0],
  S: [0, -1],
  W: [-1, 0],
};

/**
 * Rozsah bodu stezky na hraně `cell`–`neighbour` na hranici světa (jedno políčko uvnitř, druhé ne
 * – přechod brány a první hora); jinde undefined (běžný rozsah). Průlom průsmyku brány stojí na
 * straně hor (plán 2026-12-09-mountain-border, otázka 3 – návrh Clauda, technika): bod aspoň
 * `gateMargin` od rohu (masiv po obou stranách průlomu) a v rohu kotliny – přechod má hory i na
 * sousední straně – aspoň stopu stěny (`MOUNTAIN_WALL.footprintCells`) od toho rohu, jinak potok
 * z průlomu pramení pod masivem stěny. Počítá se z políčka uvnitř – z obou stran hrany stejně.
 */
function gatePortRange(
  worldSeed: number,
  cell: GridCell,
  neighbour: GridCell,
): PortRange | undefined {
  const cellInside = insideWorld(worldSeed, cell);
  if (insideWorld(worldSeed, neighbour) === cellInside) return undefined;
  const [inside, outside] = cellInside ? [cell, neighbour] : [neighbour, cell];
  const mountains = mountainSides(worldSeed, inside);
  const [low, high] = SIDE_ENDS[sideTowards(inside, outside)];
  const gap = (end: MapSide): number =>
    mountains.includes(end)
      ? Math.max(SKELETON.port.gateMargin, MOUNTAIN_WALL.footprintCells)
      : SKELETON.port.gateMargin;
  return [gap(low), LANDSCAPE_SIZE - 1 - gap(high)];
}

/**
 * Body stezky na okraji mapy – na hraně s řekou aspoň `trailGap` od bodu řeky, na hranici světa
 * v rozsahu `gatePortRange`.
 */
function trailPorts(
  worldSeed: number,
  cell: GridCell,
  rivers: readonly SkeletonRiverPort[],
): SkeletonTrailPort[] {
  const ports: SkeletonTrailPort[] = [];
  for (const side of trailSides(worldSeed, cell)) {
    const [dx, dy] = SIDE_STEP[side];
    const neighbour = { x: cell.x + dx, y: cell.y + dy };
    const riverAt = rivers.find((p) => p.side === side)?.at ?? null;
    const range = gatePortRange(worldSeed, cell, neighbour);
    ports.push({ side, at: trailPortAt(worldSeed, cell, neighbour, riverAt, range) });
  }
  return ports.sort(comparePorts);
}

/**
 * Výřez kostry mapy na políčku `cell` – null, když mapou nevede řeka ani stezka a mapa nemá
 * stranu k horám (suchá mapa). Mapa uvnitř hranice u hor nese `mountains` (`mountainSides` –
 * world-skeleton.md – Hranice po horách, Rozhodnutí plánu 8), i suchá: `{ rivers: [], trails: [],
 * mountains }`; ostatní mapy položku nemají (výřez jako dřív). Mezipaměť smí patřit jen stejnému
 * seedu světa (jinak `RangeError`).
 */
export function skeletonSlice(
  worldSeed: number,
  cell: GridCell,
  cache?: SkeletonCache,
): SkeletonSlice | null {
  const ctx = skeletonContext(worldSeed, cache);
  const rivers = riverPorts(ctx, cell);
  const trails = trailPorts(worldSeed, cell, rivers);
  const mountains = mountainSides(worldSeed, cell);
  if (rivers.length === 0 && trails.length === 0 && mountains.length === 0) return null;
  return mountains.length === 0
    ? { world: SKELETON.world, rivers, trails }
    : { world: SKELETON.world, rivers, trails, mountains };
}
