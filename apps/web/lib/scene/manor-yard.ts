import { YARD_SIDES, type DwellingPlot, type TileCell } from '@bohemia/game';

// Strana dvora při umisťování dvorce (trade.md – Dvůr od prvního dne; plán 2026-12-10-manor-yard.md,
// rozhodnutí 3): hráč dvůr točí po 90° klávesami [ a ], napřed leží na straně ke kameře. Strana je
// index do `YARD_SIDES` (jádro) – stejná čtveřice stran, ze které bere server první volnou.

/** Strany v pořadí kolem políčka (po směru hodin shora), jako indexy do `YARD_SIDES`. */
const AROUND = [0, 1, 3, 2] as const;

/**
 * Strana dvora (index do `YARD_SIDES`) nejblíž ke kameře: kamera stojí ve směru (cos α, sin α)
 * od cíle, řádek políček roste k +z.
 */
export function yardSideToward(cameraAlpha: number): number {
  const wantX = Math.cos(cameraAlpha);
  const wantZ = Math.sin(cameraAlpha);
  let best = 0;
  let bestDot = -Infinity;
  YARD_SIDES.forEach(([dx, dy], index) => {
    const dot = dx * wantX + dy * wantZ;
    if (dot > bestDot + 1e-9) {
      best = index;
      bestDot = dot;
    }
  });
  return best;
}

/** Strana o `step` (±1) dál kolem políčka – dokola. */
export function turnYardSide(side: number, step: 1 | -1): number {
  const at = AROUND.indexOf(side as (typeof AROUND)[number]);
  return AROUND[(Math.max(0, at) + step + AROUND.length) % AROUND.length]!;
}

/** Pozemek dvorce s políčkem domu `cell` a dvorem na straně `side`. */
export function manorPlotOnCell(cell: TileCell, side: number): DwellingPlot {
  const [dx, dy] = YARD_SIDES[side] ?? YARD_SIDES[0]!;
  return {
    cell: { x: cell.x, y: cell.y },
    variant: 'center',
    yard: { x: cell.x + dx, y: cell.y + dy },
  };
}
