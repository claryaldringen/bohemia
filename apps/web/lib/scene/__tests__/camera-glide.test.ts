import { describe, expect, it } from 'vitest';
import { FOCUS_GLIDE_S, glidePoint, startGlide } from '../camera-glide';

describe('glidePoint – krátký přesun pohledu na cíl (jako skok kamery v 0 A.D.)', () => {
  const glide = startGlide({ x: 0, z: 0 }, { x: 100, z: -50 }, FOCUS_GLIDE_S);

  it('začíná na místě pohledu a za FOCUS_GLIDE_S je v cíli', () => {
    expect(glidePoint(glide, 0)).toEqual({ x: 0, z: 0, done: false });
    expect(glidePoint(glide, FOCUS_GLIDE_S)).toEqual({ x: 100, z: -50, done: true });
    expect(glidePoint(glide, FOCUS_GLIDE_S * 3)).toEqual({ x: 100, z: -50, done: true });
  });

  it('jede jedním směrem a ke konci zpomaluje', () => {
    const quarter = glidePoint(glide, FOCUS_GLIDE_S / 4);
    const half = glidePoint(glide, FOCUS_GLIDE_S / 2);
    const late = glidePoint(glide, (FOCUS_GLIDE_S * 3) / 4);
    expect(quarter.x).toBeGreaterThan(25);
    expect(half.x).toBeGreaterThan(quarter.x);
    expect(late.x).toBeGreaterThan(half.x);
    expect(late.x - half.x).toBeLessThan(half.x - quarter.x);
    expect(half.z / half.x).toBeCloseTo(-0.5);
  });

  it('krátký přesun bez délky (omezený pohyb) je hned v cíli', () => {
    expect(glidePoint(startGlide({ x: 0, z: 0 }, { x: 5, z: 5 }, 0), 0)).toEqual({
      x: 5,
      z: 5,
      done: true,
    });
  });
});
