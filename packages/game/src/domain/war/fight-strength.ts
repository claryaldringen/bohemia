import { isLineMan } from '../village/people/dynasty';
import { villageHappiness } from '../village/people/happiness';
import { ageYears } from '../village/people/people';
import { AGE } from '../village/rules';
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
}

/**
 * Síla v boji (Rozhodnutí plánu 5): muž rodu `lineManStrength` s koněm `horse` (null – pěšky),
 * muž od `WAR.defenderAges.manFrom` let do stáří `villagerStrength` podle štěstí vsi `home`,
 * ostatní (ženy, chlapci, starci) `WAR.strength.defenderOther`.
 */
export function fightStrength(
  home: Pick<VillageState, 'happiness'>,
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
    };
  }
  const age = ageYears(person.bornDay, day);
  const man = person.sex === 'male' && age >= WAR.defenderAges.manFrom && age < AGE.elder;
  if (man)
    return { strength: villagerStrength(false, villageHappiness(home)), line: false, armed: true };
  return { strength: WAR.strength.defenderOther, line: false };
}
