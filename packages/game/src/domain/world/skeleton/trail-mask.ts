import type { MapSide } from '../../landscape/skeleton/types';
import type { GridCell } from '../../village/people/world-grid';
import { SKELETON } from './rules-skeleton';
import { trailEdgeRaw, trailPathRaw, type TrailConnection } from './trails';
import { worldMask } from './world-mask';

// Tříděná síť stezek (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 6; Martin
// 9. 12. 2026: „Platí to“ na „přes hory se ani nechodí – svět se opouští jen branami“): síť uzlů
// a spojení (`trails.ts`) se nemění, spojení se jen roztřídí podle masky světa:
//
// - `inner` – oba uzly i celá cesta uvnitř: stezka vede celá;
// - `gate` – právě jeden uzel uvnitř (brána – `border.ts`): stezka vede od vnitřního uzlu přes
//   přechod hranice o mapu dál do hor (mezera ve stěně) a dál nic;
// - `cut` – ostatní: spojení venku a vnitřní spojení, jehož ohyb vede horami (návrh Clauda
//   9. 12. 2026 – Otevřené otázky 4). Spojení, které syrová síť nemá, je také `cut`.
//
// Hra čte jen tříděnou síť (`trailEdgeExists`, `trailSides`, `trailPath`, `trailStops`); syrová
// zůstane jen pro hledání bran. Čistá funkce seedu světa – počítá se jednou na seed (≈ 300
// spojení u vnitřku) a drží v mezipaměti; výsledek nezávisí na pořadí dotazů.

export type TrailConnectionKind = 'inner' | 'gate' | 'cut';

/** Ponechané spojení – vnitřní, nebo brána. */
interface KeptConnection {
  readonly kind: 'inner' | 'gate';
  /** Syrová cesta spojení (`trailPathRaw`). */
  readonly path: readonly GridCell[];
  /** Ponechaná část – indexy `path` od–do včetně (u vnitřního spojení celá cesta). */
  readonly lo: number;
  readonly hi: number;
  /** Políčka ponechané části v pořadí syrové cesty (zmrazené, sdílené). */
  readonly cells: readonly GridCell[];
  /** Obdélník ponechané části – rychlé odmítnutí v `trailSides`. */
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

const NONE: readonly GridCell[] = Object.freeze([]);

const connectionKey = (block: GridCell, dir: 'E' | 'N'): string => `${block.x},${block.y},${dir}`;

/** Mezipaměť ponechaných spojení po seedech světa (graf kostry ani maska se nemění). */
const keptCache = new Map<number, ReadonlyMap<string, KeptConnection>>();
/** Strop mezipaměti (seedy světa) – pak se vyprázdní; server zná jen jeden seed. */
const CACHE_LIMIT = 64;

function keptConnection(
  kind: 'inner' | 'gate',
  path: readonly GridCell[],
  lo: number,
  hi: number,
): KeptConnection {
  const cells = Object.freeze(path.slice(lo, hi + 1));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of cells) {
    minX = Math.min(minX, c.x);
    maxX = Math.max(maxX, c.x);
    minY = Math.min(minY, c.y);
    maxY = Math.max(maxY, c.y);
  }
  return { kind, path, lo, hi, cells, minX, maxX, minY, maxY };
}

/**
 * Ponechaná spojení seedu. Spojení s uzlem uvnitř vede z bloku, jehož uzel může ležet v obdélníku
 * vnitřku, nebo z jeho souseda na západě či jihu (spojení vede na východ či sever) – jako
 * `computeGates`; spojení dál od vnitřku nemá uzel uvnitř, je tedy `cut`.
 */
