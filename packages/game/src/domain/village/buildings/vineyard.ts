import { dateOfDayIndex } from '../../calendar';
import { orchardSquareCenter, monthInWindow } from './orchard';
import { recordClearedObstacles } from '../core/obstacles';
import { addLogs, logsFromClearedTrees } from '../forest/wood';
import { VINEYARD, VINEYARD_WINDOWS } from '../rules';
import type { Construction, Vineyard, VineyardSquare, VillageState } from '../types';

// Vinice (wine.md – Vinice jako stavba): výsadba jako stavba ze společné práce v oknech
// `VINEYARD_WINDOWS.planting` (duben–květen), čtverce od nejbližšího k obydlím, jako u sadu
// (orchard.ts). Překážky ze čtverce zmizí s první prací, dospělé stromy dají klády. Čisté funkce
// a kroky simulace (mutují stav, volat na klonu).

const M2_PER_HA = 10_000;

/** Vinice vsi – vsi uložené před zavedením vína je nemají (= žádné). */
export function villageVineyards(state: Pick<VillageState, 'vineyards'>): Vineyard[] {
  return state.vineyards ?? [];
}

/** Zásoba vína vsi (litry) – u vsí bez vína 0. */
export function villageWineL(state: Pick<VillageState, 'wineL'>): number {
  return state.wineL ?? 0;
}

/** Plocha vinice (m²). */
export function vineyardAreaM2(vineyard: Vineyard): number {
  return vineyard.squares.reduce((sum, s) => sum + s.areaM2, 0);
}

/** Cena výsadby čtverce: `VINEYARD.plantingPerHa` člověkodní na hektar + překážky. */
export function vineyardPlantingCost(areaM2: number, obstacleCost: number): number {
  return VINEYARD.plantingPerHa * (areaM2 / M2_PER_HA) + obstacleCost;
}

function vineyardOf(state: VillageState, c: Construction): Vineyard | undefined {
  return villageVineyards(state).find((v) => v.id === c.vineyardId);
}

/** Nevysazené čtverce, od nejbližšího k obydlím (při shodě po řádcích). */
function plantingSquares(vineyard: Vineyard): VineyardSquare[] {
  return vineyard.squares
    .filter((s) => s.plantedDay === null)
    .sort((a, b) => a.distanceM - b.distanceM || a.cell.y - b.cell.y || a.cell.x - b.cell.x);
}

/** Je výsadba vinice hotová (všechny čtverce vysazené, nebo vinice zanikla)? */
export function isVineyardPlanted(state: VillageState, c: Construction): boolean {
  const vineyard = vineyardOf(state, c);
  return !vineyard || plantingSquares(vineyard).length === 0;
}

/**
 * Kolik práce výsadbě dnes chybí – jen v `VINEYARD_WINDOWS.planting` (duben–květen); mimo ně
 * stavba společnou práci nebere a čeká.
 */
export function vineyardPlantingNeed(state: VillageState, c: Construction, day: number): number {
  const vineyard = vineyardOf(state, c);
  if (!vineyard || !monthInWindow(VINEYARD_WINDOWS.planting, dateOfDayIndex(day).month)) return 0;
  return plantingSquares(vineyard).reduce((sum, s) => sum + (s.plantingCost - s.plantingDone), 0);
}

/**
 * Vloží společnou práci do výsadby (mutuje stav): čtverce od nejbližšího, přebytek dne teče do
 * dalšího. Překážky z čtverce zmizí natrvalo, jakmile na něm práce začne, dospělé stromy dají
 * klády; vysazený čtverec dostane den výsadby. `completes` = výsadba dostala vše, co jí dnes
 * chybělo. Vinice nemá obnovu (stáří 50+ let svět nedosáhne – návrh Clauda).
 */
export function plantVineyard(
  state: VillageState,
  day: number,
  c: Construction,
  amount: number,
  completes: boolean,
): void {
  const vineyard = vineyardOf(state, c);
  if (!vineyard) return;
  let left = amount;
  for (const square of plantingSquares(vineyard)) {
    if (!completes && left <= 0) break;
    if (square.obstacles) {
      recordClearedObstacles(state, square.obstacles, day);
      delete square.obstacles;
    }
    if (square.trees) {
      addLogs(state, logsFromClearedTrees(square.trees), orchardSquareCenter(vineyard, square));
      delete square.trees;
    }
    const need = square.plantingCost - square.plantingDone;
    if (completes || left >= need) {
      left -= need;
      square.plantingDone = square.plantingCost;
      square.plantedDay = day;
    } else {
      square.plantingDone += left;
      break;
    }
  }
  c.done = vineyard.squares.reduce((sum, s) => sum + s.plantingDone, 0);
}
