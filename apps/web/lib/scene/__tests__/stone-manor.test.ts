import {
  DWELLING_FOOTPRINT_M,
  churchLocalToWorld,
  rectangleCorners,
  stoneManorParts,
  wallThickness,
} from '@bohemia/game';
import { describe, expect, it } from 'vitest';
import { dwellingModelKey, stoneManorWorldParts } from '../stone-manor';

type Pt = readonly [number, number];
const sortPts = (pts: readonly Pt[]): Pt[] =>
  [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((p): Pt => [p[0], p[1]]);

/** Vnější rohy zdí kamenného dvorce ve světě (části mají vnitřní míry, zdi jsou vně). */
function outerCornersWorld(w: ReturnType<typeof stoneManorWorldParts>): Pt[] {
  const part = w.parts[0]!;
  if (part.shape.kind !== 'rect') throw new Error('čekám obdélník');
  const t = wallThickness(part.height);
  const hx = part.shape.length / 2 + t;
  const hz = part.shape.width / 2 + t;
  return [
    [-hx, -hz],
    [hx, -hz],
    [hx, hz],
    [-hx, hz],
  ].map(([x, z]) => {
    const p = churchLocalToWorld(w.position, x!, z!);
    return [p.x, p.z] as const;
  });
}

describe('klíč modelu obydlí', () => {
  it('kámen, rychta jen u srubového dvorce, jinak typ', () => {
    expect(dwellingModelKey({ type: 'dvorec-srub', look: 'stone' })).toBe('stone');
    expect(dwellingModelKey({ type: 'dvorec-srub', look: 'rychta' })).toBe('rychta');
    expect(dwellingModelKey({ type: 'dvorec', look: 'rychta' })).toBe('dvorec');
    expect(dwellingModelKey({ type: 'zemnice' })).toBe('zemnice');
  });
});

describe('kamenný dvorec ve světě', () => {
  it('obrys sedí na obrysu srubového dvorce (i natočený)', () => {
    for (const rotation of [0, Math.PI / 2, 1]) {
      const pos = { x: 10, z: -5, rotation };
      const { width, depth } = DWELLING_FOOTPRINT_M['dvorec-srub'];
      const expected = rectangleCorners(pos.x, pos.z, width, depth, rotation);
      const got = sortPts(outerCornersWorld(stoneManorWorldParts(pos)));
      sortPts(expected).forEach((e, i) => {
        expect(got[i]![0]).toBeCloseTo(e[0], 6);
        expect(got[i]![1]).toBeCloseTo(e[1], 6);
      });
    }
  });

  it('vchod (západní konec lodi) je tam, kde má srubový dvorec vchod (+z modelu)', () => {
    const pos = { x: 3, z: 8, rotation: 0.7 };
    const { depth } = DWELLING_FOOTPRINT_M['dvorec-srub'];
    const w = stoneManorWorldParts(pos);
    const door = churchLocalToWorld(w.position, -depth / 2, 0);
    // model obydlí: (lx, lz) → (x + lx·cos + lz·sin, z − lx·sin + lz·cos), vchod v lz = +depth/2
    expect(door.x).toBeCloseTo(pos.x + (depth / 2) * Math.sin(pos.rotation), 6);
    expect(door.z).toBeCloseTo(pos.z + (depth / 2) * Math.cos(pos.rotation), 6);
  });

  it('části jsou části kamenného dvorce z jádra', () => {
    expect(stoneManorWorldParts({ x: 0, z: 0, rotation: 0 }).parts).toEqual(stoneManorParts());
  });
});
