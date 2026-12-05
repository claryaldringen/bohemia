// Co roj sarančat a líhně letos sežraly (disasters.md – Sarančata; plán 2026-12-04-plagues.md –
// Rozhodnutí plánu, body 13 a 14): čtení `VillageState.locusts` pro pastvu, otavu, sady a vinice
// a práce vybíjení líhní pro rozdělení práce dne. Zvlášť od `locusts.ts` (ten škody zapisuje a volá
// seno, sady a vinice) – ať seno, stáda, sady, vinice a práce dne nenatahují krok náletu (cyklus
// importů). Ves bez sarančat dostane vždy 1 a 0 (beze změny).

import { dateOfDayIndex, type GameDate } from '../../calendar';
import { LOCUSTS } from '../rules/rules-contagion';
import type { VillageState } from '../types/types-state';

type LocustsOf = Pick<VillageState, 'locusts'>;

/** Je den `date` až po konci okna líhní (od 1. 7.)? */
export function pastHatchWindow(date: Pick<GameDate, 'month' | 'day'>): boolean {
  const { to } = LOCUSTS.hatch.window;
  return date.month > to.month || (date.month === to.month && date.day > to.day);
}

/**
 * Podíl nevybitých líhní (`hatch.left`), které letos po konci okna (od 1. 7.) sežraly zelené
 * obilí, louky a pastvu; jindy a bez líhní 0.
 */
export function hatchEatenShare(state: LocustsOf, day: number): number {
  const hatch = state.locusts?.hatch;
  if (!hatch || hatch.left === undefined) return 0;
  const date = dateOfDayIndex(day);
  return date.year === hatch.year && pastHatchWindow(date) ? hatch.left : 0;
}

/**
 * Práce vybíjení líhní, kterou ves dnes ještě potřebuje (člověkodny; disasters.md – Sarančata,
 * Líhně): v okně líhní roku `hatch.year`, dokud ves nevybije všechno; jinak 0.
 */
export function locustHatchWanted(state: LocustsOf, day: number): number {
  const hatch = state.locusts?.hatch;
  if (!hatch || hatch.left !== undefined) return 0;
  const date = dateOfDayIndex(day);
  if (date.year !== hatch.year || pastHatchWindow(date)) return 0;
  return Math.max(0, hatch.need - hatch.done);
}

/** Odvedená práce vybíjení líhní (úloha dne `locust-hatch` – simulate-work-apply.ts). */
export function workLocustHatch(state: LocustsOf, amount: number): void {
  const hatch = state.locusts?.hatch;
  if (hatch && amount > 0) hatch.done += amount;
}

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
 * konce sezóny pastvy (`pastureUntil` – 31. 10.), po nevybitých líhních navíc × (1 − `hatch.loss`
 * × zbytek) od 1. 7.; jindy a bez sarančat 1.
 */
export function pastureAfterLocusts(state: LocustsOf, day: number): number {
  const eaten = locustEatenShare(state, day);
  const hatched = hatchEatenShare(state, day);
  if (eaten <= 0 && hatched <= 0) return 1;
  const date = dateOfDayIndex(day);
  const until = LOCUSTS.pastureUntil;
  const inSeason =
    date.month < until.month || (date.month === until.month && date.day <= until.day);
  return inSeason ? (1 - LOCUSTS.loss.pasture * eaten) * (1 - LOCUSTS.hatch.loss * hatched) : 1;
}

/** Letošní jablka a hrozny po náletu: × (1 − `loss.fruit` × roj); bez náletu 1. */
export function fruitAfterLocusts(state: LocustsOf, day: number): number {
  const eaten = locustEatenShare(state, day);
  return eaten > 0 ? 1 - LOCUSTS.loss.fruit * eaten : 1;
}

/**
 * Tráva luk po náletu (otava, která se teprve bude sekat): × (1 − `loss.meadow` × roj), po
 * nevybitých líhních navíc × (1 − `hatch.loss` × zbytek) – mladá sarančata v červnu žerou i louky
 * po 1. seči; bez sarančat 1.
 */
export function meadowAfterLocusts(state: LocustsOf, day: number): number {
  const eaten = locustEatenShare(state, day);
  const hatched = hatchEatenShare(state, day);
  if (eaten <= 0 && hatched <= 0) return 1;
  return (1 - LOCUSTS.loss.meadow * eaten) * (1 - LOCUSTS.hatch.loss * hatched);
}
