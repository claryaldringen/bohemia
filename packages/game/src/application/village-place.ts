import type { Landscape } from '../domain/landscape';
import type { CampaignVillage } from '../domain/war';
import { villageGate } from '../domain/village/people/departure';
import type { VillageState } from '../domain/village/types';
import type { GridCell } from '../domain/village/people/world-grid';

// Poloha vsi na mapě (war.md – Plán tažení; journey.md): odkud výprava vyráží, kam se lidé vracejí
// a k čemu míří skupina na cizí ves.

/** Poloha vsi na mapě (m): střed políčka místa pro ves na mapě světa `cell`. */
export function villagePlace(
  cell: GridCell,
  l: Landscape,
): CampaignVillage & {
  extent: number;
} {
  const half = (l.size * l.cellSizeM) / 2;
  return {
    villageId: '',
    cell,
    pos: {
      x: -half + (l.villageSite.x + 0.5) * l.cellSizeM,
      z: -half + (l.villageSite.y + 0.5) * l.cellSizeM,
    },
    extent: l.size * l.cellSizeM,
  };
}

/**
 * Poloha vsi podle jejího stavu (war.md – Plán tažení): branka dvorce (`villageGate`) – odtud
 * výprava vyráží, sem se lidé vracejí a k ní míří skupina na cizí ves (plán
 * 2026-11-16-dense-forest – oprava Úlohy 5; dřív střed dvorce v buňce stavby – únik z ní); ves bez
 * obydlí má dnešní střed místa pro ves (`villagePlace`).
 */
export function villageStandingPlace(
  cell: GridCell,
  l: Landscape,
  state: VillageState,
): ReturnType<typeof villagePlace> {
  const site = villagePlace(cell, l);
  if (state.dwellings.length === 0) return site;
  return { ...site, pos: villageGate(state, l) };
}
