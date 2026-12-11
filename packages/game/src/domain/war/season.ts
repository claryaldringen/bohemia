import { dateOfDayIndex } from '../calendar';
import { WAR } from './rules-war';

// Zima tažení (war.md – Nájezdy bez omezení – roční doba a zima): od 1. 12. do konce února jde
// vojsko sněhem pomaleji (`marchSpeed`) a venku ho unavuje mráz; zastávka ve vsi mráz zastaví
// a muži se zotaví.

/** Je herní den `day` v zimě tažení (prosinec až únor – `WAR.frost`)? */
export function isMarchWinter(day: number): boolean {
  const month = dateOfDayIndex(day).month;
  return month >= WAR.frost.fromMonth || month <= WAR.frost.toMonth;
}
