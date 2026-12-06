// Návštěvy staveb a provoz cest ze sítě chůze (building-paths.md – Chůze po síti, pravidlo 7;
// plán cest ke stavbám, Úloha 13): trasy domácností se nehledají ani neukládají – kdo ke stavbě
// dojde, i kudy jde, plyne ze sítě cest a posledních kusů (`walk-net.ts`). Návštěvy staveb
// (abandonment.md – Opuštěné stavby) = součet vah domácností (`tripGroups`), jejichž dveře k vchodu
// stavby dojdou; provoz cesty (`Road.traffic` – roads.md, Vylepšení cesty) = cesty za den
// domácností, jejichž chůze po síti k cíli vede po ní. Deterministická vrstva (jen přesná
// aritmetika – soubor hlídá ESLint jako síť pěšin).

import { length2 } from '../../landscape';
import { lastLegOf } from './last-legs';
import { MIN_TRIP } from './network-types';
import { PathHeap, quantizedStep } from './network-search';
import type { Household, TripGroup } from './network-targets';
import { type RoadSpan, pieceCost, spanOf } from './network-walk';
import { type VillageWalkNet, doorsTo } from './walk-net';

/** Index dveří domácnosti v síti chůze (`dwelling:<id>`, rozestavěné `site:<id>`); bez dveří −1. */
function doorIndexes(net: VillageWalkNet, homes: readonly Household[]): number[] {
  const doorOf = new Map(net.doors.map((d, k) => [d.key, k]));
  return homes.map(
    (h) => doorOf.get(`dwelling:${h.dwellingId}`) ?? doorOf.get(`site:${h.dwellingId}`) ?? -1,
  );
}

/**
 * Dosah návštěv (pro jeden otisk mapy): klíč stavby (`TripGroup.visit`) → id obydlí, z jejichž
 * dveří se k vchodu stavby dojde (`doorsTo` – po síti a posledním kusem, i k části sítě bez dveří;
 * jako trasa, která se dřív našla) a jejichž váha je aspoň `MIN_TRIP`. Skupiny bez `visit` nic.
 */
export function visitReach(
  net: VillageWalkNet,
  homes: readonly Household[],
  groups: readonly TripGroup[],
): Map<string, Set<number>> {
  const doors = doorIndexes(net, homes);
  const out = new Map<string, Set<number>>();
  for (const group of groups) {
    if (!group.visit) continue;
    const reached = out.get(group.visit) ?? new Set<number>();
    out.set(group.visit, reached);
    if (!group.weights.some((w) => w >= MIN_TRIP)) continue;
    const walks = doorsTo(net, group.sources);
    homes.forEach((h, k) => {
      const door = doors[k]!;
      if (group.weights[k]! >= MIN_TRIP && door >= 0 && Number.isFinite(walks[door]!)) {
        reached.add(h.dwellingId);
      }
    });
  }
  return out;
}

/**
 * Návštěvy staveb (`VillageRoutes.visits`): cesty za den po klíči stavby v setinách – váha
 * domácnosti (první skupina k témuž cíli, jako převážení stálých tras) zaokrouhlená na setiny, jen
 * z obydlí v dosahu (`visitReach`); stavba s někým v dosahu je v seznamu i s nulou (prázdné obydlí).
 * Seřazené podle klíče.
 */
