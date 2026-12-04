import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import type { NewVillageEvent } from '../../domain/village';
import { FLOOD, fordsClosedOn, fordsOpenFrom } from '../../domain/village';
import type { GridCell } from '../../domain/village/people/world-grid';
import {
  caravanDepartures,
  caravanGraph,
  caravanPairFlows,
  caravanPlanCells,
  decideAtFord,
  decideAtToll,
  planCaravanRoute,
  trailFords,
  trailPath,
  trailStreamFords,
  type CaravanDeparture,
  type CaravanPlan,
  type CaravanPoint,
} from '../../domain/world';
import { caravanView, middleStops } from '../../domain/world/caravans/__tests__/fixtures';
import type { CellLandscapeLookup } from '../caravans';
import { emptyCellTerrain } from '../cell-landscape';
import { CARAVAN_DAY_COINS, stepCaravans, type StepCaravansDeps } from '../step-caravans';
import { CaravanInbox, InMemoryCaravans, caravanRow } from './in-memory-caravans';

// Svět dálkových karavan (plán mostů – Úloha 5; markets.md – Mýto a cesty karavan): odjezdy roku,
// pohyb po mapách, mýto, zatopené brody a zápisy do schránek vsí na trase.

const YEAR = 600;
const START = dayIndexOf({ year: YEAR, month: 1, day: 1 });
const key = (c: GridCell): string => `${c.x},${c.y}`;

interface World {
  caravans: InMemoryCaravans;
  inbox: CaravanInbox;
  deps: StepCaravansDeps;
  /** Políčka, na jejichž krajinu se krok ptal. */
  lookups: string[];
}

function world(seed: number, lookup?: CellLandscapeLookup): World {
  const caravans = new InMemoryCaravans();
  const inbox = new CaravanInbox();
  const lookups: string[] = [];
  const deps: StepCaravansDeps = {
    caravans,
    inbox,
    worldSeed: seed,
    cellLandscape: (cell, settlementId) => {
      lookups.push(key(cell));
      return lookup ? lookup(cell, settlementId) : Promise.resolve(null);
    },
    streamFords: new Map(),
  };
  return { caravans, inbox, deps, lookups };
}

const bareView = (
  seed: number,
  tolls?: ReadonlyMap<string, number>,
): ReturnType<typeof caravanView> =>
  caravanView(seed, { dayCoins: CARAVAN_DAY_COINS, ...(tolls ? { tolls } : {}) });

function barePlan(seed: number, d: CaravanDeparture): CaravanPlan {
  return planCaravanRoute(bareView(seed), { kind: 'gate', gate: d.fromGate }, d.toGate)!;
}

const routeOf = (seed: number, plan: CaravanPlan): GridCell[] => caravanPlanCells(seed, plan);

/** Zápisy karavany `caravanKey` druhu `kind` podle dne. */
function eventsOf(inbox: CaravanInbox, caravanKey: string, kind: string): NewVillageEvent[] {
  return inbox.events
    .filter((e) => e.body.kind === kind && 'key' in e.body && e.body.key === caravanKey)
    .sort((a, b) => a.day - b.day);
}

/** Políčko vsi z testovacího id `v:x,y`. */
const villageCell = (villageId: string): string => villageId.slice(2);

/** Sídla bez vsi a bez povodní na mapách cesty (karavana tu nečeká ani neobjíždí). */
const quietRows = (cells: readonly GridCell[]): ReturnType<typeof caravanRow>[] =>
  cells.map((c) => caravanRow(c, { village: false }));

