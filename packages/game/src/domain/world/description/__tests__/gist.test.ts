import { describe, expect, it } from 'vitest';
import { SURFACE_CODES, type Landscape } from '../../../landscape';
import { landscapeGist, landscapeMeasures } from '../gist';
import { WORLD_DESCRIPTION } from '../rules-description';

// Ráz krajiny mapy (plán 2026-12-04 – Úloha 12): podíl lesa a rozpětí výšek suchých políček.

const SIZE = 10;

/** Krajina 10 × 10: `forest` lesních políček, `water` vodních (od konce), výšky 0 až `rise` po řádcích. */
function landscape(forest: number, water: number, rise: number): Landscape {
  const n = SIZE * SIZE;
  const surface = new Uint8Array(n).fill(SURFACE_CODES.meadow);
  for (let i = 0; i < forest; i++) surface[i] = SURFACE_CODES.forest;
  for (let i = 0; i < water; i++) surface[n - 1 - i] = SURFACE_CODES.water;
  const heights = new Float32Array(n);
  for (let i = 0; i < n; i++) heights[i] = (i / (n - 1)) * rise;
  return { size: SIZE, heights, surface } as unknown as Landscape;
}

describe('landscapeGist', () => {
  it('podíl lesa: husté, háje, louky podle mezí', () => {
    const { dense, groves } = WORLD_DESCRIPTION.gist.forestShare;
    expect(landscapeGist(landscape(Math.ceil(dense * 100), 0, 10)).forest).toBe('dense');
    expect(landscapeGist(landscape(Math.ceil(groves * 100), 0, 10)).forest).toBe('groves');
    expect(landscapeGist(landscape(Math.floor(groves * 100) - 1, 0, 10)).forest).toBe('open');
  });

  it('rozpětí výšek: rovina, kopce, hory', () => {
    const { hills, mountains } = WORLD_DESCRIPTION.gist.reliefM;
    expect(landscapeGist(landscape(0, 0, hills - 1)).relief).toBe('flat');
    expect(landscapeGist(landscape(0, 0, hills + 1)).relief).toBe('hills');
    expect(landscapeGist(landscape(0, 0, mountains + 1)).relief).toBe('mountains');
  });

  it('voda se do rozpětí výšek nepočítá', () => {
    // vodní políčka jsou nejvyšší (konec řady) – bez nich je rozpětí menší než 100 m
    const m = landscapeMeasures(landscape(0, 10, 100));
    expect(m.reliefM).toBeLessThan(100 * 0.91);
  });

  it('mapa bez suchého políčka nemá rozpětí', () => {
    expect(landscapeMeasures(landscape(0, 100, 50)).reliefM).toBe(0);
  });
});
