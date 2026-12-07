// Chůze ve vsi po síti cest (building-paths.md – Chůze po síti, pravidla 6 a 7): od dveří po
// cestě a po síti cest k místu nejbližšímu cíli, mimo síť jen poslední kus (`last-legs.ts`).
// Dům bez cesty jde od dveří posledním kusem k nejbližší cestě a dál po síti (Otázka 8 plánu);
// dokud ves žádnou cestu nemá, jde se od dveří rovnou k cíli. Síť vsi nemusí být souvislá – cíl
// napojený na část sítě, kde nejsou žádné dveře, se dojde jako z domu bez cesty: od nejbližších
// dveří posledním kusem k té části a dál po ní (návrh Clauda). Cíl, kam mřížka chodců nedojde (mimo
// její okno), se dojde po síti a rovně jako dřív (`beyondWalk`). Deterministická vrstva (jen přesná
// aritmetika – soubor hlídá ESLint jako síť pěšin).

import { length2 } from '../../landscape';
import {
  type LastLeg,
  type LastLegMap,
  type NetworkRoad,
  type RoadAttach,
  lastLegMap,
  lastLegOf,
} from './last-legs';
import { type Grid, cellsAround, roadMask } from './network-grid';
import { ENTRANCE_REACH_M, type PathPoint } from './network-types';
import {
  type NetworkWalk,
  type WalkStart,
  attachNode,
  graphParts,
  networkFrom,
  walkAt,
} from './network-walk';
import { type WalkGraph, type WalkGround, straightWalkLength, walkGraph } from './walking';

/** Dveře obydlí (i rozestavěného): klíč vchodu, bod dveří, buňky kolem dveří a poslední kus k síti. */
export interface WalkDoor extends PathPoint {
  key: string;
  cells: readonly number[];
  leg: LastLeg | null;
}

/** Část sítě bez dveří: její cesty, mapa posledních kusů k ní a chůze od dveří po ní. */
interface PartNet {
  roads: readonly NetworkRoad[];
  map: LastLegMap;
  legs: readonly (LastLeg | null)[];
  walk: NetworkWalk;
}

/**
 * Síť chůze vsi pro jeden otisk mapy: mřížka chodců, půda pro chůzi rovně (po poli, za povodně bez
 * brodů), živé cesty (pořadí grafu), mapa posledních kusů (ves bez cesty – ke dveřím), graf os
 * cest (ves bez cesty null), dveře a vzdálenosti po síti od všech dveří (`fromDoors`). Části sítě
 * bez dveří se dopočítají, až je potřeba (`partNets`).
 */
export interface VillageWalkNet {
  grid: Grid;
  ground: WalkGround;
  roads: readonly NetworkRoad[];
  map: LastLegMap;
  graph: WalkGraph | null;
  doors: readonly WalkDoor[];
  fromDoors: NetworkWalk | null;
  parts: Int32Array | null;
  partNets: Map<number, PartNet>;
  /** Mapy chůze od míst do okolí (lesní místo – kácení), podle bodu místa (`placeWalk`). */
  placeMaps: Map<string, LastLegMap>;
}

/** Začátek chůze po síti z posledního kusu (napojení a cena kusu). */
function startOf(leg: LastLeg): WalkStart {
  return { ...leg.attach, costM: leg.costM };
}

/** Maska buněk `cells`. */
function maskOf(grid: Grid, lists: readonly (readonly number[])[]): Uint8Array {
  const mask = new Uint8Array(grid.width * grid.height);
  for (const cells of lists) for (const c of cells) mask[c] = 1;
  return mask;
}

/**
 * Síť chůze vsi (building-paths.md – pravidla 6 a 7): mapa posledních kusů ze živých cest `roads`
 * (opuštěné a jednobodové se přeskočí), graf os a chůze po síti od všech dveří `doors` najednou –
 * dům bez cesty začíná posledním kusem od dveří (buňky do `ENTRANCE_REACH_M`) k síti (Otázka 8).
 * Ves bez cesty: mapa posledních kusů ke dveřím (od dveří rovnou k cíli).
 */
