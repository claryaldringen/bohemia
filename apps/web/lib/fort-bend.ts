// Ohyb čáry hradby kolem terénu, kde hradba stát nesmí (fortifications.md – Kreslení čáry): nejkratší
// cesta po mřížce volných buněk mezi dvěma body hráče, zjednodušená na málo bodů (`bendPath` –
// čistá funkce, co je „volné“, dodá volající). `fortLineBend` ji spojí s kontrolou jádra: terén,
// přes který hradba nesmí, je voda, skalní výchoz (sráz je skála) a okraj krajiny.

import {
  FORTIFICATIONS,
  FORT_OUTSIDE,
  FORT_OVER_OUTCROP,
  FORT_OVER_WATER,
  OUTCROP_RADIUS_M,
  checkFortificationPlacement,
  obstacleStatus,
  obstaclesNear,
  obstaclesOf,
  reservedBand,
  surfaceAt,
  type FortKind,
  type Landscape,
  type PlacementVillage,
} from '@bohemia/game';
import type { FortEditPoint } from './fort-points';

export interface FortBendOptions {
  /** Krok mřížky (m). */
  stepM?: number;
  /** O kolik se okno hledání rozšíří kolem spojnice (m); nejméně polovina její délky. */
  marginM?: number;
  /** Nejvýš buněk okna – delší spojnice se hledá hrubším krokem. */
  maxCells?: number;
  /**
   * Buňky, kudy cesta smí, ale nerada (krok tudy stojí `SOFT_COST`× víc) – okolí konce čáry, který
   * se opírá o sráz nebo břeh: cesta od něj napřed nejkratší cestou vyjde na volnou zem.
   */
  soft?: (x: number, z: number) => boolean;
}

const DEFAULTS = { stepM: 2.5, marginM: 40, maxCells: 40_000 };

/** Kolikrát dražší je krok do buňky `soft`. */
const SOFT_COST = 4;

/** Nejvýš tolik m smí zjednodušená cesta (`bendSimplified`) uhnout od cesty po mřížce. */
const SIMPLIFY_M = 1;

/** Halda dvojic (klíč, buňka) – nejmenší klíč nahoře. */
class MinHeap {
  private readonly keys: number[] = [];
  private readonly cells: number[] = [];

  get size(): number {
    return this.keys.length;
  }

  push(key: number, cell: number): void {
    let i = this.keys.length;
    this.keys.push(key);
    this.cells.push(cell);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.keys[parent]! <= this.keys[i]!) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): number {
    const top = this.cells[0]!;
    const key = this.keys.pop()!;
    const cell = this.cells.pop()!;
    if (this.keys.length > 0) {
      this.keys[0] = key;
      this.cells[0] = cell;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let least = i;
        if (l < this.keys.length && this.keys[l]! < this.keys[least]!) least = l;
        if (r < this.keys.length && this.keys[r]! < this.keys[least]!) least = r;
        if (least === i) break;
        this.swap(i, least);
        i = least;
      }
    }
    return top;
  }

  private swap(i: number, j: number): void {
    const k = this.keys[i]!;
    this.keys[i] = this.keys[j]!;
    this.keys[j] = k;
    const c = this.cells[i]!;
    this.cells[i] = this.cells[j]!;
    this.cells[j] = c;
  }
}

/** Cesta kolem terénu: rohy cesty (`corners` – co nejméně bodů) a hustší cesta po mřížce. */
export interface FortBend {
  /** Jen rohy – body, mezi kterými je přímá spojnice volná. */
  corners: FortEditPoint[];
  /** Cesta po mřížce zjednodušená jen o body na přímce (drží se volných buněk těsněji). */
  dense: FortEditPoint[];
}

/**
 * Body, které je třeba vložit mezi `a` a `b`, aby čára nevedla přes místa, kde `blocked` vrací
 * true: nejkratší cesta po mřížce volných buněk (A*, osm směrů, bez řezání rohů) v okně kolem
 * spojnice. Prázdné seznamy – přímá spojnice je volná; null – cesta v okně není (nebo je čára
 * kratší než krok). Krajní body `a`, `b` se za volné berou vždy (konec čáry se opírá o sráz).
 */
