// Bariéra ves × výprava v tabulkách `journey_hold_*` (perf-server.md nález 3; docs/code/war.md –
// Bariéra dopočtu): meze a přednostní vsi musí vyjít stejně jako dřívější výpočet, který při každém
// čtení rozbaloval stav všech výprav (`LEGACY` níž – doslovně dřívější dotaz `village-holds.ts`) –
// po každé cestě zápisu (repozitář, přímé SQL jako e2e pomocníci, přesun sídla), v každém snímku
// při souběžných zápisech i po doplnění už běžících výprav migrací.
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  foundVillage,
  holdDay,
  type CampaignOutbox,
  type JourneyState,
} from '@bohemia/game';
import { createDatabase, type Database } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createJourneyRepository } from '../journey-repository';
import { createSettlementRepository } from '../settlement-repository';
import { createVillageRepository } from '../village-repository';
import { createVillageHolds, villagesNearCampaigns } from '../village-holds';

const db = createDatabase(testDatabaseUrl());
const NOW = new Date('2026-12-16T12:00:00Z');
const DAY = 7300;
const PLAYERS = Array.from({ length: 12 }, (_, i) => `p${i}`);
const UUID_SQL = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

// Dřívější výpočet (village-holds.ts před migrací 0070) – reference pro shodu.
const LEGACY = sql`
  live AS MATERIALIZED (
    SELECT jp.journey_id, jp.state->'groups' AS groups, coalesce(jp.state->'alarm', '{}'::jsonb) AS alarm,
           CASE WHEN jp.state->>'phase' = 'done' THEN '[]'::jsonb
                ELSE jsonb_build_array(jp.state->'home'->'villageId')
                     || jsonb_path_query_array(jp.state, '$.homes.*.villageId')
                     || jsonb_path_query_array(jp.state, '$.raids[*].target.villageId') END AS homes,
           coalesce((jp.state->>'throughDay')::int, (jp.state->>'day')::int - 1) AS through,
           coalesce(jp.outbox->'villageEvents', '[]'::jsonb) AS events
    FROM journey_checkpoint jp
    WHERE jp.journey_id IN (
      SELECT id FROM journey WHERE status = 'active'
      UNION
      SELECT journey_id FROM journey_checkpoint WHERE outbox IS NOT NULL
    )
  ),
  cells AS MATERIALIZED (
    SELECT DISTINCT live.journey_id, (g->'cell'->>'x')::int AS x, (g->'cell'->>'y')::int AS y
    FROM live CROSS JOIN LATERAL jsonb_array_elements(
      coalesce(live.groups, '[]'::jsonb)
      || coalesce(
        jsonb_path_query_array(live.alarm, '$.messengers[*] ? (@.status == "running")'),
        '[]'::jsonb
      )
    ) g
  ),
  alarmed AS MATERIALIZED (
    SELECT DISTINCT live.journey_id,
           CASE WHEN a.id ~* ${UUID_SQL} THEN a.id::uuid END AS village_id
    FROM live CROSS JOIN LATERAL jsonb_array_elements_text(
      jsonb_path_query_array(live.alarm, '$.villages[*].villageId')
      || jsonb_path_query_array(live.alarm, '$.villages[*].hosts[*]')
      || jsonb_path_query_array(live.alarm, '$.flights[*].hostVillageId')
      || live.homes
    ) a(id)
    WHERE a.id ~* ${UUID_SQL}
  ),
  outbox AS MATERIALIZED (
    SELECT live.journey_id, e->>'villageId' AS village_id, (e->>'day')::int AS day
    FROM live CROSS JOIN LATERAL jsonb_array_elements(live.events) e
  )`;

