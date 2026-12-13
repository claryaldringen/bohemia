import { describe, expect, it } from 'vitest';
import { applyInboxDay, type VillageEvent, type VillageEventBody } from '../../core/inbox';
import { advanceVillage } from '../../core/simulate';
import type { Dwelling, Person, VillageState } from '../../types';
import { dwelling, kin, village } from '../../__tests__/kin-fixtures';
import { dwellingStands, householdOf, moveHouseholdInto } from '../household-move';
import { dwellingResidents } from '../people';

// Nastěhování domácnosti v téže vsi (village-conquest.md – Odzbrojit a nastěhovat se).

const zemnice = (id: number): Dwelling => dwelling(id, 'zemnice');

type PersonExtra = Partial<Pick<Person, 'name' | 'away' | 'spouseId'>>;

function man(id: number, home: number, extra: PersonExtra = {}): Person {
  return { ...kin({ id, age: 30, sex: 'male', home }), ...extra };
}
function woman(id: number, home: number, extra: PersonExtra = {}): Person {
  return { ...kin({ id, age: 28, sex: 'female', home }), ...extra };
}
function child(id: number, home: number): Person {
  return kin({ id, age: 4, sex: 'male', home });
}
/** Pět dětí od id 200 v obydlí `home`. */
function five(home: number): Person[] {
  return [0, 1, 2, 3, 4].map((i) => child(200 + i, home));
}
function villageWith(dwellings: Dwelling[], people: Person[]): VillageState {
  return village(people, dwellings);
}
function eventOf(day: number, body: VillageEventBody): VillageEvent {
  return { id: `e${day}`, villageId: 'v', day, seq: 1, body };
}

describe('householdOf', () => {
  it('lidé se stejným obydlím v pořadí id; neexistující člověk – nikdo', () => {
    const s = villageWith([zemnice(3), zemnice(5)], [woman(11, 3), man(10, 3), man(20, 5)]);
    expect(householdOf(s, 10).map((p) => p.id)).toEqual([10, 11]);
    expect(householdOf(s, 99)).toEqual([]);
  });
});

describe('dwellingStands', () => {
  it('stojí a není opuštěné', () => {
    const s = villageWith([zemnice(3), { ...zemnice(5), disusedDay: 90 }], []);
    expect(dwellingStands(s, 3)).toBe(true);
    expect(dwellingStands(s, 5)).toBe(false);
    expect(dwellingStands(s, 7)).toBe(false);
  });
});

describe('moveHouseholdInto', () => {
  it('domácnost se přestěhuje celá – i člověk, který je pryč s výpravou', () => {
    const s = villageWith(
      [zemnice(3), zemnice(5)],
      [
        man(10, 3, { name: 'Bořivoj', away: { kind: 'journey', refId: 'j1' } }),
        woman(11, 3, { spouseId: 10 }),
        child(12, 3),
      ],
    );
    const chronicle = moveHouseholdInto(s, 100, 10, 5);
    expect(s.people.map((p) => [p.id, p.dwellingId])).toEqual([
      [10, 5],
      [11, 5],
      [12, 5],
    ]);
    expect(chronicle).toEqual([{ day: 100, kind: 'moved-in', people: 3, name: 'Bořivoj' }]);
  });

  it('nastěhovaná žena se jménem zapíše female', () => {
    const s = villageWith([zemnice(3), zemnice(5)], [woman(11, 3, { name: 'Dobrava' })]);
    expect(moveHouseholdInto(s, 100, 11, 5)).toEqual([
      { day: 100, kind: 'moved-in', people: 1, name: 'Dobrava', female: true },
    ]);
  });

  it('do plného domu jde rodina i tak – místo ověřila výprava v den vstupu', () => {
    const s = villageWith([zemnice(3), zemnice(5)], [man(10, 3), woman(11, 3), ...five(5)]);
    moveHouseholdInto(s, 100, 10, 5);
    expect(dwellingResidents(s, 5)).toBe(7); // zemnice pojme 6 – rodina přijde i nad kapacitu
  });

  it('obydlí mezitím nestojí nebo je opuštěné – nic se nezmění a kronika mlčí', () => {
    const gone = villageWith([zemnice(3)], [man(10, 3)]);
    expect(moveHouseholdInto(gone, 100, 10, 5)).toEqual([]);
    const disused = villageWith([zemnice(3), { ...zemnice(5), disusedDay: 90 }], [man(10, 3)]);
    expect(moveHouseholdInto(disused, 100, 10, 5)).toEqual([]);
    expect(disused.people[0]!.dwellingId).toBe(3);
  });

  it('člověk mezitím zemřel – nic', () => {
    const s = villageWith([zemnice(3), zemnice(5)], [woman(11, 3)]);
    expect(moveHouseholdInto(s, 100, 10, 5)).toEqual([]);
    expect(s.people[0]!.dwellingId).toBe(3);
  });

  it('už v obydlí bydlí – nic', () => {
    const s = villageWith([zemnice(3), zemnice(5)], [man(10, 5)]);
    expect(moveHouseholdInto(s, 100, 10, 5)).toEqual([]);
  });
});

describe('schránka moved-in', () => {
  it('applyInboxDay přestěhuje domácnost a vrátí zápis kroniky', () => {
    const s = villageWith([zemnice(3), zemnice(5)], [man(10, 3), woman(11, 3)]);
    const chronicle = applyInboxDay(s, 100, [
      eventOf(100, { kind: 'moved-in', journeyId: 'j1', personId: 10, dwellingId: 5 }),
    ]);
    expect(s.people.every((p) => p.dwellingId === 5)).toBe(true);
    expect(chronicle).toEqual([{ day: 100, kind: 'moved-in', people: 2 }]);
  });

  it('vcelku = po kouscích (1 a 7 dní)', () => {
    const start = villageWith([zemnice(3), zemnice(5)], [man(10, 3), woman(11, 3)]);
    const inbox = [
      eventOf(start.lastDay + 2, {
        kind: 'moved-in',
        journeyId: 'j1',
        personId: 10,
        dwellingId: 5,
      }),
    ];
    const whole = advanceVillage(start, start.lastDay + 7, null, null, inbox);
    let daily = start;
    for (let i = 1; i <= 7; i++)
      daily = advanceVillage(daily, start.lastDay + i, null, null, inbox);
    expect(daily).toEqual(whole);
    expect(whole.people.every((p) => p.dwellingId === 5)).toBe(true);
  });
});
