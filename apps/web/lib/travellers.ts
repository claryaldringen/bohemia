import 'server-only';
import { travellersOnPlayerVillage, type TravellerOnCell } from '@bohemia/game';
import { currentWorld } from '@bohemia/server';
import { gameDeps } from './game';

// Kdo právě jde mapou vsi (docs/code/scene-village.md – Karavany kupců ve scéně): composition root
// use-casu `travellersOnPlayerVillage` nad skutečnými repozitáři (karavany, registr cest) a hodinami
// světa (jako worker – ne posun času hráče). Herní logika je
// v `packages/game/src/application/travellers-on-cell.ts`.

/** Kdo jde mapou vsi hráče teď; cizí či neexistující ves – prázdno. */
export function travellersOnVillage(
  playerId: string,
  villageId: string,
): Promise<TravellerOnCell[]> {
  const deps = gameDeps();
  return travellersOnPlayerVillage(
    {
      caravans: deps.caravans,
      travel: deps.travel,
      settlements: deps.settlements,
      villages: deps.villages,
      worldSeed: deps.worldSeed,
      world: currentWorld(),
    },
    { playerId, villageId, nowMs: Date.now() },
  );
}
