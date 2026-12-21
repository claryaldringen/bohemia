import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import type { CaravanLedgerEntry, NewVillageEvent } from '../../domain/village';
import { CARAVANS, FLOOD, caravanPurse, fordsClosedOn, fordsOpenFrom } from '../../domain/village';
import type { GridCell } from '../../domain/village/people/world-grid';
import {
  caravanDepartures,
  caravanGraph,
  caravanPairFlows,
  caravanOutsideMaps,
  caravanPlanCells,
  CARAVAN_MAP_MILLI_DAYS,
  CARAVAN_STOP_MILLI_DAYS,
  decideAtFord,
  decideAtToll,
  insideWorld,
  planCaravanRoute,
  trailFords,
  trailPath,
  trailStreamFords,
  type CaravanDeparture,
  type CaravanPlan,
  type CaravanPoint,
  type CellReport,
  type Tiding,
  type TidingFact,
  abroadDiscoveryYear,
  abroadTidings,
  mapMilliDaysAt,
  tidingKey,
} from '../../domain/world';
import {
  caravanView,
  middleStops,
  tollTurnCase,
} from '../../domain/world/caravans/__tests__/fixtures';
import { caravanAtStop, withCaravanTidings } from '../caravan-tidings';
import { freeLoadKg } from '../caravan-trade';
import type { CellLandscapeLookup, MerchantCaravan } from '../caravans';
import { emptyCellTerrain } from '../cell-landscape';
import {
  CARAVAN_DAY_COINS,
  caravanMapMilliDays,
  caravanMapStops,
  stepCaravans,
  type StepCaravansDeps,
} from '../step-caravans';
import type { DirectoryEntry } from '../world-directory';
import { CaravanInbox, InMemoryCaravans, caravanRow } from './in-memory-caravans';
import { InMemoryPatrols, testPatrol } from './in-memory-patrols';
import { InMemoryWorldReports } from './in-memory-world-reports';

// Svět dálkových karavan (plán mostů – Úloha 5; markets.md – Mýto a cesty karavan): odjezdy roku,
// pohyb po mapách, mýto, zatopené brody a zápisy do schránek vsí na trase.

const YEAR = 600;
const START = dayIndexOf({ year: YEAR, month: 1, day: 1 });
const key = (c: GridCell): string => `${c.x},${c.y}`;

/** Mapa bez vsi – tempo výprav (markets.md – Dálkové karavany, Tempo výprav), bez zastávky. */
const QUIET_MAP = CARAVAN_MAP_MILLI_DAYS;
/** Mapa s živou vsí – přejezd tempem výprav + den ve vsi (markets.md – Den ve vsi). */
const STOP_MAP = CARAVAN_MAP_MILLI_DAYS + CARAVAN_STOP_MILLI_DAYS;

/**
 * Tisícina vjezdu na mapu `i` cesty vyjeté ve dni `from`, když každá předchozí mapa trvá `perMap`
 * tisícin dne (den ve vsi a přejezd); přejezd mapy vstoupené v zimě sněhem ÷ 0,75 (travel.md –
 * Pravidla 1, sníh; Martin 7. 12. 2026).
 */
const milliAt = (from: number, i: number, perMap: number): number => {
  const stay = perMap - CARAVAN_MAP_MILLI_DAYS;
  let t = from * 1000;
  for (let k = 0; k < i; k++) t += stay + mapMilliDaysAt(CARAVAN_MAP_MILLI_DAYS, t);
  return t;
};

/** Den vjezdu na mapu `i` (`milliAt`). */
const dayAt = (from: number, i: number, perMap: number): number =>
  Math.floor(milliAt(from, i, perMap) / 1000);

/** Jídlo kupců při vjezdu v `enter`: den ve vsi a `maps` přejezdů, sněhem podle vjezdu (`foodDays`). */
const foodFrom = (enter: number, maps: number): number => {
  let milli = CARAVAN_STOP_MILLI_DAYS;
  for (let k = 0; k < maps; k++) {
    milli += mapMilliDaysAt(QUIET_MAP, enter + (k === 0 ? 0 : milli));
  }
  return Math.min(CARAVANS.foodDaysMax, Math.max(1, Math.ceil(milli / 1000)));
};

interface World {
  caravans: InMemoryCaravans;
  inbox: CaravanInbox;
  patrols: InMemoryPatrols;
  deps: StepCaravansDeps;
  /** Políčka, na jejichž krajinu se krok ptal. */
  lookups: string[];
}

function world(seed: number, lookup?: CellLandscapeLookup): World {
  const caravans = new InMemoryCaravans();
  const inbox = new CaravanInbox();
  const patrols = new InMemoryPatrols();
  const lookups: string[] = [];
  const deps: StepCaravansDeps = {
    caravans,
    inbox,
    patrols,
    worldSeed: seed,
    cellLandscape: (cell, settlementId) => {
      lookups.push(key(cell));
      return lookup ? lookup(cell, settlementId) : Promise.resolve(null);
    },
    streamFords: new Map(),
  };
  return { caravans, inbox, patrols, deps, lookups };
}

/**
 * Mýto mapy `cell` – hlídka její vsi (`v:x,y`) uprostřed mapy, která vidí celou mapu a v obou
 * směrech chce `coins` (patrols.md – Rozhodnutí plánu 6; geometrii cesty hlídá
 * `step-caravans-patrol.test.ts`).
 */
function tollAt(w: Pick<World, 'patrols'>, cell: GridCell, coins: number): void {
  const p = testPatrol({
    journeyId: `mýto-${key(cell)}`,
    homeVillageId: `v:${key(cell)}`,
    cell,
    feeCoins: coins,
  });
  w.patrols.rows.set(p.key, JSON.stringify(p));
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
      // tempem výprav – mapa CARAVAN_MAP_MILLI_DAYS, ves se zastávkou + den ve vsi: dojezd poslední karavany
      const end = Math.max(
        ...departures.map((d) => dayAt(d.day, routeOf(seed, plans.get(d.key)!).length, STOP_MAP)),
      );
      await stepCaravans(w.deps, end + 2);
      const pairs = new Map(caravanPairFlows(seed).map((p) => [`${p.fromGate}>${p.toGate}`, p]));
      for (const d of departures) {
        const route = routeOf(seed, plans.get(d.key)!).map(key);
        expect(route.length).toBe(pairs.get(`${d.fromGate}>${d.toGate}`)!.maps);
        const arrivals = eventsOf(w.inbox, d.key, 'merchants-arrive');
        expect(arrivals.map((e) => villageCell(e.villageId))).toEqual(route);
        // tempem výprav – mapa CARAVAN_MAP_MILLI_DAYS, ves se zastávkou + den ve vsi
        expect(arrivals.map((e) => e.day)).toEqual(route.map((_, i) => dayAt(d.day, i, STOP_MAP)));
        // každá mapa je zastávka – jídlo na den ve vsi + přejezd přes další ves do druhé další
        // (markets.md – Karavana jí, Jídlo na cestu); poslední ves jen přes svou mapu k bráně
        const food = arrivals.map((e) =>
          e.body.kind === 'merchants-arrive' ? e.body.foodDays : 0,
        );
        expect(food).toEqual(
          route.map((_, i) => foodFrom(milliAt(d.day, i, STOP_MAP), i < route.length - 1 ? 2 : 1)),
        );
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
    // rok karavan trvá 5–7 s – výchozí limit 5 s nestačí
    30_000,
  );

  it('jídlo na cestu do druhé další vsi, nejvýš na 30 dní (Martin 6. 12. 2026)', async () => {
    const seed = 1;
    const w = world(seed);
    const d = caravanDepartures(seed, YEAR)[0]!;
    const route = routeOf(seed, barePlan(seed, d));
    // vsi na mapách 0, 2 a 4 cesty, ostatní mapy bez vsi; karavana roku jen tahle
    const at = [0, 2, 4];
    w.caravans.rows = at.map((i) => caravanRow(route[i]!));
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, d.day + 60);
    const food = eventsOf(w.inbox, d.key, 'merchants-arrive').map((e) =>
      e.body.kind === 'merchants-arrive' ? e.body.foodDays : 0,
    );
    // z 0 přes ves 2 do vsi 4: den ve vsi + 4 mapy; z 2 jen do 4 a pak k bráně – strop 30; z 4 k bráně
    const days = (maps: number): number => foodFrom(milliAt(d.day, 0, QUIET_MAP), maps);
    expect(route.length).toBeGreaterThan(20);
    expect(food).toEqual([days(4), CARAVANS.foodDaysMax, CARAVANS.foodDaysMax]);
    expect(days(4)).toBeLessThan(CARAVANS.foodDaysMax);
  });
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
  return tollTurnCase(bareView(seed), caravanDepartures(seed, YEAR));
}

/**
 * Karavana roku a mapa uprostřed spojení její cesty, kterou k cílové bráně neobjede; `paysOne` –
 * cesta zpět k jiné bráně stojí aspoň minci (mýto 1 zaplatí).
 */
