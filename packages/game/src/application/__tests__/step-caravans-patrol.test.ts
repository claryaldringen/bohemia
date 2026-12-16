import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import type { Landscape } from '../../domain/landscape';
import type { NewVillageEvent } from '../../domain/village';
import type { GridCell } from '../../domain/village/people/world-grid';
import { landscapeTrailLines } from '../../domain/village/trade/premium-route';
import type { Pos } from '../../domain/war/march-grid';
import { patrolPasses } from '../../domain/war/patrol-encounter';
import { caravanMapPath, mapEdgePoint, straightMapPath } from '../../domain/war/patrol-path';
import { tollPlaceOf, type PatrolPoint } from '../../domain/war/patrol-types';
import {
  caravanDepartures,
  caravanGraph,
  CARAVAN_MAP_MILLI_DAYS,
  caravanPlanCells,
  type CaravanPoint,
} from '../../domain/world';
import {
  caravanView,
  tollTurnCase,
  type TollTurnCase,
} from '../../domain/world/caravans/__tests__/fixtures';
import { emptyCellTerrain } from '../cell-landscape';
import {
  CARAVAN_DAY_COINS,
  caravanPostRef,
  stepCaravans,
  type StepCaravansDeps,
} from '../step-caravans';
import { CaravanInbox, InMemoryCaravans, caravanRow } from './in-memory-caravans';
import { InMemoryPatrols, testPatrol } from './in-memory-patrols';

// Karavany u hlídek (docs/design/patrols.md – Rozhodnutí plánu 6; plán 2026-12-05-patrols –
// Úloha 4): cesta karavany po mapě je osa stezky od strany předchozí mapy ke straně další, mýto
// mapy je součet poplatků hlídek, které ji zastaví, a rozhoduje `decideAtToll` jako dřív u mýta
// sídla. Zaplacené mýto i otočení jde vsi každé hlídky.

const SEED = 1;
const YEAR = 600;
const START = dayIndexOf({ year: YEAR, month: 1, day: 1 });
const key = (c: GridCell): string => `${c.x},${c.y}`;

let memo: TollTurnCase | null = null;
/** Karavana roku a mapa uprostřed spojení, kde se za mýto aspoň `turnAt` (≥ 3) otočí. */
function tollCase(): TollTurnCase {
  memo ??= tollTurnCase(
    caravanView(SEED, { dayCoins: CARAVAN_DAY_COINS }),
    caravanDepartures(SEED, YEAR),
    3,
  );
  return memo;
}

let landscapeMemo: Landscape | null = null;
/** Krajina mapy mýta (prázdná mapa světa – osa stezky kostry). */
function landscape(): Landscape {
  landscapeMemo ??= emptyCellTerrain(SEED, tollCase().cell).landscape;
  return landscapeMemo;
}

/** Předchozí a další mapa karavany na mapě `at` (uprostřed spojení). */
function neighbours(at: Extract<CaravanPoint, { kind: 'trail' }>): {
  prev: GridCell;
  next: GridCell;
} {
  const path = caravanGraph(SEED).edges.get(`${at.block.x},${at.block.y},${at.dir}`)!.path;
  const step = at.forward ? 1 : -1;
  return { prev: path[at.index - step]!, next: path[at.index + step]! };
}

/** Cesta karavany po mapě mýta. */
function tollPath(): Pos[] {
  const c = tollCase();
  const { prev, next } = neighbours(c.at);
  return caravanMapPath(landscape(), c.cell, prev, next);
}

/** Bod mapy mýta nejméně 600 m od cesty karavany. */
function offPath(): Pos {
  const c = tollCase();
  const path = tollPath();
  for (let x = -800; x <= 800; x += 200) {
    for (let z = -800; z <= 800; z += 200) {
      const probe = testPatrol({
        journeyId: 'sonda',
        homeVillageId: 'x',
        cell: c.cell,
        feeCoins: 1,
        pos: { x, z },
        sightM: 600,
      });
      if (patrolPasses([probe], c.cell, path).length === 0) return { x, z };
    }
  }
  throw new Error('Žádný bod mimo dohled stezky.');
}

