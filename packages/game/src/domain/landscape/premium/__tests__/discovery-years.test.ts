import { describe, expect, it } from 'vitest';
import { skeletonKey, type SkeletonSlice } from '../../skeleton/types';
import { drawAssets } from '../calibrate';
import { assetValue } from '../value';

// Kalibrace krajiny podle roků novinek políčka sídla (discoveries.md – Kalibrace krajiny):
// hlubinné zlato a lom (roštová hradba) mají cenu podle roku, kdy je mapa sídla pozná.

const MEDIAN = { deepGold: 1100, cribWall: 790 };

describe('hodnota hlubinného zlata a lomu podle políčka', () => {
  it('prostřední roky = hodnota bez výřezu sídla', () => {
    expect(assetValue('gold', 1, MEDIAN)).toBe(assetValue('gold', 1));
    expect(assetValue('quarry', 1, MEDIAN)).toBe(assetValue('quarry', 1));
  });

  it('dřív poznané hlubinné zlato má větší cenu, později menší', () => {
    const early = assetValue('gold', 1, { ...MEDIAN, deepGold: 1040 });
    const late = assetValue('gold', 1, { ...MEDIAN, deepGold: 1180 });
    expect(early).toBeGreaterThan(assetValue('gold', 1));
    expect(late).toBeLessThan(assetValue('gold', 1));
    // lom podle roštové hradby, zlato se jí nemění
    expect(assetValue('quarry', 1, { ...MEDIAN, cribWall: 760 })).toBeGreaterThan(
      assetValue('quarry', 1),
    );
    expect(assetValue('gold', 1, { ...MEDIAN, cribWall: 760 })).toBe(assetValue('gold', 1));
    // ostatní assety roky nemění
    expect(assetValue('clay', 1, { deepGold: 900, cribWall: 600 })).toBe(assetValue('clay', 1));
  });

  it('směs assetů dorovná rozdíl podle hodnoty zlata políčka', () => {
    const gap = assetValue('gold', 1) * 4;
    const median = drawAssets(gap, ['gold']);
    const late = drawAssets(gap, ['gold'], new Set(), {}, { ...MEDIAN, deepGold: 1300 });
    expect(median).toEqual(drawAssets(gap, ['gold'], new Set(), {}, MEDIAN));
    // pozdější zlato má menší cenu – na tentýž rozdíl ho jde víc (v mezích velikosti)
    expect(late[0]!.size).toBeGreaterThanOrEqual(median[0]!.size);
  });
});

describe('klíč výřezu', () => {
  const slice: SkeletonSlice = { world: 1, rivers: [], trails: [] };

  it('roky novinek jsou v klíči jen u výřezu sídla', () => {
    expect(skeletonKey(slice)).toBe('w1;r;t');
    expect(skeletonKey({ ...slice, discoveryYears: { deepGold: 1093, cribWall: 801 } })).toBe(
      'w1;r;t;y1093,801',
    );
  });
});
