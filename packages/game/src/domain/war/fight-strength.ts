import { isBowyerMan } from '../village/people/archers';
import { isLineMan } from '../village/people/dynasty';
import { villageHappiness } from '../village/people/happiness';
import { ageYears } from '../village/people/people';
import { AGE, BOWYER } from '../village/rules';
import type { Horse, Person, VillageState } from '../village/types';
import { WAR } from './rules-war';
import { bowSkillOf, lineManStrength, villagerStrength } from './strength';

// Síla člověka v boji skupin (groups.md – bod 3; Rozhodnutí plánu 5) – na obou stranách stejně
// jako obránci vsi: muž rodu s lukem podle zkušenosti (na koni se svým koněm – bod 11, Otázka 1:
// jako dnes `lineManStrength`), muž 16–44 let silou vesničana podle štěstí vsi, ostatní
// `WAR.strength.defenderOther`. Napadená hlídka i skupina (`partyDefenders`) počítá totéž.

/** Síla člověka `person` ze stavu jeho domovské vsi `home` v den `day`; kůň jen u jezdce. */
export interface FightStrength {
  strength: number;
  /** Muž rodu – bojuje i lukem. */
  line: boolean;
  /** Dovednost luku muže rodu (`bowSkillOf`); jinak chybí. */
  bowSkill?: number;
  /** Ozbrojený – muž rodu a muž v letech obránce (groups.md, řádek 43); jinak chybí. */
  armed?: true;
  /** Má luk (`personHasBow`); jinak chybí. */
  bow?: true;
  /** Šípy v toulci doma (`personQuiver`), jen s lukem a neplným toulcem; chybí – plný. */
  quiver?: number;
  /** Síla šípu lukaře (`bowyerKit`); u mužů rodu a vesničanů chybí (střílí svou silou). */
  bowStrength?: number;
}

/** Luk lukaře v boji: dovednost (chybí – nový lukař střílí jako vesničan 20) a síla šípu. */
export interface BowyerKit {
  bowSkill?: number;
  bowStrength: number;
}

/**
 * Dovednost a síla šípu lukaře (archery.md – Lukař, bod 14–15; Rozhodnutí plánu 14): muž domácnosti
 * dílny lukaře od 14 let s lukem, který nepatří k rodu. Dovednost je `ArmsSkills.bow` (chybí – nový
 * lukař 20, jako vesničan v `aim.ts`), síla šípu `1 + luk ÷ 100` (nový 1,2, vycvičený doma 1,5 –
 * jako muž rodu bez boje); zblízka dál síla vesničana. Ostatní (i vesničan s lukem mimo dílnu) null.
 * Stav bez obydlí a lidí (`home` jen se štěstím) lukaře nezná.
 */
export function bowyerKit(
  home: Partial<Pick<VillageState, 'dwellings' | 'people'>>,
  person: Person,
  day: number,
): BowyerKit | null {
  if (!personHasBow(person) || !home.dwellings || !home.people) return null;
  if (ageYears(person.bornDay, day) < AGE.adult) return null;
  if (!isBowyerMan({ dwellings: home.dwellings, people: home.people }, person, day)) return null;
  const bow = person.arms?.bow ?? BOWYER.startBow;
  const { lineBase, linePerExperience } = WAR.strength;
  return {
    ...(person.arms ? { bowSkill: bow } : {}),
    bowStrength: lineBase + (linePerExperience * (bow / 2)) / 100,
  };
}

/**
 * Má člověk luk (archery.md – Pravidla 6.17)? Jen `Person.hasBow` – luk je věc: muž rodu ho dostane
 * převodem `archery-bows` nebo ze zásoby vsi (`bowsDay`), ostatní vesničané ho nemají (Pravidla 6.16).
 */
export function personHasBow(person: Person): boolean {
  return person.hasBow === true;
}

/** Šípy v toulci člověka (archery.md – Pravidla 1.1): bez luku 0, chybí `Person.quiver` – plný. */
export function personQuiver(person: Person): number {
  if (!personHasBow(person)) return 0;
  return Math.max(0, Math.min(WAR.archery.quiver, person.quiver ?? WAR.archery.quiver));
}

/** Luk a toulec člověka do dat boje či výpravy – jen co se liší od výchozího (plný toulec). */
function bowOf(person: Person): Pick<FightStrength, 'bow' | 'quiver'> {
  if (!personHasBow(person)) return {};
  const quiver = personQuiver(person);
  return quiver < WAR.archery.quiver ? { bow: true, quiver } : { bow: true };
}

/**
 * Síla v boji (Rozhodnutí plánu 5): muž rodu `lineManStrength` s koněm `horse` (null – pěšky),
 * muž od `WAR.defenderAges.manFrom` let do stáří `villagerStrength` podle štěstí vsi `home`,
 * ostatní (ženy, chlapci, starci) `WAR.strength.defenderOther`.
 */
export function fightStrength(
  home: Pick<VillageState, 'happiness'> & Partial<Pick<VillageState, 'dwellings' | 'people'>>,
  person: Person,
  day: number,
  horse: Horse | null,
): FightStrength {
  if (isLineMan(person)) {
    return {
      strength: lineManStrength(person, horse),
      line: true,
      bowSkill: bowSkillOf(person),
      armed: true,
      ...bowOf(person),
    };
  }
  const bow = bowOf(person);
  const kit = bowyerKit(home, person, day);
  const age = ageYears(person.bornDay, day);
  const man = person.sex === 'male' && age >= WAR.defenderAges.manFrom && age < AGE.elder;
  if (man) {
    const strength = villagerStrength(false, villageHappiness(home));
    return { strength, line: false, armed: true, ...bow, ...(kit ?? {}) };
  }
  return { strength: WAR.strength.defenderOther, line: false, ...bow, ...(kit ?? {}) };
}
