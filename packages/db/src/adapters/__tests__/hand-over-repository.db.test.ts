import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, like, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { CURRENT_LAYER_VERSIONS, npcAccountId, type JourneyState } from '@bohemia/game';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createDialogRepository } from '../dialog-repository';
import { createHandOverRepository } from '../hand-over-repository';
import { createHouseRepository } from '../house-repository';
import { createJourneyRepository } from '../journey-repository';
import { createSettlementRepository } from '../settlement-repository';
import { createStewardshipRepository } from '../stewardship-repository';

const db = createDatabase(testDatabaseUrl());
const handOver = createHandOverRepository(db);
const houses = createHouseRepository(db);
const settlements = createSettlementRepository(db);
const journeys = createJourneyRepository(db);
const dialogs = createDialogRepository(db);
const stewardships = createStewardshipRepository(db);

const NOW = new Date('2026-12-12T12:00:00Z');
const JOURNEY = '00000000-0000-4000-8000-0000000000f1';
const FOREIGN_VILLAGE = '00000000-0000-4000-8000-0000000000f2';
const PLAYER = 'hrac';
const OTHER = 'jiny';

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});

afterAll(async () => {
  await db.$client.end();
});

/** Výprava hráče na cestě (minimální stav jako v journey-repository.db.test.ts). */
function journeyState(houseId: string): JourneyState {
  return {
    kind: 'journey',
    id: JOURNEY,
    seed: 7,
    tick: 1,
    day: 3,
    throughDay: 2,
    phase: 'out',
    playerId: PLAYER,
    houseId,
    leaderName: 'Bořivoj',
    home: { villageId: 'v', cell: { x: 0, y: 0 }, pos: { x: 0, z: 0 } },
    members: [],
    groups: [],
    parties: [],
    nextId: 1,
  } as unknown as JourneyState;
}

interface World {
  houseId: string;
  seatId: string;
  secondId: string;
  outgoingId: string;
  incomingId: string;
  openDialogId: string;
  carriedDialogId: string;
  droppedDialogId: string;
}

/** Rod hráče se sídly, výpravou, dialogy a správou cizí vsi; cizí rod `jiny`. */
async function seedWorld(): Promise<World> {
  for (const id of [PLAYER, OTHER]) {
    await db.insert(schema.user).values({ id, name: '', email: `${id}@example.com` });
  }
  const house = await houses.create({ playerId: PLAYER, kind: 'player', createdAt: NOW });
  const other = await houses.create({ playerId: OTHER, kind: 'player', createdAt: NOW });
  const base = { landscapeSeed: 1, layerVersions: CURRENT_LAYER_VERSIONS };
  const seat = await settlements.createSeat({
    ...base,
    ownerId: PLAYER,
    worldCell: { x: 0, y: 0 },
    layerVersions: { ...CURRENT_LAYER_VERSIONS, premium: 1 },
    premiumType: 'mountain-pass',
  });
  // typ krajiny patří hráči až s vsí na sídle (lastPremiumType)
  await db
    .insert(schema.village)
    .values({ settlementId: seat!.id, name: 'Ves', state: {} as never, asleep: false });
  const second = await settlements.create({ ...base, ownerId: PLAYER, worldCell: { x: 1, y: 0 } });
  const outgoing = await settlements.create({
    ...base,
    ownerId: PLAYER,
    worldCell: { x: 2, y: 0 },
  });
  const incoming = await settlements.create({
    ...base,
    ownerId: OTHER,
    worldCell: { x: 5, y: 5 },
  });
  await settlements.transferHolder(outgoing!.id, PLAYER, OTHER);
  await settlements.transferHolder(incoming!.id, OTHER, PLAYER);
  await journeys.create(journeyState(house.id), NOW);
  const dialog = { playerId: PLAYER, kind: 'levy' as const, refId: 'r', year: 500, body: {} };
  const open = await dialogs.openOnce('open', dialog);
  const carried = await dialogs.openOnce('carried', { ...dialog, status: 'carried' });
  const dropped = await dialogs.openOnce('dropped', dialog);
  await dialogs.lapse(dropped!.id);
  await stewardships.start({
    villageId: FOREIGN_VILLAGE,
    stewardHouseId: house.id,
    holderHouseId: other.id,
    kind: 'player',
    vassalageId: null,
    since: NOW,
  });
  return {
    houseId: house.id,
    seatId: seat!.id,
    secondId: second!.id,
    outgoingId: outgoing!.id,
    incomingId: incoming!.id,
    openDialogId: open!.id,
    carriedDialogId: carried!.id,
    droppedDialogId: dropped!.id,
  };
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
});

