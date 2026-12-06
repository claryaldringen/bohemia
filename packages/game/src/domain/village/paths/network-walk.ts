// Chůze po síti cest (building-paths.md – Chůze po síti, pravidla 6 a 7): od dveří po cestě
// a po síti cest k místu nejbližšímu cíli (napojení posledního kusu – `last-legs.ts`). Dijkstra
// po grafu os živých cest (`walkGraph([], { roads, ground })` – stupeň, mokřina, brody, stromy
// u cesty, stěny opevnění) z napojení dveří; vzdálenost do bodu napojení uprostřed úseku po ose,
// ne k uzlu. Ceny po kvantech (`quantizedStep`) – součty jsou přesné jako u posledních kusů.
// Deterministická vrstva (jen přesná aritmetika – soubor hlídá ESLint jako síť pěšin).

import { length2 } from '../../landscape';
import type { NetworkRoad, RoadAttach } from './last-legs';
import { PathHeap, quantizedStep } from './network-search';
import { type WalkGraph, roadPieceCost } from './walking';

/**
 * Začátek chůze po síti: napojení a cena chůze k němu (`costM` m – poslední kus od dveří bez
 * cesty k síti, Otázka 8 plánu; bez údaje 0).
 */
export interface WalkStart extends RoadAttach {
  costM?: number;
}

/**
 * Vzdálenosti po síti od dveří (`networkFrom`): `dist[uzel]` m chůze od nejbližšího napojení
 * `starts` ke každému uzlu grafu (nedosažitelný Infinity); `starts` pro chůzi po ose v témž úseku.
 */
export interface NetworkWalk {
  dist: Float64Array;
  starts: readonly WalkStart[];
}

/** Úsek osy s napojením – uzly grafu na jeho koncích a jejich vzdálenost od začátku osy. */
export interface RoadSpan {
  road: NetworkRoad;
  a: number;
  b: number;
  alongA: number;
  alongB: number;
}

/**
 * Uzly grafu bodů osy cesty v řetězu `chain` (v řetězu jsou navíc body objížďky stěn opevnění –
 * ty se přeskočí): uzel bodu má přesně jeho souřadnice. Nesedí-li řetěz k ose, null.
 */
function pointNodes(
  graph: WalkGraph,
  chain: readonly number[],
  road: NetworkRoad,
): number[] | null {
  const pts = road.points;
  const nodes: number[] = [];
  for (const id of chain) {
    const p = pts[nodes.length];
    if (p && graph.x[id] === p.x && graph.z[id] === p.z) nodes.push(id);
  }
  return nodes.length === pts.length ? nodes : null;
}

/**
 * Úsek osy cesty `attach.roadId`, na kterém napojení leží (první úsek, kam `along` padne). Řetěz
 * cesty v grafu: cesty jsou v grafu po pěšinách v pořadí `roads` (`walkGraph`). Cesta mimo
 * `roads` nebo graf jiných cest null.
 */
export function spanOf(
  graph: WalkGraph,
  roads: readonly NetworkRoad[],
  attach: RoadAttach,
): RoadSpan | null {
  const index = roads.findIndex((r) => r.id === attach.roadId);
  if (index < 0) return null;
  const road = roads[index]!;
  const chain = graph.chains[graph.chains.length - roads.length + index];
  if (!chain) return null;
  const nodes = pointNodes(graph, chain, road);
  if (!nodes || nodes.length === 0) return null;
  const pts = road.points;
  if (pts.length === 1) return { road, a: nodes[0]!, b: nodes[0]!, alongA: 0, alongB: 0 };
  let along = 0;
  for (let k = 1; k < pts.length; k++) {
    // délka úseku jako v grafu chůze (`walkGraph`) a v napojení (`nearestRoadAttach`)
    const next = along + length2(pts[k]!.x - pts[k - 1]!.x, pts[k]!.z - pts[k - 1]!.z);
    if (attach.along <= next || k === pts.length - 1) {
      return { road, a: nodes[k - 1]!, b: nodes[k]!, alongA: along, alongB: next };
    }
    along = next;
  }
  return null;
}

/** Cena chůze po ose cesty od `from` do `to` m (`roadPieceCost`) po kvantech; nulový kus 0. */
export function pieceCost(road: NetworkRoad, from: number, to: number): number {
  return to > from ? quantizedStep(roadPieceCost(road, from, to)) : 0;
}

/**
 * Vzdálenosti po síti od dveří (building-paths.md – pravidlo 6: „Od dveří po cestě … a po síti
 * cest“): Dijkstra po grafu os `graph` (`walkGraph([], { roads, ground })`) z jednoho nebo víc
 * napojení `starts` (víc dveří najednou = vzdálenost od nejbližších; `costM` – poslední kus od
 * dveří k napojení se přičte) – z napojení po ose
 * k oběma uzlům jeho úseku (`roadPieceCost`), dál po úsecích grafu; ceny po kvantech
 * (`quantizedStep`). `roads` – tytéž cesty v témž pořadí jako graf. Nic nemění.
 */
export function networkFrom(
  graph: WalkGraph,
  starts: readonly WalkStart[],
  roads: readonly NetworkRoad[],
): NetworkWalk {
  const dist = new Float64Array(graph.x.length).fill(Infinity);
  const heap = new PathHeap();
  const seed = (id: number, cost: number): void => {
    if (!(cost < dist[id]!)) return;
    dist[id] = cost;
    heap.push(id, cost);
  };
  for (const s of starts) {
    const span = spanOf(graph, roads, s);
    if (!span) continue;
    const base = s.costM ?? 0;
    seed(span.a, base + pieceCost(span.road, span.alongA, s.along));
    seed(span.b, base + pieceCost(span.road, s.along, span.alongB));
  }
  while (heap.size > 0) {
    const c = heap.pop();
    const d = heap.topKey;
    if (d > dist[c]!) continue;
    for (const { to, cost } of graph.links[c]!) {
      const nd = d + quantizedStep(cost);
      if (nd < dist[to]!) {
        dist[to] = nd;
        heap.push(to, nd);
      }
    }
  }
  return { dist, starts };
}

