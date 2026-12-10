import { describe, expect, it } from 'vitest';
import { horse } from '../../village/__tests__/horse-fixtures';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { villageHappiness } from '../../village/people/happiness';
import type { Person } from '../../village/types';
import { fightStrength } from '../fight-strength';
import { WAR } from '../rules-war';
import { lineManStrength, villagerStrength } from '../strength';
import { SUMMER } from './campaign-fixtures';

// Síla člověka v boji skupin (groups.md – bod 3; plán 2026-12-06-groups – Rozhodnutí plánu 5):
// stejně jako obránci vsi – muž rodu podle zkušenosti (na koni se svým koněm), muž 16–44 let silou
// vesničana podle štěstí vsi, ostatní `defenderOther`.

function person(age: number, sex: 'male' | 'female', extra: Partial<Person> = {}): Person {
  return { ...kin({ id: 1, age, sex }, SUMMER), ...extra };
}

const HOME = village([], undefined, { happiness: { value: 90, deaths: [], toil: [] } });

describe('fightStrength', () => {
  it('muž rodu – 1 + zkušenost, s lukem a dovedností luku', () => {
    const p = person(30, 'male', {
      line: true,
      hasBow: true,
      arms: { combat: 60, bow: 40, riding: 0 },
    });
    const s = fightStrength(HOME, p, SUMMER, null);
    // zkušenost (60 + 40) ÷ 2 = 50 → 1 + 2 × 0,5 = 2
    // luk nese (`bow` – archery.md, Pravidla 1; plán luku, Úloha 5a), toulec plný – `quiver` chybí
    expect(s).toEqual({ strength: 2, line: true, bowSkill: 40, armed: true, bow: true });
    expect(s.strength).toBe(lineManStrength(p, null));
  });

  it('luk a toulec z domova – muž rodu s neplným toulcem, vesničan s lukem (Person.hasBow)', () => {
    const lord = person(30, 'male', { line: true, hasBow: true, quiver: 5 });
    expect(fightStrength(HOME, lord, SUMMER, null)).toMatchObject({ bow: true, quiver: 5 });
    // muž rodu bez luku (chlapec po 14. narozeninách, zajatec) bojuje zblízka
    const unarmed = fightStrength(HOME, person(30, 'male', { line: true }), SUMMER, null);
    expect(unarmed.bow).toBeUndefined();
    const bowyer = fightStrength(HOME, person(30, 'male', { hasBow: true }), SUMMER, null);
    expect(bowyer).toMatchObject({ line: false, bow: true });
    expect(bowyer.quiver).toBeUndefined();
    expect(fightStrength(HOME, person(30, 'male'), SUMMER, null).bow).toBeUndefined();
  });

  it('vesničan 16–44 let – síla vesničana × štěstí vsi', () => {
    const s = fightStrength(HOME, person(30, 'male'), SUMMER, null);
    expect(s).toEqual({
      strength: villagerStrength(false, villageHappiness(HOME)),
      line: false,
      armed: true,
    });
    expect(s.strength).not.toBe(WAR.strength.villager);
    expect(fightStrength(HOME, person(16, 'male'), SUMMER, null).strength).toBe(s.strength);
  });

  it('chlapec 13 let – defenderOther', () => {
    expect(fightStrength(HOME, person(13, 'male'), SUMMER, null)).toEqual({
      strength: WAR.strength.defenderOther,
      line: false,
    });
  });

  it('žena a stařec – defenderOther', () => {
    expect(fightStrength(HOME, person(30, 'female'), SUMMER, null).strength).toBe(
      WAR.strength.defenderOther,
    );
    expect(fightStrength(HOME, person(70, 'male'), SUMMER, null).strength).toBe(
      WAR.strength.defenderOther,
    );
  });

  it('jezdec – muž rodu na svém koni silou lineManStrength s koněm', () => {
    const p = person(30, 'male', { line: true, arms: { combat: 60, bow: 40, riding: 80 } });
    const steed = { ...horse(50, 8, 'male', 20, SUMMER), riderId: 1 };
    const s = fightStrength(HOME, p, SUMMER, steed);
    expect(s.strength).toBe(lineManStrength(p, steed));
    expect(s.strength).toBeGreaterThan(fightStrength(HOME, p, SUMMER, null).strength);
  });
});
