import { detAtan2 } from '../../landscape/det-math';
import type { MapSide } from '../../landscape/skeleton/types';
import type { GridCell } from '../../village/people/world-grid';
import { WORLD_BORDER } from '../rules-world';
import { cellUnit, SKELETON_SALT, skeletonBase } from './hash';

// Maska světa (world-skeleton.md – Hranice po horách, Martin 9. 12. 2026: „Ano hranoci po
// horách“; Rozhodnutí plánu 1–3 – návrh Clauda): vnitřek kotliny kolem políčka (0, 0), pás
// horských map kolem něj a za ním „venku“ (cizí země). Čistá funkce seedu světa – jen celá čísla,
// + − × ÷, `Math.floor` a `detAtan2`, takže server i prohlížeč dostanou bit po bitu stejnou masku.
// Počítá se jednou na seed a drží v mezipaměti; výsledek nezávisí na pořadí dotazů.

/** Obdélník políček mřížky světa (meze včetně). */
export interface CellRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** Tvar světa – kde smějí být mapy hráčů (umístění, pochod, cesty). */
export interface WorldShape {
  /** Obdélník vnitřku. */
  readonly bounds: CellRect;
  inside(cell: GridCell): boolean;
}

/** Maska světa jednoho seedu – vnitřek, pás hor a venku. */
export interface WorldMask extends WorldShape {
  readonly worldSeed: number;
  /** Obdélník vnitřku i hor. */
  readonly outer: CellRect;
  /** Počet map uvnitř. */
  readonly insideCount: number;
  /** Je políčko horská mapa (mimo vnitřek, v pásu hor)? */
  mountain(cell: GridCell): boolean;
}

/** Hodnoty masky v poli. */
const OUTSIDE = 0;
const MOUNTAIN = 1;
const INSIDE = 2;

const TWO_PI = 2 * Math.PI;
/** Pojistka ustálení tvaru vnitřku (kola úprav) – v praxi stačí pár kol. */
const SETTLE_ROUNDS = 64;

/** Sousedé v pořadí N, E, S, W (sever = +y mřížky světa). */
const SIDES: readonly { readonly side: MapSide; readonly dx: number; readonly dy: number }[] = [
  { side: 'N', dx: 0, dy: 1 },
  { side: 'E', dx: 1, dy: 0 },
  { side: 'S', dx: 0, dy: -1 },
  { side: 'W', dx: -1, dy: 0 },
];

/** Přechod hladký na obou koncích (smoothstep na [0, 1]) – jako `biasNoise` odvodnění. */
function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Podíl obvodu v [0, 1) pro úhel v radiánech (libovolný – převede se do jedné otáčky). */
function turnOf(angle: number): number {
  const t = angle / TWO_PI;
  return t - Math.floor(t);
}

/**
 * Periodický hodnotový šum po obvodu v [0, 1): `knots` uzlů s hodnotami z hashe (sůl `salt`),
 * mezi nimi `fade` – uzel `knots` je zase uzel 0, takže šum navazuje dokola.
 */
function ringNoise(base: number, salt: number, knots: number, turn: number): number {
  const u = turn * knots;
  const k = Math.floor(u);
  const f = fade(u - k);
  const v0 = cellUnit(base, salt, k % knots, 0);
  const v1 = cellUnit(base, salt, (k + 1) % knots, 0);
  return v0 + (v1 - v0) * f;
}

/** Poloměr hranice pro podíl obvodu `turn` – Rozhodnutí plánu 1. */
function radiusAtTurn(base: number, turn: number): number {
  const { radius, radiusKnots, detailKnots, detailShare } = WORLD_BORDER;
  const coarse = ringNoise(base, SKELETON_SALT.borderRadius, radiusKnots, turn);
  const detail = ringNoise(base, SKELETON_SALT.borderDetail, detailKnots, turn);
  const n = (1 - detailShare) * coarse + detailShare * detail;
  const r = radius.meanMaps + radius.swingMaps * (2 * n - 1);
  return Math.min(radius.maxMaps, Math.max(radius.minMaps, r));
}

/** Šířka pásu hor (2–5 map) pro podíl obvodu `turn` – Rozhodnutí plánu 2. */
function mountainWidthAtTurn(base: number, turn: number): number {
  const [min, max] = WORLD_BORDER.mountainMaps;
  const m = ringNoise(base, SKELETON_SALT.mountainWidth, WORLD_BORDER.mountainKnots, turn);
  return min + Math.floor((max - min + 1) * m);
}

