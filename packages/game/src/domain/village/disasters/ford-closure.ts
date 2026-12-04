// Zavřené brody za povodně (markets.md – Mýto a cesty karavan; Martin 2. 12. 2026: „v průběhu
// jakýchkoliv povodní jsou brody na mapě neprůchodzí“). Brod je zavřený, dokud stojí voda povodně
// kraje – dny `[den povodně, den povodně + FLOOD.standDays)`, i ve vsi v ochraně prvních 5 let
// (voda je, škody ne – `inDisasterProtection` brání jen škodám). Jedna funkce pro karavany,
// mřížku pochodu, síť pěšin a výpravy mezi mapami (plán mostů – Rozhodnutí plánu 9 a 18).

import { dateOfDayIndex, dayIndexOf } from '../../calendar';
import { FLOOD } from '../rules/rules-disasters';
import type { RegionFlood } from '../types/types-disasters';
import type { VillageState } from '../types';
import { weatherOf, yearWeather } from './weather';

/** Den povodně kraje v roce `year`; null = ten rok voda není. */
export type FloodOfYear = (year: number) => Pick<RegionFlood, 'month' | 'day'> | null;

/**
 * Stojí v den `day` voda povodně kraje? Povodeň roku dává `floodOf` (počasí mapy, ve vsi i vynucená
 * voda – `weatherOf`). Voda z konce roku stojí i v prvních dnech dalšího (projde i loňský rok).
 */
export function floodWaterStands(floodOf: FloodOfYear, day: number): boolean {
  const first = dateOfDayIndex(Math.max(0, day - FLOOD.standDays + 1)).year;
  const last = dateOfDayIndex(day).year;
  for (let year = first; year <= last; year++) {
    const flood = floodOf(year);
    if (!flood) continue;
    const start = dayIndexOf({ year, month: flood.month, day: flood.day });
    if (day >= start && day < start + FLOOD.standDays) return true;
  }
  return false;
}

/**
 * Je v den `day` na mapě se seedem počasí `weatherSeed` brod zavřený (stojí voda povodně)? Mapa
 * bez seedu počasí (ves bez `weatherSeed` – testy, kalibrace, zlaté otisky) nikdy.
 */
export function fordsClosedOn(weatherSeed: number | null, day: number): boolean {
  if (weatherSeed === null) return false;
  return floodWaterStands((year) => yearWeather(weatherSeed, year).flood, day);
}

/** První den od `day`, kdy je brod zase otevřený (`day`, když zavřený není). */
export function fordsOpenFrom(weatherSeed: number | null, day: number): number {
  let open = day;
  while (fordsClosedOn(weatherSeed, open)) open++;
  return open;
}

/**
 * Jsou v den `day` ve vsi brody zavřené (Rozhodnutí plánu 18 – voda povodně kraje stojí)? Počasí
 * vsi i vynucená voda (`weatherOf` – dev, testy); ves bez `weatherSeed` bez vynucené vody nikdy
 * (zlaté otisky). I ve vsi v ochraně prvních 5 let – voda je, škody ne.
 */
export function villageFordsClosed(
  state: Pick<VillageState, 'weatherSeed' | 'disasters'>,
  day: number,
): boolean {
  if (state.weatherSeed === undefined && !state.disasters?.override?.weather) return false;
  return floodWaterStands((year) => weatherOf(state, year).flood, day);
}
