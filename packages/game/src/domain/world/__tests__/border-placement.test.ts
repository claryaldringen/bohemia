import { describe, expect, it } from 'vitest';
import type { GridCell } from '../../village/people/world-grid';
import { nearestCellAround, sonCellNear } from '../dry-cell';
import { placeCluster, placeNewPlayer, type OccupiedCell } from '../placement';
import { WORLD_BORDER } from '../rules-world';
import { placeSeat } from '../seat-placement';
import { insideWorld } from '../skeleton/border';

// Umístění uvnitř hranice světa (plán mostů, Úloha 2b; Rozhodnutí 24, 25).

const R = WORLD_BORDER.radiusMaps;
const everyDry = (): 'dry' => 'dry';

describe('umístění uvnitř hranice světa', () => {
  it('pozvaný k pánovi u hranice dostane políčko uvnitř', () => {
    const lord: GridCell = { x: R, y: 0 };
    const occupied: OccupiedCell[] = [{ cell: lord, ownerId: 'lord' }];
    const cell = placeNewPlayer(occupied, { kind: 'invited', lordSeat: lord });
    expect(insideWorld(cell)).toBe(true);
  });

  it('pozvaný k pánovi u hranice: i v malém světě jen uvnitř', () => {
    const lord: GridCell = { x: 3, y: 0 };
    const occupied: OccupiedCell[] = [{ cell: lord, ownerId: 'lord' }];
    for (let i = 0; i < 6; i++) {
      const cell = placeNewPlayer(occupied, { kind: 'invited', lordSeat: lord }, 3);
      expect(insideWorld(cell, 3)).toBe(true);
      occupied.push({ cell, ownerId: `p${i}` });
    }
  });

  it('svobodný: v prázdném světě střed, jinak co nejdál – ale uvnitř hranice', () => {
    expect(placeNewPlayer([], { kind: 'independent' })).toEqual({ x: 0, y: 0 });
    const occupied: OccupiedCell[] = [{ cell: { x: 0, y: 0 }, ownerId: 'a' }];
    for (const radius of [5, 12, R]) {
      const cell = placeNewPlayer(occupied, { kind: 'independent' }, radius);
      expect(insideWorld(cell, radius)).toBe(true);
      expect(Math.max(Math.abs(cell.x), Math.abs(cell.y))).toBe(radius);
    }
  });

  it('shluk se přesune jen dovnitř se zachovanými polohami', () => {
    const cluster: GridCell[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    const lord: GridCell = { x: R, y: 0 };
    const { cells } = placeCluster([{ cell: lord, ownerId: 'lord' }], cluster, {
      kind: 'invited',
      lordSeat: lord,
    });
    for (const c of cells) expect(insideWorld(c)).toBe(true);
    const [a, b, c] = cells;
    expect(b!.x - a!.x).toBe(1);
    expect(c!.y - a!.y).toBe(1);
  });

  it('plný svět (malý poloměr) skončí chybou', () => {
    const occupied: OccupiedCell[] = [];
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++) occupied.push({ cell: { x, y }, ownerId: `${x},${y}` });
    expect(() => placeNewPlayer(occupied, { kind: 'independent' }, 1)).toThrow();
    expect(() =>
      placeSeat({
        occupied,
        request: { kind: 'independent' },
        slotOf: everyDry,
        counts: {},
        seed: 1,
        radiusMaps: 1,
      }),
    ).toThrow();
  });

  it('umístění daleko od hranice beze změny', () => {
    const lord: GridCell = { x: 10, y: 10 };
    const occupied: OccupiedCell[] = [{ cell: lord, ownerId: 'lord' }];
    const a = placeNewPlayer(occupied, { kind: 'invited', lordSeat: lord });
    const b = placeNewPlayer(occupied, { kind: 'invited', lordSeat: lord }, 1_000_000);
    expect(a).toEqual(b);
  });
});

describe('ves syna a stěhování uvnitř hranice', () => {
  it('políčko za hranicí se nevybere, nejbližší uvnitř ano', () => {
    const from: GridCell = { x: R, y: 0 };
    const target: GridCell = { x: R + 1, y: 0 };
    const cell = nearestCellAround(from, target, () => true);
    expect(cell).not.toBeNull();
    expect(insideWorld(cell!)).toBe(true);
  });

  it('daleko za hranicí – tím směrem odejít nejde', () => {
    const from: GridCell = { x: R, y: 0 };
    expect(nearestCellAround(from, { x: R + 50, y: 0 }, () => true)).toBeNull();
    expect(sonCellNear(1, from, { x: R + 50, y: 0 })).toBeNull();
  });

  it('uvnitř beze změny', () => {
    const from: GridCell = { x: 0, y: 0 };
    expect(nearestCellAround(from, { x: 1, y: 0 }, () => true)).toEqual({ x: 1, y: 0 });
  });
});
