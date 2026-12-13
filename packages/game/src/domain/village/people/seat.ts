// Sídlo vsi (docs/design/manor.md – Jeden dvorec, pevná budova): dvorec, a když ves dvorec nemá
// (zanikl, role nepřeskakuje), dům vojvody. Bez vojvody ves sídlo nemá – vychází se od středu vsi.
// Čisté funkce bez I/O.
import type { Dwelling, VillageState } from '../types';
import { currentLord } from './dynasty';
import { villageManorId } from './manor';

/** Stav, ze kterého se sídlo odvozuje. */
export type SeatView = Pick<
  VillageState,
  'manorId' | 'dwellings' | 'constructions' | 'people' | 'dynasty'
>;

/**
 * Id sídla vsi: dvorec (i staveniště první zemnice zakladatelů), jinak obydlí, kde bydlí vojvoda
 * (`currentLord`), jinak null.
 */
export function villageSeatId(state: SeatView): number | null {
  const manor = villageManorId(state);
  if (manor !== null) return manor;
  const lord = currentLord(state);
  if (lord === undefined) return null;
  return state.dwellings.some((d) => d.id === lord.dwellingId) ? lord.dwellingId : null;
}

/** Hotové obydlí, které je sídlem vsi; jinak null. */
export function villageSeat(state: SeatView): Dwelling | null {
  const id = villageSeatId(state);
  return id === null ? null : (state.dwellings.find((d) => d.id === id) ?? null);
}