async function legacyLimitOf(on: Database, villageIds: string[]): Promise<Map<string, number>> {
  const limits = new Map<string, number>();
  const ids = [...new Set(villageIds)].filter((id) => new RegExp(UUID_SQL, 'i').test(id));
  if (ids.length === 0) return limits;
  const rows = await on.execute<{
    villageId: string;
    through: number | null;
    outboxDays: number[];
  }>(
    sql`
    WITH ${LEGACY}
    SELECT v.id AS "villageId",
           CASE WHEN EXISTS (
             SELECT 1 FROM cells
             WHERE cells.journey_id = live.journey_id
               AND abs(cells.x - s.grid_x) <= 1 AND abs(cells.y - s.grid_y) <= 1
           ) OR EXISTS (
             SELECT 1 FROM alarmed
             WHERE alarmed.journey_id = live.journey_id AND alarmed.village_id = v.id
           ) THEN live.through END AS through,
           coalesce((
             SELECT array_agg(o.day) FROM outbox o
             WHERE o.journey_id = live.journey_id AND o.village_id = v.id::text
           ), '{}') AS "outboxDays"
    FROM live
    JOIN village v ON v.id = ANY(${`{${ids.join(',')}}`}::uuid[])
    JOIN settlement s ON s.id = v.settlement_id`,
  );
  for (const row of rows.rows) {
    const through = row.through === null ? null : Number(row.through);
    const day = holdDay(through, row.outboxDays.map(Number));
    if (!Number.isFinite(day)) continue;
    limits.set(row.villageId, Math.min(limits.get(row.villageId) ?? Infinity, day));
  }
  return limits;
}

async function legacyNear(on: Database): Promise<string[]> {
  const result = await on.execute<{ villageId: string }>(sql`
    WITH ${LEGACY}
    SELECT v.id AS "villageId"
    FROM cells
    JOIN settlement s
      ON s.grid_x BETWEEN cells.x - 1 AND cells.x + 1
     AND s.grid_y BETWEEN cells.y - 1 AND cells.y + 1
     AND s.archived_at IS NULL
    JOIN village v ON v.settlement_id = s.id AND NOT v.asleep
    UNION
    SELECT v.id
    FROM alarmed
    JOIN village v ON v.id = alarmed.village_id AND NOT v.asleep
    JOIN settlement s ON s.id = v.settlement_id AND s.archived_at IS NULL`);
  return result.rows.map((row) => row.villageId);
}

/** Deterministická náhoda testu (mulberry32). */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let villageIds: string[] = [];
let settlementIds: string[] = [];

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
  await db.execute(sql`TRUNCATE "user" CASCADE`);
  await db
    .insert(schema.user)
    .values(['d', ...PLAYERS].map((id) => ({ id, name: '', email: `${id}@example.com` })));
  const settlements = createSettlementRepository(db);
  const villages = createVillageRepository(db, 1);
  const state = foundVillage({
    seed: 1,
    day: DAY - 5,
    dwellingPosition: { x: 0, z: 0, rotation: 0 },
  });
  villageIds = [];
  settlementIds = [];
  // vsi na políčkách 0…7 × 0…3, dvě spící a jedna archivovaná (přednost je nebere, mez ano)
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 8; x++) {
      const s = await settlements.create({
        ownerId: 'd',
        landscapeSeed: 11,
        layerVersions: CURRENT_LAYER_VERSIONS,
        worldCell: { x, y },
      });
      settlementIds.push(s!.id);
      villageIds.push((await villages.create(s!.id, `v${x}-${y}`, state))!.id);
    }
  }
  await db.execute(
    sql`UPDATE village SET asleep = true WHERE id IN (${villageIds[3]}, ${villageIds[17]})`,
  );
  await db.execute(sql`UPDATE settlement SET archived_at = now() WHERE id = ${settlementIds[9]}`);
});
afterAll(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
  await db.$client.end();
});
beforeEach(async () => {
  await db.execute(sql`DELETE FROM journey`);
});

