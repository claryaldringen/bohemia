import { length2 } from '../det-math';
import { CLIMB_SLOPE, SLOPE_GRID_PER_TILE, slopeGrid } from '../steep';
import type { Terrain } from '../terrain';
import {
  CELL_SIZE_M,
  promontoriesOf,
  SURFACE_CODES,
  type Landscape,
  type StreamPoint,
} from '../types';

// Nájezd k brodu (landscape.md – Neprůchodný svah, nájezd k brodu; premium-landscapes.md – Skalní
// meandr; návrh Clauda 2. 12. 2026): k brodu prémiové krajiny se musí dát dojít pěšky z obou
// břehů – svah nad `CLIMB_SLOPE` je neprůchodný (Martin 2. 12. 2026: „Pěšina by na takovém svahu
// neměla jít postavit. Takže ani vesničané ne“), a kde brod leží pod čelem ostrožny nebo pod
// skalním břehem zaříznutého potoka, srovná generátor břeh do nájezdu – přirozeného sjezdu
// k vodě – z brodu k nejbližší schůdné krajině toho břehu. Jinde terén beze změny. Kontrola typu
// (`fordAccessFailure`) pak pustí jen krajinu, kde ze vsi vede pěšky cesta ke každému brodu, na
// druhý břeh i na plošinu ostrožny. Mřížka je mřížka sklonu (= pěšin, `SLOPE_GRID_PER_TILE`
// bodů na políčko), voda z políček; jen deterministická matematika (det-math).

/** Nájezd k brodu (návrh Clauda, 2. 12. 2026). */
export const FORD_RAMP = {
  /** Podélný sklon nájezdu nejvýš (m/m) – pod `CLIMB_SLOPE` i s bočním sklonem. */
  grade: 0.18,
  /** Nájezd u vody nad hladinou brodu (m). */
  bankM: 0.5,
  /** Políčka vedle nájezdu nejvýš tolik m nad ním nebo pod ním (boční sklon). */
  sideM: 2,
  /** Schůdná krajina, ke které nájezd vede (a břeh, který se počítá): aspoň tento podíl mapy. */
  minAreaShare: 0.01,
  /** Hledání nájezdu drží dole u vody: krok je dražší o výšku nad brodem / tolik m. */
  heightPenaltyM: 10,
  /** Nejdelší nájezd (políčka). */
  maxCells: 40,
} as const;

/** Terén pro nájezd a kontrolu: výšky a voda políček, toky (potok, přítok a řeky). */
interface Ground {
  readonly size: number;
  readonly heights: Float32Array;
  /** Políčko je voda. */
  readonly isWater: (tile: number) => boolean;
  readonly courses: readonly (readonly StreamPoint[])[];
}

/** Schůdnost mřížky sklonu, brody a břehy. */
interface Walk {
  readonly n: number;
  /** Bod je souš se sklonem nejvýš `CLIMB_SLOPE` (mimo krajní řadu). */
  readonly walkable: Uint8Array;
  /** Souvislá schůdná oblast bodu (−1 = neschůdný), velikosti oblastí. */
  readonly area: Int32Array;
  readonly areaSize: readonly number[];
  /** Břeh – souvislá souš (bez ohledu na sklon) bodu (−1 = voda, krajní řada), velikosti. */
  readonly region: Int32Array;
  readonly regionSize: readonly number[];
  /** Brod bodu (−1 = není brod) a brod políčka. */
  readonly ford: Int32Array;
  readonly fordTile: Int32Array;
  /** Hladina brodu (nejnižší políčko brodu). */
  readonly fordLevel: readonly number[];
}

function tileOfGrid(size: number, gi: number, gj: number): number {
  const per = SLOPE_GRID_PER_TILE;
  const tx = Math.min(size - 1, Math.round(gi / per));
  const ty = Math.min(size - 1, Math.round(gj / per));
  return ty * size + tx;
}

/** Souvislé oblasti bodů mřížky n × n (8 sousedů; `corners` – úhlopříčně jen přes volné rohy). */
function components(
  n: number,
  pass: (c: number) => boolean,
  corners: boolean,
): { id: Int32Array; size: number[] } {
  const id = new Int32Array(n * n).fill(-1);
  const size: number[] = [];
  for (let s = 0; s < n * n; s++) {
    if (id[s] !== -1 || !pass(s)) continue;
    const k = size.length;
    let count = 0;
    const stack = [s];
    id[s] = k;
    while (stack.length > 0) {
      const c = stack.pop()!;
      count++;
      const i = c % n;
      const j = (c - i) / n;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ii = i + di;
          const jj = j + dj;
          if ((!di && !dj) || ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
          const nc = jj * n + ii;
          if (id[nc] !== -1 || !pass(nc)) continue;
          if (corners && di && dj && (!pass(j * n + ii) || !pass(jj * n + i))) continue;
          id[nc] = k;
          stack.push(nc);
        }
      }
    }
    size.push(count);
  }
  return { id, size };
}