/** Podíl obvodu políčka (směr od středu). */
function cellTurn(x: number, y: number): number {
  return turnOf(detAtan2(y, x));
}

/** Poloměr hranice ve směru `angle` (radiány) před oříznutím na celá políčka – pro testy a mapu. */
export function borderRadiusAt(worldSeed: number, angle: number): number {
  return radiusAtTurn(skeletonBase(worldSeed), turnOf(angle));
}

/** Pracovní mřížka výpočtu – čtverec ±`half` kolem středu. */
interface Grid {
  readonly half: number;
  readonly size: number;
  readonly cells: Uint8Array;
}

function gridIndex(g: Grid, x: number, y: number): number {
  return (y + g.half) * g.size + (x + g.half);
}

/** Políčka uvnitř dosažitelná 4-sousedstvím z (0, 0); ostatní vnitřní vymaže. Vrátí, zda něco ubylo. */
function keepCentralComponent(g: Grid): boolean {
  const seen = new Uint8Array(g.cells.length);
  const start = gridIndex(g, 0, 0);
  const queue = new Int32Array(g.cells.length);
  let head = 0;
  let tail = 0;
  if (g.cells[start] === INSIDE) {
    seen[start] = 1;
    queue[tail++] = start;
  }
  while (head < tail) {
    const i = queue[head++] as number;
    const x = (i % g.size) - g.half;
    const y = Math.floor(i / g.size) - g.half;
    for (const { dx, dy } of SIDES) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < -g.half || nx > g.half || ny < -g.half || ny > g.half) continue;
      const j = gridIndex(g, nx, ny);
      if (seen[j] === 1 || g.cells[j] !== INSIDE) continue;
      seen[j] = 1;
      queue[tail++] = j;
    }
  }
  let changed = false;
  for (let i = 0; i < g.cells.length; i++) {
    if (g.cells[i] === INSIDE && seen[i] !== 1) {
      g.cells[i] = OUTSIDE;
      changed = true;
    }
  }
  return changed;
}

/** Díry – políčka mimo vnitřek, ke kterým se 4-sousedstvím od kraje mřížky nedojde – zaplní. */
function fillHoles(g: Grid): boolean {
  const seen = new Uint8Array(g.cells.length);
  const queue = new Int32Array(g.cells.length);
  let head = 0;
  let tail = 0;
  for (let k = -g.half; k <= g.half; k++) {
    for (const [x, y] of [
      [k, -g.half],
      [k, g.half],
      [-g.half, k],
      [g.half, k],
    ] as const) {
      const i = gridIndex(g, x, y);
      if (seen[i] === 1 || g.cells[i] === INSIDE) continue;
      seen[i] = 1;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++] as number;
    const x = (i % g.size) - g.half;
    const y = Math.floor(i / g.size) - g.half;
    for (const { dx, dy } of SIDES) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < -g.half || nx > g.half || ny < -g.half || ny > g.half) continue;
      const j = gridIndex(g, nx, ny);
      if (seen[j] === 1 || g.cells[j] === INSIDE) continue;
      seen[j] = 1;
      queue[tail++] = j;
    }
  }
  let changed = false;
  for (let i = 0; i < g.cells.length; i++) {
    if (g.cells[i] !== INSIDE && seen[i] !== 1) {
      g.cells[i] = INSIDE;
      changed = true;
    }
  }
  return changed;
}

/** Je políčko mřížky uvnitř (mimo mřížku venku)? */
function insideAt(g: Grid, x: number, y: number): boolean {
  return x >= -g.half && x <= g.half && y >= -g.half && y <= g.half
    ? g.cells[gridIndex(g, x, y)] === INSIDE
    : false;
}

/**
 * Zářezy hor široké jednu mapu – políčka mimo vnitřek se třemi či čtyřmi sousedy uvnitř (mají
 * vnitřek na protějších stranách) – zaplní. Slepý zářez se tak zaplní od konce postupně; políčko
 * s vnitřkem jen na protějších stranách a venkem na druhých dvou zůstane (zaplněné by bylo
 * výběžkem). Jedno projití; volající opakuje do ustálení.
 */
function fillNotches(g: Grid): boolean {
  const notches: number[] = [];
  for (let y = -g.half; y <= g.half; y++) {
    for (let x = -g.half; x <= g.half; x++) {
      if (g.cells[gridIndex(g, x, y)] === INSIDE) continue;
      let around = 0;
      for (const { dx, dy } of SIDES) if (insideAt(g, x + dx, y + dy)) around++;
      if (around >= 3) notches.push(gridIndex(g, x, y));
    }
  }
  for (const i of notches) g.cells[i] = INSIDE;
  return notches.length > 0;
}

