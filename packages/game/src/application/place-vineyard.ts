import { obstaclesOf, type Landscape } from '../domain/landscape';
import { applyBuildIntent, type SquareGrid, type TileCell } from '../domain/village';
import { updateLivingVillage } from './update-village';
import type { VillageRepository, VillageResult } from './villages';

export interface PlaceVineyardInput {
  /** Ves (id), ve které hráč jedná – její sídlo dává krajinu `landscape`. */
  villageId: string;
  landscape: Landscape;
  /** Dnešní herní den (index dne). */
  today: number;
  /** Čtverce vinice – políčka krajiny, u natočené vinice čtverce v její mřížce `grid`. */
  cells: TileCell[];
  /** Natočená mřížka vinice (fields.md – Natočené stavby); bez ní mřížka krajiny. */
  grid?: SquareGrid;
}

/**
 * Hráč založí vinici ze čtverců (wine.md – staví se jako sad, od roku 850; ves se nejdřív
 * dopočítá do dneška). Server umístění ověří znovu (svah, voda, rok); osadníci vinici vysadí
 * v nejbližším okně výsadby (duben–květen) a překážky na čtvercích odstraní.
 */
export function placeVineyard(
  deps: { villages: VillageRepository },
  input: PlaceVineyardInput,
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    // akce patří do dne, do kterého je ves dopočítaná – dnešek, nebo „budoucí“ den vsi
    (state) =>
      applyBuildIntent(state, state.lastDay, input.landscape, obstaclesOf(input.landscape), {
        kind: 'vineyard',
        cells: input.cells,
        grid: input.grid,
      }),
  );
}