/**
 * Brody toků: úsek po sobě jdoucích mělkých bodů toku je jeden brod; jeho voda jsou vodní
 * políčka, jejichž nejbližší bod ze všech toků leží v tom úseku (jako brod pěšin – nejbližší bod
 * osy je mělký).
 */
function fordTiles(ground: Ground): { tile: Int32Array; level: number[] } {
  const { size, heights, courses } = ground;
  const tile = new Int32Array(size * size).fill(-1);
  const level: number[] = [];
  const all = courses.flat();
  const runs: { from: number; to: number }[] = [];
  let offset = 0;
  for (const course of courses) {
    let start = -1;
    course.forEach((p, k) => {
      if (p.shallow && start < 0) start = k;
      if ((!p.shallow || k === course.length - 1) && start >= 0) {
        runs.push({ from: offset + start, to: offset + (p.shallow ? k : k - 1) });
        start = -1;
      }
    });
    offset += course.length;
  }
  runs.forEach((run, f) => {
    let reach = 0;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let k = run.from; k <= run.to; k++) {
      const p = all[k]!;
      reach = Math.max(reach, p.halfWidthLeft, p.halfWidthRight);
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    reach += 2;
    let low = Infinity;
    for (let y = Math.max(0, Math.floor(y0 - reach)); y <= Math.min(size - 1, y1 + reach); y++) {
      for (let x = Math.max(0, Math.floor(x0 - reach)); x <= Math.min(size - 1, x1 + reach); x++) {
        const t = y * size + x;
        if (!ground.isWater(t) || tile[t] !== -1) continue;
        let best = Infinity;
        let at = -1;
        all.forEach((p, k) => {
          const d = length2(p.x - x, p.y - y);
          if (d < best) {
            best = d;
            at = k;
          }
        });
        if (at < run.from || at > run.to) continue;
        tile[t] = f;
        low = Math.min(low, heights[t]!);
      }
    }
    level.push(low);
  });
  return { tile, level };
}

function walkOf(ground: Ground): Walk {
  const { size } = ground;
  const per = SLOPE_GRID_PER_TILE;
  const n = (size - 1) * per + 1;
  const slope = slopeGrid({ size, cellSizeM: CELL_SIZE_M, heights: ground.heights });
  const fords = fordTiles(ground);
  const water = new Uint8Array(n * n);
  const ford = new Int32Array(n * n).fill(-1);
  const walkable = new Uint8Array(n * n);
  const inner = new Uint8Array(n * n);
  for (let gj = 0; gj < n; gj++) {
    for (let gi = 0; gi < n; gi++) {
      const c = gj * n + gi;
      const t = tileOfGrid(size, gi, gj);
      // krajní řada mřížky je za okrajem pěšin (`EDGE_MARGIN_M`)
      inner[c] = gi > 0 && gj > 0 && gi < n - 1 && gj < n - 1 ? 1 : 0;
      if (ground.isWater(t)) {
        water[c] = 1;
        ford[c] = fords.tile[t]!;
      } else if (inner[c] && slope[c]! <= CLIMB_SLOPE) {
        walkable[c] = 1;
      }
    }
  }
  const area = components(n, (c) => walkable[c] === 1, true);
  const region = components(n, (c) => !water[c] && inner[c] === 1, false);
  return {
    n,
    walkable,
    area: area.id,
    areaSize: area.size,
    region: region.id,
    regionSize: region.size,
    ford,
    fordTile: fords.tile,
    fordLevel: fords.level,
  };
}

/** Pro každý brod: břehy (velké) a body souše vedle brodu na každém z nich. */
function fordBanks(walk: Walk): Map<number, Map<number, number[]>> {
  const { n, ford, region, regionSize } = walk;
  const min = FORD_RAMP.minAreaShare * n * n;
  const banks = new Map<number, Map<number, number[]>>();
  for (let c = 0; c < n * n; c++) {
    const f = ford[c]!;
    if (f < 0) continue;
    const i = c % n;
    const j = (c - i) / n;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const nc = jj * n + ii;
        const r = region[nc]!;
        if (r < 0 || regionSize[r]! < min) continue;
        const sides = banks.get(f) ?? new Map<number, number[]>();
        const cells = sides.get(r) ?? [];
        if (!cells.includes(nc)) cells.push(nc);
        sides.set(r, cells);
        banks.set(f, sides);
      }
    }
  }
  return banks;
}

