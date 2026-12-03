// Nájezd k brodu (premium/ford-ramp.ts; landscape.md – Neprůchodný svah, nájezd k brodu).
import { describe, expect, it } from 'vitest';
import { generateAcceptedLandscape } from '../../generate';
import { SKELETON_BAND_CASES } from '../../skeleton/__tests__/skeleton-band';
import { SLOPE_GRID_PER_TILE } from '../../steep';
import type { Terrain } from '../../terrain';
import { SURFACE_CODES, type Landscape, type StreamPoint } from '../../types';
import { tileCenterWorld } from '../../world';
import { buildPathTerrain, PATH_FORD, PATH_WATER } from '../../../village/paths/terrain';
import { fordAccessFailure, rampFords } from '../ford-ramp';
import { SKELETON_PREMIUM_VERSIONS as PREMIUM2 } from './skeleton-type-band';

const SIZE = 48;

/** Řeka napříč mapou (políčka x 22–25) s brodem uprostřed; břehy `bankM` nad hladinou. */
function riverTerrain(bankM: number): Terrain {
  const heights = new Float32Array(SIZE * SIZE);
  const water = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const river = x >= 22 && x <= 25;
      water[y * SIZE + x] = river ? 1 : 0;
      // souš mírně stoupá od vody (0,1 m na políčko)
      heights[y * SIZE + x] = river ? 0 : bankM + 0.1 * (x < 22 ? 22 - x : x - 25);
    }
  }
  const course: StreamPoint[] = Array.from({ length: SIZE }, (_, y) => ({
    x: 23.5,
    y,
    halfWidthLeft: 2,
    halfWidthRight: 2,
    level: 0,
    shallow: y >= 22 && y <= 25,
  }));
  return { size: SIZE, heights, water, villageSite: { x: 8, y: 24 }, stream: [], rivers: [course] };
}

function asLandscape(t: Terrain): Landscape {
  return {
    size: t.size,
    cellSizeM: 15,
    heights: t.heights,
    surface: Uint8Array.from(t.water, (w) => (w ? SURFACE_CODES.water : SURFACE_CODES.meadow)),
    fertility: new Uint8Array(t.size * t.size),
    villageSite: t.villageSite,
    stream: t.stream,
    rivers: t.rivers!,
    obstacleLayer: null,
  };
}

describe('nájezd k brodu', () => {
  it('schod 12 m u vody – nájezd z obou břehů, terén daleko od brodu beze změny', () => {
    const t = riverTerrain(12);
    const before = t.heights.slice();
    expect(fordAccessFailure(asLandscape(t))).toBe('ford-bank');
    rampFords(t);
    expect(fordAccessFailure(asLandscape(t))).toBeNull();
    // břeh u brodu srovnaný k hladině, kraj mapy daleko od brodu stejný
    const low = (x: number): number =>
      Math.min(...[20, 21, 22, 23, 24, 25, 26, 27].map((y) => t.heights[y * SIZE + x]!));
    expect(low(21)).toBeLessThan(2);
    expect(low(26)).toBeLessThan(2);
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < SIZE; x++) expect(t.heights[y * SIZE + x]).toBe(before[y * SIZE + x]);
    }
  });

  it('mírný břeh – k brodu se dojde, terén se nemění', () => {
    const t = riverTerrain(0.5);
    const before = t.heights.slice();
    expect(fordAccessFailure(asLandscape(t))).toBeNull();
    rampFords(t);
    expect(t.heights).toEqual(before);
  });

  // Skalní meandr: seedy, kde do kola 5 brod ležel pod čelem ostrožny nebo pod skalním břehem
  // zaříznutého potoka (ves ztratila druhý břeh – 46 % a 24 % mapy pěšky).
  it.each([139, 1235])(
    'Skalní meandr seed %i – ze vsi pěšky ke každému brodu z obou břehů (terén pěšin)',
    (seed) => {
      const { seed: accepted, landscape: l } = generateAcceptedLandscape(
        seed,
        PREMIUM2,
        'meander-spur',
        SKELETON_BAND_CASES.brod,
      );
      expect(accepted).toBe(seed);
      expect(fordAccessFailure(l)).toBeNull();
      const n = (l.size - 1) * SLOPE_GRID_PER_TILE + 1;
      const t = buildPathTerrain(l, { i0: 0, j0: 0, i1: n - 1, j1: n - 1 });
      const ok = (c: number): boolean => Number.isFinite(t.cost[c]);
      const v = tileCenterWorld(l, l.villageSite.x, l.villageSite.y);
      const step = l.cellSizeM / SLOPE_GRID_PER_TILE;
      const origin = (-l.size * l.cellSizeM) / 2 + l.cellSizeM / 2;
      const start = Math.round((v.z - origin) / step) * n + Math.round((v.x - origin) / step);
      const reach = new Uint8Array(n * n);
      const stack = [start];
      reach[start] = 1;
      while (stack.length > 0) {
        const c = stack.pop()!;
        const i = c % n;
        const j = (c - i) / n;
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) {
            const ii = i + di;
            const jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
            const nc = jj * n + ii;
            if (reach[nc] || !ok(nc)) continue;
            if (di && dj && (!ok(j * n + ii) || !ok(jj * n + i))) continue;
            reach[nc] = 1;
            stack.push(nc);
          }
        }
      }
      // dosah pěšky přes 85 % mapy (do kola 5 46 % a 24 %), brody dosažené
      let reached = 0;
      let fords = 0;
      let fordsReached = 0;
      for (let c = 0; c < n * n; c++) {
        reached += reach[c]!;
        if (t.flags[c]! & PATH_FORD && t.flags[c]! & PATH_WATER) {
          fords++;
          fordsReached += reach[c]!;
        }
      }
      expect(reached / (n * n)).toBeGreaterThan(0.85);
      expect(fordsReached).toBe(fords);
    },
    30_000,
  );
});
