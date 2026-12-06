// Původ snědeného masa pro rozpis nasycení (diet.md – Co hráč vidí; Martin 6. 12. 2026: „co
// luštěniny, ryby, zvěřina, ovoce, med, čerstvé maso atd.?“): jídlo dne (`eatDiet`) jí čerstvé
// maso, ostatní uzené a zásobu z porážky 1. 11. bez ohledu na původ – tady se jen dopočítá, kolik
// z toho byly ryby a zvěřina (poměrně podle `freshMeatOrigin` a `meatOrigin`) a kolik jich zůstalo
// v uzeném. Kolik se sní a v jakém pořadí, to nemění.
import { DAILY_MEAT_KEEP, type DietInput, type DietResult, type EatenMeat } from './diet';
import { originWithin } from './meat-stocks';
import type { MeatOrigin } from '../types';

/** Původ masa jednoho jídla dne. */
export interface MealMeatOrigin {
  /** Snědené maso po původu (kg – součet je `eaten.meatKg`). */
  eaten: EatenMeat;
  /** Ryby a zvěřina v ostatním uzeném po jídle – i z nesnědeného čerstvého, které se vyudilo. */
  smoked: MeatOrigin;
}

/** Podíl ryb a zvěřiny v zásobě `kg` (0–1; součet nejvýš 1). */
function sharesOf(origin: MeatOrigin | undefined, kg: number): MeatOrigin {
  if (kg <= 0) return { fishKg: 0, gameKg: 0 };
  const o = originWithin(origin, kg);
  return { fishKg: o.fishKg / kg, gameKg: o.gameKg / kg };
}

/**
 * Kolik snědeného masa byly ryby, zvěřina, čerstvé a uzené maso z porážky a kolik ryb a zvěřiny
 * zůstalo v ostatním uzeném (diet.md – Co hráč vidí). Čerstvé maso dne se sní poměrně podle svého
 * původu (`fresh`), nesnědené se vyudí i s ním; ostatní uzené (bez zásoby z porážky 1. 11.) ubude
 * jídlem i denní ztrátou poměrně (`smoked`). Zásoba z porážky 1. 11. je celá maso z porážky.
 */
export function mealMeatOrigin(
  input: Pick<DietInput, 'meatKg' | 'slaughterMeatKg' | 'freshMeatKg'>,
  result: Pick<DietResult, 'slaughterMeatKg' | 'eaten'>,
  smoked: MeatOrigin | undefined,
  fresh: MeatOrigin | undefined,
): MealMeatOrigin {
  // uzené po dnešní ztrátě jako v jídle dne (`dietPlan`) – zásoba z porážky 1. 11. a ostatní
  const before = Math.max(0, input.meatKg);
  const total = before * DAILY_MEAT_KEEP;
  const slaughter = Math.min(total, Math.max(0, input.slaughterMeatKg ?? 0) * DAILY_MEAT_KEEP);
  const other = total - slaughter;
  const smokedShare = sharesOf(smoked, other / DAILY_MEAT_KEEP);
  const freshIn = Math.max(0, input.freshMeatKg ?? 0);
  const freshShare = sharesOf(fresh, freshIn);
  // snědené: čerstvé, zásoba z porážky 1. 11. a zbytek z ostatního uzeného
  const freshEaten = Math.min(freshIn, Math.max(0, result.eaten.freshMeatKg ?? 0));
  const slaughterEaten = Math.max(0, slaughter - result.slaughterMeatKg);
  const otherEaten = Math.max(0, result.eaten.meatKg - freshEaten - slaughterEaten);
  const otherLeft = Math.max(0, other - otherEaten);
  const freshLeft = freshIn - freshEaten;
  const fishKg = freshEaten * freshShare.fishKg + otherEaten * smokedShare.fishKg;
  const gameKg = freshEaten * freshShare.gameKg + otherEaten * smokedShare.gameKg;
  return {
    eaten: {
      freshKg: freshEaten * (1 - freshShare.fishKg - freshShare.gameKg),
      smokedKg: slaughterEaten + otherEaten * (1 - smokedShare.fishKg - smokedShare.gameKg),
      fishKg,
      gameKg,
    },
    smoked: {
      fishKg: otherLeft * smokedShare.fishKg + freshLeft * freshShare.fishKg,
      gameKg: otherLeft * smokedShare.gameKg + freshLeft * freshShare.gameKg,
    },
  };
}
