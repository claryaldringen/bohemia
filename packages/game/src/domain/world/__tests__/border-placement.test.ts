import { describe, expect, it } from 'vitest';
import type { GridCell } from '../../village/people/world-grid';
import { nearestCellAround, sonCellNear } from '../dry-cell';
import { placeCluster, placeNewPlayer, type OccupiedCell } from '../placement';
import { WORLD_BORDER } from '../rules-world';
import { placeSeat } from '../seat-placement';
import {
  circleShape,
  insideWorld,
  isMountain,
  worldMask,
  worldShape,
} from '../skeleton/world-mask';

// Umístění uvnitř hranice světa (plán mostů, Úloha 2b; Rozhodnutí 24, 25).

const R = WORLD_BORDER.radiusMaps;
/** Dřívější kruhová hranice o poloměru `R` – umístění u ní beze změny. */
const CIRCLE = circleShape(R);
const everyDry = (): 'dry' => 'dry';

describe('umístění uvnitř hranice světa', () => {
  it('pozvaný k pánovi u hranice dostane políčko uvnitř', () => {
    const lord: GridCell = { x: R, y: 0 };
    const occupied: OccupiedCell[] = [{ cell: lord, ownerId: 'lord' }];
    const cell = placeNewPlayer(occupied, { kind: 'invited', lordSeat: lord }, CIRCLE);
    expect(CIRCLE.inside(cell)).toBe(true);
  });

  it('pozvaný k pánovi u hor dostane mapu uvnitř, ne horu', () => {
    const mask = worldMask(1);
    // pán na hraniční mapě východně od středu – za ní hory
    let x = 0;
    while (mask.inside({ x: x + 1, y: 0 })) x++;
    const lord: GridCell = { x, y: 0 };
    const occupied: OccupiedCell[] = [{ cell: lord, ownerId: 'lord' }];
    for (let i = 0; i < 6; i++) {
      const cell = placeNewPlayer(occupied, { kind: 'invited', lordSeat: lord }, worldShape(1));
      expect(mask.inside(cell)).toBe(true);
      expect(isMountain(1, cell)).toBe(false);
      occupied.push({ cell, ownerId: `p${i}` });
    }
  });

  it('pozvaný k pánovi u hranice: i v malém světě jen uvnitř', () => {
    const lord: GridCell = { x: 3, y: 0 };
    const occupied: OccupiedCell[] = [{ cell: lord, ownerId: 'lord' }];
    for (let i = 0; i < 6; i++) {
      const cell = placeNewPlayer(occupied, { kind: 'invited', lordSeat: lord }, circleShape(3));
      expect(circleShape(3).inside(cell)).toBe(true);
      occupied.push({ cell, ownerId: `p${i}` });
    }
  });

  it('svobodný: v prázdném světě střed, jinak co nejdál – ale uvnitř hranice', () => {
    expect(placeNewPlayer([], { kind: 'independent' }, CIRCLE)).toEqual({ x: 0, y: 0 });
    const occupied: OccupiedCell[] = [{ cell: { x: 0, y: 0 }, ownerId: 'a' }];
    for (const radius of [5, 12, R]) {
      const cell = placeNewPlayer(occupied, { kind: 'independent' }, circleShape(radius));
      expect(circleShape(radius).inside(cell)).toBe(true);
      expect(cell.x * cell.x + cell.y * cell.y).toBe(radius * radius);
    }
  });

  it('shluk se přesune jen dovnitř se zachovanými polohami', () => {
    const cluster: GridCell[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    const lord: GridCell = { x: R, y: 0 };
    const { cells } = placeCluster(
      [{ cell: lord, ownerId: 'lord' }],
      cluster,
      { kind: 'invited', lordSeat: lord },
      undefined,
      CIRCLE,
    );
    for (const c of cells) expect(CIRCLE.inside(c)).toBe(true);
    const [a, b, c] = cells;
    expect(b!.x - a!.x).toBe(1);
    expect(c!.y - a!.y).toBe(1);
  });

  it('plný svět (malý poloměr) skončí chybou', () => {
    const occupied: OccupiedCell[] = [];
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++) occupied.push({ cell: { x, y }, ownerId: `${x},${y}` });
    expect(() => placeNewPlayer(occupied, { kind: 'independent' }, circleShape(1))).toThrow();
    expect(() =>
      placeSeat({
        occupied,
        request: { kind: 'independent' },
        slotOf: everyDry,
        counts: {},
        seed: 1,
        world: circleShape(1),
      }),
    ).toThrow();
  });

  it('umístění daleko od hranice beze změny', () => {
    const lord: GridCell = { x: 10, y: 10 };
    const occupied: OccupiedCell[] = [{ cell: lord, ownerId: 'lord' }];
    const a = placeNewPlayer(occupied, { kind: 'invited', lordSeat: lord }, CIRCLE);
    const b = placeNewPlayer(occupied, { kind: 'invited', lordSeat: lord }, circleShape(1_000_000));
    expect(a).toEqual(b);
  });
});

describe('ves syna a stěhování uvnitř hranice', () => {
  const SEED = 1;
  /** Hraniční mapa východně od středu – za ní hora. */
  const edge = (): GridCell => {
    let x = 0;
    while (insideWorld(SEED, { x: x + 1, y: 0 })) x++;
    return { x, y: 0 };
  };

  it('hora za hranicí se nevybere, nejbližší mapa uvnitř ano', () => {
    const from = edge();
    const target: GridCell = { x: from.x + 1, y: 0 };
    expect(isMountain(SEED, target)).toBe(true);
    const cell = nearestCellAround(SEED, from, target, () => true);
    expect(cell).not.toBeNull();
    expect(insideWorld(SEED, cell!)).toBe(true);
  });

  it('daleko za hranicí – tím směrem odejít nejde', () => {
    const from = edge();
    const far = { x: from.x + 50, y: 0 };
    expect(nearestCellAround(SEED, from, far, () => true)).toBeNull();
    expect(sonCellNear(SEED, from, far)).toBeNull();
  });

  it('uvnitř beze změny', () => {
    const from: GridCell = { x: 0, y: 0 };
    expect(nearestCellAround(SEED, from, { x: 1, y: 0 }, () => true)).toEqual({ x: 1, y: 0 });
  });
});
