import { PathHeap } from '../village/paths/network-search';
import { MARCH_ROAD, type MarchGrid } from './march-grid';
import { marchAreaOf, marchAreas, STEP_DIAGONAL, STEP_STRAIGHT } from './march-search';

// Síť cest mapy pro trasu pochodu (war.md – Pohyb – Trasa – Cesta jako zkratka; Martin 5. 12. 2026:
// „Zkusme cestu jako zkratku“): buňky průseku – `MARCH_ROAD` s tempem > 0 (stezka krajiny, pevné
// cesty vsi i úseky zemské stezky, kusy ke kraji, pokračování stezek, mosty) – jako malý graf
// s cenou kroku podle tempa buňky (`ROAD_WALK.speed` – jako chůze). Graf se skládá z mřížky, ne z os
// cest (návrh Clauda): mřížka už zná povodeň, zavřené brány, stavby a spálené mosty, takže trasa po
// grafu vede jen buňkami, kudy skupina opravdu projde. Jen det-math a celá čísla – trasu počítá
// server i prohlížeč.

/** Síť cest jedné mřížky – buňky průseku s tempem > 0 a jejich sousedé. */
export interface RoadNet {
  /** Buňky sítě vzestupně (index mřížky); pořadí v tomto poli je „index sítě“. */
  readonly cells: Int32Array;
  /** Sloupec a řádek každé buňky sítě a její souvislá oblast mřížky (`marchAreas`). */
  readonly ci: Int32Array;
  readonly cj: Int32Array;
  readonly area: Int32Array;
  /** Souvislá část sítě každé buňky (od 0, po indexech první buňky). */
  readonly part: Int32Array;
  /** Sousedé buňky sítě k: `next[first[k]] … next[first[k + 1] − 1]` (indexy sítě). */
  readonly first: Int32Array;
  readonly next: Int32Array;
  /** Cena kroku k sousedovi v tisícinách buňky louky (krok ÷ tempo, průměr obou buněk). */
  readonly cost: Int32Array;
  /** Nejvyšší tempo buňky sítě – dolní odhad času trasy. */
  readonly maxPace: number;
}

/** Sousedé buňky – nejdřív přímé, pak úhlopříčné (stálé pořadí jako hledání). */
const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];

/** Buňka patří do sítě cest: průsek (`MARCH_ROAD`) s tempem > 0. */
export function isRoadCell(grid: MarchGrid, c: number): boolean {
  return (grid.flags[c]! & MARCH_ROAD) !== 0 && grid.pace[c]! > 0;
}

const nets = new WeakMap<MarchGrid, RoadNet>();

/**
 * Síť cest mřížky (paměť po mřížce – `WeakMap` jako `marchAreas`). Sousedé po 8 směrech, úhlopříčně
 * jen kolem buněk sítě (návrh Clauda – vyhlazení úseku po cestě pak vidí po řetězu, `lineClear`
 * s buňkami sítě). Cena kroku = krok rovně 1000 / úhlopříčně 1414 tisícin buňky ÷ tempo, průměr obou
 * buněk, zaokrouhlený na celé číslo.
 */
export function roadNet(grid: MarchGrid): RoadNet {
  const hit = nets.get(grid);
  if (hit) return hit;
  const net = buildRoadNet(grid);
  nets.set(grid, net);
  return net;
}

function buildRoadNet(grid: MarchGrid): RoadNet {
  const w = grid.width;
  const h = grid.height;
  const all = w * h;
  const { flags, pace } = grid;
  const found: number[] = [];
  let maxPace = 0;
  for (let c = 0; c < all; c++) {
    if ((flags[c]! & MARCH_ROAD) === 0 || !(pace[c]! > 0)) continue;
    found.push(c);
    if (pace[c]! > maxPace) maxPace = pace[c]!;
  }
  const n = found.length;
  const cells = Int32Array.from(found);
  // index sítě podle buňky mřížky – jen při skládání
  const index = n > 0 ? new Int32Array(all).fill(-1) : new Int32Array(0);
  for (let k = 0; k < n; k++) index[cells[k]!] = k;
  const ci = new Int32Array(n);
  const cj = new Int32Array(n);
  const area = new Int32Array(n);
  const areas = marchAreas(grid);
  for (let k = 0; k < n; k++) {
    const c = cells[k]!;
    ci[k] = c % w;
    cj[k] = (c - ci[k]!) / w;
    area[k] = marchAreaOf(areas, w, c);
  }
  const first = new Int32Array(n + 1);
  const next: number[] = [];
  const cost: number[] = [];
  for (let k = 0; k < n; k++) {
    first[k] = next.length;
    const c = cells[k]!;
    const i = c % w;
    const j = (c - i) / w;
    for (const [dx, dy] of NEIGHBOURS) {
      const ni = i + dx;
      const nj = j + dy;
      if (ni < 0 || ni >= w || nj < 0 || nj >= h) continue;
      const m = index[nj * w + ni]!;
      if (m < 0) continue;
      const diagonal = dx !== 0 && dy !== 0;
      if (diagonal && (index[j * w + ni]! < 0 || index[nj * w + i]! < 0)) continue;
      const step = diagonal ? STEP_DIAGONAL : STEP_STRAIGHT;
      next.push(m);
      cost.push(Math.round((step / pace[c]! + step / pace[nj * w + ni]!) / 2));
    }
  }
  first[n] = next.length;
  const nextArr = Int32Array.from(next);
  // souvislé části – zaplavení po indexech sítě
  const part = new Int32Array(n).fill(-1);
  const queue = new Int32Array(n);
  let parts = 0;
  for (let k = 0; k < n; k++) {
    if (part[k] !== -1) continue;
    part[k] = parts;
    let head = 0;
    let tail = 0;
    queue[tail++] = k;
    while (head < tail) {
      const q = queue[head++]!;
      for (let e = first[q]!; e < first[q + 1]!; e++) {
        const m = nextArr[e]!;
        if (part[m] === -1) {
          part[m] = parts;
          queue[tail++] = m;
        }
      }
    }
    parts++;
  }
  return {
    cells,
    ci,
    cj,
    area,
    part,
    first,
    next: nextArr,
    cost: Int32Array.from(cost),
    maxPace,
  };
}

