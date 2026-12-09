import { detAtan2 } from '../../landscape/det-math';
import type { GridCell } from '../../village/people/world-grid';
import { cellHash, cellUnit, SKELETON_SALT, skeletonBase } from './hash';
import { SKELETON } from './rules-skeleton';
import { worldMask } from './world-mask';

// Odvodnění nad maskou světa (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 4 – návrh
// Clauda): oblast D = vnitřek kotliny ∪ pás hor. Voda odtéká ven 1–3 průlomy (horská políčka na
// vnějším kraji pásu). „Výška“ políčka = nejlevnější cesta k průlomu (Dijkstra s celočíselnou
// cenou vstupu – uvnitř podle pomalého šumu údolí, v horách draze); políčko odtéká k sousedovi
// v D s nejnižší (výškou, klíčem), takže kruh nevznikne. Povodí = přesně velikost podstromu.
// Mimo D nic neteče a nic odtud nepřitéká. Počítá se jednou na seed světa (mezipaměť po seedu)
// – jen celá čísla, + − × ÷, `Math.floor` a `detAtan2`, server i prohlížeč bit po bitu stejně.

/** Směr odtoku políčka – na jih, na východ, na západ, na sever. */
export const Drain = { S: 0, E: 1, W: 2, N: 3 } as const;
export type Drain = (typeof Drain)[keyof typeof Drain];

/** Krok mřížky světa pro směr odtoku (sever = +y). */
const DRAIN_STEP: readonly (readonly [dx: number, dy: number])[] = [
  [0, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
];

/** Sousedé v pořadí N, E, S, W – průlom odtéká ven do prvního souseda venku. */
const NESW: readonly (readonly [dx: number, dy: number, drain: Drain])[] = [
  [0, 1, Drain.N],
  [1, 0, Drain.E],
  [0, -1, Drain.S],
  [-1, 0, Drain.W],
];

/**
 * Držák seedu světa pro dotazy kostry (odvodnění se počítá jednou na seed a drží v mezipaměti
 * modulu). Jiný seed světa dotaz odmítne.
 */
export interface SkeletonCache {
  readonly worldSeed: number;
  /** Základ hashů kostry (`skeletonBase`). */
  readonly base: number;
}

export function createSkeletonCache(worldSeed: number): SkeletonCache {
  return { worldSeed, base: skeletonBase(worldSeed) };
}

/** Mezipaměť pro dotaz – předaná (jen se stejným seedem světa), jinak nová. */
export function skeletonContext(worldSeed: number, cache?: SkeletonCache): SkeletonCache {
  if (cache === undefined) return createSkeletonCache(worldSeed);
  if (cache.worldSeed !== worldSeed) {
    throw new RangeError(
      `Mezipaměť kostry patří seedu světa ${cache.worldSeed}, dotaz je pro ${worldSeed}.`,
    );
  }
  return cache;
}

/** Odvodnění světa jednoho seedu. */
export interface WorldDrainage {
  readonly worldSeed: number;
  /** Průlomy – horská políčka na vnějším kraji pásu, voda jimi odtéká ven. */
  readonly outlets: readonly GridCell[];
  /** Políčko, kam `cell` odtéká; null mimo D. */
  drain(cell: GridCell): GridCell | null;
  /** Povodí – `cell` a všechna políčka, která do něj odtékají; 0 mimo D. */
  upstream(cell: GridCell): number;
  /** Výška – cena nejlevnější cesty k průlomu (průlom 0); −1 mimo D. */
  height(cell: GridCell): number;
}

/** Přechod hladký na obou koncích (smoothstep na [0, 1]). */
function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Pomalý šum údolí v [0, 1) – hodnotový šum mřížky s vlnou `valleyWavelength` map, bilineárně
 * se smoothstep (jen + − × /).
 */
export function valleyNoise(base: number, x: number, y: number): number {
  const w = SKELETON.river.valleyWavelength;
  const gx = Math.floor(x / w);
  const gy = Math.floor(y / w);
  const tx = fade((x - gx * w) / w);
  const ty = fade((y - gy * w) / w);
  const v00 = cellUnit(base, SKELETON_SALT.valley, gx, gy);
  const v10 = cellUnit(base, SKELETON_SALT.valley, gx + 1, gy);
  const v01 = cellUnit(base, SKELETON_SALT.valley, gx, gy + 1);
  const v11 = cellUnit(base, SKELETON_SALT.valley, gx + 1, gy + 1);
  const south = v00 + (v10 - v00) * tx;
  const north = v01 + (v11 - v01) * tx;
  return south + (north - south) * ty;
}

/** Podíl obvodu v [0, 1) pro úhel v radiánech. */
function turnOf(angle: number): number {
  const t = angle / (2 * Math.PI);
  return t - Math.floor(t);
}

/** Úhlová odchylka dvou podílů obvodu (0–0,5). */
function turnGap(a: number, b: number): number {
  const d = a - b - Math.floor(a - b);
  return d > 0.5 ? 1 - d : d;
}

/** Binární halda celočíselných klíčů (výška · počet políček + index) – nejmenší nahoře. */
class KeyHeap {
  private items: number[] = [];

  get size(): number {
    return this.items.length;
  }

  push(key: number): void {
    const a = this.items;
    a.push(key);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((a[p] as number) <= key) break;
      a[i] = a[p] as number;
      i = p;
    }
    a[i] = key;
  }

  pop(): number {
    const a = this.items;
    const top = a[0] as number;
    const last = a.pop() as number;
    if (a.length > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= a.length) break;
        const r = l + 1;
        const c = r < a.length && (a[r] as number) < (a[l] as number) ? r : l;
        if ((a[c] as number) >= last) break;
        a[i] = a[c] as number;
        i = c;
      }
      a[i] = last;
    }
    return top;
  }
}

