import { describe, expect, it } from 'vitest';
import { dayIndexOf, OFFICIAL_WORLD, realTimeOfMilliDay } from '../../domain/calendar';
import type { NewVillageEvent } from '../../domain/village';
import type { GridCell } from '../../domain/village/people/world-grid';
import {
  caravanDepartures,
  caravanPlanCells,
  planCaravanRoute,
  TIDINGS,
  TRAVEL_MAP_MILLI_DAYS,
  type TidingFact,
} from '../../domain/world';
import { caravanView } from '../../domain/world/caravans/__tests__/fixtures';
import type { CaravanHold } from '../caravan-presence';
import { caravanPresencesOn } from '../caravan-presence';
import {
  avoidKnownRaids,
  raidTracesOn,
  refugeeArrival,
  refugeeKey,
  refugeePlaceAt,
  refugeeTarget,
  type CaravanRaidTrace,
} from '../caravan-raids';
import type { MerchantCaravan } from '../caravans';
import { stepCaravans, type StepCaravansDeps } from '../step-caravans';
import { CaravanInbox, caravanRow, InMemoryCaravans } from './in-memory-caravans';
import { InMemoryPatrols } from './in-memory-patrols';

// Přepadení karavany (news.md – Přepadení karavany; plán zpráv 2026-12-08 – Úloha 4; Martin
// 8. 12. 2026: „Ano. Karavana je normální skupina lidí a vozů“): stopy na mapě, uprchlý kupec jde
// po mapách do nejbližší vsi, karavana, která zprávu zná, se mapě vyhne.

const SEED = 1;
const YEAR = 600;
const M = TRAVEL_MAP_MILLI_DAYS;
const key = (c: GridCell): string => `${c.x},${c.y}`;
const vid = (c: GridCell): string => `v:${key(c)}`;

interface World {
  caravans: InMemoryCaravans;
  inbox: CaravanInbox;
  deps: StepCaravansDeps;
  holds: CaravanHold[];
}

function world(): World {
  const caravans = new InMemoryCaravans();
  const inbox = new CaravanInbox();
  const holds: CaravanHold[] = [];
  const deps: StepCaravansDeps = {
    caravans,
    inbox,
    patrols: new InMemoryPatrols(),
    worldSeed: SEED,
    cellLandscape: () => Promise.resolve(null),
    streamFords: new Map(),
    holds: () => Promise.resolve(holds),
  };
  return { caravans, inbox, deps, holds };
}

/** První karavana roku a její trasa (bez faktů). */
function firstCaravan(year = YEAR): {
  d: ReturnType<typeof caravanDepartures>[number];
  route: GridCell[];
} {
  const d = caravanDepartures(SEED, year)[0]!;
  const plan = planCaravanRoute(caravanView(SEED), { kind: 'gate', gate: d.fromGate }, d.toGate)!;
  return { d, route: caravanPlanCells(SEED, plan) };
}

const tidingsEvents = (inbox: CaravanInbox): NewVillageEvent[] =>
  inbox.events.filter((e) => e.body.kind === 'tidings').sort((a, b) => a.day - b.day);

const raidOf = (cell: GridCell, day: number): TidingFact => ({ kind: 'raid', cell, day });

/** Přepadení karavany `caravanKey` na mapě `cell` skončené v tisícině `to`. */
const robbed = (caravanKey: string, cell: GridCell, to: number, fled: number): CaravanHold => ({
  id: 'j1:7',
  key: caravanKey,
  journeyId: 'j1',
  from: to - 50,
  to,
  robbed: true,
  fled,
  cell,
});

/** Svět, ve kterém karavana `d` jede 20 dní a pak ji na mapě `raid` přepadnou. */
async function raidedWorld(
  raid: GridCell,
  villages: readonly GridCell[],
  fled: number,
): Promise<{ w: World; d: ReturnType<typeof firstCaravan>['d']; to: number }> {
  const w = world();
  const { d } = firstCaravan();
  w.caravans.rows = villages.map((c) => caravanRow(c));
  w.caravans.worldRow = { day: d.day - 1, startedDay: d.day - 1 };
  await stepCaravans(w.deps, d.day + 20);
  expect(w.caravans.caravans.has(d.key)).toBe(true);
  // boj skončil v den, který krok ještě nepočítal (další krok začne jím)
  const to = (d.day + 21) * 1000 + 400;
  w.holds.push(robbed(d.key, raid, to, fled));
  return { w, d, to };
}

