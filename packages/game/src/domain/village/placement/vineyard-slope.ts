import { CLIMB_SLOPE, maxSlopeIn, sunSlopeAt, type SlopeGround } from '../../landscape';
import { VINEYARD } from '../rules/rules-wine';
import type { SquareGrid, TileCell } from '../types';
import { squareCenter, squareCorners } from './square-grid';

// Čtverec vinice podle svahu (wine.md – Jižní svah – dvojnásobná úroda; Rozhodnutí plánu, bod 4).
// Deterministická vrstva (det-math): barvu čtverce při umisťování počítá i prohlížeč.

/**
 * Půda čtverce vinice: `steep` – neprůchodný svah, vinice tam nejde (červeně); `sun` – svah ke
 * slunci, dvojnásobná úroda (zeleně); `plain` – jinde, běžná úroda (žlutě).
 */
export type VineyardGround = 'sun' | 'plain' | 'steep';

/**
 * Čtverec vinice (wine.md – Jižní svah): neprůchodný (`CLIMB_SLOPE`), ke slunci, nebo jinde.
 * Neprůchodný je, když kterýkoli bod mřížky sklonu ve čtverci (i natočeném, i na jeho hraně) je
 * nad `CLIMB_SLOPE` – vesničan na něj nevyleze (Martin 2. 12. 2026). Ke slunci je ze středu
 * čtverce: sklon aspoň `VINEYARD.sunSlope.minSlope` a spád nejvýš 45° od směru ke slunci
 * (`sunward ≥ slope × minCos`). Výšky krajiny se nemění – výsledek platí navždy. Volající dává
 * krajinu s přesností prohlížeče (`browserPrecision`) – náhled i server tak rozhodnou stejně.
 */
export function vineyardGround(
  landscape: SlopeGround,
  grid: SquareGrid | undefined,
  cell: TileCell,
): VineyardGround {
  if (maxSlopeIn(landscape, squareCorners(landscape, grid, cell)) > CLIMB_SLOPE) return 'steep';
  const center = squareCenter(landscape, grid, cell);
  const { slope, sunward } = sunSlopeAt(landscape, center.x, center.z);
  const { minSlope, minCos } = VINEYARD.sunSlope;
  return slope >= minSlope && sunward >= slope * minCos ? 'sun' : 'plain';
}
