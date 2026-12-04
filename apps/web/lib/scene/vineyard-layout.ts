// Vinice ve scéně bez Babylonu (wine.md – Co hráč vidí): řady keřů révy na kůlech po vrstevnicích
// (kolmo ke spádu čtverce, na rovině podél osy mřížky), výsadba po fázích (kůly → sazenice).
// Vzhled keřů (mladé / dospělé / hrozny) počítá server (`lib/vineyard-look.ts`). Souřadnice
// světa scény v metrech (x, z), čtverce jako u pole (field-cells.ts).
import { rotationCosSin } from '@bohemia/game';
import { isRotatedSquare, type CellSquare } from './field-cells';
import { plantingProgress } from './orchard-layout';
import type { Point } from './village-layout';

export { vineStage, YOUNG_VINE_YEARS, type VineStage } from '../vineyard-look';

/**
 * Rozestup řad a keřů v řadě (m). Skutečná vinice má ≈ 1,2 × 1,5 m (≈ 8 000 keřů na hektar);
 * pro rozpočet scény je to zředěné na čtvrtinu (Rozhodnutí plánu, bod 13): každý druhý keř
 * v každé druhé řadě.
 */
export const ROW_STEP_M = 3;
export const BUSH_STEP_M = 2.4;
/** Keř stojí aspoň tolik (m) od okraje čtverce. */
const EDGE_MARGIN_M = 0.8;
/** Pod tímto sklonem (m/m) jsou řady podél osy mřížky – vrstevnice nemá smysl hledat. */
export const FLAT_SLOPE = 0.02;

export interface VineSpot {
  x: number;
  z: number;
  /** Natočení řady (rad, rotation.y v Babylonu) – keř je podélně podél řady. */
  rotationY: number;
  /** Násobek velikosti (drobné rozdíly mezi keři). */
  scale: number;
}

/**
 * Úhel řad (rad, od osy x světa) – po vrstevnici, tj. kolmo ke spádu `gradient` (dx, dz výšky
 * na metr); na rovině (sklon pod `FLAT_SLOPE`) podél osy čtverce (u natočeného čtverce jeho
 * natočení).
 */
export function rowAngle(square: CellSquare, gradient: Point | null): number {
  if (gradient) {
    const [gx, gz] = gradient;
    if (Math.hypot(gx, gz) >= FLAT_SLOPE) return Math.atan2(gz, gx) + Math.PI / 2;
  }
  // osa x čtverce natočené vinice míří do světa jako (cos r, −sin r)
  return 0 - (square.rotation ?? 0);
}

function hash(x: number, y: number, k: number): number {
  let h = (x * 73_856_093) ^ (y * 19_349_663) ^ (k * 83_492_791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4_294_967_296;
}

/**
 * Místa keřů ve čtverci: mřížka `ROW_STEP_M` × `BUSH_STEP_M` otočená o `angle` kolem středu
 * čtverce, jen body uvnitř čtverce (natočeného i nenatočeného). Pořadí po řadách – v tomto
 * pořadí se sází. Drobná velikostní variace deterministicky podle políčka a pořadí.
 */
export function vineSpots(square: CellSquare, angle: number): VineSpot[] {
  const half = square.size / 2 - EDGE_MARGIN_M;
  const [ca, sa] = [Math.cos(angle), Math.sin(angle)];
  // zpět do os čtverce – natočení čtverce natočené vinice
  const [cq, sq] = isRotatedSquare(square) ? rotationCosSin(square.rotation!) : [1, 0];
  const reach = Math.ceil((square.size * Math.SQRT2) / 2 / Math.min(ROW_STEP_M, BUSH_STEP_M));
  const spots: VineSpot[] = [];
  for (let row = -reach; row <= reach; row++) {
    const v = row * ROW_STEP_M;
    for (let col = -reach; col <= reach; col++) {
      // řada míří po (ca, sa), kolmice (−sa, ca); posun každé druhé řady o půl kroku
      const u = (col + (Math.abs(row) % 2) * 0.5) * BUSH_STEP_M;
      const dx = u * ca - v * sa;
      const dz = u * sa + v * ca;
      // do os čtverce (inverzní otočení – jako squarePoint v orchard-layout.ts)
      const lx = dx * cq - dz * sq;
      const lz = dx * sq + dz * cq;
      if (Math.abs(lx) > half || Math.abs(lz) > half) continue;
      spots.push({
        x: square.x + dx,
        z: square.z + dz,
        rotationY: -angle,
        scale: 1 + (hash(square.cell.x, square.cell.y, spots.length) - 0.5) * 0.16,
      });
    }
  }
  return spots;
}

/**
 * Kolik keřů a kůlů ve čtverci stojí: vysazený čtverec všechny, při výsadbě nejdřív kůly (první
 * polovina), pak sazenice (`plantingProgress` sadu).
 */
export function vineyardProgress(
  planting: number,
  spots: number,
): { stakes: number; plants: number } {
  if (planting >= 1) return { stakes: spots, plants: spots };
  const { stakes, saplings } = plantingProgress(planting, spots);
  return { stakes, plants: saplings };
}
