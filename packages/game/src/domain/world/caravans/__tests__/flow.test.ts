import { describe, expect, it } from 'vitest';
import { CARAVANS } from '../../../village/rules/rules-merchants';
import { borderGates, insideWorld } from '../../skeleton/border';
import { TRAIL_DETOUR_NONE } from '../../skeleton/trail-detour';
import { trailStops } from '../../skeleton/trail-stops';
import { caravanFlow, caravanPairFlows, cellCaravanFlow } from '../flow';
import { caravanGraph, type CaravanGraph } from '../graph';
import { caravanPlanCells, planCaravanRoute } from '../route';
import { caravanView, key } from './fixtures';

// Tok karavan (plán mostů – Rozhodnutí plánu 22): očekávaný počet karavan za rok na mapě stezky
// a součet jejich objížděk – bez mýt, povodní a vozových cest, každá dvojice bran s cestou uvnitř
// stejně často. Referencí je trasa karavany (`planCaravanRoute`) bez faktů, den na mapu.

const SEEDS = [1, 2, 3, 500_001];

/** Mapy, kterými karavany jezdí (uzly, vnitřek vnitřních spojení, kus brány bez uzlu) → kus. */
function unitCells(graph: CaravanGraph): Map<string, string> {
  const cells = new Map<string, string>();
  for (const [node, cell] of graph.nodes) cells.set(key(cell), node);
  for (const [edgeKey, edge] of graph.edges) {
    if (graph.gateByEdge.has(edgeKey)) continue;
    if (!graph.nodes.has(edge.a) || !graph.nodes.has(edge.b)) continue;
    for (let i = 1; i < edge.path.length - 1; i++) cells.set(key(edge.path[i]!), edgeKey);
  }
  for (const gate of graph.gates) {
    const step = gate.innerIndex > gate.crossingIndex ? 1 : -1;
    for (let i = gate.crossingIndex; i !== gate.innerIndex; i += step) {
      cells.set(key(gate.edge.path[i]!), gate.edge.key);
    }
  }
  return cells;
}

/** Mapa kusu, na které se dá zkusit objížďka (`avoid` trasy); brána na uzlu žádnou nemá. */
function unitCell(graph: CaravanGraph, unit: string): { x: number; y: number } | null {
  const node = graph.nodes.get(unit);
  if (node !== undefined) return node;
  const gate = graph.gateByEdge.get(unit);
  if (gate !== undefined) {
    return gate.crossingIndex === gate.innerIndex ? null : gate.edge.path[gate.crossingIndex]!;
  }
  return graph.edges.get(unit)!.path[1]!;
}

