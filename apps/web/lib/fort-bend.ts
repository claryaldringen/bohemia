// Ohyb čáry hradby kolem terénu, kde hradba stát nesmí (fortifications.md – Kreslení čáry): nejkratší
// cesta po mřížce volných buněk mezi dvěma body hráče, zjednodušená na málo bodů (`bendPath` –
// čistá funkce, co je „volné“, dodá volající). `fortLineBend` ji spojí s kontrolou jádra: terén,
// přes který hradba nesmí, je voda, neprůchodný sráz, skalní výchoz a okraj krajiny.
//
// Překážku pozná ohyb dvakrát a obojí musí sedět: (1) důvod kontroly jádra u přímé spojnice je
// v seznamu `FORT_BEND_REASONS` – jinak se neohýbá vůbec; (2) cestu kolem hledá po vlastní mřížce
// terénu `fortTerrainBlocked` (kontrola jádra říká jen „neprojde“, ne kudy). Nový důvod z terénu
// proto chce řádek v seznamu i pravidlo v `fortTerrainBlocked` (políčka – `tileBlocked`, sráz – `steepNear`).

import {
  FORTIFICATIONS,
  FORT_OUTSIDE,
  FORT_OVER_OUTCROP,
  FORT_OVER_WATER,
  FORT_TOO_STEEP,
  CLIMB_SLOPE,
  OUTCROP_RADIUS_M,
  WAR,
  cellSlopeAtWorld,
  checkFortificationPlacement,
  obstacleStatus,
  obstaclesNear,
  obstaclesOf,
  reservedBand,
  steepGapAt,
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
  /** Celá cesta po mřížce buňku po buňce i s oběma konci – volající ji zjednoduší po svém. */
  grid: FortEditPoint[];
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
  if (free(a, b)) return { corners: [], dense: [], grid: [] };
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
  return { corners, dense: bendSimplified(path, SIMPLIFY_M).slice(1, -1), grid: path };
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

/**
 * Zaoblí rohy lomené čáry: každý vnitřní bod nahradí body kruhového oblouku o poloměru `radiusM`,
 * který se dotýká obou sousedních úseček (krok po oblouku nejvýš `stepM`). Oblouk smí zabrat celý
 * úsek ke konci čáry a polovinu úseku k sousednímu rohu – kde se nevejde, je poloměr menší. První
 * a poslední bod zůstávají; bod na přímce (bez zatáčky) vypadne.
 */
export function bendRounded(
  path: readonly FortEditPoint[],
  radiusM: number,
  stepM: number,
): FortEditPoint[] {
  if (path.length <= 2) return [...path];
  const out: FortEditPoint[] = [path[0]!];
  // bod oblouku shodný s předchozím (oblouk od konce čáry, dva oblouky na jednom rameni) se nepřidá
  const add = (q: FortEditPoint): void => {
    const prev = out[out.length - 1]!;
    if (Math.hypot(q[0] - prev[0], q[1] - prev[1]) >= 1e-6) out.push(q);
  };
  const last = path.length - 1;
  for (let i = 1; i < last; i++) {
    const p = path[i]!;
    const before = path[i - 1]!;
    const after = path[i + 1]!;
    const lenIn = Math.hypot(before[0] - p[0], before[1] - p[1]);
    const lenOut = Math.hypot(after[0] - p[0], after[1] - p[1]);
    if (lenIn === 0 || lenOut === 0) continue;
    // jednotkové směry z rohu zpět a dál; cos úhlu zatáčky = −(u · v)
    const ux = (before[0] - p[0]) / lenIn;
    const uz = (before[1] - p[1]) / lenIn;
    const vx = (after[0] - p[0]) / lenOut;
    const vz = (after[1] - p[1]) / lenOut;
    const cosTurn = Math.max(-1, Math.min(1, -(ux * vx + uz * vz)));
    const turn = Math.acos(cosTurn);
    if (turn < 1e-3) continue;
    // obrat zpět (úhel 180°) oblouk mezi úsečky nedostane – bod zůstane
    if (cosTurn < -0.999) {
      add(p);
      continue;
    }
    const tanHalf = Math.sqrt((1 - cosTurn) / (1 + cosTurn));
    const tangent = Math.min(
      radiusM * tanHalf,
      i === 1 ? lenIn : lenIn / 2,
      i === last - 1 ? lenOut : lenOut / 2,
    );
    const radius = tangent / tanHalf;
    // střed oblouku leží na ose úhlu ve vzdálenosti poloměr ÷ cos(půl zatáčky) od rohu
    const bx = ux + vx;
    const bz = uz + vz;
    const bLen = Math.hypot(bx, bz);
    const toCenter = Math.hypot(radius, tangent);
    const cx = p[0] + (bx / bLen) * toCenter;
    const cz = p[1] + (bz / bLen) * toCenter;
    const sx = p[0] + ux * tangent - cx;
    const sz = p[1] + uz * tangent - cz;
    // směr otáčení: zatáčka vlevo (kladný vektorový součin směru příjezdu a odjezdu) = proti hodinám
    const sign = -ux * vz + uz * vx > 0 ? 1 : -1;
    const n = Math.max(1, Math.ceil((radius * turn) / stepM));
    for (let k = 0; k <= n; k++) {
      const angle = (sign * turn * k) / n;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      add([cx + sx * cos - sz * sin, cz + sx * sin + sz * cos]);
    }
  }
  // oblouk, který zabral celé rameno, končí v posledním bodě – ten zůstane jednou
  const end = path[last]!;
  while (
    out.length > 1 &&
    Math.hypot(out[out.length - 1]![0] - end[0], out[out.length - 1]![1] - end[1]) < 1e-6
  ) {
    out.pop();
  }
  out.push(end);
  return out;
}

/**
 * Důvody kontroly jádra (`checkFortificationPlacement`), na které ohyb reaguje – terén, ne stavby
 * vsi (ty zůstávají chybou u kurzoru). Další důvod z terénu = řádek sem a pravidlo do
 * `fortTerrainBlocked`, ať cesta takový terén obejde.
 */
export const FORT_BEND_REASONS: readonly string[] = [
  FORT_OVER_WATER,
  FORT_TOO_STEEP,
  FORT_OVER_OUTCROP,
  FORT_OUTSIDE,
];

/**
 * O kolik dál od terénu, než sahá vyhrazený pás, cesta vede (m) – zkouší se postupně. Větší odstup
 * (10, 15) je pro široké hradby s velkým nejmenším poloměrem ohybu (`FORTIFICATIONS.minBendM` –
 * roštová a val 8 m, komorová 10 m): cesta těsně kolem terénu má u konce opřeného o skálu nebo
 * břeh ostrý roh, s odstupem je rameno od konce delší a oblouk se vejde.
 */
const BEND_SLACK_M = [2.5, 5, 10, 15];

/**
 * Hrubší zjednodušení cesty po mřížce (m, `bendSimplified`) – zkouší se po rozích a husté cestě:
 * méně bodů dál od sebe dá křivce větší poloměr (kontrola jádra `FORT_SHARP` u širokých hradeb).
 */
const BEND_LOOSE_M = [2.5, 5];

/**
 * Zaoblené rohy (`bendRounded`) – zkouší se až nakonec, když žádná cesta výš neprojde: poloměr
 * oblouku jako násobek nejmenšího poloměru ohybu druhu a krok bodů po oblouku (m). Křivka vedená
 * jediným bodem v pravoúhlém rohu má v měřítku kontroly jádra (`outlineBend`) poloměr jen ≈ 6–9 m,
 * ať jsou ramena jakkoli dlouhá – komorové hradbě (10 m) u konce opřeného o skálu nestačí; oblouk
 * z víc bodů ano.
 */
const BEND_ROUND_FACTOR = 1.25;
const BEND_ROUND_STEP_M = 10;

/** Nejmenší odstup od terénu u konce čáry (m) – konec se o sráz nebo břeh opírá. */
const BEND_END_CLEARANCE_M = 1;

/**
 * Nesmí na políčku (tx, tz) stát hradba kvůli terénu? Voda; sráz se měří po buňkách pochodu
 * (`steepNear`).
 */
function tileBlocked(landscape: Landscape, tx: number, tz: number): boolean {
  return surfaceAt(landscape, tx, tz) === 'water';
}

/**
 * Leží do odstupu `clearanceM` kolem bodu střed buňky pochodu na neprůchodném srázu? Tatáž
 * buňka (`WAR.march.cellM`) a totéž měření (`cellSlopeAtWorld` nad `CLIMB_SLOPE`), jakým sráz hlídá
 * kontrola umístění jádra (`FORT_TOO_STEEP`), a k tomu úzké mezery mezi srázy (`steepGapAt`).
 * Sklon buňky se pamatuje.
 */
function steepNear(landscape: Landscape, clearanceM: number): (x: number, z: number) => boolean {
  const cellM = WAR.march.cellM;
  const extent = landscape.size * landscape.cellSizeM;
  const width = Math.round(extent / cellM);
  const origin = -extent / 2 + cellM / 2;
  const steep = new Map<number, boolean>();
  return (x, z) => {
    const i0 = Math.max(0, Math.ceil((x - clearanceM - origin) / cellM));
    const i1 = Math.min(width - 1, Math.floor((x + clearanceM - origin) / cellM));
    const j0 = Math.max(0, Math.ceil((z - clearanceM - origin) / cellM));
    const j1 = Math.min(width - 1, Math.floor((z + clearanceM - origin) / cellM));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const c = j * width + i;
        let value = steep.get(c);
        if (value === undefined) {
          value =
            cellSlopeAtWorld(landscape, origin + i * cellM, origin + j * cellM, cellM) >
              CLIMB_SLOPE || steepGapAt(landscape, c);
          steep.set(c, value);
        }
        if (value) return true;
      }
    }
    return false;
  };
}

