// Bariéra ves × tažení (plán 2026-11-03 – Úloha 6.7): mez vsí u tažení z kontrolního bodu
// (`throughDay`, skupiny na mapě vsi nebo políčko od ní), nedoručené události, přednostní vsi
// a fronta workeru s mezemi.
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS, foundVillage, type JourneyState } from '@bohemia/game';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createJourneyRepository } from '../journey-repository';
import { createHouseRepository } from '../house-repository';
import { createSettlementRepository } from '../settlement-repository';
import { createVillageRepository } from '../village-repository';
import { createVillageHolds, villagesNearCampaigns } from '../village-holds';
import { createWarRepository } from '../war-repository';
import { createWorldQueue } from '../world-queue';

const db = createDatabase(testDatabaseUrl());
const holds = createVillageHolds(db);
const NOW = new Date('2026-11-07T12:00:00Z');
const DAY = 7300;
const FOUNDED = foundVillage({
  seed: 1,
  day: DAY - 5,
  dwellingPosition: { x: 0, z: 0, rotation: 0 },
});
/** Den, do kterého jsou založené vsi dopočítané. */
const LAST = FOUNDED.lastDay;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});
afterAll(async () => {
  await db.$client.end();
});

let ids: Record<'near' | 'adjacent' | 'far', string>;
beforeEach(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
  await db
    .insert(schema.user)
    .values(['a', 'd'].map((id) => ({ id, name: '', email: `${id}@example.com` })));
  const houses = createHouseRepository(db);
  const a = await houses.create({ playerId: 'a', kind: 'player', createdAt: NOW });
  const d = await houses.create({ playerId: 'd', kind: 'player', createdAt: NOW });
  await createWarRepository(db).start({
    houses: [a.id, d.id],
    startedAt: NOW,
    startedDay: 1,
    how: 'declared',
  });
  const settlements = createSettlementRepository(db);
  const villages = createVillageRepository(db, 1);
  const state = FOUNDED;
  const at = async (x: number, seat: boolean): Promise<string> => {
    const place = { ownerId: 'd', landscapeSeed: 11, layerVersions: CURRENT_LAYER_VERSIONS };
    const s = seat
      ? await settlements.createSeat({ ...place, worldCell: { x, y: 0 } })
      : await settlements.create({ ...place, worldCell: { x, y: 0 } });
    return (await villages.create(s!.id, `v${x}`, state))!.id;
  };
  ids = { near: await at(5, true), adjacent: await at(6, false), far: await at(8, false) };
});

/** Běžící výjezd hráče `a` – skupina na políčku (5, 0), domov mimo testované vsi. */
function journeyState(extra: Partial<JourneyState> = {}): JourneyState {
  return {
    kind: 'journey',
    id: '00000000-0000-4000-8000-0000000000e1',
    seed: 1,
    tick: 3_400_000_000,
    day: DAY,
    throughDay: DAY - 2,
    phase: 'out',
    playerId: 'a',
    houseId: 'h',
    leaderName: 'Bořivoj',
    home: { villageId: 'x', cell: { x: 0, y: 0 }, pos: { x: 0, z: 0 } },
    members: [],
    groups: [
      {
        id: 0,
        order: 'follow-leader',
        party: 0,
        cell: { x: 5, y: 0 },
        pos: { x: 0, z: 0 },
        goal: null,
        route: [],
        leg: null,
        arrived: false,
      },
    ],
    parties: [{ id: 0, phase: 'out', arrivedTick: null }],
    nextId: 1,
    ...extra,
  } as JourneyState;
}