/**
 * Buňka sítě (index sítě) nejblíž buňce (i, j) mřížky – čtverec vzdálenosti v buňkách, osa
 * s vahou 0 se nepočítá (okraj mapy – `wi` 0 = jen řádek); jen v souvislé oblasti `area` mřížky
 * (0 = každá) a v části sítě `part` (−1 = každá). Remíza – nižší index (determinismus). −1 = žádná.
 */
export function nearestRoad(
  net: RoadNet,
  i: number,
  j: number,
  wi: number,
  wj: number,
  area: number,
  part: number,
): number {
  let best = -1;
  let bestD = Infinity;
  const { ci, cj } = net;
  for (let k = 0; k < ci.length; k++) {
    const di = ci[k]! - i;
    const dj = cj[k]! - j;
    const d = wi * di * di + wj * dj * dj;
    if (d < bestD && (area === 0 || net.area[k] === area) && (part < 0 || net.part[k] === part)) {
      best = k;
      bestD = d;
    }
  }
  return best;
}

/** Klíč haldy jako `gridSearch`: f × 2²² + (2²² − 1 − g) – při stejném f dřív hlubší uzel. */
const KEY_SCALE = 4194304;
const G_CAP = 4194303;

const heap = new PathHeap();

/**
 * Nejrychlejší trasa po síti cest z buňky sítě `from` do buňky sítě `to` (indexy sítě): řetěz buněk
 * mřížky (8 sousedů, úhlopříčně jen kolem buněk sítě), null = jiná část sítě. A* s celočíselnou
 * cenou (`RoadNet.cost`) a odhadem octile po nejvyšším tempu sítě (nikdy víc než skutečná cena).
 * Remízy: klíč haldy jako `gridSearch`, ze stejně drahých předchůdců vyšší index.
 */
export function roadSearch(
  grid: MarchGrid,
  net: RoadNet,
  from: number,
  to: number,
): number[] | null {
  if (net.part[from] !== net.part[to]) return null;
  const n = net.cells.length;
  const w = grid.width;
  const straight = Math.floor(STEP_STRAIGHT / net.maxPace);
  const diagonal = Math.floor(STEP_DIAGONAL / net.maxPace);
  const goal = net.cells[to]!;
  const ti = goal % w;
  const tj = (goal - ti) / w;
  const estimate = (k: number): number => {
    const c = net.cells[k]!;
    const i = c % w;
    const a = i < ti ? ti - i : i - ti;
    const j = (c - i) / w;
    const b = j < tj ? tj - j : j - tj;
    return a > b ? straight * (a - b) + diagonal * b : straight * (b - a) + diagonal * a;
  };
  const g = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  heap.clear();
  g[from] = 0;
  heap.push(from, estimate(from) * KEY_SCALE + G_CAP);
  while (heap.size > 0) {
    const k = heap.pop();
    if (closed[k] === 1) continue;
    closed[k] = 1;
    if (k === to) {
      const chain: number[] = [];
      for (let q = k; q >= 0; q = parent[q]!) chain.push(net.cells[q]!);
      chain.reverse();
      return chain;
    }
    const gk = g[k]!;
    for (let e = net.first[k]!; e < net.first[k + 1]!; e++) {
      const m = net.next[e]!;
      if (closed[m] === 1) continue;
      const ng = gk + net.cost[e]!;
      if (ng < g[m]!) {
        g[m] = ng;
        parent[m] = k;
        heap.push(m, (ng + estimate(m)) * KEY_SCALE + (G_CAP - (ng > G_CAP ? G_CAP : ng)));
      } else if (ng === g[m]! && k > parent[m]!) {
        parent[m] = k;
      }
    }
  }
  return null;
}
