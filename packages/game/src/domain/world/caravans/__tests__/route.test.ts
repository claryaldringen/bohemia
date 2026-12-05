import { describe, expect, it } from 'vitest';
import { borderGates } from '../../skeleton/border';
import { trailPath } from '../../skeleton/trail-stops';
import { caravanDepartures } from '../departures';
import { caravanGraph } from '../graph';
import {
  CARAVAN_MAP_MILLI_DAYS,
  caravanPlanCells,
  caravanPointCell,
  planCaravanRoute,
} from '../route';
import type { CaravanPlan } from '../types';
import { caravanView, facts, key, middleStops, planKeys } from './fixtures';

// Trasa karavany (plán mostů – Rozhodnutí plánu 1, 2, 4, 21): nejlevnější cesta po spojeních
// stezek kostry uvnitř hranice z brány do brány.

const SEEDS = [1, 2, 3];
const YEAR = 600;

function route(seed: number, i: number): { plan: CaravanPlan; fromGate: number; toGate: number } {
  const d = caravanDepartures(seed, YEAR)[i]!;
  const plan = planCaravanRoute(caravanView(seed), { kind: 'gate', gate: d.fromGate }, d.toGate);
  expect(plan).not.toBeNull();
  return { plan: plan!, fromGate: d.fromGate, toGate: d.toGate };
}

describe('planCaravanRoute – bez faktů', () => {
  it.each(SEEDS)('seed %i: z brány do brány uvnitř, den na mapu', (seed) => {
    const gates = borderGates(seed);
    for (const d of caravanDepartures(seed, YEAR).slice(0, 30)) {
      const plan = planCaravanRoute(
        caravanView(seed),
        { kind: 'gate', gate: d.fromGate },
        d.toGate,
      );
      expect(plan).not.toBeNull();
      expect(plan!.legs.every((leg) => leg.kind === 'trail')).toBe(true);
      const cells = caravanPlanCells(seed, plan!);
      expect(key(cells[0]!)).toBe(key(gates[d.fromGate]!.crossing));
      expect(key(cells.at(-1)!)).toBe(key(gates[d.toGate]!.crossing));
      // souvislá cesta – každá další mapa sousedí s předchozí
      for (let k = 1; k < cells.length; k++) {
        const dx = Math.abs(cells[k]!.x - cells[k - 1]!.x);
        const dy = Math.abs(cells[k]!.y - cells[k - 1]!.y);
        expect(Math.max(dx, dy)).toBe(1);
      }
      // mapa bez faktů tempem výprav – CARAVAN_MAP_MILLI_DAYS, ne den
      expect(plan!.milliDays).toBe(CARAVAN_MAP_MILLI_DAYS * cells.length);
      expect(plan!.tollCoins).toBe(0);
      // cena dne 1 v mincích = dny cesty (mapa tempem výprav, ne den)
      expect(plan!.cost).toBeCloseTo((CARAVAN_MAP_MILLI_DAYS * cells.length) / 1000, 9);
    }
  });

  it('nejlevnější – objet kteroukoli vnitřní mapu cesty není levnější', () => {
    const { plan, fromGate, toGate } = route(1, 0);
    // mapy mezi kusy bran bez vnitřního uzlu výstupní – zakázaná mapa na kusu brány (i jejím
    // vnitřním uzlu) by otevřela objížďku sousední branou
    const inner = { ...plan, legs: plan.legs.slice(1, -1) };
    const cells = caravanPlanCells(1, inner).slice(0, -1);
    expect(cells.length).toBeGreaterThan(10);
    for (const cell of cells) {
      const other = planCaravanRoute(caravanView(1), { kind: 'gate', gate: fromGate }, toGate, {
        cell,
        turnBack: false,
      });
      if (other !== null) expect(other.cost).toBeGreaterThanOrEqual(plan.cost);
    }
  });

  it('výsledek nezávisí na pořadí dotazů', () => {
    const forward = [0, 1, 2, 3].map((i) => route(2, i).plan);
    const backward = [3, 2, 1, 0].map((i) => route(2, i).plan).reverse();
    expect(backward).toEqual(forward);
  });

  it('cíl mimo brány a bod mimo graf nemají cestu', () => {
    const n = caravanGraph(1).gates.length;
    expect(planCaravanRoute(caravanView(1), { kind: 'gate', gate: 0 }, n)).toBeNull();
    expect(planCaravanRoute(caravanView(1), { kind: 'gate', gate: n }, 0)).toBeNull();
    const far = {
      kind: 'trail',
      block: { x: 40, y: 40 },
      dir: 'E',
      index: 1,
      forward: true,
    } as const;
    expect(planCaravanRoute(caravanView(1), far, 0)).toBeNull();
  });
});

