import 'server-only';
import { caravansOnPlayerVillage, type CaravanOnCell } from '@bohemia/game';
import { currentWorld } from '@bohemia/server';
import { gameDeps } from './game';

// Karavany kupců na mapě vsi (docs/code/scene-village.md – Karavany kupců ve scéně): composition
// root use-casu `caravansOnPlayerVillage` nad skutečnými repozitáři a hodinami světa (jako worker –
// ne posun času hráče). Herní logika je v `packages/game/src/application/caravans-on-cell.ts`.

/** Karavany kupců na mapě vsi hráče teď; cizí či neexistující ves – prázdno. */
export function merchantCaravansOnVillage(
  playerId: string,
  villageId: string,
): Promise<CaravanOnCell[]> {
  const deps = gameDeps();
  return caravansOnPlayerVillage(
    {
      caravans: deps.caravans,
      settlements: deps.settlements,
      villages: deps.villages,
      worldSeed: deps.worldSeed,
      world: currentWorld(),
    },
    { playerId, villageId, nowMs: Date.now() },
  );
}
