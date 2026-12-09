import { describe, expect, it } from 'vitest';
import { PREMIUM_TYPES } from '../../landscape/premium/catalog';
import { SKELETON_PREMIUM_SLOTS, type PremiumType } from '../../landscape/premium/types';
import type { GridCell } from '../../village/people/world-grid';
import { cellDistance, type OccupiedCell, placeCluster, ringCells } from '../placement';
import { placeSeat, SLOT_TYPES } from '../seat-placement';
import { SKELETON } from '../skeleton/rules-skeleton';
import { circleShape } from '../skeleton/world-mask';
import type { SeatSlot } from '../skeleton';

const key = (cell: GridCell): string => `${cell.x},${cell.y}`;

/** Místa kostry podle tabulky „x,y“; ostatní políčka `rest`. */
function slotsOf(
  map: Readonly<Record<string, SeatSlot | null>>,
  rest: SeatSlot | null = 'dry',
): (cell: GridCell) => SeatSlot | null {
  return (cell) => {
    const slot = map[key(cell)];
    return slot === undefined ? rest : slot;
  };
}

/** Všechny typy `base`, vybrané jinak. */
function counts(
  base: number,
  overrides: Partial<Record<PremiumType, number>> = {},
): Partial<Record<PremiumType, number>> {
  const result: Partial<Record<PremiumType, number>> = {};
  for (const type of PREMIUM_TYPES) result[type] = overrides[type] ?? base;
  return result;
}

const LORD: GridCell = { x: 10, y: 10 };
const LORD_WORLD: readonly OccupiedCell[] = [{ cell: LORD, ownerId: 'lord' }];
/** Kruhový svět o poloměru 100 map. */
const CIRCLE = circleShape(100);

describe('SLOT_TYPES', () => {
  it('typy kostry jen na svých místech, suchá mapa žádný typ', () => {
    for (const slot of ['river', 'bend', 'ford', 'trail'] as const)
      expect(SLOT_TYPES[slot]).toEqual(
        PREMIUM_TYPES.filter((t) => SKELETON_PREMIUM_SLOTS[t].includes(slot)),
      );
    expect(SLOT_TYPES.dry).toEqual([]);
    expect(SLOT_TYPES.ford).toEqual(['river-floodplain', 'meander-spur']);
    // niva a meandr i na řece bez stezky (Martin 2. 12. 2026: „Ano, dejme u nich stezku jako
    // jeden z assetů“)
    expect(SLOT_TYPES.river).toEqual(['river-floodplain', 'meander-spur', 'confluence']);
    expect(SLOT_TYPES.trail).toEqual(['mountain-pass']);
    // řeka v ohybu jen soutok – tvar nivy a meandru se do ohybu často nevejde (návrh Clauda
    // 3. 12. 2026)
    expect(SLOT_TYPES.bend).toEqual(['confluence']);
  });
});

