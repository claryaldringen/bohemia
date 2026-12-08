import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../calendar';
import { horse, horseVillage, START, YEAR } from '../../village/__tests__/horse-fixtures';
import { assignRiders } from '../../village/livestock/horse-riders';
import { villageHorses } from '../../village/livestock/horses';
import { lordFamily } from '../../village/people/lord';
import type { Person, VillageState } from '../../village/types';
import {
  countsRiders,
  escortCandidates,
  lineCandidates,
  mountEscort,
  riderEscorts,
  serviceRiders,
} from '../muster';
import { WAR } from '../rules-war';

// Svolání – do roku 1350 jezdci s doprovodem (groups.md – 12l; Martin 8. 12. 2026: „Jezdec k sobě
// potřebuje alespoň jednoho muže, v ideálním a zároveň maximálním případě jich má 6“).

/**
 * Dvorec: vojvoda 10 (40, bez koně), syn 12 (17, na vlastním koni 1), syn 14 (11); vesničané 20
 * (muž 26), 21 (žena 27), 22 (muž 28), 23 (žena 29); volný kůň 3 (hřebec 5 let), klisna 4, hříbě 2.
 */
function lhota(): VillageState {
  const s = horseVillage(
    [{ ...horse(1, 6), riderId: 12 }, horse(2, 1), horse(3, 5, 'male', 300), horse(4, 6, 'female')],
    2,
    4,
  );
  for (const p of s.people) if (p.id === 10 || p.id === 12 || p.id === 14) p.line = true;
  s.dynasty = { lordId: 10, lords: [] };
  return s;
}

function person(s: VillageState, id: number): Person {
  return s.people.find((p) => p.id === id)!;
}

describe('svolání – jezdci a doprovod (12l)', () => {
  it('jezdci se počítají do roku 1350, pak zase muži', () => {
    expect(WAR.summons).toEqual({ ridersUntilYear: 1350, escort: { min: 1, max: 6 } });
    expect(countsRiders(START)).toBe(true);
    expect(countsRiders(dayIndexOf({ year: 1349, month: 12, day: 31 }))).toBe(true);
    expect(countsRiders(dayIndexOf({ year: 1350, month: 1, day: 1 }))).toBe(false);
  });

  it('jezdec je muž rodu schopný služby s jezdeckým koněm', () => {
    const s = lhota();
    expect(lineCandidates(s, START).map((p) => p.id)).toEqual([10, 12]);
    expect(serviceRiders(s, lineCandidates(s, START), START).map((p) => p.id)).toEqual([12]);
  });

  it('doprovod: muži rodu bez koně, pak vesničané od 16 let – doma, zdraví, mimo jezdce', () => {
    const s = lhota();
    s.people.push(
      { id: 30, bornDay: START - Math.ceil(60.5 * YEAR), dwellingId: 500, sex: 'male' },
      { id: 31, bornDay: START - Math.ceil(15.5 * YEAR), dwellingId: 500, sex: 'male' },
      { id: 32, bornDay: START - Math.ceil(30.5 * YEAR), dwellingId: 500, sex: 'male' },
      // muž cizího rodu (povýšený šlechtic) do doprovodu hráče nejde
      {
        id: 33,
        bornDay: START - Math.ceil(30.5 * YEAR),
        dwellingId: 500,
        sex: 'male',
        line: true,
        noble: { houseId: 'npc-1' },
      },
    );
    person(s, 32).woundedUntil = START + 5;
    const ids = (houseId: string | null): number[] =>
      escortCandidates(s, START, houseId, new Set([12])).map((p) => p.id);
    // muž rodu 10 první, pak vesničané 16–44 let (20, 22), pak starší (30); 31 je mladý, 32 raněný
    expect(ids(null)).toEqual([10, 20, 22, 30]);
    // NPC rod: jeho muž 33 první, muži rodu vsi (10) ne
    expect(ids('npc-1')).toEqual([33, 20, 22, 30]);
  });

  it('každý jezdec napřed jednoho muže, pak po kole až 6; jezdec bez doprovodu nejede', () => {
    const pool = (n: number, from: number): number[] =>
      Array.from({ length: n }, (_, i) => from + i);
    const plan = (
      riders: { id: string; v: string }[],
      pools: Record<string, number[]>,
      limit = Infinity,
    ): [string, number[]][] =>
      riderEscorts(riders, new Map(Object.entries(pools)), (r) => r.v, limit).map((e) => [
        e.rider.id,
        e.escort,
      ]);
    const a = { id: 'a', v: 'x' };
    const b = { id: 'b', v: 'x' };
    const c = { id: 'c', v: 'y' };
    expect(plan([a, b], { x: pool(3, 1) })).toEqual([
      ['a', [1, 3]],
      ['b', [2]],
    ]);
    // jediný muž – druhý jezdec nejede
    expect(plan([a, b], { x: [1] })).toEqual([['a', [1]]]);
    // nejvýš 6 na jezdce
    expect(plan([a, b], { x: pool(20, 1) }).map(([, e]) => e.length)).toEqual([6, 6]);
    // pán chce 2: jezdec bez doprovodu (b ze vsi x) místo nedrží – jede c ze vsi y
    expect(plan([b, c, a], { x: [], y: [7, 8] }, 2)).toEqual([['c', [7, 8]]]);
    expect(plan([a, c, b], { x: [1, 2], y: [7] }, 2)).toEqual([
      ['a', [1, 2]],
      ['c', [7]],
    ]);
  });

  it('volný jezdecký kůň dostane první z doprovodu; klisna, hříbě ani kůň jezdce ne', () => {
    const s = lhota();
    const given = mountEscort(s, START, [20, 22, 12]);
    expect(given).toEqual(new Map([[20, 3]]));
    expect(villageHorses(s).find((h) => h.id === 3)?.riderId).toBe(20);
    expect(villageHorses(s).find((h) => h.id === 1)?.riderId).toBe(12);
    expect(villageHorses(s).find((h) => h.id === 4)?.riderId).toBeUndefined();
  });

  it('kůň doprovodu zůstane jeho, dokud je s výpravou; po návratu je zase volný', () => {
    const s = lhota();
    mountEscort(s, START, [20]);
    person(s, 20).away = { kind: 'journey', refId: 'j1' };
    assignRiders(s, START + 1, lordFamily(s, START + 1));
    expect(villageHorses(s).find((h) => h.id === 3)?.riderId).toBe(20);
    delete person(s, 20).away;
    assignRiders(s, START + 2, lordFamily(s, START + 2));
    // volný kůň připadne cvičícímu z rodiny bez koně (vojvoda), ne vesničanovi
    expect(villageHorses(s).find((h) => h.id === 3)?.riderId).toBe(10);
  });
});