/** Halda nejmenší ceny (políčko, cena) – Dijkstra nájezdu. */
class MinHeap {
  private readonly items: { tile: number; cost: number }[] = [];
  get size(): number {
    return this.items.length;
  }
  push(tile: number, cost: number): void {
    const a = this.items;
    a.push({ tile, cost });
    let k = a.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (a[p]!.cost < a[k]!.cost || (a[p]!.cost === a[k]!.cost && a[p]!.tile <= a[k]!.tile)) break;
      [a[p], a[k]] = [a[k]!, a[p]!];
      k = p;
    }
  }
  pop(): { tile: number; cost: number } {
    const a = this.items;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        const less = (x: number, y: number): boolean =>
          a[x]!.cost < a[y]!.cost || (a[x]!.cost === a[y]!.cost && a[x]!.tile < a[y]!.tile);
        if (l < a.length && less(l, m)) m = l;
        if (r < a.length && less(r, m)) m = r;
        if (m === k) break;
        [a[m], a[k]] = [a[k]!, a[m]!];
        k = m;
      }
    }
    return top;
  }
}

/**
 * Nájezd jednoho břehu brodu: Dijkstra po políčkách souše toho břehu od políček u vody brodu
 * (krok dražší s výškou nad brodem – nájezd drží dole u vody, pod čelem skály) k nejbližšímu
 * políčku ve velké schůdné oblasti, kam se z hladiny brodu dá vystoupat sklonem `grade`; cesta
 * pak dostane výšku plynule od brodu k cíli a políčka vedle ní nejvýš `sideM` od ní. Vrací, zda
 * se nájezd našel.
 */
function carveRamp(ground: Ground, walk: Walk, f: number, bank: number): boolean {
  const R = FORD_RAMP;
  const { size, heights } = ground;
  const per = SLOPE_GRID_PER_TILE;
  const n = walk.n;
  const minArea = R.minAreaShare * n * n;
  const grid = (t: number): number => Math.floor(t / size) * per * n + (t % size) * per;
  const onBank = (t: number): boolean => !ground.isWater(t) && walk.region[grid(t)] === bank;
  const base = walk.fordLevel[f]! + R.bankM;
  const cost = new Float64Array(size * size).fill(Infinity);
  const length = new Float64Array(size * size);
  const from = new Int32Array(size * size).fill(-1);
  const heap = new MinHeap();
  for (let t = 0; t < size * size; t++) {
    if (walk.fordTile[t] !== f) continue;
    const x = t % size;
    const y = (t - x) / size;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const s = ny * size + nx;
        if (!onBank(s) || cost[s] === 0) continue;
        cost[s] = 0;
        length[s] = 0;
        heap.push(s, 0);
      }
    }
  }
  let target = -1;
  while (heap.size > 0) {
    const { tile, cost: c } = heap.pop();
    if (c > cost[tile]!) continue;
    const g = grid(tile);
    const a = walk.area[g]!;
    if (
      a >= 0 &&
      walk.areaSize[a]! >= minArea &&
      Math.abs(heights[tile]! - base) <= R.grade * CELL_SIZE_M * length[tile]!
    ) {
      target = tile;
      break;
    }
    if (length[tile]! >= R.maxCells) continue;
    const x = tile % size;
    const y = (tile - x) / size;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const s = ny * size + nx;
        if (!onBank(s)) continue;
        const step = dx && dy ? Math.SQRT2 : 1;
        const next = c + step * (1 + Math.abs(heights[s]! - base) / R.heightPenaltyM);
        if (next >= cost[s]!) continue;
        cost[s] = next;
        length[s] = length[tile]! + step;
        from[s] = tile;
        heap.push(s, next);
      }
    }
  }
  if (target < 0) return false;
  // Cesta od brodu k cíli (cíl zůstane), výška plynule od hladiny brodu k cíli.
  const path: number[] = [];
  for (let t = from[target]!; t >= 0; t = from[t]!) path.push(t);
  path.reverse();
  const top = heights[target]!;
  const total = length[target]!;
  const profile = new Map<number, number>();
  for (const t of path) profile.set(t, base + ((top - base) * length[t]!) / total);
  // Políčka vedle nájezdu nejvýš `sideM` od něj (kde sousedí s víc políčky nájezdu, mez z nich).
  const side = new Map<number, { lo: number; hi: number; sum: number; count: number }>();
  for (const [t, h] of profile) {
    const x = t % size;
    const y = (t - x) / size;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const s = ny * size + nx;
        if (s === target || profile.has(s) || ground.isWater(s)) continue;
        const b = side.get(s) ?? { lo: -Infinity, hi: Infinity, sum: 0, count: 0 };
        side.set(s, {
          lo: Math.max(b.lo, h - R.sideM),
          hi: Math.min(b.hi, h + R.sideM),
          sum: b.sum + h,
          count: b.count + 1,
        });
      }
    }
  }
  for (const [t, h] of profile) heights[t] = h;
  for (const [t, b] of side) {
    heights[t] = b.lo > b.hi ? b.sum / b.count : Math.min(b.hi, Math.max(b.lo, heights[t]!));
  }
  return true;
}

