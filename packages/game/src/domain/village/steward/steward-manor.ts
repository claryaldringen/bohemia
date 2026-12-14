import { ownsOnMap } from '../core/map-owner';
import { tileCenterWorld } from '../../landscape';
import { manorBuildProblem } from '../buildings/build-manor';
import { CANNOT_AFFORD, NO_WOOD } from '../buildings/build-intent';
import { burntManor, villageManorId } from '../people/manor';
import { manorPlotAt } from '../placement/placement-manor';
import { placementVillageOf } from '../placement/placement-village';
import { CHURCH } from '../rules/rules-masonry';
import { STEWARD } from '../rules/rules-steward';
import type { VillageState } from '../types';
import { startStewardBuild, tileCell, vetoed, type StewardContext } from './steward';
import { meadowTilesNearCentre } from './steward-land';

// Správce a nový dvorec (manor.md – Ves bez dvorce; Otázka 2, návrh Clauda 13. 12. 2026): ves bez
// dvorce (ani rozestavěného), jejíž dvorec zanikl, si ho za nepřítomného hráče postaví jako
// ostatní obydlí – cena předem, dřevo, veto hráče. Přestavbu na kámen správce nikdy nezačne –
// je to drahá volba hráče; novou střechu vyhořelého kamenného dvorce ale ano (nejde o volbu, zdi stojí). Rozhoduje jen v den správce, výsledek nezávisí na kouscích dopočtu.

type ManorContext = Pick<StewardContext, 'day' | 'landscape' | 'obstacles'>;

/**
 * Den správce (mutuje stav): ves bez dvorce a bez staveniště dvorce začne dvorec na nejbližší
 * louce od středu vsi (`meadowTilesNearCentre`, nejvýš `STEWARD.slotTries` pokusů; pozemek se
 * dvorem podle `manorPlotAt`). Vrací, zda stavba začala.
 */
export function manorStep(state: VillageState, ctx: ManorContext): boolean {
  // ves po příjezdu bez obydlí, opuštěná a vymřelá dvorec nezakládá (staví ji hráč, nebo nic)
  if (!state.dwellings.some((d) => ownsOnMap(state, d)) || state.extinctDay !== undefined)
    return false;
  if (state.abandonedDay !== undefined) return false;
  // vyhořelý kamenný dvorec: nová střecha jako u vyhořelého kostela (návrh Clauda 13. 12. 2026 –
  // jinak by ves bez hráče zůstala bez dvorce natrvalo; nový dvorec se vedle zdí nestaví)
  if (burntManor(state)) return startStewardBuild(state, ctx, { kind: 'stone-manor-roof' }).ok;
  if (villageManorId(state) !== null || manorBuildProblem(state) !== null) return false;
  const village = placementVillageOf(state, ctx.day);
  const tiles = meadowTilesNearCentre(state, ctx.day, ctx.landscape, CHURCH.npc.searchTiles);
  let tries = 0;
  for (const tile of tiles) {
    if (tries >= STEWARD.slotTries) return false;
    if (vetoed(state, ctx, 'dwelling', tile)) continue;
    const cell = tileCell(ctx.landscape, tile);
    const c = tileCenterWorld(ctx.landscape, cell.x, cell.y);
    const site = manorPlotAt(ctx.landscape, village, c, ctx.obstacles);
    if (!site) continue;
    tries++;
    const built = startStewardBuild(state, ctx, {
      kind: 'manor',
      position: { x: c.x, z: c.z, rotation: 0 },
      plot: site.plot,
    });
    if (built.ok) return true;
    // bez dřeva nebo surovin by dopadlo stejně na každém místě
    if (built.reason === NO_WOOD || built.reason === CANNOT_AFFORD) return false;
  }
  return false;
}
