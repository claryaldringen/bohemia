import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { JourneyState, PatrolPoint } from '@bohemia/game';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createJourneyRepository } from '../journey-repository';
import { createPatrolRepository } from '../patrol-repository';

// Registr hlídek (plán 2026-12-05-patrols – Úloha 2): srovnání nahradí body výpravy, čtení podle
// políček a domovské vsi, skončená výprava body nemá (konec, kaskáda při smazání výpravy).

const db = createDatabase(testDatabaseUrl());
const journeys = createJourneyRepository(db);
const patrols = createPatrolRepository(db);
const NOW = new Date('2026-12-05T12:00:00Z');
const ID = '00000000-0000-4000-8000-0000000000f1';
const ID2 = '00000000-0000-4000-8000-0000000000f2';

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
  await db
    .insert(schema.user)
    .values(['a', 'b'].map((id) => ({ id, name: '', email: `${id}@example.com` })));
});

afterAll(async () => {
  await db.$client.end();
});

/** Výjezd hráče `playerId` z vsi `villageId`. */
function state(id: string, playerId: string, villageId: string): JourneyState {
  return {
    kind: 'journey',
    id,
    seed: 7,
    tick: 10,
    day: 3,
    phase: 'out',
    playerId,
    houseId: `h-${playerId}`,
    home: { villageId, cell: { x: 0, y: 0 }, pos: { x: 0, z: 0 } },
    members: [],
    groups: [],
    parties: [],
    nextId: 1,
  } as JourneyState;
}

/** Bod hlídky – hlouček `groupId` výpravy `journeyId` na políčku `cell`. */
function point(
  journeyId: string,
  groupId: number,
  cell: { x: number; y: number },
  homeVillageId = 'v1',
): PatrolPoint {
  return {
    key: `${journeyId}:${groupId}`,
    journeyId,
    homeVillageId,
    houseId: 'h-a',
    playerId: 'a',
    partyId: 0,
    groupId,
    cell,
    pos: { x: 0.1 + 0.2, z: -1e-7 },
    sightM: 150,
    target: { x: 1 / 3, z: 0 },
    settings: {
      inward: { blocked: true, feeCoins: 5, ownPass: false },
      outward: { blocked: false, feeCoins: 0, ownPass: true },
    },
    ...(groupId === 2 ? { bySteward: true as const } : {}),
  };
}

describe('createPatrolRepository', () => {
  it('srovnání nahradí body výpravy, jiné výpravy nechá', async () => {
    await journeys.create(state(ID, 'a', 'v1'), NOW);
    await journeys.create(state(ID2, 'b', 'v2'), NOW);
    const other = point(ID2, 0, { x: 3, y: 1 }, 'v2');
    await patrols.syncJourney(ID2, [other]);
    await patrols.syncJourney(ID, [point(ID, 0, { x: 3, y: 1 }), point(ID, 1, { x: 4, y: 1 })]);
    const moved = point(ID, 2, { x: 5, y: 1 });
    await patrols.syncJourney(ID, [moved]);
    expect(await patrols.ofVillage('v1')).toEqual([moved]);
    expect(await patrols.onCells([{ x: 3, y: 1 }])).toEqual([other]);
    await patrols.syncJourney(ID, []);
    expect(await patrols.ofVillage('v1')).toEqual([]);
    expect(await patrols.ofVillage('v2')).toEqual([other]);
  });

  it('onCells – body na políčkách podle klíče; bez políček nic', async () => {
    await journeys.create(state(ID, 'a', 'v1'), NOW);
    await journeys.create(state(ID2, 'b', 'v2'), NOW);
    const [p0, p1, p2, p3] = [
      point(ID, 0, { x: 3, y: 1 }),
      point(ID, 1, { x: 4, y: 1 }),
      point(ID, 2, { x: 9, y: 9 }),
      point(ID, 3, { x: -2, y: -5 }),
    ];
    const q = point(ID2, 0, { x: 4, y: 1 }, 'v2');
    await patrols.syncJourney(ID, [p3, p2, p1, p0]);
    await patrols.syncJourney(ID2, [q]);
    expect(
      await patrols.onCells([
        { x: 4, y: 1 },
        { x: 3, y: 1 },
        { x: -2, y: -5 },
        { x: -5, y: -2 },
      ]),
    ).toEqual([p0, p1, p3, q]);
    expect(await patrols.onCells([{ x: 1, y: 3 }])).toEqual([]);
    expect(await patrols.onCells([])).toEqual([]);
    expect(await patrols.ofVillage('v2')).toEqual([q]);
  });

  it('byKey – bod podle klíče (cíl tažení), hlídka, která nestojí, null', async () => {
    await journeys.create(state(ID, 'a', 'v1'), NOW);
    const p1 = point(ID, 1, { x: 4, y: 1 });
    await patrols.syncJourney(ID, [point(ID, 0, { x: 3, y: 1 }), p1]);
    expect(await patrols.byKey(p1.key)).toEqual(p1);
    await patrols.syncJourney(ID, []);
    expect(await patrols.byKey(p1.key)).toBeNull();
  });

  it('konec výpravy body smaže a skončená výprava nové nedostane', async () => {
    await journeys.create(state(ID, 'a', 'v1'), NOW);
    await patrols.syncJourney(ID, [point(ID, 0, { x: 3, y: 1 })]);
    await journeys.end(ID);
    expect(await patrols.ofVillage('v1')).toEqual([]);
    await patrols.syncJourney(ID, [point(ID, 0, { x: 3, y: 1 })]);
    expect(await patrols.onCells([{ x: 3, y: 1 }])).toEqual([]);
  });

  it('smazaná výprava zmizí z registru i s body (kaskáda)', async () => {
    await journeys.create(state(ID, 'a', 'v1'), NOW);
    await patrols.syncJourney(ID, [point(ID, 0, { x: 3, y: 1 })]);
    await db.execute(sql`DELETE FROM journey WHERE id = ${ID}`);
    expect(await patrols.ofVillage('v1')).toEqual([]);
  });
});
