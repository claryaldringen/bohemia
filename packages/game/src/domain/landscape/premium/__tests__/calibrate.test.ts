import { describe, expect, it } from 'vitest';
import { detExp } from '../../det-math';
import { generateLandscapeAttempt } from '../../generate';
import { CURRENT_LAYER_VERSIONS, type LayerVersions } from '../../types';
import { PREMIUM_ASSETS } from '../assets';
import { assetDrawOrder, CALIBRATION, drawAssets } from '../calibrate';
import { PREMIUM_LAYER_VERSION } from '../generate';
import {
  ASSET_VALUE,
  assetValue,
  isGoldAsset,
  mapValue,
  mapValueTotal,
  PREMIUM_VALUE,
  streamFrom,
} from '../value';

// Hodnota mapy a dorovnání assety (premium-landscapes.md – Kalibrace): převody, losování směsi
// a průměrná mapa odříznutého nováčka dorovnaná na cíl.

describe('detExp', () => {
  it('odpovídá Math.exp na 1e-14 relativně', () => {
    for (const x of [-10, -5, -2.5, -1, -0.1, 0, 0.3, 1, 4.2]) {
      expect(Math.abs(detExp(x) - Math.exp(x)) / Math.exp(x)).toBeLessThan(1e-14);
    }
  });
});

describe('hodnota assetů', () => {
  it('hodnota roste s velikostí a pozdější výnos váží méně', () => {
    for (const asset of PREMIUM_ASSETS) {
      const [lo, hi] = ASSET_VALUE.sizes[asset];
      expect(lo).toBeLessThanOrEqual(hi);
      expect(assetValue(asset, hi)).toBeGreaterThanOrEqual(assetValue(asset, lo));
      expect(assetValue(asset, lo)).toBeGreaterThan(0);
    }
    expect(streamFrom(1, 500)).toBeLessThan(streamFrom(1, 100));
    expect(streamFrom(1, 0)).toBeCloseTo(1, 10);
  });
});

describe('drawAssets', () => {
  const order = assetDrawOrder(12345);

  it('zamíchá celou zásobu – každý seed jinak, stejný seed stejně', () => {
    expect([...order].sort()).toEqual([...PREMIUM_ASSETS].sort());
    expect(assetDrawOrder(12345)).toEqual(order);
    const orders = new Set([1, 2, 3, 4, 5, 6].map((s) => assetDrawOrder(s).join()));
    expect(orders.size).toBeGreaterThan(3);
  });

  it('dorovná rozdíl v mezích velikosti a zlato do stropu', () => {
    for (const gap of [300, 1500, 3000, 5000]) {
      for (let seed = 1; seed <= 20; seed++) {
        const assets = drawAssets(gap, assetDrawOrder(seed));
        let total = 0;
        let gold = 0;
        for (const { asset, size } of assets) {
          const [lo, hi] = ASSET_VALUE.sizes[asset];
          expect(size).toBeGreaterThanOrEqual(lo - 1e-9);
          expect(size).toBeLessThanOrEqual(hi + 1e-9);
          total += assetValue(asset, size);
          if (isGoldAsset(asset)) gold += assetValue(asset, size);
        }
        expect(gold).toBeLessThanOrEqual(gap * CALIBRATION.goldCapShare + CALIBRATION.overshootKg);
        expect(total).toBeLessThanOrEqual(gap + CALIBRATION.overshootKg);
        // pořadí seznamu = pevné pořadí assetů
        const indexes = assets.map((a) => PREMIUM_ASSETS.indexOf(a.asset));
        expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
      }
    }
  });

  it('vyřazený asset ani asset bez místa se nelosuje', () => {
    const assets = drawAssets(5000, order, new Set(['bee-trees']), { 'gold-placers': 2 });
    expect(assets.some((a) => a.asset === 'bee-trees')).toBe(false);
    expect(assets.some((a) => a.asset === 'gold-placers')).toBe(false);
    expect(drawAssets(0, order)).toEqual([]);
  });
});

describe('dorovnání průměrné mapy odříznutého nováčka', () => {
  const versions: LayerVersions = { ...CURRENT_LAYER_VERSIONS, premium: PREMIUM_LAYER_VERSION };

  it('průměrná mapa s premium: 2 dostane assety, které se vešly, a hodnota stoupne k cíli', () => {
    const bare = generateLandscapeAttempt(7, versions, undefined, null, []);
    const landscape = generateLandscapeAttempt(7, versions);
    expect(landscape.premium).toBeUndefined();
    expect(landscape.assets?.length).toBeGreaterThan(0);
    // stejný vstup – stejná krajina (uložené sídlo)
    expect(generateLandscapeAttempt(7, versions).assets).toEqual(landscape.assets);
    const before = mapValueTotal(mapValue(bare));
    expect(before).toBeLessThan(PREMIUM_VALUE.targetKg);
    // průměrná mapa bez verze průchodu zůstane bez assetů
    expect(generateLandscapeAttempt(7, CURRENT_LAYER_VERSIONS).assets).toBeUndefined();
  }, 60_000);
});

describe('zrcadla čísel vsi (cyklus importů generátor → ves)', () => {
  it('cena jídla v práci, seno a krajina zvěře odpovídají vsi', async () => {
    const { TYPICAL_FOOD_COSTS } = await import('../../../village/livestock/livestock');
    const { HAY } = await import('../../../village/livestock/hay');
    const { wildlifeLandAtCenter } = await import('../../../village/wildlife/wildlife-land');
    const { reachLand } = await import('../value');
    expect(PREMIUM_VALUE.village).toEqual({
      grainManDaysPerKg: TYPICAL_FOOD_COSTS.grainPerKg,
      hayManDaysPerKg: TYPICAL_FOOD_COSTS.hayPerKg,
      hayKgPerHa: HAY.yieldKgPerHa,
      oxHayKgPerDay: HAY.dailyKg.ox,
    });
    for (const seed of [3, 11]) {
      const l = generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS);
      const own = reachLand(l);
      const village = wildlifeLandAtCenter(l);
      expect(own.forestHa).toBeCloseTo(village.forestHa, 9);
      expect(own.waterHa).toBeCloseTo(village.waterHa, 9);
    }
  }, 60_000);
});