export function bendPath(
  a: FortEditPoint,
  b: FortEditPoint,
  blocked: (x: number, z: number) => boolean,
  options: FortBendOptions = {},
): FortBend | null {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let step = options.stepM ?? DEFAULTS.stepM;
  const free = (p: FortEditPoint, q: FortEditPoint): boolean =>
    segmentFree(p, q, blocked, step, a, b);
  if (free(a, b)) return { corners: [], dense: [] };
  if (length < step * 2) return null;
  const margin = Math.max(options.marginM ?? DEFAULTS.marginM, length / 2);
  const minX = Math.min(a[0], b[0]) - margin;
  const minZ = Math.min(a[1], b[1]) - margin;
  const spanX = Math.abs(b[0] - a[0]) + 2 * margin;
  const spanZ = Math.abs(b[1] - a[1]) + 2 * margin;
  const maxCells = options.maxCells ?? DEFAULTS.maxCells;
  while ((spanX / step + 1) * (spanZ / step + 1) > maxCells) step *= 1.5;
  const cols = Math.floor(spanX / step) + 1;
  const rows = Math.floor(spanZ / step) + 1;
  const cellOf = (p: FortEditPoint): number =>
    Math.round((p[1] - minZ) / step) * cols + Math.round((p[0] - minX) / step);
  const worldOf = (cell: number): FortEditPoint => [
    minX + (cell % cols) * step,
    minZ + Math.floor(cell / cols) * step,
  ];
  const start = cellOf(a);
  const goal = cellOf(b);
  if (start === goal) return null;
  // 0 – nezjištěno, 1 – volná, 2 – plná, 3 – volná, ale drahá (`soft`)
  const state = new Uint8Array(cols * rows);
  const soft = options.soft;
  const open = (cell: number): boolean => {
    if (state[cell] === 0) {
      const [x, z] = worldOf(cell);
      const full = cell !== start && cell !== goal && blocked(x, z);
      state[cell] = full ? 2 : soft?.(x, z) ? 3 : 1;
    }
    return state[cell] !== 2;
  };
  const cost = new Float64Array(cols * rows).fill(Infinity);
  const from = new Int32Array(cols * rows).fill(-1);
  const done = new Uint8Array(cols * rows);
  const gx = goal % cols;
  const gz = Math.floor(goal / cols);
  const estimate = (cell: number): number => {
    const dx = Math.abs((cell % cols) - gx);
    const dz = Math.abs(Math.floor(cell / cols) - gz);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };
  const heap = new MinHeap();
  cost[start] = 0;
  heap.push(estimate(start), start);
  let found = false;
  while (heap.size > 0) {
    const cell = heap.pop();
    if (done[cell]) continue;
    done[cell] = 1;
    if (cell === goal) {
      found = true;
      break;
    }
    const cx = cell % cols;
    const cz = Math.floor(cell / cols);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
        const next = nz * cols + nx;
        if (done[next] || !open(next)) continue;
        // šikmo jen mezi dvěma volnými buňkami – cesta neřeže roh překážky
        if (dx !== 0 && dz !== 0 && (!open(cz * cols + nx) || !open(nz * cols + cx))) continue;
        const reached =
          cost[cell]! +
          (dx !== 0 && dz !== 0 ? Math.SQRT2 : 1) * (state[next] === 3 ? SOFT_COST : 1);
        if (reached < cost[next]! - 1e-9) {
          cost[next] = reached;
          from[next] = cell;
          heap.push(reached + estimate(next), next);
        }
      }
    }
  }
  if (!found) return null;
  const path: FortEditPoint[] = [];
  for (let cell = goal; cell !== -1; cell = from[cell]!) path.push(worldOf(cell));
  path.reverse();
  path[0] = a;
  path[path.length - 1] = b;
  // rohy: od každého bodu nejdál, kam vede volná přímá spojnice
  const corners: FortEditPoint[] = [];
  let at = 0;
  while (at < path.length - 1) {
    let next = at + 1;
    for (let k = path.length - 1; k > at + 1; k--) {
      if (free(path[at]!, path[k]!)) {
        next = k;
        break;
      }
    }
    if (next < path.length - 1) corners.push(path[next]!);
    at = next;
  }
  return { corners, dense: bendSimplified(path, SIMPLIFY_M).slice(1, -1) };
}

