// Obilí, které ves sní místo masa, sýra a luštěnin prodaných kupcům karavany (Martin 7. 12. 2026 –
// Otázka 1 plánu kupecké ekonomiky 2026-12-06: „To si musí vyhodnotit vesnice - vyžije i z obilí
// a kupci mohou za maso nabídnout zajímavou cenu“; podoba návrh Clauda). Ves je kupcům prodá, jen
// když je nahradí obilí nad pojistkou; to obilí pak není nazbyt, dokud ho nesní – jinak by ho prodala
// podruhé (dalším kupcům, výpravám, na dávky). Čisté funkce, jen `addTripFoodOwed` mění stav.
import { daysUntilMeatEnd, meatEnergy } from '../core/diet';
import { legumeEnergy } from '../fields/legumes';
import { DAIRY } from '../livestock/dairy';
import { CARAVANS } from '../rules';
import type { TradeGoods, VillageState } from '../types';

/** Jídlo vsi, které ves prodá kupcům karavany (`CARAVANS.hostTripFoods`). */
export type TripFood = (typeof CARAVANS.hostTripFoods)[number];

/** Energie 1 kg jídla `good` (kg obilí) – kolik obilí ho nahradí. */
export function tripFoodEnergyPerKg(good: TripFood): number {
  switch (good) {
    case 'meat':
      return meatEnergy(1);
    case 'cheese':
      return DAIRY.cheeseEnergy;
    case 'legumes':
      return legumeEnergy(1);
  }
}

/** Energie masa, sýra a luštěnin v `goods` (kg obilí). */
export function tripFoodEnergy(goods: TradeGoods): number {
  return CARAVANS.hostTripFoods.reduce(
    (sum, good) => sum + Math.max(0, goods[good] ?? 0) * tripFoodEnergyPerKg(good),
    0,
  );
}

/**
 * Obilí (kg), které ves v den `day` ještě sní místo prodaného masa, sýra a luštěnin
 * (`VillageState.tripFoodOwed`): uzené rozkládá rovnoměrně do konce masa (`daysUntilMeatEnd`), takže
 * náhrada ubývá rovnoměrně od dne prodeje do téhož konce (sýr a luštěniny stejně – návrh Clauda).
 */
export function tripFoodOwedKg(state: Pick<VillageState, 'tripFoodOwed'>, day: number): number {
  const owed = state.tripFoodOwed;
  if (!owed) return 0;
  const span = daysUntilMeatEnd(owed.day);
  const left = span - (day - owed.day);
  return span > 0 && left > 0 ? (owed.grainKg * Math.min(span, left)) / span : 0;
}

/** Zapíše obilí `grainKg`, které ves od dne `day` sní místo prodaného jídla (mutuje stav). */
export function addTripFoodOwed(state: VillageState, day: number, grainKg: number): void {
  if (!(grainKg > 0)) return;
  state.tripFoodOwed = { day, grainKg: tripFoodOwedKg(state, day) + grainKg };
}