describe('planCaravanRoute – vozová cesta (milliDays)', () => {
  it('rychlejší mapy (590) zkrátí cestu a volba trasy je použije', () => {
    const { plan, fromGate, toGate } = route(1, 1);
    const base = planKeys(1, plan);
    let checked = 0;
    for (const stop of middleStops(1, plan)) {
      const other = planCaravanRoute(caravanView(1), { kind: 'gate', gate: fromGate }, toGate, {
        cell: stop.cell,
        turnBack: false,
      });
      if (other === null) continue;
      const otherCells = caravanPlanCells(1, other);
      const fresh = otherCells.filter((c) => !base.has(key(c)));
      // vozovou cestu dostane jen jiná cesta; má-li být levnější, musí ušetřit dost dní
      if (
        0.59 * fresh.length + (otherCells.length - fresh.length) >=
        plan.milliDays / CARAVAN_MAP_MILLI_DAYS
      )
        continue;
      const fast = new Map(fresh.map((c) => [key(c), facts(590)]));
      const view = caravanView(1, { facts: fast });
      const best = planCaravanRoute(view, { kind: 'gate', gate: fromGate }, toGate)!;
      const bestCells = caravanPlanCells(1, best);
      expect(bestCells.some((c) => fast.has(key(c)))).toBe(true);
      // mapa bez faktů tempem výprav, mapa s fakty si nese vlastní milliDays
      expect(best.milliDays).toBe(
        bestCells.reduce((sum, c) => sum + (fast.has(key(c)) ? 590 : CARAVAN_MAP_MILLI_DAYS), 0),
      );
      expect(best.milliDays).toBeLessThan(plan.milliDays);
      checked++;
      break;
    }
    expect(checked).toBe(1);
  });
});

