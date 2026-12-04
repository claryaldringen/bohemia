import { describe, expect, it } from 'vitest';
import { MERCHANTS } from '../../../village/rules';
import { generateLandscapeAttempt } from '../../generate';
import type { SkeletonSlice } from '../../skeleton/types';
import { CURRENT_LAYER_VERSIONS, type Landscape } from '../../types';
import { skeletonAssets } from '../assets';
import {
  assetValue,
  CARAVAN_DAY_KG,
  mapValue,
  PREMIUM_VALUE,
  tradeDetourMapsPerYear,
} from '../value';

// Obchod v hodnotě mapy z toku dálkových karavan (plán mostů – Rozhodnutí plánu 22, Úloha 4b;
// premium-landscapes.md – Kalibrace, Dálkové karavany): mýto mapy = Σ objížděk karavan, které
// mapou ročně projedou, × den karavany; výřez bez toku (sídla uložená dřív) jako dřív.

const STEZKA: SkeletonSlice = {
  world: 1,
  rivers: [],
  trails: [
    { side: 'W', at: 0.5 },
    { side: 'E', at: 0.5 },
  ],
};

/** Průměrná mapa s výřezem a typem – obchod čte jen výřez a typ (brod niva a meandr). */
let base: Landscape | null = null;
function withSlice(slice: SkeletonSlice | undefined, premium?: Landscape['premium']): Landscape {
  base ??= generateLandscapeAttempt(1, CURRENT_LAYER_VERSIONS);
  return { ...base, skeleton: slice, premium };
}

describe('obchod v hodnotě mapy z toku karavan', () => {
  it('Σ objížděk karavan × den karavany, brod nivy a meandru o dny povodně méně', () => {
    const slice: SkeletonSlice = {
      ...STEZKA,
      trailDetourMaps: 48,
      caravansPerYear: 8,
      caravanDetourMaps: 96,
    };
    const day = MERCHANTS.daysPerCell * CARAVAN_DAY_KG;
    expect(mapValue(withSlice(slice)).trade).toBeCloseTo(96 * day, 9);
    expect(mapValue(withSlice(slice, 'mountain-pass')).trade).toBeCloseTo(96 * day, 9);
    for (const type of ['river-floodplain', 'meander-spur'] as const) {
      const trade = mapValue(withSlice(slice, type)).trade;
      expect(trade).toBeCloseTo(96 * day * (1 - PREMIUM_VALUE.fordClosedShare), 9);
      // obchodní stezka nivy a meandru – velikost z toku místa, hodnota = obchod mapy
      const [trail] = skeletonAssets(type, slice);
      expect(trail).toEqual({ asset: 'trail', size: 96 });
      expect(assetValue('trail', trail!.size)).toBeCloseTo(trade, 9);
    }
  });

  it('mapa na vedlejší stezce (tok 0) obchod nemá, i když objížďka úseku je', () => {
    const slice: SkeletonSlice = {
      ...STEZKA,
      trailDetourMaps: 120,
      caravansPerYear: 0,
      caravanDetourMaps: 0,
    };
    expect(tradeDetourMapsPerYear(slice)).toBe(0);
    expect(mapValue(withSlice(slice, 'river-floodplain')).trade).toBe(0);
  });

  it('výřez bez toku (uložená sídla) počítá jako dřív – průjezdy × objížďka úseku', () => {
    const slice: SkeletonSlice = { ...STEZKA, trailDetourMaps: 60 };
    expect(tradeDetourMapsPerYear(slice)).toBe(60 * MERCHANTS.passesPerYear);
    for (const type of [undefined, 'river-floodplain'] as const) {
      const ford = type === undefined ? 0 : PREMIUM_VALUE.fordClosedShare;
      // dřívější vzorec bit po bitu – krajina uložených sídel se nemění
      const before =
        60 * MERCHANTS.daysPerCell * CARAVAN_DAY_KG * (1 - ford) * MERCHANTS.passesPerYear;
      expect(mapValue(withSlice(slice, type)).trade).toBe(before);
    }
    // velikost stezky uloženého sídla beze změny (objížďka úseku)
    expect(skeletonAssets('meander-spur', slice)).toEqual([{ asset: 'trail', size: 60 }]);
  });

  it('mapa bez stezky ani objížďky obchod nemá', () => {
    expect(tradeDetourMapsPerYear(null)).toBe(0);
    expect(tradeDetourMapsPerYear(STEZKA)).toBe(0);
    expect(mapValue(withSlice(undefined)).trade).toBe(0);
    expect(mapValue(withSlice(STEZKA, 'river-floodplain')).trade).toBe(0);
  });
});