describe('placeSeat', () => {
  it('prázdný svět, vše brody → střed a nejméně zastoupený typ brodu', () => {
    const seat = placeSeat({
      occupied: [],
      request: { kind: 'independent' },
      slotOf: () => 'ford',
      counts: counts(1, { 'meander-spur': 0, confluence: 0 }),
      seed: 7,
      world: CIRCLE,
    });
    expect(seat).toEqual({ cell: { x: 0, y: 0 }, type: 'meander-spur' });
  });

  it('R0 jen suchá, R0 + 1 brod a meander-spur chybí → brod na R0 + 1', () => {
    const ford = { x: 13, y: 10 };
    const seat = placeSeat({
      occupied: LORD_WORLD,
      request: { kind: 'invited', lordSeat: LORD },
      slotOf: slotsOf({ [key(ford)]: 'ford' }),
      counts: counts(1, { 'meander-spur': 0 }),
      seed: 3,
      world: CIRCLE,
    });
    expect(seat).toEqual({ cell: ford, type: 'meander-spur' });
  });

  it('suchá mapa není kandidát – okno začne prvním místem kostry, i za rezervou R0 + 1', () => {
    // Pozvaný: R0 = 2 kolem pána; brod až na R0 + 2 (dřív mimo dosah – sídlo dostalo suchou mapu
    // na R0 s typem bez kostry). Suchá mapa prémii nedostane, sídlo jde na brod.
    const ford = { x: 14, y: 10 };
    const seat = placeSeat({
      occupied: LORD_WORLD,
      request: { kind: 'invited', lordSeat: LORD },
      slotOf: slotsOf({ [key(ford)]: 'ford' }),
      counts: counts(1, { 'river-floodplain': 0 }),
      seed: 3,
      world: CIRCLE,
    });
    expect(SKELETON.seat.slackRings).toBe(1);
    expect(cellDistance(seat.cell, LORD)).toBe(4);
    expect(seat).toEqual({ cell: ford, type: 'river-floodplain' });
    // Nezávislý: střed i první prstenec suché, stezka až o prstenec dál.
    expect(
      placeSeat({
        occupied: [],
        request: { kind: 'independent' },
        slotOf: slotsOf({ '0,2': 'trail' }),
        counts: {},
        seed: 1,
        world: CIRCLE,
      }),
    ).toEqual({ cell: { x: 0, y: 2 }, type: 'mountain-pass' });
  });

  it('vše suché → výjimka (sídlo hráče suchou mapu nedostane), nezacyklí se', () => {
    expect(() =>
      placeSeat({
        occupied: [],
        request: { kind: 'independent' },
        slotOf: () => 'dry',
        counts: {},
        seed: 1,
        world: CIRCLE,
      }),
    ).toThrow(RangeError);
  });

  it('vlastní typ kostry v dosahu → ten; bez jeho místa nejméně zastoupený z nabízených', () => {
    const base = {
      occupied: [],
      request: { kind: 'independent' } as const,
      counts: counts(1, { 'mountain-pass': 0, 'meander-spur': 0 }),
      seed: 11,
      world: CIRCLE,
      owned: 'mountain-pass' as const,
    };
    expect(placeSeat({ ...base, slotOf: slotsOf({ '1,1': 'trail' }) })).toEqual({
      cell: { x: 1, y: 1 },
      type: 'mountain-pass',
    });
    expect(placeSeat({ ...base, slotOf: slotsOf({ '1,1': 'ford' }) })).toEqual({
      cell: { x: 1, y: 1 },
      type: 'meander-spur',
    });
    // Vlastní typ patří hráči i proti zastoupení ve světě.
    expect(
      placeSeat({
        ...base,
        owned: 'river-floodplain',
        counts: counts(0, { 'river-floodplain': 9 }),
        slotOf: slotsOf({ '1,1': 'ford' }),
      }),
    ).toEqual({ cell: { x: 1, y: 1 }, type: 'river-floodplain' });
  });

  it('exclude vyřadí políčko i jeho typ', () => {
    const base = {
      occupied: [],
      request: { kind: 'independent' } as const,
      counts: counts(1, { 'meander-spur': 0 }),
      seed: 5,
      world: CIRCLE,
    };
    expect(placeSeat({ ...base, slotOf: () => 'ford', exclude: [{ x: 0, y: 0 }] }).cell).toEqual({
      x: 0,
      y: 1,
    });
    const slotOf = slotsOf({ '1,0': 'ford', '2,0': 'trail' });
    expect(placeSeat({ ...base, slotOf })).toEqual({ cell: { x: 1, y: 0 }, type: 'meander-spur' });
    expect(placeSeat({ ...base, slotOf, exclude: [{ x: 1, y: 0 }] })).toEqual({
      cell: { x: 2, y: 0 },
      type: 'mountain-pass',
    });
  });

  it('políčka bez místa pro sídlo přeskočí a hledá v dalších prstencích', () => {
    const slotOf = (cell: GridCell): SeatSlot | null =>
      cellDistance(cell, { x: 0, y: 0 }) <= 2
        ? null
        : cell.x === 3 && cell.y === 0
          ? 'trail'
          : 'river';
    const base = {
      occupied: [],
      request: { kind: 'independent' } as const,
      slotOf,
      seed: 1,
      world: CIRCLE,
    };
    expect(placeSeat({ ...base, counts: { 'meander-spur': 5, 'river-floodplain': 5 } })).toEqual({
      cell: ringCells({ x: 0, y: 0 }, 3)[0],
      type: 'confluence',
    });
    // Okno je celý první prstenec s kandidáty – i stezka dál v pořadí prstence.
    expect(placeSeat({ ...base, counts: counts(1, { 'mountain-pass': 0 }) })).toEqual({
      cell: { x: 3, y: 0 },
      type: 'mountain-pass',
    });
    // Niva a meandr i na řece bez stezky – první políčko prstence.
    expect(placeSeat({ ...base, counts: counts(1, { 'meander-spur': 0 }) })).toEqual({
      cell: ringCells({ x: 0, y: 0 }, 3)[0],
      type: 'meander-spur',
    });
  });

  it('volná políčka mají odstup podle žádosti', () => {
    const occupied: OccupiedCell[] = [];
    for (const cell of ringCells({ x: 0, y: 0 }, 2)) occupied.push({ cell, ownerId: 'x' });
    const seat = placeSeat({
      occupied,
      request: { kind: 'independent' },
      slotOf: () => 'river',
      counts: {},
      seed: 2,
      world: CIRCLE,
    });
    for (const o of occupied) expect(cellDistance(seat.cell, o.cell)).toBeGreaterThanOrEqual(3);
  });

  it('svobodný ve světě s hráči: kandidáti do 1 mapy od nejvzdálenějšího, typ nejméně zastoupený', () => {
    // svět o poloměru 10, ves ve středu – nejdál (10 map) jsou konce os
    const base = {
      occupied: [{ cell: { x: 0, y: 0 }, ownerId: 'a' }],
      request: { kind: 'independent' } as const,
      seed: 1,
      world: circleShape(10),
    };
    const counts1 = counts(1, { 'mountain-pass': 0 });
    // stezka 9 map daleko je v okně – průsmyk (nejméně zastoupený) přednost před řekou o mapu dál
    const near = slotsOf({ '10,0': 'river', '0,-9': 'trail' });
    expect(placeSeat({ ...base, slotOf: near, counts: counts1 })).toEqual({
      cell: { x: 0, y: -9 },
      type: 'mountain-pass',
    });
    // stezka 8 map daleko už v okně není – řeka nejdál
    const far = slotsOf({ '10,0': 'river', '0,-8': 'trail' });
    expect(placeSeat({ ...base, slotOf: far, counts: counts1 }).cell).toEqual({ x: 10, y: 0 });
    // bez místa kostry v okně se okno prodlouží až k prvnímu kandidátovi
    const only = slotsOf({ '0,-5': 'ford' });
    expect(placeSeat({ ...base, slotOf: only, counts: {} }).cell).toEqual({ x: 0, y: -5 });
  });

  it('possibleTypes jen zrychlí – výsledek stejný, výřezů méně', () => {
    const slots: readonly (SeatSlot | null)[] = [
      'dry',
      'dry',
      'dry',
      'river',
      'bend',
      'ford',
      null,
    ];
    const gates = new Set(['7,-3', '-6,6', '0,8']);
    for (let w = 0; w < 30; w++) {
      // náhodná místa kostry, stezka (průsmyk) jen na „branách“
      const slotOf = (cell: GridCell): SeatSlot | null => {
        if (gates.has(key(cell))) return 'trail';
        const h = Math.abs((cell.x * 73856093) ^ (cell.y * 19349663) ^ (w * 83492791));
        return slots[h % slots.length] ?? null;
      };
      const possibleTypes = (cell: GridCell): readonly PremiumType[] =>
        gates.has(key(cell)) ? PREMIUM_TYPES : SLOT_TYPES.river;
      const occupied = w % 3 === 0 ? [] : [{ cell: { x: w % 5, y: -(w % 7) }, ownerId: 'a' }];
      const request =
        w % 2 === 0
          ? ({ kind: 'independent', seed: w } as const)
          : ({ kind: 'invited', lordSeat: { x: 2, y: 1 } } as const);
      const base = {
        occupied,
        request,
        counts: counts(w % 4, { 'mountain-pass': w % 3 }),
        seed: w,
        world: circleShape(10),
      };
      let plain = 0;
      let fast = 0;
      const a = placeSeat({ ...base, slotOf: (c) => (plain++, slotOf(c)) });
      const b = placeSeat({ ...base, slotOf: (c) => (fast++, slotOf(c)), possibleTypes });
      expect(b).toEqual(a);
      expect(fast).toBeLessThanOrEqual(plain);
    }
  });

  it('nikde místo pro sídlo → skončí výjimkou, nezacyklí se', () => {
    expect(() =>
      placeSeat({
        occupied: LORD_WORLD,
        request: { kind: 'invited', lordSeat: LORD },
        slotOf: () => null,
        counts: {},
        seed: 1,
        world: CIRCLE,
      }),
    ).toThrow(RangeError);
  });
});

