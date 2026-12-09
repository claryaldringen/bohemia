import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { herdsOnCell, type JourneyState } from '@bohemia/game';
import { createDatabase } from '../../client';
import { testDatabaseUrl } from '../../test-database';
import { schema } from '../../index';
import { createJourneyRepository } from '../journey-repository';

// Úložiště výjezdů (plán 2026-11-13 – Úloha 3): stejná sémantika kontrolního bodu a záměrů jako
// u tažení, hráč má nejvýš jednu běžící výpravu z každé domovské vsi.

const db = createDatabase(testDatabaseUrl());
const journeys = createJourneyRepository(db);
const NOW = new Date('2026-11-13T12:00:00Z');
const ID = '00000000-0000-4000-8000-0000000000e1';
const ID2 = '00000000-0000-4000-8000-0000000000e2';

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../../drizzle') });
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE "user" CASCADE`);
  await db
    .insert(schema.user)
    .values(['a', 'b'].map((id) => ({ id, name: '', email: `${id}@example.com` })));
});

afterAll(async () => {
  await db.$client.end();
});

/** Stav výjezdu s čísly, která JSON a jsonb musí vrátit bit po bitu. */
function state(tick: number, extra: Partial<JourneyState> = {}): JourneyState {
  return {
    kind: 'journey',
    id: ID,
    seed: 7,
    tick,
    day: 3,
    throughDay: 2,
    phase: 'out',
    playerId: 'a',
    houseId: 'h',
    leaderName: 'Bořivoj',
    home: { villageId: 'v', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } },
    members: [],
    groups: [
      {
        id: 0,
        order: 'follow-leader',
        party: 0,
        cell: { x: 4, y: 2 },
        pos: { x: 0.1 + 0.2, z: -1e-7 },
        goal: null,
        route: [],
        leg: { points: [{ x: 1 / 3, z: 2 / 3 }], meadowM: [Math.PI * 1e5], walkedM: 1e21 },
        arrived: false,
      },
    ],
    parties: [{ id: 0, phase: 'out', arrivedTick: null }],
    nextId: 1,
    ...extra,
  } as JourneyState;
}

const HOME = { kind: 'home' as const };

describe('journey repository', () => {
  it('založení a kontrolní bod bit po bitu; active, activeIn, activeOfPlayer, onCell', async () => {
    await journeys.create(state(100), NOW);
    const point = await journeys.checkpoint(ID);
    expect(point?.state).toStrictEqual(state(100));
    expect(point?.outbox).toBeNull();
    expect(await journeys.checkpoint(ID2)).toBeNull();
    expect(await journeys.active()).toEqual([ID]);
    expect(await journeys.activeIn('a', 'v')).toBe(ID);
    expect(await journeys.activeOfPlayer('a')).toEqual([ID]);
    expect(await journeys.activeIn('b', 'v')).toBeNull();
    expect(await journeys.activeOfPlayer('b')).toEqual([]);
    expect(await journeys.onCell({ x: 4, y: 2 })).toEqual([ID]);
    expect(await journeys.onCell({ x: 2, y: 4 })).toEqual([]);
  });

  it('druhá běžící výprava téhož hráče z téže vsi se nezaloží; po skončení ano', async () => {
    await journeys.create(state(100), NOW);
    await expect(journeys.create(state(100, { id: ID2 }), NOW)).rejects.toThrow();

    // neúspěšné založení nenechá po sobě bod ani řádek
    expect(await journeys.checkpoint(ID2)).toBeNull();
    await journeys.create(state(100, { id: ID2, playerId: 'b' }), NOW);
    await journeys.saveCheckpoint(ID, {
      fromTick: 100,
      seenIntents: 0,
      state: state(110, { phase: 'done' }),
      outbox: null,
    });
    await journeys.create(state(120, { id: '00000000-0000-4000-8000-0000000000e3' }), NOW);
    expect(await journeys.activeIn('a', 'v')).toBe('00000000-0000-4000-8000-0000000000e3');
  });

  it('výprava jedna na hráče (Úloha B9): druhá z jiné vsi se nezaloží, activeIn ji dá každé vsi', async () => {
    const home = (villageId: string): JourneyState['home'] => ({
      ...state(100).home,
      villageId,
    });
    await journeys.create(state(100, { home: home('v1') }), NOW);
    // lidé z druhé vsi jdou do výpravy hráče – druhá výprava vyhodí chybu databáze
    await expect(journeys.create(state(100, { id: ID2, home: home('v2') }), NOW)).rejects.toThrow();
    expect(await journeys.activeOfPlayer('a')).toEqual([ID]);
    expect(await journeys.activeIn('a', 'v1')).toBe(ID);
    expect(await journeys.activeIn('a', 'v2')).toBe(ID);
    expect(await journeys.activeIn('b', 'v1')).toBeNull();
  });

  it('starší výprava za ves (per_village) doběhne: index ji nepočítá, její ves ji dostane napřed', async () => {
    const home = (villageId: string): JourneyState['home'] => ({
      ...state(100).home,
      villageId,
    });
    // jako po migraci 0062: druhá běžící výprava hráče z doby výpravy za ves
    await journeys.create(state(100, { home: home('v2') }), NOW);
    await db.execute(sql`UPDATE journey SET per_village = true WHERE id = ${ID}`);
    await journeys.create(
      state(100, { id: ID2, home: home('v1') }),
      new Date(NOW.getTime() + 1000),
    );
    expect(await journeys.activeOfPlayer('a')).toEqual([ID, ID2]);
    expect(await journeys.activeIn('a', 'v2')).toBe(ID);
    expect(await journeys.activeIn('a', 'v1')).toBe(ID2);
    expect(await journeys.activeIn('a', 'v3')).toBe(ID2);
    // výprava hráče je dál jen jedna
    await expect(
      journeys.create(
        state(100, { id: '00000000-0000-4000-8000-0000000000e4', home: home('v3') }),
        NOW,
      ),
    ).rejects.toThrow();
    // po skončení starší výpravy dostane ves v2 výpravu hráče
    await journeys.end(ID);
    expect(await journeys.activeIn('a', 'v2')).toBe(ID2);
  });

  it('onCell najde výpravu se dvěma hloučky přes kterékoli z jejich políček', async () => {
    const base = state(100);
    const first = base.groups[0]!;
    await journeys.create(
      state(100, {
        groups: [first, { ...first, id: 1, cell: { x: 7, y: 9 } }],
        nextId: 2,
      }),
      NOW,
    );
    expect(await journeys.onCell({ x: 4, y: 2 })).toEqual([ID]);
    expect(await journeys.onCell({ x: 7, y: 9 })).toEqual([ID]);
    expect(await journeys.onCell({ x: 9, y: 7 })).toEqual([]);
  });

  it('onCell výpravu místní mřížky rodu (lov odříznutého nováčka) nenajde – místní políčko není políčkem světa', async () => {
    await journeys.create(state(100, { localGrid: true }), NOW);
    expect(await journeys.onCell({ x: 4, y: 2 })).toEqual([]);
    expect(await journeys.activeIn('a', 'v')).toBe(ID);
    expect((await journeys.checkpoint(ID))!.state.localGrid).toBe(true);
  });

  it('fakta stád bez pasáka (herdsOnCell) z bodů výprav na políčku – stádo s pasákem ani vlastní ne', async () => {
    // plán 2026-12-08-captives-forest-herds – Úloha 14: stádo, které stojí samo, vidí cizí výpravy
    const standing = {
      order: 'follow-leader' as const,
      cell: { x: 4, y: 2 },
      goal: null,
      route: [],
      leg: null,
      arrived: true,
      crossings: [],
    };
    await journeys.create(
      state(100, {
        groups: [{ ...standing, id: 0, party: 0, pos: { x: 10, z: 20 }, strayTick: 90 }],
        animals: [1, 2, 3].map((id) => ({
          id,
          species: 'sheep' as const,
          villageId: 'v',
          group: 0,
        })),
        nextId: 4,
      }),
      NOW,
    );
    // výprava hráče b: kusy jdou za pasákem – stádo s pasákem ve faktech není
    await journeys.create(
      state(100, {
        id: ID2,
        playerId: 'b',
        home: { villageId: 'w', cell: { x: 0, y: 0 }, pos: { x: 0, z: 0 } },
        groups: [{ ...standing, id: 0, party: 0, pos: { x: 40, z: 20 } }],
        members: [
          {
            ref: { villageId: 'w', personId: 1 },
            group: 0,
            status: 'active',
            lord: false,
            mounted: false,
            strength: 0.4,
            fight: 0,
            health: 100,
            wounded: false,
          },
        ],
        animals: [{ id: 1, species: 'cow', villageId: 'w', group: 0 }],
        nextId: 2,
      }),
      NOW,
    );
    const facts = await herdsOnCell({ journeys }, { x: 4, y: 2 }, ID2);
    expect(facts).toEqual([
      {
        journeyId: ID,
        group: 0,
        cell: { x: 4, y: 2 },
        pos: { x: 10, z: 20 },
        animals: 3,
        tick: 100,
      },
    ]);
    expect(await herdsOnCell({ journeys }, { x: 4, y: 2 }, ID)).toEqual([]);
    expect(await herdsOnCell({ journeys }, { x: 2, y: 4 }, ID2)).toEqual([]);
    // skončená výprava – stádo nikdo nevidí
    await journeys.end(ID);
    expect(await herdsOnCell({ journeys }, { x: 4, y: 2 }, ID2)).toEqual([]);
  });

  it('záměr s taktem nejvýš bodem odmítne, za bodem zapíše; seq roste', async () => {
    await journeys.create(state(100), NOW);
    expect(await journeys.addIntent(ID, { tick: 100, byPlayer: 'a', body: HOME })).toBeNull();
    const first = await journeys.addIntent(ID, { tick: 102, byPlayer: 'a', body: HOME });
    const second = await journeys.addIntent(ID, { tick: 101, byPlayer: 'a', body: HOME });
    expect(first?.seq).toBeLessThan(second!.seq);
    expect((await journeys.intentsAfter(ID, 100)).map((i) => i.tick)).toEqual([101, 102]);
    expect(await journeys.intentsAfter(ID, 101)).toHaveLength(1);
    expect(await journeys.addIntent(ID2, { tick: 200, byPlayer: 'a', body: HOME })).toBeNull();
  });

  it('uložení: posunutý bod nebo nový záměr do spočtených taktů = stale; konec výjezdu', async () => {
    await journeys.create(state(100), NOW);
    await journeys.addIntent(ID, { tick: 120, byPlayer: 'a', body: HOME });
    const save = (fromTick: number, seenIntents: number, tick: number): Promise<string> =>
      journeys.saveCheckpoint(ID, { fromTick, seenIntents, state: state(tick), outbox: null });
    expect(await save(100, 0, 140)).toBe('stale');
    expect(await save(99, 1, 140)).toBe('stale');
    expect(await save(100, 1, 140)).toBe('saved');
    expect(await journeys.addIntent(ID, { tick: 140, byPlayer: 'a', body: HOME })).toBeNull();

    const outbox = {
      villageEvents: [],
      notices: [{ playerId: 'a', kind: 'campaign-returned' as const, payload: {}, gameDay: 3 }],
    };
    // konec výjezdu počítá i záměry za koncem (posel, který nevyšel – `strandedIntents`)
    await journeys.addIntent(ID, { tick: 170, byPlayer: 'a', body: HOME });
    const end = (seenIntents: number): Promise<string> =>
      journeys.saveCheckpoint(ID, {
        fromTick: 140,
        seenIntents,
        state: state(150, { phase: 'done' }),
        outbox,
      });
    expect(await end(0)).toBe('stale');
    expect(await end(1)).toBe('saved');
    // skončený výjezd s nedoručenými událostmi se počítá dál, ale už není běžící
    expect(await journeys.active()).toEqual([ID]);
    expect(await journeys.activeOfPlayer('a')).toEqual([]);
    expect(await journeys.onCell({ x: 4, y: 2 })).toEqual([]);
    expect(await journeys.addIntent(ID, { tick: 200, byPlayer: 'a', body: HOME })).toBeNull();
    // verze bodu se mění zápisem řádku
    const before = await journeys.checkpoint(ID);
    expect(before?.outbox).toEqual(outbox);
    await journeys.clearOutbox(ID, 149);
    expect((await journeys.checkpoint(ID))?.outbox).toEqual(outbox);
    await journeys.clearOutbox(ID, 150);
    const after = await journeys.checkpoint(ID);
    expect(after?.outbox).toBeNull();
    expect(after?.version).not.toBe(before?.version);
    expect(await journeys.active()).toEqual([]);
  });

  it('end (Začít znovu) ukončí výjezd bez událostí; worker s bodem z doby předtím ho neoživí', async () => {
    await journeys.create(state(100), NOW);
    await db.execute(
      sql`UPDATE journey_checkpoint SET outbox = ${JSON.stringify({ villageEvents: [], notices: [] })}::jsonb`,
    );
    await journeys.end(ID);
    const point = await journeys.checkpoint(ID);
    expect(point?.state).toStrictEqual(state(100, { phase: 'done' }));
    expect(point?.outbox).toBeNull();
    expect(await journeys.activeOfPlayer('a')).toEqual([]);
    expect(await journeys.active()).toEqual([]);
    expect(await journeys.onCell({ x: 4, y: 2 })).toEqual([]);
    expect(await journeys.addIntent(ID, { tick: 200, byPlayer: 'a', body: HOME })).toBeNull();
    expect(
      await journeys.saveCheckpoint(ID, {
        fromTick: 100,
        seenIntents: 0,
        state: state(140),
        outbox: null,
      }),
    ).toBe('stale');
    expect((await journeys.checkpoint(ID))?.state.phase).toBe('done');
    // nová hra smí vyslat
    await journeys.create(state(120, { id: ID2 }), NOW);
    expect(await journeys.activeIn('a', 'v')).toBe(ID2);
  });

  it('souběh: záměr při souběžném konci výpravy se nezapíše (zámek řádku výpravy)', async () => {
    await journeys.create(state(100), NOW);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked: () => void = () => undefined;
    const lockTaken = new Promise<void>((resolve) => (locked = resolve));
    // konec výpravy, který ještě nepotvrdil: drží zámek bodu a řádek výpravy změněn
    const ending = db.transaction(async (tx) => {
      await tx.execute(sql`SELECT 1 FROM journey_checkpoint WHERE journey_id = ${ID} FOR UPDATE`);
      await tx.execute(sql`UPDATE journey SET status = 'done' WHERE id = ${ID}`);
      locked();
      await held;
    });
    await lockTaken;
    const adding = journeys.addIntent(ID, { tick: 200, byPlayer: 'a', body: HOME });
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await ending;
    expect(await adding).toBeNull();
    expect(await journeys.intentsAfter(ID, 0)).toEqual([]);
  });
});
