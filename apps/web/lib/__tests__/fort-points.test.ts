import { describe, expect, it } from 'vitest';
import {
  FORT_MIN_POINTS,
  insertPoint,
  movePoint,
  nearestOnLoop,
  nearestPoint,
  removePoint,
  type FortEditPoint,
  appendPoint,
  joinLineEnds,
} from '../fort-points';
import { FORTIFICATIONS } from '@bohemia/game';

// Úprava obvodu opevnění z bodů (fortifications.md – Obvod): přidání bodu klikem na obvod,
// ubrání Ctrl + klikem (nejméně 4), posun tažením.

const square: FortEditPoint[] = [
  [0, 0],
  [20, 0],
  [20, 20],
  [0, 20],
];

describe('body obvodu opevnění', () => {
  it('klik na obvod vloží bod mezi body, mezi kterými obvod vede', () => {
    expect(insertPoint(square, [10, 0.5])).toEqual([
      [0, 0],
      [10, 0.5],
      [20, 0],
      [20, 20],
      [0, 20],
    ]);
    expect(insertPoint(square, [19.5, 12])).toEqual([
      [0, 0],
      [20, 0],
      [19.5, 12],
      [20, 20],
      [0, 20],
    ]);
    expect(insertPoint(square, [0.2, 5])).toEqual([
      [0, 0],
      [20, 0],
      [20, 20],
      [0, 20],
      [0.2, 5],
    ]);
  });

  it('ubrat jde jen nad 4 body', () => {
    expect(FORT_MIN_POINTS).toBe(4);
    expect(removePoint(square, 1)).toBeNull();
    const five = insertPoint(square, [10, 0])!;
    expect(removePoint(five, 1)).toEqual(square);
    expect(removePoint(five, 9)).toBeNull();
  });

  it('posun mění jen tažený bod; nejbližší bod a místo na obvodu', () => {
    expect(movePoint(square, 2, [25, 25])).toEqual([
      [0, 0],
      [20, 0],
      [25, 25],
      [0, 20],
    ]);
    expect(nearestPoint(square, 19, 1, 2)).toBe(1);
    expect(nearestPoint(square, 10, 10, 2)).toBeNull();
    const near = nearestOnLoop([...square, square[0]!], 10, 3);
    expect(near?.point).toEqual([10, 0]);
    expect(near?.distance).toBeCloseTo(3, 9);
  });

  it('trasa úseku jinudy (konce v branách): bod nepřibude mezi konce, ubrat jde až po konce', () => {
    const route: FortEditPoint[] = [
      [0, 0],
      [10, 5],
      [20, 0],
    ];
    // nejblíž spojnici konců (jako u obvodu) – na otevřené trase mezi sousední body
    expect(insertPoint(route, [10, -1], true)).toEqual([
      [0, 0],
      [10, -1],
      [10, 5],
      [20, 0],
    ]);
    expect(nearestOnLoop(route, 10, -1, true)?.distance).toBeGreaterThan(5);
    expect(removePoint(route, 1, 2)).toEqual([
      [0, 0],
      [20, 0],
    ]);
    expect(removePoint([route[0]!, route[2]!], 0, 2)).toBeNull();
  });

  it('hradba přes šíji: klik přidá bod na konec čáry, ubrat jde i poslední, spojení konců', () => {
    const square: FortEditPoint[] = [
      [0, 0],
      [20, 0],
      [20, 20],
      [0, 20],
    ];
    // hráč kliká jednotlivé body – první bod prázdné čáry, další vždy na konec (i blíž začátku)
    expect(appendPoint([], [0, 0])).toEqual([[0, 0]]);
    const line: FortEditPoint[] = [
      [0, 0],
      [10, 0],
      [20, 0],
    ];
    expect(appendPoint(line, [30, 2])).toEqual([...line, [30, 2]]);
    expect(appendPoint(line, [-8, 1])).toEqual([...line, [-8, 1]]);
    const full = Array.from({ length: FORTIFICATIONS.outline.maxPoints }, (_, i): FortEditPoint => [
      i,
      0,
    ]);
    expect(appendPoint(full, [0, 5])).toBeNull();
    // kreslená čára nemá nejmenší počet bodů – Ctrl + klik ubere i poslední
    expect(removePoint(line, 1, 0)).toEqual([
      [0, 0],
      [20, 0],
    ]);
    expect(removePoint([line[0]!], 0, 0)).toEqual([]);
    // bod na čáře přibude jen mezi body, ne mezi konce
    expect(insertPoint(line, [15, 0], true)).toEqual([
      [0, 0],
      [10, 0],
      [15, 0],
      [20, 0],
    ]);
    // konec přetažený na druhý konec zmizí – zbylé body jsou obvod; prostřední bod nespojuje
    const horseshoe: FortEditPoint[] = [...square, [0, 0.5]];
    expect(joinLineEnds(horseshoe, 4)).toEqual(square);
    expect(joinLineEnds(horseshoe, 0)).toEqual(horseshoe.slice(1));
    expect(joinLineEnds(horseshoe, 2)).toBeNull();
    expect(joinLineEnds(line, 0)).toBeNull();
  });
});
