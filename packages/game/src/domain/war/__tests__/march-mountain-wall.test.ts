import { describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  SURFACE_CODES,
  type Landscape,
  type SkeletonSlice,
} from '../../landscape';
import { MOUNTAIN_WALL } from '../../landscape/skeleton/rules-map';
import { MARCH_STEEP, marchCellAt, marchGrid, type MarchGrid } from '../march-grid';
import { marchPath, marchReachable } from '../march';
import { BASE_AXIS, BASE_STEEP, BASE_TRAIL, marchTerrain } from '../march-terrain';

// Stěna hor na okrajové mapě v mřížce pochodu (world-skeleton.md – Hranice po horách, Rozhodnutí
// plánu 9; war.md – Pohyb – Terén): pás `bandCells` od strany k horám vojsko nepřejde (jako sráz),
// mezerou u bodu řeky a stezky ano.

const SIZE = 128;
const TILE = 15;
const HALF = (SIZE * TILE) / 2;
/** Střed políčka mapy ve světě (m) – sever = +z. */
const tileX = (tx: number): number => -HALF + (tx + 0.5) * TILE;
const { bandCells, gapCells } = MOUNTAIN_WALL;

/** Rovná louka bez lesa a překážek s výřezem `skeleton`. */
function flat(skeleton: SkeletonSlice): Landscape {
  return {
    size: SIZE,
    cellSizeM: TILE,
    heights: new Float32Array(SIZE * SIZE),
    surface: new Uint8Array(SIZE * SIZE).fill(SURFACE_CODES.meadow),
    fertility: new Uint8Array(SIZE * SIZE),
    villageSite: { x: 64, y: 64 },
    stream: [],
    obstacleLayer: null,
    skeleton,
  };
}

/** Buňky pochodu v řádcích políček pásu u severu (hloubka < bandCells), sloupec políčka `tx`. */
function bandCellsAt(grid: MarchGrid, tx: number): number[] {
  const cells: number[] = [];
  const perTile = TILE / grid.cellM;
  for (let ty = SIZE - bandCells; ty < SIZE; ty++) {
    for (let a = 0; a < perTile; a++) {
      for (let b = 0; b < perTile; b++) {
        cells.push(
          marchCellAt(grid, {
            x: -HALF + tx * TILE + (a + 0.5) * grid.cellM,
            z: -HALF + ty * TILE + (b + 0.5) * grid.cellM,
          }),
        );
      }
    }
  }
  return cells;
}

/** FNV-1a otisk bajtů. */
function fnv(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

describe('stěna hor v mřížce pochodu', () => {
  it('rovná mapa: pás u strany k horám neprůchozí, mezerou u bodu řeky k okraji', () => {
    const grid = marchGrid(
      flat({
        world: 1,
        rivers: [{ side: 'N', at: 64, widthM: 30, flow: 'out' }],
        trails: [],
        mountains: ['N'],
      }),
      null,
      null,
    );
    for (const tx of [0, 20, 64 - gapCells - 1, 64 + gapCells + 1, SIZE - 1]) {
      for (const c of bandCellsAt(grid, tx)) expect(grid.flags[c]! & MARCH_STEEP).toBe(MARCH_STEEP);
    }
    for (const tx of [64 - gapCells, 64, 64 + gapCells]) {
      for (const c of bandCellsAt(grid, tx)) expect(grid.pace[c]).toBeGreaterThan(0);
    }
    const centre = { x: 0, z: 0 };
    // k okraji mezerou ano, vedle mezery ne; pod pásem po celé šířce mapy
    expect(marchPath(grid, centre, { x: tileX(64), z: HALF - 2 })).not.toBeNull();
    expect(marchReachable(grid, centre, { x: tileX(20), z: HALF - 2 })).toBe(false);
    expect(marchPath(grid, centre, { x: tileX(20), z: HALF - bandCells * TILE - 10 })).not.toBe(
      null,
    );
  });

  it('buňky pochodu v pásu stěny neprůchozí, v mezeře u stezky průchozí', () => {
    const slice: SkeletonSlice = {
      world: 1,
      rivers: [],
      trails: [
        { side: 'N', at: 64 },
        { side: 'S', at: 60 },
      ],
      mountains: ['N'],
    };
    const landscape = generateLandscape(
      5,
      { ...CURRENT_LAYER_VERSIONS, skeleton: 1 },
      undefined,
      slice,
    );
    expect(landscape.skeleton?.mountains).toEqual(['N']);
    // bez lesa – hustý les by trasu zavřel, test hlídá stěnu
    const open: Landscape = {
      ...landscape,
      surface: landscape.surface.map((s) =>
        s === SURFACE_CODES.forest ? SURFACE_CODES.meadow : s,
      ),
    };
    const grid = marchGrid(open, null, null);
    const terrain = marchTerrain(open);
    for (const tx of [0, 30, 64 - gapCells - 1, 64 + gapCells + 1, 100, SIZE - 1]) {
      for (const c of bandCellsAt(grid, tx)) {
        expect(terrain.base[c]! & BASE_STEEP).toBe(BASE_STEEP);
        // průsek stezky krajiny pás otevře jen tam, kudy vede (od bodu v mezeře šikmo do mapy)
        if ((terrain.base[c]! & (BASE_TRAIL | BASE_AXIS)) === 0) expect(grid.pace[c]).toBe(0);
      }
    }
    const village = { x: tileX(landscape.villageSite.x), z: tileX(landscape.villageSite.y) };
    // stezkou mezerou k bodu na severu
    expect(marchPath(grid, village, { x: tileX(64), z: HALF - 2 })).not.toBeNull();
    expect(marchReachable(grid, village, { x: tileX(20), z: HALF - 2 })).toBe(false);
    expect(marchReachable(grid, village, { x: tileX(110), z: HALF - 2 })).toBe(false);
  });

  it('výřez bez mountains – mřížka pochodu bit po bitu jako dřív', () => {
    const slice: SkeletonSlice = {
      world: 1,
      rivers: [],
      trails: [
        { side: 'N', at: 64 },
        { side: 'S', at: 60 },
      ],
    };
    const landscape = generateLandscape(
      5,
      { ...CURRENT_LAYER_VERSIONS, skeleton: 1 },
      undefined,
      slice,
    );
    const base = marchTerrain(landscape).base;
    // otisk terénu pochodu před stěnou hor (9. 12. 2026: 19e2284f); 22. 12. 2026 – úzké mezery
    // mezi srázy jsou sráz (`closeSteepGaps`)
    expect(fnv(base)).toBe('5acbbfa7');
    const empty: Landscape = { ...landscape, skeleton: { ...slice, mountains: [] } };
    expect(marchTerrain(empty).base).toEqual(base);
  });
});
