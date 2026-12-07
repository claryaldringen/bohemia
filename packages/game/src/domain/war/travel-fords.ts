import type { Landscape } from '../landscape';
import { marchCellAt, marchCellCenter, type MarchGrid, type Pos } from './march-grid';
import { gridSearch, marchArea, octileCost } from './march-search';
import { lineClear, smoothCells } from './march-smooth';
import { BASE_WATER, marchTerrain } from './march-terrain';

// Přechod vody na cestě mezi vsemi bez stezky (travel.md – Pravidla 4 Scéna, Brodem; návrh Clauda
// 7. 12. 2026): úsečka po mapě, která by vedla vodou mimo brod (dnem potoka či řeky – lidé
// a karavana ve scéně mizeli pod hladinou), jde objížďkou přes brod – nejkratší trasa po mřížce
// pochodu (`marchTerrain`, 2,5 m), na které je neprůchodná jen voda mimo brod (sráz, skály ani les
// cestu mezi vsemi nezastaví – úsečka je dřív také neznala), vyhlazená jako pochod (`smoothCells`).
// Jen det-math (`domain/war/**`) – počítá server (hlídky na cestě karavany) i prohlížeč (scéna).

/** Mřížka cest mezi vsemi krajiny: průchodné vše kromě vody mimo brod (`BASE_WATER`). */
const gridCache = new WeakMap<Landscape, MarchGrid>();

function fordGrid(l: Landscape): MarchGrid {
  const known = gridCache.get(l);
  if (known) return known;
  const t = marchTerrain(l);
  const all = t.width * t.height;
  const pace = new Float32Array(all);
  for (let c = 0; c < all; c++) pace[c] = (t.base[c]! & BASE_WATER) !== 0 ? 0 : 1;
  const grid: MarchGrid = {
    width: t.width,
    height: t.height,
    originX: t.originX,
    originZ: t.originZ,
    cellM: t.cellM,
    pace,
    flags: new Uint16Array(all),
  };
  gridCache.set(l, grid);
  return grid;
}

/** Kolik buněk kolem bodu ve vodě se hledá suchá buňka (≈ 100 m – šíře řeky s rezervou). */
const DRY_REACH_CELLS = 40;

/**
 * Buňka, odkud hledání vyjde k bodu `p`: jeho buňka, je-li suchá (nebo brod), jinak nejbližší suchá
 * po čtvercových prstencích (v prstenci nejmenší čtverec vzdálenosti, při shodě nižší index); bez
 * suché do `DRY_REACH_CELLS` null.
 */
function dryCellNear(grid: MarchGrid, p: Pos): number | null {
  const c = marchCellAt(grid, p);
  if (grid.pace[c]! > 0) return c;
  const w = grid.width;
  const ci = c % w;
  const cj = (c - ci) / w;
  for (let r = 1; r <= DRY_REACH_CELLS; r++) {
    let best = -1;
    let bestD = Infinity;
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        if (di !== -r && di !== r && dj !== -r && dj !== r) continue;
        const i = ci + di;
        const j = cj + dj;
        if (i < 0 || j < 0 || i >= w || j >= grid.height) continue;
        const n = j * w + i;
        if (grid.pace[n]! <= 0) continue;
        const d = di * di + dj * dj;
        if (d < bestD || (d === bestD && n < best)) {
          best = n;
          bestD = d;
        }
      }
    }
    if (best >= 0) return best;
  }
  return null;
}

/**
 * Úsek cesty mezi vsemi z `a` do `b` po mapě krajiny `l` (body od `a` po `b`, oba přesně): úsečka,
 * nevede-li vodou mimo brod; jinak nejkratší trasa po mřížce bez vody mimo brod (`gridSearch`)
 * vyhlazená (`smoothCells`) – vodu přejde brodem. Leží-li konec ve vodě (okraj mapy v řece), trasa
 * vyjde z nejbližší suché buňky (`dryCellNear`). Kde se suchou zemí a brody nedojde (voda bez
 * brodu – generátor dává brod každému potoku i řece), zůstane úsečka.
 */
export function fordedSegment(l: Landscape, a: Pos, b: Pos): Pos[] {
  // scéna se ptá na tytéž konce (strany mapy, branka) pro každého poutníka – hledání přes mapu
  // trvá desítky až stovky ms, proto paměť úseků na krajinu
  let memo = segmentCache.get(l);
  if (!memo) {
    memo = new Map();
    segmentCache.set(l, memo);
  }
  const key = `${a.x},${a.z};${b.x},${b.z}`;
  let path = memo.get(key);
  if (!path) {
    if (memo.size >= SEGMENT_CACHE_SIZE) memo.clear();
    path = searchSegment(l, a, b);
    memo.set(key, path);
  }
  return path.map((p) => ({ x: p.x, z: p.z }));
}

/** Kolik úseků si paměť krajiny drží (pak se vyprázdní) – strany a rohy mapy a pár branek. */
const SEGMENT_CACHE_SIZE = 128;

/** Spočítané úseky po krajinách (klíč – konce úseku). */
const segmentCache = new WeakMap<Landscape, Map<string, readonly Pos[]>>();

/** `fordedSegment` bez paměti. */
function searchSegment(l: Landscape, a: Pos, b: Pos): Pos[] {
  const grid = fordGrid(l);
  const dry = (c: number): boolean => grid.pace[c]! > 0;
  const straight = [
    { x: a.x, z: a.z },
    { x: b.x, z: b.z },
  ];
  if (lineClear(grid, a, b, dry)) return straight;
  const start = dryCellNear(grid, a);
  const goal = dryCellNear(grid, b);
  if (start === null || goal === null) return straight;
  const area = marchArea(grid, goal);
  if (area === 0 || marchArea(grid, start) !== area) return straight;
  const w = grid.width;
  const gi = goal % w;
  const gj = (goal - gi) / w;
  const cells = gridSearch(
    grid,
    start,
    (c) => c === goal,
    (i, j) => octileCost(gi - i, gj - j),
  );
  if (!cells) return straight;
  const from = dry(marchCellAt(grid, a)) ? a : marchCellCenter(grid, start);
  const to = dry(marchCellAt(grid, b)) ? b : marchCellCenter(grid, goal);
  const path = smoothCells(grid, cells, from, to);
  if (from !== a) path.unshift({ x: a.x, z: a.z });
  if (to !== b) path.push({ x: b.x, z: b.z });
  return path;
}