function awayCase(seed: number, paysOne = false): TollCase & { gate: number; index: number } {
  const view = bareView(seed);
  for (const d of caravanDepartures(seed, YEAR)) {
    const plan = barePlan(seed, d);
    for (const stop of middleStops(seed, plan)) {
      const choice = decideAtToll(view, stop.at, d.toGate, 1_000_000);
      if (choice.pay || choice.toGate === d.toGate) continue;
      if (paysOne && !decideAtToll(view, stop.at, d.toGate, 1).pay) continue;
      const index = routeOf(seed, plan).findIndex((x) => key(x) === key(stop.cell));
      return { d, plan, cell: stop.cell, turnAt: 0, gate: choice.toGate, index };
    }
  }
  throw new Error('Žádná mapa bez objížďky.');
}

describe('stepCaravans – mýto', () => {
  it('mýto pod objížďkou: zaplatí jednou a jede dál', async () => {
    const seed = 1;
    const c = tollCase(seed);
    const w = world(seed);
    const toll = c.turnAt - 1;
    w.caravans.rows = [
      ...quietRows(routeOf(seed, c.plan).filter((x) => key(x) !== key(c.cell))),
      caravanRow(c.cell),
    ];
    tollAt(w, c.cell, toll);
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    // tempem výprav – mapy bez vsi po CARAVAN_MAP_MILLI_DAYS, mapa s mýtem + den ve vsi
    await stepCaravans(w.deps, dayAt(c.d.day, routeOf(seed, c.plan).length, QUIET_MAP) + 5);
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
      caravanRow(c.cell),
    ];
    tollAt(w, c.cell, toll);
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    // tempem výprav – mapa CARAVAN_MAP_MILLI_DAYS: karavana je u mýta po `at` mapách, dojezd i později vyjetých karavan
    const at = routeOf(seed, c.plan).findIndex((x) => key(x) === key(c.cell));
    // (mýto se otočí až těsně před koncem roku, takže „pozdější“ karavany jsou z příštího roku)
    const nextDepartures = caravanDepartures(seed, YEAR + 1);
    const lastAt = Math.max(...nextDepartures.map((d) => dayAt(d.day, at + 1, QUIET_MAP)));
    await stepCaravans(w.deps, lastAt + 2);
    const turned = eventsOf(w.inbox, c.d.key, 'caravan-turned');
    expect(turned).toHaveLength(1);
    expect(turned[0]).toMatchObject({ villageId: `v:${key(c.cell)}`, body: { coins: toll } });
    expect(eventsOf(w.inbox, c.d.key, 'merchants-arrive')).toEqual([]);
    expect(eventsOf(w.inbox, c.d.key, 'toll-paid')).toEqual([]);
    expect(w.caravans.tolls.get(key(c.cell))).toBe(toll);
    // příští karavany, které by mapou jely a mají objížďku, na mapu s mýtem nevjedou
    const memory = new Map([[key(c.cell), toll]]);
    const later = [...caravanDepartures(seed, YEAR), ...nextDepartures].filter((d) => {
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

  it('mýto bez objížďky nad cestou zpět: otočí se a vyjede jinou branou, mince ves nedostane', async () => {
    const seed = 1;
    const c = awayCase(seed);
    const w = world(seed);
    const toll = 1_000_000;
    w.caravans.rows = [
      ...quietRows(routeOf(seed, c.plan).filter((x) => key(x) !== key(c.cell))),
      caravanRow(c.cell),
    ];
    tollAt(w, c.cell, toll);
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    // den, kdy karavana na mapu s mýtem vjíždí – otočí se s novým cílem
    // (tempem výprav – předchozí mapy bez vsi po CARAVAN_MAP_MILLI_DAYS)
    const entry = dayAt(c.d.day, c.index, QUIET_MAP);
    await stepCaravans(w.deps, entry);
    const turned = eventsOf(w.inbox, c.d.key, 'caravan-turned');
    expect(turned).toHaveLength(1);
    expect(turned[0]).toMatchObject({
      villageId: `v:${key(c.cell)}`,
      day: entry,
      body: { coins: toll },
    });
    expect(eventsOf(w.inbox, c.d.key, 'toll-paid')).toEqual([]);
    const caravan = w.caravans.caravans.get(c.d.key)!;
    expect(caravan.fromGate).toBe(c.d.fromGate);
    expect(caravan.toGate).toBe(c.gate);
    expect(caravan.toGate).not.toBe(c.d.toGate);
    expect(routeOf(seed, caravan.plan).some((x) => key(x) === key(c.cell))).toBe(false);
    // vyjede tou branou: konec cesty uvnitř je přechod nové výstupní brány (nebo za hranicí k ní)
    const exit = caravanGraph(seed).gates[c.gate]!;
    const last = caravan.plan.legs[caravan.plan.legs.length - 1]!;
    if (last.kind === 'outside') expect(last.toGate).toBe(c.gate);
    else expect(routeOf(seed, caravan.plan).at(-1)).toEqual(exit.edge.path[exit.crossingIndex]);
    // nová cesta k jiné bráně: nejdéle ≈ 2 300 dní tempem výprav
    await stepCaravans(w.deps, entry + 2300);
    expect(w.caravans.caravans.has(c.d.key)).toBe(false);
    expect(eventsOf(w.inbox, c.d.key, 'toll-paid')).toEqual([]);
    expect(w.caravans.tolls.get(key(c.cell))).toBe(toll);
  });

  it('mýto bez objížďky pod cestou zpět: zaplatí a jede k cílové bráně', async () => {
    const seed = 1;
    const c = awayCase(seed, true);
    const view = bareView(seed);
    const stop = middleStops(seed, c.plan).find((s) => key(s.cell) === key(c.cell))!;
    let toll = 1;
    while (decideAtToll(view, stop.at, c.d.toGate, toll + 1).pay) toll++;
    const w = world(seed);
    w.caravans.rows = [
      ...quietRows(routeOf(seed, c.plan).filter((x) => key(x) !== key(c.cell))),
      caravanRow(c.cell),
    ];
    tollAt(w, c.cell, toll);
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    // tempem výprav – předchozí mapy bez vsi po CARAVAN_MAP_MILLI_DAYS
    await stepCaravans(w.deps, dayAt(c.d.day, c.index, QUIET_MAP));
    expect(eventsOf(w.inbox, c.d.key, 'caravan-turned')).toEqual([]);
    expect(eventsOf(w.inbox, c.d.key, 'toll-paid')).toHaveLength(1);
    expect(w.caravans.caravans.get(c.d.key)!.toGate).toBe(c.d.toGate);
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
    w.caravans.rows = [caravanRow(crossing)];
    tollAt(w, crossing, 1_000_000);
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
        // tempem výprav – každá mapa s vsí: CARAVAN_MAP_MILLI_DAYS + den ve vsi
        const day = dayAt(d.day, index, STOP_MAP);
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

/**
 * Dny příjezdů na mapy cesty s brodem: před brodem tempem výprav, po čekání karavana vjede na mapu
 * brodu celý den (`openFrom`), zastaví a pokračuje tempem výprav (CARAVAN_MAP_MILLI_DAYS + den ve vsi).
 */
const ford = (c: FordCase, wait: number, maps: number): number[] =>
  Array.from({ length: maps }, (_, i) =>
    i < c.index
      ? dayAt(c.d.day, i, STOP_MAP)
      : dayAt(dayAt(c.d.day, c.index, STOP_MAP) + wait, i - c.index, STOP_MAP),
  );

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
    const flooded = dayAt(c.d.day, c.index, STOP_MAP);
    const wait = fordsOpenFrom(c.weatherSeed, flooded) - flooded;
    await stepCaravans(w.deps, dayAt(c.d.day, route.length, STOP_MAP) + wait + 10);
    expect(wait).toBe(FLOOD.standDays);
    const arrivals = eventsOf(w.inbox, c.d.key, 'merchants-arrive');
    expect(arrivals.map((e) => villageCell(e.villageId))).toEqual(route.map(key));
    expect(arrivals.map((e) => e.day)).toEqual(ford(c, wait, route.length));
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
    const flooded = dayAt(c.d.day, c.index, STOP_MAP);
    const wait = fordsOpenFrom(c.weatherSeed, flooded) - flooded;
    await stepCaravans(w.deps, flooded - 1);
    expect(w.lookups).not.toContain(key(c.cell));
    for (let day = flooded; day < flooded + wait + 3; day++) {
      const before = w.lookups.filter((k) => k === key(c.cell)).length;
      await stepCaravans(w.deps, day);
      const after = w.lookups.filter((k) => k === key(c.cell)).length;
      if (!fordsClosedOn(c.weatherSeed, day)) expect(after).toBe(before);
    }
    await stepCaravans(w.deps, dayAt(c.d.day, route.length, STOP_MAP) + wait + 10);
    expect(w.lookups.filter((k) => k === key(c.cell))).toHaveLength(1);
    const arrivals = eventsOf(w.inbox, c.d.key, 'merchants-arrive');
    expect(arrivals.map((e) => e.day)).toEqual(ford(c, wait, route.length));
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
  const stops = new Map(
    [...cells.values()].map((x) => [key(x), caravanRow(x, { milliDays: 700 })]),
  );
  w.caravans.rows = [...stops.values(), caravanRow(c.cell)];
  tollAt(w, c.cell, c.turnAt);
  w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
  // tempem výprav – mapa trvá podle nejrychlejší vsi (CARAVAN_MAP_MILLI_DAYS bez vsi) a ve vsi se
  // zastaví na den navíc; příjezd k mýtu = součet dob map před ním (přejezd v zimě sněhem)
  const route = routeOf(seed, c.plan);
  const at = route.findIndex((x) => key(x) === key(c.cell));
  let t = c.d.day * 1000;
  for (const x of route.slice(0, at)) {
    const row = stops.get(key(x));
    const stay = row && caravanMapStops(row).length > 0 ? CARAVAN_STOP_MILLI_DAYS : 0;
    t += stay + mapMilliDaysAt(row ? caravanMapMilliDays(row) : CARAVAN_MAP_MILLI_DAYS, t);
  }
  return { ...w, t0: Math.floor(t / 1000) - 15 };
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

/** Úložiště zpráv, které počítá dávky `merge` po rodech. */
class CountingReports extends InMemoryWorldReports {
  readonly merges: { houseId: string; count: number }[] = [];

  override async merge(houseId: string, reports: readonly CellReport[]): Promise<void> {
    this.merges.push({ houseId, count: reports.length });
    await super.merge(houseId, reports);
  }
}

/** Záznam adresáře rodu `houseId` s hlavou rodu Bořivojem ve vsi `villageId`. */
function lordEntry(houseId: string, villageId: string): DirectoryEntry {
  return {
    house: { id: houseId, lord: { villageId, personId: 7 } },
    seat: { x: 0, y: 0 },
    digests: [
      {
        id: villageId,
        settlementId: 's',
        name: 'Hrušov',
        version: 1,
        digest: { publicLineMen: [{ id: 7, name: 'Bořivoj', bornDay: -9000 }] },
      },
    ],
  } as unknown as DirectoryEntry;
}

/**
 * Svět se zprávami rodů: vsi z řádků sídel (`rows`) dostanou rod podle `houseOf` (undefined – bez
 * rodu), snímky z týchž řádků; adresář zná jen rody z `lords`.
 */
function withReports<W extends World>(
  w: W,
  houseOf: (villageId: string, i: number) => string | undefined,
  lords: readonly DirectoryEntry[] = [],
): W & { reports: CountingReports } {
  const reports = new CountingReports();
  let i = 0;
  for (const row of w.caravans.rows) {
    const villages = row.villages.map((v) => ({ id: v.id, name: v.id, asleep: v.asleep }));
    let rowHouse: string | null = null;
    for (const v of row.villages) {
      const houseId = houseOf(v.id, i++);
      if (houseId === undefined) continue;
      rowHouse ??= houseId;
      if (!v.asleep) reports.villageHouses.set(v.id, houseId);
    }
    if (villages.length > 0)
      reports.settlements.push({ cell: row.cell, houseId: rowHouse, villages });
  }
  const worldDirectory = {
    entriesOf: (ids: string[]): Promise<DirectoryEntry[]> =>
      Promise.resolve(lords.filter((e) => ids.includes(e.house.id))),
  };
  return { ...w, reports, deps: { ...w.deps, worldReports: reports, worldDirectory } };
}

/** Zprávy všech rodů jako seřazený seznam `[rod, zprávy]`. */
async function allReports(reports: InMemoryWorldReports): Promise<[string, CellReport[]][]> {
  const houses = [...reports.reports.keys()].sort();
  return Promise.all(
    houses.map(async (h) => [h, await reports.ofHouse(h)] as [string, CellReport[]]),
  );
}

describe('stepCaravans – vyprávění kupců (popis světa, Úloha 7)', () => {
  /** První karavana roku a ves uprostřed její cesty; ostatní mapy cesty bez vsí a bez povodní. */
  function talesCase(seed: number): {
    w: World;
    d: CaravanDeparture;
    route: GridCell[];
    at: number;
  } {
    const d = caravanDepartures(seed, YEAR)[0]!;
    const route = routeOf(seed, barePlan(seed, d));
    // tempem výprav míjí cesty karavan jiné mapy v jiné dny – vezmeme mapu uprostřed cesty, na kterou
    // žádná jiná karavana roku nedorazí dřív (nebo ve stejný den) než ta první
    const others = caravanDepartures(seed, YEAR)
      .slice(1)
      .map((o) => ({ o, cells: routeOf(seed, barePlan(seed, o)).map(key) }));
    const sooner = (i: number): boolean =>
      others.some(({ o, cells }) => {
        const j = cells.indexOf(key(route[i]!));
        return j >= 0 && dayAt(o.day, j, QUIET_MAP) <= dayAt(d.day, i, QUIET_MAP);
      });
    const mid = Math.floor(route.length / 2);
    const at = Array.from(
      { length: route.length },
      (_, k) => mid + (k % 2 ? -1 : 1) * Math.ceil(k / 2),
    )
      .filter((i) => i >= 3 && i < route.length - 1)
      .find((i) => !sooner(i))!;
    const w = world(seed);
    w.caravans.rows = route.map((x, i) =>
      i === at ? caravanRow(x) : caravanRow(x, { village: false }),
    );
    w.caravans.worldRow = { day: d.day - 1, startedDay: d.day - 1 };
    return { w, d, route, at };
  }

  it('zastávka zapíše rodu vsi zprávy o mapách, kterými karavana prošla – kam jede, ne', async () => {
    const seed = 1;
    const c = talesCase(seed);
    const village = `v:${key(c.route[c.at]!)}`;
    const w = withReports(c.w, () => 'h1', [lordEntry('h1', village)]);
    // tempem výprav – předchozí mapy bez vsi po CARAVAN_MAP_MILLI_DAYS
    const arrival = dayAt(c.d.day, c.at, QUIET_MAP);
    await stepCaravans(w.deps, arrival - 1);
    expect(await w.reports.ofHouse('h1')).toEqual([]);
    const result = await stepCaravans(w.deps, arrival);
    expect(eventsOf(w.inbox, c.d.key, 'merchants-arrive').map((e) => e.day)).toEqual([arrival]);
    expect(w.inbox.events.filter((e) => e.body.kind === 'merchants-arrive')).toHaveLength(1);
    const reports = await w.reports.ofHouse('h1');
    // Martin 5. 12. 2026: „Ať vypráví o všem, čím prošli“ – od vstupní brány po mapu zastávky
    const inside = c.route.slice(0, c.at + 1).filter((x) => insideWorld(seed, x));
    expect(reports.map((r) => key(r.cell)).sort()).toEqual([...new Set(inside.map(key))].sort());
    expect(result.reports).toBe(reports.length);
    expect(reports.every((r) => r.day === arrival && r.source === 'merchants')).toBe(true);
    // cesta před zastávkou ano, za ní ne
    for (const x of [c.route[0]!, c.route[c.at - 1]!]) {
      expect(reports.some((r) => key(r.cell) === key(x))).toBe(true);
    }
    for (const x of [c.route[c.at + 1]!, c.route.at(-1)!]) {
      expect(reports.some((r) => key(r.cell) === key(x))).toBe(false);
    }
    // ves na mapě zastávky se snímkem toho dne, ostatní mapy cesty nikdo
    const home = reports.find((r) => key(r.cell) === key(c.route[c.at]!))!;
    expect(home.settlement).toEqual({
      villages: [{ id: village, name: village, asleep: false }],
      houseId: 'h1',
      lordName: 'Bořivoj',
    });
    expect(reports.filter((r) => r.settlement !== null)).toHaveLength(1);
    expect(w.reports.merges).toEqual([{ houseId: 'h1', count: reports.length }]);
  });

  it('spící ves ani ves bez rodu nic; dvě vsi téhož rodu na mapě – jedna dávka', async () => {
    const seed = 1;
    const c = talesCase(seed);
    const cell = c.route[c.at]!;
    const facts = { milliDays: 1000, fordBridges: false };
    const row = c.w.caravans.rows[c.at]!;
    c.w.caravans.rows[c.at] = {
      ...row,
      villages: [
        { id: 'v:a', asleep: false, caravanFacts: facts },
        { id: 'v:b', asleep: false, caravanFacts: facts },
        { id: 'v:sleep', asleep: true, caravanFacts: facts },
        { id: 'v:alone', asleep: false, caravanFacts: facts },
      ],
    };
    const houses: Record<string, string> = { 'v:a': 'h1', 'v:b': 'h1', 'v:sleep': 'h2' };
    const w = withReports(c.w, (id) => houses[id]);
    // tempem výprav – předchozí mapy bez vsi po CARAVAN_MAP_MILLI_DAYS
    await stepCaravans(w.deps, dayAt(c.d.day, c.at, QUIET_MAP));
    expect(
      w.inbox.events.filter((e) => e.body.kind === 'merchants-arrive').map((e) => e.villageId),
    ).toEqual(['v:a', 'v:b', 'v:alone']);
    expect(w.reports.merges.map((m) => m.houseId)).toEqual(['h1']);
    const reports = await w.reports.ofHouse('h1');
    expect(new Set(reports.map((r) => key(r.cell))).size).toBe(reports.length);
    expect(reports.find((r) => key(r.cell) === key(cell))?.settlement?.villages).toHaveLength(4);
    expect(await w.reports.ofHouse('h2')).toEqual([]);
  });

  it('karavana otočená na bráně vypráví jen o cestě od otočení a nic za hranicí', async () => {
    const seed = 2;
    const graph = caravanGraph(seed);
    const d = caravanDepartures(seed, YEAR).find((x) => {
      const g = graph.gates[x.fromGate]!;
      return g.crossingIndex !== g.innerIndex;
    })!;
    const gate = graph.gates[d.fromGate]!;
    const w0 = world(seed);
    w0.caravans.rows = [caravanRow(gate.edge.path[gate.crossingIndex]!)];
    tollAt(w0, gate.edge.path[gate.crossingIndex]!, 1_000_000);
    w0.caravans.worldRow = { day: d.day - 1, startedDay: d.day - 1 };
    await stepCaravans(w0.deps, d.day);
    const plan = w0.caravans.caravans.get(d.key)!.plan;
    expect(plan.legs.some((l) => l.kind === 'outside')).toBe(true);
    const route = routeOf(seed, plan);
    // ves na desáté mapě nové cesty
    const cell = route[10]!;
    w0.caravans.rows.push(caravanRow(cell));
    const w = withReports(w0, () => 'h1');
    const arrival = eventsOf(w.inbox, d.key, 'merchants-arrive');
    expect(arrival).toEqual([]);
    // tempem výprav – cesta za hranicí (mapsToNext map po CARAVAN_MAP_MILLI_DAYS) a deset map
    // do vsi, mapy bez vsi po CARAVAN_MAP_MILLI_DAYS
    const outside = plan.legs.reduce(
      (n, l) => n + (l.kind === 'outside' ? caravanOutsideMaps(seed, l.fromGate, l.toGate)! : 0),
      0,
    );
    const arrivalDay = dayAt(d.day, outside + 10, QUIET_MAP);
    await stepCaravans(w.deps, arrivalDay - 1);
    for (let day = arrivalDay; day <= arrivalDay + 3; day++) {
      await stepCaravans(w.deps, day);
      if (eventsOf(w.inbox, d.key, 'merchants-arrive').length > 0) break;
    }
    const stops = w.inbox.events.filter((e) => e.body.kind === 'merchants-arrive');
    expect(stops.map((e) => 'key' in e.body && e.body.key)).toEqual([d.key]);
    const reports = await w.reports.ofHouse('h1');
    expect(reports.every((r) => insideWorld(seed, r.cell))).toBe(true);
    // jen cesta od otočení po zastávku (route[10]) – kam jede dál, ne
    expect(reports.map((r) => key(r.cell)).sort()).toEqual(
      [
        ...new Set(
          route
            .slice(0, 11)
            .filter((x) => insideWorld(seed, x))
            .map(key),
        ),
      ].sort(),
    );
    // mapa s mýtem, na které se otočila, v nové cestě není
    expect(reports.some((r) => key(r.cell) === key(gate.edge.path[gate.crossingIndex]!))).toBe(
      false,
    );
  });

  it('zápisy do schránek a stav karavan s vyprávěním i bez něj stejné', async () => {
    const plain = busyWorld(2);
    const told = withReports(busyWorld(2), (_, i) => `h${i % 4}`);
    for (const w of [plain, told]) {
      await stepCaravans(w.deps, w.t0);
      for (let day = w.t0 + 1; day <= w.t0 + 30; day++) await stepCaravans(w.deps, day);
    }
    expect(told.reports.merges.length).toBeGreaterThan(0);
    expect(told.inbox.events).toEqual(plain.inbox.events);
    expect(told.caravans.worldRow).toEqual(plain.caravans.worldRow);
    expect([...told.caravans.caravans]).toEqual([...plain.caravans.caravans]);
    expect([...told.caravans.tolls]).toEqual([...plain.caravans.tolls]);
  });

  it('krok po dnech = jeden krok přes 30 dní (tytéž zprávy)', async () => {
    const a = withReports(busyWorld(2), (_, i) => `h${i % 4}`);
    const b = withReports(busyWorld(2), (_, i) => `h${i % 4}`);
    await stepCaravans(a.deps, a.t0);
    await stepCaravans(b.deps, b.t0);
    for (let day = a.t0 + 1; day <= a.t0 + 30; day++) await stepCaravans(a.deps, day);
    await stepCaravans(b.deps, b.t0 + 30);
    const reports = await allReports(a.reports);
    expect(reports.length).toBeGreaterThan(1);
    expect(reports.every(([, list]) => list.every((r) => r.source === 'merchants'))).toBe(true);
    expect(await allReports(b.reports)).toEqual(reports);
  });

  it('krok, který prohraje souběh nebo spadne při uložení, nezapíše nic', async () => {
    const w = withReports(busyWorld(3), (_, i) => `h${i % 4}`);
    await stepCaravans(w.deps, w.t0);
    const stale = { ...w.caravans.worldRow! };
    await stepCaravans(w.deps, w.t0 + 20);
    const saved = w.caravans.worldRow;
    const before = await allReports(w.reports);
    const merges = w.reports.merges.length;
    expect(merges).toBeGreaterThan(0);
    w.caravans.worldRow = stale;
    const world2 = w.caravans.world.bind(w.caravans);
    w.caravans.world = () => {
      const row = world2();
      w.caravans.worldRow = saved;
      return row;
    };
    const result = await stepCaravans(w.deps, w.t0 + 21);
    expect(result.raced).toBe(true);
    expect(result.reports).toBe(0);
    w.caravans.world = world2;
    w.caravans.failSave = true;
    await expect(stepCaravans(w.deps, w.t0 + 40)).rejects.toThrow();
    expect(w.reports.merges).toHaveLength(merges);
    expect(await allReports(w.reports)).toEqual(before);
  });
});

/** Díly zápisů `merchants-arrive` karavany `caravanKey` podle dne (bez dílu null). */
function sharesOf(inbox: CaravanInbox, caravanKey: string): (number | null)[] {
  return eventsOf(inbox, caravanKey, 'merchants-arrive').map((e) =>
    e.body.kind === 'merchants-arrive' ? (e.body.trade?.coins ?? null) : null,
  );
}

/** Sídlo se dvěma vsemi se stezkou kostry (`v:x,y` a `v:x,y:b`) – dvě zastávky na jedné mapě. */
function pairRow(cell: GridCell): ReturnType<typeof caravanRow> {
  const row = caravanRow(cell);
  const [first] = row.villages;
  return { ...row, villages: [first!, { ...first!, id: `${first!.id}:b` }] };
}

describe('stepCaravans – měšec karavany (plán kupecké ekonomiky – Úloha 2b)', () => {
  const seed = 1;
  const d = caravanDepartures(seed, YEAR)[0]!;
  const route = routeOf(seed, barePlan(seed, d));

  it('dvě vsi na mapě, 10 zastávek před karavanou – díly 335 a 335', async () => {
    const w = world(seed);
    // dvě vsi na první mapě cesty, po jedné na dalších 8 mapách
    w.caravans.rows = [pairRow(route[0]!), ...route.slice(1, 9).map((c) => caravanRow(c))];
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, d.day);
    expect(sharesOf(w.inbox, d.key)).toEqual([335, 335]);
    const c = w.caravans.caravans.get(d.key)!;
    expect(c.purse).toBe(caravanPurse() - 2 * 335);
    // měšec 3 350 (kožešiny podle práce, 16. 12. 2026): díl ⌊3 350 ÷ 10⌋ = 335, zbude 3 350 − 670
    expect(c.purse).toBe(2_680);
    const v = `v:${key(route[0]!)}`;
    // díl nosnosti – volná nosnost ÷ zastávky před karavanou (3 400 ÷ 10, pak 3 060 ÷ 9)
    expect(c.handed).toEqual([
      { villageId: v, day: d.day, coins: 335, capacityKg: 340 },
      { villageId: `${v}:b`, day: d.day, coins: 335, capacityKg: 340 },
    ]);
  });

  /** Vsi na mapách 0 a 2 cesty; po první zastávce ves 0 vyúčtuje (`ledger`), nebo spí. */
  async function twoStops(ledger: boolean): Promise<World> {
    const w = world(seed);
    w.caravans.rows = [caravanRow(route[0]!), caravanRow(route[2]!)];
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, d.day);
    if (ledger) {
      w.caravans.rows[0] = caravanRow(route[0]!, {
        ledger: [
          {
            key: d.key,
            day: d.day + 1,
            coins: 1_000,
            bought: { honey: 20 },
            paid: { honey: 3 },
            cargo: {},
          },
        ],
      });
    }
    await stepCaravans(w.deps, d.day + 60);
    return w;
  }

  it('ves bez vyúčtování (spí) – díl se nepočítá do mincí v ruce, poslední zastávka dostane zbytek', async () => {
    const asleep = await twoStops(false);
    const half = caravanPurse() / 2;
    expect(sharesOf(asleep.inbox, d.key)).toEqual([half, half]);
    const c = asleep.caravans.caravans.get(d.key)!;
    expect(c.purse).toBe(0);
    expect(c.handed?.map((h) => h.coins)).toEqual([half, half]);
    // díl nosnosti spící vsi zůstává zabraný – poslední zastávka dostane zbytek
    expect(c.handed?.map((h) => h.capacityKg)).toEqual([1_700, 1_700]);
  });

  it('vyúčtování vrátí mince a zboží jednou – další díl z většího měšce', async () => {
    const w = await twoStops(true);
    const half = caravanPurse() / 2;
    expect(sharesOf(w.inbox, d.key)).toEqual([half, half + 1_000]);
    const c = w.caravans.caravans.get(d.key)!;
    expect(c.purse).toBe(0);
    // med z vyúčtování (20 kg za 3 mince) jde na prodej do další vsi s nákupní cenou
    expect(c.cargo).toEqual({});
    expect(c.costs).toEqual({ honey: 3 / 20 });
    const handed = {
      villageId: `v:${key(route[2]!)}`,
      day: expect.any(Number) as number,
      coins: half + 1_000,
      cargo: { honey: 20 },
      capacityKg: CARAVANS.loadKg - 20,
    };
    expect(c.handed).toEqual([handed]);
    const posts = eventsOf(w.inbox, d.key, 'merchants-arrive');
    expect(posts.at(-1)?.body).toMatchObject({
      trade: {
        coins: half + 1_000,
        cargo: { honey: 20 },
        costs: { honey: 3 / 20 },
        capacityKg: CARAVANS.loadKg - 20,
      },
    });
    // další krok s týmž souhrnem nic nevrátí podruhé
    await stepCaravans(w.deps, d.day + 61);
    const again = w.caravans.caravans.get(d.key)!;
    expect(again.purse).toBe(0);
    expect(again.cargo).toEqual({});
    expect(again.handed).toEqual([handed]);
  });

  it('náklad mezi dvě vsi mapy a díl nosnosti = volná nosnost ÷ zastávky (Úloha 3b)', async () => {
    const w = world(seed);
    w.caravans.rows = quietRows(route);
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, d.day);
    // karavana je na první mapě (bez vsi) a veze 400 kg medu a 5 kožešin
    const c0 = w.caravans.caravans.get(d.key)!;
    c0.cargo = { honey: 400, furs: 5, slaves: 2 };
    c0.costs = { honey: 0.2, furs: 1 };
    const after = route.slice(2, 10);
    w.caravans.rows = [
      caravanRow(route[0]!, { village: false }),
      pairRow(route[1]!),
      ...after.map((c) => caravanRow(c)),
    ];
    await stepCaravans(w.deps, dayAt(d.day, 1, QUIET_MAP) + 2);
    const stops = 2 + after.length;
    const posts = eventsOf(w.inbox, d.key, 'merchants-arrive');
    expect(posts).toHaveLength(2);
    const trades = posts.map((e) => (e.body.kind === 'merchants-arrive' ? e.body.trade : null));
    expect(trades[0]).toMatchObject({
      cargo: { honey: 200, furs: 3 },
      costs: { honey: 0.2, furs: 1 },
    });
    expect(trades[1]).toMatchObject({ cargo: { honey: 200, furs: 2 } });
    // volná nosnost (3 400 + 2 otroci po 25 kg − 400 kg medu − 5 kožešin po 0,2 kg) ÷ zastávky; předaný
    // náklad nosnost drží dál
    const free = CARAVANS.loadKg + 2 * CARAVANS.slaveCarryKg - 401;
    expect(trades[0]!.capacityKg).toBeCloseTo(free / stops, 9);
    expect(trades[1]!.capacityKg).toBeCloseTo(free / stops, 9);
    const c = w.caravans.caravans.get(d.key)!;
    // otroci se nepředávají – zůstanou karavaně
    expect(c.cargo).toEqual({ slaves: 2 });
    expect(freeLoadKg(c)).toBeCloseTo(free - (2 * free) / stops, 9);
  });

  it('karavana se 4 otroky pošle jedlíky 12 a nosnost o 100 kg větší; bez otroků zápis jedlíky nenese (Úloha 4)', async () => {
    const w = world(seed);
    w.caravans.rows = quietRows(route);
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, d.day);
    w.caravans.caravans.get(d.key)!.cargo = { slaves: 4 };
    const after = route.slice(2, 10);
    w.caravans.rows = [
      caravanRow(route[0]!, { village: false }),
      pairRow(route[1]!),
      ...after.map((c) => caravanRow(c)),
    ];
    await stepCaravans(w.deps, dayAt(d.day, 1, QUIET_MAP) + 2);
    const posts = eventsOf(w.inbox, d.key, 'merchants-arrive');
    expect(posts).toHaveLength(2);
    const stops = 2 + after.length;
    for (const e of posts) {
      const trade = e.body.kind === 'merchants-arrive' ? e.body.trade : undefined;
      // otroci se vsím nepředávají – kupci je jen živí
      expect(trade).toMatchObject({ eaters: CARAVANS.people + 4 });
      expect(trade?.eaters).toBe(12);
      expect(trade).not.toHaveProperty('cargo');
    }
    const first = posts[0]!.body.kind === 'merchants-arrive' ? posts[0]!.body.trade : undefined;
    expect(first?.capacityKg).toBeCloseTo((CARAVANS.loadKg + 100) / stops, 9);
    expect(w.caravans.caravans.get(d.key)!.cargo).toEqual({ slaves: 4 });

    // bez otroků – zápis bez `eaters` (chybí = lidé karavany)
    const bare = world(seed);
    bare.caravans.rows = [pairRow(route[0]!)];
    bare.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(bare.deps, d.day);
    const plain = eventsOf(bare.inbox, d.key, 'merchants-arrive');
    expect(plain.length).toBeGreaterThan(0);
    for (const e of plain) {
      expect(e.body.kind === 'merchants-arrive' ? e.body.trade : null).not.toHaveProperty('eaters');
    }
  });

  it('prázdný měšec – kupci přijedou s dílem 0, nic nedělí nulou', async () => {
    const w = world(seed);
    w.caravans.rows = [caravanRow(route[0]!), caravanRow(route[2]!)];
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, d.day);
    w.caravans.caravans.get(d.key)!.purse = 0;
    await stepCaravans(w.deps, d.day + 60);
    expect(sharesOf(w.inbox, d.key)).toEqual([caravanPurse() / 2, 0]);
    expect(w.caravans.caravans.get(d.key)!.purse).toBe(0);
  });

  it('karavana bez měšce (vjela před změnou) dostane při prvním kroku plný měšec', async () => {
    const w = world(seed);
    w.caravans.rows = quietRows(route);
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, d.day);
    const stored = w.caravans.caravans.get(d.key)!;
    expect(stored.purse).toBe(caravanPurse());
    delete stored.purse;
    delete stored.cargo;
    await stepCaravans(w.deps, d.day + 1);
    const c = w.caravans.caravans.get(d.key)!;
    expect(c.purse).toBe(caravanPurse());
    expect(c.cargo).toEqual({});
  });

  it('mýto platí z měšce; s měšcem pod mýtem se otočí', async () => {
    const c = tollCase(seed);
    const at = routeOf(seed, c.plan).findIndex((x) => key(x) === key(c.cell));
    expect(at).toBeGreaterThan(0);
    const toll = Math.min(15, c.turnAt - 1);
    expect(toll).toBeGreaterThan(5);
    const run = async (purse: number | null): Promise<World> => {
      const w = world(seed);
      // mapa s mýtem bez vsi – karavana nikde nezastaví, měšec mění jen mýto
      w.caravans.rows = quietRows(routeOf(seed, c.plan));
      tollAt(w, c.cell, toll);
      w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
      await stepCaravans(w.deps, c.d.day);
      if (purse !== null) w.caravans.caravans.get(c.d.key)!.purse = purse;
      await stepCaravans(w.deps, dayAt(c.d.day, at, QUIET_MAP) + 1);
      return w;
    };
    const full = await run(null);
    expect(eventsOf(full.inbox, c.d.key, 'toll-paid')).toHaveLength(1);
    expect(full.caravans.caravans.get(c.d.key)!.purse).toBe(caravanPurse() - toll);
    const poor = await run(5);
    expect(eventsOf(poor.inbox, c.d.key, 'toll-paid')).toEqual([]);
    const turned = eventsOf(poor.inbox, c.d.key, 'caravan-turned');
    expect(turned).toHaveLength(1);
    expect(turned[0]).toMatchObject({ body: { coins: toll } });
    expect(poor.caravans.caravans.get(c.d.key)!.purse).toBe(5);
  });

  /** Měšec karavany – mince v ruce a mince u kupců ve vsích, které ještě nevyúčtovaly. */
  const wholePurse = (c: { purse?: number; handed?: { coins: number }[] }): number =>
    (c.purse ?? 0) + (c.handed ?? []).reduce((n, h) => n + h.coins, 0);

  /** Zápisy karavany `caravanKey` (všech druhů) podle `ref`. */
  const postsOf = (w: World, caravanKey: string): NewVillageEvent[] =>
    w.inbox.events
      .filter((e) => 'key' in e.body && e.body.key === caravanKey)
      .sort((a, b) => a.ref.localeCompare(b.ref));

  /**
   * Ves na mapě těsně před mapou s mýtem je poslední zastávka cesty (plán kupecké ekonomiky – oprava
   * měšce 7. 12. 2026: díl zastávky je jen mez, mýto z celého měšce); `after` – ještě ves na mapě
   * hned za mýtem. `purse` – mince v ruce před zastávkou podle mýta (null = plný měšec); `days` –
   * kroky po dnech (jinak jeden krok až za mýto).
   */
  async function stopThenToll(
    purse: ((toll: number) => number) | null,
    options: { after?: boolean; days?: boolean } = {},
  ): Promise<{ w: World; tc: TollCase; toll: number; stopCell: GridCell; endDay: number }> {
    const tc = tollCase(seed);
    const path = routeOf(seed, tc.plan);
    const at = path.findIndex((x) => key(x) === key(tc.cell));
    expect(at).toBeGreaterThan(1);
    const toll = Math.min(15, tc.turnAt - 1);
    expect(toll).toBeGreaterThan(5);
    const w = world(seed);
    w.caravans.rows = quietRows(path);
    const stopCell = path[at - 1]!;
    w.caravans.rows[at - 1] = caravanRow(stopCell);
    if (options.after) w.caravans.rows[at + 1] = caravanRow(path[at + 1]!);
    tollAt(w, tc.cell, toll);
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, tc.d.day);
    if (purse !== null) w.caravans.caravans.get(tc.d.key)!.purse = purse(toll);
    const endDay = dayAt(tc.d.day, at + 2, STOP_MAP) + 1;
    if (options.days) {
      for (let day = tc.d.day + 1; day <= endDay; day++) await stepCaravans(w.deps, day);
    } else await stepCaravans(w.deps, endDay);
    return { w, tc, toll, stopCell, endDay };
  }

  it('po poslední zastávce zaplatí mýto hned za vsí z mincí u kupců a neotočí se', async () => {
    const { w, tc, toll } = await stopThenToll(null);
    // poslední zastávka dostala celý měšec – jen jako mez útraty
    expect(sharesOf(w.inbox, tc.d.key)).toEqual([caravanPurse()]);
    expect(eventsOf(w.inbox, tc.d.key, 'caravan-turned')).toEqual([]);
    const paid = eventsOf(w.inbox, tc.d.key, 'toll-paid');
    expect(paid).toHaveLength(1);
    expect(paid[0]).toMatchObject({ body: { coins: toll } });
    const c = w.caravans.caravans.get(tc.d.key)!;
    // mýto sáhlo na mince u kupců – v ruce dluh, měšec je o mýto menší
    expect(c.purse).toBe(-toll);
    expect(wholePurse(c)).toBe(caravanPurse() - toll);
  });

  it('otočí se jen, když nemá na mýto z celého měšce', async () => {
    const poor = await stopThenToll((toll) => toll - 1);
    expect(sharesOf(poor.w.inbox, poor.tc.d.key)).toEqual([poor.toll - 1]);
    expect(eventsOf(poor.w.inbox, poor.tc.d.key, 'toll-paid')).toEqual([]);
    expect(eventsOf(poor.w.inbox, poor.tc.d.key, 'caravan-turned')).toHaveLength(1);
    expect(poor.w.caravans.caravans.get(poor.tc.d.key)!.purse).toBe(0);
    // přesně na mýto – zaplatí, i když jsou všechny mince u kupců
    const exact = await stopThenToll((toll) => toll);
    expect(sharesOf(exact.w.inbox, exact.tc.d.key)).toEqual([exact.toll]);
    expect(eventsOf(exact.w.inbox, exact.tc.d.key, 'caravan-turned')).toEqual([]);
    expect(eventsOf(exact.w.inbox, exact.tc.d.key, 'toll-paid')).toHaveLength(1);
    const c = exact.w.caravans.caravans.get(exact.tc.d.key)!;
    expect(c.purse).toBe(-exact.toll);
    expect(wholePurse(c)).toBe(0);
  });

  it('vyúčtování po mýtu odečte jen utracené – utracené a mýto nikdy víc než měšec', async () => {
    const { w, tc, toll, stopCell, endDay } = await stopThenToll(null);
    const [handed] = w.caravans.caravans.get(tc.d.key)!.handed!;
    const index = w.caravans.rows.findIndex((r) => key(r.cell) === key(stopCell));
    // kupci ve vsi utratili 6 mincí za 50 kg medu, zbytek dílu vrátí
    const spent = 6;
    w.caravans.rows[index] = caravanRow(stopCell, {
      ledger: [
        {
          key: tc.d.key,
          day: handed!.day + 1,
          coins: handed!.coins - spent,
          bought: { honey: 50 },
          paid: { honey: spent },
          cargo: {},
        },
      ],
    });
    await stepCaravans(w.deps, endDay + 1);
    const c = w.caravans.caravans.get(tc.d.key)!;
    expect(c.handed).toBeUndefined();
    expect(c.purse).toBe(caravanPurse() - spent - toll);
    expect(c.cargo).toEqual({ honey: 50 });
    // opakovaný krok s týmž souhrnem nic nevrátí podruhé
    await stepCaravans(w.deps, endDay + 2);
    expect(w.caravans.caravans.get(tc.d.key)!.purse).toBe(caravanPurse() - spent - toll);
  });

  it('mýto ze zavázaných mincí zmenší další díl; vcelku = po kouscích', async () => {
    // měšec 2 × mýto − 4: díl mýto − 2, mýto sáhne na 2 mince u kupců – další ves dostane díl 0
    const purse = (toll: number): number => 2 * toll - 4;
    const whole = await stopThenToll(purse, { after: true });
    const { tc, toll } = whole;
    expect(sharesOf(whole.w.inbox, tc.d.key)).toEqual([toll - 2, 0]);
    expect(eventsOf(whole.w.inbox, tc.d.key, 'toll-paid')).toHaveLength(1);
    const c = whole.w.caravans.caravans.get(tc.d.key)!;
    expect(c.purse).toBe(-2);
    expect(c.handed?.map((h) => h.coins)).toEqual([toll - 2, 0]);
    expect(wholePurse(c)).toBe(toll - 4);
    const daily = await stopThenToll(purse, { after: true, days: true });
    expect(daily.w.caravans.caravans.get(tc.d.key)).toEqual(c);
    expect(postsOf(daily.w, tc.d.key)).toEqual(postsOf(whole.w, tc.d.key));
  });

  it('víc vsí a opakovaný krok – díly a mýto dohromady nikdy víc, než karavana měla', async () => {
    const a = busyWorld(2);
    await stepCaravans(a.deps, a.t0);
    a.caravans.failSave = true;
    await expect(stepCaravans(a.deps, a.t0 + 30)).rejects.toThrow();
    a.caravans.failSave = false;
    await stepCaravans(a.deps, a.t0 + 30);
    let handedTotal = 0;
    for (const c of a.caravans.caravans.values()) {
      const handed = (c.handed ?? []).reduce((n, h) => n + h.coins, 0);
      const paid = eventsOf(a.inbox, c.key, 'toll-paid').reduce(
        (n, e) => n + (e.body.kind === 'toll-paid' ? e.body.coins : 0),
        0,
      );
      // zápisy schránky se po pádu zopakovaly se stejným `ref` – díl ve schránce jednou
      const posted = sharesOf(a.inbox, c.key).reduce<number>((n, coins) => n + (coins ?? 0), 0);
      expect(posted, c.key).toBe(handed);
      expect(c.purse! + handed + paid, c.key).toBe(caravanPurse());
      // díly nosnosti a náklad dohromady nikdy víc než nosnost karavany
      expect(freeLoadKg(c), c.key).toBeGreaterThanOrEqual(-1e-9);
      const capacity = (c.handed ?? []).reduce((n, h) => n + (h.capacityKg ?? 0), 0);
      expect(capacity, c.key).toBeLessThanOrEqual(CARAVANS.loadKg + 1e-9);
      handedTotal += handed;
    }
    expect(handedTotal).toBeGreaterThan(0);
  });
});

