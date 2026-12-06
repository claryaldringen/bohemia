// Mapa posledních kusů (building-paths.md – Chůze po síti, pravidla 6 a 7): mimo cestu se jde jen
// poslední kus k cíli, který cestu nemá (pole, les, voda, louka, kraj mapy), a ten obejde
// neprůchodné (voda bez brodu, svah nad 0,30, plot, hustý les). Jedna Dijkstra po mřížce chodců
// (`villageWalkGrid` – tytéž ceny kroku jako hledání tras, skutečné rychlosti, bez zvyku) ze všech
// buněk sítě najednou: cena kroku je souměrná (průměr buněk), takže hledání od sítě ven je
// hledání od každého cíle k síti – každá buňka okna zná cenu posledního kusu, směr k síti a buňku
// sítě, kam dojde. Poslední kus se tak spočítá jednou pro každý cíl, ne pro každou domácnost
// (pravidlo 7). Deterministická vrstva (jen přesná aritmetika – soubor hlídá ESLint jako síť
// pěšin).

import { length2 } from '../../landscape';
import { type Grid, cellX, cellZ } from './network-grid';
import { NEIGHBOURS_8, PathHeap, stepCostBetween } from './network-search';
import type { WalkRoad } from './walking';

/** `LastLegMap.toward` buňky sítě – poslední kus tu končí. */
export const LEG_NETWORK = -1;

/** `LastLegMap.toward` buňky, odkud se k síti nedojde (cena Infinity). */
export const LEG_UNREACHABLE = -2;

/**
 * Mapa posledních kusů po buňkách mřížky chodců: `cost[c]` m chůze (součet `quantizedStep` –
 * skutečné rychlosti, bez zvyku `ROUTE_HABIT`) od buňky `c` k nejbližší buňce sítě; `toward[c]`
 * směr (index v `NEIGHBOURS_8`) k další buňce k síti, `LEG_NETWORK` buňka sítě, `LEG_UNREACHABLE`
 * nedosažitelná; `attach[c]` buňka sítě, kam poslední kus z `c` dojde (nedosažitelná −1).
 */
export interface LastLegMap {
  grid: Grid;
  cost: Float64Array;
  toward: Int8Array;
  attach: Int32Array;
}

/**
 * Živá pevná cesta sítě pro napojení a chůzi po síti – `Road` vsi (id, osa, stupeň, mokřina
 * a brody, stromy); opuštěná (`abandoned` – pod stavbou) do sítě nepatří.
 */
export interface NetworkRoad extends WalkRoad {
  id: number;
  abandoned?: true | undefined;
}

/**
 * Napojení na síť: bod osy cesty `roadId` (`along` m od začátku osy, souřadnice `x`, `z`), kde
 * poslední kus začíná nebo končí.
 */
export interface RoadAttach {
  roadId: number;
  along: number;
  x: number;
  z: number;
}

/**
 * Poslední kus k cíli: buňka cíle `from` (z víc buněk ta s nejkratším kusem), buňky od ní k síti
 * (`cells` – první `from`, poslední buňka sítě), cena chůze `costM` (m) a napojení na osu cesty.
 */
export interface LastLeg {
  from: number;
  cells: number[];
  costM: number;
  attach: RoadAttach;
}

/** Index opačného směru v `NEIGHBOURS_8` (krok k síti je opačný krok hledání). */
const OPPOSITE = Int8Array.from(
  NEIGHBOURS_8.map(([di, dj]) => NEIGHBOURS_8.findIndex(([a, b]) => a === -di && b === -dj)),
);

/** Paměť map po mřížkách – mapa se spočítá znovu jen s jinou sítí (jen zrychlení, výsledek týž). */
const legMaps = new WeakMap<Grid, { network: Uint8Array; map: LastLegMap }>();

function sameMask(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return false;
  return true;
}

/**
 * Mapa posledních kusů (building-paths.md – pravidla 6 a 7): Dijkstra ze všech průchodných buněk
 * s `network[c] = 1` (cena 0) najednou po 8-okolí s cenou kroku jako hledání tras
 * (`stepCostBetween` z ceny buněk `grid.base`; úhlopříčně jen kolem průchodných rohů). Mřížka jako
 * hledání tras (`villageWalkGrid` – voda bez brodu, svah nad `CLIMB_SLOPE`, ploty a domy
 * neprůchodné, překážky dražší). Remíza: ze stejně drahých předchůdců vyhraje nižší index buňky.
 * Bez sítě (samé nuly) jsou všechny buňky `LEG_UNREACHABLE`. Mapa se pamatuje podle mřížky – pro
 * tutéž mřížku a síť vrátí týž objekt (nic v něm neměnit).
 */
export function lastLegMap(grid: Grid, network: Uint8Array): LastLegMap {
  const memo = legMaps.get(grid);
  if (memo && sameMask(memo.network, network)) return memo.map;
  const map = computeLastLegMap(grid, network);
  legMaps.set(grid, { network: network.slice(), map });
  return map;
}