/**
 * Stojí kolem bodu (x, z) do odstupu `clearanceM` terén, kde hradba stát nesmí? Hlídá totéž co
 * kontrola jádra z terénu, ale vlastním výpočtem po bodech (ne podle textu důvodu): okraj krajiny
 * (bod blíž než odstup k okraji), políčka, kde hradba nestojí (`tileBlocked` – voda; kterékoli
 * políčko čtverce ± odstup kolem bodu), a skalní výchozy (střed výchozu blíž než jeho poloměr
 * + odstup; bez těch, které ves odstranila).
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
  const steep = steepNear(landscape, clearanceM);
  return (x, z) => {
    if (Math.abs(x) > half - clearanceM || Math.abs(z) > half - clearanceM) return true;
    const x0 = Math.max(0, Math.floor((x - clearanceM + half) / cell));
    const x1 = Math.min(landscape.size - 1, Math.floor((x + clearanceM + half) / cell));
    const z0 = Math.max(0, Math.floor((z - clearanceM + half) / cell));
    const z1 = Math.min(landscape.size - 1, Math.floor((z + clearanceM + half) / cell));
    for (let tz = z0; tz <= z1; tz++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (tileBlocked(landscape, tx, tz)) return true;
      }
    }
    if (steep(x, z)) return true;
    for (const i of obstaclesNear(obstacles, x - reach, z - reach, x + reach, z + reach)) {
      if (status.kindOf(obstacles, i) !== 'outcrop') continue;
      const radius = OUTCROP_RADIUS_M * obstacles.scale[i]! + clearanceM;
      if (Math.hypot(obstacles.x[i]! - x, obstacles.z[i]! - z) < radius) return true;
    }
    return false;
  };
}

/** Volby ohybu čáry (`fortLineBend`). */
export interface FortLineBendOptions {
  /** Důvody kontroly, které ohyb spustí (výchozí `FORT_BEND_REASONS`). */
  reasons?: readonly string[];
  /**
   * Obrátí server čáru `line` při založení (vnitřek musí ležet vpravo – `orientOpenFort`)?
   * Kontrola se pak dělá v jeho pořadí bodů – vyhrazený pás leží na stejné straně jako na serveru.
   * Bez volby v pořadí kliků.
   */
  flipped?: (line: readonly FortEditPoint[]) => boolean;
}

