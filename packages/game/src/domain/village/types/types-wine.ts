// Typy stavu vsi – Vinice a víno (docs/design/wine.md).
// Rozcestník je `types.ts`; tento soubor jen drží část typů.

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
}

/** Sezónní práce ve vinicích celé vsi – péče (březen–srpen), nebo vinobraní (září–říjen). */
export interface VineyardWork {
  task: 'care' | 'vintage';
  /** Potřebné a hotové člověkodny. */
  required: number;
  done: number;
  /** Vinobraní: litry vína při plné sklizni (péče 0). */
  yieldL: number;
}
