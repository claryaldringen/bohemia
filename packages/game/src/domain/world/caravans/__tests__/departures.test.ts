import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { CARAVANS } from '../../../village/rules/rules-merchants';
import { borderGates } from '../../skeleton/border';
import { caravanDepartures, entryGateOf } from '../departures';
import { caravanGraph } from '../graph';
import { planCaravanRoute } from '../route';
import { caravanView } from './fixtures';

// Odjezdy karavan (plán mostů – Rozhodnutí plánu 1): `CARAVANS.perYear` karavan ročně, každá
// v den roku vjede jednou branou a vyjede jinou – los ze seedu světa a roku.

describe('caravanDepartures', () => {
  it.each([1, 2, 3])('seed %i: karavany roku – dny v roce, vstup ≠ výstup', (seed) => {
    const n = borderGates(seed).length;
    for (const year of [599, 600]) {
      const start = dayIndexOf({ year, month: 1, day: 1 });
      const days = year % 4 === 0 ? 366 : 365;
      const list = caravanDepartures(seed, year);
      expect(list).toHaveLength(CARAVANS.perYear);
      list.forEach((d, i) => {
        expect(d.key).toBe(`caravan:${year}:${i}`);
        expect(d.day).toBeGreaterThanOrEqual(start);
        expect(d.day).toBeLessThan(start + days);
        if (i > 0) expect(d.day).toBeGreaterThanOrEqual(list[i - 1]!.day);
        expect(d.fromGate).not.toBe(d.toGate);
        expect(d.fromGate).toBeGreaterThanOrEqual(0);
        expect(d.toGate).toBeLessThan(n);
      });
      // rovnoměrně po roce – karavana i ve své 1/perYear roku
      list.forEach((d, i) => {
        expect(d.day - start).toBeGreaterThanOrEqual(Math.floor((i * days) / CARAVANS.perYear));
        expect(d.day - start).toBeLessThanOrEqual(Math.floor(((i + 1) * days) / CARAVANS.perYear));
      });
    }
  });

  it('týž seed a rok stejně, jiný rok jinak', () => {
    expect(caravanDepartures(2, 700)).toEqual(caravanDepartures(2, 700));
    const a = caravanDepartures(2, 700).map((d) => [d.fromGate, d.toGate]);
    const b = caravanDepartures(2, 701).map((d) => [d.fromGate, d.toGate]);
    expect(a).not.toEqual(b);
  });

  it.each([1, 2, 3])(
    'seed %i: každá brána s cestou k jiné vjede za 10 let aspoň jednou',
    (seed) => {
      const graph = caravanGraph(seed);
      const used = new Set<number>();
      for (let year = 600; year < 610; year++) {
        for (const d of caravanDepartures(seed, year)) used.add(d.fromGate);
      }
      // brány hlavní sítě (k většině ostatních); brány malé kapsy mají dvojic málo
      const partners = new Map<number, number>();
      for (const [from] of graph.gatePairs) partners.set(from, (partners.get(from) ?? 0) + 1);
      const main = [...partners].filter(([, count]) => count >= graph.gates.length / 2);
      expect(main.length).toBeGreaterThan(graph.gates.length * 0.75);
      for (const [gate] of main) expect(used.has(gate)).toBe(true);
      for (const gate of used) expect(partners.has(gate)).toBe(true);
    },
  );

  it.each([1, 2, 3])('seed %i: mezi branami dvojice vede cesta uvnitř', (seed) => {
    for (const d of caravanDepartures(seed, 600)) {
      const plan = planCaravanRoute(
        caravanView(seed),
        { kind: 'gate', gate: d.fromGate },
        d.toGate,
      );
      expect(plan).not.toBeNull();
    }
  });

  it('brána do odříznuté kapsy sítě dvojici nemá', () => {
    // seed 3 – brány 3, 7 a 28 vedou každá do kapsy jediného uzlu (měření Úlohy 2)
    const graph = caravanGraph(3);
    const lonely = graph.gates.filter(
      (g) => !graph.gatePairs.some(([from]) => from === g.gate.index),
    );
    expect(lonely.length).toBeGreaterThan(0);
    for (const g of lonely) {
      expect(graph.links.get(g.inner) ?? []).toHaveLength(0);
    }
  });
});

// Vjezd jen obydleným průsmykem (markets.md – Martin 11. 12. 2026).
describe('entryGateOf', () => {
  const seed = 2;
  const pairs = caravanGraph(seed).gatePairs;
  const departures = caravanDepartures(seed, 600);

  it('bez sídla na bráně je odjezd beze změny', () => {
    for (const d of departures) expect(entryGateOf(seed, d, new Set())).toBe(d);
  });

  it('se sídlem na jedné bráně vjedou všechny karavany jí, výstup zůstává platnou dvojicí', () => {
    const gate = pairs[0]![0];
    const settled = new Set([gate]);
    for (const d of departures) {
      const e = entryGateOf(seed, d, settled);
      expect(e.fromGate).toBe(gate);
      expect(e.key).toBe(d.key);
      expect(e.day).toBe(d.day);
      expect(pairs.some(([a, b]) => a === e.fromGate && b === e.toGate)).toBe(true);
    }
  });

  it('karavana, která už vjíždí branou se sídlem, se nemění; výstup smí kterákoli brána', () => {
    const settled = new Set(pairs.map(([a]) => a).slice(0, 2));
    let moved = 0;
    for (const d of departures) {
      const e = entryGateOf(seed, d, settled);
      expect(settled.has(e.fromGate)).toBe(true);
      if (settled.has(d.fromGate)) expect(e).toBe(d);
      else moved++;
    }
    expect(moved).toBeGreaterThan(0);
    // výstup mimo obydlené brány se vyskytuje
    expect(departures.some((d) => !settled.has(entryGateOf(seed, d, settled).toGate))).toBe(true);
  });

  it('je deterministické a zánik sídla vrací vylosované brány', () => {
    const settled = new Set([pairs[0]![0]]);
    for (const d of departures) {
      expect(entryGateOf(seed, d, settled)).toEqual(entryGateOf(seed, d, settled));
      expect(entryGateOf(seed, d, new Set())).toEqual(d);
    }
  });

  it('brána bez dvojice (odříznutá kapsa) odjezdy nemění', () => {
    const inPairs = new Set(pairs.map(([a]) => a));
    const lone = borderGates(seed)
      .map((g) => g.index)
      .find((i) => !inPairs.has(i));
    if (lone === undefined) return;
    for (const d of departures) expect(entryGateOf(seed, d, new Set([lone]))).toBe(d);
  });
});