describe('Nejbližší ves uprchlého kupce (`refugeeTarget`)', () => {
  it('nejméně map Čebyševovy vzdálenosti; spící ves ne; cesta po mapách k ní', () => {
    const near = caravanRow({ x: 12, y: 10 });
    const far = caravanRow({ x: 15, y: 10 });
    const asleep = caravanRow({ x: 10, y: 11 }, { asleep: true });
    const target = refugeeTarget([far, asleep, near], { x: 10, y: 10 }, SEED, 'caravan:600:0');
    expect(target?.villageId).toBe('v:12,10');
    expect(target?.cells).toEqual([
      { x: 10, y: 10 },
      { x: 11, y: 10 },
      { x: 12, y: 10 },
    ]);
  });

  it('shoda – los ze seedu světa a klíče (stejný vstup, stejná ves; pořadí řádků nehraje roli)', () => {
    const a = caravanRow({ x: 12, y: 10 });
    const b = caravanRow({ x: 8, y: 10 });
    const one = refugeeTarget([a, b], { x: 10, y: 10 }, SEED, 'caravan:600:0');
    expect(refugeeTarget([b, a], { x: 10, y: 10 }, SEED, 'caravan:600:0')).toEqual(one);
    const picks = new Set(
      Array.from(
        { length: 20 },
        (_, i) => refugeeTarget([a, b], { x: 10, y: 10 }, SEED, `caravan:600:${i}`)?.villageId,
      ),
    );
    expect(picks).toEqual(new Set(['v:12,10', 'v:8,10']));
  });

  it('žádná živá ves – nikam (jen stopy)', () => {
    expect(refugeeTarget([], { x: 1, y: 1 }, SEED, 'k')).toBeNull();
  });
});

describe('Uprchlý kupec jde po mapách (`refugeePlaceAt`)', () => {
  const trace: CaravanRaidTrace = {
    key: 'caravan:600:0',
    cell: { x: 10, y: 10 },
    day: 100,
    refugee: {
      villageId: 'v:12,10',
      cells: [
        { x: 10, y: 10 },
        { x: 11, y: 10 },
        { x: 12, y: 10 },
      ],
      start: 100_400,
    },
  };
  const r = trace.refugee!;

  it('mapa přepadení půl mapy, mapy mezi celé, mapa vsi půl mapy – příchod po 2 mapách cesty', () => {
    expect(refugeeArrival(r)).toBe(100_400 + 2 * M);
    expect(refugeePlaceAt(r, 100_399)).toBeNull();
    const first = refugeePlaceAt(r, 100_400)!;
    expect(first).toMatchObject({ cell: { x: 10, y: 10 }, prev: null, next: { x: 11, y: 10 } });
    expect(first.exit - first.enter).toBe(M / 2);
    const middle = refugeePlaceAt(r, 100_400 + M)!;
    expect(middle.cell).toEqual({ x: 11, y: 10 });
    expect(middle.along).toBeCloseTo(0.5, 9);
    const last = refugeePlaceAt(r, 100_400 + 2 * M - 1)!;
    expect(last).toMatchObject({ cell: { x: 12, y: 10 }, prev: { x: 11, y: 10 }, next: null });
    expect(refugeePlaceAt(r, 100_400 + 2 * M)).toBeNull();
    expect(refugeePlaceAt({ ...r, caught: true }, 100_400 + M)).toBeNull();
  });

  it('stopy platí od dne přepadení rok (`TIDINGS.raidDays`)', () => {
    expect(raidTracesOn([trace], { x: 10, y: 10 }, 99)).toEqual([]);
    expect(raidTracesOn([trace], { x: 10, y: 10 }, 100 + TIDINGS.raidDays)).toEqual([trace]);
    expect(raidTracesOn([trace], { x: 10, y: 10 }, 101 + TIDINGS.raidDays)).toEqual([]);
    expect(raidTracesOn([trace], { x: 11, y: 10 }, 120)).toEqual([]);
  });
});