describe('hand-over repository', () => {
  it('předá rod, sídla, výpravu, dialogy a správu NPC účtu; hráči nezůstane nic', async () => {
    const w = await seedWorld();
    const npc = npcAccountId(w.houseId);
    expect(npc).toBe(`npc-${w.houseId}`);

    const result = await handOver.handOverToNpc({
      houseId: w.houseId,
      fromPlayerId: PLAYER,
      now: NOW,
    });

    expect(result).toEqual({
      npcPlayerId: npc,
      settlements: 4,
      journeys: 1,
      dialogs: 2,
      stewardships: 1,
    });
    // rod pod NPC: kind 'npc' s NPC účtem; hráč žádný živý rod nemá, NPC účet ano
    expect(await houses.byId(w.houseId)).toMatchObject({ kind: 'npc', playerId: npc });
    expect(await houses.activeOf(PLAYER)).toBeNull();
    expect(await houses.activeOf(npc)).toMatchObject({ id: w.houseId });
    // sídla: hráč nic, NPC sídelní první a druhé; čekající na hráče čeká na NPC, předávané dál
    expect(await settlements.listActive(PLAYER)).toEqual([]);
    expect(await settlements.findSeat(PLAYER)).toBeNull();
    expect((await settlements.listActive(npc)).map((s) => [s.id, s.isSeat])).toEqual([
      [w.seatId, true],
      [w.secondId, false],
    ]);
    expect((await settlements.acceptTransfers(npc)).map((s) => s.id)).toEqual([w.incomingId]);
    expect((await settlements.acceptTransfers(OTHER)).map((s) => s.id)).toEqual([w.outgoingId]);
    // typ prémiové krajiny zůstává hráči
    expect(await settlements.lastPremiumType(PLAYER)).toBe('mountain-pass');
    // výprava, dialogy a správa
    expect(await journeys.activeOfPlayer(PLAYER)).toEqual([]);
    expect(await journeys.activeOfPlayer(npc)).toEqual([JOURNEY]);
    expect(await dialogs.listOpen(PLAYER)).toEqual([]);
    expect((await dialogs.byId(w.openDialogId))?.playerId).toBe(npc);
    expect(await dialogs.byId(w.carriedDialogId)).toMatchObject({
      playerId: npc,
      status: 'carried',
    });
    expect((await dialogs.byId(w.droppedDialogId))?.playerId).toBe(PLAYER);
    expect(await stewardships.of(FOREIGN_VILLAGE)).toMatchObject({ kind: 'npc' });
    // NPC účet: řádek uživatele bez přihlašovacího účtu
    const [account] = await db.select().from(schema.user).where(eq(schema.user.id, npc));
    expect(account).toMatchObject({ email: `${npc}@npc.invalid`, emailVerified: false });
    expect(await db.select().from(schema.account).where(eq(schema.account.userId, npc))).toEqual(
      [],
    );
  });

  it('druhé předání nic nenajde a nic nezmění', async () => {
    const w = await seedWorld();
    await handOver.handOverToNpc({ houseId: w.houseId, fromPlayerId: PLAYER, now: NOW });
    const before = await db.select().from(schema.settlement);
    expect(
      await handOver.handOverToNpc({ houseId: w.houseId, fromPlayerId: PLAYER, now: NOW }),
    ).toBeNull();
    expect(await db.select().from(schema.settlement)).toEqual(before);
    // cizí rod hráči nepatří
    const other = await houses.activeOf(OTHER);
    expect(
      await handOver.handOverToNpc({ houseId: other!.id, fromPlayerId: PLAYER, now: NOW }),
    ).toBeNull();
    expect(await houses.byId(other!.id)).toMatchObject({ kind: 'player', playerId: OTHER });
  });

  it('souběžná dvě předání: předá jedno, NPC účet je jeden', async () => {
    const w = await seedWorld();
    const input = { houseId: w.houseId, fromPlayerId: PLAYER, now: NOW };
    const results = await Promise.all([
      handOver.handOverToNpc(input),
      handOver.handOverToNpc(input),
    ]);
    expect(results.filter((r) => r !== null)).toHaveLength(1);
    expect(await db.select().from(schema.user).where(like(schema.user.id, 'npc-%'))).toHaveLength(
      1,
    );
    expect(await settlements.listActive(npcAccountId(w.houseId))).toHaveLength(2);
  });
});
