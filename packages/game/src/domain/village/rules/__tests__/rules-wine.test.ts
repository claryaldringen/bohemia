import { describe, expect, it } from 'vitest';
import { VINEYARD, VINEYARD_WINDOWS, WINE } from '../rules-wine';

describe('čísla vinice (wine.md)', () => {
  it('roční práce je 115 čd/ha, na svahu ke slunci 130', () => {
    expect(VINEYARD.carePerHa + VINEYARD.vintagePerHa).toBe(115);
    expect(VINEYARD.carePerHa + VINEYARD.vintagePerHa * VINEYARD.sunFactor).toBe(130);
  });

  it('plná úroda na svahu ke slunci je 1 200 l/ha', () => {
    expect(VINEYARD.fullYieldLPerHa * VINEYARD.sunFactor).toBe(1200);
  });

  it('úroda roste od 3. roku a od 5. roku je plná', () => {
    expect(VINEYARD.yieldByYear).toHaveLength(4);
    expect(VINEYARD.yieldByYear[0]).toBe(0);
    expect(VINEYARD.yieldByYear[3]).toBeLessThan(1);
  });

  it('okna prací se nepřekrývají a péče končí před vinobraním', () => {
    const months = (w: readonly (readonly [number, number])[]): number[] =>
      w.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i));
    const planting = months(VINEYARD_WINDOWS.planting);
    const care = months(VINEYARD_WINDOWS.care);
    const vintage = months(VINEYARD_WINDOWS.vintage);
    expect(Math.max(...care)).toBeLessThan(Math.min(...vintage));
    expect(vintage.filter((m) => care.includes(m))).toEqual([]);
    expect(planting.every((m) => m >= 3 && m < 9)).toBe(true);
  });

  it('příděl vína klesá od šlechty k otrokům', () => {
    expect(WINE.ration.noble).toBeGreaterThan(WINE.ration.free);
    expect(WINE.ration.free).toBeGreaterThan(WINE.ration.slave);
  });
});