describe('caravanFlow – součty', () => {
  it.each(SEEDS)('seed %i: přes brány projede 2 × CARAVANS.perYear karavan za rok', (seed) => {
    const graph = caravanGraph(seed);
    const flow = caravanFlow(seed);
    const sum = graph.gates.reduce((s, g) => s + flow.get(g.edge.key)!.caravansPerYear, 0);
    expect(sum).toBeCloseTo(2 * CARAVANS.perYear, 9);
    // každá dvojice bran s cestou uvnitř má cestu; tok má každý kus grafu
    expect(caravanPairFlows(seed)).toHaveLength(graph.gatePairs.length);
    expect(flow.size).toBe(graph.nodes.size + graph.edges.size);
    for (const at of flow.values()) {
      expect(at.caravansPerYear).toBeGreaterThanOrEqual(0);
      expect(at.detourMaps).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('caravanFlow proti trase karavany', () => {
  it.each([1, 2])(
    'seed %i: cesta dvojice = planCaravanRoute bez faktů, tok mapy = dvojice, které jí vedou',
    (seed) => {
      const graph = caravanGraph(seed);
      const cells = unitCells(graph);
      const view = caravanView(seed);
      const pairs = caravanPairFlows(seed);
      const counts = new Map<string, number>();
      for (const pair of pairs) {
        const plan = planCaravanRoute(view, { kind: 'gate', gate: pair.fromGate }, pair.toGate);
        expect(plan).not.toBeNull();
        expect(plan!.milliDays).toBe(pair.maps * 1000);
        const units: string[] = [];
        for (const cell of caravanPlanCells(seed, plan!)) {
          const k = key(cell);
          counts.set(k, (counts.get(k) ?? 0) + 1);
          const unit = cells.get(k);
          expect(unit).toBeDefined();
          if (units[units.length - 1] !== unit) units.push(unit!);
        }
        // brána na uzlu (přechod = vnitřní uzel) nemá vlastní mapu
        const entry = graph.gates[pair.fromGate]!.edge.key;
        const exit = graph.gates[pair.toGate]!.edge.key;
        if (units[0] !== entry) units.unshift(entry);
        if (units[units.length - 1] !== exit) units.push(exit);
        expect(pair.stops.map((s) => s.key)).toEqual(units);
      }
      const weight = CARAVANS.perYear / pairs.length;
      for (const k of cells.keys()) {
        const [x, y] = k.split(',').map(Number) as [number, number];
        expect(cellCaravanFlow(seed, { x, y })!.caravansPerYear).toBeCloseTo(
          (counts.get(k) ?? 0) * weight,
          9,
        );
      }
    },
  );

  it.each([1, 500_001])(
    'seed %i: objížďka kusu = trasa, která jeho mapu objede, minus přímá (nejméně 0)',
    (seed) => {
      const graph = caravanGraph(seed);
      const view = caravanView(seed);
      const pairs = caravanPairFlows(seed);
      let checked = 0;
      for (let p = 0; p < pairs.length; p += 29) {
        const pair = pairs[p]!;
        for (const stop of pair.stops) {
          const cell = unitCell(graph, stop.key);
          if (cell === null) continue;
          const alt = planCaravanRoute(view, { kind: 'gate', gate: pair.fromGate }, pair.toGate, {
            cell,
            turnBack: false,
          });
          const expected =
            alt === null ? TRAIL_DETOUR_NONE : Math.max(0, alt.milliDays / 1000 - pair.maps);
          expect(stop.detourMaps).toBe(expected);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(200);
    },
  );
});

describe('objížďky', () => {
  it.each(SEEDS)('seed %i: brána se objede sousední branou za hranicí', (seed) => {
    const gates = borderGates(seed);
    const n = gates.length;
    const pairs = caravanPairFlows(seed);
    const maps = new Map(pairs.map((p) => [`${p.fromGate}>${p.toGate}`, p.maps]));
    const graph = caravanGraph(seed);
    let around = 0;
    for (const pair of pairs) {
      const { fromGate: i, toGate: j } = pair;
      const g = graph.gates[i]!;
      if (g.crossingIndex === g.innerIndex) continue;
      // vjede sousední branou: cesta za hranicí (mapsToNext) + cesta dvojice odtud
      let alt = Infinity;
      const next = (i + 1) % n;
      const prev = (i - 1 + n) % n;
      const options: [number, number][] = [
        [next, gates[i]!.mapsToNext],
        [prev, gates[prev]!.mapsToNext],
      ];
      for (const [entry, outside] of options) {
        const inside = maps.get(`${entry}>${j}`);
        if (entry !== j && inside !== undefined) alt = Math.min(alt, outside + inside);
      }
      const expected = alt === Infinity ? TRAIL_DETOUR_NONE : Math.max(0, alt - pair.maps);
      expect(pair.stops[0]!.key).toBe(g.edge.key);
      expect(pair.stops[0]!.detourMaps).toBe(expected);
      if (alt !== Infinity) around++;
    }
    expect(around).toBeGreaterThan(0);
  });

  it.each(SEEDS)(
    'seed %i: objížďka vnitřního spojení nejvýš jako objížďka jeho uzlů uvnitř hranice',
    (seed) => {
      const graph = caravanGraph(seed);
      /** Nejkratší cesta mezi uzly spojení po vnitřních spojeních bez něj, minus jeho délka. */
      const insideDetour = (edgeKey: string): number | null => {
        const edge = graph.edges.get(edgeKey)!;
        const dist = new Map<string, number>([[edge.a, 0]]);
        const done = new Set<string>();
        for (;;) {
          let u: string | null = null;
          for (const [node, d] of dist) {
            if (!done.has(node) && (u === null || d < dist.get(u)!)) u = node;
          }
          if (u === null) return null;
          if (u === edge.b) return dist.get(u)! - (edge.path.length - 1);
          done.add(u);
          for (const link of graph.links.get(u) ?? []) {
            if (link.edge.key === edgeKey) continue;
            const to = link.forward ? link.edge.b : link.edge.a;
            const d = dist.get(u)! + link.edge.path.length - 1;
            if (d < (dist.get(to) ?? Infinity)) dist.set(to, d);
          }
        }
      };
      const bound = new Map<string, number | null>();
      let checked = 0;
      for (const pair of caravanPairFlows(seed)) {
        for (const stop of pair.stops) {
          if (stop.key.split(',').length !== 3) continue;
          if (graph.gateByEdge.has(stop.key)) continue;
          if (!bound.has(stop.key)) bound.set(stop.key, insideDetour(stop.key));
          const limit = bound.get(stop.key)!;
          if (limit === null) expect(stop.detourMaps).toBe(TRAIL_DETOUR_NONE);
          else expect(stop.detourMaps).toBeLessThanOrEqual(limit);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(100);
    },
  );
});

describe('cellCaravanFlow', () => {
  it.each(SEEDS)('seed %i: konec stezky a spojení mimo cesty dvojic mají tok 0', (seed) => {
    const graph = caravanGraph(seed);
    const flow = caravanFlow(seed);
    const used = new Set(caravanPairFlows(seed).flatMap((p) => p.stops.map((s) => s.key)));
    const inners = new Set(graph.gates.map((g) => g.inner));
    let ends = 0;
    for (const [node, links] of graph.links) {
      // slepý konec stezky uvnitř (uzel s jediným spojením, ne brána) – tam nikdo nejede
      if (links.length !== 1 || inners.has(node)) continue;
      const edge = links[0]!.edge;
      expect(flow.get(edge.key)!.caravansPerYear).toBe(0);
      expect(cellCaravanFlow(seed, edge.path[1]!)).toEqual({ caravansPerYear: 0, detourMaps: 0 });
      ends++;
    }
    for (const [k, at] of flow) {
      if (!used.has(k)) expect(at).toEqual({ caravansPerYear: 0, detourMaps: 0 });
      else expect(at.caravansPerYear).toBeGreaterThan(0);
    }
    expect(ends).toBeGreaterThan(0);
  });

  it('mapa za hranicí a mapa bez stezky null; mapa stezky za přechodem brány null', () => {
    const seed = 1;
    expect(cellCaravanFlow(seed, { x: 300, y: 0 })).toBeNull();
    const gate = caravanGraph(seed).gates[0]!;
    expect(cellCaravanFlow(seed, gate.edge.path[gate.outsideIndex]!)).toBeNull();
    let dry: { x: number; y: number } | null = null;
    for (let x = 0; x < 40 && dry === null; x++) {
      if (trailStops(seed, { x, y: 3 }).length === 0) dry = { x, y: 3 };
    }
    expect(dry).not.toBeNull();
    expect(insideWorld(dry!)).toBe(true);
    expect(cellCaravanFlow(seed, dry!)).toBeNull();
  });

  it('mapa kusu brány má tok brány, uzel tok uzlu; výsledek nezávisí na pořadí dotazů', () => {
    const seed = 2;
    const graph = caravanGraph(seed);
    const flow = caravanFlow(seed);
    const gate = graph.gates.find((g) => g.crossingIndex !== g.innerIndex)!;
    expect(cellCaravanFlow(seed, gate.gate.crossing)).toBe(flow.get(gate.edge.key));
    expect(cellCaravanFlow(seed, gate.edge.path[gate.innerIndex]!)).toBe(flow.get(gate.inner));
    const cells = [...unitCells(graph).keys()].map((k) => {
      const [x, y] = k.split(',').map(Number) as [number, number];
      return { x, y };
    });
    const forward = cells.map((c) => cellCaravanFlow(seed, c));
    const backward = [...cells].reverse().map((c) => cellCaravanFlow(seed, c));
    expect(backward.reverse()).toEqual(forward);
    expect(caravanFlow(seed)).toBe(flow);
  });
});
