import { describe, expect, it } from 'vitest';
import { PIER, pierMooring } from '@bohemia/game';
import {
  PIER_BEAMS_FROM,
  PIER_DECK_ABOVE_WATER_M,
  PIER_DECK_FROM,
  PIER_POST_PAIRS,
  pierGeometry,
  pierStage,
  piersKey,
} from '../pier-layout';

// Molo ve scéně (boats.md – Molo): paluba nad hladinou, kůly pod hladinu, fáze podle průběhu.

const POSITION = { x: 10, z: 20, rotation: 0.6 };
const WATER_Y = 2;
// břeh se svažuje k vodě: u pevného konce 3 m, ve vodě dno 0 m
const bank = (x: number, z: number): number =>
  Math.max(0, 3 - Math.hypot(x - POSITION.x, z - POSITION.z) * 0.5);
const pier = (progress: number, extra = {}) => ({
  id: 1,
  position: POSITION,
  built: progress >= 1,
  progress,
  ...extra,
});
const water = (): number => WATER_Y;

/** Nejvyšší a nejnižší výška vrcholů sítě. */
function ys(positions: readonly number[]): { min: number; max: number } {
  const values = positions.filter((_, i) => i % 3 === 1);
  return { min: Math.min(...values), max: Math.max(...values) };
}

describe('molo ve scéně', () => {
  it('fáze stavby: kůly, pak nosníky, pak paluba; hotové má vše', () => {
    expect(pierStage(pier(0))).toEqual({ posts: true, beams: false, deck: false });
    expect(pierStage(pier(PIER_BEAMS_FROM))).toEqual({ posts: true, beams: true, deck: false });
    expect(pierStage(pier(PIER_DECK_FROM))).toEqual({ posts: true, beams: true, deck: true });
    expect(pierStage(pier(1))).toEqual({ posts: true, beams: true, deck: true });
  });

  it('paluba leží 0,45 m nad hladinou a kůly sahají pod hladinu', () => {
    const built = pierGeometry([pier(1)], bank, water);
    const { min, max } = ys(built.positions);
    // paluba (horní plocha) + kůly o 0,3 m nad palubu
    expect(max).toBeCloseTo(WATER_Y + PIER_DECK_ABOVE_WATER_M + 0.3, 5);
    expect(min).toBeLessThan(WATER_Y);
    // nejvyšší vrchol paluby: půl výšky prkna nad středem
    const deckTop = WATER_Y + PIER_DECK_ABOVE_WATER_M + 0.07;
    expect(
      built.positions.some((_, i) => i % 3 === 1 && Math.abs(built.positions[i]! - deckTop) < 1e-6),
    ).toBe(true);
  });

  it('paluba končí na špici mola ve vodě a nepřesahuje půdorys', () => {
    const built = pierGeometry([pier(1)], bank, water);
    const tip = pierMooring(POSITION);
    const along = (x: number, z: number): number =>
      (x - POSITION.x) * Math.sin(POSITION.rotation) +
      (z - POSITION.z) * Math.cos(POSITION.rotation);
    let maxAlong = -Infinity;
    for (let i = 0; i < built.positions.length; i += 3) {
      maxAlong = Math.max(maxAlong, along(built.positions[i]!, built.positions[i + 2]!));
    }
    expect(maxAlong).toBeCloseTo(along(tip.x, tip.z), 5);
    expect(maxAlong).toBeLessThanOrEqual(PIER.lengthM + 1e-6);
  });

  it('počet kůlů a vrcholů roste s fázemi, rozestavěné má jen kůly bez palubních prken', () => {
    const posts = pierGeometry([pier(0)], bank, water);
    const beams = pierGeometry([pier(PIER_BEAMS_FROM)], bank, water);
    const full = pierGeometry([pier(1)], bank, water);
    // 4 páry kůlů po 6 stěnách (2 vrcholy) + střed
    expect(posts.positions.length / 3).toBe(PIER_POST_PAIRS * 2 * (6 * 2 + 1));
    expect(beams.positions.length).toBeGreaterThan(posts.positions.length);
    expect(full.positions.length).toBeGreaterThan(posts.positions.length);
    // bez nosníků a palubních prken je nejvýš kůl
    expect(ys(posts.positions).max).toBeCloseTo(WATER_Y + PIER_DECK_ABOVE_WATER_M + 0.3, 5);
  });

  it('klíč se mění jen s tím, co je vidět', () => {
    const a = piersKey([pier(0.05)]);
    expect(piersKey([pier(0.1)])).toBe(a);
    expect(piersKey([pier(PIER_BEAMS_FROM + 0.01)])).not.toBe(a);
    expect(piersKey([pier(PIER_DECK_FROM)])).not.toBe(piersKey([pier(PIER_BEAMS_FROM)]));
    expect(piersKey([pier(1, { demolition: 0.2 })])).not.toBe(piersKey([pier(1)]));
  });
});
