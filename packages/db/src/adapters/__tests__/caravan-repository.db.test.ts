import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import {
  CURRENT_LAYER_VERSIONS,
  VILLAGE_DIGEST_VERSION,
  type CaravanDaySave,
  type MerchantCaravan,
} from '@bohemia/game';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createCaravanRepository } from '../caravan-repository';
import { createVillageRepository } from '../village-repository';

// Svět karavan (plán mostů – Úloha 5): stav světa, karavany a paměť mýt v jedné transakci se
// zamčeným řádkem `caravan_world`; fakta map ze sídel a souhrnů vsí. Paměť moru po vsích (plán
// nákaz – Úloha 6) v téže transakci, mor vsi ze souhrnu.

const db = createDatabase(testDatabaseUrl());
const repo = createCaravanRepository(db);

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE "user", merchant_caravan, caravan_world, caravan_toll, caravan_plague, caravan_raid CASCADE`,
  );
});

afterAll(async () => {
  // svět karavan na dni 100–130 nenechávat – e2e worker na stejné databázi by ho dopočítával
  // do dneška (≈ 49 000 dní v jednom kroku – apps/web/e2e/global-setup.ts)
  await db.execute(
    sql`TRUNCATE merchant_caravan, caravan_world, caravan_toll, caravan_plague, caravan_raid`,
  );
  await db.$client.end();
});

function caravan(key: string, milliDay: number): MerchantCaravan {
  return {
    key,
    fromGate: 0,
    toGate: 3,
    plan: {
      legs: [{ kind: 'outside', fromGate: 0, toGate: 1 }],
      milliDays: 1000,
      tollCoins: 0,
      cost: 1,
    },
    leg: 0,
    at: { kind: 'gate', gate: 0 },
    milliDay,
  };
}

function save(overrides: Partial<CaravanDaySave>): CaravanDaySave {
  return {
    fromDay: null,
    day: 100,
    startedDay: 100,
    caravans: [],
    gone: [],
    tolls: new Map(),
    plague: new Map(),
    ...overrides,
  };
}

/** Sídlo hráče `id` na políčku (x, y) – bez políčka, archivované, se vsemi se souhrnem. */
async function settled(
  id: string,
  cell: { x: number; y: number } | null,
  options: {
    archived?: boolean;
    villages?: { digest: Record<string, unknown> | null; asleep?: boolean; stale?: boolean }[];
  } = {},
): Promise<{ settlementId: string; villageIds: string[] }> {
  await db.insert(schema.user).values({ id, name: '', email: `${id}@example.com` });
  const [s] = await db
    .insert(schema.settlement)
    .values({
      ownerId: id,
      landscapeSeed: 1,
      layerVersions: CURRENT_LAYER_VERSIONS,
      ...(cell ? { gridX: cell.x, gridY: cell.y } : {}),
      ...(options.archived ? { archivedAt: new Date() } : {}),
    })
    .returning();
  const villageIds: string[] = [];
  for (const [i, v] of (options.villages ?? []).entries()) {
    const [row] = await db
      .insert(schema.village)
      .values({
        settlementId: s!.id,
        name: `Ves ${id} ${i}`,
        state: {} as never,
        asleep: v.asleep ?? false,
        digest: v.digest as never,
        digestVersion: v.stale ? 0 : 1,
        createdAt: new Date(Date.UTC(2026, 0, 1 + i)),
      })
      .returning();
    villageIds.push(row!.id);
  }
  return { settlementId: s!.id, villageIds };
}

const digest = (
  facts?: { milliDays: number; fordBridges: boolean; trailM?: number },
  plague?: true,
): Record<string, unknown> => ({
  v: VILLAGE_DIGEST_VERSION,
  publicLineMen: [],
  ...(facts ? { caravanFacts: facts } : {}),
  ...(plague ? { plague } : {}),
});

describe('CaravanRepository (Drizzle)', () => {
  it('první krok založí svět, další krok karavany nahradí, odjeté smaže a mýta zapamatuje', async () => {
    expect(await repo.world()).toBeNull();
    expect(await repo.active()).toEqual([]);
    const first = save({
      caravans: [caravan('caravan:600:2', 100_500), caravan('caravan:600:1', 100_000)],
      tolls: new Map([
        ['3,-4', 12],
        ['5,5', 0],
      ]),
    });
    expect(await repo.saveDay(first)).toBe(true);
    expect(await repo.world()).toEqual({ day: 100, startedDay: 100 });
    expect((await repo.active()).map((c) => c.key)).toEqual(['caravan:600:1', 'caravan:600:2']);
    expect(await repo.active()).toContainEqual(caravan('caravan:600:2', 100_500));
    expect(await repo.knownTolls()).toEqual(new Map([['3,-4', 12]]));

    const second = save({
      fromDay: 100,
      day: 130,
      caravans: [caravan('caravan:600:2', 129_000)],
      gone: ['caravan:600:1'],
      tolls: new Map([
        ['3,-4', 0],
        ['-1,2', 7],
      ]),
    });
    expect(await repo.saveDay(second)).toBe(true);
    expect(await repo.world()).toEqual({ day: 130, startedDay: 100 });
    expect(await repo.active()).toEqual([caravan('caravan:600:2', 129_000)]);
    expect(await repo.knownTolls()).toEqual(new Map([['-1,2', 7]]));
    const [toll] = await db.select().from(schema.caravanToll);
    expect(toll).toMatchObject({ x: -1, y: 2, coins: 7, seenDay: 130 });
  });

  it('den prvního kroku zná úložiště vsí (převod kupců jen z karavan – caravanStartDay)', async () => {
    const villages = createVillageRepository(db, 1);
    expect(await villages.caravanStartDay!()).toBeNull();
    expect(await repo.saveDay(save({}))).toBe(true);
    expect(await villages.caravanStartDay!()).toBe(100);
    expect(await repo.saveDay(save({ fromDay: 100, day: 130 }))).toBe(true);
    expect(await villages.caravanStartDay!()).toBe(100);
  });

  it('krok, který načetl jiný den, nic nezapíše', async () => {
    expect(await repo.saveDay(save({}))).toBe(true);
    const stale = save({ fromDay: 90, day: 140, caravans: [caravan('caravan:600:9', 1)] });
    expect(await repo.saveDay(stale)).toBe(false);
    expect(await repo.saveDay(save({ day: 150 }))).toBe(false);
    expect(await repo.world()).toEqual({ day: 100, startedDay: 100 });
    expect(await repo.active()).toEqual([]);
  });

  it('souběh dvou kroků – uloží jen jeden (zámek řádku, první krok primární klíč)', async () => {
    const firsts = await Promise.all([
      repo.saveDay(save({ caravans: [caravan('caravan:600:1', 1)] })),
      repo.saveDay(save({ caravans: [caravan('caravan:600:2', 2)] })),
    ]);
    expect(firsts.filter(Boolean)).toHaveLength(1);
    expect(await repo.active()).toHaveLength(1);
    const next = await Promise.all(
      [110, 120, 130].map((day) =>
        repo.saveDay(save({ fromDay: 100, day, caravans: [caravan(`caravan:601:${day}`, day)] })),
      ),
    );
    expect(next.filter(Boolean)).toHaveLength(1);
    const world = await repo.world();
    expect([110, 120, 130]).toContain(world!.day);
    expect((await repo.active()).map((c) => c.key)).toContain(`caravan:601:${world!.day}`);
  });

  it('fakta map: aktivní sídla s políčkem a jejich ves, fakta jen ze souhrnu uložené verze', async () => {
    const a = await settled(
      'a',
      { x: 2, y: -3 },
      { villages: [{ digest: digest({ milliDays: 591, fordBridges: true, trailM: 2_480 }) }] },
    );
    const asleep = await settled(
      'e',
      { x: 4, y: 0 },
      {
        villages: [{ digest: digest({ milliDays: 722, fordBridges: false }), asleep: true }],
      },
    );
    const stale = await settled(
      'f',
      { x: 5, y: 0 },
      {
        villages: [{ digest: digest({ milliDays: 1000, fordBridges: false }), stale: true }],
      },
    );
    const bare = await settled('g', { x: 6, y: 0 }, { villages: [{ digest: digest() }] });
    const empty = await settled('b', { x: 0, y: 0 });
    await settled('c', { x: 1, y: 1 }, { archived: true, villages: [{ digest: digest() }] });
    await settled('d', null, { villages: [{ digest: digest() }] });
    const maps = new Map((await repo.maps()).map((m) => [m.settlementId, m]));
    expect(maps.size).toBe(5);
    const mapA = maps.get(a.settlementId)!;
    expect(mapA).toMatchObject({ cell: { x: 2, y: -3 } });
    // mýto vybírají hlídky (plán 2026-12-05-patrols – Úloha 4) – fakta map ho nenesou
    expect('tollCoins' in mapA).toBe(false);
    expect(typeof mapA.weatherSeed).toBe('number');
    expect(mapA.villages).toEqual([
      {
        id: a.villageIds[0],
        asleep: false,
        // délka stezky přes mapu (`trailM`) se přenáší – karavana jede tempem výprav
        caravanFacts: { milliDays: 591, fordBridges: true, trailM: 2_480 },
        plague: false,
      },
    ]);
    expect(maps.get(asleep.settlementId)!.villages).toEqual([
      {
        id: asleep.villageIds[0],
        asleep: true,
        caravanFacts: { milliDays: 722, fordBridges: false },
        plague: false,
      },
    ]);
    expect(maps.get(stale.settlementId)!.villages[0]!.caravanFacts).toBeNull();
    expect(maps.get(bare.settlementId)!.villages[0]!.caravanFacts).toBeNull();
    expect(maps.get(empty.settlementId)!.villages).toEqual([]);
  });

  it('mapsOn – jen sídla na zadaných mapách, archivované ne', async () => {
    const facts = { milliDays: 591, fordBridges: true, trailM: 2_480 };
    const a = await settled('a', { x: 2, y: -3 }, { villages: [{ digest: digest(facts) }] });
    const empty = await settled('b', { x: 3, y: -3 });
    await settled('c', { x: 4, y: -3 }, { archived: true, villages: [{ digest: digest(facts) }] });
    await settled('d', { x: 9, y: 9 }, { villages: [{ digest: digest(facts) }] });
    await settled('e', null, { villages: [{ digest: digest(facts) }] });
    const all = new Map((await repo.maps()).map((m) => [m.settlementId, m]));
    const on = await repo.mapsOn([
      { x: 2, y: -3 },
      { x: 3, y: -3 },
      { x: 4, y: -3 },
      { x: 5, y: -3 },
    ]);
    // tvar jako maps() – týž řádek sídla
    expect(on.map((m) => m.settlementId).sort()).toEqual(
      [a.settlementId, empty.settlementId].sort(),
    );
    for (const row of on) expect(row).toEqual(all.get(row.settlementId));
    expect(on.find((m) => m.settlementId === a.settlementId)!.villages[0]!.caravanFacts).toEqual(
      facts,
    );
    expect(await repo.mapsOn([])).toEqual([]);
  });

  it('mor ve vsi jen ze souhrnu uložené verze', async () => {
    const facts = { milliDays: 1000, fordBridges: false };
    const sick = await settled(
      'h',
      { x: 7, y: 0 },
      { villages: [{ digest: digest(facts, true) }] },
    );
    const stale = await settled(
      'i',
      { x: 8, y: 0 },
      { villages: [{ digest: digest(facts, true), stale: true }] },
    );
    const healthy = await settled('j', { x: 9, y: 0 }, { villages: [{ digest: digest(facts) }] });
    const maps = new Map((await repo.maps()).map((m) => [m.settlementId, m]));
    expect(maps.get(sick.settlementId)!.villages[0]!.plague).toBe(true);
    expect(maps.get(stale.settlementId)!.villages[0]!.plague).toBe(false);
    expect(maps.get(healthy.settlementId)!.villages[0]!.plague).toBe(false);
  });

  it('vyúčtování kupců karavan jen ze souhrnu uložené verze a jen platné zápisy (plán kupecké ekonomiky – Úloha 2b, naložené 3b, ceny pro přeprodej – bod 16)', async () => {
    const facts = { milliDays: 1000, fordBridges: false };
    const entry = {
      key: 'caravan:600:3',
      day: 612,
      coins: 300,
      bought: { honey: 20, gold: 2.4 },
      paid: { honey: 36 },
      cargo: {},
    };
    // naložené do nákladu (Úloha 3b) – neplatné naložené adaptér vynechá, zápis zůstane
    const loadedEntry = { ...entry, loaded: { honey: 19.9, gold: 2.4 } };
    // ceny dne skladného zboží (markets.md – Rozhodnutí plánu kupecké ekonomiky, bod 16) – neplatné
    // ceny adaptér vynechá, zápis zůstane
    const pricedEntry = { ...entry, prices: { ironBars: 0.75, tools: 1.2 } };
    const withLedger = (caravanLedger: unknown): Record<string, unknown> => ({
      ...digest(facts),
      caravanLedger,
    });
    const good = await settled(
      'm',
      { x: 10, y: 0 },
      {
        villages: [
          {
            digest: withLedger([
              entry,
              { key: 7, day: 1 },
              { ...entry, day: '612' },
              { ...loadedEntry, day: 613 },
              { ...entry, day: 614, loaded: 'med' },
              { ...pricedEntry, day: 615 },
              { ...entry, day: 616, prices: 'železo' },
            ]),
          },
        ],
      },
    );
    const stale = await settled(
      'n',
      { x: 11, y: 0 },
      { villages: [{ digest: withLedger([entry]), stale: true }] },
    );
    const broken = await settled(
      'o',
      { x: 12, y: 0 },
      { villages: [{ digest: withLedger({ entry }) }] },
    );
    const none = await settled('p', { x: 13, y: 0 }, { villages: [{ digest: digest(facts) }] });
    const maps = new Map((await repo.maps()).map((m) => [m.settlementId, m]));
    // neplatné zápisy (klíč, den) adaptér vynechá – herní logika ne, jen tvar
    expect(maps.get(good.settlementId)!.villages[0]!.ledger).toEqual([
      entry,
      { ...loadedEntry, day: 613 },
      { ...entry, day: 614 },
      { ...pricedEntry, day: 615 },
      { ...entry, day: 616 },
    ]);
    expect(maps.get(stale.settlementId)!.villages[0]!.ledger).toBeUndefined();
    expect(maps.get(broken.settlementId)!.villages[0]!.ledger).toBeUndefined();
    expect(maps.get(none.settlementId)!.villages[0]!.ledger).toBeUndefined();
    const [on] = await repo.mapsOn([{ x: 10, y: 0 }]);
    expect(on!.villages[0]!.ledger).toHaveLength(5);
    expect(on!.villages[0]!.ledger![0]).toEqual(entry);
  });

  it('zprávy vsi jen ze souhrnu uložené verze a jen platného tvaru (plán zpráv – Úloha 2)', async () => {
    const facts = { milliDays: 1000, fordBridges: false };
    const vine = { fact: { kind: 'discovery', discovery: 'vineyard' }, since: 300 };
    const raid = { fact: { kind: 'raid', cell: { x: 4, y: -2 }, day: 280 }, since: 290 };
    const sick = {
      fact: {
        kind: 'plague',
        villageId: 'brod',
        name: 'Brod',
        cell: null,
        seen: 295,
        sick: true,
        cells: 2,
      },
      since: 296,
    };
    const withTidings = (tidings: unknown): Record<string, unknown> => ({
      ...digest(facts),
      tidings,
    });
    const good = await settled(
      'q',
      { x: 14, y: 0 },
      {
        villages: [
          {
            digest: withTidings([
              vine,
              { fact: { kind: 'discovery', discovery: 'pivo' }, since: 1 },
              { fact: { kind: 'raid', cell: { x: 'a', y: 0 }, day: 1 }, since: 1 },
              { ...raid, since: '290' },
              raid,
              sick,
              { fact: { ...sick.fact, cell: 'brod' }, since: 1 },
            ]),
          },
        ],
      },
    );
    const stale = await settled(
      'r',
      { x: 15, y: 0 },
      { villages: [{ digest: withTidings([vine]), stale: true }] },
    );
    const broken = await settled(
      's',
      { x: 16, y: 0 },
      { villages: [{ digest: withTidings({ vine }) }] },
    );
    const none = await settled('t', { x: 17, y: 0 }, { villages: [{ digest: digest(facts) }] });
    const maps = new Map((await repo.maps()).map((m) => [m.settlementId, m]));
    // neplatné zprávy adaptér vynechá – jen tvar, herní logika ne
    expect(maps.get(good.settlementId)!.villages[0]!.tidings).toEqual([vine, raid, sick]);
    expect(maps.get(stale.settlementId)!.villages[0]!.tidings).toBeUndefined();
    expect(maps.get(broken.settlementId)!.villages[0]!.tidings).toBeUndefined();
    expect(maps.get(none.settlementId)!.villages[0]!.tidings).toBeUndefined();
    const [on] = await repo.mapsOn([{ x: 14, y: 0 }]);
    expect(on!.villages[0]!.tidings).toEqual([vine, raid, sick]);
  });

  it('paměť moru: uloží se s krokem, zapomenutá se smaže, souběh nic nezapíše, zanikne se vsí', async () => {
    const a = (await settled('k', { x: 1, y: 0 }, { villages: [{ digest: digest() }] }))
      .villageIds[0]!;
    const b = (await settled('l', { x: 2, y: 0 }, { villages: [{ digest: digest() }] }))
      .villageIds[0]!;
    expect(await repo.knownPlague()).toEqual(new Map());
    expect(await repo.saveDay(save({ plague: new Map([[a, 97]]) }))).toBe(true);
    expect(await repo.knownPlague()).toEqual(new Map([[a, 97]]));
    // krok, který prohrál souběh, paměť nezmění
    expect(await repo.saveDay(save({ fromDay: 90, day: 140, plague: new Map([[b, 120]]) }))).toBe(
      false,
    );
    expect(await repo.knownPlague()).toEqual(new Map([[a, 97]]));
    const next = save({
      fromDay: 100,
      day: 130,
      plague: new Map<string, number | null>([
        [a, null],
        [b, 125],
      ]),
    });
    expect(await repo.saveDay(next)).toBe(true);
    expect(await repo.knownPlague()).toEqual(new Map([[b, 125]]));
    // znovu nakažená ves – den se přepíše
    expect(await repo.saveDay(save({ fromDay: 130, day: 140, plague: new Map([[b, 139]]) }))).toBe(
      true,
    );
    expect(await repo.knownPlague()).toEqual(new Map([[b, 139]]));
    await db.delete(schema.village).where(sql`${schema.village.id} = ${b}`);
    expect(await repo.knownPlague()).toEqual(new Map());
  });
  it('stopy přepadení: uloží se s krokem, uprchlík se přepíše, starší než rok se smažou (plán zpráv – Úloha 4)', async () => {
    const refugee = {
      villageId: 'v:1,1',
      cells: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      start: 99_400,
      people: 2,
    };
    // starší stopa bez místa boje; nová s místem (stopy vidí jen kdo projde do 150 m)
    const old = { key: 'caravan:599:4', cell: { x: -3, y: 2 }, day: 10 };
    const fresh = {
      key: 'caravan:600:1',
      cell: { x: 0, y: 0 },
      day: 99,
      at: { x: -412, z: 37 },
      refugee,
    };
    expect(await repo.saveDay(save({ day: 50, startedDay: 50, raids: [old] }))).toBe(true);
    expect(await repo.raids(0)).toEqual([old]);
    expect(await repo.saveDay(save({ fromDay: 50, raids: [fresh] }))).toBe(true);
    expect(await repo.raids(0)).toEqual([old, fresh]);
    expect(await repo.raids(11)).toEqual([fresh]);
    const caught = { ...fresh, refugee: { ...refugee, caught: true as const, holds: ['j:1'] } };
    expect(await repo.saveDay(save({ fromDay: 100, day: 101, raids: [caught] }))).toBe(true);
    expect(await repo.raids(0)).toEqual([old, caught]);
    // rok po přepadení stopy zmizí (`TIDINGS.raidDays`)
    expect(await repo.saveDay(save({ fromDay: 101, day: 10 + 366 }))).toBe(true);
    expect(await repo.raids(0)).toEqual([caught]);
  });
});
