import { describe, expect, it, vi } from 'vitest';
import type { GridCell } from '../../../village/people/world-grid';
import { WORLD_BORDER } from '../../rules-world';
import {
  borderGates,
  createSkeletonCache,
  insideWorld,
  isBorderGate,
  seatSlot,
  SKELETON,
  skeletonSlice,
  type TrailConnection,
  trailEdgeExists,
  trailPath,
} from '..';

// Hranice světa a brány (world-skeleton.md – Hranice světa; Martin 4. 12. 2026: „Zatím a“) –
// čisté funkce seedu světa a souřadnic nad grafem kostry.

const SEEDS = [1, 2, 3, 500_001] as const;
const R = WORLD_BORDER.radiusMaps;

const same = (a: GridCell, b: GridCell): boolean => a.x === b.x && a.y === b.y;
const key = (c: TrailConnection): string => `${c.block.x},${c.block.y},${c.dir}`;

/** Spojení stezek, která mohou mít uzel uvnitř hranice (i o blok dál). */
function connectionsAround(worldSeed: number): TrailConnection[] {
  const reach = Math.ceil(R / SKELETON.trail.block) + 2;
  const out: TrailConnection[] = [];
  for (let x = -reach; x <= reach; x++) {
    for (let y = -reach; y <= reach; y++) {
      for (const dir of ['E', 'N'] as const) {
        if (trailEdgeExists(worldSeed, { x, y }, dir)) out.push({ block: { x, y }, dir });
      }
    }
  }
  return out;
}

/** Obvod – políčka uvnitř se sousedem venku. */
function perimeter(): number {
  let n = 0;
  for (let x = -R; x <= R; x++) {
    for (let y = -R; y <= R; y++) {
      if (!insideWorld({ x, y })) continue;
      const near = [
        { x: x + 1, y },
        { x: x - 1, y },
        { x, y: y + 1 },
        { x, y: y - 1 },
      ];
      if (near.some((c) => !insideWorld(c))) n++;
    }
  }
  return n;
}

/** Cesta spojení od vnitřního uzlu brány. */
function pathFromInner(
  worldSeed: number,
  connection: TrailConnection,
  inner: GridCell,
): GridCell[] {
  const path = trailPath(worldSeed, connection)!;
  return same(path[0]!, inner) ? path : [...path].reverse();
}

describe('insideWorld', () => {
  it('kruh x² + y² ≤ R² celočíselně', () => {
    expect(R).toBe(100);
    for (const c of [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 0, y: -100 },
      { x: 70, y: 70 },
      { x: -60, y: 80 },
    ]) {
      expect(insideWorld(c)).toBe(true);
    }
    for (const c of [
      { x: 100, y: 1 },
      { x: 71, y: 71 },
      { x: -101, y: 0 },
      { x: 0, y: 1000 },
    ]) {
      expect(insideWorld(c)).toBe(false);
    }
    expect(insideWorld({ x: 3, y: 4 }, 5)).toBe(true);
    expect(insideWorld({ x: 4, y: 4 }, 5)).toBe(false);
  });
});

