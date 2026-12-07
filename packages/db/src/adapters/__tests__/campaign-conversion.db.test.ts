import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { CampaignOutbox, CampaignState, JourneyState } from '@bohemia/game';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createCampaignConversions } from '../campaign-conversion';
import { createCampaignRepository } from '../campaign-repository';
import { createJourneyRepository } from '../journey-repository';

// Převod tažení na výpravu v jednom zápisu (plán 2026-12-06-groups – Úloha B10).

const URL = testDatabaseUrl();
const db = createDatabase(URL);
const campaigns = createCampaignRepository(db);
const journeys = createJourneyRepository(db);
const conversions = createCampaignConversions(db);
const NOW = new Date('2026-12-07T12:00:00Z');
const ID = '00000000-0000-4000-8000-0000000000c2';

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
  await db.insert(schema.user).values({ id: 'a', name: '', email: 'a@example.com' });
});

afterAll(async () => {
  await db.$client.end();
});

/** Tažení – úložiště čte jen id, hráče, takt a fázi. */
function campaign(tick: number): CampaignState {
  return {
    id: ID,
    warId: null,
    playerId: 'a',
    tick,
    phase: 'marching',
  } as unknown as CampaignState;
}

function journey(id: string, tick: number): JourneyState {
  return {
    kind: 'journey',
    id,
    tick,
    phase: 'out',
    playerId: 'a',
    home: { villageId: 'lhota', cell: { x: 0, y: 0 }, pos: { x: 1.25, z: -0.5 } },
    groups: [],
  } as unknown as JourneyState;
}

const OUTBOX: CampaignOutbox = {
  villageEvents: [
    {
      villageId: 'lhota',
      day: 7,
      ref: `camp:${ID}:journey:0`,
      body: { kind: 'journey-casualty', journeyId: ID, personId: 2, outcome: 'dead', by: 'army' },
    },
  ],
  notices: [],
};

describe('createCampaignConversions', () => {
  it('výprava se stejným id vznikne se schránkou a tažení skončí', async () => {
    await campaigns.create(campaign(100), NOW);
    const input = { fromTick: 100, journey: journey(ID, 100), outbox: OUTBOX, createdAt: NOW };
    expect(await conversions.convert(ID, input)).toBe('converted');
    expect(await journeys.active()).toEqual([ID]);
    const point = await journeys.checkpoint(ID);
    expect(point!.state).toEqual(input.journey);
    expect(point!.outbox).toEqual(OUTBOX);
    expect(await campaigns.active()).toEqual([]);
    expect((await campaigns.checkpoint(ID))!.state.phase).toBe('done');
    // druhý převod nic nezmění
    expect(await conversions.convert(ID, input)).toBe('stale');
    expect(await journeys.active()).toEqual([ID]);
  });

  it('posunutý bod a nedoručená schránka – nic', async () => {
    await campaigns.create(campaign(100), NOW);
    const input = { fromTick: 90, journey: journey(ID, 90), outbox: null, createdAt: NOW };
    expect(await conversions.convert(ID, input)).toBe('stale');
    await campaigns.saveCheckpoint(ID, {
      fromTick: 100,
      seenIntents: 0,
      state: campaign(110),
      outbox: OUTBOX,
    });
    const again = { ...input, fromTick: 110, journey: journey(ID, 110) };
    expect(await conversions.convert(ID, again)).toBe('stale');
    expect(await journeys.active()).toEqual([]);
    expect(await campaigns.active()).toEqual([ID]);
  });

  it('hráč má z domovské vsi běžící výpravu – tažení běží dál', async () => {
    await campaigns.create(campaign(100), NOW);
    const other = '00000000-0000-4000-8000-0000000000d1';
    await journeys.create(journey(other, 50), NOW);
    const input = { fromTick: 100, journey: journey(ID, 100), outbox: null, createdAt: NOW };
    expect(await conversions.convert(ID, input)).toBe('taken');
    expect(await journeys.active()).toEqual([other]);
    expect(await campaigns.active()).toEqual([ID]);
  });
});
