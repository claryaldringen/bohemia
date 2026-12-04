// Co roj sarančat letos sežral (disasters.md – Sarančata; plán 2026-12-04-plagues.md – Rozhodnutí
// plánu, bod 13): čisté čtení `VillageState.locusts` pro pastvu, otavu, sady a vinice. Zvlášť od
// `locusts.ts` (ten škody zapisuje a volá seno, sady a vinice) – ať seno, stáda, sady a vinice
// nenatahují krok náletu (cyklus importů). Ves bez sarančat dostane vždy 1 (beze změny).

import { dateOfDayIndex } from '../../calendar';
import { LOCUSTS } from '../rules/rules-contagion';
import type { VillageState } from '../types/types-state';

type LocustsOf = Pick<VillageState, 'locusts'>;

/** Den, kdy roj sežere úrodu (`eatDays` po sednutí), nebo null – letos neseděl. */
export function locustEatDay(state: LocustsOf): number | null {
  const landed = state.locusts?.landedDay;
  return landed === null || landed === undefined ? null : landed + LOCUSTS.eatDays;
}

/**
 * Podíl roje, který už v roce dne `day` sežral (0 – nic): `share` od dne žraní do konce téhož
 * roku, jinak 0.
 */
export function locustEatenShare(state: LocustsOf, day: number): number {
  const eatDay = locustEatDay(state);
  if (eatDay === null || eatDay > day) return 0;
  return dateOfDayIndex(eatDay).year === dateOfDayIndex(day).year ? state.locusts!.share : 0;
}

/**
 * Pastva po náletu (disasters.md – Sarančata, Za 2 dny sežere): × (1 − `loss.pasture` × roj) do
 * konce sezóny pastvy (`pastureUntil` – 31. 10.); jindy a bez náletu 1.
 */
export function pastureAfterLocusts(state: LocustsOf, day: number): number {
  const eaten = locustEatenShare(state, day);
  if (eaten <= 0) return 1;
  const date = dateOfDayIndex(day);
  const until = LOCUSTS.pastureUntil;
  const inSeason =
    date.month < until.month || (date.month === until.month && date.day <= until.day);
  return inSeason ? 1 - LOCUSTS.loss.pasture * eaten : 1;
}

/** Letošní jablka a hrozny po náletu: × (1 − `loss.fruit` × roj); bez náletu 1. */
export function fruitAfterLocusts(state: LocustsOf, day: number): number {
  const eaten = locustEatenShare(state, day);
  return eaten > 0 ? 1 - LOCUSTS.loss.fruit * eaten : 1;
}

/** Tráva luk po náletu (otava, která se teprve bude sekat): × (1 − `loss.meadow` × roj); bez náletu 1. */
export function meadowAfterLocusts(state: LocustsOf, day: number): number {
  const eaten = locustEatenShare(state, day);
  return eaten > 0 ? 1 - LOCUSTS.loss.meadow * eaten : 1;
}