function computeLastLegMap(grid: Grid, network: Uint8Array): LastLegMap {
  const w = grid.width;
  const h = grid.height;
  const all = w * h;
  const base = grid.base;
  const cost = new Float64Array(all).fill(Infinity);
  const toward = new Int8Array(all).fill(LEG_UNREACHABLE);
  const attach = new Int32Array(all).fill(-1);
  const parent = new Int32Array(all).fill(-1);
  const heap = new PathHeap();
  for (let c = 0; c < all; c++) {
    if (network[c] !== 1 || base[c] === Infinity) continue;
    cost[c] = 0;
    toward[c] = LEG_NETWORK;
    attach[c] = c;
    heap.push(c, 0);
  }
  while (heap.size > 0) {
    const c = heap.pop();
    const d = heap.topKey;
    if (d > cost[c]!) continue;
    // kroky jsou kladné – předchůdce vybrané buňky se už nezmění a jeho napojení je hotové
    const p = parent[c]!;
    if (p >= 0) attach[c] = attach[p]!;
    const i = c % w;
    const j = (c - i) / w;
    for (let k = 0; k < 8; k++) {
      const [di, dj] = NEIGHBOURS_8[k]!;
      const ii = i + di;
      const jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
      const n = jj * w + ii;
      if (base[n] === Infinity) continue;
      if (
        di !== 0 &&
        dj !== 0 &&
        (base[j * w + ii] === Infinity || base[jj * w + i] === Infinity)
      ) {
        continue;
      }
      const nd = d + stepCostBetween(grid, base, c, n);
      if (nd < cost[n]! || (nd === cost[n]! && c < parent[n]!)) {
        // remíza – stejně drazí předchůdci se rozbalí dřív než buňka, pravidlo nezávisí na haldě
        if (nd < cost[n]!) heap.push(n, nd);
        cost[n] = nd;
        parent[n] = c;
        toward[n] = OPPOSITE[k]!;
      }
    }
  }
  return { grid, cost, toward, attach };
}

/**
 * Nejbližší bod osy živé cesty (`roads` bez opuštěných) k bodu (`x`, `z`): vzdálenost po
 * úsečkách osy, při shodě nižší `id` cesty (v cestě první úsek). Bez živé cesty null.
 */
export function nearestRoadAttach(
  roads: readonly NetworkRoad[],
  x: number,
  z: number,
): RoadAttach | null {
  // nejbližší dosud – Infinity = žádná živá cesta
  const best = { id: 0, along: 0, x: 0, z: 0, d: Infinity };
  const consider = (id: number, along: number, px: number, pz: number): void => {
    const d = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d < best.d || (d === best.d && id < best.id)) {
      best.id = id;
      best.along = along;
      best.x = px;
      best.z = pz;
      best.d = d;
    }
  };
  for (const road of roads) {
    if (road.abandoned) continue;
    const pts = road.points;
    if (pts.length === 1) consider(road.id, 0, pts[0]!.x, pts[0]!.z);
    let along = 0;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1]!;
      const b = pts[k]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len2 = dx * dx + dz * dz;
      const dot = (x - a.x) * dx + (z - a.z) * dz;
      const t = len2 > 0 ? Math.min(1, Math.max(0, dot / len2)) : 0;
      // délka úseku jako v grafu chůze (`walkGraph`) – `along` sedí s osou grafu
      const length = length2(dx, dz);
      // konce úsečky přesně jako body osy (ne a + 1 × (b − a))
      if (t === 0) consider(road.id, along, a.x, a.z);
      else if (t === 1) consider(road.id, along + length, b.x, b.z);
      else consider(road.id, along + t * length, a.x + t * dx, a.z + t * dz);
      along += length;
    }
  }
  return best.d === Infinity ? null : { roadId: best.id, along: best.along, x: best.x, z: best.z };
}

/**
 * Poslední kus k cíli z buněk `cells` (building-paths.md – pravidlo 6; pole, sad a vinice jako
 * celek – paths.md, Stálé trasy, pravidlo 2): buňka s nejmenší cenou (remíza nižší index), buňky
 * po `toward` až k síti a napojení = nejbližší bod osy živé cesty ke středu buňky sítě, kam kus
 * dojde (`nearestRoadAttach`). Nedosažitelný cíl (nebo bez živé cesty) null.
 */
export function lastLegOf(
  map: LastLegMap,
  roads: readonly NetworkRoad[],
  cells: readonly number[],
): LastLeg | null {
  const { grid, cost, toward } = map;
  const all = cost.length;
  let from = -1;
  for (const c of cells) {
    if (c < 0 || c >= all || cost[c]! === Infinity) continue;
    if (from < 0 || cost[c]! < cost[from]! || (cost[c]! === cost[from]! && c < from)) from = c;
  }
  if (from < 0) return null;
  const path = [from];
  let c = from;
  while (toward[c]! >= 0) {
    const [di, dj] = NEIGHBOURS_8[toward[c]!]!;
    c += dj * grid.width + di;
    path.push(c);
  }
  const attach = nearestRoadAttach(roads, cellX(grid, c), cellZ(grid, c));
  if (!attach) return null;
  return { from, cells: path, costM: cost[from]!, attach };
}
