import { describe, expect, it } from 'vitest';
import { generateLandscapeAttempt } from '../../generate';
import {
  CURRENT_LAYER_VERSIONS,
  type Landscape,
  type LayerVersions,
  type StreamPoint,
} from '../../types';
import { tileCenterWorld } from '../../world';
import { skeletonFeaturesOf } from '../features';
import type { SkeletonSlice } from '../types';
import { SKELETON_BAND_CASES } from './skeleton-band';

// Brod stezky (landscape.md – Brod na každé mapě s potokem, Brod stezky): kde stezka kostry
// přejde potok mapy, je brod – mělčina osy. Jinak vede vyšlapaná cesta stezky po dně koryta
// hlubokého 1 m a karavana kupců ve scéně zmizí pod hladinou (Cestice, Martin 7. 12. 2026).

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };

/** Mapa Cestic ve vývojovém světě (rod Krok) – stezka E–W, potok mezi východem a vsí. */
const CESTICE: { seed: number; slice: SkeletonSlice } = {
  seed: 1027367378,
  slice: {
    world: 1,
    rivers: [],
    trails: [
      { side: 'E', at: 84 },
      { side: 'W', at: 69 },
    ],
  },
};

type P = { x: number; z: number };

/** Parametr t na úsečce a–b, kde ji protne úsečka c–d; neprotne-li, null. */
function crossAt(a: P, b: P, c: P, d: P): number | null {
  const rx = b.x - a.x;
  const rz = b.z - a.z;
  const sx = d.x - c.x;
  const sz = d.z - c.z;
  const den = rx * sz - rz * sx;
  if (den === 0) return null;
  const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / den;
  const u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

/** Body osy toku, jejichž úsek protne některý úsek stezky (oba konce úseku osy). */
function crossedPoints(l: Landscape, course: readonly StreamPoint[]): StreamPoint[] {
  const legs = (skeletonFeaturesOf(l)?.route?.legs ?? []).map((leg) =>
    leg.map(([x, z]): P => ({ x, z })),
  );
  const axis = course.map((p) => tileCenterWorld(l, p.x, p.y));
  const out: StreamPoint[] = [];
  for (const leg of legs) {
    for (let i = 1; i < leg.length; i++) {
      for (let k = 1; k < axis.length; k++) {
        if (crossAt(axis[k - 1]!, axis[k]!, leg[i - 1]!, leg[i]!) === null) continue;
        out.push(course[k - 1]!, course[k]!);
      }
    }
  }
  return out;
}

describe('brod stezky – stezka kostry přejde potok mapy brodem', () => {
  it('Cestice: stezka od východu přejde potok mělčinou', () => {
    const l = generateLandscapeAttempt(CESTICE.seed, SKELETON, undefined, CESTICE.slice);
    const crossed = crossedPoints(l, l.stream);
    expect(crossed.length).toBeGreaterThan(0);
    expect(crossed.every((p) => p.shallow)).toBe(true);
  });

  it.each([1, 2, 3, 4])('stezka a křižovatka, seed %i: každý přechod potoka je brod', (seed) => {
    for (const slice of [SKELETON_BAND_CASES.stezka, SKELETON_BAND_CASES.křižovatka]) {
      const l = generateLandscapeAttempt(seed, SKELETON, undefined, slice);
      for (const course of [l.stream, ...(l.tributary ? [l.tributary] : [])]) {
        expect(crossedPoints(l, course).filter((p) => !p.shallow)).toEqual([]);
      }
    }
  });
});
