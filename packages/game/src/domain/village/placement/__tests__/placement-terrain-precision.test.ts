import { describe, expect, it } from 'vitest';
import {
  browserPrecision,
  heightAtWorld,
  tileCenterWorld,
  transferPrecision,
} from '../../../landscape';
import { DWELLING_MAX_HEIGHT_DIFF_M } from '../../rules';
import { checkFootprintTerrain, rectangleSamples } from '../placement-geometry';
import { makeLandscape } from '../../__tests__/placement-fixtures';

/** Rozdíl výšek pod vzorky půdorysu na krajině `l`. */
function spread(l: Parameters<typeof heightAtWorld>[0], samples: [number, number][]): number {
  const hs = samples.map(([x, z]) => heightAtWorld(l, x, z));
  return Math.max(...hs) - Math.min(...hs);
}

describe('kontrola sklonu s přesností prohlížeče', () => {
  it('browserPrecision je mezipaměť a převod beze změny opakuje', () => {
    const l = makeLandscape({ height: (x) => x * 0.123456 });
    const once = browserPrecision(l);
    expect(browserPrecision(l)).toBe(once);
    expect(browserPrecision(once)).toBe(once);
    expect(Array.from(once.heights)).toEqual(Array.from(transferPrecision(l).heights));
  });

  it('server (plné výšky) i prohlížeč (výšky na cm) rozhodnou o místě stejně – i těsně u meze', () => {
    let differs = 0;
    for (let k = 0; k < 40; k++) {
      // svah těsně kolem meze: rozdíl pod půdorysem 30 m × 2 políčka se mění po desetinách mm
      const slope = (DWELLING_MAX_HEIGHT_DIFF_M - 0.02 + k * 0.001) / 2;
      const l = makeLandscape({ height: (x) => x * slope + 0.003 });
      const centre = tileCenterWorld(l, 7, 8);
      const position = { x: centre.x + 7.5, z: centre.z, rotation: 0 };
      const samples = rectangleSamples(30, 6, position) as [number, number][];
      const server = checkFootprintTerrain(l, samples);
      const browser = checkFootprintTerrain(transferPrecision(l), samples);
      expect(server).toEqual(browser);
      // plné výšky by u některého svahu rozhodly jinak než výšky na cm – test má smysl
      const full = spread(l, samples) <= DWELLING_MAX_HEIGHT_DIFF_M;
      const rounded = spread(transferPrecision(l), samples) <= DWELLING_MAX_HEIGHT_DIFF_M;
      if (full !== rounded) differs++;
    }
    expect(differs).toBeGreaterThan(0);
  });
});