describe('placeCluster s podmínkou políčka', () => {
  it('pán obklopený kostrou do poloměru 3 → shluk na poloměru ≥ 4, bez výjimky', () => {
    const cellOk = (cell: GridCell): boolean => cellDistance(cell, LORD) >= 4;
    const cluster = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    const placed = placeCluster(
      LORD_WORLD,
      cluster,
      { kind: 'invited', lordSeat: LORD },
      cellOk,
      CIRCLE,
    );
    expect(cellDistance(placed.offset, LORD)).toBeGreaterThanOrEqual(4);
    for (const cell of placed.cells) expect(cellOk(cell)).toBe(true);
    // Bez podmínky na nejbližším prstenci s odstupem.
    const plain = placeCluster(
      LORD_WORLD,
      cluster,
      { kind: 'invited', lordSeat: LORD },
      undefined,
      CIRCLE,
    );
    expect(cellDistance(plain.offset, LORD)).toBe(2);
  });

  it('podmínka nikde nesplněná → skončí výjimkou, nezacyklí se', () => {
    expect(() =>
      placeCluster(
        LORD_WORLD,
        [{ x: 0, y: 0 }],
        { kind: 'invited', lordSeat: LORD },
        () => false,
        CIRCLE,
      ),
    ).toThrow();
  });
});
