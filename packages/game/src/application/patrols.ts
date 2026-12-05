import type { GridCell } from '../domain/village/people/world-grid';
import type { PatrolPoint } from '../domain/war/patrol-types';

export type { PatrolPoint } from '../domain/war/patrol-types';

// Port registru hlídek (patrols.md; plán 2026-12-05-patrols – Úloha 2): body stojících hlídek
// výprav podle políček světa – karavany, výpravy na trh a poutníci (Úlohy 3–11) hlídky hledají
// tady, ne v bodech všech výprav. Registr srovná kolo výjezdů po každém uložení bodu
// (`stepJourneys` – `syncJourney`), takže hlídka, která se pohne nebo skončí, zmizí hned.

/** Port registru hlídek. */
export interface PatrolRepository {
  /** Nahradí body výpravy `journeyId` těmito (prázdné pole = výprava nehlídá nikde). */
  syncJourney(journeyId: string, points: readonly PatrolPoint[]): Promise<void>;
  /** Body hlídek na políčkách `cells`, podle klíče. */
  onCells(cells: readonly GridCell[]): Promise<PatrolPoint[]>;
  /** Body hlídek vsi `villageId` (`homeVillageId`), podle klíče. */
  ofVillage(villageId: string): Promise<PatrolPoint[]>;
  /**
   * Bod hlídky podle klíče (`patrolKey`); hlídka, která už nestojí, null – cíl tažení (patrols.md –
   * Vojsko proti hlídce; plán 2026-12-05-patrols, Úloha 12b).
   */
  byKey(key: string): Promise<PatrolPoint | null>;
}