describe('stepCaravans – cesta bez mýt, povodní a faktů', () => {
  it.each([1, 2, 3])(
    'seed %i: karavana roku jede cestou své dvojice bran a zastaví v každé vsi v den vjezdu',
    async (seed) => {
      const w = world(seed);
      const departures = caravanDepartures(seed, YEAR);
      const plans = new Map(departures.map((d) => [d.key, barePlan(seed, d)]));
      const cells = new Map<string, GridCell>();
      for (const plan of plans.values()) for (const c of routeOf(seed, plan)) cells.set(key(c), c);
      w.caravans.rows = [...cells.values()].map((c) => caravanRow(c));
      w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
      await stepCaravans(w.deps, START + 900);
      const pairs = new Map(caravanPairFlows(seed).map((p) => [`${p.fromGate}>${p.toGate}`, p]));
      for (const d of departures) {
        const route = routeOf(seed, plans.get(d.key)!).map(key);
        expect(route.length).toBe(pairs.get(`${d.fromGate}>${d.toGate}`)!.maps);
        const arrivals = eventsOf(w.inbox, d.key, 'merchants-arrive');
        expect(arrivals.map((e) => villageCell(e.villageId))).toEqual(route);
        expect(arrivals.map((e) => e.day)).toEqual(route.map((_, i) => d.day + i));
        // každá mapa je zastávka – jídlo na den do další vsi
        expect(
          arrivals.every((e) => e.body.kind === 'merchants-arrive' && e.body.foodDays === 1),
        ).toBe(true);
      }
      // karavana přes Nový rok dojede s klíčem roku vjezdu a všechny svět opustily
      const late = w.inbox.events.filter(
        (e) => e.day >= START + 366 && 'key' in e.body && e.body.key.startsWith(`caravan:${YEAR}:`),
      );
      expect(late.length).toBeGreaterThan(0);
      expect([...w.caravans.caravans.keys()].some((k) => k.startsWith(`caravan:${YEAR}:`))).toBe(
        false,
      );
    },
  );
});

interface TollCase {
  d: CaravanDeparture;
  plan: CaravanPlan;
  cell: GridCell;
  /** Nejmenší mýto, kvůli kterému se karavana otočí. */
  turnAt: number;
}

/** První karavana roku a mapa uprostřed spojení její cesty, kde se dá otočit a objet. */
function tollCase(seed: number): TollCase {
  const view = bareView(seed);
  for (const d of caravanDepartures(seed, YEAR)) {
    const plan = barePlan(seed, d);
    for (const stop of middleStops(seed, plan)) {
      if (decideAtToll(view, stop.at, d.toGate, 1_000_000) !== 'turn') continue;
      let lo = 1;
      let hi = 1_000_000;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (decideAtToll(view, stop.at, d.toGate, mid) === 'turn') hi = mid;
        else lo = mid + 1;
      }
      if (lo >= 2) return { d, plan, cell: stop.cell, turnAt: lo };
    }
  }
  throw new Error('Žádná mapa s objížďkou.');
}

describe('stepCaravans – mýto', () => {
  it('mýto pod objížďkou: zaplatí jednou a jede dál', async () => {
    const seed = 1;
    const c = tollCase(seed);
    const w = world(seed);
    const toll = c.turnAt - 1;
    w.caravans.rows = [
      ...quietRows(routeOf(seed, c.plan).filter((x) => key(x) !== key(c.cell))),
      caravanRow(c.cell, { tollCoins: toll }),
    ];
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, c.d.day + routeOf(seed, c.plan).length + 5);
    const paid = eventsOf(w.inbox, c.d.key, 'toll-paid');
    expect(paid).toHaveLength(1);
    expect(paid[0]).toMatchObject({ villageId: `v:${key(c.cell)}`, body: { coins: toll } });
    expect(eventsOf(w.inbox, c.d.key, 'caravan-turned')).toEqual([]);
    expect(eventsOf(w.inbox, c.d.key, 'merchants-arrive').map((e) => e.villageId)).toEqual([
      `v:${key(c.cell)}`,
    ]);
    expect(w.caravans.caravans.has(c.d.key)).toBe(false);
    expect(w.caravans.tolls.get(key(c.cell))).toBe(toll);
  });

  it('mýto nad objížďkou: otočí se, kupci si ho pamatují a další karavany jedou objížďkou', async () => {
    const seed = 1;
    const c = tollCase(seed);
    const w = world(seed);
    const toll = 1_000_000;
    w.caravans.rows = [
      ...quietRows(routeOf(seed, c.plan).filter((x) => key(x) !== key(c.cell))),
      caravanRow(c.cell, { tollCoins: toll }),
    ];
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, START + 900);
    const turned = eventsOf(w.inbox, c.d.key, 'caravan-turned');
    expect(turned).toHaveLength(1);
    expect(turned[0]).toMatchObject({ villageId: `v:${key(c.cell)}`, body: { coins: toll } });
    expect(eventsOf(w.inbox, c.d.key, 'merchants-arrive')).toEqual([]);
    expect(eventsOf(w.inbox, c.d.key, 'toll-paid')).toEqual([]);
    expect(w.caravans.tolls.get(key(c.cell))).toBe(toll);
    // příští karavany, které by mapou jely a mají objížďku, na mapu s mýtem nevjedou
    const memory = new Map([[key(c.cell), toll]]);
    const later = caravanDepartures(seed, YEAR).filter((d) => {
      if (d.day <= turned[0]!.day) return false;
      const through = routeOf(seed, barePlan(seed, d)).some((x) => key(x) === key(c.cell));
      const known = planCaravanRoute(
        bareView(seed, memory),
        { kind: 'gate', gate: d.fromGate },
        d.toGate,
      );
      return through && known !== null && !routeOf(seed, known).some((x) => key(x) === key(c.cell));
    });
    expect(later.length).toBeGreaterThan(0);
    const atToll = w.inbox.events.filter((e) => e.villageId === `v:${key(c.cell)}`);
    for (const d of later) {
      expect(atToll.filter((e) => 'key' in e.body && e.body.key === d.key)).toEqual([]);
    }
  });

  it('mýto na bráně: karavana objede sousední branou', async () => {
    const seed = 2;
    const graph = caravanGraph(seed);
    const d = caravanDepartures(seed, YEAR).find((x) => {
      const g = graph.gates[x.fromGate]!;
      return g.crossingIndex !== g.innerIndex;
    })!;
    const gate = graph.gates[d.fromGate]!;
    const crossing = gate.edge.path[gate.crossingIndex]!;
    const w = world(seed);
    w.caravans.rows = [caravanRow(crossing, { tollCoins: 1_000_000 })];
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, d.day);
    const caravan = w.caravans.caravans.get(d.key)!;
    expect(caravan.plan.legs.some((l) => l.kind === 'outside' && l.fromGate === d.fromGate)).toBe(
      true,
    );
    expect(eventsOf(w.inbox, d.key, 'merchants-arrive')).toEqual([]);
    expect(w.inbox.events.filter((e) => e.body.kind === 'caravan-turned').length).toBeGreaterThan(
      0,
    );
  });
});

