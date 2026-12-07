import { describe, expect, it } from 'vitest';
import { BOATS, PIER } from '@bohemia/game';
import type { SceneBoat } from '../../village-view';
import {
  BOAT_AWAY_S,
  BOAT_DWELL_S,
  boatAt,
  boatCycleS,
  boatSlot,
  boatsKey,
  boatsMove,
} from '../boat-layout';

// Čluny ve scéně (boats.md – Monoxyly; plán Monoxyly a molo, Úloha 11): kotviště u mola a poloha
// člunu na trase v čase – po proudu rychleji než proti, čistá funkce času.

const MOOR = { x: 0, z: 0, rotation: 0 };
/** Trasa 200 m po ose z: nejdřív 100 m po proudu, pak 100 m proti proudu (dva úseky). */
const route = [
  { x: 0, z: 0 },
  { x: 0, z: 100 },
  { x: 0, z: 200 },
];
const boat = (extra: Partial<SceneBoat> = {}): SceneBoat => ({
  id: 0,
  condition: 1,
  moor: MOOR,
  job: { activity: 'haul' },
  route,
  down: [true, false, true],
  ...extra,
});
const DOWN_S = 100 / BOATS.downMps;
const UP_S = 100 / BOATS.upMps;

describe('kotviště člunů u mola', () => {
  const pier = { x: 10, z: 20, rotation: 0 };

  it('člun leží bokem k palubě těsně před špicí mola, natočený podél mola', () => {
    const slot = boatSlot(pier, 0);
    expect(slot.rotation).toBe(0);
    // rotace 0 = molo míří po +z, špice 8 m od pevného konce; člun vedle paluby
    expect(slot.z).toBeGreaterThan(pier.z + PIER.lengthM / 2);
    expect(slot.z).toBeLessThan(pier.z + PIER.lengthM);
    expect(Math.abs(slot.x - pier.x)).toBeGreaterThan(PIER.widthM / 2);
  });

  it('další člun na druhé straně, třetí venku vedle prvního; žádné dva nesplynou', () => {
    const slots = [0, 1, 2, 3].map((k) => boatSlot(pier, k));
    expect(Math.sign(slots[0]!.x - pier.x)).toBe(-Math.sign(slots[1]!.x - pier.x));
    expect(Math.abs(slots[2]!.x - pier.x)).toBeGreaterThan(Math.abs(slots[0]!.x - pier.x));
    const lateral = slots.map((s) => s.x.toFixed(3));
    expect(new Set(lateral).size).toBe(4);
  });
});

describe('poloha člunu v čase', () => {
  it('bez jízdy nebo bez trasy stojí u mola', () => {
    expect(boatAt(boat({ job: null }), 123)).toEqual({ ...MOOR, moving: false });
    const noRoute = { ...boat(), route: undefined };
    expect(boatAt(noRoute, 123)).toEqual({ ...MOOR, moving: false });
    expect(boatsMove([boat({ job: null }), noRoute])).toBe(false);
    expect(boatsMove([boat()])).toBe(true);
  });

  it('po proudu pluje rychleji než proti proudu', () => {
    const first = boatAt(boat(), DOWN_S / 2)!;
    expect(first.z).toBeCloseTo(50, 5);
    // druhý úsek je proti proudu – za stejnou dobu urazí méně
    const second = boatAt(boat(), DOWN_S + DOWN_S / 2)!;
    expect(second.z - 100).toBeCloseTo((DOWN_S / 2) * BOATS.upMps, 5);
    expect(second.z - 100).toBeLessThan(first.z);
    expect(first.rotation).toBeCloseTo(0, 5);
    expect(first.moving).toBe(true);
  });

  it('na konci trasy stojí, pak plave zpátky; zpět se rychlosti prohodí', () => {
    const out = DOWN_S + UP_S;
    const end = boatAt(boat(), out + BOAT_DWELL_S / 2)!;
    expect(end).toMatchObject({ x: 0, z: 200, moving: false });
    // zpět: první zpětný úsek (původně proti proudu) se pluje po proudu
    const back = boatAt(boat(), out + BOAT_DWELL_S + 10)!;
    expect(back.moving).toBe(true);
    expect(back.z).toBeCloseTo(200 - 10 * BOATS.downMps, 5);
    expect(Math.cos(back.rotation)).toBeLessThan(0);
  });

  it('oběh se opakuje a vrátí člun k molu', () => {
    const b = boat();
    const cycle = boatCycleS(b);
    expect(cycle).toBeGreaterThan(2 * BOAT_DWELL_S);
    const at0 = boatAt(b, 5)!;
    const again = boatAt(b, 5 + cycle)!;
    expect(again.z).toBeCloseTo(at0.z, 6);
    // těsně před koncem oběhu je člun u mola
    expect(boatAt(b, cycle - 1e-6 - b.id * 7.3)!.z).toBeCloseTo(0, 3);
  });

  it('člun výpravy odpluje a za okrajem mapy se nekreslí', () => {
    const away = boat({ job: { activity: 'trade' }, route: route.slice(0, 2), down: [true, true] });
    expect(boatAt(away, 10)!.moving).toBe(true);
    expect(boatAt(away, DOWN_S + 1)).toBeNull();
    expect(boatCycleS(away)).toBeCloseTo(DOWN_S + BOAT_AWAY_S, 6);
  });

  it('člun otočené výpravy (Domů) připluje od okraje mapy proti proudu k molu', () => {
    const home = boat({
      job: { activity: 'trade', home: true },
      route: route.slice(0, 2),
      down: [true, true],
    });
    // za okrajem mapy, pak se objeví na konci trasy a pluje k molu rychlostí proti proudu
    expect(boatAt(home, 1)).toBeNull();
    const back = boatAt(home, BOAT_AWAY_S + 1)!;
    expect(back.moving).toBe(true);
    expect(back.z).toBeCloseTo(100 - BOATS.upMps, 3);
    // příď k molu (proti směru cesty ven – po −z)
    expect(Math.cos(back.rotation)).toBeCloseTo(-1, 6);
    expect(boatAt(home, BOAT_AWAY_S + UP_S - 1)!.z).toBeCloseTo(BOATS.upMps, 3);
    expect(boatCycleS(home)).toBeCloseTo(BOAT_AWAY_S + UP_S, 6);
    expect(boatsKey([home])).not.toBe(boatsKey([boat({ ...home, job: { activity: 'trade' } })]));
  });

  it('klíč nezávisí na stavu člunu, jen na tom, co je vidět', () => {
    expect(boatsKey([boat({ condition: 0.2 })])).toBe(boatsKey([boat({ condition: 0.9 })]));
    expect(boatsKey([boat()])).not.toBe(boatsKey([boat({ job: null })]));
  });
});
