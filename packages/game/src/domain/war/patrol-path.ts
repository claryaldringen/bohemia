import { CELL_SIZE_M, LANDSCAPE_SIZE } from '../landscape/types';
import type { GridCell } from '../village/people/world-grid';
import type { Pos } from './march-grid';

// Cesta výpravy bez chůze po jedné mapě (trh, zásilka – docs/design/patrols.md, Rozhodnutí plánu
// 7; plán 2026-12-05-patrols – Úloha 3): úsečka mezi body obvodu k předchozí a další mapě, doma od
// branky dvorce, u hostitele k jeho brance. Mapa má střed { x: 0, z: 0 } a strany na ±960 m,
// sever mřížky světa (+y) je +z (`edgeCrossing`). Jen det-math (`domain/war/**`).

/** Polovina strany mapy (m). */
const HALF_M = (LANDSCAPE_SIZE * CELL_SIZE_M) / 2;

/**
 * Bod okraje mapy `cell` ve směru k políčku `toward` (krok k cíli jako `cellsToward` – znaménko
 * rozdílu): střed strany pro krok rovně, roh pro krok šikmo (jako brody `routeRiverSteps`). Táž
 * mapa – střed mapy.
 */
export function mapEdgePoint(cell: GridCell, toward: GridCell): Pos {
  return {
    x: Math.sign(toward.x - cell.x) * HALF_M,
    z: Math.sign(toward.y - cell.y) * HALF_M,
  };
}

/**
 * Úsečka cesty po mapě `cell` z `from` do `to`: bod mapy (`Pos` – branka dvorce) zůstane, políčko
 * (`GridCell` – předchozí či další mapa) je bod okraje k němu (`mapEdgePoint`).
 */
export function straightMapPath(cell: GridCell, from: Pos | GridCell, to: Pos | GridCell): Pos[] {
  return [endOf(cell, from), endOf(cell, to)];
}

function endOf(cell: GridCell, end: Pos | GridCell): Pos {
  return 'z' in end ? { x: end.x, z: end.z } : mapEdgePoint(cell, end);
}