export function walkNetOf(
  grid: Grid,
  ground: WalkGround,
  roads: readonly NetworkRoad[],
  doors: readonly (PathPoint & { key: string })[],
): VillageWalkNet {
  const live = roads.filter((r) => !r.abandoned && r.points.length >= 2);
  const doorCells = doors.map((d) => cellsAround(grid, d, ENTRANCE_REACH_M));
  if (live.length === 0) {
    return {
      grid,
      ground,
      roads: live,
      map: lastLegMap(grid, maskOf(grid, doorCells)),
      graph: null,
      doors: doors.map((d, k) => ({ key: d.key, x: d.x, z: d.z, cells: doorCells[k]!, leg: null })),
      fromDoors: null,
      parts: null,
      partNets: new Map(),
      placeMaps: new Map(),
    };
  }
  const map = lastLegMap(grid, roadMask(grid, live)!);
  const graph = walkGraph([], { roads: live, ground });
  const withLegs = doors.map((d, k) => ({
    key: d.key,
    x: d.x,
    z: d.z,
    cells: doorCells[k]!,
    leg: lastLegOf(map, live, doorCells[k]!),
  }));
  const starts = withLegs.flatMap((d) => (d.leg ? [startOf(d.leg)] : []));
  return {
    grid,
    ground,
    roads: live,
    map,
    graph,
    doors: withLegs,
    fromDoors: networkFrom(graph, starts, live),
    parts: graphParts(graph),
    partNets: new Map(),
    placeMaps: new Map(),
  };
}

/** Nejlevnější buňka z `cells` podle mapy (remíza nižší index); nedosažitelné −1. */
function cheapest(map: LastLegMap, cells: Iterable<number>): number {
  let best = -1;
  for (const c of cells) {
    const v = map.cost[c]!;
    if (v === Infinity) continue;
    if (best < 0 || v < map.cost[best]! || (v === map.cost[best]! && c < best)) best = c;
  }
  return best;
}

/** Část sítě napojení `leg` a chůze od dveří k ní (mapa jen nad cestami té části). */
function partNet(net: VillageWalkNet, leg: LastLeg): PartNet | null {
  const graph = net.graph!;
  const node = attachNode(graph, net.roads, leg.attach);
  if (node < 0) return null;
  const part = net.parts![node]!;
  const known = net.partNets.get(part);
  if (known) return known;
  const roads = net.roads.filter((_r, k) => graph.chains[k]!.some((n) => net.parts![n] === part));
  const map = lastLegMap(net.grid, roadMask(net.grid, roads)!);
  const legs = net.doors.map((d) => lastLegOf(map, roads, d.cells));
  const walk = networkFrom(
    graph,
    legs.flatMap((l) => (l ? [startOf(l)] : [])),
    net.roads,
  );
  const out = { roads, map, legs, walk };
  net.partNets.set(part, out);
  return out;
}

/**
 * Chůze od nejbližších dveří k cíli z buněk `cells` (pole, sad, vinice jako celek; louka): po síti
 * k napojení cíle a posledním kusem k jeho vstupní buňce `entry` (`m` – m chůze). Napojení na část
 * sítě bez dveří – od dveří posledním kusem k té části a dál po ní. Ves bez cesty – od dveří rovnou.
 * Nedosažitelný cíl null.
 */
export function unitWalk(
  net: VillageWalkNet,
  cells: readonly number[],
  attachAt?: Map<number, RoadAttach | null>,
): { entry: number; m: number } | null {
  if (!net.graph) {
    const entry = cheapest(net.map, cells);
    return entry < 0 ? null : { entry, m: net.map.cost[entry]! };
  }
  const leg = lastLegOf(net.map, net.roads, cells, attachAt);
  if (!leg) return null;
  let on = walkAt(net.graph, net.fromDoors!, leg.attach, net.roads);
  if (on === Infinity) {
    const part = partNet(net, leg);
    if (part) on = walkAt(net.graph, part.walk, leg.attach, net.roads);
  }
  return Number.isFinite(on) ? { entry: leg.from, m: on + leg.costM } : null;
}