/** Je úsečka `p`–`q` volná? Vzorky po půl kroku; okolí konců čáry `a`, `b` se nehlídá. */
function segmentFree(
  p: FortEditPoint,
  q: FortEditPoint,
  blocked: (x: number, z: number) => boolean,
  step: number,
  a: FortEditPoint,
  b: FortEditPoint,
): boolean {
  const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const n = Math.max(1, Math.ceil(length / (step / 2)));
  const nearEnd = (x: number, z: number): boolean =>
    Math.hypot(x - a[0], z - a[1]) < step || Math.hypot(x - b[0], z - b[1]) < step;
  for (let k = 0; k <= n; k++) {
    const x = p[0] + ((q[0] - p[0]) * k) / n;
    const z = p[1] + ((q[1] - p[1]) * k) / n;
    if (!nearEnd(x, z) && blocked(x, z)) return false;
  }
  return true;
}

/**
 * Zjednoduší lomenou čáru (Douglas–Peucker): vynechá body, které od spojnice ponechaných neleží
 * dál než `toleranceM`. První a poslední bod zůstávají.
 */
export function bendSimplified(
  path: readonly FortEditPoint[],
  toleranceM: number,
): FortEditPoint[] {
  if (path.length <= 2) return [...path];
  const keep = new Uint8Array(path.length);
  keep[0] = 1;
  keep[path.length - 1] = 1;
  const stack: [number, number][] = [[0, path.length - 1]];
  while (stack.length > 0) {
    const [lo, hi] = stack.pop()!;
    const p = path[lo]!;
    const q = path[hi]!;
    const ex = q[0] - p[0];
    const ez = q[1] - p[1];
    const len = Math.hypot(ex, ez);
    let worst = -1;
    let worstD = toleranceM;
    for (let k = lo + 1; k < hi; k++) {
      const r = path[k]!;
      const d =
        len > 0
          ? Math.abs((r[0] - p[0]) * ez - (r[1] - p[1]) * ex) / len
          : Math.hypot(r[0] - p[0], r[1] - p[1]);
      if (d > worstD) {
        worstD = d;
        worst = k;
      }
    }
    if (worst !== -1) {
      keep[worst] = 1;
      stack.push([lo, worst], [worst, hi]);
    }
  }
  return path.filter((_, i) => keep[i] === 1);
}

/** Důvody kontroly, které ohyb řeší – terén, ne stavby vsi (ty zůstávají chybou u kurzoru). */
const BEND_REASONS: ReadonlySet<string> = new Set([
  FORT_OVER_WATER,
  FORT_OVER_OUTCROP,
  FORT_OUTSIDE,
]);

/** O kolik dál od terénu, než sahá vyhrazený pás, cesta vede (m) – zkouší se postupně. */
const BEND_SLACK_M = [2.5, 5];

/** Nejmenší odstup od terénu u konce čáry (m) – konec se o sráz nebo břeh opírá. */
const BEND_END_CLEARANCE_M = 1;

/**
 * Smí kolem bodu (x, z) stát hradba s odstupem `clearanceM`? Hlídá totéž co kontrola jádra
 * z terénu: okraj krajiny, políčka vody a skalní výchozy (bez těch, které ves odstranila).
 */
