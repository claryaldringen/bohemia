import { reachableFrom } from './forest-doors';
import { nearestForestOf } from './ladders';
import { nearestPassable } from './march';
import { MARCH_FOREST, marchCellAt, marchCellCenter, type MarchGrid, type Pos } from './march-grid';

// Les jako budova – oblasti hustého lesa a jejich dveře (groups.md, řádky 44–46 a Zajetí, les
// a dobytek – rozhodnutí plánu 12; forest.md – Hustý les; plán 2026-12-08-captives-forest-herds –
// Úloha 10). Les je souvislá oblast buněk hustého lesa mřížky pochodu (`MARCH_FOREST` bez průseku,
// neprůchodná – jako soused dveří v `ladders.ts`), sousedé v 8 směrech (stromy, které se dotýkají
// rohem, jsou týž les – návrh Clauda); id oblasti je nejnižší index její buňky – stejná mřížka dá
// stejná id. Dveře lesa jsou průchodné buňky u něj (`nearestForestOf`). Jen deterministická
// matematika; oblasti se počítají jednou na mřížku (WeakMap – mřížka se po postavení nemění).

/** Buňka hustého lesa – neprůchodná s `MARCH_FOREST` (pevná cesta lesem je průsek, les dělí). */
function isDense(grid: MarchGrid, c: number): boolean {
  return (grid.flags[c]! & MARCH_FOREST) !== 0 && grid.pace[c] === 0;
}

const regionCache = new WeakMap<MarchGrid, Int32Array>();

/**
 * Oblasti hustého lesa mřížky: buňka hustého lesa nese id své oblasti, ostatní −1. Buňky se
 * procházejí vzestupně a oblast se zaplaví od první neoznačené – ta má nejnižší index oblasti.
 */
function forestRegions(grid: MarchGrid): Int32Array {
  const known = regionCache.get(grid);
  if (known) return known;
  const w = grid.width;
  const h = grid.height;
  const labels = new Int32Array(w * h).fill(-1);
  const queue = new Int32Array(w * h);
  for (let c0 = 0; c0 < labels.length; c0++) {
    if (labels[c0] !== -1 || !isDense(grid, c0)) continue;
    let head = 0;
    let tail = 0;
    labels[c0] = c0;
    queue[tail++] = c0;
    while (head < tail) {
      const c = queue[head++]!;
      const i = c % w;
      const j = (c - i) / w;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = j + dj;
        if (jj < 0 || jj >= h) continue;
        for (let di = -1; di <= 1; di++) {
          const ii = i + di;
          if ((di === 0 && dj === 0) || ii < 0 || ii >= w) continue;
          const n = jj * w + ii;
          if (labels[n] !== -1 || !isDense(grid, n)) continue;
          labels[n] = c0;
          queue[tail++] = n;
        }
      }
    }
  }
  regionCache.set(grid, labels);
  return labels;
}

/** Les (id oblasti hustého lesa) pod bodem `pos`; null – není tu hustý les. */
export function forestRegionAt(grid: MarchGrid, pos: Pos): number | null {
  const id = forestRegions(grid)[marchCellAt(grid, pos)]!;
  return id < 0 ? null : id;
}

/** Sousedí průchodná buňka `c` v 8 směrech s buňkou lesa `forestId`? */
function opensInto(grid: MarchGrid, labels: Int32Array, c: number, forestId: number): boolean {
  return forestsAround(grid, labels, c).includes(forestId);
}

/** Lesy (id) sousedící s buňkou `c` v 8 směrech, vzestupně a každý jednou. */
function forestsAround(grid: MarchGrid, labels: Int32Array, c: number): number[] {
  const w = grid.width;
  const i = c % w;
  const j = (c - i) / w;
  const found: number[] = [];
  for (let dj = -1; dj <= 1; dj++) {
    const jj = j + dj;
    if (jj < 0 || jj >= grid.height) continue;
    for (let di = -1; di <= 1; di++) {
      const ii = i + di;
      if ((di === 0 && dj === 0) || ii < 0 || ii >= w) continue;
      const id = labels[jj * w + ii]!;
      if (id >= 0 && !found.includes(id)) found.push(id);
    }
  }
  return found.sort((a, b) => a - b);
}

/**
 * Dveře lesa `forestId` nejblíž místu kliknutí `clicked` (průchodná buňka u něj – `nearestForestOf`,
 * při shodě nižší index), dosažitelné z místa `from` (`reachableFrom` – les jen za řekou bez brodu
 * se nepočítá). Les bez dosažitelných dveří – null.
 */
export function forestDoorFor(
  grid: MarchGrid,
  forestId: number,
  from: Pos,
  clicked: Pos,
): Pos | null {
  const labels = forestRegions(grid);
  const reach = reachableFrom(grid, from);
  if (reach === null) return null;
  return nearestForestOf(grid, clicked, (c) => reach(c) && opensInto(grid, labels, c, forestId));
}

/**
 * Les, do kterého vedou dveře na místě `door` (buňka pod ním průchodná a sousedí s hustým lesem):
 * přednost má les `prefer`, jinak nejnižší id; dveře do lesa nevedou (les vykácen, buňka
 * neprůchodná) – null.
 */
export function doorForest(grid: MarchGrid, door: Pos, prefer?: number): number | null {
  const c = marchCellAt(grid, door);
  if (!(grid.pace[c]! > 0)) return null;
  const around = forestsAround(grid, forestRegions(grid), c);
  if (prefer !== undefined && around.includes(prefer)) return prefer;
  return around[0] ?? null;
}

/**
 * Kam vyjdou lidé z lesa (Review Focus 2 plánu – les zmizel pod ukrytými): dveře `door`, jsou-li
 * průchodné, jinak střed nejbližší průchodné buňky (`nearestPassable`); mapa bez průchodné buňky
 * – dveře.
 */
export function forestExit(grid: MarchGrid, door: Pos): Pos {
  const c = marchCellAt(grid, door);
  if (grid.pace[c]! > 0) return { x: door.x, z: door.z };
  const free = nearestPassable(grid, c, Infinity);
  return free < 0 ? { x: door.x, z: door.z } : marchCellCenter(grid, free);
}