interface World {
  caravans: InMemoryCaravans;
  inbox: CaravanInbox;
  patrols: InMemoryPatrols;
  deps: StepCaravansDeps;
}

/** Svět: ves se zastávkou na mapě mýta, ostatní mapy cesty bez vsi a bez povodní. */
function world(): World {
  const c = tollCase();
  const caravans = new InMemoryCaravans();
  const inbox = new CaravanInbox();
  const patrols = new InMemoryPatrols();
  caravans.rows = [
    ...caravanPlanCells(SEED, c.plan)
      .filter((x) => key(x) !== key(c.cell))
      .map((x) => caravanRow(x, { village: false })),
    caravanRow(c.cell),
  ];
  caravans.worldRow = { day: START - 1, startedDay: START - 1 };
  const deps: StepCaravansDeps = {
    caravans,
    inbox,
    patrols,
    worldSeed: SEED,
    cellLandscape: (cell) => Promise.resolve(key(cell) === key(c.cell) ? landscape() : null),
    streamFords: new Map(),
  };
  return { caravans, inbox, patrols, deps };
}

/** Hlídka vsi `villageId` na ose stezky (bod cesty karavany `share` od začátku). */
function onTrail(journeyId: string, villageId: string, feeCoins: number, share = 0.5): PatrolPoint {
  const path = tollPath();
  return testPatrol({
    journeyId,
    homeVillageId: villageId,
    cell: tollCase().cell,
    feeCoins,
    pos: path[Math.floor((path.length - 1) * share)]!,
  });
}

/** Den, po kterém karavana případu mapu mýta určitě projela. */
const passedDay = (): number =>
  // tempem výprav – mapy bez vsi po CARAVAN_MAP_MILLI_DAYS, mapa se zastávkou + den ve vsi
  tollCase().d.day +
  Math.floor((caravanPlanCells(SEED, tollCase().plan).length * CARAVAN_MAP_MILLI_DAYS) / 1000) +
  5;

/** Zápisy karavany případu druhu `kind`. */
function postsOf(w: World, kind: string): NewVillageEvent[] {
  return w.inbox.events.filter(
    (e) => e.body.kind === kind && 'key' in e.body && e.body.key === tollCase().d.key,
  );
}

const tollPosts = (w: World): NewVillageEvent[] =>
  w.inbox.events.filter((e) => e.body.kind === 'toll-paid' || e.body.kind === 'caravan-turned');

describe('caravanMapPath – cesta karavany po mapě', () => {
  it('osa stezky od strany předchozí mapy ke straně další, opačně obráceně', () => {
    const c = tollCase();
    const { prev, next } = neighbours(c.at);
    const path = caravanMapPath(landscape(), c.cell, prev, next);
    expect(path.length).toBeGreaterThan(2);
    const from = mapEdgePoint(c.cell, prev);
    const to = mapEdgePoint(c.cell, next);
    // konce na stranách k sousedním mapám
    if (from.x !== 0) expect(path[0]!.x).toBe(from.x);
    else expect(path[0]!.z).toBe(from.z);
    if (to.x !== 0) expect(path.at(-1)!.x).toBe(to.x);
    else expect(path.at(-1)!.z).toBe(to.z);
    // body cesty jsou body osy stezky
    const axis = new Set(
      landscapeTrailLines(landscape()).flatMap((l) => l.map((p) => `${p.x},${p.z}`)),
    );
    for (const p of path) expect(axis.has(`${p.x},${p.z}`)).toBe(true);
    expect(caravanMapPath(landscape(), c.cell, next, prev)).toEqual([...path].reverse());
  });

  it('bez krajiny nebo bez stezky ke straně – úsečka mezi stranami', () => {
    const c = tollCase();
    const { prev, next } = neighbours(c.at);
    expect(caravanMapPath(null, c.cell, prev, next)).toEqual(straightMapPath(c.cell, prev, next));
    // strana kolmo k cestě – mapa uprostřed spojení tam stezku nemá
    expect(landscapeTrailLines(landscape())).toHaveLength(2);
    const side = { x: c.cell.x + (prev.y - c.cell.y), y: c.cell.y + (prev.x - c.cell.x) };
    expect(caravanMapPath(landscape(), c.cell, prev, side)).toEqual(
      straightMapPath(c.cell, prev, side),
    );
  });
});