describe('Přepadená karavana – stopy a uprchlý kupec v kroku světa karavan', () => {
  const raid = { x: 30, y: 30 };
  const villageThere = { x: 30, y: 30 };
  const villageAway = { x: 32, y: 31 };

  it('stopa se uloží, ves na mapě se to dozví druhý den, uprchlík dojde do vsi 2 mapy daleko', async () => {
    const { w, d, to } = await raidedWorld(raid, [villageAway, { x: 40, y: 40 }], 2);
    w.caravans.rows = [caravanRow(villageAway), caravanRow({ x: 40, y: 40 })];
    const raidDay = Math.floor(to / 1000);
    await stepCaravans(w.deps, raidDay + 15);
    expect(w.caravans.caravans.has(d.key)).toBe(false);
    const trace = w.caravans.traces.get(d.key)!;
    expect(trace).toMatchObject({ key: d.key, cell: raid, day: raidDay });
    expect(trace.refugee).toMatchObject({ villageId: vid(villageAway), start: to, people: 2 });
    const events = tidingsEvents(w.inbox);
    expect(events).toEqual([
      {
        villageId: vid(villageAway),
        day: Math.floor((to + 2 * M) / 1000),
        ref: `raid:${d.key}:refugee`,
        body: { kind: 'tidings', tidings: [raidOf(raid, raidDay)], source: 'refugee' },
      },
    ]);
    expect(w.caravans.traces.get(d.key)!.refugee!.delivered).toBe(true);
  });

  it('přepadení na mapě vsi – ves druhý den ze stop, uprchlík tentýž den', async () => {
    const { w, d, to } = await raidedWorld(raid, [villageThere], 1);
    const raidDay = Math.floor(to / 1000);
    await stepCaravans(w.deps, raidDay + 3);
    const events = tidingsEvents(w.inbox);
    expect(events.map((e) => [e.day, e.ref, e.body.kind === 'tidings' && e.body.source])).toEqual([
      [raidDay, `raid:${d.key}:refugee`, 'refugee'],
      [raidDay + 1, `raid:${d.key}:${vid(villageThere)}`, 'traces'],
    ]);
  });

  it('bez uprchlíka (Odvést) jen stopy – ves na mapě ano, vzdálená ves nic', async () => {
    const { w, d, to } = await raidedWorld(raid, [villageThere, villageAway], 0);
    await stepCaravans(w.deps, Math.floor(to / 1000) + 30);
    expect(w.caravans.traces.get(d.key)?.refugee).toBeUndefined();
    expect(tidingsEvents(w.inbox).map((e) => e.villageId)).toEqual([vid(villageThere)]);
  });

  it('chycený uprchlík zprávu nedonese – zůstanou jen stopy', async () => {
    const { w, d, to } = await raidedWorld(raid, [villageAway], 1);
    const raidDay = Math.floor(to / 1000);
    await stepCaravans(w.deps, raidDay + 2);
    // útočníci ho dohonili: přepadení uprchlíka vyhráli a nikdo neutekl
    w.holds.push({ ...robbed(refugeeKey(d.key), raid, to + 2000, 0), id: 'j1:9' });
    await stepCaravans(w.deps, raidDay + 30);
    expect(w.caravans.traces.get(d.key)!.refugee!.caught).toBe(true);
    expect(tidingsEvents(w.inbox)).toEqual([]);
  });

  it('krok po dnech = naráz; opakovaný krok nic nezdvojí', async () => {
    const a = await raidedWorld(raid, [villageThere, villageAway], 2);
    const b = await raidedWorld(raid, [villageThere, villageAway], 2);
    const raidDay = Math.floor(a.to / 1000);
    for (let day = raidDay; day <= raidDay + 20; day++) await stepCaravans(a.w.deps, day);
    await stepCaravans(b.w.deps, raidDay + 20);
    await stepCaravans(b.w.deps, raidDay + 20);
    const sorted = (e: NewVillageEvent[]): NewVillageEvent[] =>
      [...e].sort((x, y) => (x.ref < y.ref ? -1 : 1));
    expect(sorted(tidingsEvents(a.w.inbox))).toEqual(sorted(tidingsEvents(b.w.inbox)));
    expect(tidingsEvents(a.w.inbox)).toHaveLength(2);
    expect([...a.w.caravans.traces]).toEqual([...b.w.caravans.traces]);
  });
});

