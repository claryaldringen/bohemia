import { describe, expect, it } from 'vitest';
import {
  BUSH_STEP_M,
  FLAT_SLOPE,
  ROW_STEP_M,
  rowAngle,
  vineStage,
  vineSpots,
  vineyardProgress,
} from '../vineyard-layout';

const square = { cell: { x: 4, y: 7 }, x: 30, z: -15, size: 15 };

describe('řady vinice', () => {
  it('řada míří po vrstevnici – kolmo ke spádu', () => {
    // výška roste k +x: gradient (0,1; 0) → řady podél z (úhel π/2)
    const angle = rowAngle(square, [0.1, 0]);
    expect(Math.abs(Math.cos(angle))).toBeLessThan(1e-9);
    const spots = vineSpots(square, angle);
    // na každé řadě stejné x (výška), takže po vrstevnici
    const byX = new Map<string, number>();
    for (const s of spots) byX.set(s.x.toFixed(6), (byX.get(s.x.toFixed(6)) ?? 0) + 1);
    expect(Math.max(...byX.values())).toBeGreaterThan(3);
    expect(byX.size).toBeLessThanOrEqual(Math.ceil(square.size / ROW_STEP_M) + 1);
  });

  it('na rovině podél osy mřížky (i při slabém sklonu)', () => {
    expect(rowAngle(square, null)).toBe(0);
    expect(rowAngle(square, [FLAT_SLOPE / 4, 0])).toBe(0);
    const spots = vineSpots(square, 0);
    const zs = new Set(spots.map((s) => s.z.toFixed(6)));
    expect(zs.size).toBe(new Set(spots.map((s) => Math.round(s.z / ROW_STEP_M))).size);
  });

  it('počet keřů na čtverec odpovídá rozestupu a všechny leží uvnitř čtverce', () => {
    const spots = vineSpots(square, 0);
    const rows = Math.floor((square.size - 1.6) / ROW_STEP_M) + 1;
    const perRow = Math.floor((square.size - 1.6) / BUSH_STEP_M) + 1;
    expect(spots.length).toBeGreaterThanOrEqual(rows * (perRow - 1));
    expect(spots.length).toBeLessThanOrEqual(rows * perRow);
    for (const s of spots) {
      expect(Math.abs(s.x - square.x)).toBeLessThanOrEqual(square.size / 2);
      expect(Math.abs(s.z - square.z)).toBeLessThanOrEqual(square.size / 2);
    }
  });

  it('natočený čtverec – keře uvnitř jeho os', () => {
    const rotated = { ...square, rotation: Math.PI / 12 };
    const spots = vineSpots(rotated, rowAngle(rotated, null));
    expect(spots.length).toBeGreaterThan(20);
    const c = Math.cos(rotated.rotation);
    const s = Math.sin(rotated.rotation);
    for (const p of spots) {
      const dx = p.x - rotated.x;
      const dz = p.z - rotated.z;
      expect(Math.abs(dx * c - dz * s)).toBeLessThanOrEqual(rotated.size / 2 + 1e-6);
      expect(Math.abs(dx * s + dz * c)).toBeLessThanOrEqual(rotated.size / 2 + 1e-6);
    }
  });

  it('stejné políčko = stejné keře', () => {
    expect(vineSpots(square, 0.3)).toEqual(vineSpots(square, 0.3));
  });
});

describe('vzhled keřů', () => {
  const base = { bearing: true, vintageDone: false };
  it('rok 1–2 mladé keře, hrozny jen od 1. 9. do sklizně', () => {
    expect(vineStage({ ...base, year: 1, month: 9, bearing: false })).toBe('young');
    expect(vineStage({ ...base, year: 2, month: 9, bearing: false })).toBe('young');
    expect(vineStage({ ...base, year: 3, month: 8 })).toBe('adult');
    expect(vineStage({ ...base, year: 3, month: 9 })).toBe('grapes');
    expect(vineStage({ ...base, year: 6, month: 10 })).toBe('grapes');
    expect(vineStage({ ...base, year: 6, month: 10, vintageDone: true })).toBe('adult');
    expect(vineStage({ ...base, year: 6, month: 11 })).toBe('adult');
    expect(vineStage({ ...base, year: 6, month: 1 })).toBe('adult');
  });
});

describe('výsadba', () => {
  it('nejdřív kůly, pak sazenice; vysazený čtverec má všechno', () => {
    expect(vineyardProgress(0, 20)).toEqual({ stakes: 0, plants: 0 });
    const half = vineyardProgress(0.5, 20);
    expect(half.stakes).toBe(20);
    expect(half.plants).toBe(0);
    const late = vineyardProgress(0.75, 20);
    expect(late.plants).toBeGreaterThan(0);
    expect(late.plants).toBeLessThan(20);
    expect(vineyardProgress(1, 20)).toEqual({ stakes: 20, plants: 20 });
  });
});
