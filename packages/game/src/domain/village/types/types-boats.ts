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