/** Náhodný stav výpravy – skupiny, poslové, varování, domov, nájezdy, fáze a `throughDay`. */
function randomState(r: () => number, id: string, playerId: string, tick: number): JourneyState {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const anyId = (): string => {
    const roll = r();
    if (roll < 0.08) return 'x';
    if (roll < 0.14) return pick(villageIds).toUpperCase();
    return pick(villageIds);
  };
  const cell = (): { x: number; y: number } => ({
    x: Math.floor(r() * 11) - 1,
    y: Math.floor(r() * 7) - 1,
  });
  const n = (max: number): number => Math.floor(r() * (max + 1));
  const day = DAY + n(5);
  return {
    kind: 'journey',
    id,
    seed: 1,
    tick,
    day,
    ...(r() < 0.8 ? { throughDay: day - 1 - n(3) } : {}),
    phase: r() < 0.15 ? 'done' : 'out',
    playerId,
    houseId: 'h',
    leaderName: 'Bořivoj',
    home: { villageId: anyId(), cell: cell(), pos: { x: 0, z: 0 } },
    ...(r() < 0.3
      ? { homes: { a: { villageId: anyId(), cell: cell(), pos: { x: 0, z: 0 } } } }
      : {}),
    ...(r() < 0.3 ? { raids: [{ id: 1, target: { villageId: anyId(), cell: cell() } }] } : {}),
    members: [],
    groups: Array.from({ length: n(3) }, (_, i) => ({ id: i, cell: cell() })),
    ...(r() < 0.5
      ? {
          alarm: {
            villages: Array.from({ length: n(2) }, () => ({
              villageId: anyId(),
              hosts: Array.from({ length: n(2) }, anyId),
            })),
            messengers: Array.from({ length: n(2) }, () => ({
              status: pick(['running', 'arrived']),
              cell: cell(),
            })),
            flights: Array.from({ length: n(1) }, () => ({ hostVillageId: anyId() })),
            nextRef: 0,
          },
        }
      : {}),
    parties: [],
    nextId: 1,
  } as unknown as JourneyState;
}

function randomOutbox(r: () => number): CampaignOutbox | null {
  if (r() < 0.5) return null;
  const events = Array.from({ length: Math.floor(r() * 3) }, () => ({
    villageId:
      r() < 0.1
        ? 'x'
        : r() < 0.1
          ? villageIds[Math.floor(r() * villageIds.length)]!.toUpperCase()
          : villageIds[Math.floor(r() * villageIds.length)]!,
    day: DAY + Math.floor(r() * 6) - 2,
    ref: `r${Math.floor(r() * 1000)}`,
    body: { kind: 'raid-day' },
  }));
  return { villageEvents: events, notices: [] } as unknown as CampaignOutbox;
}

/** Ids pro dotaz: všechny vsi, opakování a id mimo uuid. */
function queryIds(): string[] {
  return [...villageIds, villageIds[0]!, 'x', '00000000-0000-4000-8000-00000000ffff'];
}

async function expectSame(on: Database = db): Promise<void> {
  const holds = createVillageHolds(on);
  expect(await holds.limitOf(queryIds())).toEqual(await legacyLimitOf(on, queryIds()));
  expect((await villagesNearCampaigns(on)).sort()).toEqual((await legacyNear(on)).sort());
}

/**
 * Jeden náhodný zápis – cestou repozitáře, nebo přímým SQL jako e2e pomocníci. `external` – i změna
 * `status` a smazání výpravy mimo repozitář (souběžně s uložením bodu, které výpravu končí, si můžou
 * vzít zámky v opačném pořadí – to platilo už před bariérou v tabulkách).
 */
