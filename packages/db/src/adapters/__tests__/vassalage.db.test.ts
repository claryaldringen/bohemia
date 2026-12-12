import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql, type SQL } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createActivityRepository } from '../activity-repository';
import { createHouseRepository } from '../house-repository';
import { createInviteRepository } from '../invite-repository';
import { createSuccessionCreditRepository } from '../succession-credit-repository';
import { createVassalageRepository } from '../vassalage-repository';

const db = createDatabase(testDatabaseUrl());
const vassalages = createVassalageRepository(db);
const activity = createActivityRepository(db);
const credits = createSuccessionCreditRepository(db);
const houses = createHouseRepository(db);
const invites = createInviteRepository(db);

const NOW = new Date('2026-11-05T12:00:00Z');
const LATER = new Date('2026-11-19T12:00:00Z');
const ids: string[] = [];

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
  ids.length = 0;
  for (const id of ['a', 'b', 'c', 'd']) {
    await db.insert(schema.user).values({ id, name: '', email: `${id}@example.com` });
    ids.push((await houses.create({ playerId: id, kind: 'player', createdAt: NOW })).id);
  }
});

afterAll(async () => {
  await db.$client.end();
});

function edge(lord: number, vassal: number) {
  return {
    lordHouseId: ids[lord]!,
    vassalHouseId: ids[vassal]!,
    terms: {},
    origin: 'invite' as const,
    sinceAt: NOW,
    sinceDay: 5,
  };
}

