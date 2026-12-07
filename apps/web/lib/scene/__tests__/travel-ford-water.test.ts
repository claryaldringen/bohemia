import { describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  landscapeTrailLines,
  PREMIUM_LAYER_VERSION,
  travelMapPath,
  type GridCell,
  type SkeletonSlice,
} from '@bohemia/game';
import { buildRenderSurface } from '../render-surface';
import { flowSampleAt } from '../stream-geometry';

// Cesta mezi vsemi bez stezky přejde vodu brodem (travel.md – Pravidla 4 Scéna; war.md – Cesta
// mezi vsemi po mapě): ke straně, kam stezka nevede, a přes mapu mezi takovými stranami cesta
// nejde dnem řeky (dřív úsečka – na Meandru stovky metrů vodou; Martin 7. 12. 2026 u karavany
// v Cesticích: „cesta jako by vedla po dně … karavana zmizela pod hladinou“).

/** Skalní meandr na kostře – výřez s řekou od severu k jihu a stezkou od západu k východu přes brod. */
const SLICE: SkeletonSlice = {
  world: 1,
  rivers: [
    { side: 'N', at: 60, widthM: 35, flow: 'in' },
    { side: 'S', at: 70, widthM: 35, flow: 'out' },
  ],
  trails: [
    { side: 'W', at: 40 },
    { side: 'E', at: 90 },
  ],
};
const VERSIONS = {
  ...CURRENT_LAYER_VERSIONS,
  skeleton: 1,
  premium: PREMIUM_LAYER_VERSION,
} as const;

const CELL: GridCell = { x: 0, y: 0 };
const N: GridCell = { x: 0, y: 1 };
const S: GridCell = { x: 0, y: -1 };
const E: GridCell = { x: 1, y: 0 };
const W: GridCell = { x: -1, y: 0 };

describe('cesta mezi vsemi přes vodu brodem', () => {
  it('Meandr: cesty ke stranám bez stezky jdou vodou nejvýš mělčinou', () => {
    const l = generateLandscape(42, VERSIONS, 'meander-spur', SLICE);
    const surface = buildRenderSurface(l);
    const origin = surface.position(0);
    const step = surface.position(1).x - origin.x;
    const levelAt = (x: number, z: number): number => {
      const i = Math.round((x - origin.x) / step);
      const j = Math.round((z - origin.z) / step);
      return surface.waterLevel[j * surface.resolution + i]!;
    };
    // branka u vsi – vrchol stezky kostry u bodu obejití vsi (konec úseku stezky)
    const site = landscapeTrailLines(l)[0]!.at(-1)!;
    const gate = { x: site.x + 20, z: site.z + 10 };
    const cases: [
      string,
      GridCell | { x: number; z: number },
      GridCell | { x: number; z: number },
    ][] = [
      ['S → N', S, N],
      ['W → N', W, N],
      ['E → S', E, S],
      ['branka → N', gate, N],
      ['branka → S', gate, S],
    ];
    for (const [name, from, to] of cases) {
      const path = travelMapPath(l, CELL, from, to);
      let deepest = 0;
      let leastShallow = 1;
      for (let k = 1; k < path.length; k++) {
        const a = path[k - 1]!;
        const b = path[k]!;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        for (let t = 0; t < len; t += 0.5) {
          const x = a.x + ((b.x - a.x) * t) / len;
          const z = a.z + ((b.z - a.z) * t) / len;
          const flow = flowSampleAt(surface.stream, surface.rivers, x, z);
          if (flow.bankDistance > 0) continue;
          deepest = Math.max(deepest, levelAt(x, z) - surface.heightAt(x, z));
          leastShallow = Math.min(leastShallow, flow.shallow);
        }
      }
      // dřív úsečka – S → N 113 m vodou, od branky k jihu 180 m, korytem řeky přes 2 m hlubokým;
      // ve vodě jen na mělčině (brod pochodu od 0,55); mělčina má 0,35 m (SHALLOW_DEPTH_M), síť
      // scény na brodu řeky do ≈ 0,5 m, koryto řeky přes 2 m
      expect(leastShallow, name).toBeGreaterThan(0.5);
      expect(deepest, name).toBeLessThan(0.6);
    }
  }, 60_000);
});