interface FordCase {
  d: CaravanDeparture;
  plan: CaravanPlan;
  /** Pořadí mapy brodu na cestě (0 = přechod vstupní brány). */
  index: number;
  cell: GridCell;
  weatherSeed: number;
}

/** Seed počasí, jehož povodeň začne právě v den `day` (hledá v prvních 3000); jinak null. */
function floodSeedOn(day: number): number | null {
  for (let seed = 1; seed <= 3000; seed++) {
    if (fordsClosedOn(seed, day) && !fordsClosedOn(seed, day - 1)) return seed;
  }
  return null;
}

/** Karavana a mapa na její cestě (řeka kostry `river`, jinak bez řeky), kde u vody počká. */
function fordCase(seed: number, river: boolean): FordCase {
  const view = bareView(seed);
  for (const d of caravanDepartures(seed, YEAR)) {
    const plan = barePlan(seed, d);
    let index = 0;
    for (const leg of plan.legs) {
      if (leg.kind !== 'trail') continue;
      const fords = trailFords(seed, leg);
      const step = leg.to > leg.from ? 1 : -1;
      for (let j = leg.from + step; step > 0 ? j <= leg.to : j >= leg.to; j += step, index++) {
        if (index < 3 || fords.includes(j) !== river) continue;
        const day = d.day + index;
        const weatherSeed = floodSeedOn(day);
        if (weatherSeed === null) continue;
        const at: CaravanPoint = {
          kind: 'trail',
          block: leg.block,
          dir: leg.dir,
          index: j,
          forward: step > 0,
        };
        if (!decideAtFord(view, at, d.toGate, day + FLOOD.standDays, day).wait) continue;
        const cell = trailPath(seed, leg)![j]!;
        return { d, plan, index, cell, weatherSeed };
      }
    }
  }
  throw new Error('Žádný brod.');
}

/** Krajina mapy se stezkou přes potok (seed světa 500 001, spojení −3,2,N – Úloha 2). */
function streamLandscape(): ReturnType<typeof emptyCellTerrain>['landscape'] {
  const cell = trailPath(500_001, { block: { x: -3, y: 2 }, dir: 'N' })![1]!;
  return emptyCellTerrain(500_001, cell).landscape;
}

