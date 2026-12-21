import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import {
  countContactMessagesSince,
  listContactMessages,
  saveContactMessage,
} from '../contact-messages';

const db = createDatabase(testDatabaseUrl());

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
  await db.insert(schema.user).values([
    { id: 'p1', name: 'Krok', email: 'p1@example.com' },
    { id: 'p2', name: '', email: 'p2@example.com' },
  ]);
});

afterAll(async () => {
  await db.$client.end();
});

const at = (hour: number): Date => new Date(Date.UTC(2026, 11, 21, hour));

describe('zprávy provozovateli (Drizzle)', () => {
  it('uloží zprávu a vypíše ji s e-mailem a jménem hráče, od nejnovější, nejvýš limit', async () => {
    await saveContactMessage(db, { playerId: 'p1', body: 'první', createdAt: at(8) });
    await saveContactMessage(db, { playerId: 'p2', body: 'druhá\nna dva řádky', createdAt: at(9) });
    await saveContactMessage(db, { playerId: 'p1', body: 'třetí', createdAt: at(10) });
    const all = await listContactMessages(db, 10);
    expect(all.map((m) => m.body)).toEqual(['třetí', 'druhá\nna dva řádky', 'první']);
    expect(all[0]).toMatchObject({
      playerId: 'p1',
      email: 'p1@example.com',
      name: 'Krok',
      createdAt: at(10),
    });
    expect(all[1]).toMatchObject({ playerId: 'p2', email: 'p2@example.com', name: '' });
    expect((await listContactMessages(db, 2)).map((m) => m.body)).toEqual([
      'třetí',
      'druhá\nna dva řádky',
    ]);
  });

  it('počítá jen zprávy hráče od daného času včetně', async () => {
    await saveContactMessage(db, { playerId: 'p1', body: 'a', createdAt: at(8) });
    await saveContactMessage(db, { playerId: 'p1', body: 'b', createdAt: at(10) });
    await saveContactMessage(db, { playerId: 'p1', body: 'c', createdAt: at(12) });
    await saveContactMessage(db, { playerId: 'p2', body: 'd', createdAt: at(12) });
    expect(await countContactMessagesSince(db, 'p1', at(0))).toBe(3);
    expect(await countContactMessagesSince(db, 'p1', at(10))).toBe(2);
    expect(await countContactMessagesSince(db, 'p1', at(13))).toBe(0);
    expect(await countContactMessagesSince(db, 'p2', at(0))).toBe(1);
  });

  it('se smazáním účtu zmizí i jeho zprávy', async () => {
    await saveContactMessage(db, { playerId: 'p1', body: 'a', createdAt: at(8) });
    await db.execute(sql`DELETE FROM "user" WHERE id = 'p1'`);
    expect(await listContactMessages(db, 10)).toEqual([]);
  });
});