/**
 * Vzdálenost po síti (m chůze) od dveří (`networkFrom`) do bodu napojení `attach`: z bližšího
 * uzlu jeho úseku po ose (`roadPieceCost`), nebo rovnou po ose od dveří v témž úseku. Přes
 * stěnu opevnění uvnitř úseku se kus k napojení počítá po ose (bez objížďky). Napojení mimo síť
 * nebo nedosažitelné Infinity.
 */
export function walkAt(
  graph: WalkGraph,
  from: NetworkWalk,
  attach: RoadAttach,
  roads: readonly NetworkRoad[],
): number {
  const span = spanOf(graph, roads, attach);
  if (!span) return Infinity;
  const { road, a, b, alongA, alongB } = span;
  let best = Math.min(
    from.dist[a]! + pieceCost(road, alongA, attach.along),
    from.dist[b]! + pieceCost(road, attach.along, alongB),
  );
  for (const s of from.starts) {
    if (s.roadId !== attach.roadId) continue;
    const own = spanOf(graph, roads, s);
    if (!own || own.a !== a || own.b !== b) continue;
    const direct =
      (s.costM ?? 0) +
      pieceCost(road, Math.min(s.along, attach.along), Math.max(s.along, attach.along));
    if (direct < best) best = direct;
  }
  return best;
}

/**
 * Části sítě (building-paths.md – Chůze po síti; síť vsi nemusí být souvislá): číslo části
 * každého uzlu grafu – uzly spojené úseky s konečnou cenou (za povodně úsek přes zavřený brod
 * části dělí). Části se číslují od 0 podle nejnižšího uzlu.
 */
export function graphParts(graph: WalkGraph): Int32Array {
  const part = new Int32Array(graph.x.length).fill(-1);
  let next = 0;
  for (let start = 0; start < part.length; start++) {
    if (part[start]! >= 0) continue;
    part[start] = next;
    const stack = [start];
    while (stack.length > 0) {
      const c = stack.pop()!;
      for (const { to, cost } of graph.links[c]!) {
        if (part[to]! >= 0 || !Number.isFinite(cost)) continue;
        part[to] = next;
        stack.push(to);
      }
    }
    next++;
  }
  return part;
}

/** Uzel grafu na začátku úseku, kde napojení `attach` leží (napojení mimo síť −1). */
export function attachNode(
  graph: WalkGraph,
  roads: readonly NetworkRoad[],
  attach: RoadAttach,
): number {
  return spanOf(graph, roads, attach)?.a ?? -1;
}

/**
 * Trasa po síti pro postavy ve scéně (building-paths.md – pravidlo 7): body [napojení `from`, uzly
 * grafu po ose, napojení `to`] a cena chůze každého úseku (po kvantech jako `networkFrom`); cena
 * celé trasy = `walkAt(graph, networkFrom(graph, [from], roads), to, roads)`. Napojení v témž úseku
 * – rovnou po ose, když je to nejkratší. Nedosažitelné (jiná část sítě, napojení mimo síť) null.
 * `roads` – tytéž cesty v témž pořadí jako graf.
 */
export function networkRoute(
  graph: WalkGraph,
  roads: readonly NetworkRoad[],
  from: RoadAttach,
  to: RoadAttach,
): { points: { x: number; z: number }[]; costs: number[]; cost: number } | null {
  const start = spanOf(graph, roads, from);
  const end = spanOf(graph, roads, to);
  if (!start || !end) return null;
  const n = graph.x.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = new PathHeap();
  const seed = (id: number, cost: number): void => {
    if (!(cost < dist[id]!)) return;
    dist[id] = cost;
    heap.push(id, cost);
  };
  seed(start.a, pieceCost(start.road, start.alongA, from.along));
  seed(start.b, pieceCost(start.road, from.along, start.alongB));
  while (heap.size > 0) {
    const c = heap.pop();
    const d = heap.topKey;
    if (d > dist[c]!) continue;
    for (const { to: next, cost } of graph.links[c]!) {
      const nd = d + quantizedStep(cost);
      if (nd < dist[next]!) {
        dist[next] = nd;
        prev[next] = c;
        heap.push(next, nd);
      }
    }
  }
  const viaA = dist[end.a]! + pieceCost(end.road, end.alongA, to.along);
  const viaB = dist[end.b]! + pieceCost(end.road, to.along, end.alongB);
  const sameSpan = from.roadId === to.roadId && start.a === end.a && start.b === end.b;
  const direct = sameSpan
    ? pieceCost(end.road, Math.min(from.along, to.along), Math.max(from.along, to.along))
    : Infinity;
  const best = Math.min(viaA, viaB, direct);
  if (best === Infinity) return null;
  const points = [{ x: from.x, z: from.z }];
  const costs: number[] = [];
  if (direct <= best) {
    points.push({ x: to.x, z: to.z });
    costs.push(direct);
    return { points, costs, cost: direct };
  }
  const last = viaA <= viaB ? end.a : end.b;
  const nodes: number[] = [];
  for (let id = last; id >= 0; id = prev[id]!) nodes.push(id);
  nodes.reverse();
  let at = 0;
  for (const id of nodes) {
    points.push({ x: graph.x[id]!, z: graph.z[id]! });
    costs.push(dist[id]! - at);
    at = dist[id]!;
  }
  points.push({ x: to.x, z: to.z });
  costs.push(best - at);
  return { points, costs, cost: best };
}
