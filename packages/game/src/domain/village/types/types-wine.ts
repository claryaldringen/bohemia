// Typy stavu vsi – Vinice a víno (docs/design/wine.md).
// Rozcestník je `types.ts`; tento soubor jen drží část typů.

import type { BoatReach } from './types-boats';
import type { CartReach } from './types-construction';
import type { SquareGrid, TileCell } from './types-land';

/** Čtverec vinice (wine.md – Vinice jako stavba) – výsadba po čtvercích jako u sadu. */
export interface VineyardSquare {
  cell: TileCell;
  /** Plocha čtverce bez skalních výchozů (m²). */
  areaM2: number;
  /** Vzdálenost středu čtverce od nejbližšího obydlí při založení (m). */
  distanceM: number;
  /** Chůze z nejbližšího obydlí po pěšinách a cestách (m); bez krajiny chybí. */
  walkDistanceM?: number;
  /** Výsadba: člověkodny a kolik je hotovo. */
  plantingCost: number;
  plantingDone: number;
  /** Den, kdy osadníci čtverec vysadili; dokud se sází, null. */
  plantedDay: number | null;
  /** Překážky na čtverci (id z vrstvy překážek) – zmizí při výsadbě. */
  obstacles?: number[];
  /** Dospělé stromy mezi překážkami – dají klády na hromadu. */
  trees?: number;
  /** Svah ke slunci (wine.md – Jižní svah): dvojnásobná úroda; chybí = běžná. */
  sunny?: true;
}

/** Vinice – souvislá skupina čtverců (wine.md). */
export interface Vineyard {
  id: number;
  squares: VineyardSquare[];
  /** Vlastní natočená mřížka vinice (fields.md – Natočené stavby). Chybí = mřížka krajiny. */
  grid?: SquareGrid;
  /** Den pokynu „Opustit“: vinice se neošetřuje ani nesklízí. Chybí = používá se. */
  disusedDay?: number;
  /**
   * Cesta k okraji vinice už se posoudila (building-paths.md – Rozhodnutí Martina, 5. 12. 2026) –
   * prvním dnem výsadby (`fieldRoadsDay`), u starších vsí převodem; drží cestu `vineyard:<id>`.
   * Chybí = vinice se ještě nesází.
   */
  roadDone?: true;
}

/** Sezónní práce ve vinicích celé vsi – péče (březen–srpen), nebo vinobraní (září–říjen). */
export interface VineyardWork {
  task: 'care' | 'vintage';
  /** Potřebné a hotové člověkodny. */
  required: number;
  done: number;
  /** Vinobraní: litry vína při plné sklizni (péče 0). */
  yieldL: number;
  /**
   * Odnos hroznů, který převzaly vozy (wine.md – Převoz; čd vinobraní) – nejvýš
   * VINEYARD.vintageCarryShare práce vinobraní na čtvercích, kam vůz dojede. Chybí = 0.
   */
  hauled?: number;
  /** Kam vůz při vinobraní dojede (dvoukolák, čtyřkolák – `cartReach4`); chybí = ještě ne. */
  cartReach?: CartReach;
  cartReach4?: CartReach;
  /** Odnos hroznů, který převzaly čluny (boats.md – Vozí všechno, co vůz; čd). Chybí = 0. */
  boatHauled?: number;
  /** Kam člun při vinobraní dojede (`BoatReach`); chybí = ještě ne. */
  boatReach?: BoatReach;
}
