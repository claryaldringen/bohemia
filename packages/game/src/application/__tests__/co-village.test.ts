import { describe, expect, it } from 'vitest';
import { generateLandscape } from '../../domain/landscape';
import { mapPart } from '../../domain/village';
import {
  carvablePerson,
  pairSource,
} from '../../domain/village/core/__tests__/co-village-fixtures';
import { addCoVillage } from '../co-village';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';

// Vývojová druhá ves na mapě hostu (plán fáze 2 – Úloha 15b).

const landscape = generateLandscape(1);

async function setup() {
  const source = pairSource();
  const settlements = new InMemorySettlements();
  const seat = await settlements.createSeat({
    ownerId: 'host-owner',
    landscapeSeed: 1,
    layerVersions: {},
    worldCell: { x: 0, y: 0 },
  } as never);
  const villages = new InMemoryVillages();
  const host = await villages.add(seat!.id, 'Host', source);
  const input = {
    hostVillageId: host.id,
    ownerId: 'guest-owner',
    name: 'Druhá ves',
    personId: carvablePerson(source),
    seed: 777,
    today: source.lastDay + 2,
    landscape,
  };
  return { deps: { settlements, villages }, input, hostVillageId: host.id };
}

describe('addCoVillage', () => {
  it('založí druhé sídlo a ves, mapa obou je stejná', async () => {
    const { deps, input, hostVillageId } = await setup();
    const r = await addCoVillage(deps, input);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    deps.villages.pairOnMap(hostVillageId, r.guestVillageId);
    const map = (await deps.villages.findMap(hostVillageId))!;
    expect(map.guest.state.mapShare).toEqual({ villageId: r.guestVillageId, host: false });
    expect(map.host.state.mapShare).toEqual({ villageId: hostVillageId, host: true });
    expect(mapPart(map.guest.state)).toEqual(mapPart(map.host.state));
    expect(map.guest.state.lastDay).toBe(input.today);
  }, 60_000);

  it('druhou druhou ves odmítne', async () => {
    const { deps, input, hostVillageId } = await setup();
    const first = await addCoVillage(deps, input);
    expect(first.ok).toBe(true);
    if (first.ok) deps.villages.pairOnMap(hostVillageId, first.guestVillageId);
    const again = await addCoVillage(deps, { ...input, ownerId: 'third' });
    expect(again.ok).toBe(false);
  }, 60_000);
});
