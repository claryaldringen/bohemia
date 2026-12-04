import { describe, expect, it } from 'vitest';
import {
  CLIMB_SLOPE,
  generateAcceptedLandscape,
  SUN_RAYS,
  type Landscape,
  type SlopeGround,
} from '../../../landscape';
import type { SquareGrid } from '../../types';
import { squareCenter } from '../square-grid';
import { vineyardGround, type VineyardGround } from '../vineyard-slope';

const SIZE = 16;
const CELL = 15;
const HALF = (SIZE * CELL) / 2;

/** Malá krajina s výškami políček z funkce středu políčka (x, z – m). */
function ground(height: (x: number, z: number) => number): SlopeGround & { heights: Float32Array } {
  const heights = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      heights[y * SIZE + x] = height(-HALF + (x + 0.5) * CELL, -HALF + (y + 0.5) * CELL);
    }
  }
  return { size: SIZE, cellSizeM: CELL, heights };
}

/** Rovina klesající o `slope` (m/m) ve směru (dx, dz). */
function plane(slope: number, dx: number, dz: number): SlopeGround {
  const length = Math.hypot(dx, dz);
  return ground((x, z) => 100 - (slope * (x * dx + z * dz)) / length);
}

/** Rovina klesající o `slope` ve směru ke slunci pootočeném o `degrees`. */
function fromSun(slope: number, degrees: number): SlopeGround {
  const sun = Math.atan2(-SUN_RAYS.z, -SUN_RAYS.x);
  const angle = sun + (degrees * Math.PI) / 180;
  return plane(slope, Math.cos(angle), Math.sin(angle));
}

/** Rovina, jen políčko (x + dx, y + dy) zvednuté o `height` m. */
function raised(x: number, y: number, dx: number, dy: number, height: number): SlopeGround {
  const g = ground(() => 0);
  g.heights[(y + dy) * SIZE + (x + dx)] = height;
  return g;
}

const CELL_55 = { x: 5, y: 5 };
/** Mřížka natočená o 45° se středem čtverce (0, 0) ve středu políčka (5, 5). */
const DIAMOND: SquareGrid = { x: -HALF + 5.5 * CELL, z: -HALF + 5.5 * CELL, rotation: Math.PI / 4 };

describe('vineyardGround', () => {
  it('rovina se spádem k +x+z o 10 % je svah ke slunci, k −x jinde', () => {
    expect(vineyardGround(plane(0.1, 1, 1), undefined, CELL_55)).toBe('sun');
    expect(vineyardGround(plane(0.1, -1, 0), undefined, CELL_55)).toBe('plain');
    expect(vineyardGround(plane(0.1, 0, -1), undefined, CELL_55)).toBe('plain');
  });

  it('sklon aspoň 5 % – ke slunci o 4 % je jinde, o 6 % ke slunci', () => {
    expect(vineyardGround(fromSun(0.04, 0), undefined, CELL_55)).toBe('plain');
    expect(vineyardGround(fromSun(0.06, 0), undefined, CELL_55)).toBe('sun');
    expect(
      vineyardGround(
        ground(() => 40),
        undefined,
        CELL_55,
      ),
    ).toBe('plain');
  });

  it('spád nejvýš 45° od směru ke slunci – 44° ano, 50° ne (na obě strany)', () => {
    for (const side of [1, -1]) {
      expect(vineyardGround(fromSun(0.1, 44 * side), undefined, CELL_55)).toBe('sun');
      expect(vineyardGround(fromSun(0.1, 50 * side), undefined, CELL_55)).toBe('plain');
    }
  });

  it('svah ke slunci až do `CLIMB_SLOPE`, nad ním neprůchodný', () => {
    expect(vineyardGround(fromSun(CLIMB_SLOPE - 0.01, 0), undefined, CELL_55)).toBe('sun');
    expect(vineyardGround(fromSun(CLIMB_SLOPE + 0.01, 0), undefined, CELL_55)).toBe('steep');
    expect(vineyardGround(plane(CLIMB_SLOPE + 0.01, -1, 0), undefined, CELL_55)).toBe('steep');
  });

  it('jediný bod nad `CLIMB_SLOPE` ve čtverci – neprůchodný, i když střed je rovný', () => {
    // políčko (6, 6) zvednuté o 7 m: nad 0,30 je jen roh čtverce (5, 5) k němu
    const g = raised(5, 5, 1, 1, 7);
    expect(vineyardGround(g, undefined, CELL_55)).toBe('steep');
    // čtverec natočený o 45° roh nemá – zbytek je rovný a mírný
    expect(vineyardGround(raised(5, 5, 1, 1, 9), DIAMOND, { x: 0, y: 0 })).toBe('plain');
    // ze stejné strany zvednutý (6, 5): nejprudší body leží i v natočeném čtverci
    expect(vineyardGround(raised(5, 5, 1, 0, 6), DIAMOND, { x: 0, y: 0 })).toBe('steep');
  });

  it('natočený čtverec se měří ze svého středu', () => {
    const g = plane(0.1, 1, 1);
    const grid: SquareGrid = { x: 7, z: -11, rotation: Math.PI / 12 };
    const cells = [
      { x: 0, y: 0 },
      { x: 2, y: -1 },
      { x: -3, y: 4 },
    ];
    for (const cell of cells) {
      const c = squareCenter(g, grid, cell);
      expect(Math.abs(c.x) < HALF - CELL && Math.abs(c.z) < HALF - CELL).toBe(true);
      expect(vineyardGround(g, grid, cell)).toBe('sun');
    }
  });
});

describe('vineyardGround na skutečné krajině', () => {
  it('má čtverce ke slunci i jinde a nezávisí na pořadí dotazů', () => {
    const landscape: Landscape = generateAcceptedLandscape(1).landscape;
    const grid: SquareGrid = { x: 3, z: -4, rotation: Math.PI / 6 };
    const cells: { x: number; y: number }[] = [];
    for (let y = 0; y < landscape.size; y++) {
      for (let x = 0; x < landscape.size; x++) cells.push({ x, y });
    }
    const forward = cells.map((c) => vineyardGround(landscape, undefined, c));
    const backward = [...cells].reverse().map((c) => vineyardGround(landscape, undefined, c));
    expect(backward.reverse()).toEqual(forward);
    const count = (kind: VineyardGround): number => forward.filter((k) => k === kind).length;
    expect(count('sun')).toBeGreaterThan(0);
    expect(count('plain')).toBeGreaterThan(0);

    // natočená mřížka – tytéž výsledky v obou pořadích
    const rotatedCells = cells.map((c) => ({ x: c.x - 64, y: c.y - 64 }));
    const rotated = rotatedCells.map((c) => vineyardGround(landscape, grid, c));
    const rotatedBack = [...rotatedCells].reverse().map((c) => vineyardGround(landscape, grid, c));
    expect(rotatedBack.reverse()).toEqual(rotated);
    expect(rotated.includes('sun')).toBe(true);
  });
});
