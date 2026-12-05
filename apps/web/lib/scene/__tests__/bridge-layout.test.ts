import { describe, expect, it } from 'vitest';
import type { SceneBridge } from '../../village-view';
import {
  BRIDGE_BEAMS_FROM,
  BRIDGE_CLEARANCE_M,
  BRIDGE_DECK_FROM,
  bridgeArchCount,
  bridgeGeometry,
  bridgePileRows,
  bridgeProfile,
  bridgeStage,
  bridgesKey,
} from '../bridge-layout';

// Most ve scéně (bridges.md): piloty podle délky, oblouky kamenného mostu, mostovka nad hladinou
// (člun pod ní proplouvá), fáze stavby a zbytky po zániku.

const WATER_Y = 2;
// koryto: terén 3 m na březích, dno 0 m uprostřed (osa x = 0, břehy ±10 m)
const bank = (x: number): number => (Math.abs(x) < 10 ? Math.abs(x) * 0.3 : 3);
const height = (x: number): number => bank(x);
const water = (): number => WATER_Y;
const bridge = (kind: 'wood' | 'stone', extra: Partial<SceneBridge> = {}): SceneBridge => ({
  id: 1,
  kind,
  ends: [
    [-10, 5],
    [10, 5],
  ],
  built: true,
  progress: 1,
  ...extra,
});
const geometry = (b: SceneBridge) => bridgeGeometry([b], (x) => height(x), water);

/** Nejvyšší a nejnižší výška vrcholů sítě. */
function ys(positions: readonly number[]): { min: number; max: number } {
  const values = positions.filter((_, i) => i % 3 === 1);
  return { min: Math.min(...values), max: Math.max(...values) };
}

describe('most ve scéně', () => {
  it('fáze stavby: piloty, nosníky či klenby, mostovka, zábradlí; hotový má vše', () => {
    expect(bridgeStage({ built: false, progress: 0 })).toEqual({
      posts: true,
      beams: false,
      deck: false,
      rails: false,
    });
    expect(bridgeStage({ built: false, progress: BRIDGE_BEAMS_FROM })).toMatchObject({
      beams: true,
      deck: false,
    });
    expect(bridgeStage({ built: false, progress: BRIDGE_DECK_FROM })).toMatchObject({ deck: true });
    expect(bridgeStage({ built: true, progress: 1 })).toEqual({
      posts: true,
      beams: true,
      deck: true,
      rails: true,
    });
  });

  it('počet řad pilot a oblouků podle rozpětí', () => {
    expect(bridgePileRows(3)).toBe(2);
    expect(bridgePileRows(8)).toBe(3);
    expect(bridgePileRows(20)).toBe(6);
    expect(bridgeArchCount(4)).toBe(1);
    expect(bridgeArchCount(8)).toBe(1);
    expect(bridgeArchCount(9)).toBe(2);
    expect(bridgeArchCount(30)).toBe(4);
  });

  it('mostovka uprostřed leží nejméně 1,5 m nad hladinou, na koncích v terénu', () => {
    const profile = bridgeProfile(bridge('wood'), (x) => height(x), water);
    expect(profile.at(0.5)).toBeGreaterThanOrEqual(WATER_Y + BRIDGE_CLEARANCE_M - 1e-9);
    expect(profile.at(0)).toBeCloseTo(height(-10) + 0.05, 6);
    expect(profile.at(1)).toBeCloseTo(height(10) + 0.05, 6);
  });

  it('nízké břehy: most se prohne nad hladinu, vysoké břehy: mostovka drží výšku břehu', () => {
    const low = bridgeProfile(
      bridge('wood'),
      () => 0.5,
      () => 0,
    );
    // hladina nikdy pod dnem koryta (0,5 m)
    expect(low.at(0.5)).toBeCloseTo(0.5 + BRIDGE_CLEARANCE_M, 6);
    const high = bridgeProfile(
      bridge('wood'),
      (x) => (Math.abs(x) < 5 ? 0 : 20),
      () => 0,
    );
    expect(high.at(0.5)).toBeCloseTo(20.05, 6);
  });

  it('hotový dřevěný most: mostovka nad hladinou, piloty pod hladinu', () => {
    const { min, max } = ys(geometry(bridge('wood')).positions);
    expect(min).toBeLessThan(WATER_Y);
    expect(max).toBeGreaterThan(WATER_Y + BRIDGE_CLEARANCE_M);
  });

  it('rozestavěný dřevěný: jen piloty, pak nosníky, pak mostovka – síť roste', () => {
    const sizes = [0, BRIDGE_BEAMS_FROM, BRIDGE_DECK_FROM, 0.95].map(
      (progress) => geometry(bridge('wood', { built: false, progress })).indices.length,
    );
    expect(sizes[0]).toBeGreaterThan(0);
    expect(sizes[1]!).toBeGreaterThan(sizes[0]!);
    expect(sizes[2]!).toBeGreaterThan(sizes[1]!);
    expect(sizes[3]!).toBeGreaterThan(sizes[2]!);
  });

  it('kamenný most má víc oblouků a pilířů s délkou', () => {
    const short = geometry(bridge('stone')).indices.length;
    const long = geometry(
      bridge('stone', {
        ends: [
          [-10, 5],
          [10, 5],
        ],
      }),
    ).indices.length;
    expect(long).toBe(short);
    const longer = bridgeGeometry(
      [
        bridge('stone', {
          ends: [
            [-40, 5],
            [40, 5],
          ],
        }),
      ],
      () => 3,
      () => 0,
    );
    const shorter = bridgeGeometry(
      [
        bridge('stone', {
          ends: [
            [-5, 5],
            [5, 5],
          ],
        }),
      ],
      () => 3,
      () => 0,
    );
    expect(longer.indices.length).toBeGreaterThan(shorter.indices.length);
  });

  it('zaniklý most: jen nízké zbytky, spálený ohořelý', () => {
    const standing = ys(geometry(bridge('wood')).positions);
    const torn = geometry(bridge('wood', { gone: 'torn' }));
    expect(ys(torn.positions).max).toBeLessThan(standing.max);
    const burned = geometry(bridge('wood', { gone: 'burned' }));
    const darkest = Math.max(...burned.colors);
    expect(darkest).toBeLessThan(0.2);
    expect(Math.max(...torn.colors)).toBeGreaterThan(0.2);
    // zbytky kamenného mostu – pilíře bez mostovky
    const stone = ys(geometry(bridge('stone', { gone: 'flood' })).positions);
    expect(stone.max).toBeLessThan(ys(geometry(bridge('stone')).positions).max);
  });

  it('klíč se mění jen s tím, co je vidět', () => {
    const a = bridge('wood', { built: false, progress: 0.1 });
    expect(bridgesKey([a])).toBe(bridgesKey([{ ...a, progress: 0.2 }]));
    expect(bridgesKey([a])).not.toBe(bridgesKey([{ ...a, progress: BRIDGE_BEAMS_FROM }]));
    expect(bridgesKey([bridge('wood')])).not.toBe(bridgesKey([bridge('wood', { gone: 'flood' })]));
    expect(bridgesKey([bridge('wood')])).not.toBe(bridgesKey([bridge('stone')]));
  });

  it('žádný most – prázdná síť', () => {
    expect(bridgeGeometry([], height, water).indices).toEqual([]);
  });
});
