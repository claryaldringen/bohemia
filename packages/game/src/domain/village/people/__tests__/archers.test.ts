import { describe, expect, it } from 'vitest';
import { WAR } from '../../../war/rules-war';
import { personHasBow, personQuiver } from '../../../war/fight-strength';
import { fightStrength } from '../../../war/fight-strength';
import { advanceVillage } from '../../core/simulate';
import { foundVillage } from '../../core/actions';
import { migrateVillage, VILLAGE_MIGRATIONS } from '../../core/migrations';
import { DAY, kin, village } from '../../__tests__/kin-fixtures';
import type { Person, VillageState } from '../../types';
import { bowsDay, isVillageArcher, withArcheryBows } from '../archers';
import { removeDead } from '../kinship';

// Luk jako věc ve vsi (archery.md – Pravidla 6.16–6.20, 9; plán luku – Úloha 7): luk a toulec u člověka,
// zásoba luků a šípů ve vsi, převod starších vsí a luk zemřelého doma.

const FULL = WAR.archery.quiver;

const man = (id: number, age: number, extra: Partial<Person> = {}): Person => ({
  ...kin({ id, age, sex: 'male' }),
  line: true,
  ...extra,
});

describe('převod archery-bows', () => {
  it('muž rodu od 14 let dostane luk (toulec plný), chlapec, vesničan a žena ne; zásoba zůstane prázdná', () => {
    const v = village([
      man(1, 30),
      man(2, 14),
      man(3, 13),
      kin({ id: 4, age: 30, sex: 'male' }),
      kin({ id: 5, age: 30, sex: 'female' }),
    ]);
    const next = withArcheryBows(v);
    const bow = (id: number): boolean | undefined => next.people.find((p) => p.id === id)?.hasBow;
    expect([1, 2, 3, 4, 5].map(bow)).toEqual([true, true, undefined, undefined, undefined]);
    expect(next.people.every((p) => p.quiver === undefined)).toBe(true);
    expect(next.arms?.bows ?? 0).toBe(0);
    expect(next.arms?.arrows ?? 0).toBe(0);
    // vstupní stav se nemění
    expect(v.people.some((p) => p.hasBow)).toBe(false);
  });

  it('idempotentní: podruhé týž objekt a chlapec, který mezitím dorostl, luk nedostane', () => {
    const once = withArcheryBows(village([man(1, 30), man(3, 13)]));
    expect(withArcheryBows(once)).toBe(once);
    const later = { ...once, lastDay: once.lastDay + 400 };
    expect(withArcheryBows(later)).toBe(later);
    expect(later.people.find((p) => p.id === 3)?.hasBow).toBeUndefined();
  });

  it('je třetí od konce ve VILLAGE_MIGRATIONS (za ním zrušená značka vzdání a dvorec jako budova) a prochází migrateVillage', () => {
    expect(VILLAGE_MIGRATIONS.at(-3)!.id).toBe('archery-bows');
    const v = village([man(1, 30)]);
    const next = migrateVillage(v, { obstacles: null, landscape: null });
    expect(next.people[0]!.hasBow).toBe(true);
    expect(next.archeryBows).toBe(true);
    expect(migrateVillage(next, { obstacles: null, landscape: null })).toBe(next);
  });
});

describe('kdo má luk', () => {
  it('personHasBow je jen Person.hasBow – muž rodu bez luku ho nemá a bojuje zblízka', () => {
    const plain = man(1, 30);
    const armed = man(2, 30, { hasBow: true });
    expect(personHasBow(plain)).toBe(false);
    expect(personQuiver(plain)).toBe(0);
    expect(personHasBow(armed)).toBe(true);
    expect(fightStrength({ happiness: undefined }, plain, DAY, null).bow).toBeUndefined();
    expect(fightStrength({ happiness: undefined }, armed, DAY, null).bow).toBe(true);
  });

  it('ostatní vesničané luk nedostanou, ani když ves luky má (Review 6)', () => {
    const v = village(
      [man(1, 30, { hasBow: true }), kin({ id: 2, age: 30, sex: 'male' })],
      undefined,
      {
        arms: { bows: 5, arrows: 200 },
        archeryBows: true,
      },
    );
    bowsDay(v, DAY);
    expect(v.people.find((p) => p.id === 2)?.hasBow).toBeUndefined();
    expect(v.arms).toMatchObject({ bows: 5, arrows: 200 });
    expect(isVillageArcher(v, v.people[1]!, DAY)).toBe(false);
  });
});

