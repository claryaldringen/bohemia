import {
  borderGates,
  caravanFlow,
  createSkeletonCache,
  drainTarget,
  insideWorld,
  riverWidthM,
  trailFords,
  trailNode,
  trailPath,
  upstreamSize,
  WORLD_BORDER,
  type GridCell,
  type TrailConnection,
} from '@bohemia/game';

// Výkres kostry celého světa pro vývojovou mapu (world-description.md – Rozhodnutí plánu 14; Martin
// 4. 12. 2026: celý svět graficky vidí jen dev). Čistá funkce seedu světa; počítá se jednou na seed
// (mezipaměť, strop 4). Jen server – prohlížeč dostane hotové čáry v souřadnicích políček.

/** Strana mapy v políčkách (`SkeletonSlice.at` je 0–127). */
export const MAP_TILES = 128;

/** Bod na okraji mapy v souřadnicích políčka o straně `cellPx` (sever nahoře). */
export function portPoint(
  side: 'N' | 'E' | 'S' | 'W',
  at: number,
  cellPx: number,
): [number, number] {
  const along = ((at + 0.5) / MAP_TILES) * cellPx;
  switch (side) {
    case 'N':
      return [along, 0];
    case 'S':
      return [along, cellPx];
    case 'E':
      return [cellPx, cellPx - along];
    case 'W':
      return [0, cellPx - along];
  }
}

export interface WorldMapDrawing {
  /** Poloměr hranice světa v mapách. */
  readonly radiusMaps: number;
  /** Úsečky řek mezi středy map (po proudu), šířka v metrech. */
  readonly rivers: readonly {
    readonly from: [number, number];
    readonly to: [number, number];
    readonly widthM: number;
  }[];
  /** Stezky uvnitř hranice jako lomené čáry v rozích; tok = očekávané karavany za rok. */
  readonly trails: readonly {
    readonly points: readonly [number, number][];
    readonly caravansPerYear: number;
  }[];
  readonly nodes: readonly GridCell[];
  readonly fords: readonly GridCell[];
  readonly gates: readonly { readonly cell: GridCell; readonly index: number }[];
}

const CACHE_LIMIT = 4;
const cache = new Map<number, WorldMapDrawing>();

/** Rohy cesty (zalomení a konce), ať SVG nenese každé políčko zvlášť. */
function corners(path: readonly GridCell[]): [number, number][] {
  const out: [number, number][] = [];
  path.forEach((c, i) => {
    const prev = path[i - 1];
    const next = path[i + 1];
    const straight =
      prev !== undefined &&
      next !== undefined &&
      next.x - c.x === c.x - prev.x &&
      next.y - c.y === c.y - prev.y;
    if (!straight) out.push([c.x, c.y]);
  });
  return out;
}

function compute(seed: number): WorldMapDrawing {
  const radius = WORLD_BORDER.radiusMaps;
  const skeleton = createSkeletonCache(seed);
  const rivers: WorldMapDrawing['rivers'][number][] = [];
  for (let x = -radius; x <= radius; x++) {
    for (let y = -radius; y <= radius; y++) {
      const cell = { x, y };
      if (!insideWorld(cell)) continue;
      const widthM = riverWidthM(upstreamSize(seed, cell, skeleton));
      if (widthM === null) continue;
      const target = drainTarget(seed, cell);
      if (target === null) continue;
      rivers.push({ from: [x, y], to: [target.x, target.y], widthM });
    }
  }
  const flow = caravanFlow(seed);
  const trails: WorldMapDrawing['trails'][number][] = [];
  const nodes: GridCell[] = [];
  const fords: GridCell[] = [];
  // brod je políčko – přes jedno políčko s brodem smí vést dvě stezky, kreslí se jednou
  const fordKeys = new Set<string>();
  const blocks = Math.ceil(radius / 20) + 1;
  for (let bx = -blocks; bx <= blocks; bx++) {
    for (let by = -blocks; by <= blocks; by++) {
      const node = trailNode(seed, { x: bx, y: by });
      if (insideWorld(node)) nodes.push(node);
      for (const dir of ['E', 'N'] as const) {
        const connection: TrailConnection = { block: { x: bx, y: by }, dir };
        const path = trailPath(seed, connection);
        if (path === null) continue;
        const inside = path.filter((c) => insideWorld(c));
        if (inside.length < 2) continue;
        trails.push({
          points: corners(inside),
          caravansPerYear: flow.get(`${bx},${by},${dir}`)?.caravansPerYear ?? 0,
        });
        for (const i of trailFords(seed, connection)) {
          const c = path[i];
          if (c === undefined || !insideWorld(c)) continue;
          const key = `${c.x},${c.y}`;
          if (fordKeys.has(key)) continue;
          fordKeys.add(key);
          fords.push(c);
        }
      }
    }
  }
  const gates = borderGates(seed).map((g) => ({ cell: g.cell, index: g.index }));
  return { radiusMaps: radius, rivers, trails, nodes, fords, gates };
}

/** Výkres kostry světa seedu `worldSeed` – mezipaměť po seedu (strop 4). */
export function worldMapDrawing(worldSeed: number): WorldMapDrawing {
  const cached = cache.get(worldSeed);
  if (cached !== undefined) return cached;
  const drawing = compute(worldSeed);
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(worldSeed, drawing);
  return drawing;
}
