import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { npcAccountId } from '../hand-over';
import { holdsVillages } from '../houses';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryHandOver } from './in-memory-hand-over';
import { InMemoryHouses } from './in-memory-houses';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryStewardships } from './in-memory-stewardships';

const NOW = new Date('2026-12-12T12:00:00Z');

describe('předání rodu NPC (in-memory obdoba adaptéru)', () => {
  it('rod, sídla, dialogy a správa přejdou na NPC účet; druhé předání nic nenajde', async () => {
    const houses = new InMemoryHouses();
    const settlements = new InMemorySettlements();
    const dialogs = new InMemoryDialogs();
    const stewardships = new InMemoryStewardships();
    const handOver = new InMemoryHandOver({ houses, settlements, dialogs, stewardships });
    const house = await houses.create({ playerId: 'hrac', kind: 'player', createdAt: NOW });
    const base = { ownerId: 'hrac', landscapeSeed: 1, layerVersions: CURRENT_LAYER_VERSIONS };
    const seat = await settlements.createSeat({ ...base, worldCell: { x: 0, y: 0 } });
    const incoming = await settlements.create({
      ...base,
      ownerId: 'jiny',
      worldCell: { x: 5, y: 5 },
    });
    await settlements.transferHolder(incoming!.id, 'jiny', 'hrac');
    await dialogs.openOnce('k', {
      playerId: 'hrac',
      kind: 'levy',
      refId: 'r',
      year: 500,
      body: {},
    });
    await stewardships.start({
      villageId: 'cizi',
      stewardHouseId: house.id,
      holderHouseId: 'house-x',
      kind: 'player',
      vassalageId: null,
      since: NOW,
    });
    const npc = npcAccountId(house.id);

    const result = await handOver.handOverToNpc({
      houseId: house.id,
      fromPlayerId: 'hrac',
      now: NOW,
    });

    expect(result).toEqual({
      npcPlayerId: npc,
      settlements: 2,
      journeys: 0,
      dialogs: 1,
      stewardships: 1,
    });
    const npcHouse = await houses.activeOf(npc);
    expect(npcHouse).toMatchObject({ id: house.id, kind: 'npc' });
    expect(holdsVillages(npcHouse!)).toBe(true);
    expect(await houses.activeOf('hrac')).toBeNull();
    expect(await settlements.findSeat('hrac')).toBeNull();
    expect((await settlements.listActive(npc)).map((s) => s.id)).toEqual([seat!.id]);
    expect((await settlements.acceptTransfers(npc)).map((s) => s.id)).toEqual([incoming!.id]);
    expect(await dialogs.listOpen('hrac')).toEqual([]);
    expect((await stewardships.of('cizi'))?.kind).toBe('npc');
    expect(
      await handOver.handOverToNpc({ houseId: house.id, fromPlayerId: 'hrac', now: NOW }),
    ).toBeNull();
  });

  it('povýšený vesničan (NPC rod bez účtu) vsi nedrží, rod hráče ano', () => {
    expect(holdsVillages({ playerId: null })).toBe(false);
    expect(holdsVillages({ playerId: 'hrac' })).toBe(true);
  });
});