describe('luk a toulec ze zásoby doma', () => {
  const start = (extra: Partial<VillageState>, people: Person[]): VillageState =>
    village(people, undefined, { archeryBows: true, ...extra });

  it('chlapci rodu je 14 – dostane luk ze zásoby (nejstarší první) a toulec ze šípů', () => {
    const v = start({ arms: { bows: 1, arrows: 30 } }, [man(1, 15), man(2, 14), man(3, 13)]);
    bowsDay(v, DAY);
    expect(v.people.map((p) => p.hasBow)).toEqual([true, undefined, undefined]);
    // luk přišel bez šípů, toulec se doplnil z 30 na plný (24)
    expect(v.people[0]!.quiver).toBeUndefined();
    expect(v.arms).toMatchObject({ bows: 0, arrows: 6 });
  });

  it('bez luku v zásobě chlapec zůstane bez luku', () => {
    const v = start({ arms: { bows: 0, arrows: 100 } }, [man(1, 14)]);
    bowsDay(v, DAY);
    expect(v.people[0]!.hasBow).toBeUndefined();
    expect(v.arms?.arrows).toBe(100);
  });

  it('toulec doma se doplní ze zásoby šípů, v pořadí id; pryč (výprava) ne', () => {
    const v = start({ arms: { bows: 0, arrows: 30 } }, [
      man(1, 30, { hasBow: true, quiver: 10 }),
      man(2, 30, { hasBow: true, quiver: 0 }),
      man(3, 30, {
        hasBow: true,
        quiver: 1,
        away: { kind: 'journey', refId: 'j1' } as Person['away'],
      }),
    ]);
    bowsDay(v, DAY);
    expect(v.people[0]!.quiver).toBeUndefined();
    expect(v.people[1]!.quiver).toBe(16);
    expect(v.people[2]!.quiver).toBe(1);
    expect(v.arms?.arrows).toBe(0);
  });

  it('ves dopočtená po dnech = vcelku (stav JSON)', () => {
    const v = start({ arms: { bows: 1, arrows: 40 } }, [
      man(1, 30, { hasBow: true, quiver: 3 }),
      man(2, 14),
    ]);
    const end = DAY + 6;
    const whole = advanceVillage(v, end, null);
    let stepped = v;
    for (let d = DAY + 1; d <= end; d++) {
      stepped = JSON.parse(JSON.stringify(advanceVillage(stepped, d, null))) as VillageState;
    }
    expect(stepped.arms).toEqual(whole.arms);
    expect(stepped.people.map((p) => [p.id, p.hasBow, p.quiver])).toEqual(
      whole.people.map((p) => [p.id, p.hasBow, p.quiver]),
    );
    expect(whole.people.find((p) => p.id === 2)?.hasBow).toBe(true);
  });
});

describe('luk zemřelého', () => {
  it('doma jde luk i šípy z toulce do zásoby vsi; pryč na výpravě ne', () => {
    const v = village(
      [
        man(1, 60, { hasBow: true, quiver: 7 }),
        man(2, 60, { hasBow: true }),
        man(3, 60, { hasBow: true, away: { kind: 'journey', refId: 'j1' } as Person['away'] }),
        kin({ id: 4, age: 60, sex: 'male' }),
      ],
      undefined,
      { archeryBows: true },
    );
    removeDead(v, DAY, new Set([1, 2, 3, 4]));
    expect(v.people).toHaveLength(0);
    expect(v.arms).toMatchObject({ bows: 2, arrows: 7 + FULL });
  });
});

describe('zakladatelé a odchod vsi', () => {
  it('nová ves hráče: vojvoda a synové od 14 let přijdou s lukem, příznak převodu je zapsán', () => {
    const v = foundVillage({
      seed: 3,
      day: 400,
      dwellingPosition: { x: 0, z: 0, rotation: 0 },
      lord: { name: 'Bořivoj' },
    });
    expect(v.archeryBows).toBe(true);
    const men = v.people.filter((p) => p.line === true && p.sex === 'male');
    expect(men.length).toBeGreaterThan(0);
    for (const p of men) {
      const adult = (v.lastDay + 1 - p.bornDay) / 365.25 >= 14;
      expect(p.hasBow === true).toBe(adult);
    }
    expect(v.arms?.bows ?? 0).toBe(0);
    expect(v.arms?.arrows ?? 0).toBe(0);
  });
});