describe('stepCaravans – zisk zastávek (markets.md – Zisk karavany; Martin 7. 12. 2026: „Pokud si vyhodnotí, že pro ni bude levnější objížďka, ať použije tu“)', () => {
  const SEED = 1;
  const TOLL = 15;

  /** Vyúčtování vsi – kupci karavany tu naposledy naložili med a vosk za 300 mincí. */
  const ledger300 = (): CaravanLedgerEntry[] => [
    {
      key: `caravan:${YEAR - 1}:0`,
      day: START - 30,
      coins: 0,
      bought: { honey: 10, wax: 5 },
      paid: { honey: 200, wax: 100 },
      cargo: {},
      loaded: { honey: 10, wax: 5 },
    },
  ];

  /** Mapa vedle mapy s mýtem na témže spojení – `step` 1 za ní, −1 před ní; uzel to není. */
  function besideToll(
    c: TollCase & { at: Extract<CaravanPoint, { kind: 'trail' }> },
    step: 1 | -1,
  ): GridCell {
    const path = trailPath(SEED, { block: c.at.block, dir: c.at.dir })!;
    const index = c.at.index + (c.at.forward ? step : -step);
    expect(index > 0 && index < path.length - 1).toBe(true);
    return path[index]!;
  }

  /**
   * Karavana s mýtem 15 na mapě cesty (bez zisku se otočí) a vsi `ledgers` na mapách cesty –
   * zápisy karavany do dojezdu za mapu s mýtem.
   */
  async function run(
    c: TollCase,
    ledgers: ReadonlyMap<string, CaravanLedgerEntry[]>,
  ): Promise<World> {
    const w = world(SEED);
    const villages = new Set([key(c.cell), ...ledgers.keys()]);
    w.caravans.rows = [
      ...quietRows(routeOf(SEED, c.plan).filter((x) => !villages.has(key(x)))),
      caravanRow(c.cell),
      ...[...ledgers].map(([k, ledger]) =>
        caravanRow(
          routeOf(SEED, c.plan).find((x) => key(x) === k)!,
          { ledger },
        ),
      ),
    ];
    tollAt(w, c.cell, TOLL);
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    const at = routeOf(SEED, c.plan).findIndex((x) => key(x) === key(c.cell));
    await stepCaravans(w.deps, dayAt(c.d.day, at + 1, STOP_MAP) + 5);
    return w;
  }

  it('mýto 15: bez vyúčtování se otočí, s vsí za mýtem, kde karavany nakoupily za 300 mincí, zaplatí', async () => {
    const c = tollTurnCase(bareView(SEED), caravanDepartures(SEED, YEAR), 2, TOLL);
    expect(c.turnAt).toBeLessThanOrEqual(TOLL);
    const ahead = besideToll(c, 1);
    // bez vyúčtování (ves ještě nenavštívená) – zisk 0, otočí se jako dřív
    const bare = await run(c, new Map([[key(ahead), []]]));
    expect(eventsOf(bare.inbox, c.d.key, 'caravan-turned')).toHaveLength(1);
    expect(eventsOf(bare.inbox, c.d.key, 'toll-paid')).toEqual([]);
    const w = await run(c, new Map([[key(ahead), ledger300()]]));
    expect(eventsOf(w.inbox, c.d.key, 'caravan-turned')).toEqual([]);
    const paid = eventsOf(w.inbox, c.d.key, 'toll-paid');
    expect(paid).toHaveLength(1);
    expect(paid[0]).toMatchObject({ body: { coins: TOLL } });
    expect(eventsOf(w.inbox, c.d.key, 'merchants-arrive').map((e) => e.villageId)).toContain(
      `v:${key(ahead)}`,
    );
  });

  it('ves, kde karavana na této cestě už nakoupila, se v objížďce zpět znovu nepočítá', async () => {
    const c = tollTurnCase(bareView(SEED), caravanDepartures(SEED, YEAR), 2, TOLL);
    const ahead = besideToll(c, 1);
    const behind = besideToll(c, -1);
    const w = await run(
      c,
      new Map([
        [key(behind), ledger300()],
        [key(ahead), ledger300()],
      ]),
    );
    // otočení vede zpět přes ves za karavanou – její zisk už má; cesta dál má zisk vsi za mýtem
    expect(eventsOf(w.inbox, c.d.key, 'merchants-arrive')[0]).toMatchObject({
      villageId: `v:${key(behind)}`,
    });
    expect(eventsOf(w.inbox, c.d.key, 'caravan-turned')).toEqual([]);
    expect(eventsOf(w.inbox, c.d.key, 'toll-paid')).toHaveLength(1);
  });
});

