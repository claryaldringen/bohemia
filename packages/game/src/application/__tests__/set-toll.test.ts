import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { block, makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { foundVillageForSettlement } from '../found-village';
import { ACTION_RIGHTS, villageRights } from '../rights';
import { INVALID_TOLL, setToll } from '../set-toll';
import type { SeedSource } from '../settlements';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';

// Mýto sídla (markets.md – Mýto a cesty karavan; Martin 2. 12. 2026: „Ať si ho určí hráč“).

const seeds: SeedSource = { nextSeed: () => 4242 };
const landscape = makeLandscape({ surface: () => 'meadow' });

async function setup(): Promise<{
  villages: InMemoryVillages;
  settlements: InMemorySettlements;
  villageId: string;
  settlementId: string;
}> {
  const settlements = new InMemorySettlements();
  const seat = await settlements.createSeat({
    ownerId: 'hrac-1',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 0, y: 0 },
  });
  if (!seat) throw new Error('sídlo');
  const villages = new InMemoryVillages();
  const founded = await foundVillageForSettlement(
    { villages, seeds },
    {
      settlementId: seat.id,
      landscape,
      today: dayIndexOf({ year: 503, month: 4, day: 12 }),
      name: 'Libice',
      dwelling: { x: -50, z: -50, rotation: 0 },
      fieldCells: block(6, 6, 4, 4),
    },
  );
  if (!founded.ok) throw new Error(founded.reason);
  return { villages, settlements, villageId: founded.village.id, settlementId: seat.id };
}

describe('setToll', () => {
  it('uloží mýto sídla a vrátí ves; sídlo ho drží i se správcem', async () => {
    const { villages, settlements, villageId, settlementId } = await setup();
    const result = await setToll({ villages, settlements }, { villageId, coins: 12 });
    expect(result.ok).toBe(true);
    expect((await settlements.find(settlementId))?.tollCoins).toBe(12);
    await setToll({ villages, settlements }, { villageId, coins: 0 });
    expect((await settlements.find(settlementId))?.tollCoins).toBe(0);
  });

  it('odmítne záporné, necelé a nekonečné mýto – sídlo se nezmění', async () => {
    const { villages, settlements, villageId, settlementId } = await setup();
    await setToll({ villages, settlements }, { villageId, coins: 5 });
    for (const coins of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(await setToll({ villages, settlements }, { villageId, coins })).toEqual({
        ok: false,
        reason: INVALID_TOLL,
      });
    }
    expect((await settlements.find(settlementId))?.tollCoins).toBe(5);
  });

  it('neznámá ves se odmítne', async () => {
    const { villages, settlements } = await setup();
    const result = await setToll({ villages, settlements }, { villageId: 'nic', coins: 1 });
    expect(result.ok).toBe(false);
  });

  it('právo `setToll` má jen držitel – správce cizí vsi ne', () => {
    expect(ACTION_RIGHTS.setToll).toBe('war');
    const steward = villageRights({
      villageId: 'v',
      villages: [],
      playerLord: null,
      day: 0,
      stewarding: true,
    });
    expect(steward.allowed.has(ACTION_RIGHTS.setToll)).toBe(false);
  });
});