export function visitTrips(
  homes: readonly Household[],
  groups: readonly TripGroup[],
  reach: ReadonlyMap<string, ReadonlySet<number>>,
): [string, number][] {
  const sums = new Map<string, number>();
  for (const [key, ids] of reach) if (ids.size > 0) sums.set(key, 0);
  const seen = new Set<string>();
  for (const group of groups) {
    group.weights.forEach((w, k) => {
      const id = homes[k]!.dwellingId;
      const pair = `${id}>${group.to}`;
      if (seen.has(pair)) return;
      seen.add(pair);
      if (!group.visit || !reach.get(group.visit)?.has(id)) return;
      sums.set(group.visit, (sums.get(group.visit) ?? 0) + Math.round(w * 100));
    });
  }
  return [...sums].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

/** Hrana grafu os (uzly a, b) – klíč pro úsek cesty, ke kterému patří. */
function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

/**
 * Provoz cest ze sítě chůze (`Road.traffic` – roční kontrola cest, roads.md – Vylepšení cesty;
 * návrh Clauda, plán cest ke stavbám – Úloha 13): každá domácnost jde ke každému cíli skupiny
 * (`groups` – váhy cest za den) od dveří posledním kusem k síti, po síti (nejkratší cestou po grafu
 * os) k napojení cíle a jeho posledním kusem. Provoz cesty = metry chůze všech cest za den po její
 * ose ÷ délka osy (průměr po ose; na setiny). Pochůzka s `nearCost` (dřevo) se daleko chodí úměrně
 * méně (jako dřív `TripGroup.scale`). Domácnost bez cesty k síti, cíl bez napojení nebo jiná část
 * sítě – nic. Ves bez cesty – prázdné.
 */
export function networkRoadTraffic(
  net: VillageWalkNet,
  homes: readonly Household[],
  groups: readonly TripGroup[],
): Map<number, number> {
  const { graph, roads } = net;
  const out = new Map<number, number>();
  if (!graph) return out;
  // hrany grafu po úsecích cest a délky os
  const edgeRoad = new Map<string, number>();
  const roadLength = roads.map(() => 0);
  roads.forEach((_road, r) => {
    const chain = graph.chains[graph.chains.length - roads.length + r] ?? [];
    for (let k = 1; k < chain.length; k++) {
      const a = chain[k - 1]!;
      const b = chain[k]!;
      edgeRoad.set(edgeKey(a, b), r);
      roadLength[r] =
        roadLength[r]! + length2(graph.x[b]! - graph.x[a]!, graph.z[b]! - graph.z[a]!);
    }
  });
  const indexOf = new Map(roads.map((road, r) => [road.id, r]));
  const walked = roads.map(() => 0);
  const doors = doorIndexes(net, homes);
  const n = graph.x.length;
  const dist = new Float64Array(n);
  const prev = new Int32Array(n);
  const heap = new PathHeap();
  const addSpan = (span: RoadSpan, from: number, to: number, trips: number): void => {
    const r = indexOf.get(span.road.id);
    if (r !== undefined) walked[r] = walked[r]! + trips * Math.abs(to - from);
  };
  for (const group of groups) {
    if (!homes.some((_h, k) => group.weights[k]! >= MIN_TRIP && doors[k]! >= 0)) continue;
    const target = lastLegOf(net.map, roads, group.sources);
    const end = target ? spanOf(graph, roads, target.attach) : null;
    if (!target || !end) continue;
    // Dijkstra od napojení cíle (ceny souměrné – po kvantech jako `networkFrom`)
    dist.fill(Infinity);
    prev.fill(-1);
    const seed = (id: number, cost: number): void => {
      if (!(cost < dist[id]!)) return;
      dist[id] = cost;
      heap.push(id, cost);
    };
    seed(end.a, pieceCost(end.road, end.alongA, target.attach.along));
    seed(end.b, pieceCost(end.road, target.attach.along, end.alongB));
    while (heap.size > 0) {
      const c = heap.pop();
      const d = heap.topKey;
      if (d > dist[c]!) continue;
      for (const { to, cost } of graph.links[c]!) {
        const nd = d + quantizedStep(cost);
        if (nd < dist[to]!) {
          dist[to] = nd;
          prev[to] = c;
          heap.push(to, nd);
        }
      }
    }
    homes.forEach((_h, k) => {
      const w = group.weights[k]!;
      const leg = doors[k]! >= 0 ? net.doors[doors[k]!]!.leg : null;
      if (w < MIN_TRIP || !leg) return;
      const start = spanOf(graph, roads, leg.attach);
      if (!start) return;
      const along = leg.attach.along;
      const viaA = dist[start.a]! + pieceCost(start.road, start.alongA, along);
      const viaB = dist[start.b]! + pieceCost(start.road, along, start.alongB);
      const same = start.road.id === end.road.id && start.a === end.a && start.b === end.b;
      const direct = same
        ? pieceCost(
            start.road,
            Math.min(along, target.attach.along),
            Math.max(along, target.attach.along),
          )
        : Infinity;
      const best = Math.min(viaA, viaB, direct);
      if (best === Infinity) return;
      const total = leg.costM + best + target.costM;
      const trips =
        group.nearCost !== undefined ? w * Math.min(1, group.nearCost / Math.max(1, total)) : w;
      if (direct <= best) {
        addSpan(start, along, target.attach.along, trips);
        return;
      }
      // od dveří k uzlu úseku, po předchůdcích k uzlu u cíle a kus k napojení cíle
      const first = viaA <= viaB ? start.a : start.b;
      addSpan(start, along, first === start.a ? start.alongA : start.alongB, trips);
      let c = first;
      for (let guard = 0; guard < n && prev[c]! >= 0; guard++) {
        const p = prev[c]!;
        const r = edgeRoad.get(edgeKey(c, p));
        if (r !== undefined) {
          walked[r] =
            walked[r]! + trips * length2(graph.x[p]! - graph.x[c]!, graph.z[p]! - graph.z[c]!);
        }
        c = p;
      }
      addSpan(end, c === end.a ? end.alongA : end.alongB, target.attach.along, trips);
    });
  }
  roads.forEach((road, r) => {
    const len = roadLength[r]!;
    if (len > 0 && walked[r]! > 0) out.set(road.id, Math.round((walked[r]! / len) * 100) / 100);
  });
  return out;
}