describe('stepCaravans – povodeň na brodu', () => {
  it('brod řeky: karavana počká, až voda opadne, a příjezdy dál po trase se posunou', async () => {
    const seed = 1;
    const c = fordCase(seed, true);
    const w = world(seed);
    const route = routeOf(seed, c.plan);
    w.caravans.rows = route.map((x) =>
      caravanRow(x, key(x) === key(c.cell) ? { weatherSeed: c.weatherSeed } : {}),
    );
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, c.d.day + route.length + 10);
    const flooded = c.d.day + c.index;
    const wait = fordsOpenFrom(c.weatherSeed, flooded) - flooded;
    expect(wait).toBe(FLOOD.standDays);
    const arrivals = eventsOf(w.inbox, c.d.key, 'merchants-arrive');
    expect(arrivals.map((e) => villageCell(e.villageId))).toEqual(route.map(key));
    expect(arrivals.map((e) => e.day)).toEqual(
      route.map((_, i) => c.d.day + i + (i >= c.index ? wait : 0)),
    );
    // řeku zná svět – krajina se nezjišťovala
    expect(w.lookups).not.toContain(key(c.cell));
  });

  it('brod přes potok: počká taky; krajina mapy jen v den vody a jednou', async () => {
    const seed = 1;
    const c = fordCase(seed, false);
    const landscape = streamLandscape();
    expect(trailStreamFords(landscape).length).toBeGreaterThan(0);
    const w = world(seed, (cell) => Promise.resolve(key(cell) === key(c.cell) ? landscape : null));
    const route = routeOf(seed, c.plan);
    w.caravans.rows = route.map((x) =>
      caravanRow(x, key(x) === key(c.cell) ? { weatherSeed: c.weatherSeed } : {}),
    );
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    const flooded = c.d.day + c.index;
    const wait = fordsOpenFrom(c.weatherSeed, flooded) - flooded;
    await stepCaravans(w.deps, flooded - 1);
    expect(w.lookups).not.toContain(key(c.cell));
    for (let day = flooded; day < flooded + wait + 3; day++) {
      const before = w.lookups.filter((k) => k === key(c.cell)).length;
      await stepCaravans(w.deps, day);
      const after = w.lookups.filter((k) => k === key(c.cell)).length;
      if (!fordsClosedOn(c.weatherSeed, day)) expect(after).toBe(before);
    }
    await stepCaravans(w.deps, c.d.day + route.length + 10);
    expect(w.lookups.filter((k) => k === key(c.cell))).toHaveLength(1);
    const arrivals = eventsOf(w.inbox, c.d.key, 'merchants-arrive');
    expect(arrivals.map((e) => e.day)).toEqual(
      route.map((_, i) => c.d.day + i + (i >= c.index ? wait : 0)),
    );
  });
});

/**
 * Svět s mýtem (karavana `tollCase` se otočí) a zastávkami na cestách karavan roku, povodně
 * prázdných map ze seedu světa; `t0` – den 15 dní před příjezdem k mýtu.
 */
function busyWorld(seed: number): World & { t0: number } {
  const w = world(seed);
  const c = tollCase(seed);
  const cells = new Map<string, GridCell>();
  for (const d of caravanDepartures(seed, YEAR).slice(0, 30)) {
    for (const x of routeOf(seed, barePlan(seed, d)).filter((_, i) => i % 7 === 3)) {
      cells.set(key(x), x);
    }
  }
  cells.delete(key(c.cell));
  w.caravans.rows = [
    ...[...cells.values()].map((x) => caravanRow(x, { milliDays: 700 })),
    caravanRow(c.cell, { tollCoins: c.turnAt }),
  ];
  w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
  const at = routeOf(seed, c.plan).findIndex((x) => key(x) === key(c.cell));
  return { ...w, t0: c.d.day + at - 15 };
}