describe('VassalageRepository (Drizzle)', () => {
  it('create téže dvojice vrátí živou dohodu, i souběžně; po skončení lze založit novou (M3)', async () => {
    const [x, y, z] = await Promise.all([
      vassalages.create(edge(0, 1)),
      vassalages.create(edge(0, 1)),
      vassalages.create(edge(0, 1)),
    ]);
    expect(new Set([x.id, y.id, z.id]).size).toBe(1);
    expect(await vassalages.activeOf(ids[0]!)).toHaveLength(1);
    // opačný směr je jiná dvojice
    const back = await vassalages.create(edge(1, 0));
    expect(back.id).not.toBe(x.id);
    expect(await vassalages.end(x.id, 'vypovězení', LATER)).toBe(true);
    const next = await vassalages.create(edge(0, 1));
    expect(next.id).not.toBe(x.id);
  });

  it('reassignLord přepíše pána živé dohody a nic jiného; skončená dohoda se nemění', async () => {
    const v = await vassalages.create(edge(0, 1));
    expect(await vassalages.reassignLord(v.id, ids[2]!)).toBe(true);
    const moved = await vassalages.byId(v.id);
    expect(moved).toMatchObject({ lordHouseId: ids[2], vassalHouseId: ids[1], sinceDay: 5 });
    expect(moved?.version).toBe(v.version);
    expect(await vassalages.activeOf(ids[0]!)).toHaveLength(0);
    await vassalages.end(v.id, 'vypovězení', LATER);
    expect(await vassalages.reassignLord(v.id, ids[3]!)).toBe(false);
  });

  it('migrace 0050 na duplicitní živé dohody selže čitelně', async () => {
    const file = path.join(import.meta.dirname, '../../../drizzle/0050_vassalage_pair_unique.sql');
    const [guard] = readFileSync(file, 'utf8').split('--> statement-breakpoint');
    await db.execute(sql`DROP INDEX "vassalage_pair_alive_uq"`);
    try {
      for (let i = 0; i < 2; i++) {
        await db.insert(schema.vassalage).values(edge(2, 3));
      }
      await expect(db.execute(sql.raw(guard!))).rejects.toThrow(/duplicitní živé dohody/);
    } finally {
      await db.execute(sql`DELETE FROM "vassalage"`);
      await db.execute(
        sql`CREATE UNIQUE INDEX "vassalage_pair_alive_uq" ON "vassalage" USING btree ("lord_house_id","vassal_house_id") WHERE "vassalage"."ended_at" IS NULL`,
      );
    }
  });

  it('create, activeOf pro pána i vazala, end jen jednou', async () => {
    const v = await vassalages.create(edge(0, 1));
    expect(v).toMatchObject({ origin: 'invite', breaches: 0, version: 1, endedAt: null });
    expect(await vassalages.activeOf(ids[0]!)).toHaveLength(1);
    expect(await vassalages.activeOf(ids[1]!)).toHaveLength(1);
    expect(await vassalages.end(v.id, 'vypovězení', LATER)).toBe(true);
    expect(await vassalages.end(v.id, 'vypovězení', LATER)).toBe(false);
    expect(await vassalages.activeOf(ids[0]!)).toHaveLength(0);
  });

  it('edgesNear sleduje živé hrany do dané hloubky v obou směrech', async () => {
    await vassalages.create(edge(0, 1));
    await vassalages.create(edge(1, 2));
    const ended = await vassalages.create(edge(2, 3));
    await vassalages.end(ended.id, 'x', LATER);
    expect(await vassalages.edgesNear(ids[1]!, 1)).toHaveLength(2);
    expect(await vassalages.edgesNear(ids[0]!, 1)).toEqual([
      { lordHouseId: ids[0], vassalHouseId: ids[1] },
    ]);
    expect(await vassalages.edgesNear(ids[0]!, 3)).toHaveLength(2);
    expect(await vassalages.edgesNear(ids[3]!, 2)).toHaveLength(0);
  });

  it('edgesAbove a edgesBelow vrátí jen živé hrany stromu, i s kruhem', async () => {
    for (const id of ['e', 'f']) {
      await db.insert(schema.user).values({ id, name: '', email: `${id}@example.com` });
      ids.push((await houses.create({ playerId: id, kind: 'player', createdAt: NOW })).id);
    }
    const names = new Map(ids.map((id, i) => [id, String(i)]));
    const show = (edges: { lordHouseId: string; vassalHouseId: string }[]): string[] =>
      edges.map((e) => `${names.get(e.lordHouseId)}>${names.get(e.vassalHouseId)}`).sort();
    await vassalages.create(edge(0, 1));
    await vassalages.create(edge(1, 2));
    await vassalages.create(edge(3, 1)); // druhý pán rodu 1
    await vassalages.create(edge(3, 4)); // mimo strom rodu 2 nahoru i rodu 0 dolů
    const ended = await vassalages.create(edge(2, 5));
    await vassalages.end(ended.id, 'x', LATER);

    expect(show(await vassalages.edgesBelow(ids[0]!))).toEqual(['0>1', '1>2']);
    expect(show(await vassalages.edgesAbove(ids[2]!))).toEqual(['0>1', '1>2', '3>1']);
    expect(await vassalages.edgesBelow(ids[2]!)).toEqual([]);
    expect(await vassalages.edgesAbove(ids[0]!)).toEqual([]);

    // kruh 0 → 1 → 2 → 0 dotaz zastaví
    await vassalages.create(edge(2, 0));
    expect(show(await vassalages.edgesBelow(ids[0]!))).toEqual(['0>1', '1>2', '2>0']);
    expect(show(await vassalages.edgesAbove(ids[0]!))).toEqual(['0>1', '1>2', '2>0', '3>1']);
  });

  it('strom na 1 000 rodech – řetěz, široký strom a kruh (čas do docs/code/vassalage.md)', async () => {
    await db.execute(sql`
      INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
      SELECT 'u' || g, '', 'u' || g || '@example.com', false, now(), now() FROM generate_series(1, 1000) g`);
    await db.execute(sql`
      INSERT INTO house (player_id, kind) SELECT 'u' || g, 'player' FROM generate_series(1, 1000) g`);
    const houseOf = async (playerId: string): Promise<string> =>
      (await db.execute<{ id: string }>(sql`SELECT id FROM house WHERE player_id = ${playerId}`))
        .rows[0]!.id;
    const root = await houseOf('u1');
    const leaf = await houseOf('u1000');
    // rody u1…u1000 s číslem g; `parent` = číslo pána rodu g
    const link = async (parent: SQL): Promise<void> => {
      await db.execute(sql`
        WITH h AS (SELECT id, substr(player_id, 2)::int AS g FROM house WHERE player_id LIKE 'u%')
        INSERT INTO vassalage (lord_house_id, vassal_house_id, origin, since_at, since_day)
        SELECT l.id, v.id, 'invite', now(), 1 FROM h v JOIN h l ON l.g = ${parent}`);
      await db.execute(sql`ANALYZE`);
    };
    const measure = async (
      label: string,
      query: () => Promise<unknown[]>,
      expected: number,
    ): Promise<void> => {
      await query(); // zahřátí
      const times: number[] = [];
      for (let i = 0; i < 5; i++) {
        const t = performance.now();
        expect(await query()).toHaveLength(expected);
        times.push(performance.now() - t);
      }
      console.log(`${label}: ${times.map((t) => t.toFixed(1)).join(' / ')} ms`);
    };

    await link(sql`v.g - 1`); // řetěz u1 → u2 → … → u1000
    await measure('edgesBelow(řetěz 1000 rodů)', () => vassalages.edgesBelow(root), 999);
    await measure('edgesAbove(řetěz 1000 rodů)', () => vassalages.edgesAbove(leaf), 999);
    await db.execute(sql`
      INSERT INTO vassalage (lord_house_id, vassal_house_id, origin, since_at, since_day)
      VALUES (${leaf}, ${root}, 'invite', now(), 1)`);
    await measure('edgesBelow(kruh 1000 rodů)', () => vassalages.edgesBelow(root), 1000);
    await measure('edgesAbove(kruh 1000 rodů)', () => vassalages.edgesAbove(root), 1000);
    await db.execute(sql`DELETE FROM vassalage`);
    await link(sql`(v.g - 2) / 10 + 1 AND v.g > 1`); // každý pán 10 vazalů, 4 patra
    await measure('edgesBelow(široký strom 1000 rodů)', () => vassalages.edgesBelow(root), 999);
    await measure('edgesAbove(list širokého stromu)', () => vassalages.edgesAbove(leaf), 3);
  }, 60_000);
});

