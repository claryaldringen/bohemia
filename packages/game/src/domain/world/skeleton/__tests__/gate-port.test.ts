import { describe, expect, it } from 'vitest';
import { MOUNTAIN_PASS } from '../../../landscape/premium/relief';
import { passFits } from '../../../landscape/skeleton/pass-entry';
import { MOUNTAIN_WALL } from '../../../landscape/skeleton/rules-map';
import type { MapSide, SkeletonSlice } from '../../../landscape/skeleton/types';
import { LANDSCAPE_SIZE } from '../../../landscape/types';
import type { GridCell } from '../../../village/people/world-grid';
import { borderGates, isMountain, mountainSides, SKELETON, skeletonSlice, worldSeatSlot } from '..';

// Bod stezky brány k horám (plán 2026-12-09-mountain-border, otázka 3 – návrh Clauda, technika):
// na hraně přechodu brány a první hory leží aspoň `gateMargin` od rohu mapy, aby se průlom
// průsmyku vešel na stranu hor; brána, kde se průlom nevejde, průsmyk nenabízí (`worldSeatSlot`).

const SEEDS = [1, 2, 3, 500_001, 20_270_101] as const;

const STEP: Readonly<Record<MapSide, readonly [number, number]>> = {
  N: [0, 1],
  E: [1, 0],
  S: [0, -1],
  W: [-1, 0],
};
const OPPOSITE: Readonly<Record<MapSide, MapSide>> = { N: 'S', S: 'N', E: 'W', W: 'E' };
/** Sousední strany u začátku a konce strany (`at` od západu u N, S a od jihu u E, W). */
const ENDS: Readonly<Record<MapSide, readonly [MapSide, MapSide]>> = {
  N: ['W', 'E'],
  S: ['W', 'E'],
  E: ['S', 'N'],
  W: ['S', 'N'],
};

const neighbour = (cell: GridCell, side: MapSide): GridCell => ({
  x: cell.x + STEP[side][0],
  y: cell.y + STEP[side][1],
});