describe('stepCaravans – kroky', () => {
  const T0 = dayIndexOf({ year: YEAR, month: 4, day: 1 });

  it('krok po dnech = jeden krok přes 30 dní (tytéž zápisy a stav)', async () => {
    const a = busyWorld(2);
    const b = busyWorld(2);
    const t0 = a.t0;
    await stepCaravans(a.deps, t0);
    await stepCaravans(b.deps, t0);
    for (let day = t0 + 1; day <= t0 + 30; day++) await stepCaravans(a.deps, day);
    await stepCaravans(b.deps, t0 + 30);
    expect(a.inbox.events.length).toBeGreaterThan(0);
    expect(new Set(a.inbox.events.map((e) => e.body.kind)).size).toBeGreaterThan(1);
    const sorted = (events: NewVillageEvent[]): NewVillageEvent[] =>
      [...events].sort((x, y) => (x.ref < y.ref ? -1 : 1));
    expect(sorted(a.inbox.events)).toEqual(sorted(b.inbox.events));
    expect(a.caravans.worldRow).toEqual(b.caravans.worldRow);
    expect([...a.caravans.caravans]).toEqual([...b.caravans.caravans]);
    expect([...a.caravans.tolls]).toEqual([...b.caravans.tolls]);
  });

  it('opakovaný krok nic nezdvojí – ani po pádu před uložením světa', async () => {
    const a = busyWorld(2);
    const b = busyWorld(2);
    const t0 = a.t0;
    await stepCaravans(a.deps, t0);
    await stepCaravans(b.deps, t0);
    b.caravans.failSave = true;
    await expect(stepCaravans(b.deps, t0 + 30)).rejects.toThrow();
    b.caravans.failSave = false;
    await stepCaravans(b.deps, t0 + 30);
    await stepCaravans(a.deps, t0 + 30);
    const again = await stepCaravans(a.deps, t0 + 30);
    expect(again.days).toBeNull();
    expect(b.inbox.events).toEqual(a.inbox.events);
    expect([...b.caravans.caravans]).toEqual([...a.caravans.caravans]);
  });

  it('souběžný krok: uloží jen ten, kdo načetl aktuální den', async () => {
    const w = busyWorld(3);
    await stepCaravans(w.deps, T0);
    const stale = { ...w.caravans.worldRow! };
    await stepCaravans(w.deps, T0 + 2);
    const saved = w.caravans.worldRow;
    w.caravans.worldRow = stale;
    const world2 = w.caravans.world.bind(w.caravans);
    // druhý krok načte starý den, uložení už najde nový
    w.caravans.world = () => {
      const row = world2();
      w.caravans.worldRow = saved;
      return row;
    };
    const result = await stepCaravans(w.deps, T0 + 3);
    expect(result.raced).toBe(true);
    expect(w.caravans.worldRow).toEqual(saved);
  });

  it('první krok: rozjezd bez zápisů, od dne kroku zápisy', async () => {
    const w = busyWorld(1);
    w.caravans.worldRow = null;
    const result = await stepCaravans(w.deps, T0);
    expect(w.caravans.worldRow).toEqual({ day: T0, startedDay: T0 });
    expect(result.active).toBeGreaterThan(20);
    expect(w.inbox.events.every((e) => e.day === T0)).toBe(true);
    // svět spuštěný na začátku – rozjezd nejdřív ode dne 0
    const early = world(1);
    const first = await stepCaravans(early.deps, 10);
    expect(first.days).toEqual({ from: 0, to: 10 });
    expect(
      [...early.caravans.caravans.values()].every((c) => c.key.startsWith('caravan:500:')),
    ).toBe(true);
  });

  it('nové sídlo dostane kupce od první karavany, která po jeho založení mapou projede', async () => {
    const seed = 3;
    const w = world(seed);
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    const founded = START + 120;
    await stepCaravans(w.deps, founded);
    // mapa 10 map před karavanou, která je na cestě nejdál vzadu
    const caravan = [...w.caravans.caravans.values()]
      .filter((c) => c.at.kind === 'trail')
      .sort((a, b) => b.milliDay - a.milliDay)[0]!;
    const at = caravan.at as Extract<CaravanPoint, { kind: 'trail' }>;
    const atCell = trailPath(seed, at)![at.index]!;
    const ahead = routeOf(seed, caravan.plan);
    const cell = ahead[ahead.findIndex((x) => key(x) === key(atCell)) + 10]!;
    w.caravans.rows = [caravanRow(cell)];
    await stepCaravans(w.deps, founded + 400);
    const arrivals = w.inbox.events
      .filter((e) => e.villageId === `v:${key(cell)}` && e.body.kind === 'merchants-arrive')
      .sort((a, b) => a.day - b.day);
    expect(arrivals.length).toBeGreaterThan(0);
    expect(arrivals[0]!.day).toBeGreaterThan(founded);
  });
});
