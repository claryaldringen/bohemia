import { describe, expect, it } from 'vitest';
import { generateLandscapeAttempt } from '../../../landscape/generate';
import {
  CURRENT_LAYER_VERSIONS,
  SKELETON_LAYER_VERSION,
  SURFACE_CODES,
  type Landscape,
  type LayerVersions,
} from '../../../landscape/types';
import { FLOODED_FORDS } from '../../../village/rules/rules-disasters';
import { cellLandscapeSeed } from '../../cell-seed';
import { skeletonSlice } from '../../skeleton/slice';
import { trailFords } from '../../skeleton/trail-fords';
import { trailPath } from '../../skeleton/trail-stops';
import { trailStreamFords } from '../stream-fords';

// Brody stezky přes potok (plán mostů – Martin 22.): z vygenerované krajiny mapy – svět zná jen
// řeky kostry (`trailFords`).

const WORLD = 500_001;

/** Krajina mapy z kostry světa (jeden pokus – bez pásma, jen pro test). */
function mapOf(cell: { x: number; y: number }): Landscape {
  const slice = skeletonSlice(WORLD, cell);
  const versions: LayerVersions =
    slice === null
      ? CURRENT_LAYER_VERSIONS
      : { ...CURRENT_LAYER_VERSIONS, skeleton: SKELETON_LAYER_VERSION };
  return generateLandscapeAttempt(cellLandscapeSeed(WORLD, cell), versions, undefined, slice);
}

describe('trailStreamFords', () => {
  it('karavaně se za povodně zavřou i brody přes potok (Martin 22.)', () => {
    expect(FLOODED_FORDS.caravanStreams).toBe(true);
  });

  it('mapa se stezkou přes potok vrátí políčko přechodu ve vodě', () => {
    const connection = { block: { x: -3, y: 2 }, dir: 'N' } as const;
    const path = trailPath(WORLD, connection)!;
    // mapa path[1] nemá brod přes řeku kostry – jen přes potok své krajiny
    expect(trailFords(WORLD, connection)).not.toContain(1);
    const l = mapOf(path[1]!);
    const fords = trailStreamFords(l);
    expect(fords.length).toBeGreaterThan(0);
    expect([...fords].sort((a, b) => a - b)).toEqual(fords);
    for (const tile of fords) expect(l.surface[tile]).toBe(SURFACE_CODES.water);
    // bez potoka (a přítoku) nic
    expect(trailStreamFords({ ...l, stream: [], tributary: undefined })).toEqual([]);
  });

  it('mapa bez stezky nemá brod stezky', () => {
    // políčko bez výřezu kostry (suchá mapa)
    let cell = { x: 0, y: 0 };
    for (let x = 0; x < 40; x++) {
      if (skeletonSlice(WORLD, { x, y: 7 }) === null) {
        cell = { x, y: 7 };
        break;
      }
    }
    expect(skeletonSlice(WORLD, cell)).toBeNull();
    expect(trailStreamFords(mapOf(cell))).toEqual([]);
  });
});
