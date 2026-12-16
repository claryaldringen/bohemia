// Identita světa v databázi (docs/code/world.md – Identita světa): první ostrý start ji zapíše,
// další ji porovná; souběžný první start webu i workeru (dva pooly) dopadne vždy na jeden řádek.
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { claimWorldIdentity, createDatabase } from '@bohemia/db';
import { testDatabaseUrl } from '@bohemia/db/test-database';
import { checkWorldIdentity } from '../world-identity';

const web = createDatabase(testDatabaseUrl());
const worker = createDatabase(testDatabaseUrl());
const ENV = {
  NODE_ENV: 'production',
  WORLD_START: '2027-02-01T00:00:00+01:00',
  WORLD_END: '2028-02-01T00:00:00+01:00',
  WORLD_SEED: '987654',
};
let saved: Record<string, unknown>[] = [];

async function rows(): Promise<number> {
  const result = await web.execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM world_identity`,
  );
  return result.rows[0]!.n;
}

beforeAll(async () => {
  await migrate(web, {
    migrationsFolder: path.join(import.meta.dirname, '../../../db/drizzle'),
  });
  // databázi sdílí i e2e (zapíše svou identitu) – po testu se vrátí, jak byla
  saved = (await web.execute(sql`SELECT * FROM world_identity`)).rows;
});
beforeEach(async () => {
  await web.execute(sql`DELETE FROM world_identity`);
});
afterAll(async () => {
  await web.execute(sql`DELETE FROM world_identity`);
  for (const row of saved) {
    await web.execute(sql`INSERT INTO world_identity (id, start_at, end_at, seed, created_at)
      VALUES (${row.id}, ${row.start_at}, ${row.end_at}, ${row.seed}, ${row.created_at})`);
  }
  await web.$client.end();
  await worker.$client.end();
});

describe('identita světa v databázi', () => {
  it('první start zapíše, další se stejným prostředím projde, s jiným odmítne', async () => {
    const warnings: string[] = [];
    await checkWorldIdentity(web, ENV, (m) => warnings.push(m));
    expect(await rows()).toBe(1);
    await checkWorldIdentity(worker, ENV, (m) => warnings.push(m));
    expect(warnings).toEqual([]);
    for (const change of [
      { WORLD_START: '2027-02-02T00:00:00+01:00' },
      { WORLD_END: '2028-03-01T00:00:00+01:00' },
      { WORLD_SEED: '987655' },
      { WORLD_START: '', WORLD_END: '' },
    ]) {
      await expect(
        checkWorldIdentity(worker, { ...ENV, ...change }, () => undefined),
      ).rejects.toThrow(/Identita světa v databázi se liší/);
    }
    // uložená identita se nepřepíše
    const stored = await claimWorldIdentity(web, { startMs: 0, endMs: 1, seed: 1 });
    expect(stored).toEqual({
      startMs: Date.parse(ENV.WORLD_START),
      endMs: Date.parse(ENV.WORLD_END),
      seed: 987654,
    });
  });

  it('e2e (vývojové nástroje) rozdíl jen ohlásí, mimo produkci se nic nezapíše ani neporovná', async () => {
    await checkWorldIdentity(web, { ...ENV, NODE_ENV: 'development' }, () => undefined);
    expect(await rows()).toBe(0);
    await checkWorldIdentity(web, ENV, () => undefined);
    const warnings: string[] = [];
    await checkWorldIdentity(web, { ...ENV, WORLD_SEED: '1', BOHEMIA_DEV_TOOLS: '1' }, (m) =>
      warnings.push(m),
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/WORLD_SEED: jiný než uložený/);
    // ostrý svět se stejným rozdílem neběží
    await expect(
      checkWorldIdentity(web, { ...ENV, WORLD_SEED: '1' }, () => undefined),
    ).rejects.toThrow();
  });

  it('souběžný první start webu i workeru: oba projdou, zapíše se jeden řádek', async () => {
    for (let round = 0; round < 25; round++) {
      await web.execute(sql`DELETE FROM world_identity`);
      await Promise.all([
        checkWorldIdentity(web, ENV, () => undefined),
        checkWorldIdentity(worker, ENV, () => undefined),
      ]);
      expect(await rows()).toBe(1);
    }
  });

  it('souběžný první start s různým prostředím: jeden vyhraje, druhý odmítne běžet', async () => {
    for (let round = 0; round < 25; round++) {
      await web.execute(sql`DELETE FROM world_identity`);
      const results = await Promise.allSettled([
        checkWorldIdentity(web, ENV, () => undefined),
        checkWorldIdentity(worker, { ...ENV, WORLD_SEED: '5' }, () => undefined),
      ]);
      expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect(await rows()).toBe(1);
    }
  });
});
