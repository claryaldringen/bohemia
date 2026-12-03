// Rok vinice (docs/design/wine.md – Kdy víno přijde; Martin 3. 12. 2026: „850“). Vinice jde
// založit od 1. 1. `VINEYARD.fromYear`. Čistá funkce bez I/O – vzor `dwellingYearReason`.
import { dateOfDayIndex } from '../../calendar';
import { VINEYARD } from '../rules';

/** Důvod u kurzoru, proč vinice ještě nejde (wine.md: „Od roku 850“). */
export const VINEYARD_YEAR = `Od roku ${VINEYARD.fromYear}`;

/** Důvod, proč vinice v den `day` ještě nejde (do 31. 12. 849), jinak null. */
export function vineyardYearReason(day: number): string | null {
  return dateOfDayIndex(day).year >= VINEYARD.fromYear ? null : VINEYARD_YEAR;
}