/** Rychlé čtení směru odtoku bez objektu políčka (výřez, popis). */
interface DrainLookup {
  drainAt(x: number, y: number): Drain | null;
}

/** Spočítá odvodnění seedu (Rozhodnutí plánu 4) – bez mezipaměti. */
function computeDrainage(worldSeed: number): WorldDrainage & DrainLookup {
  const base = skeletonBase(worldSeed);
  const mask = worldMask(worldSeed);
  const { minX, maxX, minY, maxY } = mask.outer;
  const width = maxX - minX + 1;
  const count = width * (maxY - minY + 1);
  const indexOf = (x: number, y: number): number =>
    x < minX || x > maxX || y < minY || y > maxY ? -1 : (y - minY) * width + (x - minX);
  const xOf = (i: number): number => (i % width) + minX;
  const yOf = (i: number): number => Math.floor(i / width) + minY;
  const { outlets: outletRange, costSpread, mountainCost } = SKELETON.river;

  // Cena vstupu na políčko (0 = mimo D) a klíč remízy odtoku (hash políčka se solí `drain`).
  const cost = new Int32Array(count);
  const tieKey = new Uint32Array(count);
  const outletCandidates: number[] = [];
  for (let i = 0; i < count; i++) {
    const cell = { x: xOf(i), y: yOf(i) };
    if (mask.inside(cell)) {
      cost[i] = 1 + Math.floor(valleyNoise(base, cell.x, cell.y) * costSpread);
      tieKey[i] = cellHash(base, SKELETON_SALT.drain, cell.x, cell.y);
    } else if (mask.mountain(cell)) {
      cost[i] = mountainCost;
      tieKey[i] = cellHash(base, SKELETON_SALT.drain, cell.x, cell.y);
      const outer = NESW.some(([dx, dy]) => {
        const n = { x: cell.x + dx, y: cell.y + dy };
        return !mask.inside(n) && !mask.mountain(n);
      });
      if (outer) outletCandidates.push(i);
    }
  }

  // Průlomy: 1–3 směry rovnoměrně kolem středu s odchylkou; průlom = kandidát nejblíž směru,
  // remíza nižší index.
  const [minOutlets, maxOutlets] = outletRange;
  const k =
    minOutlets +
    Math.floor((maxOutlets - minOutlets + 1) * cellUnit(base, SKELETON_SALT.outlets, 0, 0));
  const start = cellUnit(base, SKELETON_SALT.outlets, 1, 0);
  const candidateTurns = outletCandidates.map((i) => turnOf(detAtan2(yOf(i), xOf(i))));
  const outletIndexes: number[] = [];
  for (let j = 0; j < k; j++) {
    const jitter = (cellUnit(base, SKELETON_SALT.outlets, 2 + j, 0) - 0.5) / (3 * k);
    const aim = start + j / k + jitter;
    let best = -1;
    let bestGap = 1;
    for (let c = 0; c < outletCandidates.length; c++) {
      const gap = turnGap(candidateTurns[c] as number, aim);
      if (gap < bestGap) {
        best = outletCandidates[c] as number;
        bestGap = gap;
      }
    }
    outletIndexes.push(best);
  }

  // Výška: Dijkstra od průlomů; klíč haldy = výška · count + index (remíza nižší index).
  const height = new Int32Array(count).fill(-1);
  const order = new Int32Array(count);
  let settled = 0;
  const heap = new KeyHeap();
  for (const i of outletIndexes) {
    if (height[i] === 0) continue;
    height[i] = 0;
    heap.push(i);
  }
  const done = new Uint8Array(count);
  while (heap.size > 0) {
    const key = heap.pop();
    const i = key % count;
    const h = (key - i) / count;
    if (done[i] === 1 || h !== height[i]) continue;
    done[i] = 1;
    order[settled++] = i;
    const x = xOf(i);
    const y = yOf(i);
    for (const [dx, dy] of NESW) {
      const j = indexOf(x + dx, y + dy);
      if (j < 0 || cost[j] === 0 || done[j] === 1) continue;
      const nh = h + (cost[j] as number);
      if (height[j] === -1 || nh < (height[j] as number)) {
        height[j] = nh;
        heap.push(nh * count + j);
      }
    }
  }

  // Odtok: průlom ven (první soused venku v pořadí N, E, S, W), ostatní k sousedovi v D
  // s nejnižší (výškou, klíčem) – klíč je hash políčka, aby remízy na rovině (stejná cena)
  // neuhýbaly všude stejným směrem jako při remíze podle indexu.
  const drain = new Int8Array(count).fill(-1);
  const isOutlet = new Uint8Array(count);
  for (const i of outletIndexes) {
    isOutlet[i] = 1;
    for (const [dx, dy, d] of NESW) {
      const j = indexOf(xOf(i) + dx, yOf(i) + dy);
      if (j < 0 || cost[j] === 0) {
        drain[i] = d;
        break;
      }
    }
  }
  for (let s = 0; s < settled; s++) {
    const i = order[s] as number;
    if (isOutlet[i] === 1) continue;
    const x = xOf(i);
    const y = yOf(i);
    let bestH = -1;
    let bestKey = 0;
    for (const [dx, dy, d] of NESW) {
      const j = indexOf(x + dx, y + dy);
      if (j < 0 || cost[j] === 0) continue;
      const nh = height[j] as number;
      const nKey = tieKey[j] as number;
      if (bestH === -1 || nh < bestH || (nh === bestH && nKey < bestKey)) {
        bestH = nh;
        bestKey = nKey;
        drain[i] = d;
      }
    }
  }

  // Povodí: od nejvyšších políček dolů – každé přičte své povodí políčku, kam odtéká.
  const upstream = new Int32Array(count);
  for (let s = 0; s < settled; s++) upstream[order[s] as number] = 1;
  for (let s = settled - 1; s >= 0; s--) {
    const i = order[s] as number;
    if (isOutlet[i] === 1) continue;
    const step = DRAIN_STEP[drain[i] as number] as readonly [number, number];
    const j = indexOf(xOf(i) + step[0], yOf(i) + step[1]);
    upstream[j] = (upstream[j] as number) + (upstream[i] as number);
  }

  const drainTo = (cell: GridCell): GridCell | null => {
    const i = indexOf(cell.x, cell.y);
    const d = i < 0 ? -1 : (drain[i] as number);
    if (d < 0) return null;
    const step = DRAIN_STEP[d] as readonly [number, number];
    return { x: cell.x + step[0], y: cell.y + step[1] };
  };
  return Object.freeze({
    worldSeed,
    outlets: Object.freeze(outletIndexes.map((i) => Object.freeze({ x: xOf(i), y: yOf(i) }))),
    drain: drainTo,
    upstream: (cell: GridCell): number => {
      const i = indexOf(cell.x, cell.y);
      return i < 0 ? 0 : (upstream[i] as number);
    },
    height: (cell: GridCell): number => {
      const i = indexOf(cell.x, cell.y);
      return i < 0 ? -1 : (height[i] as number);
    },
    drainAt: (x: number, y: number): Drain | null => {
      const i = indexOf(x, y);
      const d = i < 0 ? -1 : (drain[i] as number);
      return d < 0 ? null : (d as Drain);
    },
  } satisfies WorldDrainage & DrainLookup);
}

