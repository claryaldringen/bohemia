// Typy stavu vsi – Dobývání budov (docs/design/building-capture.md – Obsazená budova).
// Rozcestník je `types.ts`; tento soubor jen drží část typů.

import type { TradeGoods } from './types-trade';

/** Budova, kterou lze obsadit: obydlí (i dílna a dvorec) nebo kostel. */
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

/**
 * Budovu drží rod `houseId` výprava `journeyId` ode dne `day`; `held` – co v ní zůstalo (ves
 * z toho nejí). Chybí-li záznam na budově, budovu nikdo nedrží.
 */
export interface BuildingCapture {
  houseId: string;
  journeyId: string;
  day: number;
  held: BuildingGoods;
}