async function randomWrite(
  r: () => number,
  on: Database,
  seq: { n: number },
  external = true,
): Promise<void> {
  const journeys = createJourneyRepository(on);
  const rows = await on.execute<{ id: string; tick: number; status: string; player: string }>(
    sql`SELECT j.id, c.tick, j.status, j.player_id AS player FROM journey j
        JOIN journey_checkpoint c ON c.journey_id = j.id ORDER BY j.id`,
  );
  const existing = rows.rows;
  const one = existing[Math.floor(r() * existing.length)];
  const roll = r();
  if (!one || roll < 0.2) {
    const busy = new Set(existing.filter((j) => j.status === 'active').map((j) => j.player));
    const free = PLAYERS.filter((p) => !busy.has(p));
    if (free.length === 0) return;
    const id = `00000000-0000-4000-8000-${String(++seq.n).padStart(12, '0')}`;
    await journeys.create(randomState(r, id, free[0]!, 1000), NOW);
    return;
  }
  const tick = Number(one.tick);
  if (roll < 0.45 || (!external && roll >= 0.82 && roll < 0.94)) {
    const state = randomState(r, one.id, one.player, tick + 1);
    await journeys.saveCheckpoint(one.id, {
      fromTick: tick,
      seenIntents: 0,
      state,
      outbox: randomOutbox(r),
    });
  } else if (roll < 0.55) {
    await journeys.clearOutbox(one.id, tick);
  } else if (roll < 0.62) {
    await journeys.end(one.id);
  } else if (roll < 0.75) {
    const state = randomState(r, one.id, one.player, tick + 1);
    await on.execute(
      sql`UPDATE journey_checkpoint SET state = ${JSON.stringify(state)}::jsonb, tick = ${tick + 1}
          WHERE journey_id = ${one.id}`,
    );
  } else if (roll < 0.82) {
    const outbox = randomOutbox(r);
    await on.execute(
      sql`UPDATE journey_checkpoint SET outbox = ${outbox ? JSON.stringify(outbox) : null}::jsonb
          WHERE journey_id = ${one.id}`,
    );
  } else if (roll < 0.9) {
    // e2e pomocníci a souběžné zápisy mění `status` i bez repozitáře; aktivní smí být jen jedna
    const busy = existing.some((j) => j.player === one.player && j.status === 'active');
    const status = one.status === 'active' || busy ? 'done' : 'active';
    await on.execute(sql`UPDATE journey SET status = ${status} WHERE id = ${one.id}`);
  } else if (roll < 0.94) {
    await on.execute(sql`DELETE FROM journey WHERE id = ${one.id}`);
  } else {
    // přesun sídla (umístění nováčka) – ves se k políčku skupiny přiřazuje až při čtení
    const i = Math.floor(r() * settlementIds.length);
    const x = r() < 0.5 ? i % 8 : 20 + i;
    await on.execute(
      sql`UPDATE settlement SET grid_x = ${x}, grid_y = ${x >= 20 ? 0 : Math.floor(i / 8)}
          WHERE id = ${settlementIds[i]}`,
    );
  }
}

/** Vrátí sídla na jejich políčka (test s přesuny je mění). */
async function resetSettlements(): Promise<void> {
  for (let i = 0; i < settlementIds.length; i++) {
    await db.execute(sql`UPDATE settlement SET grid_x = ${100 + i} WHERE id = ${settlementIds[i]}`);
  }
  for (let i = 0; i < settlementIds.length; i++) {
    await db.execute(
      sql`UPDATE settlement SET grid_x = ${i % 8}, grid_y = ${Math.floor(i / 8)}
          WHERE id = ${settlementIds[i]}`,
    );
  }
}

