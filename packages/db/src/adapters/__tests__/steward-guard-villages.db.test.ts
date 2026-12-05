import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import { CURRENT_LAYER_VERSIONS, VILLAGE_DIGEST_VERSION } from '@bohemia/game';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createStewardGuardVillages } from '../steward-guard-villages';

// Vsi, jejichž správce chce hlídky nebo je odvolává (plán 2026-12-05-patrols – Úloha 7): jeden
// dotaz na souhrny vsí aktivních sídel.

const db = createDatabase(testDatabaseUrl());
const source = createStewardGuardVillages(db);

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
});

afterAll(async () => {
  await db.$client.end();
});

/** Sídlo hráče `id` s vsí se souhrnem (se `stewardGuards`, nebo bez); id vsi. */
async function settled(id: string, guards: boolean, archived = false): Promise<string> {
  await db.insert(schema.user).values({ id, name: '', email: `${id}@example.com` });
  const [s] = await db
    .insert(schema.settlement)
    .values({
      ownerId: id,
      landscapeSeed: 1,
      layerVersions: CURRENT_LAYER_VERSIONS,
      ...(archived ? { archivedAt: new Date() } : {}),
    })
    .returning();
  const digest = {
    v: VILLAGE_DIGEST_VERSION,
    publicLineMen: [],
    ...(guards ? { stewardGuards: true } : {}),
  };
  const [v] = await db
    .insert(schema.village)
    .values({
      settlementId: s!.id,
      name: `Ves ${id}`,
      state: {} as never,
      asleep: false,
      digest: digest as never,
      digestVersion: 1,
    })
    .returning();
  return v!.id;
}

describe('StewardGuardVillages (Drizzle)', () => {
  it('jen vsi aktivních sídel se `stewardGuards` v souhrnu, podle id', async () => {
    const a = await settled('a', true);
    await settled('b', false);
    await settled('c', true, true);
    const d = await settled('d', true);
    expect(await source.list()).toEqual([a, d].sort());
  });
});
