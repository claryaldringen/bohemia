import { describe, expect, it } from 'vitest';
import type { GridCell } from '../../village/people/world-grid';
import { nearestCellAround, sonCellNear } from '../dry-cell';
import {
  cellDistance,
  placeCluster,
  placeNewPlayer,
  seatWorld,
  type OccupiedCell,
  type SeatWorld,
} from '../placement';
import { WORLD, WORLD_BORDER } from '../rules-world';
import { placeSeat } from '../seat-placement';
import { borderGates, isBorderGate } from '../skeleton/border';
import type { SeatSlot } from '../skeleton/sites';
import {
  circleShape,
  insideWorld,
  isMountain,
  mountainSides,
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

// Okrajové mapy pod horami až po ostatních (Martin 9. 12. 2026: „Přeskočit, dokud jsou jinde
// volné“ – world-skeleton.md – Otevřené otázky 5).
describe('okrajové mapy pod horami až po ostatních', () => {
  const SEED = 1;
  const underMountains = (cell: GridCell): boolean => mountainSides(SEED, cell).length > 0;
  /** Hraniční mapa východně od středu – za ní hora. */
  const eastEdge = (): GridCell => {
    let x = 0;
    while (insideWorld(SEED, { x: x + 1, y: 0 })) x++;
    return { x, y: 0 };
  };
  /** Každá mapa nabízí brod (suchá mapa sídlo hráče nedostane). */
  const anyFord = (): SeatSlot => 'ford';
  /** Malý svět: kruh 12 map, okrajové jsou dál než 6 map od středu. */
  const SMALL: SeatWorld = {
    ...circleShape(12),
    lastResort: (c) => c.x * c.x + c.y * c.y > 36,
  };
  /** Malý svět s obsazeným celým vnitřkem (bez okrajových map). */
  const innerFull = (): OccupiedCell[] => {
    const occupied: OccupiedCell[] = [];
    for (let x = -6; x <= 6; x++)
      for (let y = -6; y <= 6; y++)
        if (x * x + y * y <= 36) occupied.push({ cell: { x, y }, ownerId: `${x},${y}` });
    return occupied;
  };

  it('tvar pro sídla: vnitřek masky, okrajová mapa pod horami až nakonec, brána ne', () => {
    const world = seatWorld(SEED);
    const mask = worldMask(SEED);
    expect(world.bounds).toEqual(mask.bounds);
    let edge = 0;
    for (let y = mask.bounds.minY; y <= mask.bounds.maxY; y += 3)
      for (let x = mask.bounds.minX; x <= mask.bounds.maxX; x += 3) {
        const cell = { x, y };
        expect(world.inside(cell)).toBe(mask.inside(cell));
        if (!mask.inside(cell)) continue;
        const later = world.lastResort?.(cell) ?? false;
        expect(later).toBe(underMountains(cell) && !isBorderGate(SEED, cell));
        if (later) edge++;
      }
    expect(edge).toBeGreaterThan(0);
    for (const gate of borderGates(SEED)) expect(world.lastResort?.(gate.cell)).toBe(false);
  });

  it('pozvaný k pánovi pod horami dostane vnitřní mapu, když je volná', () => {
    const lord = eastEdge();
    const occupied: OccupiedCell[] = [{ cell: lord, ownerId: 'lord' }];
    // dřív: první volná mapa prstence je okrajová
    const before = placeNewPlayer(occupied, { kind: 'invited', lordSeat: lord }, worldShape(SEED));
    expect(underMountains(before)).toBe(true);
    for (let i = 0; i < 6; i++) {
      const request = { kind: 'invited', lordSeat: lord } as const;
      const cell = placeNewPlayer(occupied, request, seatWorld(SEED));
      expect(insideWorld(SEED, cell)).toBe(true);
      expect(underMountains(cell)).toBe(false);
      occupied.push({ cell, ownerId: `p${i}` });
    }
  });

  it('svobodný co nejdál od ostatních – na nejvzdálenější mapě, která není pod horami', () => {
    const occupied: OccupiedCell[] = [{ cell: { x: 0, y: 0 }, ownerId: 'a' }];
    const mask = worldMask(SEED);
    // nejvzdálenější vnitřní mapa bez okrajových hrubou silou (odstup od jediné vsi splní každá)
    let best = 0;
    for (let y = mask.bounds.minY; y <= mask.bounds.maxY; y++)
      for (let x = mask.bounds.minX; x <= mask.bounds.maxX; x++)
        if (mask.inside({ x, y }) && !underMountains({ x, y }))
          best = Math.max(best, x * x + y * y);
    for (const seed of [0, 1, 2]) {
      const cell = placeNewPlayer(occupied, { kind: 'independent', seed }, seatWorld(SEED));
      expect(insideWorld(SEED, cell)).toBe(true);
      expect(underMountains(cell)).toBe(false);
      expect(cell.x * cell.x + cell.y * cell.y).toBe(best);
    }
  });

  it('vnitřní mapa volná → vnitřní (pozvaný, svobodný, sídlo, shluk)', () => {
    const lord: GridCell = { x: 6, y: 0 };
    const occupied: OccupiedCell[] = [{ cell: lord, ownerId: 'lord' }];
    const invited = { kind: 'invited', lordSeat: lord } as const;
    // bez okrajových map až nakonec by šel na okrajovou (6, 2)
    expect(placeNewPlayer(occupied, invited, circleShape(12))).toEqual({ x: 6, y: 2 });
    const cell = placeNewPlayer(occupied, invited, SMALL);
    expect(SMALL.lastResort?.(cell)).toBe(false);
    expect(cellDistance(cell, lord)).toBe(WORLD.invitedGap);
    const free = placeNewPlayer(occupied, { kind: 'independent' }, SMALL);
    expect(SMALL.inside(free) && !SMALL.lastResort?.(free)).toBe(true);
    const seat = placeSeat({
      occupied,
      request: invited,
      slotOf: anyFord,
      counts: {},
      seed: 1,
      world: SMALL,
      possibleTypes: () => [],
    });
    expect(seat.cell).toEqual(cell);
    const { cells } = placeCluster(
      occupied,
      [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
      ],
      invited,
      undefined,
      SMALL,
    );
    for (const c of cells) expect(SMALL.lastResort?.(c)).toBe(false);
  });

  it('vnitřní mapy obsazené → okrajová (pozvaný, svobodný, sídlo, shluk)', () => {
    const occupied = innerFull();
    const invited = { kind: 'invited', lordSeat: { x: 0, y: 0 } } as const;
    for (const request of [invited, { kind: 'independent' } as const]) {
      const cell = placeNewPlayer(occupied, request, SMALL);
      expect(SMALL.inside(cell)).toBe(true);
      expect(SMALL.lastResort?.(cell)).toBe(true);
      // totéž jako bez okrajových map až nakonec
      expect(cell).toEqual(placeNewPlayer(occupied, request, circleShape(12)));
      const seat = placeSeat({
        occupied,
        request,
        slotOf: anyFord,
        counts: {},
        seed: 1,
        world: SMALL,
      });
      expect(SMALL.lastResort?.(seat.cell)).toBe(true);
    }
    const { cells } = placeCluster(
      occupied,
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      invited,
      undefined,
      SMALL,
    );
    for (const c of cells) expect(SMALL.lastResort?.(c)).toBe(true);
  });

  it('průsmyk na bráně beze změny – brána se nepřeskakuje', () => {
    const gate = borderGates(SEED).find((g) => underMountains(g.cell))?.cell;
    expect(gate).toBeDefined();
    // pán dvě mapy od brány na vnitřní mapě – brána je na prvním volném prstenci
    let lord: GridCell | null = null;
    for (let dx = -2; dx <= 2 && !lord; dx++)
      for (let dy = -2; dy <= 2 && !lord; dy++) {
        const c = { x: gate!.x + dx, y: gate!.y + dy };
        if (cellDistance(c, gate!) === 2 && insideWorld(SEED, c) && !underMountains(c)) lord = c;
      }
    expect(lord).not.toBeNull();
    const slotOf = (c: GridCell): SeatSlot => (isBorderGate(SEED, c) ? 'trail' : 'river');
    const input = {
      occupied: [{ cell: lord!, ownerId: 'lord' }],
      request: { kind: 'invited', lordSeat: lord! } as const,
      slotOf,
      // průsmyk nejméně zastoupený
      counts: { confluence: 5, 'river-floodplain': 5, 'meander-spur': 5 },
      seed: 1,
    };
    const before = placeSeat({ ...input, world: worldShape(SEED) });
    expect(before).toEqual({ cell: gate, type: 'mountain-pass' });
    expect(placeSeat({ ...input, world: seatWorld(SEED) })).toEqual(before);
  });

  it('ves syna a stěhování: okrajová mapa jen, když v dosahu jiná není', () => {
    const edge = eastEdge();
    const from: GridCell = { x: edge.x - 1, y: 0 };
    expect(underMountains(from)).toBe(false);
    expect(underMountains(edge)).toBe(true);
    const cell = nearestCellAround(SEED, from, edge, () => true);
    expect(cell).not.toBeNull();
    expect(insideWorld(SEED, cell!)).toBe(true);
    expect(underMountains(cell!)).toBe(false);
    // vnitřní mapy v dosahu nevyhovují – ves vznikne na okrajové ve směru odchodu
    expect(nearestCellAround(SEED, from, edge, underMountains)).toEqual(edge);
  });
});