describe('Bariéra v tabulkách journey_hold_* – shoda s dřívějším výpočtem', () => {
  it('po každém z 300 náhodných zápisů všemi cestami vyjdou meze i přednostní vsi stejně', async () => {
    const r = random(20261216);
    const seq = { n: 0 };
    let held = 0;
    for (let step = 0; step < 300; step++) {
      await randomWrite(r, db, seq);
      await expectSame();
      held += (await createVillageHolds(db).limitOf(villageIds)).size;
    }
    // test nesmí projít naprázdno – meze opravdu vznikají
    expect(held).toBeGreaterThan(300);
    await resetSettlements();
  }, 120_000);

  it('souběžné zápisy: v každém snímku čtení je shoda (výprava ani událost se nepřehlédne)', async () => {
    const seq = { n: 1000 };
    let stop = false;
    let snapshots = 0;
    let writes = 0;
    const writer = async (seed: number): Promise<void> => {
      const r = random(seed);
      for (let i = 0; i < 80; i++) {
        try {
          await randomWrite(r, db, seq, false);
          writes++;
        } catch (error) {
          // dva zápisy si můžou vzít stejného hráče (unikátní index běžící výpravy) – to není předmět
          const message = error instanceof Error ? `${error.message} ${String(error.cause)}` : '';
          if (!message.includes('journey_player_active_idx')) throw error;
        }
      }
    };
    const reader = async (): Promise<void> => {
      while (!stop) {
        await db.transaction(
          async (tx) => {
            const on = tx as unknown as Database;
            const holds = createVillageHolds(on);
            expect(await holds.limitOf(queryIds())).toEqual(await legacyLimitOf(on, queryIds()));
            expect((await villagesNearCampaigns(on)).sort()).toEqual((await legacyNear(on)).sort());
          },
          { isolationLevel: 'repeatable read' },
        );
        snapshots++;
      }
    };
    const reading = reader().finally(() => (stop = true));
    const written = await Promise.allSettled([writer(1), writer(2), writer(3), writer(4)]);
    stop = true;
    await reading;
    for (const w of written) if (w.status === 'rejected') throw w.reason;
    expect(writes).toBeGreaterThan(200);
    expect(snapshots).toBeGreaterThan(5);
    await expectSame();
    await resetSettlements();
  }, 120_000);

  it('souběžná změna stavu výpravy a uložení bodu: výsledné řádky odpovídají poslednímu stavu', async () => {
    const journeys = createJourneyRepository(db);
    const r = random(7);
    for (let round = 0; round < 25; round++) {
      await db.execute(sql`DELETE FROM journey`);
      const id = `00000000-0000-4000-8000-${String(5000 + round).padStart(12, '0')}`;
      const state = randomState(r, id, 'p0', 1000);
      await journeys.create({ ...state, phase: 'out' } as JourneyState, NOW);
      await Promise.all([
        journeys.saveCheckpoint(id, {
          fromTick: 1000,
          seenIntents: 0,
          state: { ...randomState(r, id, 'p0', 1001), phase: 'out' } as JourneyState,
          outbox: round % 2 === 0 ? null : randomOutbox(r),
        }),
        db.execute(sql`UPDATE journey SET status = 'done' WHERE id = ${id}`),
        journeys.clearOutbox(id, 1001),
      ]);
      await expectSame();
    }
  }, 60_000);

  it('migrace doplní řádky už běžících výprav (přepočet z migrace 0070)', async () => {
    const journeys = createJourneyRepository(db);
    const r = random(99);
    await db.execute(sql`ALTER TABLE journey_checkpoint DISABLE TRIGGER journey_hold_checkpoint`);
    await db.execute(sql`ALTER TABLE journey DISABLE TRIGGER journey_hold_status`);
    try {
      for (let i = 0; i < 8; i++) {
        const id = `00000000-0000-4000-8000-${String(9000 + i).padStart(12, '0')}`;
        await journeys.create(randomState(r, id, PLAYERS[i]!, 1000), NOW);
        await journeys.saveCheckpoint(id, {
          fromTick: 1000,
          seenIntents: 0,
          state: randomState(r, id, PLAYERS[i]!, 1001),
          outbox: randomOutbox(r),
        });
      }
    } finally {
      await db.execute(sql`ALTER TABLE journey_checkpoint ENABLE TRIGGER journey_hold_checkpoint`);
      await db.execute(sql`ALTER TABLE journey ENABLE TRIGGER journey_hold_status`);
    }
    const before = await legacyLimitOf(db, villageIds);
    expect(before.size).toBeGreaterThan(0);
    expect((await createVillageHolds(db).limitOf(villageIds)).size).toBe(0);
    // doslovně poslední příkaz migrace 0070_journey_hold.sql
    await db.execute(sql`
      SELECT journey_hold_refresh(cp.journey_id)
      FROM journey_checkpoint cp
      JOIN journey j ON j.id = cp.journey_id
      WHERE j.status = 'active' OR cp.outbox IS NOT NULL`);
    await expectSame();
  });
});
