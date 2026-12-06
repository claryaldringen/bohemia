import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import {
  CURRENT_LAYER_VERSIONS,
  dayIndexOf,
  foundVillage,
  type TravelLegRecord,
} from '@bohemia/game';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createSettlementRepository } from '../settlement-repository';
import { createTravelRepository } from '../travel-repository';
import { createVillageRepository } from '../village-repository';

// Registr cest (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo – Úloha 5): nohy cest
// po mapách – scéna se ptá, kdo je na mapě v daném čase; zápis podle klíče jednou, úklid skončených.

const db = createDatabase(testDatabaseUrl());
const travel = createTravelRepository(db);
const DAY = dayIndexOf({ year: 503, month: 4, day: 12 });
let villageId = '';

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
  await db.insert(schema.user).values({ id: 'hrac-1', name: '', email: 'hrac-1@example.com' });
  const settlement = await createSettlementRepository(db).createSeat({
    ownerId: 'hrac-1',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 0, y: 0 },
  });
  const state = foundVillage({
    seed: 11,
    day: DAY,
    dwellingPosition: { x: 0, z: 0, rotation: 0 },
    firstField: {
      outline: [
        [0, 0],
        [40, 0],
        [40, 40],
      ],
      parts: Array.from({ length: 12 }, (_, i) => ({
        areaM2: 133.333333,
        distanceM: 40 + i * 3.7,
        naturalFertility: 61,
        surface: 'meadow' as const,
        obstacleCost: 0,
        cell: { x: 60 + i, y: 64 },
      })),
    },
  });
  const record = await createVillageRepository(db, 1).create(settlement!.id, 'Lhota', state);
  villageId = record!.id;
});

afterAll(async () => {
  await db.$client.end();
});

/** Noha z (0, 0) přes (1, 0) do (2, 0) od `start`, na prostřední mapě čeká den. */
const leg = (key: string, start: number): TravelLegRecord => ({
  key,
  kind: 'market',
  homeVillageId: villageId,
  expeditionId: 3,
  maps: [
    { cell: { x: 0, y: 0 }, enter: start, exit: start + 2_500 },
    { cell: { x: 1, y: 0 }, waitFrom: start + 2_500, enter: start + 3_500, exit: start + 8_500 },
    { cell: { x: 2, y: 0 }, enter: start + 8_500, exit: start + 11_000 },
  ],
  party: { people: 2, carts: 1, cattle: 0, horses: 0 },
});

describe('travel repository', () => {
  it('onCell vrací nohu jen v jejím okně, record je idempotentní, prune maže skončené', async () => {
    const a = leg('market:a:1:there', 10_000);
    await travel.record([a, leg('market:b:1:there', 40_000)]);
    // týž klíč podruhé – první zápis platí
    await travel.record([{ ...a, party: { people: 9, carts: 0, cattle: 0, horses: 0 } }]);

    const mid = { x: 1, y: 0 };
    expect(await travel.onCell(mid, 12_499)).toEqual([]);
    expect(await travel.onCell(mid, 12_500)).toEqual([a]); // čeká na kraji mapy
    expect(await travel.onCell(mid, 18_499)).toEqual([a]);
    expect(await travel.onCell(mid, 18_500)).toEqual([]);
    expect(await travel.onCell({ x: 0, y: 0 }, 10_000)).toEqual([a]);
    // v obdélníku nohy, ale mimo její mapy
    expect(await travel.onCell({ x: 1, y: 1 }, 13_000)).toEqual([]);
    expect((await travel.onCell({ x: 2, y: 0 }, 50_000)).map((l) => l.key)).toEqual([
      'market:b:1:there',
    ]);

    // skončená noha (konec 21 000 < 30 000) zmizí, běžící zůstane
    expect(await travel.prune(30_000)).toBe(1);
    expect(await travel.onCell({ x: 0, y: 0 }, 10_000)).toEqual([]);
    expect(await travel.prune(30_000)).toBe(0);
    expect(await travel.onCell({ x: 0, y: 0 }, 40_000)).toHaveLength(1);
  });

  it('turn – výprava otočená domů: noha tam končí v čase otočení, zpět je její zrcadlo', async () => {
    const a = leg('market:a:1:there', 10_000);
    await travel.record([a, leg('market:a:1:back', 30_000)]);
    const input = { there: 'market:a:1:there', back: 'market:a:1:back', atMilli: 14_000 };
    await travel.turn(input);
    await travel.turn(input); // podruhé v témž čase nic nezmění
    const mid = { x: 1, y: 0 };
    expect((await travel.onCell(mid, 13_999)).map((l) => l.key)).toEqual(['market:a:1:there']);
    // od otočení na prostřední mapě jde zpět: 14 000 … 2 × 14 000 − 12 500
    const [back] = await travel.onCell(mid, 14_000);
    expect(back).toEqual({
      ...a,
      key: 'market:a:1:back',
      maps: [
        { cell: mid, enter: 14_000, exit: 15_500 },
        { cell: { x: 0, y: 0 }, enter: 15_500, exit: 18_000 },
      ],
    });
    // původní noha zpět ani zbytek nohy tam už nejsou
    expect(await travel.onCell({ x: 2, y: 0 }, 19_000)).toEqual([]);
    expect(await travel.onCell({ x: 0, y: 0 }, 35_000)).toEqual([]);
    // bez nohy tam nic
    await travel.turn({ there: 'nic:there', back: 'nic:back', atMilli: 1 });
  });

  it('noha zanikne s domovskou vsí', async () => {
    await travel.record([leg('market:a:1:back', 10_000)]);
    await db.execute(sql`DELETE FROM village WHERE id = ${villageId}`);
    expect(await travel.onCell({ x: 0, y: 0 }, 10_000)).toEqual([]);
  });
});
