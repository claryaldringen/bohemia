import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { CURRENT_LAYER_VERSIONS, foundVillage, type CellReport } from '@bohemia/game';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createSettlementRepository } from '../settlement-repository';
import { createVillageRepository } from '../village-repository';
import { createWorldReportRepository } from '../world-report-repository';

// Úložiště zpráv rodu o mapách (plán 2026-12-04 – Úloha 4): sloučení pod zámkem řádků, soukromí
// rodu, gistDay se ukládá, zánik rodu zprávy smaže, sídla na políčcích a rod vsi.

const db = createDatabase(testDatabaseUrl());
const reports = createWorldReportRepository(db);
const CELL = { x: 2, y: -1 };
let houseA = '';
let houseB = '';

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
  await db
    .insert(schema.user)
    .values(['a', 'b'].map((id) => ({ id, name: '', email: `${id}@example.com` })));
  const [a, b] = await db
    .insert(schema.house)
    .values([
      { playerId: 'a', kind: 'player', placedAt: new Date() },
      { playerId: 'b', kind: 'player', placedAt: new Date() },
    ])
    .returning();
  houseA = a!.id;
  houseB = b!.id;
});

afterAll(async () => {
  await db.$client.end();
});

function report(
  cell: { x: number; y: number },
  day: number,
  source: CellReport['source'] = 'near',
  extra: Partial<CellReport> = {},
): CellReport {
  return { cell, day, source, settlement: null, ...extra };
}

