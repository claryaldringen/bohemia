// Monoxyly a molo (boats.md) – stav vsi. Rozcestník typů je `types/index.ts`.

import type { Position } from './types-people';

/** Monoxyl vsi (boats.md – Pravidla): jeden vydlabaný kmen, vyrábí ho tesař; zásoba vsi jako vozy. */
export interface Boat {
  id: number;
  /** Den dokončení (tesař). */
  builtDay: number;
}

/** Dostavěné molo (boats.md – Molo jen u vsi): od břehu do vody, kotviště člunů vsi. */
export interface Pier {
  id: number;
  position: Position;
  /** Den dokončení; rozestavěné molo (zabírá půdorys) má null. */
  builtDay: number | null;
  /** Den, od kterého se molo nepoužívá (opuštěné nebo zbourané) – člun u něj stojí. */
  disusedDay?: number;
}

/**
 * Rok provozu člunů, který běží (boats.md – Zbytek podle vozů, Kolik člunů; jako `CartDemand`):
 * co by za dosavadní dny roku ušetřil k-tý člun vsi (čd na setiny, index 0 = první člun) – každý
 * den dostane k-tý člun k-tou největší úsporu dne (`addBoatDemand`), takže řada nestoupá.
 */
export interface BoatDemand {
  /** Den začátku roku člunů (1. 11., nebo den, kdy ves poprvé měla hotové molo). */
  from: number;
  saved: number[];
}

/**
 * Uzavřený rok člunů (k 1. 11. – `closeBoatYear`): co ušetřil k-tý člun (čd přepočtené na rok, na
 * setiny; index 0 = první člun). Podle něj ves chce čluny (`boatsWanted`).
 */
export interface BoatYear {
  from: number;
  saved: number[];
}

/** Kolik člunů ves chce (boats.md – Zbytek podle vozů, Kolik člunů): rok, který běží, a loňský. */
export interface BoatDemandState {
  /** Rok člunů, který běží – začne s prvním dnem s hotovým molem. Chybí = ještě nezačal. */
  demand?: BoatDemand;
  /** Uzavřený loňský rok člunů. Chybí = ves s hotovým molem chce jen první člun (a ty, které má). */
  lastYear?: BoatYear;
}
