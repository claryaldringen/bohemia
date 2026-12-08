import 'server-only';
import {
  warSceneFor,
  type MarchGrid,
  type WarSceneDefender,
  type WarSceneView,
} from '@bohemia/game';
import { currentWorld, LruCache } from '@bohemia/server';
import { campaignCells } from './campaign';
import { gameDeps } from './game';

// Válka ve scéně vlastní mapy (war.md – Ve scéně – napojení na hru): composition root use-casu
// `warSceneFor`. Herní logika i mlha války jsou v `packages/game` (`domain/war/scene-view.ts`).

/**
 * Mřížky mapy napadené vsi pro dohled v lese – válka se počítá s každou změnou bodu tažení (událost
 * `war`, server-events.md – Válka) i s dotazem scény.
 */
const SIGHT_GRIDS = new LruCache<string, MarchGrid>(4);
/** Domy a opevnění napadených vsí po herních dnech – stav vsi se nečte při každém dotazu. */
const DEFENDERS = new LruCache<string, WarSceneDefender>(16);

function warSceneDeps(): Parameters<typeof warSceneFor>[0] {
  const deps = gameDeps();
  return {
    settlements: deps.settlements,
    villages: deps.villages,
    campaigns: deps.campaigns,
    // boj nájezdu skupiny ve vsi obránce a útěk před ní (docs/code/war.md – Varování před skupinou
    // výpravy)
    journeys: deps.journeys,
    cells: campaignCells(),
    world: currentWorld(),
    grids: SIGHT_GRIDS,
    defenders: DEFENDERS,
    // co rod útočníka ví o mapě cíle (docs/code/war.md – Živé vedení a pohled)
    knowledge: deps.knowledge,
    houses: deps.houses,
  };
}

/** Válka na mapě sídla hráče, kterou vidí ve scéně; null = žádná (nebo sídlo není jeho). */
export function warSceneForPlayer(
  playerId: string,
  settlementId: string,
): Promise<WarSceneView | null> {
  return warSceneFor(warSceneDeps(), { playerId, settlementId });
}