/**
 * Výběžky jedné mapy – políčka uvnitř s venkem na protějších stranách (N i S, nebo E i W) –
 * odebere. Jedno projití; volající opakuje do ustálení.
 */
function peelSpikes(g: Grid): boolean {
  const spikes: number[] = [];
  for (let y = -g.half; y <= g.half; y++) {
    for (let x = -g.half; x <= g.half; x++) {
      if (g.cells[gridIndex(g, x, y)] !== INSIDE) continue;
      const northSouth = !insideAt(g, x, y + 1) && !insideAt(g, x, y - 1);
      const eastWest = !insideAt(g, x + 1, y) && !insideAt(g, x - 1, y);
      if (northSouth || eastWest) spikes.push(gridIndex(g, x, y));
    }
  }
  for (const i of spikes) g.cells[i] = OUTSIDE;
  return spikes.length > 0;
}

/**
 * Pás hor – políčko mimo vnitřek ve 4-vzdálenosti `d` od vnitřku je horské, když `d ≤ w(θ)`
 * (šířka pásu ve směru políčka). Vzdálenost z BFS od všech vnitřních políček přes políčka mimo
 * vnitřek, jen do největší šířky.
 */
function markMountains(g: Grid, base: number): void {
  const maxWidth = WORLD_BORDER.mountainMaps[1];
  const dist = new Uint8Array(g.cells.length);
  const queue = new Int32Array(g.cells.length);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < g.cells.length; i++) {
    if (g.cells[i] === INSIDE) queue[tail++] = i;
  }
  while (head < tail) {
    const i = queue[head++] as number;
    const d = g.cells[i] === INSIDE ? 0 : (dist[i] as number);
    if (d >= maxWidth) continue;
    const x = (i % g.size) - g.half;
    const y = Math.floor(i / g.size) - g.half;
    for (const { dx, dy } of SIDES) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < -g.half || nx > g.half || ny < -g.half || ny > g.half) continue;
      const j = gridIndex(g, nx, ny);
      if (g.cells[j] === INSIDE || dist[j] !== 0) continue;
      dist[j] = d + 1;
      queue[tail++] = j;
    }
  }
  for (let i = 0; i < g.cells.length; i++) {
    const d = dist[i] as number;
    if (d === 0) continue;
    const x = (i % g.size) - g.half;
    const y = Math.floor(i / g.size) - g.half;
    if (d <= mountainWidthAtTurn(base, cellTurn(x, y))) g.cells[i] = MOUNTAIN;
  }
}