/**
 * Chůze od každých dveří (`net.doors`, v tomtéž pořadí) k místu z buněk `cells` (místo pro vodu,
 * lesní místo, rudiště): posledním kusem od místa k síti, po síti (jedna Dijkstra od místa pro
 * všechny dveře) a posledním kusem ke dveřím; dveře u jiné části sítě než místo – posledním kusem
 * ode dveří k části místa. Ves bez cesty rovnou od dveří k místu. Nedosažitelné Infinity.
 */
export function doorsTo(net: VillageWalkNet, cells: readonly number[]): number[] {
  if (!net.graph) {
    const map = lastLegMap(net.grid, maskOf(net.grid, [cells]));
    return net.doors.map((d) => {
      const c = cheapest(map, d.cells);
      return c < 0 ? Infinity : map.cost[c]!;
    });
  }
  const leg = lastLegOf(net.map, net.roads, cells);
  if (!leg) return net.doors.map(() => Infinity);
  const graph = net.graph;
  const from = networkFrom(graph, [startOf(leg)], net.roads);
  const via = (l: LastLeg | null): number =>
    l ? walkAt(graph, from, l.attach, net.roads) + l.costM : Infinity;
  return net.doors.map((d, k) => {
    const walk = via(d.leg);
    if (walk !== Infinity) return walk;
    const part = partNet(net, leg);
    return part ? via(part.legs[k]!) : Infinity;
  });
}

/**
 * Chůze od nejbližších dveří k buňce mřížky (m): po síti k napojení buňky a jejím posledním kusem
 * (`net.map`) – jako `doorsTo` k místu v té buňce; napojení na část sítě bez dveří – od dveří
 * posledním kusem k té části (`partNet`). Ves bez cesty rovnou od dveří. Nedosažitelná Infinity.
 * Výběr místa nejblíž vsi (building-paths.md – místo pro vodu u vody nejbližší vsi, lesní místo
 * u okraje lesa nejblíž vsi); chůze po síti jednou pro každou buňku napojení.
 */
export function doorWalkOf(net: VillageWalkNet): (cell: number) => number {
  const { map, graph, fromDoors } = net;
  if (!graph || !fromDoors) return (c) => map.cost[c]!;
  const onNet = new Map<number, number>();
  return (c) => {
    const leg = map.cost[c]!;
    if (leg === Infinity) return Infinity;
    const a = map.attach[c]!;
    let on = onNet.get(a);
    if (on === undefined) {
      const at = lastLegOf(map, net.roads, [a]);
      on = at ? walkAt(graph, fromDoors, at.attach, net.roads) : Infinity;
      if (on === Infinity && at) {
        const part = partNet(net, at);
        if (part) on = walkAt(graph, part.walk, at.attach, net.roads);
      }
      onNet.set(a, on);
    }
    return on + leg;
  };
}

/** Začátek chůze rovně k cíli mimo mřížku: bod a m chůze k němu. */
interface StraightStart {
  x: number;
  z: number;
  m: number;
}

/**
 * Chůze k bodu `to`, kam mřížka chodců nedojde – leží mimo okno mřížky (díl daleko za vsí) nebo
 * k němu chůze vede mimo okno (kolem skal, přes brod za okrajem okna): od dveří po síti k bodu
 * cesty nejbližšímu cíli vzdušnou čarou (v každé cestě jeden – jako odhad vzdáleností před chůzí
 * po síti, `walkingDistances`) a odtud rovně (`straightWalkLength` – objížďka přes brod z celé
 * mapy, stěnou opevnění branou), nejkratší z cest; ves bez cesty nebo bez cesty, kam se od dveří
 * dojde, rovně od dveří. Bez brodu na druhý břeh (za povodně bez mostu) Infinity (návrh Clauda –
 * oprava Úlohy 11).
 */
export function beyondWalk(net: VillageWalkNet, to: PathPoint): number {
  return beyondFrom(
    net,
    net.fromDoors,
    net.doors.map((d) => ({ x: d.x, z: d.z, m: 0 })),
    to,
  );
}

/**
 * `beyondWalk` z chůze po síti `walk` (od dveří nebo od bodu): po síti k bodu každé cesty
 * nejbližšímu cíli a rovně; bez cesty, kam `walk` dojde, rovně z `origins`.
 */
