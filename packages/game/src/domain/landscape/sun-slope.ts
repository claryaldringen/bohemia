import { length2 } from './det-math';
import { SUN_RAYS } from './relief';
import { SLOPE_GRID_PER_TILE, slopeAtGrid, slopeGridHeight, type SlopeGround } from './steep';

// Svah ke slunci (wine.md – Jižní svah – dvojnásobná úroda): sklon a spád ke slunci v bodě mřížky
// sklonu a největší sklon uvnitř čtverce stavby. Jen čte výšky krajiny – generátor ho nevolá,
// krajina, vrstvy ani zlaté otisky se kvůli němu nemění. Deterministická vrstva (det-math):
// barvu čtverce vinice počítá server i prohlížeč a musí jim vyjít bit po bitu stejně.

/** Sklon v bodě mřížky sklonu a jeho díl ve směru ke slunci (m/m, herní výšky). */
export interface SunSlope {
  /** Sklon (m/m) – jako `slopeAtGrid`. */
  slope: number;
  /** Sklon ve směru ke slunci (m/m): kladný = spád ke slunci (jako `Relief.sunwardAt`). */
  sunward: number;
}

/** Bod světa (x, z – m), jako `Point` umisťování staveb. */
type WorldPoint = readonly [number, number];

// Vodorovný směr ke slunci (opačný ke směru paprsků) – týmiž operacemi jako `buildRelief`, aby
// svah ke slunci seděl s osluněnými svahy flóry (Martin 3. 12. 2026: „ok, tak dáme a, aspoň to
// bude sedět s ostatní flórou“).
const SUN_LENGTH = length2(SUN_RAYS.x, SUN_RAYS.z);
const SUN_X = -SUN_RAYS.x / SUN_LENGTH;
const SUN_Z = -SUN_RAYS.z / SUN_LENGTH;

/**
 * Tolerance (m), se kterou bod mřížky leží na hraně mnohoúhelníku – bod na hraně čtverce patří
 * do čtverce (návrh Clauda: čtverec je i se svým okrajem, sousední čtverce sdílejí body hrany).
 */
const EDGE_EPSILON_M = 1e-6;

/** Krok mřížky sklonu (m) – čtvrtina políčka, ≈ 3,75 m. */
function gridStep(l: SlopeGround): number {
  return l.cellSizeM / SLOPE_GRID_PER_TILE;
}

/** Souřadnice světa bodu mřížky sklonu (0, 0) – střed políčka (0, 0). */
function gridOrigin(l: SlopeGround): number {
  return (-l.size * l.cellSizeM) / 2 + l.cellSizeM / 2;
}

/** Největší index bodu mřížky sklonu (v obou osách). */
function gridMax(l: SlopeGround): number {
  return (l.size - 1) * SLOPE_GRID_PER_TILE;
}

/** Index nejbližšího bodu mřížky sklonu v jedné ose (oříznutý na krajinu) – jako `slopeAtWorld`. */
function nearestGridIndex(l: SlopeGround, world: number): number {
  return Math.min(gridMax(l), Math.max(0, Math.round((world - gridOrigin(l)) / gridStep(l))));
}

/**
 * Sklon a sklon ke slunci v bodě mřížky sklonu nejbližším bodu světa (jako `slopeAtWorld`).
 * Gradient středovými rozdíly jako `slopeAtGrid` – sklon vyjde bit po bitu stejně; svah klesá
 * ve směru −gradientu, ke slunci, když ten míří ke slunci (jako `buildRelief`).
 */
export function sunSlopeAt(l: SlopeGround, x: number, z: number): SunSlope {
  const gi = nearestGridIndex(l, x);
  const gj = nearestGridIndex(l, z);
  const step = gridStep(l);
  const gx = (slopeGridHeight(l, gi + 1, gj) - slopeGridHeight(l, gi - 1, gj)) / (2 * step);
  const gz = (slopeGridHeight(l, gi, gj + 1) - slopeGridHeight(l, gi, gj - 1)) / (2 * step);
  // 0 − x místo −x: na rovině žádná záporná nula
  return { slope: length2(gx, gz), sunward: 0 - (gx * SUN_X + gz * SUN_Z) };
}

/** Bod p leží na úsečce a–b (v toleranci `EDGE_EPSILON_M`). */
function onEdge(p: WorldPoint, a: WorldPoint, b: WorldPoint): boolean {
  const ex = b[0] - a[0];
  const ez = b[1] - a[1];
  const length = length2(ex, ez);
  if (length === 0) return length2(p[0] - a[0], p[1] - a[1]) <= EDGE_EPSILON_M;
  // vzdálenost od přímky a průmět mezi konci úsečky
  const cross = ex * (p[1] - a[1]) - ez * (p[0] - a[0]);
  if (Math.abs(cross) > EDGE_EPSILON_M * length) return false;
  const along = (ex * (p[0] - a[0]) + ez * (p[1] - a[1])) / length;
  return along >= -EDGE_EPSILON_M && along <= length + EDGE_EPSILON_M;
}

/** Bod leží uvnitř mnohoúhelníku nebo na jeho hraně (sudý-lichý paprsek). */
function insideOrOnEdge(p: WorldPoint, polygon: readonly WorldPoint[]): boolean {
  let inside = false;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    if (onEdge(p, a, b)) return true;
    const crosses = a[1] > p[1] !== b[1] > p[1];
    if (crosses && p[0] < a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside;
  }
  return inside;
}

/**
 * Největší sklon (m/m) bodů mřížky sklonu uvnitř mnohoúhelníku i na jeho hraně – vždy aspoň
 * bodu nejbližšího těžišti rohů (malý mnohoúhelník mezi body mřížky). Body mimo krajinu se
 * nepočítají. Sklon bodu jako `slopeAtGrid` (neprůchodný svah nad `CLIMB_SLOPE`).
 */
export function maxSlopeIn(l: SlopeGround, corners: readonly WorldPoint[]): number {
  let cx = 0;
  let cz = 0;
  for (const [x, z] of corners) {
    cx += x;
    cz += z;
  }
  const count = Math.max(1, corners.length);
  let max = slopeAtGrid(l, nearestGridIndex(l, cx / count), nearestGridIndex(l, cz / count));
  if (corners.length < 3) return max;

  const origin = gridOrigin(l);
  const step = gridStep(l);
  const last = gridMax(l);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of corners) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  // rozsah indexů s rezervou o toleranci hrany – bod na hraně se nesmí ztratit zaokrouhlením
  const from = (world: number): number =>
    Math.max(0, Math.ceil((world - EDGE_EPSILON_M - origin) / step));
  const to = (world: number): number =>
    Math.min(last, Math.floor((world + EDGE_EPSILON_M - origin) / step));
  for (let gj = from(minZ); gj <= to(maxZ); gj++) {
    for (let gi = from(minX); gi <= to(maxX); gi++) {
      if (!insideOrOnEdge([origin + gi * step, origin + gj * step], corners)) continue;
      max = Math.max(max, slopeAtGrid(l, gi, gj));
    }
  }
  return max;
}
