import { HAPPINESS } from '../rules';
import { happinessTarget, type HappinessFactors } from './happiness';

/**
 * Rozpis cílového štěstí po složkách (happiness.md – Co hráč vidí; Martin 7. 12. 2026) – body se
 * znaménkem: přidávající kladně, ubírající záporně. Společné složky platí pohanům i křesťanům
 * celé, posvátná místa a znesvěcení jen pohanům – × podíl pohanů, kostel jen křesťanům – × podíl
 * křesťanů (návrh Clauda), takže součet všech složek je cíl (`happinessTarget`).
 */
export interface HappinessParts {
  /** Základ 50. */
  base: number;
  stores: number;
  fruit: number;
  meat: number;
  honey: number;
  wine: number;
  /** Posvátná místa × podíl pohanů. */
  sacred: number;
  /** Kostel s knězem × podíl křesťanů. */
  church: number;
  hunger: number;
  deaths: number;
  crowding: number;
  toil: number;
  wool: number;
  linen: number;
  /** Zničená posvátná místa × podíl pohanů (záporně). */
  desecration: number;
  /**
   * Posun ořezem cíle skupin na 0–100 (záporný – nad 100 nejde, kladný – pod 0 nejde); bez ořezu 0.
   */
  clamp: number;
}

/** Ubírající složka záporně – bez −0 u nuly. */
function minus(points: number): number {
  return points > 0 ? -points : 0;
}

/** Složky cílového štěstí se znaménkem; jejich součet je `happinessTarget(f)`. */
export function happinessParts(f: HappinessFactors): HappinessParts {
  const christians = f.christianShare ?? 0;
  const pagans = 1 - christians;
  const parts: HappinessParts = {
    base: HAPPINESS.base,
    stores: f.stores,
    fruit: f.fruit,
    meat: f.meat,
    honey: f.honey,
    wine: f.wine ?? 0,
    sacred: f.sacred * pagans,
    church: (f.church ?? 0) * christians,
    hunger: minus(f.hunger),
    deaths: minus(f.deaths),
    crowding: minus(f.crowding),
    toil: minus(f.toil),
    wool: minus(f.wool),
    linen: minus(f.linen),
    desecration: minus((f.desecration ?? 0) * pagans),
    clamp: 0,
  };
  const unclamped = Object.values(parts).reduce((total, points) => total + points, 0);
  const clamp = happinessTarget(f) - unclamped;
  // rozdíl jen z plovoucí čárky není ořez
  return Math.abs(clamp) < 1e-9 ? parts : { ...parts, clamp };
}