describe('borderGates', () => {
  it('brána na každém spojení s jedním uzlem uvnitř – přechod uvnitř, další políčko venku', () => {
    for (const seed of SEEDS) {
      const gates = borderGates(seed);
      // Martin čekal ≈ 30 bran (měření 4. 12. 2026: 25–32)
      expect(gates.length).toBeGreaterThanOrEqual(20);
      expect(gates.length).toBeLessThanOrEqual(40);
      const byConnection = new Map(gates.map((g) => [key(g.connection), g]));
      expect(byConnection.size).toBe(gates.length);
      for (const connection of connectionsAround(seed)) {
        const path = trailPath(seed, connection)!;
        const first = insideWorld(path[0]!);
        const last = insideWorld(path[path.length - 1]!);
        const gate = byConnection.get(key(connection));
        if (first === last) {
          expect(gate).toBeUndefined();
          continue;
        }
        expect(gate).toBeDefined();
        const fromInner = pathFromInner(seed, connection, gate!.inner);
        expect(insideWorld(gate!.inner)).toBe(true);
        expect(insideWorld(fromInner[fromInner.length - 1]!)).toBe(false);
        const cross = fromInner.findIndex((c) => same(c, gate!.crossing));
        expect(cross).toBeGreaterThanOrEqual(0);
        // od vnitřního uzlu až po přechod uvnitř, další políčko spojení směrem ven venku
        expect(fromInner.slice(0, cross + 1).every((c) => insideWorld(c))).toBe(true);
        expect(insideWorld(fromInner[cross + 1]!)).toBe(false);
        const at = fromInner.findIndex((c) => same(c, gate!.cell));
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThanOrEqual(cross);
        expect(isBorderGate(seed, gate!.cell)).toBe(true);
      }
    }
  });

  it('brána na mapě s řekou se posune dovnitř na první průchod (jen stezka), jinak zůstane', () => {
    let shifted = 0;
    let stayed = 0;
    for (const seed of SEEDS) {
      const cache = createSkeletonCache(seed);
      const passage = (c: GridCell): boolean => seatSlot(skeletonSlice(seed, c, cache)) === 'trail';
      for (const gate of borderGates(seed)) {
        const fromInner = pathFromInner(seed, gate.connection, gate.inner);
        const cross = fromInner.findIndex((c) => same(c, gate.crossing));
        const at = fromInner.findIndex((c) => same(c, gate.cell));
        const river = (skeletonSlice(seed, gate.crossing, cache)?.rivers.length ?? 0) > 0;
        if (!river) {
          expect(at).toBe(cross);
          continue;
        }
        const between = fromInner.slice(0, cross).filter(passage);
        if (between.length === 0) {
          expect(at).toBe(cross);
          stayed++;
          continue;
        }
        expect(at).toBeLessThan(cross);
        expect(passage(gate.cell)).toBe(true);
        expect(fromInner.slice(at + 1, cross).some(passage)).toBe(false);
        shifted++;
      }
    }
    // měření 4. 12. 2026 na seedech 1, 2, 3, 500 001: posunutých 10, bez průchodu 4
    expect(shifted).toBeGreaterThan(0);
    expect(stayed).toBeGreaterThan(0);
  });

  it('vnitřní spojení, které hranici přejde jen ohybem, bránu nemá', () => {
    let bent = 0;
    for (const seed of [500_001, 4242]) {
      const gated = new Set(borderGates(seed).map((g) => key(g.connection)));
      for (const connection of connectionsAround(seed)) {
        const path = trailPath(seed, connection)!;
        const ends = insideWorld(path[0]!) && insideWorld(path[path.length - 1]!);
        if (!ends || path.every((c) => insideWorld(c))) continue;
        bent++;
        expect(gated.has(key(connection))).toBe(false);
        for (const c of path) if (!insideWorld(c)) expect(isBorderGate(seed, c)).toBe(false);
      }
    }
    // měření 4. 12. 2026: seed 500 001 jedno spojení (1 mapa venku), seed 4242 jedno (5 map)
    expect(bent).toBeGreaterThan(0);
  });

  it('pořadí kolem hranice proti směru hodin, mapy k další bráně dají obvod', () => {
    const around = perimeter();
    for (const seed of SEEDS) {
      const gates = borderGates(seed);
      let previous = -Infinity;
      let sum = 0;
      gates.forEach((g, i) => {
        expect(g.index).toBe(i);
        expect(g.mapsToNext).toBeGreaterThanOrEqual(0);
        sum += g.mapsToNext;
        // úhel přechodu od východu proti směru hodin (jen v testu – hra počítá celočíselně)
        const angle = Math.atan2(g.crossing.y, g.crossing.x);
        const turn = angle < 0 ? angle + 2 * Math.PI : angle;
        expect(turn).toBeGreaterThanOrEqual(previous);
        previous = turn;
      });
      expect(sum).toBe(around);
    }
  });

  it('výsledek nezávisí na pořadí dotazů (čerstvý modul, jiné pořadí seedů)', async () => {
    const expected = JSON.stringify(SEEDS.map((s) => borderGates(s)));
    vi.resetModules();
    const fresh = await import('../border');
    const gateCell = borderGates(SEEDS[1])[0]!.cell;
    expect(fresh.isBorderGate(SEEDS[1], gateCell)).toBe(true);
    for (const seed of [...SEEDS].reverse()) fresh.borderGates(seed);
    expect(JSON.stringify(SEEDS.map((s) => fresh.borderGates(s)))).toBe(expected);
    expect(Object.isFrozen(fresh.borderGates(SEEDS[0]))).toBe(true);
  });

  it('mimo bránu isBorderGate ne – střed, políčko venku, vnitřní uzel brány', () => {
    const seed = SEEDS[3];
    expect(isBorderGate(seed, { x: 0, y: 0 })).toBe(false);
    expect(isBorderGate(seed, { x: 150, y: 0 })).toBe(false);
    const gates = borderGates(seed);
    const gate = gates.find((g) => !gates.some((h) => same(h.cell, g.inner)))!;
    expect(isBorderGate(seed, gate.inner)).toBe(false);
  });
});
