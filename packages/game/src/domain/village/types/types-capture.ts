// Typy stavu vsi – Dobývání budov (docs/design/building-capture.md – Vybavení budovy).
// Rozcestník je `types.ts`; tento soubor jen drží část typů.

import type { TradeGoods } from './types-trade';

/** Budova, do které se dá vejít: obydlí (i dílna a dvorec) nebo kostel. */
export type CaptureRef =
  { kind: 'dwelling'; dwellingId: number } | { kind: 'church'; churchId: number };

/**
 * Suroviny dílny, které nejsou zboží trhu (plán Dobývání budov – Otázka 1): hlína a ruda dílny,
 * houba a hroty vsi dílem, klády tesaře.
 */
export interface CraftRaw {
  clayKg?: number;
  oreKg?: number;
  bloomKg?: number;
  arrowheads?: number;
  timber?: number;
}

/** Zásoby budovy: zboží (jídlo, výrobky, mince…) a suroviny dílny. */
export interface BuildingGoods {
  goods: TradeGoods;
  raw?: CraftRaw;
}
