import { describe, expect, it } from 'vitest';
import { generateAcceptedLandscape } from '../generate';
import { buildRelief, SUN_RAYS } from '../relief';
import {
  CLIMB_SLOPE,
  SLOPE_GRID_PER_TILE,
  slopeAtGrid,
  slopeAtWorld,
  type SlopeGround,
} from '../steep';
import { maxSlopeIn, sunSlopeAt } from '../sun-slope';
import type { Landscape } from '../types';
import { tileCenterWorld } from '../world';

const SIZE = 16;
const CELL = 15;

/** Střed políčka (x, y) malé krajiny. */
function center(x: number, y: number): { x: number; z: number } {
  return { x: -(SIZE * CELL) / 2 + (x + 0.5) * CELL, z: -(SIZE * CELL) / 2 + (y + 0.5) * CELL };
}

/** Malá krajina s výškami políček z funkce středu políčka (x, z – m). */
function ground(height: (x: number, z: number) => number): SlopeGround & { heights: Float32Array } {
  const heights = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const c = center(x, y);
      heights[y * SIZE + x] = height(c.x, c.z);
    }
  }
  return { size: SIZE, cellSizeM: CELL, heights };
}

/** Rovina klesající o `slope` (m/m) ve směru (dx, dz). */
function plane(slope: number, dx: number, dz: number): SlopeGround {
  const length = Math.hypot(dx, dz);
  return ground((x, z) => 100 - (slope * (x * dx + z * dz)) / length);
}

/** Rovina, jen políčko (x + dx, y + dy) zvednuté o `height` m. */
function raised(x: number, y: number, dx: number, dy: number, height: number): SlopeGround {
  const g = ground(() => 0);
  g.heights[(y + dy) * SIZE + (x + dx)] = height;
  return g;
}

/** Vodorovný směr ke slunci (opačný ke směru paprsků). */
const SUN_LENGTH = Math.hypot(SUN_RAYS.x, SUN_RAYS.z);
const SUN = { x: -SUN_RAYS.x / SUN_LENGTH, z: -SUN_RAYS.z / SUN_LENGTH };

/** Rohy políčka (x, y) malé krajiny. */
function tileCorners(x: number, y: number): [number, number][] {
  const c = center(x, y);
  const h = CELL / 2;
  return [
    [c.x - h, c.z - h],
    [c.x + h, c.z - h],
    [c.x + h, c.z + h],
    [c.x - h, c.z + h],
  ];
}

/** Rohy čtverce o straně políčka natočeného o 45° kolem středu políčka (x, y). */
function diamondCorners(x: number, y: number): [number, number][] {
  const c = center(x, y);
  const r = (CELL / 2) * Math.SQRT2;
  return [
    [c.x + r, c.z],
    [c.x, c.z + r],
    [c.x - r, c.z],
    [c.x, c.z - r],
  ];
}

let real: Landscape | undefined;
/** Skutečná krajina s kopci (jednou na soubor). */
function realLandscape(): Landscape {
  real ??= generateAcceptedLandscape(1).landscape;
  return real;
}

describe('sunSlopeAt', () => {
  it('rovina se spádem k +x+z je svah ke slunci, k −x od slunce', () => {
    const toSun = sunSlopeAt(plane(0.1, 1, 1), 0, 0);
    expect(toSun.slope).toBeCloseTo(0.1, 6);
    expect(toSun.sunward).toBeCloseTo(0.1 * (SUN.x + SUN.z) * Math.SQRT1_2, 6);
    expect(toSun.sunward).toBeGreaterThan(0.09);
    const away = sunSlopeAt(plane(0.1, -1, 0), 0, 0);
    expect(away.slope).toBeCloseTo(0.1, 6);
    expect(away.sunward).toBeCloseTo(-0.1 * SUN.x, 6);
  });

  it('sklon ke slunci má týž směr jako osluněné svahy flóry (`buildRelief`)', () => {
    for (const [dx, dz] of [
      [1, 0],
      [0, 1],
      [-1, 1],
      [1, -2],
    ] as const) {
      const g = plane(0.08, dx, dz);
      expect(sunSlopeAt(g, 20, -10).sunward).toBeCloseTo(buildRelief(g).sunwardAt(20, -10), 5);
    }
  });

  it('rovina beze spádu nemá sklon ani svah ke slunci (bez záporné nuly)', () => {
    const flat = sunSlopeAt(
      ground(() => 10),
      0,
      0,
    );
    expect(Object.is(flat.slope, 0)).toBe(true);
    expect(Object.is(flat.sunward, 0)).toBe(true);
  });

  it('sklon je bit po bitu `slopeAtWorld` – na skutečné krajině i za jejím okrajem', () => {
    const landscape = realLandscape();
    const half = (landscape.size * landscape.cellSizeM) / 2;
    for (let i = 0; i < 400; i++) {
      const x = -half - 20 + ((i * 37) % 101) * ((2 * half + 40) / 100);
      const z = -half - 20 + ((i * 53) % 103) * ((2 * half + 40) / 102);
      expect(sunSlopeAt(landscape, x, z).slope).toBe(slopeAtWorld(landscape, x, z));
    }
  });

  it('nezávisí na pořadí dotazů', () => {
    const landscape = realLandscape();
    const cells: { x: number; z: number }[] = [];
    for (let y = 0; y < landscape.size; y += 3) {
      for (let x = 0; x < landscape.size; x += 3) cells.push(tileCenterWorld(landscape, x, y));
    }
    const forward = cells.map((c) => sunSlopeAt(landscape, c.x, c.z));
    const backward = [...cells].reverse().map((c) => sunSlopeAt(landscape, c.x, c.z));
    expect(backward.reverse()).toEqual(forward);
  });
});

