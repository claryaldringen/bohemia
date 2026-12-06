import { describe, expect, it } from 'vitest';
import type { NetworkRoad, RoadAttach } from '../last-legs';
import { networkFrom, networkRoute, walkAt } from '../network-walk';
import { roadPieceCost, walkGraph } from '../walking';

// Chůze po síti (building-paths.md – Chůze po síti, pravidla 6 a 7): od dveří po grafu os živých
// cest k napojení cíle – vzdálenost po síti do bodu napojení, i uprostřed úseku.

/** Cesta po ose x z (0, 0) přes `xs` – body osy. */
function road(
  id: number,
  xs: readonly number[],
  grade: NetworkRoad['grade'] = 'trodden',
): NetworkRoad {
  return { id, points: xs.map((x) => ({ x, z: 0 })), grade };
}

/** Napojení na cestu `r` ve vzdálenosti `along` od začátku osy (osa po x). */
function attach(r: NetworkRoad, along: number): RoadAttach {
  return { roadId: r.id, along, x: r.points[0]!.x + along, z: 0 };
}

/** Vzdálenost po síti z napojení `starts` do `to` na cestách `roads`. */
function walk(
  roads: readonly NetworkRoad[],
  starts: readonly RoadAttach[],
  to: RoadAttach,
): number {
  const graph = walkGraph([], { roads });
  return walkAt(graph, networkFrom(graph, starts, roads), to, roads);
}

describe('networkFrom a walkAt – chůze po síti od dveří', () => {
  it('síť od dveří – dvoje dveře, vzdálenost od bližších', () => {
    const r = road(4, [0, 50, 100]);
    const doors = [attach(r, 10), attach(r, 90)];
    // od dveří na 90 m (týž úsek osy) – 30 m po cestě, od dveří na 10 m by to bylo 50 m
    expect(walk([r], doors, attach(r, 60))).toBeCloseTo(roadPieceCost(r, 60, 90), 2);
    expect(walk([r], doors, attach(r, 40))).toBeCloseTo(roadPieceCost(r, 10, 40), 2);
    expect(walk([r], [attach(r, 10)], attach(r, 60))).toBeCloseTo(roadPieceCost(r, 10, 60), 2);
    // dveře přes rozcestí na jiné cestě – po síti přes sdílený bod
    const side = road(9, [100, 140]);
    expect(walk([r, side], [attach(side, 20)], attach(r, 60))).toBeCloseTo(
      roadPieceCost(side, 0, 20) + roadPieceCost(r, 60, 100),
      2,
    );
    // bez dveří na síti nikam
    expect(walk([r], [], attach(r, 60))).toBe(Infinity);
  });

  it('napojení uprostřed úseku – po ose, ne k uzlu', () => {
    const r = road(1, [0, 100]);
    expect(walk([r], [attach(r, 0)], attach(r, 30))).toBeCloseTo(roadPieceCost(r, 0, 30), 2);
    // dveře i cíl uprostřed téhož úseku – rovnou po ose mezi nimi
    expect(walk([r], [attach(r, 40)], attach(r, 60))).toBeCloseTo(roadPieceCost(r, 40, 60), 2);
    expect(walk([r], [attach(r, 60)], attach(r, 40))).toBeCloseTo(roadPieceCost(r, 40, 60), 2);
    expect(walk([r], [attach(r, 30)], attach(r, 30))).toBe(0);
    // výsledek nezávisí na pořadí cest v seznamu
    const other = road(2, [100, 200]);
    expect(walk([other, r], [attach(r, 40)], attach(other, 50))).toBe(
      walk([r, other], [attach(r, 40)], attach(other, 50)),
    );
  });

  it('upravená cesta je rychlejší než vyšlapaná (roadPieceCost)', () => {
    const trodden = road(1, [0, 100]);
    const improved = road(1, [0, 100], 'improved');
    const slow = walk([trodden], [attach(trodden, 0)], attach(trodden, 80));
    const fast = walk([improved], [attach(improved, 0)], attach(improved, 80));
    expect(fast).toBeLessThan(slow);
    expect(fast).toBeCloseTo(roadPieceCost(improved, 0, 80), 2);
    expect(slow).toBeCloseTo(roadPieceCost(trodden, 0, 80), 2);
  });
});

describe('networkRoute – trasa po síti pro postavy ve scéně', () => {
  it('body po ose od napojení dveří k napojení cíle, cena jako walkAt', () => {
    const r = road(4, [0, 50, 100]);
    // odbočka na sever z konce cesty (sdílený bod – rozcestí)
    const side: NetworkRoad = {
      id: 9,
      points: [
        { x: 100, z: 0 },
        { x: 100, z: 40 },
      ],
      grade: 'trodden',
    };
    const roads = [r, side];
    const graph = walkGraph([], { roads });
    const from = attach(r, 20);
    const to: RoadAttach = { roadId: 9, along: 30, x: 100, z: 30 };
    const found = networkRoute(graph, roads, from, to)!;
    expect(found.points.map((p) => [p.x, p.z])).toEqual([
      [20, 0],
      [50, 0],
      [100, 0],
      [100, 30],
    ]);
    expect(found.costs).toHaveLength(3);
    const total = found.costs.reduce((s, c) => s + c, 0);
    expect(total).toBeCloseTo(found.cost, 9);
    expect(found.cost).toBe(walkAt(graph, networkFrom(graph, [from], roads), to, roads));
    // obráceně táž cena
    expect(networkRoute(graph, roads, to, from)!.cost).toBeCloseTo(found.cost, 9);
  });

  it('dveře i cíl v témž úseku – rovnou po ose; nedosažitelné null', () => {
    const r = road(1, [0, 100]);
    const graph = walkGraph([], { roads: [r] });
    const found = networkRoute(graph, [r], attach(r, 60), attach(r, 40))!;
    expect(found.points.map((p) => p.x)).toEqual([60, 40]);
    expect(found.cost).toBeCloseTo(roadPieceCost(r, 40, 60), 2);
    const far = road(2, [500, 600]);
    const both = walkGraph([], { roads: [r, far] });
    expect(networkRoute(both, [r, far], attach(r, 10), attach(far, 50))).toBeNull();
  });
});