describe('stepCaravans – hlídky', () => {
  it('hlídka na stezce vybere poplatek – toll-paid jejích mincí její vsi', async () => {
    const c = tollCase();
    const w = world();
    const fee = c.turnAt - 1;
    const patrol = onTrail('j-cizí', 'v:cizí', fee);
    await w.patrols.syncJourney(patrol.journeyId, [patrol]);
    await stepCaravans(w.deps, passedDay());
    const paid = postsOf(w, 'toll-paid');
    expect(paid).toHaveLength(1);
    expect(paid[0]).toMatchObject({
      villageId: 'v:cizí',
      ref: expect.stringMatching(`^${c.d.key}:${key(c.cell)}:${patrol.key}:toll-paid:\\d+$`),
      body: { coins: fee },
    });
    expect(postsOf(w, 'caravan-turned')).toEqual([]);
    // zastávka ve vsi mapy beze změny
    expect(postsOf(w, 'merchants-arrive').map((e) => e.villageId)).toEqual([`v:${key(c.cell)}`]);
    expect(w.caravans.tolls.get(key(c.cell))).toBe(fee);
  });

  it('drahá hlídka – karavana se otočí, vsi hlídky caravan-turned', async () => {
    const c = tollCase();
    const w = world();
    const patrol = onTrail('j-cizí', 'v:cizí', 1_000_000);
    await w.patrols.syncJourney(patrol.journeyId, [patrol]);
    await stepCaravans(w.deps, passedDay());
    const turned = postsOf(w, 'caravan-turned');
    expect(turned).toHaveLength(1);
    expect(turned[0]).toMatchObject({
      villageId: 'v:cizí',
      ref: expect.stringMatching(`^${c.d.key}:${key(c.cell)}:${patrol.key}:caravan-turned:\\d+$`),
      body: { coins: 1_000_000 },
    });
    expect(postsOf(w, 'toll-paid')).toEqual([]);
    expect(postsOf(w, 'merchants-arrive')).toEqual([]);
    expect(w.caravans.tolls.get(key(c.cell))).toBe(1_000_000);
  });

  it('hlídka mimo dohled stezky nic', async () => {
    const c = tollCase();
    const w = world();
    const patrol = testPatrol({
      journeyId: 'j-cizí',
      homeVillageId: 'v:cizí',
      cell: c.cell,
      feeCoins: 1_000_000,
      pos: offPath(),
    });
    await w.patrols.syncJourney(patrol.journeyId, [patrol]);
    await stepCaravans(w.deps, passedDay());
    expect(tollPosts(w)).toEqual([]);
    expect(postsOf(w, 'merchants-arrive').map((e) => e.villageId)).toEqual([`v:${key(c.cell)}`]);
    expect(w.caravans.tolls.has(key(c.cell))).toBe(false);
  });

  it('dvě hlídky na mapě – každá dostane svůj poplatek, rozhoduje součet', async () => {
    const c = tollCase();
    // součet pod objížďkou – zaplatí obě
    const cheap = world();
    const a = onTrail('j-a', 'v:a', 1, 0.3);
    const b = onTrail('j-b', 'v:b', c.turnAt - 2, 0.7);
    await cheap.patrols.syncJourney(a.journeyId, [a]);
    await cheap.patrols.syncJourney(b.journeyId, [b]);
    await stepCaravans(cheap.deps, passedDay());
    expect(postsOf(cheap, 'toll-paid').map((e) => [e.villageId, e.body])).toEqual([
      ['v:a', { kind: 'toll-paid', key: c.d.key, coins: 1, at: tollPlaceOf(a) }],
      ['v:b', { kind: 'toll-paid', key: c.d.key, coins: c.turnAt - 2, at: tollPlaceOf(b) }],
    ]);
    expect(postsOf(cheap, 'caravan-turned')).toEqual([]);
    // každá sama pod objížďkou, součet nad – otočí se, dozví se to obě
    const dear = world();
    const a2 = onTrail('j-a', 'v:a', c.turnAt - 1, 0.3);
    const b2 = onTrail('j-b', 'v:b', c.turnAt - 1, 0.7);
    await dear.patrols.syncJourney(a2.journeyId, [a2]);
    await dear.patrols.syncJourney(b2.journeyId, [b2]);
    await stepCaravans(dear.deps, passedDay());
    expect(postsOf(dear, 'caravan-turned').map((e) => [e.villageId, e.body])).toEqual([
      ['v:a', { kind: 'caravan-turned', key: c.d.key, coins: c.turnAt - 1, at: tollPlaceOf(a2) }],
      ['v:b', { kind: 'caravan-turned', key: c.d.key, coins: c.turnAt - 1, at: tollPlaceOf(b2) }],
    ]);
    expect(postsOf(dear, 'toll-paid')).toEqual([]);
    expect(dear.caravans.tolls.get(key(c.cell))).toBe(2 * (c.turnAt - 1));
  });

  it('hlídka s poplatkem 0 nic nepíše', async () => {
    const c = tollCase();
    const w = world();
    const patrol = onTrail('j-cizí', 'v:cizí', 0);
    await w.patrols.syncJourney(patrol.journeyId, [patrol]);
    await stepCaravans(w.deps, passedDay());
    expect(tollPosts(w)).toEqual([]);
    expect(postsOf(w, 'merchants-arrive').map((e) => e.villageId)).toEqual([`v:${key(c.cell)}`]);
    expect(w.caravans.tolls.has(key(c.cell))).toBe(false);
  });

  it('karavana si pamatuje mýto mapy (součet hlídek) – po odchodu hlídek ho další karavana smaže', async () => {
    const c = tollCase();
    const w = world();
    const a = onTrail('j-a', 'v:a', 1, 0.3);
    const b = onTrail('j-b', 'v:b', 1, 0.7);
    await w.patrols.syncJourney(a.journeyId, [a]);
    await w.patrols.syncJourney(b.journeyId, [b]);
    await stepCaravans(w.deps, passedDay());
    expect(w.caravans.tolls.get(key(c.cell))).toBe(2);
    // hlídky odešly – další karavana na mapě mýto zapomene
    await w.patrols.syncJourney(a.journeyId, []);
    await w.patrols.syncJourney(b.journeyId, []);
    // tempem výprav – další karavana dojede na mapu mýta až o rok později
    await stepCaravans(w.deps, passedDay() + 365);
    const later = w.inbox.events.filter(
      (e) => e.body.kind === 'merchants-arrive' && e.day > passedDay(),
    );
    expect(later.length).toBeGreaterThan(0);
    expect(w.caravans.tolls.has(key(c.cell))).toBe(false);
    expect(tollPosts(w).every((e) => e.day <= passedDay())).toBe(true);
  });
});

describe('caravanPostRef – zápis karavany do schránky', () => {
  it('mýto a otočení na téže mapě jiný den mají jiný ref (karavana po otočení platí znovu)', () => {
    const cell = { x: 3, y: -2 };
    for (const kind of ['toll-paid', 'caravan-turned'] as const) {
      const body = { kind, key: 'k:1', coins: 4 };
      expect(caravanPostRef(body, cell, 'hlídka', 10)).not.toBe(
        caravanPostRef(body, cell, 'hlídka', 11),
      );
      // opakovaný krok téhož dne nic nezdvojí
      expect(caravanPostRef(body, cell, 'hlídka', 10)).toBe(
        caravanPostRef(body, cell, 'hlídka', 10),
      );
    }
  });
});