function beyondFrom(
  net: VillageWalkNet,
  walk: NetworkWalk | null,
  origins: readonly StraightStart[],
  to: PathPoint,
): number {
  const starts: StraightStart[] = [];
  const { graph } = net;
  if (graph && walk) {
    for (const chain of graph.chains) {
      let near = -1;
      let nearD = Infinity;
      for (const k of chain) {
        const d = length2(graph.x[k]! - to.x, graph.z[k]! - to.z);
        if (d < nearD) {
          near = k;
          nearD = d;
        }
      }
      const m = near < 0 ? Infinity : walk.dist[near]!;
      if (m !== Infinity) starts.push({ x: graph.x[near]!, z: graph.z[near]!, m });
    }
  }
  if (starts.length === 0) starts.push(...origins);
  // rovně je aspoň délka úsečky (rychlosti nejvýš louka) – přesně se počítají jen začátky
  // s dolní mezí pod dosavadní nejlepší (výsledek jako průchod všemi)
  const bound = starts.map((s) => s.m + length2(to.x - s.x, to.z - s.z));
  const order = starts.map((_s, k) => k).sort((a, b) => bound[a]! - bound[b]! || a - b);
  let best = Infinity;
  for (const k of order) {
    if (bound[k]! >= best) break;
    const s = starts[k]!;
    const walk = s.m + straightWalkLength(net.ground, s, to, best - s.m);
    if (walk < best) best = walk;
  }
  return best;
}

/**
 * Odhad chůze z bodu `from` k cílům `targets` po síti (building-paths.md – pravidlo 6; kácení
 * dřeva staveb, opevnění, rudiště, milíř, náplav): z bodu posledním kusem k síti (bod na síti –
 * dveře, staveniště s cestou – kus ≈ 0; bod mimo síť – cena u kurzoru před umístěním – jako dům bez
 * cesty, Otázka 8 plánu), po síti k napojení cíle a jeho posledním kusem. Cíl, kam mřížka chodců
 * nedojde nebo jehož napojení leží na části sítě, kam se z bodu po síti nedojde, po síti a rovně
 * (`beyondWalk`). Bod mimo mřížku a ves bez cesty rovně (`straightWalkLength`).
 */
export function pointWalk(
  net: VillageWalkNet,
  from: PathPoint,
  targets: readonly PathPoint[],
): number[] {
  const straight = (): number[] => targets.map((t) => straightWalkLength(net.ground, from, t));
  const { graph } = net;
  if (!graph) return straight();
  const first = lastLegOf(net.map, net.roads, cellsAround(net.grid, from, ENTRANCE_REACH_M));
  if (!first) return straight();
  const walk = networkFrom(graph, [startOf(first)], net.roads);
  const origin = [{ x: from.x, z: from.z, m: 0 }];
  return targets.map((t) => {
    const leg = lastLegOf(net.map, net.roads, cellsAround(net.grid, t, 0));
    const on = leg ? walkAt(graph, walk, leg.attach, net.roads) : Infinity;
    return on !== Infinity ? on + leg!.costM : beyondFrom(net, walk, origin, t);
  });
}

/**
 * Chůze od místa `place` (lesní místo) k bodům `targets` mimo síť (stromy ke kácení): po mřížce
 * chodců od buněk místa (`ENTRANCE_REACH_M`) – jedno hledání pro místo, v paměti sítě podle bodu
 * místa (`placeMaps`); bod, kam mřížka nedojde, rovně (`straightWalkLength`).
 */
export function placeWalk(
  net: VillageWalkNet,
  place: PathPoint,
  targets: readonly PathPoint[],
): number[] {
  const key = `${place.x},${place.z}`;
  let map = net.placeMaps.get(key);
  if (!map) {
    map = lastLegMap(net.grid, maskOf(net.grid, [cellsAround(net.grid, place, ENTRANCE_REACH_M)]));
    net.placeMaps.set(key, map);
  }
  const from = map;
  return targets.map((t) => {
    const c = cheapest(from, cellsAround(net.grid, t, 0));
    return c < 0 ? straightWalkLength(net.ground, place, t) : from.cost[c]!;
  });
}
