import { detAtan2 } from '../../landscape/det-math';
import type { GridCell } from '../../village/people/world-grid';
import { cellUnit, SKELETON_SALT, skeletonBase } from './hash';
import { SKELETON } from './rules-skeleton';
import { worldMask } from './world-mask';

// Odvodnění nad maskou světa (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 4 – návrh
// Clauda): oblast D = vnitřek kotliny ∪ pás hor. Voda odtéká ven 1–3 průlomy (horská políčka na
// vnějším kraji pásu). „Výška“ políčka = nejlevnější cesta k průlomu s cenou vstupu na mapu
// (uvnitř podle pomalého šumu údolí, v horách draze), spočítaná rychlým pochodem (fast marching –
// vzdálenost jako vzdušnou čarou, ne po řádcích a sloupcích). Políčko odtéká k nižšímu sousedovi
// v řádku, nebo ve sloupci – losem s váhou podle spádu, takže řeka v průměru teče po spádu
// a nekopíruje řádky a sloupce mřížky (plán hranice, Úloha 8 – návrh Clauda). Odtok vede vždy
// níž, kruh nevznikne. Povodí = přesně velikost podstromu. Mimo D nic neteče a nic odtud
// nepřitéká. Počítá se jednou na seed světa (mezipaměť po seedu) – jen + − × ÷, `Math.sqrt`,
// `Math.floor` a `detAtan2` (IEEE 754 zaokrouhluje přesně), server i prohlížeč bit po bitu stejně.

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
  /** Výška – cena nejlevnější cesty k průlomu (průlom 0, rychlý pochod); −1 mimo D. */
  height(cell: GridCell): number;
}

/** Přechod hladký na obou koncích (smoothstep na [0, 1]). */
function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Pomalý šum údolí v [0, 1) – hodnotový šum mřížky s vlnou `valleyWavelength` map, bilineárně
 * se smoothstep (jen + − × /). Mřížka šumu je otočená o ≈ 37° (pravoúhlý trojúhelník 3-4-5):
 * údolí hodnotového šumu vedou po čarách jeho mřížky a řeky by v nich tekly desítky map rovně
 * po řádku nebo sloupci map.
 */