describe('planCaravanRoute – mýto na bráně', () => {
  it('drahé mýto vstupní brány – sousední branou, cesta za hranicí mapsToNext dní', () => {
    let checked = 0;
    for (const seed of SEEDS) {
      const gates = borderGates(seed);
      const n = gates.length;
      for (const d of caravanDepartures(seed, YEAR).slice(0, 10)) {
        const tolls = new Map([[key(gates[d.fromGate]!.cell), 1_000_000]]);
        const view = caravanView(seed, { tolls });
        const plan = planCaravanRoute(view, { kind: 'gate', gate: d.fromGate }, d.toGate);
        if (plan === null) continue;
        const first = plan.legs[0]!;
        expect(first.kind).toBe('outside');
        if (first.kind !== 'outside') continue;
        expect(first.fromGate).toBe(d.fromGate);
        const step = (first.toGate - first.fromGate + n) % n;
        expect([1, n - 1]).toContain(step);
        const outside =
          step === 1 ? gates[d.fromGate]!.mapsToNext : gates[first.toGate]!.mapsToNext;
        // za hranicí mapsToNext × CARAVAN_MAP_MILLI_DAYS
        expect(plan.milliDays).toBe(
          CARAVAN_MAP_MILLI_DAYS * (caravanPlanCells(seed, plan).length + outside),
        );
        expect(plan.tollCoins).toBe(0);
        // za hranicí jen na začátku (a nejvýš na konci), vždy k sousední bráně
        expect(plan.legs.slice(1, -1).every((leg) => leg.kind === 'trail')).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('drahé mýto výstupní brány – vyjede sousední a za hranicí dojede k ní', () => {
    let checked = 0;
    for (const seed of SEEDS) {
      const gates = borderGates(seed);
      const n = gates.length;
      for (const d of caravanDepartures(seed, YEAR).slice(0, 10)) {
        const tolls = new Map([[key(gates[d.toGate]!.cell), 1_000_000]]);
        const plan = planCaravanRoute(
          caravanView(seed, { tolls }),
          { kind: 'gate', gate: d.fromGate },
          d.toGate,
        );
        if (plan === null) continue;
        const last = plan.legs.at(-1)!;
        expect(last.kind).toBe('outside');
        if (last.kind !== 'outside') continue;
        expect(last.toGate).toBe(d.toGate);
        expect([1, n - 1]).toContain((last.toGate - last.fromGate + n) % n);
        expect(plan.legs.slice(0, -1).every((leg) => leg.kind === 'trail')).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('mýto na bráně i obou sousedních – nikdy dál za hranicí', () => {
    const seed = 1;
    const gates = borderGates(seed);
    const n = gates.length;
    for (const d of caravanDepartures(seed, YEAR).slice(0, 10)) {
      const near = [d.fromGate, (d.fromGate + 1) % n, (d.fromGate - 1 + n) % n];
      const tolls = new Map(near.map((g) => [key(gates[g]!.cell), 1_000_000]));
      const plan = planCaravanRoute(
        caravanView(seed, { tolls }),
        { kind: 'gate', gate: d.fromGate },
        d.toGate,
      );
      expect(plan).not.toBeNull();
      const outside = plan!.legs.filter((leg) => leg.kind === 'outside');
      expect(outside.length).toBeLessThanOrEqual(2);
      for (const leg of outside) {
        if (leg.kind !== 'outside') continue;
        expect([1, n - 1]).toContain((leg.toGate - leg.fromGate + n) % n);
      }
      expect(plan!.tollCoins).toBe(1_000_000);
    }
  });

  it('bez mýta za hranicí nejede, i když by sousední branou bylo blíž', () => {
    for (const seed of SEEDS) {
      for (const d of caravanDepartures(seed, YEAR)) {
        const plan = planCaravanRoute(
          caravanView(seed),
          { kind: 'gate', gate: d.fromGate },
          d.toGate,
        );
        expect(plan!.legs.some((leg) => leg.kind === 'outside')).toBe(false);
      }
    }
  });
});

describe('planCaravanRoute – otočení uprostřed spojení', () => {
  it('cesta zpět k uzlu je v ceně a zakázaná mapa se objede', () => {
    const { plan, toGate } = route(3, 0);
    const stop = middleStops(3, plan)[0]!;
    const back = planCaravanRoute(caravanView(3), stop.at, toGate, {
      cell: stop.cell,
      turnBack: true,
    })!;
    expect(back).not.toBeNull();
    const path = trailPath(3, { block: stop.at.block, dir: stop.at.dir })!;
    // zpět přes mapu, na které stojí, až k uzlu, odkud přijela
    expect(back.legs[0]).toEqual({
      kind: 'trail',
      block: stop.at.block,
      dir: stop.at.dir,
      from: stop.at.index,
      to: stop.at.forward ? 0 : path.length - 1,
    });
    expect(key(caravanPointCell(3, stop.at)!)).toBe(key(stop.cell));
    const cells = caravanPlanCells(3, back);
    expect(key(cells[0]!)).toBe(key(path[stop.at.index + (stop.at.forward ? -1 : 1)]!));
    expect(cells.some((c) => key(c) === key(stop.cell))).toBe(false);
    expect(cells.some((c) => key(c) === key(stop.backNode))).toBe(true);
    // mapa bez faktů tempem výprav – CARAVAN_MAP_MILLI_DAYS, ne den
    expect(back.milliDays).toBe(CARAVAN_MAP_MILLI_DAYS * cells.length);
  });
});