/** Mezipaměť odvodnění po seedech světa – server zná jen jeden seed. */
const drainageCache = new Map<number, WorldDrainage & DrainLookup>();
/** Strop mezipaměti (seedy světa) – pak se vyprázdní. */
const CACHE_LIMIT = 8;

function drainageOf(worldSeed: number): WorldDrainage & DrainLookup {
  const cached = drainageCache.get(worldSeed);
  if (cached !== undefined) return cached;
  const drainage = computeDrainage(worldSeed);
  if (drainageCache.size >= CACHE_LIMIT) drainageCache.clear();
  drainageCache.set(worldSeed, drainage);
  return drainage;
}

/** Odvodnění světa seedu (Rozhodnutí plánu 4) – s mezipamětí po seedu; objekt je sdílený. */
export function worldDrainage(worldSeed: number): WorldDrainage {
  return drainageOf(worldSeed);
}

/** Směr odtoku políčka (x, y); null mimo D. */
export function drainOf(ctx: SkeletonCache, x: number, y: number): Drain | null {
  return drainageOf(ctx.worldSeed).drainAt(x, y);
}

/** Políčko, do kterého (x, y) odtéká; null mimo D (průlom odtéká ven – políčko venku). */
export function drainTargetOf(ctx: SkeletonCache, x: number, y: number): GridCell | null {
  return drainageOf(ctx.worldSeed).drain({ x, y });
}

/** Políčko, do kterého `cell` odtéká; null mimo D. */
export function drainTarget(worldSeed: number, cell: GridCell): GridCell | null {
  return drainageOf(worldSeed).drain(cell);
}

/** Povodí políčka (x, y) – přesně, bez stropu; 0 mimo D. */
export function upstreamOf(ctx: SkeletonCache, x: number, y: number): number {
  return drainageOf(ctx.worldSeed).upstream({ x, y });
}

/** Povodí políčka v mapách – přesně, bez stropu; 0 mimo D. */
export function upstreamSize(worldSeed: number, cell: GridCell, cache?: SkeletonCache): number {
  return upstreamOf(skeletonContext(worldSeed, cache), cell.x, cell.y);
}

/** Šířka řeky v metrech podle povodí, null pod `minUpstream` (políčkem řeka neteče). */
export function riverWidthM(upstream: number): number | null {
  let width: number | null = null;
  for (const [from, widthM] of SKELETON.river.widths) {
    if (upstream >= from) width = widthM;
  }
  return width;
}
