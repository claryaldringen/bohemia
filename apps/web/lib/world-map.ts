import {
  borderGates,
  caravanFlow,
  createSkeletonCache,
  drainTarget,
  insideWorld,
  keptTrailPath,
  riverNames,
  riverWidthM,
  trailFords,
  trailNode,
  trailPath,
  upstreamSize,
  WORLD_BORDER,
  worldBounds,
  type GridCell,
  type TrailConnection,
} from '@bohemia/game';
import { encodePng, worldRelief } from './world-relief';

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
  /** Poloměr kruhu kresleného jako hranice (do kresby hor a obrysu masky – plán hranice, Úloha 12). */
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
  /**
   * Jména řek (world-skeleton.md – Jména řek): jedno na tok, u prostřední mapy toku uvnitř hranice;
   * `angle` – natočení písma podél toku ve stupních SVG (sever nahoře), nikdy vzhůru nohama.
   */
  readonly riverNames: readonly {
    readonly name: string;
    readonly at: [number, number];
    readonly angle: number;
  }[];
  /**
   * Reliéf (`worldRelief` – výšková barva a stínování) jako PNG v data URL; políčko = pixel,
   * obdélník v souřadnicích SVG (x na východ, y = −sever), políčko (x, y) je čtverec x ± 0,5.
   */
  readonly relief: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly href: string;
  };
}

const CACHE_LIMIT = 4;
const cache = new Map<number, WorldMapDrawing>();

/** Políčka toku na každou stranu od prostředního, podle kterých se natočí písmo jména. */
const LABEL_SPAN = 3;

/** Jméno toku u jeho prostřední mapy uvnitř hranice, natočené podél toku (sever nahoře). */
function riverLabels(seed: number): WorldMapDrawing['riverNames'][number][] {
  const labels: WorldMapDrawing['riverNames'][number][] = [];
  for (const course of riverNames(seed).courses) {
    const cells = course.cells.filter((c) => insideWorld(seed, c));
    const mid = Math.floor(cells.length / 2);
    const at = cells[mid];
    if (at === undefined) continue;
    const a = cells[Math.max(0, mid - LABEL_SPAN)]!;
    const b = cells[Math.min(cells.length - 1, mid + LABEL_SPAN)]!;
    // osa y v SVG míří dolů (−y); písmo nikdy vzhůru nohama – úhel v (−90°, 90°]
    let angle = Math.round((Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI);
    if (angle > 90) angle -= 180;
    if (angle <= -90) angle += 180;
    labels.push({ name: course.name, at: [at.x, at.y], angle });
  }
  return labels;
}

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
  const bounds = worldBounds(seed);
  const inside = (cell: GridCell): boolean => insideWorld(seed, cell);
  const skeleton = createSkeletonCache(seed);
  const rivers: WorldMapDrawing['rivers'][number][] = [];
  for (let x = bounds.minX; x <= bounds.maxX; x++) {
    for (let y = bounds.minY; y <= bounds.maxY; y++) {
      const cell = { x, y };
      if (!inside(cell)) continue;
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
  // bloky stezek kolem obdélníku vnitřku (o blok dál – spojení k sousednímu uzlu)
  const block = (c: number): number => Math.floor(c / 20);
  for (let bx = block(bounds.minX) - 1; bx <= block(bounds.maxX) + 1; bx++) {
    for (let by = block(bounds.minY) - 1; by <= block(bounds.maxY) + 1; by++) {
      const node = trailNode(seed, { x: bx, y: by });
      if (inside(node)) nodes.push(node);
      for (const dir of ['E', 'N'] as const) {
        const connection: TrailConnection = { block: { x: bx, y: by }, dir };
        // tříděná síť – vnitřní spojení celé, brána po první horu, zrušené nic
        const kept = keptTrailPath(seed, connection);
        if (kept.length < 2) continue;
        trails.push({
          points: corners(kept),
          caravansPerYear: flow.get(`${bx},${by},${dir}`)?.caravansPerYear ?? 0,
        });
        // brody jsou indexy celé cesty spojení (`trailPath`); za první horou brod není (bez stezky)
        const path = trailPath(seed, connection)!;
        for (const i of trailFords(seed, connection)) {
          const c = path[i];
          if (c === undefined || !inside(c)) continue;
          const key = `${c.x},${c.y}`;
          if (fordKeys.has(key)) continue;
          fordKeys.add(key);
          fords.push(c);
        }
      }
    }
  }
  const gates = borderGates(seed).map((g) => ({ cell: g.cell, index: g.index }));
  const relief = worldRelief(seed);
  return {
    radiusMaps: radius,
    rivers,
    trails,
    nodes,
    fords,
    gates,
    riverNames: riverLabels(seed),
    relief: {
      x: relief.rect.minX - 0.5,
      y: -relief.rect.maxY - 0.5,
      width: relief.width,
      height: relief.height,
      href: `data:image/png;base64,${encodePng(relief.width, relief.height, relief.rgba).toString('base64')}`,
    },
  };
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
