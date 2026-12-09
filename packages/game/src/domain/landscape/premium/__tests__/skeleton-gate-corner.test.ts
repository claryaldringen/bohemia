// Brána u rohu (plán 2026-12-09-mountain-border, otázka 3 – návrh Clauda, technika): stezka brány
// vcházela do hor u rohu mapy (seed 1, brána 49,79 – bod stezky N29, druhý S33) a průlom padl
// naproti horám, kde se ves nevejde – průsmyk nevznikl (`BandFailureError`). Bod stezky k horám
// leží aspoň `SKELETON.port.gateMargin` od rohu, průsmyk stojí na straně hor.
import { describe, expect, it } from 'vitest';
import { borderGates, skeletonSlice, withTrailDetour } from '../../../world/skeleton';
import { generateAcceptedLandscape } from '../../generate';
import { portTile } from '../../skeleton/ports-map';
import { tileCenterWorld } from '../../world';
import { checkPremium } from '../check';
import { premiumFeaturesOf } from '../generate';
import { SKELETON_PREMIUM_VERSIONS as PREMIUM2 } from './skeleton-type-band';

const TIMEOUT_MS = 300_000;

describe('brána u rohu – průsmyk na straně hor', () => {
  // seed světa 1, brána 49,79 – dřív bod N29 u rohu; seed 2, brána 76,71 – roh kotliny (hory N
  // a E), dřív bod E92 ve stopě stěny N
  it.each([
    [1, { x: 49, y: 79 }, ['N'], 'N'],
    [2, { x: 76, y: 71 }, ['N', 'E'], 'E'],
  ] as const)(
    'seed světa %i, brána %o: průsmyk se vygeneruje, průlom u bodu stezky k horám',
    (worldSeed, cell, mountains, entrySide) => {
      expect(borderGates(worldSeed).some((g) => g.cell.x === cell.x && g.cell.y === cell.y)).toBe(
        true,
      );
      const slice = withTrailDetour(skeletonSlice(worldSeed, cell), worldSeed, cell)!;
      expect(slice.mountains).toEqual(mountains);
      for (const seed of [1, 2]) {
        const { landscape } = generateAcceptedLandscape(seed, PREMIUM2, 'mountain-pass', slice);
        expect(landscape.premium).toBe('mountain-pass');
        expect(checkPremium(landscape)).toEqual({ ok: true });
        // průlom u bodu stezky na straně hor, ne naproti
        const pass = premiumFeaturesOf(landscape)!.sites.find((s) => s.kind === 'pass')!;
        const entry = slice.trails.find((t) => t.side === entrySide)!;
        const tile = portTile(entry.side, entry.at, landscape.size);
        const centre = tileCenterWorld(landscape, tile.x, tile.y);
        expect(Math.hypot(centre.x - pass.x, centre.z - pass.z)).toBeLessThanOrEqual(
          3 * landscape.cellSizeM,
        );
      }
    },
    TIMEOUT_MS,
  );
});