describe('VillageHolds a přednostní vsi', () => {
  it('výjezd ukončený restartem (`end`) nedrží nic', async () => {
    const journeys = createJourneyRepository(db);
    const all = [ids.near, ids.adjacent, ids.far];
    await journeys.create(journeyState(), NOW);
    expect((await holds.limitOf(all)).size).toBe(2);
    await journeys.end(journeyState().id);
    expect(await holds.limitOf(all)).toEqual(new Map());
    expect(await villagesNearCampaigns(db)).toEqual([]);
  });

  it('domovská ves běžícího výjezdu drží do throughDay jako ves u skupiny a jde přednostně', async () => {
    const journeys = createJourneyRepository(db);
    const all = [ids.near, ids.adjacent, ids.far];
    const away = journeyState({
      home: { villageId: ids.far, cell: { x: 8, y: 0 }, pos: { x: 0, z: 0 } },
    });
    await journeys.create(away, NOW);
    expect(await holds.limitOf(all)).toEqual(
      new Map([
        [ids.near, DAY - 2],
        [ids.adjacent, DAY - 2],
        [ids.far, DAY - 2],
      ]),
    );
    expect((await villagesNearCampaigns(db)).sort()).toEqual(
      [ids.near, ids.adjacent, ids.far].sort(),
    );
    const queue = createWorldQueue(db);
    expect(await queue.priorityVillages()).toHaveLength(3);
    // skončený výjezd domov nedrží – ani s nedoručenými událostmi jinam
    await journeys.saveCheckpoint(away.id, {
      fromTick: away.tick,
      seenIntents: 0,
      state: { ...away, tick: away.tick + 10, phase: 'done' },
      outbox: {
        villageEvents: [
          {
            villageId: ids.near,
            day: DAY + 4,
            ref: 'r1',
            body: { kind: 'raid-day', campaignId: away.id },
          },
        ],
        notices: [],
      } as never,
    });
    expect((await holds.limitOf(all)).has(ids.far)).toBe(false);
  });

  it('další domovská ves lidí z víc vsí (homes) drží jako domov výjezdu (Úloha B9)', async () => {
    const journeys = createJourneyRepository(db);
    const homes = { [ids.far]: { villageId: ids.far, cell: { x: 8, y: 0 }, pos: { x: 0, z: 0 } } };
    await journeys.create(journeyState({ homes }), NOW);
    expect((await holds.limitOf([ids.far])).get(ids.far)).toBe(DAY - 2);
  });

  it('cílová ves nájezdu skupiny drží do throughDay, i když skupina stojí daleko (Úloha B4)', async () => {
    const journeys = createJourneyRepository(db);
    const all = [ids.near, ids.adjacent, ids.far];
    const raid = {
      id: 1,
      target: { villageId: ids.far, cell: { x: 8, y: 0 }, pos: { x: 0, z: 0 } },
      houseId: 'h2',
      parties: [0],
      people: [],
      openedTick: 0,
      loot: { foodKg: 0, herd: 0 },
      captives: [],
      discovered: [],
    };
    const away = journeyState({
      groups: [{ ...journeyState().groups[0]!, cell: { x: 20, y: 0 } }],
      raids: [raid],
    });
    await journeys.create(away, NOW);
    expect(await holds.limitOf(all)).toEqual(new Map([[ids.far, DAY - 2]]));
    expect(await villagesNearCampaigns(db)).toEqual([ids.far]);
  });

  it('varování výpravy drží varovanou ves a hradiště skupiny uprchlíků (Úloha B5)', async () => {
    const journeys = createJourneyRepository(db);
    const all = [ids.near, ids.adjacent, ids.far];
    const seen = { cell: { x: 8, y: 0 }, pos: { x: 0, z: 0 } };
    const away = journeyState({
      groups: [{ ...journeyState().groups[0]!, cell: { x: 20, y: 0 } }],
      alarm: {
        villages: [
          {
            villageId: ids.far,
            owner: { playerId: null, npc: true, houseId: null },
            seenTick: 0,
            seenAt: seen,
            warnTick: 0,
            by: 'villager',
          },
        ],
        messengers: [],
        flights: [],
        nextRef: 0,
      },
    });
    await journeys.create(away, NOW);
    expect(await holds.limitOf(all)).toEqual(new Map([[ids.far, DAY - 2]]));
    expect(await journeys.activeAlarming(ids.far)).toEqual([away.id]);
    expect(await journeys.activeAlarming(ids.near)).toEqual([]);
  });

  it('fronta: ves na mezi není pozadu, hráč s vsí pod mezí jde první', async () => {
    const queue = createWorldQueue(db);
    const today = DAY + 3;
    expect((await queue.behind(today, 5)).map((p) => p.oldestDay)).toEqual([LAST]);
    const atLimit = new Map([
      [ids.near, LAST],
      [ids.adjacent, LAST],
      [ids.far, LAST],
    ]);
    expect(await queue.behind(today, 5, atLimit)).toEqual([]);
    const below = new Map([[ids.near, DAY]]);
    expect(await queue.behind(today, 5, below)).toEqual([
      { playerId: 'd', today, oldestDay: LAST },
    ]);
  });
});

// Varování a útěk do hradiště (plán 2026-11-09 – Úloha 3; war.md – Varování, poslové a útěk do
// hradiště): tažení drží i vsi ve varování, hostitele skupin uprchlíků, kandidáty hradišť a vsi
// u běžícího posla – mez = `throughDay` jako u skupin vojska.
