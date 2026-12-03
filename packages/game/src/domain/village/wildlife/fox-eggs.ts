// Lišky a vejce (wildlife.md – Liška na slepicích). Jen čísla z krajiny, bez importu stád.

import { PREDATION, WILDLIFE_CAPS } from '../rules/rules-wildlife';
import type { WildlifeLand, WildlifeState } from '../types';

/**
 * Počet lišek podle krajiny: 1 na 100 ha lesa a luk, nejvýš 4, a k tomu 1 na každých započatých
 * 100 ha lesa honitby i nad mez (wildlife.md – Honitba; neukládá se).
 */
export function foxCount(land: WildlifeLand): number {
  const base = Math.min(
    WILDLIFE_CAPS.foxesMax,
    Math.floor(((land.forestHa + land.openHa) * WILDLIFE_CAPS.foxesPer100Ha) / 100),
  );
  const hunt = Math.ceil(
    ((land.huntHa ?? 0) * WILDLIFE_CAPS.huntingGround.foxesPer100Ha) / 100 - 1e-9,
  );
  return base + Math.max(0, hunt);
}

/** Podíl vajec, který zbude slepicím: 1 − min(8 %; 2 % × lišky). Ves bez zvěře: 1 (beze změny). */
export function foxEggFactor(wildlife: Pick<WildlifeState, 'land'> | undefined): number {
  if (!wildlife) return 1;
  return 1 - Math.min(PREDATION.fox.eggMax, PREDATION.fox.eggShare * foxCount(wildlife.land));
}
