import type { GridCell } from '../domain/village/people/world-grid';
import type { House, HouseRepository } from './houses';
import type { SettlementRepository } from './settlements';
import type { WarRepository } from './wars';

// Výjezdy a válka: skupina smí na mapu rodu ve válce a začátek války ji odtud nevrací (groups.md,
// bod 8 a Rozhodnutí plánu 11 – dřív lord-control.md, Pořadí zavedení). `houseAtWarOn` zůstává pro
// pohled – je rod hráče ve válce s držitelem mapy?

export interface JourneyWarDeps {
  houses: Pick<HouseRepository, 'activeOf'>;
  wars: Pick<WarRepository, 'activeBetween'>;
  settlements: Pick<SettlementRepository, 'holderAt'>;
}

/** Živý rod hráče, kterému patří mapa na políčku `cell` (držitel sídla); prázdné políčko null. */
async function houseOfCell(
  deps: Pick<JourneyWarDeps, 'houses' | 'settlements'>,
  cell: GridCell,
): Promise<House | null> {
  const holder = await deps.settlements.holderAt(cell);
  return holder === null ? null : deps.houses.activeOf(holder);
}

/** Válka mezi rodem hráče `playerId` a držitelem mapy na políčku `cell`; prázdné políčko a vlastní mapa ne. */
export async function houseAtWarOn(
  deps: JourneyWarDeps,
  playerId: string,
  cell: GridCell,
): Promise<boolean> {
  const own = await deps.houses.activeOf(playerId);
  if (!own) return false;
  const other = await houseOfCell(deps, cell);
  if (!other || other.id === own.id) return false;
  return (await deps.wars.activeBetween(own.id, other.id)) !== null;
}
