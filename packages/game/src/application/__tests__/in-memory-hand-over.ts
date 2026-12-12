import { npcAccountId, type HandOverResult, type HouseHandOverRepository } from '../hand-over';
import type { InMemoryDialogs } from './in-memory-dialogs';
import type { InMemoryHouses } from './in-memory-houses';
import type { InMemoryJourneys } from './in-memory-journeys';
import type { InMemorySettlements } from './in-memory-settlements';
import type { InMemoryStewardships } from './in-memory-stewardships';

/**
 * Předání rodu NPC v paměti – nad in-memory rody, sídly, výpravami, dialogy a správami testů;
 * bez `await` mezi kontrolou a zápisy, takže je atomické jako transakce adaptéru.
 */
export class InMemoryHandOver implements HouseHandOverRepository {
  /** NPC účty, které předání založilo (řádky `user` bez `account` v DB). */
  readonly npcAccounts = new Set<string>();

  constructor(
    private readonly deps: {
      houses: InMemoryHouses;
      settlements: InMemorySettlements;
      journeys?: InMemoryJourneys;
      dialogs?: InMemoryDialogs;
      stewardships?: InMemoryStewardships;
    },
  ) {}

  async handOverToNpc(input: {
    houseId: string;
    fromPlayerId: string;
    now: Date;
  }): Promise<HandOverResult | null> {
    await Promise.resolve();
    const { houses, settlements, journeys, dialogs, stewardships } = this.deps;
    const index = houses.houses.findIndex((h) => h.id === input.houseId);
    const house = houses.houses[index];
    if (
      !house ||
      house.kind !== 'player' ||
      house.playerId !== input.fromPlayerId ||
      house.endedAt !== null
    ) {
      return null;
    }
    const npcPlayerId = npcAccountId(house.id);
    this.npcAccounts.add(npcPlayerId);
    houses.houses[index] = { ...house, playerId: npcPlayerId, kind: 'npc' };

    let movedSettlements = 0;
    settlements.settlements.forEach((s, i) => {
      if (s.ownerId !== input.fromPlayerId || settlements.archived.has(s.id)) return;
      settlements.settlements[i] = { ...s, ownerId: npcPlayerId };
      movedSettlements++;
    });
    for (const [id, to] of [...settlements.pending]) {
      if (to !== input.fromPlayerId || settlements.archived.has(id)) continue;
      settlements.pending.set(id, npcPlayerId);
      movedSettlements++;
    }

    let movedJourneys = 0;
    if (journeys) {
      for (const [id, row] of journeys.rows) {
        if (row.status !== 'active') continue;
        // držitel = sloupec `journey.player_id`; stav výpravy (`playerId`) se tu nemění
        const owner =
          journeys.owners.get(id) ?? (JSON.parse(row.state) as { playerId: string }).playerId;
        if (owner !== input.fromPlayerId) continue;
        journeys.owners.set(id, npcPlayerId);
        movedJourneys++;
      }
    }

    let movedDialogs = 0;
    for (const d of dialogs?.rows ?? []) {
      if (d.playerId !== input.fromPlayerId) continue;
      if (d.status !== 'open' && d.status !== 'carried') continue;
      d.playerId = npcPlayerId;
      movedDialogs++;
    }

    let movedStewardships = 0;
    for (const s of stewardships?.all ?? []) {
      if (s.stewardHouseId !== house.id || s.kind !== 'player' || s.endedAt !== null) continue;
      s.kind = 'npc';
      movedStewardships++;
    }

    return {
      npcPlayerId,
      settlements: movedSettlements,
      journeys: movedJourneys,
      dialogs: movedDialogs,
      stewardships: movedStewardships,
    };
  }
}