describe('bod stezky brány k horám', () => {
  it('odstup od rohu je rohový odstup průlomu průsmyku (MOUNTAIN_PASS.cornerGapCells)', () => {
    expect(SKELETON.port.gateMargin).toBe(MOUNTAIN_PASS.cornerGapCells);
  });

  it('na hraně přechodu a první hory leží gateMargin … 127 − gateMargin, z obou stran stejně (5 seedů)', () => {
    const { gateMargin } = SKELETON.port;
    const { footprintCells } = MOUNTAIN_WALL;
    for (const seed of SEEDS) {
      for (const gate of borderGates(seed)) {
        const crossing = skeletonSlice(seed, gate.crossing)!;
        const toMountains = crossing.trails.filter((t) =>
          isMountain(seed, neighbour(gate.crossing, t.side)),
        );
        // přechod na křižovatce vede do hor i dvěma stranami
        expect(toMountains.length, `${seed} ${gate.crossing.x},${gate.crossing.y}`).toBeGreaterThan(
          0,
        );
        const mountains = mountainSides(seed, gate.crossing);
        for (const port of toMountains) {
          const [low, high] = ENDS[port.side];
          // v rohu kotliny mimo stopu stěny sousední strany k horám
          const first = mountains.includes(low) ? footprintCells : gateMargin;
          const last =
            LANDSCAPE_SIZE - 1 - (mountains.includes(high) ? footprintCells : gateMargin);
          const where = `${seed} ${gate.crossing.x},${gate.crossing.y} ${port.side}${port.at}`;
          expect(port.at, where).toBeGreaterThanOrEqual(first);
          expect(port.at, where).toBeLessThanOrEqual(last);
          // první hora čte stejnou hranu
          const mountain = skeletonSlice(seed, neighbour(gate.crossing, port.side))!;
          expect(mountain.trails).toContainEqual({ side: OPPOSITE[port.side], at: port.at });
        }
      }
    }
  });

  it('brána u rohu z měření (seed 2, 97,34 – stezka k horám dřív E24): průlom na straně hor', () => {
    const cell = { x: 97, y: 34 };
    expect(borderGates(2).some((g) => g.cell.x === cell.x && g.cell.y === cell.y)).toBe(true);
    const slice = skeletonSlice(2, cell)!;
    expect(slice.mountains).toEqual(['E']);
    const east = slice.trails.find((t) => t.side === 'E')!;
    expect(east.at).toBeGreaterThanOrEqual(SKELETON.port.gateMargin);
    expect(passFits(slice, LANDSCAPE_SIZE, MOUNTAIN_PASS.cornerGapCells)).toBe(true);
    expect(worldSeatSlot(2, cell, slice)).toBe('trail');
  });

  it('každá brána 5 seedů průsmyk buď nabízí a průlom se vejde, nebo ho nenabízí', () => {
    let offered = 0;
    let gates = 0;
    for (const seed of SEEDS) {
      for (const gate of borderGates(seed)) {
        gates++;
        const slice = skeletonSlice(seed, gate.cell);
        if (worldSeatSlot(seed, gate.cell, slice) !== 'trail') continue;
        offered++;
        expect(
          passFits(slice!, LANDSCAPE_SIZE, MOUNTAIN_PASS.cornerGapCells),
          `${seed} ${gate.cell.x},${gate.cell.y}`,
        ).toBe(true);
        // stezka k horám (je-li) leží dost daleko od rohu – průlom na straně hor
        for (const side of mountainSides(seed, gate.cell)) {
          const port = slice!.trails.find((t) => t.side === side);
          if (port) expect(port.at).toBeGreaterThanOrEqual(MOUNTAIN_PASS.cornerGapCells);
        }
      }
    }
    // Průsmyk nenabízejí jen brány na mapě s řekou, na křižovatce a na konci stezky (`seatSlot`
    // není stezka – 5 ze 155) a brána posunutá dovnitř s oběma stezkami u rohů (seed 1, −88,−6).
    expect(offered / gates).toBeGreaterThan(0.9);
  });

  it('brána, kde se průlom nevejde (stezka k horám u rohu, druhá naproti horám), průsmyk nenabízí', () => {
    const gate = borderGates(1)[0]!;
    const real = skeletonSlice(1, gate.cell)!;
    expect(worldSeatSlot(1, gate.cell, real)).toBe('trail');
    const corner: SkeletonSlice = {
      world: real.world,
      rivers: [],
      trails: [
        { side: 'N', at: 20 },
        { side: 'S', at: 60 },
      ],
      mountains: ['N'],
    };
    expect(passFits(corner, LANDSCAPE_SIZE, MOUNTAIN_PASS.cornerGapCells)).toBe(false);
    expect(worldSeatSlot(1, gate.cell, corner)).toBeNull();
    // obě stezky u rohů – žádný bod pro průlom
    const none: SkeletonSlice = { ...corner, trails: [corner.trails[0]!, { side: 'S', at: 110 }] };
    expect(passFits(none, LANDSCAPE_SIZE, MOUNTAIN_PASS.cornerGapCells)).toBe(false);
    // stezka k horám u rohu, druhá na boku – průlom na boku, ves se vejde do rohu naproti
    const side: SkeletonSlice = { ...corner, trails: [corner.trails[0]!, { side: 'W', at: 64 }] };
    expect(passFits(side, LANDSCAPE_SIZE, MOUNTAIN_PASS.cornerGapCells)).toBe(true);
    // roh kotliny (hory N a E): průlom N87 leží ve stopě stěny E (`footprintCells` od rohu) –
    // potok z průlomu se okraje v mezeře nedotkne; N70 už mimo stopu
    const basin = (at: number): SkeletonSlice => ({
      ...corner,
      trails: [
        { side: 'N', at },
        { side: 'S', at: 60 },
      ],
      mountains: ['N', 'E'],
    });
    expect(passFits(basin(87), LANDSCAPE_SIZE, MOUNTAIN_PASS.cornerGapCells)).toBe(false);
    expect(worldSeatSlot(1, gate.cell, basin(87))).toBeNull();
    expect(passFits(basin(70), LANDSCAPE_SIZE, MOUNTAIN_PASS.cornerGapCells)).toBe(true);
  });
});
