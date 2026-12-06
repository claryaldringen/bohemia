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
 * Vzdálenosti po síti od dveří (`networkFrom`): `dist[uzel]` m chůze od nejbližšího napojení
 * `starts` ke každému uzlu grafu (nedosažitelný Infinity); `starts` pro chůzi po ose v témž úseku.
 */
export interface NetworkWalk {
  dist: Float64Array;
  starts: readonly RoadAttach[];
}

/** Úsek osy s napojením – uzly grafu na jeho koncích a jejich vzdálenost od začátku osy. */
interface RoadSpan {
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
function spanOf(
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
function pieceCost(road: NetworkRoad, from: number, to: number): number {
  return to > from ? quantizedStep(roadPieceCost(road, from, to)) : 0;
}

/**
 * Vzdálenosti po síti od dveří (building-paths.md – pravidlo 6: „Od dveří po cestě … a po síti
 * cest“): Dijkstra po grafu os `graph` (`walkGraph([], { roads, ground })`) z jednoho nebo víc
 * napojení `starts` (víc dveří najednou = vzdálenost od nejbližších) – z napojení po ose
 * k oběma uzlům jeho úseku (`roadPieceCost`), dál po úsecích grafu; ceny po kvantech
 * (`quantizedStep`). `roads` – tytéž cesty v témž pořadí jako graf. Nic nemění.
 */
export function networkFrom(
  graph: WalkGraph,
  starts: readonly RoadAttach[],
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
    seed(span.a, pieceCost(span.road, span.alongA, s.along));
    seed(span.b, pieceCost(span.road, s.along, span.alongB));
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
    const direct = pieceCost(
      road,
      Math.min(s.along, attach.along),
      Math.max(s.along, attach.along),
    );
    if (direct < best) best = direct;
  }
  return best;
}
