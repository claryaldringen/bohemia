import { withSeatDiscoveries } from '../../domain/world/discoveries';
import { describe, expect, it } from 'vitest';
import { BandFailureError, type Landscape } from '../../domain/landscape';
import {
  cellLandscapeSeed,
  borderGates,
  placeSeat,
  seatSlot,
  skeletonSlice,
  SLOT_TYPES,
  worldSeatSlot,
  type PlacementRequest,
} from '../../domain/world';
import { cellSkeletonVersions } from '../cell-landscape';
import {
  isolatedSeatType,
  PREMIUM_SEAT_VERSIONS,
  seatAt,
  seatOnWorld,
  seatSkeleton,
  type SeatGenerator,
} from '../world-seat';

const WORLD_SEED = 4242;
const REQUEST: PlacementRequest = { kind: 'invited', lordSeat: { x: 3, y: -2 } };
const OCCUPIED = [{ ownerId: 'pan', cell: { x: 3, y: -2 } }];

/** Generátor bez generování – vrátí jen seed a typ; `fail` = kolik prvních volání neprojde pásmem. */
function fakeGenerator(fail: number): {
  generate: SeatGenerator;
  calls: { seed: number; skeleton: unknown; versions: unknown }[];
} {
  const calls: { seed: number; skeleton: unknown; versions: unknown }[] = [];
  const generate: SeatGenerator = (seed, versions, premium, skeleton) => {
    calls.push({ seed, skeleton, versions });
    if (calls.length <= fail) throw new BandFailureError(seed);
    return { seed: seed + 1, landscape: { premium } as unknown as Landscape };
  };
  return { generate, calls };
}

describe('seatOnWorld', () => {
  const input = {
    skeleton: seatSkeleton(WORLD_SEED),
    occupied: OCCUPIED,
    counts: {},
    playerSeed: 7,
  };

  it('místo a typ z placeSeat, krajina ze seedu políčka a jeho výřezu (premium 2)', () => {
    const { generate, calls } = fakeGenerator(0);
    const seat = seatOnWorld(input, REQUEST, generate);
    const expected = placeSeat({
      ...input,
      request: REQUEST,
      slotOf: input.skeleton.slotOf,
      seed: 7,
      world: input.skeleton.world,
    });
    expect({ cell: seat.cell, type: seat.type }).toEqual(expected);
    const slice = skeletonSlice(WORLD_SEED, seat.cell);
    // výřez sídla nese roky novinek políčka (discoveries.md – Kalibrace krajiny)
    expect(seat.skeleton).toEqual(withSeatDiscoveries(slice, WORLD_SEED, seat.cell));
    expect(SLOT_TYPES[seatSlot(slice)!]).toContain(seat.type);
    expect(seat.layerVersions).toEqual(cellSkeletonVersions(slice, PREMIUM_SEAT_VERSIONS));
    expect(seat.layerVersions.premium).toBe(2);
    expect(calls).toEqual([
      {
        seed: cellLandscapeSeed(WORLD_SEED, seat.cell),
        skeleton: seat.skeleton,
        versions: seat.layerVersions,
      },
    ]);
    // ukládá se seed přijatého pokusu
    expect(seat.seed).toBe(cellLandscapeSeed(WORLD_SEED, seat.cell) + 1);
  });

  it('typ na kandidátovi neprojde pásmem ve všech oknech → další kandidát, hráč chybu nevidí', () => {
    const first = seatOnWorld(input, REQUEST, fakeGenerator(0).generate);
    const { generate, calls } = fakeGenerator(1);
    const seat = seatOnWorld(input, REQUEST, generate);
    expect(seat.cell).not.toEqual(first.cell);
    expect({ cell: seat.cell, type: seat.type }).toEqual(
      placeSeat({
        ...input,
        request: REQUEST,
        slotOf: input.skeleton.slotOf,
        seed: 7,
        exclude: [first.cell],
        world: input.skeleton.world,
      }),
    );
    expect(calls.map((c) => c.seed)).toEqual([
      cellLandscapeSeed(WORLD_SEED, first.cell),
      cellLandscapeSeed(WORLD_SEED, seat.cell),
    ]);
  });

  it('jiná chyba než pásmo projde ven; po 8 vyřazených políčkách se vzdá', () => {
    const broken: SeatGenerator = () => {
      throw new RangeError('rozbité');
    };
    expect(() => seatOnWorld(input, REQUEST, broken)).toThrow(RangeError);
    const { generate, calls } = fakeGenerator(Infinity);
    expect(() => seatOnWorld(input, REQUEST, generate)).toThrow(BandFailureError);
    expect(calls).toHaveLength(8);
  });

  it('paměť výřezů vrací stejný výřez jako skeletonSlice', () => {
    const skeleton = seatSkeleton(WORLD_SEED);
    for (const cell of [
      { x: 0, y: 0 },
      { x: 5, y: -3 },
      { x: 0, y: 0 },
    ]) {
      expect(skeleton.sliceOf(cell)).toEqual(skeletonSlice(WORLD_SEED, cell));
      const slice = skeletonSlice(WORLD_SEED, cell);
      expect(skeleton.slotOf(cell)).toBe(worldSeatSlot(WORLD_SEED, cell, slice));
    }
  });

  it('stezka dá místo sídla jen na bráně světa – průsmyk (world-skeleton.md)', () => {
    const skeleton = seatSkeleton(WORLD_SEED);
    const gates = new Set(borderGates(WORLD_SEED).map((g) => `${g.cell.x},${g.cell.y}`));
    const seen = { gate: 0, inner: 0 };
    for (let x = -40; x < 40; x++) {
      for (let y = -40; y < 40; y++) {
        const cell = { x, y };
        if (seatSlot(skeleton.sliceOf(cell)) !== 'trail') continue;
        const gate = gates.has(`${x},${y}`);
        expect(skeleton.slotOf(cell)).toBe(gate ? 'trail' : null);
        seen[gate ? 'gate' : 'inner']++;
      }
    }
    expect(seen.inner).toBeGreaterThan(0);
  });
});

describe('seatAt', () => {
  it('sídlo na daném políčku je totéž, co z něj udělá seatOnWorld', () => {
    const skeleton = seatSkeleton(WORLD_SEED);
    const input = { skeleton, occupied: OCCUPIED, counts: {}, playerSeed: 7 };
    const placed = seatOnWorld(input, REQUEST, fakeGenerator(0).generate);
    const { generate, calls } = fakeGenerator(0);
    expect(seatAt(skeleton, placed.cell, placed.type, generate)).toEqual(placed);
    expect(calls).toHaveLength(1);
  });

  it('typ, který neprojde pásmem, vyhodí BandFailureError – vybírá volající', () => {
    const skeleton = seatSkeleton(WORLD_SEED);
    const { generate } = fakeGenerator(Infinity);
    expect(() => seatAt(skeleton, { x: 2, y: 1 }, 'confluence', generate)).toThrow(
      BandFailureError,
    );
  });
});

describe('isolatedSeatType', () => {
  it('suchá mapa typ nenabízí – odříznuté sídlo je průměrná krajina i s vlastním typem kostry', () => {
    expect(SLOT_TYPES.dry).toEqual([]);
    for (let seed = 0; seed < 30; seed++) expect(isolatedSeatType(seed, {})).toBeNull();
    expect(isolatedSeatType(1, {}, 'confluence')).toBeNull();
    expect(isolatedSeatType(1, { 'mountain-pass': 0 }, 'mountain-pass')).toBeNull();
  });
});
