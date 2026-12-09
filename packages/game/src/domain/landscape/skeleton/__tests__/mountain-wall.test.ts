import { describe, expect, it } from 'vitest';
import { LANDSCAPE_SIZE } from '../../types';
import { mountainWallZones, WALL_BAND, WALL_FOOTPRINT, WALL_NONE } from '../mountain-wall';
import { MOUNTAIN_WALL } from '../rules-map';
import { isEmptySlice, skeletonKey, type MapSide, type SkeletonSlice } from '../types';

// Zóny stěny hor na okrajové mapě (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 9):
// neprůchozí pás u strany k horám, stopa masivu dál do mapy, mezery u bodů řeky a stezky.

const SIZE = LANDSCAPE_SIZE;
const { bandCells, footprintCells, gapCells } = MOUNTAIN_WALL;

const mountainsSlice = (
  mountains: MapSide[],
  extra: Partial<Pick<SkeletonSlice, 'rivers' | 'trails'>> = {},
): SkeletonSlice => ({
  world: 1,
  rivers: extra.rivers ?? [],
  trails: extra.trails ?? [],
  mountains,
});

const zoneAt = (zones: Uint8Array, x: number, y: number): number => zones[y * SIZE + x]!;

describe('mountainWallZones', () => {
  it('bez mountains samé nuly – i pro výřez uložený dřív', () => {
    const stored: SkeletonSlice = {
      world: 1,
      rivers: [{ side: 'N', at: 40, widthM: 25, flow: 'in' }],
      trails: [{ side: 'S', at: 60 }],
    };
    for (const slice of [null, undefined, stored, { ...stored, mountains: [] }]) {
      const zones = mountainWallZones(slice, SIZE);
      expect(zones).toHaveLength(SIZE * SIZE);
      expect(zones.every((z) => z === WALL_NONE)).toBe(true);
    }
  });

  it('strana N: pás bandCells u okraje je 2, do footprintCells 1, dál 0', () => {
    const zones = mountainWallZones(mountainsSlice(['N']), SIZE);
    for (let y = 0; y < SIZE; y++) {
      const depth = SIZE - 1 - y;
      const expected =
        depth < bandCells ? WALL_BAND : depth < footprintCells ? WALL_FOOTPRINT : WALL_NONE;
      for (const x of [0, 30, 64, 100, SIZE - 1]) expect(zoneAt(zones, x, y)).toBe(expected);
    }
    // ostatní strany nic – jen řádky u severu
    expect(zoneAt(zones, 0, 0)).toBe(WALL_NONE);
    expect(zoneAt(zones, SIZE - 1, 64)).toBe(WALL_NONE);
  });

  it('strany S, E, W: pás od svého okraje', () => {
    const south = mountainWallZones(mountainsSlice(['S']), SIZE);
    expect(zoneAt(south, 64, 0)).toBe(WALL_BAND);
    expect(zoneAt(south, 64, bandCells - 1)).toBe(WALL_BAND);
    expect(zoneAt(south, 64, bandCells)).toBe(WALL_FOOTPRINT);
    expect(zoneAt(south, 64, footprintCells)).toBe(WALL_NONE);
    const east = mountainWallZones(mountainsSlice(['E']), SIZE);
    expect(zoneAt(east, SIZE - 1, 64)).toBe(WALL_BAND);
    expect(zoneAt(east, SIZE - bandCells, 64)).toBe(WALL_BAND);
    expect(zoneAt(east, SIZE - 1 - bandCells, 64)).toBe(WALL_FOOTPRINT);
    expect(zoneAt(east, SIZE - 1 - footprintCells, 64)).toBe(WALL_NONE);
    const west = mountainWallZones(mountainsSlice(['W']), SIZE);
    expect(zoneAt(west, 0, 64)).toBe(WALL_BAND);
    expect(zoneAt(west, bandCells, 64)).toBe(WALL_FOOTPRINT);
    expect(zoneAt(west, footprintCells, 64)).toBe(WALL_NONE);
  });

  it('mezera ± gapCells kolem bodu stezky a řeky na straně k horám je 0', () => {
    const slice = mountainsSlice(['N'], {
      rivers: [
        { side: 'N', at: 40, widthM: 30, flow: 'out' },
        { side: 'S', at: 50, widthM: 25, flow: 'in' },
      ],
      trails: [
        { side: 'N', at: 90 },
        { side: 'W', at: 64 },
      ],
    });
    const zones = mountainWallZones(slice, SIZE);
    for (const at of [40, 90]) {
      for (let y = SIZE - footprintCells; y < SIZE; y++) {
        for (let x = at - gapCells; x <= at + gapCells; x++) {
          expect(zoneAt(zones, x, y)).toBe(WALL_NONE);
        }
        // hned za mezerou stěna pokračuje
        expect(zoneAt(zones, at - gapCells - 1, y)).not.toBe(WALL_NONE);
        expect(zoneAt(zones, at + gapCells + 1, y)).not.toBe(WALL_NONE);
      }
      expect(zoneAt(zones, at + gapCells + 1, SIZE - 1)).toBe(WALL_BAND);
    }
    // bod na straně bez hor mezeru na severu nedělá
    expect(zoneAt(zones, 60, SIZE - 1)).toBe(WALL_BAND);
  });

  it('roh N + E: pás souvislý přes roh', () => {
    const zones = mountainWallZones(mountainsSlice(['N', 'E']), SIZE);
    // každé políčko pásu u severu i u východu je 2 – i v rohu, kde se pásy potkají
    for (let k = 0; k < SIZE; k++) {
      for (let d = 0; d < bandCells; d++) {
        expect(zoneAt(zones, k, SIZE - 1 - d)).toBe(WALL_BAND);
        expect(zoneAt(zones, SIZE - 1 - d, k)).toBe(WALL_BAND);
      }
    }
    // roh mimo pás: stopa obou masivů, jinde jen stopa jedné strany
    expect(zoneAt(zones, SIZE - 1 - bandCells, SIZE - 1 - bandCells)).toBe(WALL_FOOTPRINT);
    expect(zoneAt(zones, 64, 64)).toBe(WALL_NONE);
    // pořadí stran ve výřezu nemění zóny
    expect(mountainWallZones(mountainsSlice(['E', 'N']), SIZE)).toEqual(zones);
  });
});

describe('výřez s horami', () => {
  it('isEmptySlice – null, nebo bez řek, stezek i hor', () => {
    expect(isEmptySlice(null)).toBe(true);
    expect(isEmptySlice(undefined)).toBe(true);
    expect(isEmptySlice({ world: 1, rivers: [], trails: [] })).toBe(true);
    expect(isEmptySlice({ world: 1, rivers: [], trails: [], mountains: [] })).toBe(true);
    expect(isEmptySlice(mountainsSlice(['S']))).toBe(false);
    expect(isEmptySlice({ world: 1, rivers: [], trails: [{ side: 'N', at: 30 }] })).toBe(false);
  });

  it('skeletonKey přidá hory jen s položkou – výřez uložený dřív má klíč jako dřív', () => {
    const stored: SkeletonSlice = { world: 1, rivers: [], trails: [{ side: 'N', at: 30 }] };
    expect(skeletonKey(stored)).toBe('w1;r;tN30');
    expect(skeletonKey({ ...stored, mountains: [] })).toBe('w1;r;tN30');
    expect(skeletonKey({ ...stored, mountains: ['W', 'N'] })).toBe('w1;r;tN30;mNW');
    expect(skeletonKey(mountainsSlice(['S']))).toBe('w1;r;t;mS');
  });
});