describe('stepCaravans – přeprodej skladného zboží (markets.md – Rozhodnutí plánu kupecké ekonomiky, bod 16)', () => {
  // Martin 7. 12. 2026 k otázce 3: „Ať ho klidně nakoupí. Zrovna železo je skaldné“ – kupci ví
  // o cenách jen to, co kupci zapsali do vyúčtování vsí
  const seed = 1;
  const d = caravanDepartures(seed, YEAR)[0]!;
  const route = routeOf(seed, barePlan(seed, d));
  const IRON = 0.5;

  /** Vyúčtování jiné karavany s cenami dne skladného zboží. */
  const seen = (day: number, prices: CaravanLedgerEntry['prices']): CaravanLedgerEntry => ({
    key: 'caravan:jina:1',
    day,
    coins: 0,
    bought: {},
    paid: {},
    cargo: {},
    ...(prices ? { prices } : {}),
  });

  const firstTrade = (w: World): unknown => {
    const [first] = eventsOf(w.inbox, d.key, 'merchants-arrive');
    return first?.body.kind === 'merchants-arrive' ? first.body.trade : undefined;
  };

  it('zastávka předá nejvyšší známé ceny vsí dál na trase – z jejich posledního vyúčtování', async () => {
    const w = world(seed);
    w.caravans.rows = [
      // vlastní ves zastávky se nepočítá – kupci jsou v ní
      caravanRow(route[0]!, { ledger: [seen(START - 10, { ironBars: 4 * IRON })] }),
      caravanRow(route[2]!, {
        ledger: [
          seen(START - 30, { ironBars: 3 * IRON, tools: 1 }),
          seen(START - 5, { ironBars: 1.2 * IRON }),
        ],
      }),
      caravanRow(route[4]!, { ledger: [seen(START - 20, { ironBars: 1.5 * IRON })] }),
    ];
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, d.day);
    expect(firstTrade(w)).toMatchObject({ resalePrices: { ironBars: 1.5 * IRON } });
    expect((firstTrade(w) as { resalePrices: object }).resalePrices).not.toHaveProperty('tools');
  });

  it('bez cen ve vyúčtování vsí dál – zápis bez známých cen (jako dřív)', async () => {
    const w = world(seed);
    w.caravans.rows = [
      caravanRow(route[0]!),
      caravanRow(route[2]!, { ledger: [seen(START - 5, undefined)] }),
    ];
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, d.day);
    expect(firstTrade(w)).not.toHaveProperty('resalePrices');
  });

  it('železo z vyúčtování jede v nákladu dál – další ves ho dostane s nákupní cenou', async () => {
    const w = world(seed);
    w.caravans.rows = [caravanRow(route[0]!), caravanRow(route[2]!)];
    w.caravans.worldRow = { day: START - 1, startedDay: START - 1 };
    await stepCaravans(w.deps, d.day);
    w.caravans.rows[0] = caravanRow(route[0]!, {
      ledger: [
        {
          key: d.key,
          day: d.day + 1,
          coins: 1_665,
          bought: { ironBars: 30 },
          paid: { ironBars: 15 },
          cargo: {},
          loaded: { ironBars: 30 },
        },
      ],
    });
    await stepCaravans(w.deps, d.day + 60);
    const posts = eventsOf(w.inbox, d.key, 'merchants-arrive');
    expect(posts.at(-1)?.body).toMatchObject({
      trade: { cargo: { ironBars: 30 }, costs: { ironBars: IRON } },
    });
  });
});

