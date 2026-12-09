import { craftCoverage } from '../crafts/crafts';
import { dailyMilk } from '../livestock/dairy';
import {
  dailyEggsKg,
  villageDams,
  winterSlaughterTodayKg,
  type WinterInput,
} from '../livestock/livestock';
import { summerWinterInput } from '../livestock/husbandry';
import { freshMeatAheadEnergy, summerSlaughterPlan } from '../livestock/summer-slaughter';
import { hungerSplit, rationMinimum, type HungerSplit } from '../people/hunger-groups';
import { drinkWine, drunkL, type WineDrink } from '../people/wine-drink';
import { fishAheadKg, smallGameOutlookKg } from '../wildlife/small-game';
import type { MeatOrigin, VillageState } from '../types';
import { meatEnergy, villageMeal, type DietResult } from './diet';
import { tierMeal, type TierMeal } from './tier-meal';

// Jídlo dne `day` po vrstvách stravy tak, jak ho ukazuje panel jídla (`nextDayDiet` v summary.ts
// volá den po dnešku): kdo do které vrstvy patří (`hungerSplit`), kdo co pije (`drinkWine`), co ves
// sní (`villageMeal` s čerstvým masem z porážky a odhadem úlovku ryb a ok) a jak se to rozdělí
// mezi vrstvy (`tierMeal`). Zásoby domu (`house-stores.ts`) z něj berou, kdo co jí.

/** Jídlo dne ve vsi – podklady panelu jídla i vrstev. */
export interface MealOn {
  readonly split: HungerSplit;
  /** Kdo dnes pije víno; ves bez vína `null`. */
  readonly drink: WineDrink | null;
  /** Co ves sní (`villageMeal`). */
  readonly meal: DietResult;
  /** Životní minimum přídělu (`rationMinimum`). */
  readonly minimum: number;
  /** Čerstvé maso dne (kg) – porážka a odhad úlovku. */
  readonly freshKg: number;
  /** Odhad úlovku ryb a ok dne (kg). */
  readonly caught: MeatOrigin;
}

/**
 * Jídlo vsi ke dni `day` (diet.md – Strava po vrstvách a porážka celý rok): čerstvé maso z porážky
 * (v zimě díl čekajících kusů, v létě kus pro rod vojvody) a odhad úlovku ryb a ok průměrem
 * posledních 7 dní, ryby do sklizně jako simulace (diet.md – Výhled do sklizně). Nic nemění.
 */
export function mealOn(state: VillageState, day: number): MealOn {
  const split = hungerSplit(state, day);
  const drink = (state.wineL ?? 0) > 0 ? drinkWine(state, day, split) : null;
  const wineL = drink ? drunkL(drink) : 0;
  const winter = (): WinterInput => summerWinterInput(state, day);
  // ryby od pozítří do sklizně, nejvýš do kvóty – jako simulace; letní odhad masa rodu je bez nich
  const fish = (daysToHarvest: number): number =>
    meatEnergy(fishAheadKg(state, day, daysToHarvest));
  const slaughterKg =
    winterSlaughterTodayKg(state, day) + (summerSlaughterPlan(state, day, winter)?.kg ?? 0);
  const caught = smallGameOutlookKg(state, day);
  const freshKg = slaughterKg + caught.fishKg + caught.gameKg;
  const meal = villageMeal(state, day, craftCoverage(state, day).pottery, {
    milk: dailyMilk(villageDams(state), day),
    eggsKg: dailyEggsKg(state),
    meatKg: freshKg,
    meatAheadEnergy: (daysToHarvest) =>
      freshMeatAheadEnergy(state, day, daysToHarvest, winter, fish(daysToHarvest), freshKg),
    fishAheadEnergy: fish,
    ...(wineL > 0 ? { wineL } : {}),
  });
  const minimum = rationMinimum(state, day, split.needs, split.groupOf, meal.daysToHarvest);
  return { split, drink, meal, minimum, freshKg, caught };
}

/** Jídlo dne `day` po vrstvách – totéž, které ukazuje panel jídla (`nextDayDiet`). */
export function tierMealOn(
  state: VillageState,
  day: number,
): { split: HungerSplit; tiers: TierMeal } {
  const { split, drink, meal, minimum } = mealOn(state, day);
  return { split, tiers: tierMeal(split, meal.eaten, minimum, drink?.byGroup) };
}