describe('ActivityRepository (Drizzle)', () => {
  it('record je idempotentní, distinctDays počítá různé dny', async () => {
    await activity.record('a', '2026-11-05');
    await activity.record('a', '2026-11-05');
    await activity.record('a', '2026-11-06');
    await activity.record('b', '2026-11-05');
    expect(await activity.distinctDays('a')).toBe(2);
    expect(await activity.distinctDays('c')).toBe(0);
  });
});

describe('SuccessionCreditRepository (Drizzle)', () => {
  it('grantOnce jednou za pozvaného, consumeOne ubere kredit a zapíše den', async () => {
    expect(await credits.grantOnce('a', 'b', NOW)).toBe(true);
    expect(await credits.grantOnce('a', 'b', NOW)).toBe(false);
    expect(await credits.grantOnce('a', 'c', NOW)).toBe(true);
    expect(await credits.unused('a')).toBe(2);
    expect(await credits.consumeOne('a', 321)).toBe(true);
    expect(await credits.unused('a')).toBe(1);
    const used = await db.select().from(schema.successionCredit);
    expect(used.filter((r) => r.usedDay === 321)).toHaveLength(1);
    expect(await credits.consumeOne('a', 322)).toBe(true);
    expect(await credits.consumeOne('a', 323)).toBe(false);
  });

  it('updateTerms přepíše podmínky jen při shodě verze a jen u živé dohody', async () => {
    const v = await vassalages.create(edge(0, 1));
    const terms = { service: { men: 3, days: 20 }, targetVillageId: 'ves-1' };
    expect(await vassalages.updateTerms(v.id, terms, 1)).toBe(true);
    // stará verze už neprojde (souběžná změna)
    expect(await vassalages.updateTerms(v.id, {}, 1)).toBe(false);
    expect(await vassalages.byId(v.id)).toMatchObject({ terms, version: 2 });
    await vassalages.end(v.id, 'renounced', LATER);
    expect(await vassalages.updateTerms(v.id, {}, 2)).toBe(false);
    expect((await vassalages.byId(v.id))?.terms).toEqual(terms);
  });

  it('addBreach zvedne počet a dohodu neukončí; skončenou nezapíše', async () => {
    const v = await vassalages.create(edge(0, 1));
    expect(await vassalages.addBreach(v.id, 'levy', 40)).toBe(true);
    expect(await vassalages.addBreach(v.id, 'summons', 41)).toBe(true);
    expect(await vassalages.byId(v.id)).toMatchObject({ breaches: 2, endedAt: null });
    expect(await vassalages.activeOf(ids[0]!)).toHaveLength(1);
    await vassalages.end(v.id, 'renounced', LATER);
    expect(await vassalages.addBreach(v.id, 'repay', 42)).toBe(false);
    expect(await vassalages.byId('00000000-0000-0000-0000-000000000000')).toBeNull();
  });

  it('souběžné consumeOne nespotřebují jeden kredit dvakrát', async () => {
    await credits.grantOnce('a', 'b', NOW);
    const results = await Promise.all([credits.consumeOne('a', 1), credits.consumeOne('a', 2)]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });
});

describe('InviteRepository.listUsed', () => {
  it('vrací jen využité kódy', async () => {
    await invites.issue({ code: 'AAAAAAAA', issuerId: 'a', createdAt: NOW, validUntil: LATER });
    await invites.issue({ code: 'BBBBBBBB', issuerId: 'a', createdAt: NOW, validUntil: LATER });
    await invites.reserve('AAAAAAAA', 'b', NOW);
    await invites.consumeReservation('b', NOW);
    const used = await invites.listUsed();
    expect(used.map((i) => i.code)).toEqual(['AAAAAAAA']);
  });
});
