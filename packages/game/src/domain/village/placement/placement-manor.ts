import { tileOfWorldPoint, type Landscape, type ObstacleLayer } from '../../landscape';
import { YARD_SIDES } from '../buildings/plots';
import type { DwellingPlot, TileCell } from '../types';
import { checkPlotPlacement, type PlotPlacementCheck } from './placement-dwellings';
import type { PlacementVillage } from './placement-types';

// Místo dvorce od prvního dne (trade.md – Dvůr od prvního dne; Martin 10. 12. 2026: plocha dvora
// se už nemění) – nová ves staví napřed zemnici na políčku domu, ale pozemek musí unést i dvorec
// a nadzemní dvorec, který ho později nahradí. Čisté funkce bez I/O.

/**
 * Smí dvorec stát na pozemku `plot` (políčko domu a dvůr vedle něj, varianta center)? Kontrola
 * pozemku platí pro `dvorec` i `dvorec-srub` a přísnější vyhrává – rovina pod oběma budoucími
 * domy, volná obě políčka, brána. `position` je poloha domu na pozemku (tam stojí zemnice).
 */
export function checkManorPlacement(
  landscape: Landscape,
  village: PlacementVillage | null,
  plot: DwellingPlot,
  obstacles?: ObstacleLayer,
  options?: { takeLand?: boolean },
): PlotPlacementCheck {
  const first = checkPlotPlacement(landscape, village, 'dvorec', plot, obstacles, options);
  if (!first.ok) return first;
  // větší půdorys nadzemního dvorce rozhoduje, kdyby neprošel
  return checkPlotPlacement(landscape, village, 'dvorec-srub', plot, obstacles, options);
}

/**
 * Pozemek dvorce s políčkem domu pod bodem (x, z): dvůr `yard` (hráč zvolil stranu), nebo první
 * strana v pořadí `YARD_SIDES` (vpředu, vpravo, vlevo, vzadu), na kterou dvorec smí. Null, když
 * bod neleží na mapě nebo žádná strana neprojde.
 */
export function manorPlotAt(
  landscape: Landscape,
  village: PlacementVillage | null,
  point: { x: number; z: number },
  obstacles?: ObstacleLayer,
  options?: { takeLand?: boolean; yard?: TileCell },
): { plot: DwellingPlot; check: PlotPlacementCheck } | null {
  const cell = tileOfWorldPoint(landscape, point.x, point.z);
  if (!cell) return null;
  const sides = options?.yard
    ? [[options.yard.x - cell.x, options.yard.y - cell.y] as const]
    : YARD_SIDES;
  for (const [dx, dy] of sides) {
    const plot: DwellingPlot = {
      cell: { x: cell.x, y: cell.y },
      variant: 'center',
      yard: { x: cell.x + dx, y: cell.y + dy },
    };
    const check = checkManorPlacement(landscape, village, plot, obstacles, options);
    if (check.ok) return { plot, check };
  }
  return null;
}