export function valleyNoise(base: number, x: number, y: number): number {
  const w = SKELETON.river.valleyWavelength;
  const u = (4 * x - 3 * y) / 5;
  const v = (3 * x + 4 * y) / 5;
  const gx = Math.floor(u / w);
  const gy = Math.floor(v / w);
  const tx = fade((u - gx * w) / w);
  const ty = fade((v - gy * w) / w);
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

/** Je dvojice (výška, index) a před (b, j)? Remíza výšky – nižší index. */
function before(a: number, i: number, b: number, j: number): boolean {
  return a < b || (a === b && i < j);
}

/** Binární halda dvojic (výška, index) – nejmenší nahoře, remíza nižší index. */
class HeightHeap {
  private heights = new Float64Array(1024);
  private indexes = new Int32Array(1024);
  private length = 0;
  /** Výška dvojice, kterou naposledy odebral `pop`. */
  poppedHeight = 0;

  get size(): number {
    return this.length;
  }

  push(h: number, i: number): void {
    if (this.length === this.heights.length) {
      const heights = new Float64Array(2 * this.length);
      heights.set(this.heights);
      this.heights = heights;
      const indexes = new Int32Array(2 * this.length);
      indexes.set(this.indexes);
      this.indexes = indexes;
    }
    const hs = this.heights;
    const is = this.indexes;
    let c = this.length++;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (!before(h, i, hs[p] as number, is[p] as number)) break;
      hs[c] = hs[p] as number;
      is[c] = is[p] as number;
      c = p;
    }
    hs[c] = h;
    is[c] = i;
  }

  /** Odebere nejmenší dvojici – vrátí její index, výšku uloží do `poppedHeight`. */
  pop(): number {
    const hs = this.heights;
    const is = this.indexes;
    const top = is[0] as number;
    this.poppedHeight = hs[0] as number;
    const n = --this.length;
    if (n > 0) {
      const h = hs[n] as number;
      const i = is[n] as number;
      let c = 0;
      for (;;) {
        const l = 2 * c + 1;
        if (l >= n) break;
        const r = l + 1;
        const m =
          r < n && before(hs[r] as number, is[r] as number, hs[l] as number, is[l] as number)
            ? r
            : l;
        if (!before(hs[m] as number, is[m] as number, h, i)) break;
        hs[c] = hs[m] as number;
        is[c] = is[m] as number;
        c = m;
      }
      hs[c] = h;
      is[c] = i;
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

  // Cena vstupu na políčko (0 = mimo D) a horská políčka.
  const cost = new Int32Array(count);
  const mountain = new Uint8Array(count);
  const outletCandidates: number[] = [];
  for (let i = 0; i < count; i++) {
    const cell = { x: xOf(i), y: yOf(i) };
    if (mask.inside(cell)) {
      cost[i] = 1 + Math.floor(valleyNoise(base, cell.x, cell.y) * costSpread);
    } else if (mask.mountain(cell)) {
      cost[i] = mountainCost;
      mountain[i] = 1;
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

  // Výška: rychlý pochod od průlomů (fast marching) – výška políčka splní
  // (T − Tx)² + (T − Ty)² = cena², kde Tx a Ty jsou nižší hotový soused v řádku a ve sloupci;
  // když je jeden z nich o celou cenu níž, T = nižší + cena (jako Dijkstra). Pořadí hotových
  // políček neklesá ve výšce; remíza haldy nižší index.
  const height = new Float64Array(count).fill(-1);
  const done = new Uint8Array(count);
  const order = new Int32Array(count);
  let settled = 0;
  const heap = new HeightHeap();
  for (const i of outletIndexes) {
    if (height[i] === 0) continue;
    height[i] = 0;
    heap.push(0, i);
  }
  /** Výška hotového souseda, jinak nekonečno. */
  const doneHeight = (x: number, y: number): number => {
    const j = indexOf(x, y);
    return j < 0 || done[j] !== 1 ? Infinity : (height[j] as number);
  };
  while (heap.size > 0) {
    const i = heap.pop();
    if (done[i] === 1 || heap.poppedHeight !== height[i]) continue;
    done[i] = 1;
    order[settled++] = i;
    const x = xOf(i);
    const y = yOf(i);
    for (const [dx, dy] of NESW) {
      const nx = x + dx;
      const ny = y + dy;
      const j = indexOf(nx, ny);
      if (j < 0 || cost[j] === 0 || done[j] === 1) continue;
      const c = cost[j] as number;
      const tx = Math.min(doneHeight(nx - 1, ny), doneHeight(nx + 1, ny));
      const ty = Math.min(doneHeight(nx, ny - 1), doneHeight(nx, ny + 1));
      const gap = tx - ty;
      const nh =
        tx === Infinity || ty === Infinity || gap >= c || -gap >= c
          ? Math.min(tx, ty) + c
          : (tx + ty + Math.sqrt(2 * c * c - gap * gap)) / 2;
      if (height[j] === -1 || nh < (height[j] as number)) {
        height[j] = nh;
        heap.push(nh, j);
      }
    }
  }

  // Hloubka hor – 4-vzdálenost horského políčka od vnitřku (přes hory); vnitřek 0.
  const depth = new Int32Array(count).fill(-1);
  let ring: number[] = [];
  for (let i = 0; i < count; i++) {
    if (cost[i] !== 0 && mountain[i] === 0) {
      depth[i] = 0;
      ring.push(i);
    }
  }
  for (let k = 1; ring.length > 0; k++) {
    const next: number[] = [];
    for (const i of ring) {
      for (const [dx, dy] of NESW) {
        const j = indexOf(xOf(i) + dx, yOf(i) + dy);
        if (j < 0 || mountain[j] === 0 || depth[j] !== -1) continue;
        depth[j] = k;
        next.push(j);
      }
    }
    ring = next;
  }

  // Odtok: průlom ven (první soused venku v pořadí N, E, S, W). Ostatní uvnitř k nižšímu sousedovi
  // v řádku (nejnižšímu z E, W), nebo ve sloupci (z N, S) – losem (hash políčka se solí `drain`)
  // s vahou podle spádu, takže řeka v průměru teče po spádu jako vzdušnou čarou. Horské políčko
  // k nižšímu sousedovi blíž vnitřku (hory odtékají dovnitř kotliny), a není-li takový (soutěska
  // k průlomu), k nejnižšímu. Remíza výšky – dřívější v pořadí N, E, S, W. Nejnižší soused je
  // vždy níž (výška = nižší soused + kladná část ceny), odtok vede vždy dolů.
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
    const h = height[i] as number;
    let row: Drain = Drain.E;
    let rowH = h;
    let column: Drain = Drain.N;
    let columnH = h;
    let lowest: Drain = Drain.N;
    let lowestH = h;
    let inward: Drain | null = null;
    let inwardH = h;
    for (const [dx, dy, d] of NESW) {
      const j = indexOf(x + dx, y + dy);
      if (j < 0 || cost[j] === 0) continue;
      const nh = height[j] as number;
      if (nh < lowestH) {
        lowest = d;
        lowestH = nh;
      }
      if (nh < inwardH && (depth[j] as number) < (depth[i] as number)) {
        inward = d;
        inwardH = nh;
      }
      if (dy === 0 && nh < rowH) {
        row = d;
        rowH = nh;
      } else if (dx === 0 && nh < columnH) {
        column = d;
        columnH = nh;
      }
    }
    if (mountain[i] === 1) {
      drain[i] = inward ?? lowest;
      continue;
    }
    const rowDrop = h - rowH;
    const columnDrop = h - columnH;
    const pick = cellUnit(base, SKELETON_SALT.drain, x, y) * (rowDrop + columnDrop);
    drain[i] = pick < rowDrop ? row : column;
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