describe('stepCaravans – zprávy (news.md – Objevy z ciziny, Pravidla; plán zpráv – Úloha 2)', () => {
  const seed = 1;
  const vineYear = abroadDiscoveryYear(seed, 'vineyard');
  const vine: TidingFact = { kind: 'discovery', discovery: 'vineyard' };
  const hasVine = (facts: readonly TidingFact[] | undefined): boolean =>
    (facts ?? []).some((f) => f.kind === 'discovery' && f.discovery === 'vineyard');
  const tidingsOf = (e: NewVillageEvent | undefined): TidingFact[] | undefined =>
    e?.body.kind === 'merchants-arrive' ? e.body.tidings : undefined;
  /** Fakta podle klíče zprávy (pořadí `carriedTidings` a `mergeTidings`). */
  const byKey = (facts: readonly TidingFact[]): TidingFact[] =>
    [...facts].sort((x, y) => (tidingKey(x) < tidingKey(y) ? -1 : 1));

  /** První karavana roku `year`, její trasa a svět se vsí na každé mapě trasy. */
  function onRoute(year: number): { w: World; d: CaravanDeparture; route: GridCell[] } {
    const w = world(seed);
    const d = caravanDepartures(seed, year)[0]!;
    const route = routeOf(seed, barePlan(seed, d));
    w.caravans.rows = route.map((c) => caravanRow(c));
    w.caravans.worldRow = { day: d.day - 1, startedDay: d.day - 1 };
    return { w, d, route };
  }

  it('karavana vjetá v roce ciziny vinice ji dá vsím na trase, vjetá rok předtím ne', async () => {
    const late = onRoute(vineYear);
    await stepCaravans(late.w.deps, late.d.day + 60);
    const posts = eventsOf(late.w.inbox, late.d.key, 'merchants-arrive');
    expect(posts.length).toBeGreaterThan(2);
    expect(posts.every((e) => hasVine(tidingsOf(e)))).toBe(true);
    // karavana nese všechny novinky ciziny roku vjezdu
    expect(tidingsOf(posts[0])).toEqual(byKey(abroadTidings(seed, late.d.day)));
    const early = onRoute(vineYear - 1);
    await stepCaravans(early.w.deps, early.d.day + 60);
    const before = eventsOf(early.w.inbox, early.d.key, 'merchants-arrive');
    expect(before.length).toBeGreaterThan(2);
    expect(before.some((e) => hasVine(tidingsOf(e)))).toBe(false);
  });

  /** Svět se vsí A (3. mapa trasy) se zprávami `tidings` a vsí B (6. mapa) – zápisy obou. */
  async function passOn(
    a: Parameters<typeof caravanRow>[1],
  ): Promise<{ atA: NewVillageEvent | undefined; atB: NewVillageEvent | undefined }> {
    const { w, d, route } = onRoute(vineYear - 1);
    const [cellA, cellB] = [route[2]!, route[5]!];
    w.caravans.rows = [caravanRow(cellA, a), caravanRow(cellB)];
    await stepCaravans(w.deps, d.day + 60);
    const posts = eventsOf(w.inbox, d.key, 'merchants-arrive');
    return {
      atA: posts.find((e) => e.villageId === `v:${key(cellA)}`),
      atB: posts.find((e) => e.villageId === `v:${key(cellB)}`),
    };
  }

  /** Den zastávky karavany ve vsi A (bez zpráv). */
  async function dayAtA(): Promise<number> {
    const { atA } = await passOn({});
    return atA!.day;
  }

  it('karavana vezme ze vsi A zprávu o přepadení a dá ji ve vsi B – vsi A ji nevrací', async () => {
    const day = await dayAtA();
    const raid: TidingFact = { kind: 'raid', cell: { x: 4, y: 4 }, day: day - 30 };
    const { atA, atB } = await passOn({ tidings: [{ fact: raid, since: day - 20 }] });
    expect(tidingsOf(atA) ?? []).not.toContainEqual(raid);
    expect(tidingsOf(atB)).toContainEqual(raid);
  });

  it('zprávu, kterou ves A zná až po dni zastávky, karavana nevezme; ze dne zastávky ano', async () => {
    const day = await dayAtA();
    const raid: TidingFact = { kind: 'raid', cell: { x: 4, y: 4 }, day: day - 30 };
    const later = await passOn({ tidings: [{ fact: raid, since: day + 1 }] });
    expect(tidingsOf(later.atB) ?? []).not.toContainEqual(raid);
    const same = await passOn({ tidings: [{ fact: raid, since: day }] });
    expect(tidingsOf(same.atB)).toContainEqual(raid);
  });

  it('spící ves ani ves bez souhrnu platné verze nic nedá', async () => {
    const day = await dayAtA();
    const raid: TidingFact = { kind: 'raid', cell: { x: 4, y: 4 }, day: day - 30 };
    const tidings: Tiding[] = [{ fact: raid, since: day - 20 }];
    for (const a of [
      { tidings, asleep: true },
      { tidings, noFacts: true },
    ]) {
      const { atA, atB } = await passOn(a);
      expect(atA).toBeUndefined();
      expect(tidingsOf(atB) ?? []).not.toContainEqual(raid);
    }
  });

  it('krok po dnech = jeden krok přes 30 dní (tytéž zápisy a zprávy karavan)', async () => {
    const withTidings = (w: ReturnType<typeof busyWorld>): ReturnType<typeof busyWorld> => {
      w.caravans.rows = w.caravans.rows.map((r, i) => ({
        ...r,
        villages: r.villages.map((v) => ({
          ...v,
          tidings: [
            { fact: { kind: 'raid', cell: { x: i, y: 1 }, day: w.t0 - i }, since: w.t0 - i + 5 },
          ],
        })),
      }));
      return w;
    };
    const a = withTidings(busyWorld(2));
    const b = withTidings(busyWorld(2));
    const t0 = a.t0;
    await stepCaravans(a.deps, t0);
    await stepCaravans(b.deps, t0);
    for (let day = t0 + 1; day <= t0 + 30; day++) await stepCaravans(a.deps, day);
    await stepCaravans(b.deps, t0 + 30);
    const sorted = (events: NewVillageEvent[]): NewVillageEvent[] =>
      [...events].sort((x, y) => (x.ref < y.ref ? -1 : 1));
    expect(a.inbox.events.some((e) => (tidingsOf(e) ?? []).some((f) => f.kind === 'raid'))).toBe(
      true,
    );
    expect(sorted(a.inbox.events)).toEqual(sorted(b.inbox.events));
    expect([...a.caravans.caravans]).toEqual([...b.caravans.caravans]);
  });

  it('karavana bez zpráv (vjela před změnou) dostane novinky ciziny roku z klíče – jednou', async () => {
    const late = onRoute(vineYear);
    await stepCaravans(late.w.deps, late.d.day + 5);
    const stored = late.w.caravans.caravans.get(late.d.key)!;
    const old: MerchantCaravan = { ...stored };
    delete old.tidings;
    const first = dayIndexOf({ year: vineYear, month: 1, day: 1 });
    const upgraded = withCaravanTidings(old, seed);
    expect(upgraded.tidings).toEqual(
      byKey(abroadTidings(seed, first)).map((fact) => ({ fact, since: first })),
    );
    expect(hasVine(upgraded.tidings!.map((t) => t.fact))).toBe(true);
    expect(old).not.toHaveProperty('tidings');
    expect(withCaravanTidings(upgraded, seed)).toBe(upgraded);
    // uložená karavana bez zpráv – krok ji doplní a dá vinici dál
    late.w.caravans.caravans.set(late.d.key, old);
    await stepCaravans(late.w.deps, late.d.day + 60);
    const posts = eventsOf(late.w.inbox, late.d.key, 'merchants-arrive');
    expect(hasVine(tidingsOf(posts.at(-1)))).toBe(true);
  });

  it('ves, která zprávu podle souhrnu zná, ji v zápisu znovu nedostane – novější mor ano', () => {
    const raid: TidingFact = { kind: 'raid', cell: { x: 1, y: 1 }, day: 90 };
    const sick = (seen: number): TidingFact => ({
      kind: 'plague',
      villageId: 'brod',
      name: 'Brod',
      cell: null,
      seen,
      sick: true,
    });
    const c = {
      key: 'caravan:900:1',
      tidings: [
        { fact: vine, since: 50 },
        { fact: raid, since: 92 },
        { fact: sick(80), since: 85 },
      ],
    } as MerchantCaravan;
    // ves zná vinici (i ode dne po zastávce – je napřed) a starší mor
    const { give, caravan } = caravanAtStop(
      c,
      {
        tidings: [
          { fact: vine, since: 120 },
          { fact: sick(60), since: 61 },
        ],
      },
      100,
    );
    expect(give).toEqual([sick(80), raid]);
    // vinici ze dne po zastávce karavana od vsi nebere – zná ji sama
    expect(caravan.tidings).toEqual(
      c.tidings!.slice().sort((x, y) => (tidingKey(x.fact) < tidingKey(y.fact) ? -1 : 1)),
    );
  });

  it('zastávka: dá, co karavana zná do dne, vezme zprávy vsi do dne (caravanAtStop)', () => {
    const raid: TidingFact = { kind: 'raid', cell: { x: 1, y: 1 }, day: 90 };
    const c = { key: 'caravan:900:1', tidings: [{ fact: vine, since: 50 }] } as MerchantCaravan;
    const { give, caravan } = caravanAtStop(
      c,
      {
        tidings: [
          { fact: raid, since: 95 },
          { fact: { kind: 'raid', cell: { x: 2, y: 2 }, day: 99 }, since: 101 },
        ],
      },
      100,
    );
    expect(give).toEqual([vine]);
    expect(caravan.tidings).toEqual([
      { fact: vine, since: 50 },
      { fact: raid, since: 100 },
    ]);
    expect(c.tidings).toEqual([{ fact: vine, since: 50 }]);
  });
});

