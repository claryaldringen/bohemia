import 'server-only';
import {
  travellersOnCell,
  travellersOnPlayerVillage,
  type GridCell,
  type TravellerOnCell,
  type TravellersOnVillageDeps,
} from '@bohemia/game';
import { currentWorld } from '@bohemia/server';
import { gameDeps } from './game';
import { expeditionViewsForPlayer } from './journey';
import { partyOnCell } from './journey-view';

// Kdo právě jde mapou vsi (docs/code/scene-village.md – Karavany kupců ve scéně): composition root
// use-casu `travellersOnPlayerVillage` nad skutečnými repozitáři (karavany, registr cest, výpravy –
// zdržení karavany bojem, Úloha B14) a hodinami světa (jako worker – ne posun času hráče). Herní
// logika je v `packages/game/src/application/travellers-on-cell.ts`.

function travellersDeps(): TravellersOnVillageDeps {
  const deps = gameDeps();
  return {
    caravans: deps.caravans,
    travel: deps.travel,
    settlements: deps.settlements,
    villages: deps.villages,
    worldSeed: deps.worldSeed,
    world: currentWorld(),
    journeys: deps.journeys,
  };
}

/** Kdo jde mapou vsi hráče teď; cizí či neexistující ves – prázdno. */
export function travellersOnVillage(
  playerId: string,
  villageId: string,
): Promise<TravellerOnCell[]> {
  return travellersOnPlayerVillage(travellersDeps(), { playerId, villageId, nowMs: Date.now() });
}

/**
 * Karavany kupců na cizí mapě `cell`, na které stojí hlouček hráče (plán 2026-12-06-groups – Úloha
 * B14: přepadnout jde karavanu i mimo domovskou mapu). Jen karavany – cesty mezi vsemi se tu
 * neprozradí; hráč bez hloučku na mapě – prázdno.
 */
export async function caravansOnJourneyMap(
  playerId: string,
  cell: GridCell,
): Promise<TravellerOnCell[]> {
  if (!partyOnCell(await expeditionViewsForPlayer(playerId), cell)) return [];
  const list = await travellersOnCell(travellersDeps(), cell, Date.now());
  return list.filter((t) => t.kind === 'caravan');
}