function computeKept(worldSeed: number): ReadonlyMap<string, KeptConnection> {
  const mask = worldMask(worldSeed);
  const inside = (c: GridCell): boolean => mask.inside(c);
  const size = SKELETON.trail.block;
  const { minX, maxX, minY, maxY } = mask.bounds;
  const kept = new Map<string, KeptConnection>();
  for (let x = Math.floor(minX / size) - 1; x <= Math.floor(maxX / size); x++) {
    for (let y = Math.floor(minY / size) - 1; y <= Math.floor(maxY / size); y++) {
      for (const dir of ['E', 'N'] as const) {
        const block = { x, y };
        if (!trailEdgeRaw(worldSeed, block, dir)) continue;
        const path = trailPathRaw(worldSeed, { block, dir })!;
        const last = path.length - 1;
        const aInside = inside(path[0]!);
        const bInside = inside(path[last]!);
        let entry: KeptConnection | null = null;
        if (aInside && bInside) {
          // vnitřní spojení, jehož ohyb vede horami, se ruší
          if (path.every(inside)) entry = keptConnection('inner', path, 0, last);
        } else if (aInside) {
          // brána od uzlu bloku: po první mapu mimo vnitřek (hora – každý soused vnitřku mimo
          // něj je v pásu hor) včetně
          entry = keptConnection(
            'gate',
            path,
            0,
            path.findIndex((c) => !inside(c)),
          );
        } else if (bInside) {
          // brána od uzlu na druhém konci: od poslední mapy mimo vnitřek (hora) do konce
          let lo = last;
          while (inside(path[lo]!)) lo--;
          entry = keptConnection('gate', path, lo, last);
        }
        if (entry !== null) kept.set(connectionKey(block, dir), entry);
      }
    }
  }
  return kept;
}

function keptOf(worldSeed: number): ReadonlyMap<string, KeptConnection> {
  const cached = keptCache.get(worldSeed);
  if (cached !== undefined) return cached;
  const kept = computeKept(worldSeed);
  if (keptCache.size >= CACHE_LIMIT) keptCache.clear();
  keptCache.set(worldSeed, kept);
  return kept;
}

/** Druh spojení v tříděné síti – vnitřní, brána, nebo zrušené (i spojení, které syrová síť nemá). */
export function trailConnectionKind(
  worldSeed: number,
  connection: TrailConnection,
): TrailConnectionKind {
  return keptOf(worldSeed).get(connectionKey(connection.block, connection.dir))?.kind ?? 'cut';
}

/**
 * Políčka spojení, kudy stezka vede (pořadí jako syrová cesta): vnitřní spojení celé, brána od
 * vnitřního uzlu po první horské políčko, zrušené []. Vrácené pole je zmrazené a sdílené.
 */
export function keptTrailPath(worldSeed: number, connection: TrailConnection): readonly GridCell[] {
  return keptOf(worldSeed).get(connectionKey(connection.block, connection.dir))?.cells ?? NONE;
}

/**
 * Existuje spojení uzlu bloku `block` se sousedním uzlem na východě (`E`) či severu (`N`)
 * v tříděné síti – je v syrové síti a není zrušené?
 */
export function trailEdgeExists(worldSeed: number, block: GridCell, dir: 'E' | 'N'): boolean {
  return keptOf(worldSeed).has(connectionKey(block, dir));
}

const SIDE_VECTORS: readonly (readonly [MapSide, number, number])[] = [
  ['N', 0, 1],
  ['E', 1, 0],
  ['S', 0, -1],
  ['W', -1, 0],
];

/**
 * Strany políčka, kterými vede stezka tříděné sítě (pořadí N, E, S, W): soused je předchozí či
 * další mapa ponechané části některého spojení. Prázdné pole = políčko stezku nemá. Hledá spojení
 * v 3 × 3 blocích kolem políčka (jako `trailSidesRaw`); u vnitřního spojení stejné strany jako
 * syrová síť.
 */
export function trailSides(worldSeed: number, cell: GridCell): MapSide[] {
  const kept = keptOf(worldSeed);
  const size = SKELETON.trail.block;
  const bx = Math.floor(cell.x / size);
  const by = Math.floor(cell.y / size);
  const found = new Set<MapSide>();
  for (let ox = bx - 1; ox <= bx + 1; ox++) {
    for (let oy = by - 1; oy <= by + 1; oy++) {
      for (const dir of ['E', 'N'] as const) {
        const k = kept.get(connectionKey({ x: ox, y: oy }, dir));
        if (k === undefined) continue;
        if (cell.x < k.minX || cell.x > k.maxX || cell.y < k.minY || cell.y > k.maxY) continue;
        for (let i = k.lo; i <= k.hi; i++) {
          const c = k.path[i]!;
          if (c.x !== cell.x || c.y !== cell.y) continue;
          for (const j of [i - 1, i + 1]) {
            if (j < k.lo || j > k.hi) continue;
            const n = k.path[j]!;
            const side = SIDE_VECTORS.find(([, dx, dy]) => n.x - c.x === dx && n.y - c.y === dy);
            found.add(side![0]);
          }
          break;
        }
      }
    }
  }
  return SIDE_VECTORS.map(([side]) => side).filter((side) => found.has(side));
}
