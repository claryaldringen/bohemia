import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS, generateLandscape } from '../../domain/landscape';
import { carveCoVillage } from '../../domain/village/people/co-village';
import {
  carvablePerson,
  pairSource,
} from '../../domain/village/core/__tests__/co-village-fixtures';
import { advancePlayer, WORLD_STEP_DAYS } from '../advance-world';
import type { PlayerLock } from '../locks';
import type { LandscapeSource } from '../settlements';
import { InMemoryPlayerLock } from './in-memory-locks';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';

// Worker dopočte dvojici vsí na jedné mapě pod zámky obou pánů (worker.md – Dvě vsi na mapě).

const landscape = generateLandscape(1);
const landscapes: LandscapeSource = { landscapeOf: () => landscape };
const HOST_OWNER = 'pan-host';
const GUEST_OWNER = 'pan-host-2';

async function setup() {
  const source = pairSource();
  const pair = carveCoVillage(source, {
    hostVillageId: 'village-1',
    guestVillageId: 'village-2',
    personId: carvablePerson(source),
    seed: 777,
  });
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const seat = await settlements.createSeat({
    ownerId: HOST_OWNER,
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 0, y: 0 },
  });
  const co = await settlements.createCoSettlement({
    ownerId: GUEST_OWNER,
    mapSettlementId: seat!.id,
  });
  const host = await villages.add(seat!.id, 'Host', pair.host);
  const guest = await villages.add(co!.id, 'Host – druhá', pair.guest);
  villages.pairOnMap(host.id, guest.id, { host: HOST_OWNER, guest: GUEST_OWNER });
  const locks = new InMemoryPlayerLock();
  const deps = { settlements, villages, landscapes, worldSeed: 4242, locks };
  return { deps, villages, locks, today: pair.host.lastDay + 3 };
}

describe('advancePlayer – dvojice na mapě', () => {
  it('worker dopočte dvojici jednou – druhý pán ji najde hotovou', async () => {
    const { deps, villages, today } = await setup();
    const a = await advancePlayer(deps, { playerId: HOST_OWNER, today, stepDays: WORLD_STEP_DAYS });
    const b = await advancePlayer(deps, {
      playerId: GUEST_OWNER,
      today,
      stepDays: WORLD_STEP_DAYS,
    });
    expect(a).toMatchObject({ outcome: 'done', villages: 1 });
    expect(b).toMatchObject({ outcome: 'done', villages: 0 });
    expect(villages.records.get('village-1')!.state.lastDay).toBe(today);
    expect(villages.records.get('village-2')!.state.lastDay).toBe(today);
  }, 60_000);

  it('zámek druhého pána obsazený → busy a nic se neuloží', async () => {
    const { deps, villages, locks, today } = await setup();
    const before = [...villages.records.values()].map((r) => r.version);
    const held = locks.run(
      GUEST_OWNER,
      () => new Promise<void>((resolve) => setTimeout(resolve, 20)),
    );
    const a = await advancePlayer(deps, { playerId: HOST_OWNER, today, stepDays: WORLD_STEP_DAYS });
    await held;
    expect(a).toMatchObject({ outcome: 'busy', villages: 0 });
    expect([...villages.records.values()].map((r) => r.version)).toEqual(before);
    // zámek hráče A se vrátil – další pokus projde
    const again = await advancePlayer(deps, {
      playerId: HOST_OWNER,
      today,
      stepDays: WORLD_STEP_DAYS,
    });
    expect(again).toMatchObject({ outcome: 'done', villages: 1 });
  }, 60_000);

  it('dopočet dvojice bere zámky obou pánů', async () => {
    const { deps, today } = await setup();
    const taken: string[] = [];
    const locks: PlayerLock = {
      run: (id, run) => deps.locks.run(id, run),
      tryRun: (id, run) => {
        taken.push(id);
        return deps.locks.tryRun(id, run);
      },
    };
    await advancePlayer({ ...deps, locks }, { playerId: HOST_OWNER, today, stepDays: 1 });
    expect(new Set(taken)).toEqual(new Set([HOST_OWNER, GUEST_OWNER]));
  }, 60_000);
});
