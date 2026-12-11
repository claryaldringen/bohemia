import { describe, expect, it } from 'vitest';
import { refugeCapacity } from '../../village/fortification';
import type { Fortification } from '../../village/fortification/types';
import type { Dwelling, HerdSpecies, Person, VillageState } from '../../village/types';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { defenderRoster, type GuardGuest } from '../defenders';
import { planDefense, type Sighted, type StancePlan } from '../stance';
import { DAY, field, fortOf, palisade } from './battle-fixtures';

// Pobyt v hradišti – místo v útočišti a obrana (war.md – Varování, poslové a útěk do hradiště –
// Místo v hradišti; plán 2026-11-09, Úloha 9): muži uprchlíků od 16 let brání hradiště jako hosté
// z ochrany, ženy, děti a jejich dobytek zabírají útočiště až za domácími (stáda první venku).

const house = (id: number, x: number): Dwelling => ({
  id,
  type: 'zemnice',
  builtDay: 0,
  condition: 1,
  position: { x, z: 0, rotation: 0 },
});

const REF = 'c0:a1';
const herd = (sheep: number, cow: number): Record<HerdSpecies, number> => ({
  sheep,
  goat: 0,
  pig: 0,
  cow,
});
const foes = (n: number): Sighted[] =>
  Array.from({ length: n }, (_, i) => ({ pos: { x: 0, z: -800 + i }, mounted: false }));

/** Hradiště: 5 mužů, 8 žen a 7 dětí v domě 70 m od středu. */
function hradiste(): VillageState {
  const people = [
    ...[1, 2, 3, 4, 5].map((id) => kin({ id, age: 30, sex: 'male', home: 1 }, DAY)),
    ...Array.from({ length: 15 }, (_, i) =>
      kin({ id: 10 + i, age: i < 8 ? 28 : 6, sex: 'female', home: 1 }, DAY),
    ),
  ];
  return village(people, [house(1, 70)], { lastDay: DAY, storesKg: 500 });
}

/** Muži uprchlíků z Lhotky – hosté druhu `refuge` pod čísly −1, −2, … */
function refugeeMen(n: number): GuardGuest[] {
  return Array.from({ length: n }, (_, i) => ({
    id: -(i + 1),
    person: {
      ...kin({ id: 100 + i, age: 25 + i, sex: 'male' }, DAY),
      away: { kind: 'refuge' as const, hostVillageId: 'hradiste', refId: REF },
    },
    refugee: true as const,
  }));
}

function plan(
  state: VillageState,
  fort: Fortification,
  guests: GuardGuest[] = [],
  load?: { people: number; herd: Record<HerdSpecies, number> },
): StancePlan {
  return planDefense({
    state,
    day: DAY,
    stance: 'defend',
    defenders: defenderRoster(state, DAY, { guests }),
    attackers: foes(3),
    field: field([fort]),
    ...(load ? { refugeLoad: load } : {}),
  });
}

describe('muži uprchlíků na hradbě', () => {
  it('(a) 20 domácích a 15 uprchlíků (6 mužů) – muži uprchlíků obsadí hradbu, obsazenost roste', () => {
    const fort = fortOf('walkway');
    const alone = plan(hradiste(), fort);
    const posted = alone.fighters.filter((f) => f.post !== undefined);
    expect(posted.map((f) => f.personId)).toEqual([1, 2, 3, 4, 5]);

    const r = plan(hradiste(), fort, refugeeMen(6), { people: 9, herd: herd(0, 0) });
    const refugees = r.fighters.filter((f) => f.personId < 0);
    expect(refugees.map((f) => f.personId).sort((a, b) => b - a)).toEqual([-1, -2, -3, -4, -5, -6]);
    for (const f of refugees) {
      expect(f.post).toEqual(f.pos);
      expect(f.onWall).toBe(true);
      // vesničan uprchlíků bojuje silou vesničana, bez luku
      expect(f.line).toBe(false);
      expect(f.bow).toBe(false);
      expect(f.refugee).toBe(true);
    }
    expect(r.fighters.filter((f) => f.post !== undefined)).toHaveLength(11);
    expect(r.shelter.refuge).toHaveLength(20 + 6);
    expect(r.shelter.refugees).toEqual({
      inside: 9,
      outside: 0,
      herdInside: herd(0, 0),
      herdOutside: herd(0, 0),
    });
  });

  it('muž rodu mezi uprchlíky bojuje jako muž rodu s lukem', () => {
    const [guest] = refugeeMen(1);
    guest!.person.line = true;
    guest!.person.hasBow = true;
    const [d] = defenderRoster(village([], [house(1, 70)], { lastDay: DAY }), DAY, {
      guests: [guest!],
    });
    expect(d).toMatchObject({ personId: -1, line: true, bow: true, guest: true, refugee: true });
  });
});

describe('místo v útočišti', () => {
  it('(b) malé útočiště – domácí uvnitř, uprchlíci napřed, dobytek venku (stáda první)', () => {
    const fort = palisade(true);
    const cap = refugeCapacity(field([fort]).geo, fort);
    // domácí zaberou všechno až na 30–40 m²: 2 muži uprchlíků, 1 z 5 žen a dětí, dobytek nic
    const n = Math.floor(cap / 10) - 3;
    const crowd: Person[] = Array.from({ length: n }, (_, i) =>
      kin({ id: i + 1, age: 30, sex: i % 2 ? 'female' : 'male', home: 1 }, DAY),
    );
    const livestock = { herds: herd(10, 3), young: herd(0, 0) };
    const home = (): VillageState =>
      village(structuredClone(crowd), [house(1, 70)], { lastDay: DAY, livestock });
    const without = plan(home(), fort);
    const r = plan(home(), fort, refugeeMen(2), { people: 5, herd: herd(4, 2) });
    const ids = new Set(r.shelter.refuge);
    expect(crowd.every((p) => ids.has(p.id))).toBe(true);
    expect(ids.has(-1) && ids.has(-2)).toBe(true);
    expect(r.shelter.refugees).toEqual({
      inside: 1,
      outside: 4,
      herdInside: herd(0, 0),
      herdOutside: herd(4, 2),
    });
    const heads = (h: Record<HerdSpecies, number>): number => h.sheep + h.goat + h.pig + h.cow;
    expect(heads(r.shelter.livestockRefuge)).toBeLessThan(heads(without.shelter.livestockRefuge));
    // bez uprchlíků se nic nemění
    expect(without.shelter.refugees).toBeUndefined();
  });
});