describe('maxSlopeIn', () => {
  const gi = 5 * SLOPE_GRID_PER_TILE;

  it('na rovině je to sklon roviny', () => {
    expect(maxSlopeIn(plane(0.12, 1, -1), tileCorners(5, 6))).toBeCloseTo(0.12, 6);
  });

  it('jediný bod nad `CLIMB_SLOPE` – roh na hraně čtverce se počítá', () => {
    // políčko (6, 6) zvednuté: svah roste k rohu políčka (5, 5)
    const g = raised(5, 5, 1, 1, 7);
    const steep: [number, number][] = [];
    for (let dj = -2; dj <= 2; dj++) {
      for (let di = -2; di <= 2; di++) {
        if (slopeAtGrid(g, gi + di, gi + dj) > CLIMB_SLOPE) steep.push([di, dj]);
      }
    }
    expect(steep).toEqual([[2, 2]]);
    expect(sunSlopeAt(g, center(5, 5).x, center(5, 5).z).slope).toBe(0);
    expect(maxSlopeIn(g, tileCorners(5, 5))).toBe(slopeAtGrid(g, gi + 2, gi + 2));
  });

  it('natočený čtverec bere jen body uvnitř natočeného obrysu', () => {
    const corner = raised(5, 5, 1, 1, 9);
    expect(maxSlopeIn(corner, tileCorners(5, 5))).toBeGreaterThan(CLIMB_SLOPE);
    // natočený o 45°: body (2, 2), (2, 1) a (1, 2) leží mimo obrys, (1, 1) uvnitř
    expect(maxSlopeIn(corner, diamondCorners(5, 5))).toBe(slopeAtGrid(corner, gi + 1, gi + 1));
    expect(maxSlopeIn(corner, diamondCorners(5, 5))).toBeLessThan(CLIMB_SLOPE);
    // políčko (6, 5) zvednuté: nejprudší body (1, 0) a (2, 0) leží i v natočeném obrysu
    const side = raised(5, 5, 1, 0, 6);
    expect(slopeAtGrid(side, gi, gi)).toBeLessThan(CLIMB_SLOPE);
    expect(maxSlopeIn(side, diamondCorners(5, 5))).toBe(slopeAtGrid(side, gi + 2, gi));
    expect(maxSlopeIn(side, diamondCorners(5, 5))).toBeGreaterThan(CLIMB_SLOPE);
  });

  it('malý mnohoúhelník mezi body mřížky – sklon bodu nejbližšího těžišti', () => {
    const g = plane(0.07, 0, 1);
    const c = center(4, 4);
    const tiny: [number, number][] = [
      [c.x + 0.5, c.z + 0.5],
      [c.x + 1, c.z + 0.5],
      [c.x + 1, c.z + 1],
    ];
    expect(maxSlopeIn(g, tiny)).toBe(
      slopeAtGrid(g, 4 * SLOPE_GRID_PER_TILE, 4 * SLOPE_GRID_PER_TILE),
    );
  });

  it('čtverec za okrajem krajiny – jen nejbližší bod krajiny', () => {
    const g = plane(0.06, 1, 0);
    expect(maxSlopeIn(g, tileCorners(-1, 3))).toBe(slopeAtGrid(g, 0, 3 * SLOPE_GRID_PER_TILE));
  });
});
