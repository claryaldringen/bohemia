import { describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscapeAttempt,
  landscapeTrailLines,
  type SkeletonSlice,
} from '@bohemia/game';
import { buildRenderSurface } from '../render-surface';
import { flowSampleAt } from '../stream-geometry';

// Brod stezky ve scéně (landscape.md – Brod stezky): vyšlapaná cesta stezky kostry i karavana
// kupců přejdou potok mapy brodem – koryto je tam mělké jako brod, ne metr hluboké (Cestice,
// Martin 7. 12. 2026: „cesta jako by vedla po dně … karavana zmizela pod hladinou“).

const CESTICE: SkeletonSlice = {
  world: 1,
  rivers: [],
  trails: [
    { side: 'E', at: 84 },
    { side: 'W', at: 69 },
  ],
};

describe('brod stezky ve scéně', () => {
  it('Cestice: voda na stezce v korytě potoka je mělká jako brod', () => {
    const l = generateLandscapeAttempt(
      1027367378,
      { ...CURRENT_LAYER_VERSIONS, skeleton: 1 },
      undefined,
      CESTICE,
    );
    const surface = buildRenderSurface(l);
    const origin = surface.position(0);
    const step = surface.position(1).x - origin.x;
    const levelAt = (x: number, z: number): number => {
      const i = Math.round((x - origin.x) / step);
      const j = Math.round((z - origin.z) / step);
      return surface.waterLevel[j * surface.resolution + i]!;
    };
    let wetM = 0;
    let deepest = 0;
    for (const line of landscapeTrailLines(l)) {
      for (let k = 1; k < line.length; k++) {
        const a = line[k - 1]!;
        const b = line[k]!;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        for (let t = 0; t < len; t += 0.5) {
          const x = a.x + ((b.x - a.x) * t) / len;
          const z = a.z + ((b.z - a.z) * t) / len;
          if (flowSampleAt(surface.stream, surface.rivers, x, z).bankDistance > 0) continue;
          wetM += 0.5;
          deepest = Math.max(deepest, levelAt(x, z) - surface.heightAt(x, z));
        }
      }
    }
    expect(wetM).toBeGreaterThan(5);
    // mělčina má 0,35 m (SHALLOW_DEPTH_M), běžné koryto potoka 1 m
    expect(deepest).toBeLessThan(0.5);
  });
});
