import { describe, expect, it } from 'vitest';
import {
  cliffQueryOf,
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  isSteepAt,
  slopeAtGrid,
  STEEP_SLOPE,
} from '@bohemia/game';
import { buildRenderSurface, RENDER_SUBDIVISION } from '../render-surface';
import { roughenSteepSlopes, STEEP_RELIEF, steepRockDecor } from '../steep-relief';
import { tileCenter } from '../tile-at';

// Průsmyk má sráz na obou stranách stezky (landscape.md – Sráz je skála).
const landscape = generateLandscape(42, CURRENT_LAYER_VERSIONS, 'mountain-pass');
const surface = buildRenderSurface(landscape);
const n = surface.resolution;
const step = landscape.cellSizeM / RENDER_SUBDIVISION;
const origin = tileCenter(landscape, 0, 0);

/** Reliéf znovu na kopii výšek – co se změní, je posun `roughenSteepSlopes`. */
function rerun(): { before: Float32Array; after: Float32Array } {
  const before = surface.heights.slice();
  const after = surface.heights.slice();
  roughenSteepSlopes(
    landscape,
    after,
    surface.waterLevel,
    n,
    cliffQueryOf(landscape),
    origin,
    step,
  );
  return { before, after };
}

describe('roughenSteepSlopes – členitý sráz ve scéně', () => {
  const { before, after } = rerun();

  it('krajina testu má sráz s reliéfem', () => {
    expect(surface.steep).toBeTruthy();
    expect(surface.steep!.points.length).toBeGreaterThan(200);
  });

  it('mimo sráz a u jeho hranice se výška nemění (stromy okraje, kameny, cesty)', () => {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        if (slopeAtGrid(landscape, i, j) > STEEP_SLOPE) continue;
        // bod mimo sráz i jeho sousedé, kteří s ním sdílejí čtverec sítě
        for (let b = -1; b <= 1; b++) {
          for (let a = -1; a <= 1; a++) {
            const ci = i + a;
            const cj = j + b;
            if (ci < 0 || cj < 0 || ci >= n || cj >= n) continue;
            const v = cj * n + ci;
            expect(after[v]).toBe(before[v]);
          }
        }
      }
    }
  });

  it('uvnitř srázu jsou žebra a žleby – výška se mění o metry', () => {
    const relief = surface.steep!;
    let sum = 0;
    let count = 0;
    for (let k = 0; k < relief.points.length; k++) {
      if (relief.weight[k]! < 0.99) continue;
      const v = relief.points[k]!;
      sum += (after[v]! - before[v]!) ** 2;
      count++;
    }
    expect(count).toBeGreaterThan(50);
    expect(Math.sqrt(sum / count)).toBeGreaterThan(1);
  });

  it('reliéf u vody terén nesníží pod hladinu', () => {
    for (let v = 0; v < n * n; v++) {
      const water = surface.waterLevel[v]!;
      if (!Number.isFinite(water)) continue;
      const lowest = water + STEEP_RELIEF.waterMarginM;
      if (before[v]! >= lowest) expect(after[v]).toBeGreaterThanOrEqual(lowest - 1e-4);
      else expect(after[v]).toBe(before[v]);
    }
  });

  it('je deterministický', () => {
    expect(rerun().after).toEqual(after);
  });
});

describe('steepRockDecor – skály srázu', () => {
  const rocks = steepRockDecor(surface);

  it('stojí jen na srázu, ve vlastní skupině a se zabořenou patou', () => {
    expect(rocks.length).toBeGreaterThan(0);
    for (const rock of rocks) {
      expect(rock.group).toBe('cliff');
      expect(rock.id).toBeUndefined();
      expect(rock.sinkM).toBeGreaterThan(0);
      expect(isSteepAt(landscape, rock.worldX, rock.worldZ)).toBe(true);
    }
  });

  it('bez srázu nic', () => {
    expect(steepRockDecor(buildRenderSurface(generateLandscape(3)))).toEqual([]);
  });
});

describe('roughenSteepSlopes – stejný sráz jako herní jádro', () => {
  it('body s reliéfem jsou body srázu podle slopeAtGrid', () => {
    const relief = surface.steep!;
    for (let k = 0; k < relief.points.length; k += 7) {
      const v = relief.points[k]!;
      const i = v % n;
      expect(slopeAtGrid(landscape, i, (v - i) / n)).toBeGreaterThan(STEEP_SLOPE);
      expect(relief.slope[k]).toBeCloseTo(slopeAtGrid(landscape, i, (v - i) / n), 6);
    }
  });
});
