import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../domain/calendar';
import {
  CARAVANS,
  PLAGUE,
  contagionSeed,
  isPlagueCaravan,
  plagueWaveYear,
  type NewVillageEvent,
} from '../../domain/village';
import type { GridCell } from '../../domain/village/people/world-grid';
import {
  caravanDepartures,
  caravanPlanCells,
  CARAVAN_MAP_MILLI_DAYS,
  CARAVAN_STOP_MILLI_DAYS,
  mapMilliDaysAt,
  planCaravanRoute,
  type CaravanDeparture,
  type CaravanPlan,
} from '../../domain/world';
import { caravanView } from '../../domain/world/caravans/__tests__/fixtures';
import type { CaravanDaySave } from '../caravans';
import { CARAVAN_DAY_COINS, stepCaravans, type StepCaravansDeps } from '../step-caravans';
import { CaravanInbox, InMemoryCaravans, caravanRow } from './in-memory-caravans';
import { InMemoryPatrols, testPatrol } from './in-memory-patrols';

// Mor s karavanami (plán nákaz 2026-12-04 – Rozhodnutí plánu 3 a 9, Úloha 6; Martin 4. 12. 2026:
// vlna moru do celého světa zhruba jednou za 100 let, vjede s karavanou): v roce vlny nese čtvrtina
// karavan mor 30 dní od vjezdu, karavana se nakazí ve vsi s morem a kupci si ji pamatují – tržní den
// v ní nedělají, mýto platí; první karavana po konci moru paměť smaže.

const YEAR = 600;
const START = dayIndexOf({ year: YEAR, month: 1, day: 1 });
const key = (c: GridCell): string => `${c.x},${c.y}`;

/**
 * Tisícina vjezdu na mapu `i` cesty vyjeté ve dni `from`, každá předchozí mapa se vsí – den ve vsi
 * a přejezd tempem výprav (markets.md – Tempo výprav, Den ve vsi); přejezd mapy vstoupené v zimě
 * sněhem ÷ 0,75 (travel.md – Pravidla 1, sníh; Martin 7. 12. 2026) – jako step-caravans.test.ts.
 */
const milliAt = (from: number, i: number): number => {
  let t = from * 1000;
  for (let k = 0; k < i; k++)
    t += CARAVAN_STOP_MILLI_DAYS + mapMilliDaysAt(CARAVAN_MAP_MILLI_DAYS, t);
  return t;
};

/** Jídlo kupců při vjezdu v `enter`: den ve vsi a `maps` přejezdů, sněhem podle vjezdu (`foodDays`). */
const foodFrom = (enter: number, maps: number): number => {
  let milli = CARAVAN_STOP_MILLI_DAYS;
  for (let k = 0; k < maps; k++) {
    milli += mapMilliDaysAt(CARAVAN_MAP_MILLI_DAYS, enter + (k === 0 ? 0 : milli));
  }
  return Math.min(CARAVANS.foodDaysMax, Math.max(1, Math.ceil(milli / 1000)));
};

/** První seed světa, jehož seed nákaz má v roce `YEAR` vlnu moru. */
function waveSeed(): number {
  for (let seed = 1; ; seed++) if (plagueWaveYear(contagionSeed(seed), YEAR)) return seed;
}

/** Seed bez vlny v letech `YEAR` – `YEAR + 2` (jako testy kroku karavan). */
const CALM_SEED = 1;

interface World {
  caravans: InMemoryCaravans;
  inbox: CaravanInbox;
  patrols: InMemoryPatrols;
  deps: StepCaravansDeps;
  saves: CaravanDaySave[];
}

function world(seed: number): World {
  const caravans = new InMemoryCaravans();
  const inbox = new CaravanInbox();
  const saves: CaravanDaySave[] = [];
  const save = caravans.saveDay.bind(caravans);
  caravans.saveDay = (s) => {
    saves.push(s);
    return save(s);
  };
  const patrols = new InMemoryPatrols();
  const deps: StepCaravansDeps = {
    caravans,
    inbox,
    patrols,
    worldSeed: seed,
    cellLandscape: () => Promise.resolve(null),
    streamFords: new Map(),
  };
  caravans.worldRow = { day: START - 1, startedDay: START - 1 };
  return { caravans, inbox, patrols, deps, saves };
}

