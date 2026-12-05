import { describe, expect, it } from 'vitest';
import type { SceneJourney } from '../journey-riders';
import {
  barrierInstances,
  barriersKey,
  patrolBarriers,
  PATROL_BARRIER,
  type PatrolBarrier,
} from '../patrol-barrier';

// Závora hlídky ve scéně (patrols.md – Co hráč vidí; plán 2026-12-05-patrols – Úloha 9).

/** Stojící hlouček hlídky v `pos` s muži `men` (true = na koni). */
function guard(pos: { x: number; z: number }, men: boolean[] = [false]): SceneJourney {
  return {
    journeyId: 'j1:0',
    own: true,
    leader: '',
    house: '',
    tick: 10,
    pos,
    goal: null,
    men: men.map((mounted, i) => ({
      key: String(i),
      personId: i,
      lord: false,
      mounted,
      wounded: false,
      look: 'man',
      led: false,
    })),
    arrived: true,
    phase: 'out',
    waitDaysLeft: null,
    home: null,
  };
}

/** Na setiny, −0 jako 0. */
const r2 = (v: number): number => Math.round(v * 100) / 100 + 0;
const near = (b: PatrolBarrier): number[] => [r2(b.pos.x), r2(b.pos.z)];

describe('patrolBarriers', () => {
  const lone = guard({ x: 0, z: 0 });
  const north = { x: 0, z: 100 };

  it('dovnitř – závora na straně od cíle, ven – na straně k cíli; napříč směrem k cíli', () => {
    const inward = patrolBarriers(lone, { target: north, inward: true, outward: false });
    const outward = patrolBarriers(lone, { target: north, inward: false, outward: true });
    // osamělý pěší stojí přesně v bodě hloučku
    const d = PATROL_BARRIER.clearM;
    expect(inward.map(near)).toEqual([[0, -d]]);
    expect(outward.map(near)).toEqual([[0, d]]);
    // osa +Z závory míří k cíli (sever – natočení 0), břevno leží napříč (osa X)
    expect(inward[0]!.facing).toBeCloseTo(0);
    const east = patrolBarriers(lone, { target: { x: 50, z: 0 }, inward: true, outward: true });
    expect(east.map((b) => b.facing)).toEqual([Math.PI / 2, Math.PI / 2]);
    expect(east.map(near)).toEqual([
      [-d, 0],
      [d, 0],
    ]);
  });

  it('hloučku s jezdci odstoupí dál; bez blokovaného směru nic', () => {
    const spot = { target: north, inward: true, outward: false };
    const riders = patrolBarriers(guard({ x: 0, z: 0 }, [true, true, false]), spot)[0]!;
    expect(-riders.pos.z).toBeGreaterThan(PATROL_BARRIER.clearM + PATROL_BARRIER.horseM);
    expect(patrolBarriers(lone, { target: north, inward: false, outward: false })).toEqual([]);
    // hlídka přesně na cíli – směr k severu, závora pořád stojí
    expect(patrolBarriers(lone, { target: { x: 0, z: 0 }, inward: true, outward: false })).toEqual([
      { pos: { x: 0, z: -PATROL_BARRIER.clearM }, facing: 0 },
    ]);
  });
});

describe('barrierInstances', () => {
  it('dva kůly přes cestu a břevno vodorovně nad vyšším kůlem; klíč se mění s polohou', () => {
    const barrier: PatrolBarrier = { pos: { x: 10, z: 0 }, facing: 0 };
    // svah stoupá k východu (+x) – kůl na východě stojí výš
    const { posts, beams } = barrierInstances([barrier], (x) => x * 0.1);
    const half = PATROL_BARRIER.postGapM / 2;
    expect(posts.map((p) => [r2(p.x), r2(p.z)])).toEqual([
      [r2(10 - half), 0],
      [r2(10 + half), 0],
    ]);
    const beamY = (10 + half) * 0.1 + PATROL_BARRIER.beamM;
    expect(beams).toHaveLength(1);
    expect(beams[0]!.y).toBeCloseTo(beamY);
    // oba kůly končí stejně vysoko nad břevnem – nižší je delší
    for (const p of posts) expect(p.y + p.scaleY!).toBeCloseTo(beamY + PATROL_BARRIER.postAboveM);
    expect(posts[0]!.scaleY!).toBeGreaterThan(posts[1]!.scaleY!);
    expect(barriersKey([barrier])).toBe(barriersKey([{ ...barrier }]));
    expect(barriersKey([barrier])).not.toBe(barriersKey([{ ...barrier, facing: 1 }]));
    expect(barriersKey([])).toBe('');
  });
});