/** Nejmenší obdélník políček s hodnotou aspoň `min`. */
function rectOf(g: Grid, min: number): CellRect {
  let minX = g.half;
  let maxX = -g.half;
  let minY = g.half;
  let maxY = -g.half;
  for (let y = -g.half; y <= g.half; y++) {
    for (let x = -g.half; x <= g.half; x++) {
      if ((g.cells[gridIndex(g, x, y)] as number) < min) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { minX, maxX, minY, maxY };
}

/** Spočítá masku světa (Rozhodnutí plánu 1–3) – bez mezipaměti. */
function computeMask(worldSeed: number): WorldMask {
  const base = skeletonBase(worldSeed);
  // Výpočet ve čtverci ±(největší poloměr + největší šířka hor + 1) – kraj je vždy venku.
  const half = WORLD_BORDER.radius.maxMaps + WORLD_BORDER.mountainMaps[1] + 1;
  const size = 2 * half + 1;
  const g: Grid = { half, size, cells: new Uint8Array(size * size) };
  for (let y = -half; y <= half; y++) {
    for (let x = -half; x <= half; x++) {
      const r = radiusAtTurn(base, cellTurn(x, y));
      if (x * x + y * y <= r * r) g.cells[gridIndex(g, x, y)] = INSIDE;
    }
  }
  // Jen souvislý vnitřek bez děr, bez zářezů hor a bez výběžků jedné mapy – do ustálení. Každé
  // kolo mění jen políčka u hranice; strop kol je pojistka – nad ním je chyba pravidla, ne seedu.
  for (let round = 0; ; round++) {
    if (round >= SETTLE_ROUNDS) throw new Error(`maska světa ${worldSeed} se neustálila`);
    const cut = keepCentralComponent(g);
    const filled = fillHoles(g);
    const notched = fillNotches(g);
    const peeled = peelSpikes(g);
    if (!cut && !filled && !notched && !peeled) break;
  }
  markMountains(g, base);

  const outer = rectOf(g, MOUNTAIN);
  const bounds = rectOf(g, INSIDE);
  const width = outer.maxX - outer.minX + 1;
  const height = outer.maxY - outer.minY + 1;
  const cells = new Uint8Array(width * height);
  let insideCount = 0;
  for (let y = outer.minY; y <= outer.maxY; y++) {
    for (let x = outer.minX; x <= outer.maxX; x++) {
      const v = g.cells[gridIndex(g, x, y)] as number;
      cells[(y - outer.minY) * width + (x - outer.minX)] = v;
      if (v === INSIDE) insideCount++;
    }
  }
  const valueAt = (cell: GridCell): number =>
    cell.x < outer.minX || cell.x > outer.maxX || cell.y < outer.minY || cell.y > outer.maxY
      ? OUTSIDE
      : (cells[(cell.y - outer.minY) * width + (cell.x - outer.minX)] as number);
  return Object.freeze({
    worldSeed,
    bounds: Object.freeze(bounds),
    outer: Object.freeze(outer),
    insideCount,
    inside: (cell: GridCell): boolean => valueAt(cell) === INSIDE,
    mountain: (cell: GridCell): boolean => valueAt(cell) === MOUNTAIN,
  });
}

/** Mezipaměť masek po seedech světa – server zná jen jeden seed. */
const maskCache = new Map<number, WorldMask>();
/** Strop mezipaměti (seedy světa) – pak se vyprázdní. */
const CACHE_LIMIT = 8;

/** Maska světa seedu (Rozhodnutí plánu 1–3) – s mezipamětí po seedu; vrácený objekt je sdílený. */
export function worldMask(worldSeed: number): WorldMask {
  const cached = maskCache.get(worldSeed);
  if (cached !== undefined) return cached;
  const mask = computeMask(worldSeed);
  if (maskCache.size >= CACHE_LIMIT) maskCache.clear();
  maskCache.set(worldSeed, mask);
  return mask;
}

/** Tvar světa seedu – vnitřek masky. */
export function worldShape(worldSeed: number): WorldShape {
  return worldMask(worldSeed);
}

/**
 * Je políčko uvnitř hranice světa – ve vnitřku masky (world-skeleton.md – Hranice po horách)? Hory
 * ani venku (cizí země) uvnitř nejsou – tam nikdo nedojde.
 */
export function insideWorld(worldSeed: number, cell: GridCell): boolean {
  return worldMask(worldSeed).inside(cell);
}

/**
 * `insideWorld` se seedem světa; bez něj (testy jádra bez kostry) kruh rámce
 * `WORLD_BORDER.frameMaps` – jako nováček bez kostry (`placeNewcomer`).
 */
export function insideWorldOrFrame(worldSeed: number | undefined, cell: GridCell): boolean {
  if (worldSeed !== undefined) return insideWorld(worldSeed, cell);
  const r = WORLD_BORDER.frameMaps;
  return cell.x * cell.x + cell.y * cell.y <= r * r;
}

/** Je políčko horská mapa (pás hor kolem vnitřku)? */
export function isMountain(worldSeed: number, cell: GridCell): boolean {
  return worldMask(worldSeed).mountain(cell);
}

/** Obdélník vnitřku světa seedu. */
export function worldBounds(worldSeed: number): CellRect {
  return worldMask(worldSeed).bounds;
}

/** Strany mapy uvnitř, za kterými je horské políčko (N, E, S, W); mimo vnitřek []. */
export function mountainSides(worldSeed: number, cell: GridCell): MapSide[] {
  const mask = worldMask(worldSeed);
  if (!mask.inside(cell)) return [];
  const sides: MapSide[] = [];
  for (const { side, dx, dy } of SIDES) {
    if (mask.mountain({ x: cell.x + dx, y: cell.y + dy })) sides.push(side);
  }
  return sides;
}

/** Kruh `x² + y² ≤ r²` – malý plný svět v testech umístění. */
export function circleShape(radiusMaps: number): WorldShape {
  const r = Math.floor(radiusMaps);
  return Object.freeze({
    bounds: Object.freeze({ minX: -r, maxX: r, minY: -r, maxY: r }),
    inside: (cell: GridCell): boolean =>
      cell.x * cell.x + cell.y * cell.y <= radiusMaps * radiusMaps,
  });
}