describe('WorldReportRepository', () => {
  it('uloží a přečte zprávy rodu seřazené podle (x, y), cizí rod nic nevidí', async () => {
    await reports.merge(houseA, [report({ x: 5, y: 0 }, 3), report({ x: -1, y: 4 }, 2)]);
    await reports.merge(houseA, [report(CELL, 7, 'travel')]);
    expect((await reports.ofHouse(houseA)).map((r) => r.cell)).toEqual([
      { x: -1, y: 4 },
      CELL,
      { x: 5, y: 0 },
    ]);
    expect(await reports.ofHouse(houseB)).toEqual([]);
    expect(await reports.ofHouse('neni-uuid')).toEqual([]);
  });

  it('sloučení: novější den vyhraje, při shodě dne zdroj; opakování nic nezmění', async () => {
    const snap = (name: string): CellReport['settlement'] => ({
      villages: [{ id: 'v1', name, asleep: false }],
      houseId: 'h',
      lordName: 'Bořivoj',
    });
    await reports.merge(houseA, [report(CELL, 5, 'merchants', { settlement: snap('Stará') })]);
    await reports.merge(houseA, [report(CELL, 5, 'travel', { settlement: snap('Nová') })]);
    await reports.merge(houseA, [report(CELL, 4, 'travel', { settlement: null })]);
    const once = await reports.ofHouse(houseA);
    expect(once).toEqual([report(CELL, 5, 'travel', { settlement: snap('Nová') })]);
    await reports.merge(houseA, [report(CELL, 5, 'travel', { settlement: snap('Nová') })]);
    expect(await reports.ofHouse(houseA)).toEqual(once);
  });

  it('ráz krajiny i gistDay se ukládají a načítají, starší ráz přežije novější zprávu bez rázu', async () => {
    const gist = { forest: 'dense', relief: 'hills' } as const;
    await reports.merge(houseA, [report(CELL, 10, 'near', { gist })]);
    await reports.merge(houseA, [report(CELL, 20, 'merchants')]);
    expect(await reports.ofHouse(houseA)).toEqual([
      { ...report(CELL, 20, 'merchants'), gist, gistDay: 10 },
    ]);
    // znovu vloží starší zprávu s rázem – výsledek na pořadí nezáleží
    await reports.merge(houseA, [
      report(CELL, 15, 'near', { gist: { forest: 'open', relief: 'flat' } }),
    ]);
    expect((await reports.ofHouse(houseA))[0]).toMatchObject({
      day: 20,
      gist: { forest: 'open', relief: 'flat' },
      gistDay: 15,
    });
  });

  it('dávka s dvěma zprávami téže mapy je sloučí', async () => {
    await reports.merge(houseA, [report(CELL, 3), report(CELL, 9, 'merchants')]);
    expect(await reports.ofHouse(houseA)).toEqual([report(CELL, 9, 'merchants')]);
  });

  it('zánik rodu zprávy smaže', async () => {
    await reports.merge(houseA, [report(CELL, 3)]);
    await reports.merge(houseB, [report(CELL, 3)]);
    await db.execute(sql`DELETE FROM house WHERE id = ${houseA}`);
    expect(await reports.ofHouse(houseA)).toEqual([]);
    expect(await reports.ofHouse(houseB)).toHaveLength(1);
  });

  it('dva souběžné merge téhož rodu a políčka nic neztratí', async () => {
    const gist = { forest: 'groves', relief: 'flat' } as const;
    const cells = Array.from({ length: 30 }, (_, i) => ({ x: i, y: 0 }));
    await Promise.all([
      reports.merge(
        houseA,
        cells.map((c) => report(c, 5, 'near', { gist })),
      ),
      reports.merge(
        houseA,
        [...cells].reverse().map((c) => report(c, 8, 'merchants')),
      ),
      reports.merge(
        houseA,
        cells.map((c) => report(c, 8, 'travel')),
      ),
    ]);
    const rows = await reports.ofHouse(houseA);
    expect(rows).toHaveLength(30);
    for (const row of rows) {
      expect(row).toMatchObject({ day: 8, source: 'travel', gist, gistDay: 5 });
    }
  });

  it('settlementsOn: archivované sídlo ne, spící ves asleep; housesOfVillages jen živý rod', async () => {
    const settlements = createSettlementRepository(db);
    const villages = createVillageRepository(db, 1);
    const place = { landscapeSeed: 1, layerVersions: CURRENT_LAYER_VERSIONS };
    const state = foundVillage({ seed: 1, day: 0, dwellingPosition: { x: 0, z: 0, rotation: 0 } });
    const held = await settlements.createSeat({
      ...place,
      ownerId: 'b',
      worldCell: { x: 3, y: 0 },
    });
    const first = (await villages.create(held!.id, 'Budeč', state))!;
    const other = await settlements.create({ ...place, ownerId: 'b', worldCell: { x: 5, y: 0 } });
    const second = (await villages.create(other!.id, 'Libice', state))!;
    await db.execute(sql`UPDATE village SET asleep = true WHERE id = ${second.id}`);
    const gone = await settlements.create({ ...place, ownerId: 'a', worldCell: { x: 4, y: 0 } });
    await villages.create(gone!.id, 'Stará', state);
    await settlements.archive(gone!.id);
    const cells = [
      { x: 5, y: 0 },
      { x: 3, y: 0 },
      { x: 4, y: 0 },
      { x: 9, y: 9 },
    ];
    expect(await reports.settlementsOn(cells)).toEqual([
      {
        cell: { x: 3, y: 0 },
        settlementId: held!.id,
        houseId: houseB,
        villages: [{ id: first.id, name: 'Budeč', asleep: false }],
      },
      {
        cell: { x: 5, y: 0 },
        settlementId: other!.id,
        houseId: houseB,
        villages: [{ id: second.id, name: 'Libice', asleep: true }],
      },
    ]);
    expect(await reports.settlementsOn([])).toEqual([]);
    expect([...(await reports.housesOfVillages([first.id, 'x']))]).toEqual([[first.id, houseB]]);
    await db.execute(sql`UPDATE house SET ended_at = now() WHERE id = ${houseB}`);
    expect((await reports.settlementsOn(cells))[0]?.houseId).toBeNull();
    expect((await reports.housesOfVillages([first.id])).size).toBe(0);
  });

  it('výkon: merge 250 zpráv a ofHouse 3 000 řádků', async () => {
    const many = Array.from({ length: 3000 }, (_, i) =>
      report({ x: i % 60, y: Math.floor(i / 60) }, 5),
    );
    const t0 = performance.now();
    await reports.merge(houseA, many);
    const t1 = performance.now();
    await reports.merge(
      houseA,
      many.slice(0, 250).map((r) => ({ ...r, day: 6 })),
    );
    const t2 = performance.now();
    expect(await reports.ofHouse(houseA)).toHaveLength(3000);
    const t3 = performance.now();
    console.info(
      `world-report: merge 3000 nových ${Math.round(t1 - t0)} ms, merge 250 ${Math.round(t2 - t1)} ms, ofHouse 3000 ${Math.round(t3 - t2)} ms`,
    );
  });
});