describe('stepCaravans – vjezd jen obydleným průsmykem (Martin 11. 12. 2026)', () => {
  const seed = 1;
  const gates = caravanGraph(seed).gates;
  const firstDay = (): { d: CaravanDeparture; day: number } => {
    const d = caravanDepartures(seed, YEAR)[0]!;
    return { d, day: d.day };
  };

  async function enteredVia(rows: ReturnType<typeof caravanRow>[]): Promise<MerchantCaravan> {
    const w = world(seed);
    const { d, day } = firstDay();
    w.caravans.rows = rows;
    w.caravans.worldRow = { day: day - 1, startedDay: day - 1 };
    await stepCaravans(w.deps, day);
    return w.caravans.caravans.get(d.key)!;
  }

  it('bez sídla na bráně vjede vylosovanou branou', async () => {
    const { d } = firstDay();
    const c = await enteredVia([]);
    expect(c.fromGate).toBe(d.fromGate);
    expect(c.toGate).toBe(d.toGate);
  });

  it('se sídlem na jiné bráně vjede branou se sídlem', async () => {
    const { d } = firstDay();
    const other = caravanGraph(seed).gatePairs.find(([a]) => a !== d.fromGate)![0];
    const c = await enteredVia([caravanRow(gates[other]!.gate.cell, { village: false })]);
    expect(c.fromGate).toBe(other);
  });

  it('se sídlem na vylosované vstupní bráně se nic nemění; po zániku sídla zase všechny brány', async () => {
    const { d } = firstDay();
    const same = await enteredVia([caravanRow(gates[d.fromGate]!.gate.cell, { village: false })]);
    expect(same.fromGate).toBe(d.fromGate);
    expect(same.toGate).toBe(d.toGate);
    const gone = await enteredVia([]);
    expect(gone.fromGate).toBe(d.fromGate);
  });
});