function terrainGround(terrain: Terrain): Ground {
  const rivers = terrain.rivers ?? (terrain.river ? [terrain.river] : []);
  return {
    size: terrain.size,
    heights: terrain.heights,
    isWater: (t) => terrain.water[t] === 1,
    courses: [terrain.stream, ...(terrain.tributary ? [terrain.tributary] : []), ...rivers],
  };
}

function landscapeGround(l: Landscape): Ground {
  const rivers = l.rivers ?? (l.river ? [l.river] : []);
  return {
    size: l.size,
    heights: l.heights,
    isWater: (t) => l.surface[t] === SURFACE_CODES.water,
    courses: [l.stream, ...(l.tributary ? [l.tributary] : []), ...rivers],
  };
}

/**
 * Nájezdy k brodům: u každého brodu potoka i řeky, kam se z některého velkého břehu nedá dojít
 * (žádný schůdný bod vedle brodu ve velké schůdné oblasti), srovná břeh do nájezdu
 * (`carveRamp`). Mění výšky terénu na místě; kde je k brodu přístup, terén nemění.
 */
export function rampFords(terrain: Terrain): Terrain {
  const ground = terrainGround(terrain);
  const walk = walkOf(ground);
  const minArea = FORD_RAMP.minAreaShare * walk.n * walk.n;
  for (const [f, sides] of fordBanks(walk)) {
    if (sides.size < 2) continue;
    for (const [bank, cells] of sides) {
      const open = cells.some((c) => {
        const a = walk.area[c]!;
        return a >= 0 && walk.areaSize[a]! >= minArea;
      });
      if (!open) carveRamp(ground, walk, f, bank);
    }
  }
  return terrain;
}

/** Proč krajina neprošla kontrolou přístupu k brodům. */
export type FordAccessFailure = 'ford-bank' | 'plateau';

/**
 * Kontrola typu – přístup pěšky (svah nejvýš `CLIMB_SLOPE`, voda jen brodem): ze vsi se dá
 * dojít ke každému brodu z obou velkých břehů (tedy i na druhý břeh) a na střed každé plošiny
 * ostrožny. Null = v pořádku.
 */
export function fordAccessFailure(l: Landscape): FordAccessFailure | null {
  const walk = walkOf(landscapeGround(l));
  const { n } = walk;
  const per = SLOPE_GRID_PER_TILE;
  const pass = (c: number): boolean => walk.walkable[c] === 1 || walk.ford[c]! >= 0;
  const reached = new Uint8Array(n * n);
  const start = l.villageSite.y * per * n + l.villageSite.x * per;
  const stack = [start];
  reached[start] = 1;
  while (stack.length > 0) {
    const c = stack.pop()!;
    const i = c % n;
    const j = (c - i) / n;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const ii = i + di;
        const jj = j + dj;
        if ((!di && !dj) || ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const nc = jj * n + ii;
        if (reached[nc] || !pass(nc)) continue;
        if (di && dj && (!pass(j * n + ii) || !pass(jj * n + i))) continue;
        reached[nc] = 1;
        stack.push(nc);
      }
    }
  }
  for (const sides of fordBanks(walk).values()) {
    if (sides.size < 2) continue;
    for (const cells of sides.values()) {
      if (!cells.some((c) => reached[c])) return 'ford-bank';
    }
  }
  for (const p of promontoriesOf(l)) {
    if (!reached[Math.round(p.center.y) * per * n + Math.round(p.center.x) * per]) return 'plateau';
  }
  return null;
}
