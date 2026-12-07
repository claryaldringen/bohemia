import { describe, expect, it } from 'vitest';
import { fightersInRect, pickFighter, type FighterSpot } from '../fight-pick';

// Rovinný průmět: x → x, z → y, výška zvedá nahoru (y − výška · 10).
const project = (x: number, y: number, z: number): { x: number; y: number } => ({
  x: x * 10,
  y: z * 10 - y * 10,
});
const flat = (): number => 0;
const spot = (id: string, x: number, z: number): FighterSpot => ({
  id,
  x,
  z,
  hx: 0,
  hz: 1,
  mounted: false,
  side: 'defend',
});

describe('bojovníci pod kurzorem a v obdélníku (Úloha B6)', () => {
  const spots = [spot('d:1', 10, 10), spot('d:2', 12, 10), spot('a:3', 30, 30)];

  it('pickFighter – nejbližší povolený do 16 px, jinak null', () => {
    expect(pickFighter(spots, 101, 95, project, flat, () => true)?.spot.id).toBe('d:1');
    expect(pickFighter(spots, 110, 95, project, flat, (id) => id !== 'd:1')?.spot.id).toBe('d:2');
    expect(pickFighter(spots, 500, 500, project, flat, () => true)).toBeNull();
  });

  it('fightersInRect – nohy v obdélníku (rohy v libovolném pořadí), jen povolení', () => {
    const rect = { x0: 130, y0: 90, x1: 90, y1: 110 };
    expect(fightersInRect(spots, rect, project, flat, () => true).map((s) => s.id)).toEqual([
      'd:1',
      'd:2',
    ]);
    expect(fightersInRect(spots, rect, project, flat, (id) => id === 'd:2')).toHaveLength(1);
  });
});