function barePlan(seed: number, d: CaravanDeparture): CaravanPlan {
  const view = caravanView(seed, { dayCoins: CARAVAN_DAY_COINS });
  return planCaravanRoute(view, { kind: 'gate', gate: d.fromGate }, d.toGate)!;
}

const routeOf = (seed: number, d: CaravanDeparture): GridCell[] =>
  caravanPlanCells(seed, barePlan(seed, d));

/** Mapy cest prvních `count` karavan roku – každá se zastávkou (ves se stezkou kostry). */
function routeCells(seed: number, count: number): GridCell[] {
  const cells = new Map<string, GridCell>();
  for (const d of caravanDepartures(seed, YEAR).slice(0, count)) {
    for (const c of routeOf(seed, d)) cells.set(key(c), c);
  }
  return [...cells.values()];
}

const arrivals = (w: World, villageId?: string): NewVillageEvent[] =>
  w.inbox.events
    .filter(
      (e) =>
        e.body.kind === 'merchants-arrive' &&
        (villageId === undefined || e.villageId === villageId),
    )
    .sort((a, b) => a.day - b.day || (a.ref < b.ref ? -1 : 1));

const keyOf = (e: NewVillageEvent): string => ('key' in e.body ? e.body.key : '');
const carries = (e: NewVillageEvent): boolean =>
  e.body.kind === 'merchants-arrive' && e.body.plague === true;

describe('stepCaravans – mor v roce vlny', () => {
  it('čtvrtina karavan ze seedu nese mor 30 dní od vjezdu – zápisy v té době s plague, potom bez', async () => {
    const seed = waveSeed();
    const contagion = contagionSeed(seed);
    const departures = caravanDepartures(seed, YEAR);
    const sick = departures.filter((d) => isPlagueCaravan(contagion, d.key, YEAR));
    expect(sick.length / departures.length).toBeGreaterThan(0.1);
    expect(sick.length / departures.length).toBeLessThan(0.4);
    const w = world(seed);
    w.caravans.rows = routeCells(seed, 40).map((c) => caravanRow(c));
    await stepCaravans(w.deps, START + 60);
    // nakažená karavana nese mor od vjezdu `carryDays` dní
    for (const c of w.caravans.caravans.values()) {
      const d = departures.find((x) => x.key === c.key)!;
      if (sick.includes(d)) expect(c.plagueUntil).toBe(d.day + PLAGUE.carryDays);
      else expect('plagueUntil' in c).toBe(false);
    }
    await stepCaravans(w.deps, START + 500);
    const byKey = new Map(
      [...departures, ...caravanDepartures(seed, YEAR + 1)].map((d) => [d.key, d]),
    );
    const all = arrivals(w);
    expect(all.length).toBeGreaterThan(100);
    for (const e of all) {
      const d = byKey.get(keyOf(e))!;
      const plague =
        isPlagueCaravan(contagion, d.key, dateOfDayIndex(d.day).year) &&
        e.day < d.day + PLAGUE.carryDays;
      expect(carries(e)).toBe(plague);
    }
    // nakažené karavany zastavily i s morem, i po něm
    expect(all.some(carries)).toBe(true);
    expect(all.some((e) => !carries(e) && sick.some((d) => d.key === keyOf(e)))).toBe(true);
    // ve vsích mor nebyl – kupci si nic nepamatují
    expect(w.caravans.plague.size).toBe(0);
  });

  it('krok po dnech = jeden krok přes 40 dní; opakovaný krok ani pád před uložením nic nezdvojí', async () => {
    const seed = waveSeed();
    const make = (): World => {
      const w = world(seed);
      const cells = routeCells(seed, 30);
      w.caravans.rows = cells.map((c, i) => caravanRow(c, { plague: i % 9 === 4 }));
      return w;
    };
    const a = make();
    const b = make();
    const t0 = START + 20;
    await stepCaravans(a.deps, t0);
    await stepCaravans(b.deps, t0);
    for (let day = t0 + 1; day <= t0 + 40; day++) await stepCaravans(a.deps, day);
    b.caravans.failSave = true;
    await expect(stepCaravans(b.deps, t0 + 40)).rejects.toThrow();
    b.caravans.failSave = false;
    await stepCaravans(b.deps, t0 + 40);
    expect((await stepCaravans(b.deps, t0 + 40)).days).toBeNull();
    const sorted = (events: NewVillageEvent[]): NewVillageEvent[] =>
      [...events].sort((x, y) => (x.ref < y.ref ? -1 : 1));
    expect(a.caravans.plague.size).toBeGreaterThan(0);
    expect(a.inbox.events.some(carries)).toBe(true);
    expect(sorted(b.inbox.events)).toEqual(sorted(a.inbox.events));
    expect([...b.caravans.caravans]).toEqual([...a.caravans.caravans]);
    expect([...b.caravans.plague].sort()).toEqual([...a.caravans.plague].sort());
    expect([...b.caravans.tolls]).toEqual([...a.caravans.tolls]);
  });
});

