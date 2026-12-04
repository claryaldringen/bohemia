import { deriveSeed } from '../landscape/random';
import type { GridCell } from '../village/people/world-grid';

/**
 * Seed počasí mapy bez sídla (plán mostů – Rozhodnutí plánu 9; disasters.md – Počasí roku – kraj):
 * z hlavního seedu světa a souřadnic políčka, takže povodeň prázdné mapy (zavřený brod stezky) je
 * pro všechny dotazy stejná. Jen server – seed světa klient nezná. Mapa se sídlem má vlastní
 * `settlement.weather_seed` (náhodný z databáze) a platí ten.
 */
export function cellWeatherSeed(worldSeed: number, cell: GridCell): number {
  return deriveSeed(worldSeed, `weather:${cell.x},${cell.y}`);
}