describe('Karavana se mapě přepadení vyhne (news.md – Přepadení karavany, bod 4)', () => {
  /** Karavana na začátku trasy, která zná přepadení na mapě `raidCell` ze dne `raidDay`. */
  function knowing(raidCell: GridCell, raidDay: number, day: number): MerchantCaravan {
    const { d } = firstCaravan();
    const view = caravanView(SEED);
    const plan = planCaravanRoute(view, { kind: 'gate', gate: d.fromGate }, d.toGate)!;
    return {
      key: d.key,
      fromGate: d.fromGate,
      toGate: d.toGate,
      plan,
      leg: 0,
      at: { kind: 'gate', gate: d.fromGate },
      milliDay: day * 1000,
      tidings: [{ fact: raidOf(raidCell, raidDay), since: day }],
    };
  }

  it('zná přepadení na zbytku cesty – nový plán mimo mapu; po roce už ne', () => {
    const { route } = firstCaravan();
    const raided = route[Math.floor(route.length / 2)]!;
    const day = dayIndexOf({ year: YEAR, month: 3, day: 1 });
    const c = knowing(raided, day - 10, day);
    const view = caravanView(SEED);
    const detour = avoidKnownRaids(view, c, day, route);
    expect(detour).not.toBeNull();
    expect(caravanPlanCells(SEED, detour!.plan).map(key)).not.toContain(key(raided));
    const old = knowing(raided, day - TIDINGS.raidDays - 1, day);
    expect(avoidKnownRaids(view, old, day, route)).toBeNull();
    // přepadení mimo zbytek cesty – plán beze změny
    expect(avoidKnownRaids(view, knowing({ x: -50, y: -50 }, day - 1, day), day, route)).toBeNull();
  });

  it('další karavana, která mapou se stopami projede do roka, zprávu zná a nese ji dál', async () => {
    const w = world();
    const { d, route } = firstCaravan();
    const raidCell = route[3]!;
    const next = route[8]!;
    w.caravans.rows = [caravanRow(next)];
    const raidDay = d.day - 30;
    w.caravans.traces.set('caravan:599:9', { key: 'caravan:599:9', cell: raidCell, day: raidDay });
    w.caravans.worldRow = { day: d.day - 1, startedDay: d.day - 1 };
    await stepCaravans(w.deps, d.day + 60);
    const arrive = w.inbox.events.find(
      (e) => e.body.kind === 'merchants-arrive' && e.body.key === d.key,
    );
    expect(arrive?.body.kind === 'merchants-arrive' && arrive.body.tidings).toContainEqual(
      raidOf(raidCell, raidDay),
    );
  });

  it('karavana ve vsi, která zprávu zná, změní plán mimo mapu přepadení', async () => {
    const w = world();
    const { d, route } = firstCaravan();
    const stopCell = route[2]!;
    const raided = route[Math.floor(route.length / 2)]!;
    w.caravans.rows = [
      caravanRow(stopCell, {
        tidings: [{ fact: raidOf(raided, d.day - 40), since: d.day - 40 }],
      }),
    ];
    w.caravans.worldRow = { day: d.day - 1, startedDay: d.day - 1 };
    await stepCaravans(w.deps, d.day + 25);
    const c = w.caravans.caravans.get(d.key);
    expect(c).toBeDefined();
    expect(caravanPlanCells(SEED, c!.plan).map(key)).not.toContain(key(raided));
  });
});

describe('Uprchlý kupec je vidět a jde chytit (fakta výpravy)', () => {
  it('na mapě cesty je jako karavana o uprchlých kupcích (`people`), po příchodu už ne', async () => {
    const caravans = new InMemoryCaravans();
    const start = dayIndexOf({ year: YEAR, month: 7, day: 1 }) * 1000 + 300;
    caravans.traces.set('caravan:600:0', {
      key: 'caravan:600:0',
      cell: { x: 10, y: 10 },
      day: Math.floor(start / 1000),
      refugee: {
        villageId: 'v:12,10',
        cells: [
          { x: 10, y: 10 },
          { x: 11, y: 10 },
          { x: 12, y: 10 },
        ],
        start,
        people: 2,
      },
    });
    const deps = {
      caravans,
      worldSeed: SEED,
      world: OFFICIAL_WORLD,
      journeys: { onCell: () => Promise.resolve([]), checkpoint: () => Promise.resolve(null) },
    };
    const now = realTimeOfMilliDay(start + M, OFFICIAL_WORLD);
    const on = await caravanPresencesOn(deps, { x: 11, y: 10 }, now, 'j9');
    expect(on).toEqual([
      expect.objectContaining({ key: refugeeKey('caravan:600:0'), people: 2, held: false }),
    ]);
    expect(await caravanPresencesOn(deps, { x: 10, y: 10 }, now, 'j9')).toEqual([]);
    const after = realTimeOfMilliDay(start + 2 * M, OFFICIAL_WORLD);
    expect(await caravanPresencesOn(deps, { x: 12, y: 10 }, after, 'j9')).toEqual([]);
  });
});
