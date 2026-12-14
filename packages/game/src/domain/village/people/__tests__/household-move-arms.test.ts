import { describe, expect, it } from 'vitest';
import { applyInboxDay, type VillageEvent, type VillageEventBody } from '../../core/inbox';
import type { Dwelling, Person, VillageState } from '../../types';
import { dwelling, kin, village } from '../../__tests__/kin-fixtures';
import { applyMoveOut, settleHousehold, type MovingHousehold } from '../household-move';

// Luk a toulec odzbrojeného (village-conquest.md – Odzbrojit a nastěhovat se; N3): člen výpravy si
// je nechal u sebe, do zásob (`arms`) vsi přejdou až při nastěhování nastěhovaného.

const zemnice = (id: number): Dwelling => dwelling(id, 'zemnice');
type PersonExtra = Partial<Pick<Person, 'away' | 'hasBow' | 'quiver'>>;
const man = (id: number, home: number, extra: PersonExtra = {}): Person => ({
  ...kin({ id, age: 30, sex: 'male', home }),
  ...extra,
});
const eventOf = (body: VillageEventBody): VillageEvent => ({
  id: 'e',
  villageId: 'v',
  day: 100,
  seq: 1,
  body,
});
const AWAY = { kind: 'journey' as const, refId: 'j1' };

describe('moved-in – luk a toulec do zásob vsi', () => {
  it('nastěhovaný lukař odevzdá luk a šípy z toulce (away-ends je přinesl), zbraň zmizí z člověka', () => {
    const s: VillageState = village(
      [man(10, 3, { hasBow: true, quiver: 10 }), man(11, 3)],
      [zemnice(3), zemnice(5)],
      { arms: { bows: 2, arrows: 5 } },
    );
    applyInboxDay(s, 100, [
      eventOf({ kind: 'moved-in', journeyId: 'j1', personId: 10, dwellingId: 5 }),
    ]);
    expect(s.arms).toEqual({ bows: 3, arrows: 15 });
    expect(s.people[0]!.hasBow).toBeFalsy();
    expect(s.people[0]!.quiver).toBeUndefined();
  });
  it('plný toulec = 24 šípů; člen domácnosti s lukem ho nechá, nastěhovaný bez luku nic', () => {
    const s: VillageState = village(
      [man(10, 3, { hasBow: true }), man(11, 3, { hasBow: true }), man(12, 5)],
      [zemnice(3), zemnice(5)],
    );
    applyInboxDay(s, 100, [
      eventOf({ kind: 'moved-in', journeyId: 'j1', personId: 12, dwellingId: 3 }),
    ]);
    expect(s.arms?.bows ?? 0).toBe(0);
    applyInboxDay(s, 100, [
      eventOf({ kind: 'moved-in', journeyId: 'j1', personId: 10, dwellingId: 5 }),
    ]);
    expect(s.arms).toEqual({ bows: 1, arrows: 24 });
    expect(s.people.find((p) => p.id === 11)!.hasBow).toBe(true);
  });
});

describe('moved-in nese toulec člena výpravy (quivers)', () => {
  it('šípy do zásob jsou ze skutečného toulce z výpravy, ne z Person.quiver', () => {
    const s: VillageState = village(
      [man(10, 3, { away: AWAY, hasBow: true, quiver: 24 })],
      [zemnice(3), zemnice(5)],
    );
    applyInboxDay(s, 100, [
      eventOf({
        kind: 'moved-in',
        journeyId: 'j1',
        personId: 10,
        dwellingId: 5,
        quivers: { '10': 4 },
      }),
    ]);
    expect(s.arms).toEqual({ bows: 1, arrows: 4 });
  });
});

describe('move-out a household-arrives – luk a toulec do zásob nové vsi', () => {
  const moveOut = {
    kind: 'move-out',
    journeyId: 'j1',
    personId: 10,
    toVillageId: 'brod',
    dwellingId: 4,
    arrivesDay: 105,
  } as const;

  it('move-out odveze luk a šípy v rodině (arms), člověk je nemá; ves odkud o ně přijde', () => {
    const a = village([man(10, 3, { away: AWAY, hasBow: true, quiver: 7 })], [zemnice(3)], {
      arms: { bows: 1, arrows: 3 },
    });
    applyMoveOut(a, 100, moveOut);
    const body = a.outbox![0]!.body;
    if (body.kind !== 'household-arrives') throw new Error('Pošta household-arrives chybí.');
    expect(body.household.arms).toEqual({ bows: 1, arrows: 7 });
    expect(body.household.people[0]!.hasBow).toBeFalsy();
    expect(body.household.people[0]!.quiver).toBeUndefined();
    expect(a.arms).toEqual({ bows: 1, arrows: 3 });
  });
  it('settleHousehold přidá luk a šípy do zásob cílové vsi', () => {
    const b = village([man(20, 4)], [zemnice(4)], { arms: { bows: 2, arrows: 0 } });
    const household: MovingHousehold = {
      moverId: 10,
      people: [man(10, 3)],
      food: { grainKg: 0, meatKg: 0, cheeseKg: 0, legumesKg: 0, applesKg: 0 },
      arms: { bows: 1, arrows: 7 },
    };
    settleHousehold(b, 105, {
      kind: 'household-arrives',
      key: 'move:j1:10',
      household,
      dwellingId: 4,
      fromVillageId: 'lhota',
      fromName: 'Lhota',
    });
    expect(b.arms).toEqual({ bows: 3, arrows: 7 });
  });
});
