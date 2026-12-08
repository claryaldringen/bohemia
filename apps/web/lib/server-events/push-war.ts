import 'server-only';
import type { WarSceneView } from '@bohemia/game';
import type { Computers } from './hub';
import { warKeyOfSettlement, warSceneKey } from './protocol';

// Počítadlo války pro události ze serveru (docs/code/server-events.md – Válka): stav počítá táž
// funkce jako route – válka na vlastní mapě `warSceneForPlayer` (`GET /api/war-scene/<sídlo>`) –
// hráč nedostane nic, co by přes route neviděl, válku jen po mlze války. Klíč výsledku je takt,
// takže se stejný stav spojení neposílá dvakrát.

/** Závislosti počítadla – `pushers.ts` je napojí na `lib/war-scene.ts`. */
export interface WarComputeDeps {
  /** Válka na mapě sídla hráče; null – na mapě nic k vidění. */
  home(playerId: string, settlementId: string): Promise<WarSceneView | null>;
}

export function createWarComputers(deps: WarComputeDeps): Pick<Computers, 'war-home'> {
  return {
    async 'war-home'(task) {
      if (task.what !== 'war-home') throw new Error(`Špatná úloha: ${task.what}`);
      const war = await deps.home(task.playerId, task.settlementId);
      return {
        name: 'war',
        data: { key: warKeyOfSettlement(task.settlementId), war },
        key: warSceneKey(war),
      };
    },
  };
}
