import { describe, expect, it } from 'vitest';
import { generateAcceptedLandscape } from '../../generate';
import { riverCenterlines, streamCenterline, watersCenterline } from '../../stream-geometry';
import { CURRENT_LAYER_VERSIONS, type Landscape, type StreamPoint } from '../../types';
import { joinStreamMouth } from '../stream-mouth';
import { SKELETON_BAND_CASES } from './skeleton-band';

// Ústí potoka mapy do řeky kostry – mezi koncem potoka a vodou řeky není souš (`stream-mouth.ts`).

const V = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 } as const;

/** Souš (m) mezi koncem osy potoka a nejbližším místem osy řek – stejnou osou vod jako scéna. */
function mouthLandM(l: Landscape): number {
  const end = streamCenterline(l).points.at(-1)!;
  const waters = watersCenterline(l);
  let best = Infinity;
  let bx = 0;
  let bz = 0;
  for (const river of riverCenterlines(l)) {
    for (const p of river.points) {
      const d = Math.hypot(p.x - end.x, p.z - end.z);
      if (d < best) {
        best = d;
        bx = p.x;
        bz = p.z;
      }
    }
  }
  const steps = Math.ceil(best / 0.25);
  let land = 0;
  for (let k = 0; k <= steps; k++) {
    const x = end.x + ((bx - end.x) * k) / steps;
    const z = end.z + ((bz - end.z) * k) / steps;
    if (waters.nearest(x, z).bankDistance > 0) land += best / steps;
  }
  return land;
}

const point = (x: number, y: number, half = 1): StreamPoint => ({
  x,
  y,
  halfWidthLeft: half,
  halfWidthRight: half,
  level: 3,
  shallow: false,
});

describe('ústí potoka mapy do řeky kostry', () => {
  it('potok podél břehu dostane poslední bod na břehu řeky směrem k její ose', () => {
    const river = [point(10, 0), point(10, 20)];
    // Potok teče souběžně s řekou 3 políčka od osy – prodloužení o políčko do vody nedosáhne.
    const stream = [point(13, 4, 0.5), point(13, 8, 0.5)];
    const joined = joinStreamMouth(stream, [river]);
    expect(joined).toHaveLength(3);
    expect(joined[2]).toMatchObject({ x: 11, y: 8, level: 3, halfWidthLeft: 0.5 });
  });

  it('potok, který prodloužením do vody dosáhne, zůstane beze změny', () => {
    const river = [point(10, 0), point(10, 20)];
    const stream = [point(14, 8, 0.5), point(11.5, 8, 0.5)];
    expect(joinStreamMouth(stream, [river])).toBe(stream);
  });

  it('na mapách s pramenem řeky a se dvěma řekami není mezi potokem a řekou souš', () => {
    // Seedy, kde před opravou zůstal pruh souše 5–10 m (změřeno 19. 12. 2026).
    for (const [name, seed] of [
      ['pramen', 8],
      ['pramen', 15],
      ['pramen', 37],
      ['soutok', 1],
      ['soutok', 14],
      ['soutok', 31],
    ] as const) {
      const { landscape } = generateAcceptedLandscape(
        seed,
        V,
        undefined,
        SKELETON_BAND_CASES[name],
      );
      expect(mouthLandM(landscape), `${name} ${seed}`).toBeLessThan(0.3);
    }
  }, 120_000);
});