describe('stepCaravans – ves s morem a paměť kupců', () => {
  /** Průjezd karavany mapou X podle plánu bez mýt a povodní – den vjezdu. */
  interface Pass {
    key: string;
    day: number;
  }

  /**
   * Jídlo kupců ve vsi před X (`foodFrom`): přes X až do druhé další vsi (3 přejezdy), a když
   * o moru ve X ještě nevědí, do vsi za X (2 přejezdy).
   */
  interface FoodBeforeX {
    acrossX: number;
    toX: number;
  }

  /**
   * Všechny mapy cest karavan roku jsou zastávky (každá na den); mapa X uprostřed cest, kterou
   * projede nejvíc karavan v různé dny, má ves s morem a mýto `tollCoins` (hlídka vsi, která vidí
   * celou mapu).
   */
  function plagueCase(
    seed: number,
    tollCoins: number,
  ): {
    w: World;
    passes: Pass[];
    food: Map<string, FoodBeforeX>;
    cell: GridCell;
    village: string;
  } {
    const cells = new Map<string, GridCell>();
    const passes = new Map<string, Pass[]>();
    for (const d of caravanDepartures(seed, YEAR)) {
      const route = routeOf(seed, d);
      route.forEach((c, i) => {
        cells.set(key(c), c);
        if (i < 3 || i >= route.length - 3) return;
        const list = passes.get(key(c)) ?? [];
        // tempem výprav – každá předchozí mapa je zastávka: CARAVAN_MAP_MILLI_DAYS + den ve vsi
        list.push({ key: d.key, day: Math.floor(milliAt(d.day, i) / 1000) });
        passes.set(key(c), list);
      });
    }
    const days = (list: readonly Pass[]): number => new Set(list.map((p) => p.day)).size;
    const [x, list] = [...passes].sort(
      (a, b) => days(b[1]) - days(a[1]) || (a[0] < b[0] ? -1 : 1),
    )[0]!;
    expect(days(list)).toBeGreaterThanOrEqual(4);
    const cell = cells.get(x)!;
    // jídlo před X každé karavany přes X do posledního průjezdu – i karavan dalších let
    const food = new Map<string, FoodBeforeX>();
    const lastYear = dateOfDayIndex(Math.max(...list.map((p) => p.day))).year;
    for (let year = YEAR; year <= lastYear; year++) {
      for (const d of caravanDepartures(seed, year)) {
        const i = routeOf(seed, d).findIndex((c) => key(c) === x);
        if (i < 1) continue;
        const enter = milliAt(d.day, i - 1);
        food.set(d.key, { acrossX: foodFrom(enter, 3), toX: foodFrom(enter, 2) });
      }
    }
    const w = world(seed);
    w.caravans.rows = [...cells.values()].map((c) =>
      key(c) === x ? caravanRow(c, { plague: true }) : caravanRow(c),
    );
    const patrol = testPatrol({
      journeyId: 'mýto',
      homeVillageId: `v:${x}`,
      cell: cells.get(x)!,
      feeCoins: tollCoins,
    });
    if (tollCoins > 0) w.patrols.rows.set(patrol.key, JSON.stringify(patrol));
    const sorted = [...list].sort((a, b) => a.day - b.day || (a.key < b.key ? -1 : 1));
    return { w, passes: sorted, food, cell, village: `v:${x}` };
  }

  it('ves s morem nakazí zdravou karavanu, kupci si ji pamatují – další karavany tam tržní den nedělají, ale mýto zaplatí', async () => {
    const { w, passes, food, village } = plagueCase(CALM_SEED, 1);
    await stepCaravans(w.deps, passes.at(-1)!.day + 1);
    const atX = arrivals(w, village);
    // jen první karavana na mapě X udělala tržní den – nakazila se a kupci si ves zapamatovali
    expect(atX).toHaveLength(1);
    const first = atX[0]!;
    expect(keyOf(first)).toBe(passes[0]!.key);
    expect(carries(first)).toBe(false);
    expect(w.caravans.plague).toEqual(new Map([[village, first.day]]));
    // další karavany přes X: mýto ano, tržní den ne
    const atXOther = w.inbox.events.filter(
      (e) => e.villageId === village && e.body.kind !== 'merchants-arrive',
    );
    expect(atXOther.every((e) => e.body.kind === 'toll-paid')).toBe(true);
    const paid = atXOther.filter((e) => keyOf(e) !== keyOf(first));
    expect(paid.length).toBeGreaterThanOrEqual(3);
    // nakažená karavana nese mor dál 30 dní – zápisy za X s plague, potom bez
    const infected = arrivals(w).filter((e) => keyOf(e) === keyOf(first) && e.day > first.day);
    expect(infected.some(carries)).toBe(true);
    for (const e of infected) expect(carries(e)).toBe(e.day < first.day + PLAGUE.carryDays);
    // ostatní mor nenesou a jídlo shánějí přes X až do druhé další vsi (markets.md – Karavana jí,
    // Jídlo na cestu): den ve vsi před X a přejezd mapy před X, mapy X a první vsi za X (tempem
    // výprav CARAVAN_MAP_MILLI_DAYS každá, v zimě sněhem)
    for (const toll of paid) {
      const own = arrivals(w).filter((e) => keyOf(e) === keyOf(toll));
      expect(own.some(carries)).toBe(false);
      const before = own.filter((e) => e.day < toll.day).at(-1)!;
      const expected = food.get(keyOf(toll))!;
      // kdo byl ve vsi před X dřív, než se tam první karavana nakazila, o moru ve X nevěděl – jídlo
      // jen do vsi za X (sníh posunul karavany tak, že jedna dojede k X v týž den jako první)
      expect(before.body.kind === 'merchants-arrive' && before.body.foodDays).toBe(
        before.day < first.day ? expected.toX : expected.acrossX,
      );
    }
    expect(w.inbox.events.some((e) => e.body.kind === 'caravan-turned')).toBe(false);
  });

  it('po konci moru první karavana paměť smaže a zastaví', async () => {
    const { w, passes, village } = plagueCase(CALM_SEED, 0);
    const second = passes[1]!;
    const third = passes.find((p) => p.day > second.day)!;
    await stepCaravans(w.deps, second.day);
    expect(w.caravans.plague.has(village)).toBe(true);
    expect(arrivals(w, village)).toHaveLength(1);
    // mor ve vsi skončil (souhrn bez `plague`)
    w.caravans.rows = w.caravans.rows.map((r) => ({
      ...r,
      villages: r.villages.map((v) => ({ ...v, plague: false })),
    }));
    await stepCaravans(w.deps, third.day);
    const resumed = arrivals(w, village).filter((e) => e.day > second.day);
    expect(resumed.map(keyOf)).toContain(third.key);
    expect(resumed[0]!.day).toBe(third.day);
    expect(w.caravans.plague.size).toBe(0);
    expect(w.saves.at(-1)!.plague.get(village)).toBeNull();
    // karavana, která po konci moru zastavila, se nenakazila
    expect('plagueUntil' in w.caravans.caravans.get(third.key)!).toBe(false);
  });

  it('svět bez roku vlny a bez moru ve vsích – zápisy bez příznaku, karavany bez moru, paměť prázdná', async () => {
    const w = world(CALM_SEED);
    w.caravans.rows = routeCells(CALM_SEED, 40).map((c) => caravanRow(c));
    await stepCaravans(w.deps, START + 30);
    await stepCaravans(w.deps, START + 400);
    const all = arrivals(w);
    expect(all.length).toBeGreaterThan(100);
    // bez příznaku moru – jen díl měšce (`trade`, plán kupecké ekonomiky – Úloha 2b)
    for (const e of all) {
      expect(Object.keys(e.body).sort()).toEqual(['foodDays', 'key', 'kind', 'trade']);
    }
    for (const c of w.caravans.caravans.values()) expect('plagueUntil' in c).toBe(false);
    expect(w.caravans.plague.size).toBe(0);
    expect(w.saves.every((s) => s.plague.size === 0)).toBe(true);
  });
});