/**
 * Ohne otevřenou čáru `points` mezi body `segment` a `segment + 1`, když přímá spojnice vede
 * terénem, kde hradba druhu `kind` stát nesmí (voda, skalní výchoz, okraj krajiny – důvody
 * `checkFortificationPlacement` ze seznamu `FORT_BEND_REASONS`): vloží mezi ně body cesty po
 * nejbližším stavitelném terénu (`bendPath` po mřížce `fortTerrainBlocked`). Vrací nové body čáry
 * v pořadí hráče; null – spojnice terénem nevede, cesta se nenašla, kus s ohybem neprojde
 * kontrolou, nebo by čára měla víc bodů, než smí (čára zůstane, jak je, a chybu ukáže náhled
 * u kurzoru).
 */
export function fortLineBend(
  landscape: Landscape,
  village: PlacementVillage,
  points: readonly FortEditPoint[],
  segment: number,
  kind: FortKind,
  options: FortLineBendOptions = {},
): FortEditPoint[] | null {
  const a = points[segment];
  const b = points[segment + 1];
  if (!a || !b) return null;
  const reasons = options.reasons ?? FORT_BEND_REASONS;
  const check = (
    line: readonly FortEditPoint[],
    flip: boolean,
  ): { ok: boolean; reason: string | null } => {
    const ordered = line.map(([x, z]): [number, number] => [x, z]);
    return checkFortificationPlacement(
      landscape,
      village,
      obstaclesOf(landscape),
      flip ? ordered.reverse() : ordered,
      kind,
      undefined,
      undefined,
      undefined,
      true,
    );
  };
  // kus mezi dvěma body se kontroluje ve směru celé čáry, jak ji seřadí server
  const flip = options.flipped?.(points) ?? false;
  const straight = check([a, b], flip);
  if (straight.ok || straight.reason === null || !reasons.includes(straight.reason)) return null;
  const reserved = reservedBand(kind);
  const band = Math.max(reserved.inM, reserved.outM);
  let fallback: FortEditPoint[] | null = null;
  // vložené body `middle` projdou kontrolou kusu: celá čára s nimi, když projde i ona (nebo neprojde
  // z jiného důvodu než kvůli terénu); jinak null a čára zůstane v záloze
  const accepted = (middle: readonly FortEditPoint[]): FortEditPoint[] | null => {
    if (middle.length === 0) return null;
    if (points.length + middle.length > FORTIFICATIONS.outline.maxPoints) return null;
    if (!check([a, ...middle, b], flip).ok) return null;
    const bent = [...points.slice(0, segment + 1), ...middle, ...points.slice(segment + 1)];
    // křivka vede i podle sousedních bodů – celá čára může vyjít jinak než samotný kus
    const whole = check(bent, options.flipped?.(bent) ?? false);
    if (whole.ok || whole.reason === null || !reasons.includes(whole.reason)) return bent;
    fallback ??= bent;
    return null;
  };
  const grids: FortEditPoint[][] = [];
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
    grids.push(path.grid);
    const loose = BEND_LOOSE_M.map((m) => bendSimplified(path.grid, m).slice(1, -1));
    for (const middle of [path.corners, path.dense, ...loose]) {
      const bent = accepted(middle);
      if (bent) return bent;
    }
  }
  // nic neprošlo – tytéž cesty se zaoblenými rohy (široké hradby s koncem těsně u skály nebo břehu)
  const radius = FORTIFICATIONS.minBendM[kind] * BEND_ROUND_FACTOR;
  for (const grid of grids) {
    for (const m of BEND_LOOSE_M) {
      const rounded = bendRounded(bendSimplified(grid, m), radius, BEND_ROUND_STEP_M);
      const bent = accepted(rounded.slice(1, -1));
      if (bent) return bent;
    }
  }
  return fallback;
}