export function fortTerrainBlocked(
  landscape: Landscape,
  village: PlacementVillage | null,
  clearanceM: number,
): (x: number, z: number) => boolean {
  const half = (landscape.size * landscape.cellSizeM) / 2;
  const cell = landscape.cellSizeM;
  const obstacles = obstaclesOf(landscape);
  const status = obstacleStatus(village?.obstacleChanges);
  const reach = clearanceM + OUTCROP_RADIUS_M * 2;
  return (x, z) => {
    if (Math.abs(x) > half - clearanceM || Math.abs(z) > half - clearanceM) return true;
    const x0 = Math.max(0, Math.floor((x - clearanceM + half) / cell));
    const x1 = Math.min(landscape.size - 1, Math.floor((x + clearanceM + half) / cell));
    const z0 = Math.max(0, Math.floor((z - clearanceM + half) / cell));
    const z1 = Math.min(landscape.size - 1, Math.floor((z + clearanceM + half) / cell));
    for (let tz = z0; tz <= z1; tz++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (surfaceAt(landscape, tx, tz) === 'water') return true;
      }
    }
    for (const i of obstaclesNear(obstacles, x - reach, z - reach, x + reach, z + reach)) {
      if (status.kindOf(obstacles, i) !== 'outcrop') continue;
      const radius = OUTCROP_RADIUS_M * obstacles.scale[i]! + clearanceM;
      if (Math.hypot(obstacles.x[i]! - x, obstacles.z[i]! - z) < radius) return true;
    }
    return false;
  };
}

/**
 * Ohne otevřenou čáru `points` mezi body `segment` a `segment + 1`, když přímá spojnice vede
 * terénem, kde hradba druhu `kind` stát nesmí (voda, skalní výchoz, okraj krajiny – důvody
 * `checkFortificationPlacement`): vloží mezi ně body cesty po nejbližším stavitelném terénu
 * (`bendPath`). Vrací nové body čáry; null – spojnice terénem nevede, cesta se nenašla, kus
 * s ohybem neprojde kontrolou, nebo by čára měla víc bodů, než smí (čára zůstane, jak je, a chybu
 * ukáže náhled u kurzoru).
 */
export function fortLineBend(
  landscape: Landscape,
  village: PlacementVillage,
  points: readonly FortEditPoint[],
  segment: number,
  kind: FortKind,
): FortEditPoint[] | null {
  const a = points[segment];
  const b = points[segment + 1];
  if (!a || !b) return null;
  const check = (line: readonly FortEditPoint[]): { ok: boolean; reason: string | null } =>
    checkFortificationPlacement(
      landscape,
      village,
      obstaclesOf(landscape),
      line.map(([x, z]): [number, number] => [x, z]),
      kind,
      undefined,
      undefined,
      undefined,
      true,
    );
  const straight = check([a, b]);
  if (straight.ok || straight.reason === null || !BEND_REASONS.has(straight.reason)) return null;
  const reserved = reservedBand(kind);
  const band = Math.max(reserved.inM, reserved.outM);
  let fallback: FortEditPoint[] | null = null;
  const tight = fortTerrainBlocked(landscape, village, BEND_END_CLEARANCE_M);
  for (const slack of BEND_SLACK_M) {
    // u konců spojnice stačí malý odstup (konec čáry se opírá o sráz nebo břeh – pás hradby vede
    // napříč, ne za konec); cesta odtud ale co nejdřív vyjde na zem s plným odstupem
    const wide = fortTerrainBlocked(landscape, village, band + slack);
    const reach = band + slack + 2.5;
    const nearEnd = (x: number, z: number): boolean =>
      Math.hypot(x - a[0], z - a[1]) < reach || Math.hypot(x - b[0], z - b[1]) < reach;
    const path = bendPath(a, b, (x, z) => (nearEnd(x, z) ? tight(x, z) : wide(x, z)), {
      soft: (x, z) => nearEnd(x, z) && wide(x, z),
    });
    if (!path) continue;
    for (const middle of [path.corners, path.dense]) {
      if (middle.length === 0) continue;
      if (points.length + middle.length > FORTIFICATIONS.outline.maxPoints) continue;
      if (!check([a, ...middle, b]).ok) continue;
      const bent = [...points.slice(0, segment + 1), ...middle, ...points.slice(segment + 1)];
      // křivka vede i podle sousedních bodů – celá čára může vyjít jinak než samotný kus
      const whole = check(bent);
      if (whole.ok || whole.reason === null || !BEND_REASONS.has(whole.reason)) return bent;
      fallback ??= bent;
    }
  }
  return fallback;
}
