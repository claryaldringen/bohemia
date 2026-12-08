import { isLineMan } from '../village/people/dynasty';
import { ageYears, isAway, isInjured } from '../village/people/people';
import type { Person, VillageState } from '../village/types';
import { WAR } from './rules-war';

// Muži rodu schopní služby (vassalage.md – Svolání, Ochrana vojskem): kdo z rodu může jít se
// svoláním nebo na ochranu. Nábor dobrovolníků a nucených z tažení odpadl – do skupiny bere hráč,
// koho vybere (groups.md, bod 3).

/** Dospělý schopný služby: nepracuje jinde (není pryč), není zraněný, věk od 16 let. */
function fit(p: Person, day: number): boolean {
  return !isAway(p, day) && !isInjured(p, day) && ageYears(p.bornDay, day) >= WAR.army.minAge;
}

/** Muži rodu schopní služby (od 16 let, ne pryč, ne zranění). */
export function lineCandidates(state: Pick<VillageState, 'people'>, day: number): Person[] {
  return state.people.filter((p) => isLineMan(p) && p.noble === undefined && fit(p, day));
}

/**
 * Muži NPC rodu `houseId` schopní služby – povýšený a jeho synové (vassalage.md – Povýšení
 * vesničana: „jeho muži slouží ve válce“); od 16 let, ne pryč, ne zranění.
 */
export function nobleLineCandidates(
  state: Pick<VillageState, 'people'>,
  day: number,
  houseId: string,
): Person[] {
  return state.people.filter((p) => isLineMan(p) && p.noble?.houseId === houseId && fit(p, day));
}
