import { describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  generateAcceptedLandscape,
  generateLandscapeAttempt,
  skeletonKey,
  type SkeletonSlice,
} from '../../domain/landscape';
import { MARCH_STEEP, marchCellAt } from '../../domain/war';
import { cellLandscapeSeed, mountainSides, skeletonSlice, worldMask } from '../../domain/world';
import type { GridCell } from '../../domain/village/people/world-grid';
import {
  cellSkeletonVersions,
  emptyCellLandscape,
  emptyCellMarchGrid,
  settledCellLandscape,
} from '../cell-landscape';
import { settlementLandscape } from '../enter-game';
import type { Settlement } from '../settlements';

// Krajina prázdného políčka pro tažení (war.md – Pohyb – mapu po mapě).

describe('krajina políčka světa', () => {
  it('prázdné políčko má tutéž krajinu, jakou by dostala nová ves', () => {
    const cell = { x: 2, y: -1 };
    const empty = emptyCellLandscape(7, cell);
    const village = generateAcceptedLandscape(cellLandscapeSeed(7, cell));
    expect(empty.seed).toBe(village.seed);
    expect(empty.landscape.heights).toEqual(village.landscape.heights);
    expect(empty.obstacles.count).toBeGreaterThan(0);
    const settled = settledCellLandscape(empty.seed, CURRENT_LAYER_VERSIONS);
    expect(settled.landscape.surface).toEqual(empty.landscape.surface);
  });

  it('mřížka pochodu prázdného políčka pokryje celou mapu', () => {
    const grid = emptyCellMarchGrid(7, { x: 0, y: 1 });
    expect(grid.width * grid.cellM).toBe(1920);
    expect(grid.pace.some((p) => p > 0)).toBe(true);
  });

  // seed světa 1: políčkem (−3, 9) teče řeka kostry, (−3, 8) vedle je suché (world.md – Kostra)
  const RIVER_WORLD = 1;
  const riverCell = { x: -3, y: 9 };

  it('verze vrstev podle výřezu: s kostrou `skeleton: 1`, suchá mapa bez ní', () => {
    const slice = skeletonSlice(RIVER_WORLD, riverCell);
    expect(slice?.rivers.length).toBeGreaterThan(0);
    expect(cellSkeletonVersions(slice)).toEqual({ ...CURRENT_LAYER_VERSIONS, skeleton: 1 });
    expect(cellSkeletonVersions(null)).toBe(CURRENT_LAYER_VERSIONS);
    expect(cellSkeletonVersions(null, { ...CURRENT_LAYER_VERSIONS, skeleton: 1 })).toEqual(
      CURRENT_LAYER_VERSIONS,
    );
  });

  it('prázdné políčko s řekou kostry má řeku z výřezu; uložený výřez dá tutéž krajinu', () => {
    const slice = skeletonSlice(RIVER_WORLD, riverCell);
    const empty = emptyCellLandscape(RIVER_WORLD, riverCell);
    expect(empty.landscape.rivers?.length).toBeGreaterThan(0);
    expect(empty.landscape.skeleton).toEqual(slice);
    const settled = settledCellLandscape(empty.seed, cellSkeletonVersions(slice), undefined, slice);
    expect(settled.landscape.heights).toEqual(empty.landscape.heights);
    expect(settled.landscape.rivers).toEqual(empty.landscape.rivers);
  });

  it('sídlo bez výřezu na políčku s kostrou má krajinu jako dřív; soused bez vsi má řeku', () => {
    // vývojové sídlo z doby před kostrou (Review Focus 5): `skeleton` null, verze bez `skeleton`
    const seed = cellLandscapeSeed(RIVER_WORLD, riverCell);
    const settlement: Settlement = {
      id: 's',
      ownerId: 'p',
      isSeat: true,
      landscapeSeed: seed,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: riverCell,
      skeleton: null,
      createdAt: new Date(0),
    };
    const landscape = settlementLandscape(settlement);
    expect(landscape).toEqual(generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS));
    expect(landscape.rivers).toBeUndefined();
    expect(landscape.skeleton).toBeUndefined();
    expect(settledCellLandscape(seed, CURRENT_LAYER_VERSIONS).landscape).toEqual(landscape);
    expect(emptyCellLandscape(RIVER_WORLD, riverCell).landscape.rivers?.length).toBeGreaterThan(0);
  });

  // okrajová mapa pod horami (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 8–9)
  /** První políčko uvnitř seedu 1 (od jihu, od západu) se stranou k horám, které vyhoví `ok`. */
  function borderCell(ok: (slice: SkeletonSlice | null, sides: string[]) => boolean): GridCell {
    const mask = worldMask(RIVER_WORLD);
    const { minX, maxX, minY, maxY } = mask.bounds;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const sides = mountainSides(RIVER_WORLD, { x, y });
        if (sides.length > 0 && ok(skeletonSlice(RIVER_WORLD, { x, y }), sides)) return { x, y };
      }
    }
    throw new Error('Políčko u hor nenalezeno.');
  }

  it('suchá mapa u hor: výřez s horami, verze `skeleton: 1`, mřížka pochodu se stěnou', () => {
    const cell = borderCell(
      (s, sides) => s !== null && s.rivers.length + s.trails.length === 0 && sides.length === 1,
    );
    const slice = skeletonSlice(RIVER_WORLD, cell)!;
    expect(slice.mountains).toHaveLength(1);
    expect(cellSkeletonVersions(slice)).toEqual({ ...CURRENT_LAYER_VERSIONS, skeleton: 1 });
    const empty = emptyCellLandscape(RIVER_WORLD, cell);
    expect(empty.landscape.skeleton).toEqual(slice);
    const settled = settledCellLandscape(empty.seed, cellSkeletonVersions(slice), undefined, slice);
    expect(settled.landscape.heights).toEqual(empty.landscape.heights);
    // u okraje strany k horám (bez bodu řeky a stezky – mezera žádná) vojsko neprojde
    const grid = emptyCellMarchGrid(RIVER_WORLD, cell);
    const edge = (grid.width * grid.cellM) / 2 - 1;
    const at = {
      N: { x: 0, z: edge },
      S: { x: 0, z: -edge },
      E: { x: edge, z: 0 },
      W: { x: -edge, z: 0 },
    };
    const flags = grid.flags[marchCellAt(grid, at[slice.mountains![0]!])]!;
    expect(flags & MARCH_STEEP).toBe(MARCH_STEEP);
  });

  it('uložené sídlo bez mountains na políčku u hor má krajinu jako dřív (klíč beze změny)', () => {
    const cell = borderCell((s) => s !== null && s.trails.length > 0 && s.rivers.length === 0);
    const current = skeletonSlice(RIVER_WORLD, cell)!;
    // výřez uložený před hranicí po horách – bez položky `mountains`
    const stored: SkeletonSlice = { world: 1, rivers: current.rivers, trails: current.trails };
    expect(skeletonKey(stored)).not.toContain(';m');
    const versions = cellSkeletonVersions(stored);
    const seed = cellLandscapeSeed(RIVER_WORLD, cell);
    const settlement: Settlement = {
      id: 's',
      ownerId: 'p',
      isSeat: true,
      landscapeSeed: seed,
      layerVersions: versions,
      worldCell: cell,
      skeleton: stored,
      createdAt: new Date(0),
    };
    const landscape = settlementLandscape(settlement);
    expect(landscape).toEqual(generateLandscapeAttempt(seed, versions, undefined, stored));
    expect(landscape.skeleton).toEqual(stored);
    expect(landscape.skeleton?.mountains).toBeUndefined();
  });
});
