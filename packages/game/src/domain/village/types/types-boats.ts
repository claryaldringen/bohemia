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

/**
 * Jízda člunu (plán Monoxyly a molo, Rozhodnutí plánu, body 2–5): od mola `pierId` k místu
 * přistání u místa nakládky (`x`, `z` – okraj vody, kam se dojde) a zpět – metry po proudu
 * a proti proudu za celou jízdu tam a zpět (prázdný člun jede jako plný); nošení na březích nad
 * BOATS.bankReachM – od místa nakládky k přistání (`carryFromM`) a od mola k cíli ve vsi
 * (`carryToM`), vzdušně (m).
 */
export interface BoatDrive {
  pierId: number;
  downM: number;
  upM: number;
  carryFromM: number;
  carryToM: number;
  x: number;
  z: number;
}

/**
 * Uložená jízda člunu (jako uložená jízda vozu): spočítá se při první úvaze o člunu a platí pro
 * mola v provozu `piers` (id čárkou) – po stavbě nebo opuštění mola se spočítá znovu.
 * `drive` null = člun k místu nedopluje (místo ani molo nejsou u řeky téže sítě).
 */
export interface StoredBoatDrive {
  piers: string;
  drive: BoatDrive | null;
}

/**
 * Kam člun na úloze svozu dojede (plán Monoxyly a molo, Úloha 9; jako `CartReach`): podíl váhy
 * míst úlohy (0–1) u řeky sítě mola – do BOATS.bankReachM od přistání, klády do CARTS.dragM –,
 * kde člun od mola ušetří práci a kam nedojede vůz (`carts` – vozy mají přednost); kolik nošení
 * člun za den převezme (`carrierManDays` – čd, vážený průměr míst) a jaký díl převzatého nošení
 * zůstane lidem od mola k cíli (`bankShare` – vážený průměr); body přistání po skupinách (pole,
 * louky, sady) s vahou. Spočítá se při první úvaze o člunu na úloze a platí pro mola v provozu
 * `piers` (id čárkou) a dosah vozů `carts` (true = spočítáno s dosahem vozů vsi) – jinak znovu.
 */
export interface BoatReach {
  piers: string;
  carts: boolean;
  share: number;
  carrierManDays: number;
  bankShare: number;
  points: { x: number; z: number; weight: number }[];
}

/** Dosah člunu u klád stavby – navíc ke kterým stromům (v pořadí `fell`) člun dojede. */
export interface LogBoatReach extends BoatReach {
  trees: boolean[];
}
