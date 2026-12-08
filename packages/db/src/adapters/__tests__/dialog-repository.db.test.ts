import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createDialogRepository } from '../dialog-repository';

const db = createDatabase(testDatabaseUrl());
const dialogs = createDialogRepository(db);

const input = (refId = 'v1', playerId = 'hrac-1'): Parameters<typeof dialogs.openOnce>[1] => ({
  playerId,
  kind: 'levy',
  refId,
  year: 503,
  body: { vassalageId: refId },
});

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
  for (const id of ['hrac-1', 'hrac-2']) {
    await db.insert(schema.user).values({ id, name: '', email: `${id}@example.com` });
  }
});

afterAll(async () => {
  await db.$client.end();
});

describe('DialogRepository (Drizzle)', () => {
  it('souběžné openOnce se stejným klíčem vytvoří jediný dialog', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, () => dialogs.openOnce('levy:v1:503', input())),
    );
    expect(results.filter((d) => d !== null)).toHaveLength(1);
    expect(await dialogs.listOpen('hrac-1')).toHaveLength(1);
    // zodpovězený dialog klíč neuvolní
    const [created] = await dialogs.listOpen('hrac-1');
    await dialogs.answer(created!.id, 'open');
    expect(await dialogs.openOnce('levy:v1:503', input())).toBeNull();
  });

  it('souběžné answer uspěje jednou a jen s očekávaným stavem', async () => {
    const created = (await dialogs.openOnce('levy:v1:503', input()))!;
    const results = await Promise.all(
      Array.from({ length: 6 }, () => dialogs.answer(created.id, 'open')),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await dialogs.answer(created.id, 'open')).toBe(false);
    expect((await dialogs.byId(created.id))?.status).toBe('answered');
    expect(await dialogs.listOpen('hrac-1')).toHaveLength(0);
  });

  it('bumpYears posune rok a přičte rozdíl jen jednou', async () => {
    const created = (await dialogs.openOnce('levy:v1:503', input()))!;
    const bumps = await Promise.all(
      Array.from({ length: 5 }, () => dialogs.bumpYears(created.key, 504)),
    );
    expect(bumps.reduce((a, b) => a + b, 0)).toBe(1);
    expect(await dialogs.bumpYears(created.key, 504)).toBe(0);
    expect(await dialogs.bumpYears(created.key, 506)).toBe(2);
    expect(await dialogs.byId(created.id)).toMatchObject({ year: 506, years: 4 });
  });

  it('openFor a dropFor pracují jen s otevřenými dialogy příslušné reference', async () => {
    await dialogs.openOnce('levy:v1:503', input('v1'));
    await dialogs.openOnce('levy:v2:503', input('v2', 'hrac-2'));
    expect((await dialogs.openFor('v1', 'levy'))?.playerId).toBe('hrac-1');
    expect(await dialogs.openFor('v1', 'summons')).toBeNull();
    await dialogs.dropFor('v1');
    expect(await dialogs.openFor('v1', 'levy')).toBeNull();
    expect(await dialogs.listOpen('hrac-2')).toHaveLength(1);
  });

  it('dialog, který nese posel: hráč ho nevidí, reveal ho otevře jednou s doplněným tělem', async () => {
    const carried = (await dialogs.openOnce('summons:v1:0', {
      ...input('v1'),
      kind: 'summons',
      status: 'carried',
    }))!;
    expect(carried.status).toBe('carried');
    expect(await dialogs.listOpen('hrac-1')).toEqual([]);
    expect(await dialogs.openOfKind('summons')).toEqual([]);
    expect((await dialogs.carriedOfKind('summons')).map((d) => d.id)).toEqual([carried.id]);
    // posel nevyšel – svolání nese pošta: tělo se doplní, dialog zůstane nesený
    expect(await dialogs.patchCarried(carried.id, { arrivesDay: 5 })).toBe(true);
    expect(await dialogs.carriedOfKind('summons')).toMatchObject([{ body: { arrivesDay: 5 } }]);
    const reveals = await Promise.all(
      Array.from({ length: 4 }, () => dialogs.reveal(carried.id, { openedDay: 7 })),
    );
    expect(reveals.filter(Boolean)).toHaveLength(1);
    // otevřený dialog už nese – patchCarried nic nezmění
    expect(await dialogs.patchCarried(carried.id, { arrivesDay: 9 })).toBe(false);
    const [open] = await dialogs.listOpen('hrac-1');
    expect(open).toMatchObject({ id: carried.id, body: { vassalageId: 'v1', openedDay: 7 } });
    expect(await dialogs.carriedOfKind('summons')).toEqual([]);
  });

  it('lapse, dropFor a dropOpenOf berou i dialogy, které nese posel', async () => {
    const carried = { ...input('v1'), kind: 'summons' as const, status: 'carried' as const };
    const a = (await dialogs.openOnce('summons:v1:0', carried))!;
    expect(await dialogs.lapse(a.id)).toBe(true);
    expect(await dialogs.lapse(a.id)).toBe(false);
    const b = (await dialogs.openOnce('summons:v1:1', carried))!;
    await dialogs.dropFor('v1');
    expect((await dialogs.byId(b.id))?.status).toBe('dropped');
    const c = (await dialogs.openOnce('summons:v1:2', carried))!;
    await dialogs.dropOpenOf('hrac-1');
    expect((await dialogs.byId(c.id))?.status).toBe('dropped');
  });
});
