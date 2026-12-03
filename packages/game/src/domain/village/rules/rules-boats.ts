// Monoxyly a molo – čísla pravidel (boats.md – Čísla, návrh Clauda podle rešerše; Martin 28. 11.
// 2026 schválil „ano“). Cena mola je v `BUILD_COSTS.pier`, podíl dřevěné práce v `CARPENTRY.woodShare.pier`.

import { CARTS, CART_DEMAND } from './rules-crafts';

export const BOATS = {
  /** boats.md – Čísla, Náklad (jako dvoukolák – CARTS.loadKg['two-wheel']). */
  loadKg: 400,
  /** Martin 28. 11. 2026: „k jeho ovládání stačí jeden člověk“. */
  crew: 1,
  /** boats.md – Čísla, Rychlost po proudu (m/s). */
  downMps: 1.7,
  /** boats.md – Čísla, Rychlost proti proudu (m/s). */
  upMps: 0.6,
  /** boats.md – Čísla, Vydlabání tesařem (čd). */
  carveManDays: 20,
  /** Martin 28. 11. 2026: „Monoxyl stojí jen jeden velký kmen“. */
  logs: 1,
  /** Rozhodnutí plánu, bod 2 (= CARTS.reachM): dosah od břehu k cíli, dál nosí lidé. */
  bankReachM: CARTS.reachM,
  /**
   * boats.md – Zbytek podle vozů, Doba služby (= CARTS.lifespanYears): člun slouží 10 let, pak
   * tesař vydlabe nový, když ho ves chce.
   */
  lifespanYears: CARTS.lifespanYears,
} as const;

/** boats.md – Čísla, Molo: práce (čd), stromy předem, délka a šířka (m). */
export const PIER = { laborManDays: 30, trees: 4, lengthM: 8, widthM: 1.9 } as const;

/**
 * boats.md – Zbytek podle vozů, Kolik člunů (jako CART_DEMAND): strop, největší zkoušený počet
 * a nejkratší rok člunů, který se uzavře (= CART_DEMAND.minDays).
 */
export const BOAT_DEMAND = {
  maxBoats: 12,
  probeBoats: 64,
  minDays: CART_DEMAND.minDays,
} as const;
