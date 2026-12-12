import { describe, expect, it } from 'vitest';
import { addGate, areaOutline, fortificationArea, fortSegments } from '../../village';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import { applyInboxDay, type NewVillageEvent, type VillageEvent } from '../../village/core/inbox';
import type { Fortification } from '../../village/fortification/types';
import type { TileCell, VillageState } from '../../village/types';
import { alarmOwnGates } from '../alarm';
import { gatesLeftShut, stewardGatesShut } from '../alarm-gates';
import type { AlarmOwner, AlarmVillage } from '../alarm-types';
import type { CampaignMap, CampaignWorld } from '../war-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { journeyAlarmHost } from '../journey-alarm';
import { journeyWrecks, seenWithWrecks } from '../journey-site';
import { journeyOwnGates } from '../journey-carts';
import type { JourneyIntent, JourneyState, PartyPresence } from '../journey-types';
import { marchPath } from '../march';
import { MarchGridMemo, type Pos } from '../march-grid';
import { battleFieldOf } from '../raid';
import type { SeenCell } from '../seen';
import type { GridCell } from '../../village/people/world-grid';
import { gridOf, sameCell, tickContext } from '../tick-context';
import { hoursPerTick, msOfTick } from '../ticks';
import { land, palisade } from './battle-fixtures';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './war-fixtures';

// Správce zavře brány při varování a otevře je po odchodu nepřítele (fortifications.md – Kdo
// zavírá bránu, Martin 12. 12. 2026: „Bránu zavírá hráč nebo správce ve chvíli, kdy usoudí, že
// příchozí mají nepřátelské úmysly“; plán 2026-12-12-gate-control – Úloha 4). Zavření platí ve
// výpravě útočníka hned (překryv), ves ho dostane událostí; lidé vsi (posel, průvod útěku, obránci
// mostu) branou vlastní vsi projdou, cizí skupina ne.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
/** Před branou palisády (jih) a uvnitř u dvorce. */
const OUT: Pos = { x: 810, z: -90 };
const IN: Pos = { x: 795, z: 5 };

/** Palisáda políček x 116–119, y 61–64 (x 780–840 m, z −45–15 m) s branou na jihu. */
function palisadeAt(): Fortification {
  const cells: TileCell[] = [];
  for (let y = 61; y < 65; y++) for (let x = 116; x < 120; x++) cells.push({ x, y });
  const area = fortificationArea(cells, null, { size: 128, cellSizeM: 15 });
  if ('error' in area) throw new Error(area.error);
  const outline = areaOutline(area, 'palisade');
  const gates = addGate(outline, [], { x: 810, z: -45 });
  if (!Array.isArray(gates)) throw new Error(gates.error);
  return {
    id: 1,
    grid: null,
    cells,
    kind: 'palisade',
    segments: fortSegments(outline).map((s) => ({ index: s.index, builtDay: 0, state: 1 })),
    gates,
  };
}

/** Kněžice (rod h2): dvorec uvnitř palisády, vojvoda 1, muž 4, žena a dítě. */
function knezice(fort: Fortification | null = palisadeAt()): VillageState {
  return village(
    [
      { ...kin({ id: 1, age: 35, sex: 'male', spouse: 2 }, SUMMER), line: true },
      kin({ id: 2, age: 30, sex: 'female', spouse: 1 }, SUMMER),
      kin({ id: 3, age: 5, sex: 'male', mother: 2, father: 1 }, SUMMER),
      kin({ id: 4, age: 20, sex: 'male' }, SUMMER),
    ],
    [{ ...dwelling(1), position: { x: 815, z: -10, rotation: 0 } }],
    { lastDay: SUMMER, storesKg: 300, fortifications: fort ? [fort] : [] },
  );
}

const NPC_OWNER: AlarmOwner = { playerId: null, npc: true, houseId: 'h2' };
const PLAYER_OWNER: AlarmOwner = { playerId: 'p2', npc: false, houseId: 'h2', lordId: 1 };

/** Svět: Kněžice na mapě (1,0), hradiště Hradec na (2,0); rod h1 ve válce s h2. */
function worldOf(owner: AlarmOwner = NPC_OWNER, state: VillageState = knezice()): CampaignWorld {
  const villages: Record<string, VillageState> = {
    lhota: village(
      [1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male' }, SUMMER)),
      undefined,
      {
        lastDay: SUMMER,
      },
    ),
    knezice: state,
    hradec: village([kin({ id: 1, age: 40, sex: 'male' }, SUMMER)], [], {
      lastDay: SUMMER,
      fortifications: [palisade(true)],
    }),
  };
  const map: CampaignMap = { landscape: land(), obstacles: null, villageIds: ['knezice'] };
  const hillfort: CampaignMap = { landscape: land(), obstacles: null, villageIds: ['hradec'] };
  return {
    clock,
    landscapeOf: (cell) =>
      cell.x === 1 && cell.y === 0 ? map : cell.x === 2 && cell.y === 0 ? hillfort : MEADOW,
    villageAt: (id) => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    grids: new MarchGridMemo(),
    enemyHouses: new Set(['h2']),
    alarmOf: (id) =>
      id === 'knezice'
        ? owner
        : id === 'lhota'
          ? { playerId: 'p1', npc: false, houseId: 'h1' }
          : { playerId: null, npc: true, houseId: 'h2' },
    villageNameOf: (id) => (id === 'knezice' ? 'Kněžice' : null),
    refugeHostsOf: (id) =>
      id === 'knezice' ? [{ villageId: 'hradec', cell: { x: 2, y: 0 } }] : [],
    domainOf: () => [],
  };
}

/** Výprava `j1` (lidé 1–3 Lhoty, rod h1) stojí na mapě Kněžic 80 m západně od palisády. */
function journey(): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: [1, 2, 3].map((id) => ({
        ref: { villageId: 'lhota', personId: id },
        lord: id === 1,
        strength: 1,
        fight: 50,
        foodKg: 5,
        bornDay: SUMMER - 30 * 365,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  for (const g of s.groups) {
    g.cell = { ...CELL };
    g.pos = { x: 700, z: -15 };
    g.goal = null;
    g.arrived = true;
  }
  return s;
}

/** Po kouscích `every` taktů přes JSON (kontrolní bod) do `toTick`. */
function inChunks(
  start: JourneyState,
  toTick: number,
  every: number,
  w: CampaignWorld,
): { state: JourneyState; events: NewVillageEvent[] } {
  let state = start;
  const events: NewVillageEvent[] = [];
  while (state.tick < toTick && !journeyFinished(state)) {
    const step = stepJourney(state, Math.min(toTick, state.tick + every), [], w);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    state = JSON.parse(JSON.stringify(step.state)) as JourneyState;
  }
  return { state, events };
}

type Runner = (
  start: JourneyState,
  toTick: number,
  every: number,
  w: CampaignWorld,
  intents?: readonly JourneyIntent[],
) => { state: JourneyState; events: NewVillageEvent[] };

/**
 * Jako `computeWithLoads` ve workeru: každé kolo `every` taktů má vlastní svět skupin jiných výprav
 * (`partiesOn` – mapa, na kterou se kolo ptá poprvé, vrátí null a takt čeká; dočtená je prázdná)
 * a po dočtení pokračuje ze stavu, který krok vrátil s `waiting`. Mezi koly kontrolní bod přes JSON.
 */
function workerRounds(
  start: JourneyState,
  toTick: number,
  every: number,
  w: CampaignWorld,
  intents: readonly JourneyIntent[] = [],
): { state: JourneyState; events: NewVillageEvent[] } {
  const key = (c: GridCell): string => `${c.x},${c.y}`;
  let state = start;
  const events: NewVillageEvent[] = [];
  while (state.tick < toTick && !journeyFinished(state)) {
    const known = new Set<string>();
    const asked = new Set<string>();
    const world: CampaignWorld = {
      ...w,
      partiesOn: (cell) => {
        if (known.has(key(cell))) return [];
        asked.add(key(cell));
        return null;
      },
    };
    const target = Math.min(toTick, state.tick + every);
    let round = state;
    for (let load = 0; load < 8; load++) {
      const step = stepJourney(round, target, intents, world);
      events.push(...step.villageEvents);
      round = step.state;
      if (!step.waiting) break;
      expect(asked.size).toBeGreaterThan(0);
      for (const k of asked) known.add(k);
      asked.clear();
    }
    state = JSON.parse(JSON.stringify(round)) as JourneyState;
  }
  return { state, events };
}

/** Události bran Kněžic (hradiště varované poslem rozhoduje o svých branách samo). */
const gateEvents = (events: readonly NewVillageEvent[]): unknown[] =>
  events
    .filter((e) => e.villageId === 'knezice' && e.body.kind === 'steward-gates')
    .map((e) => e.body);

const kneziceAlarm = (s: JourneyState): AlarmVillage | undefined =>
  s.alarm?.villages.find((v) => v.villageId === 'knezice');

const DECIDED = LAUNCH + 40;

describe('správce zavře brány při varování (fortifications.md – Kdo zavírá bránu)', () => {
  it('NPC ves: záznam, událost jednou, výprava hned nevejde, boj začne se zavřenou branou', () => {
    const w = worldOf();
    const run = inChunks(journey(), DECIDED, 40, w);
    const av = kneziceAlarm(run.state)!;
    expect(av.decided).toBe('steward');
    expect(av.gates).toMatchObject({ day: run.state.day, threatDay: run.state.day });
    expect(gateEvents(run.events)).toEqual([{ kind: 'steward-gates', closed: true }]);
    // překryv výpravy útočníka – ves událost ještě nepoužila
    const ctx = tickContext(w);
    ctx.gatesShut = (id, day) => stewardGatesShut(run.state.alarm, id, day);
    const day = run.state.day;
    expect(marchPath(gridOf(CELL, day, ctx, journeyOwnGates(run.state)), OUT, IN)).toBeNull();
    // obránci mostu (výprava rodu vsi) a lidé vsi projdou oba směry
    const own = journeyOwnGates({ houseId: 'h2', home: { ...HOME, villageId: 'knezice' } });
    expect(marchPath(gridOf(CELL, day, ctx, own), OUT, IN)).not.toBeNull();
    expect(marchPath(gridOf(CELL, day, ctx, own), IN, OUT)).not.toBeNull();
    // průvod útěku a posel jdou po mřížce lidí vsi (`alarmOwnGates`)
    const host = journeyAlarmHost(run.state);
    const people = alarmOwnGates(host, 'knezice');
    expect(marchPath(gridOf(CELL, day, ctx, people), IN, OUT)).not.toBeNull();
    const field = battleFieldOf(
      { ...host, target: { villageId: 'knezice', cell: CELL, pos: IN } },
      ctx,
    );
    expect(field.forts[0]!.fort.gates[0]!.closed).toBe('steward');
    // bez překryvu (jiná výprava) brána ve stavu vsi ještě otevřená
    expect(marchPath(gridOf(CELL, day, tickContext(w)), OUT, IN)).not.toBeNull();
    // překryv platí do dne po rozhodnutí
    expect(stewardGatesShut(run.state.alarm, 'knezice', day + 1)).toBe(true);
    expect(stewardGatesShut(run.state.alarm, 'knezice', day + 2)).toBe(false);
  });

  it('scéna vidí zavření správcem hned – vlastník i útočník (journeyWrecks, seenWithWrecks)', () => {
    const run = inChunks(journey(), DECIDED, 40, worldOf());
    const day = run.state.day;
    expect(journeyWrecks(run.state, 'knezice').gatesShut).toBe(true);
    expect(journeyWrecks(run.state, 'lhota').gatesShut).toBeUndefined();
    expect(journeyWrecks({ ...run.state, day: day + 2 }, 'knezice').gatesShut).toBeUndefined();
    // cizí mapa útočníka: brána, jak ji skupina viděla, a zavření vlastní výpravy
    const fort = palisadeAt();
    const seen: SeenCell = {
      villageId: 'knezice',
      trail: [],
      parts: [
        { key: 'fortification:1', pos: IN, day, data: { kind: 'fortification', fort, works: [] } },
      ],
    };
    const shown = seenWithWrecks(seen, journeyWrecks(run.state, 'knezice'));
    const data = shown.parts[0]!.data;
    expect(data.kind === 'fortification' && data.fort.gates[0]!.closed).toBe('steward');
    expect(fort.gates[0]!.closed).toBeUndefined();
    // otevřená správcem – překryv už neplatí
    const opened = structuredClone(run.state);
    kneziceAlarm(opened)!.gates!.opened = true;
    expect(seenWithWrecks(seen, journeyWrecks(opened, 'knezice'))).toBe(seen);
  });

  it('posel správce vyjde zavřenou branou vlastní vsi', () => {
    const run = inChunks(journey(), DECIDED + 30, 40, worldOf());
    const m = run.state.alarm?.messengers?.[0];
    expect(m).toMatchObject({ fromVillageId: 'knezice', toVillageId: 'hradec' });
    const inside = m!.cell.x === 1 && m!.pos.z > -45 && m!.pos.x > 780 && m!.pos.x < 840;
    expect(inside).toBe(false);
  });

  it('hráč u hry – správce o branách nerozhoduje', () => {
    const run = inChunks(journey(), DECIDED, 40, worldOf(PLAYER_OWNER));
    expect(kneziceAlarm(run.state)?.gates).toBeUndefined();
    expect(gateEvents(run.events)).toEqual([]);
  });

  it('ves bez brány, nebo s branou zavřenou hráčem – žádná událost', () => {
    const shut = palisadeAt();
    shut.gates[0]!.closed = 'player';
    for (const state of [knezice(null), knezice(shut)]) {
      const run = inChunks(journey(), DECIDED, 40, worldOf(NPC_OWNER, state));
      expect(kneziceAlarm(run.state)?.decided).toBe('steward');
      expect(kneziceAlarm(run.state)?.gates).toBeUndefined();
      expect(gateEvents(run.events)).toEqual([]);
    }
  });

  it('po kouscích (1 / 40) i přes JSON – stejné události a záznam', () => {
    const w = worldOf();
    const a = inChunks(journey(), DECIDED, 40, w);
    const b = inChunks(journey(), DECIDED, 1, w);
    expect(b.events).toEqual(a.events);
    expect(kneziceAlarm(b.state)?.gates).toEqual(kneziceAlarm(a.state)?.gates);
  });
});

/** Rozhodnutí, pak dny s výpravou na mapě (`stay`) a odchod hloučků z mapy (`leave`). */
function afterLeave(
  leave: { x: number; y: number },
  stayDays: number,
  run: Runner = inChunks,
): {
  state: JourneyState;
  events: NewVillageEvent[];
  decidedDay: number;
} {
  const w = worldOf();
  const first = run(journey(), DECIDED, 40, w);
  const decidedDay = first.state.day;
  const ticksPerDay = Math.ceil(24 / hoursPerTick(clock));
  let state = first.state;
  const events = [...first.events];
  const stay = run(state, state.tick + stayDays * ticksPerDay, 40, w);
  state = stay.state;
  events.push(...stay.events);
  expect(gateEvents(events)).toEqual([{ kind: 'steward-gates', closed: true }]);
  expect(kneziceAlarm(state)?.gates?.threatDay).toBe(state.day);
  for (const g of state.groups) {
    g.cell = { ...leave };
    g.pos = leave.x === HOME.cell.x && leave.y === HOME.cell.y ? { ...HOME.pos } : { x: 0, z: 0 };
  }
  // po odchodu kolo po taktu – ve `workerRounds` padne konec výpravy na první takt kola
  const rest = run(state, state.tick + 3 * ticksPerDay, 1, w);
  events.push(...rest.events);
  return { state: rest.state, events, decidedDay };
}

describe('správce otevře brány den po odchodu nepřítele', () => {
  it('výprava odejde z mapy – otevře jednou v den po odchodu, nepřítel na mapě posouvá den', () => {
    const r = afterLeave({ x: 0, y: 1 }, 2);
    expect(gateEvents(r.events)).toEqual([
      { kind: 'steward-gates', closed: true },
      { kind: 'steward-gates', closed: false },
    ]);
    const g = kneziceAlarm(r.state)!.gates!;
    expect(g.opened).toBe(true);
    expect(g.threatDay).toBeGreaterThan(r.decidedDay);
    const open = r.events.find(
      (e) => e.villageId === 'knezice' && e.body.kind === 'steward-gates' && !e.body.closed,
    )!;
    expect(open.day).toBe(g.threatDay + 1);
    expect(stewardGatesShut(r.state.alarm, 'knezice', g.day)).toBe(false);
  });

  it('výprava skončí doma – otevření se dopíše', () => {
    const r = afterLeave(HOME.cell, 0);
    expect(gateEvents(r.events)).toEqual([
      { kind: 'steward-gates', closed: true },
      { kind: 'steward-gates', closed: false },
    ]);
  });
});

describe('správce otevře brány až po odchodu posledního, kvůli komu je zavřel', () => {
  const ticksPerDay = Math.ceil(24 / hoursPerTick(clock));

  /** Skupina výpravy `j2` jiného rodu na mapě Kněžic; `shutGates` – správce Kněžic kvůli ní zavřel. */
  const stayer = (shutGates?: string[]): PartyPresence => ({
    journeyId: 'j2',
    partyId: 1,
    playerId: 'p3',
    houseId: 'h3',
    villageId: 'hrad',
    fight: null,
    groups: [{ cell: { ...CELL }, pos: { x: 600, z: 250 }, members: [1, 2] }],
    ...(shutGates ? { shutGates } : {}),
  });

  /**
   * Výprava `j1` zavře brány Kněžic, pak odejde na `leave` (Lhota – skončí doma) a `stayDays` dní
   * po odchodu stojí na mapě skupina `other`; pak odejde i ona a běží se ještě 3 dny.
   */
  function bothLeave(
    other: PartyPresence,
    leave: GridCell,
    stayDays: number,
  ): { state: JourneyState; events: NewVillageEvent[]; leftDay: number; endedFirst: boolean } {
    let here = true;
    const w: CampaignWorld = {
      ...worldOf(),
      partiesOn: (cell) => (here && sameCell(cell, CELL) ? [other] : []),
    };
    const first = inChunks(journey(), DECIDED, 40, w);
    const events = [...first.events];
    const state = first.state;
    for (const g of state.groups) {
      g.cell = { ...leave };
      g.pos = sameCell(leave, HOME.cell) ? { ...HOME.pos } : { x: 0, z: 0 };
    }
    const stay = inChunks(state, state.tick + stayDays * ticksPerDay, 1, w);
    events.push(...stay.events);
    const leftDay = stay.state.day;
    const endedFirst = journeyFinished(stay.state);
    here = false;
    const rest = inChunks(stay.state, stay.state.tick + 3 * ticksPerDay, 1, w);
    events.push(...rest.events);
    return { state: rest.state, events, leftDay, endedFirst };
  }

  it('výprava odejde, jiná, kvůli které správce zavřel, zůstane – otevře den po jejím odchodu', () => {
    const r = bothLeave(stayer(['knezice']), { x: 0, y: 1 }, 3);
    expect(gateEvents(r.events)).toEqual([
      { kind: 'steward-gates', closed: true },
      { kind: 'steward-gates', closed: false },
    ]);
    const open = r.events.find(
      (e) => e.villageId === 'knezice' && e.body.kind === 'steward-gates' && !e.body.closed,
    )!;
    expect(open.day).toBe(r.leftDay + 1);
    expect(kneziceAlarm(r.state)!.gates!.threatDay).toBe(r.leftDay);
  });

  it('výprava skončí doma, jiná, kvůli které správce zavřel, zůstane – otevření nechá na ní', () => {
    const r = bothLeave(stayer(['knezice']), HOME.cell, 3);
    expect(r.endedFirst).toBe(true);
    expect(gateEvents(r.events)).toEqual([{ kind: 'steward-gates', closed: true }]);
    expect(kneziceAlarm(r.state)!.gates!.opened).toBeUndefined();
  });

  it('skupina jiného rodu, kvůli které správce nezavřel, otevření nezdrží', () => {
    const r = bothLeave(stayer(), { x: 0, y: 1 }, 3);
    const open = r.events.find(
      (e) => e.villageId === 'knezice' && e.body.kind === 'steward-gates' && !e.body.closed,
    )!;
    expect(open.day).toBeLessThan(r.leftDay);
  });
});

describe('otevření brán na každé cestě konce výpravy – svět jako ve workeru (`workerRounds`)', () => {
  const ticksPerDay = Math.ceil(24 / hoursPerTick(clock));
  const OPEN = { kind: 'steward-gates', closed: false };
  const SHUT = { kind: 'steward-gates', closed: true };

  /** Otevření brán Kněžic a konec výpravy pro Lhotu (`away-ends`) – každé právě jednou. */
  function expectOpenedOnce(r: { state: JourneyState; events: NewVillageEvent[] }): void {
    expect(gateEvents(r.events)).toEqual([SHUT, OPEN]);
    expect(kneziceAlarm(r.state)?.gates?.opened).toBe(true);
    const open = r.events.find(
      (e) => e.villageId === 'knezice' && e.body.kind === 'steward-gates' && !e.body.closed,
    )!;
    expect(open.day).toBeGreaterThan(kneziceAlarm(r.state)!.gates!.threatDay);
  }

  it('výprava odejde z mapy (přechod na jinou mapu) – otevře den po odchodu', () => {
    const r = afterLeave({ x: 0, y: 1 }, 1, workerRounds);
    expect(journeyFinished(r.state)).toBe(false);
    expectOpenedOnce(r);
  });

  it.each([
    ['Domů', { kind: 'home' as const }],
    ['Začít znovu – rod převezme NPC (`all-home`)', { kind: 'all-home' as const, playerId: 'npc' }],
  ])('%s – skupina dojde domů, otevře jednou', (_, body) => {
    const w = worldOf();
    const first = workerRounds(journey(), DECIDED, 40, w);
    const intent: JourneyIntent = { tick: DECIDED + 1, seq: 1, byPlayer: 'p1', body };
    const r = workerRounds(first.state, DECIDED + 20 * ticksPerDay, 1, w, [intent]);
    expect(journeyFinished(r.state)).toBe(true);
    expectOpenedOnce({ state: r.state, events: [...first.events, ...r.events] });
    expect(r.events.filter((e) => e.body.kind === 'away-ends')).toHaveLength(1);
  });

  it('smrt (i zajetí – muž výpravu opustí) na mapě vsi – výprava skončí, otevře jednou', () => {
    const base = worldOf();
    const first = workerRounds(journey(), DECIDED, 40, base);
    const day = first.state.day;
    // lidé výpravy ve své vsi už nejsou – další den padnou (`homeDay`), výprava bez lidí skončí
    const empty = village([kin({ id: 9, age: 30, sex: 'male' }, SUMMER)], undefined, {
      lastDay: SUMMER,
    });
    const w: CampaignWorld = {
      ...base,
      villageAt: (id, d) => (id === 'lhota' && d > day ? empty : base.villageAt(id, d)),
    };
    const r = workerRounds(first.state, DECIDED + 5 * ticksPerDay, 1, w);
    expect(journeyFinished(r.state)).toBe(true);
    expect(r.state.groups.every((g) => g.cell.x === CELL.x && g.cell.y === CELL.y)).toBe(true);
    expectOpenedOnce({ state: r.state, events: [...first.events, ...r.events] });
  });

  it('konec hry (Začít znovu ukončí výpravu bez dopočtu) – `gatesLeftShut`', () => {
    const first = workerRounds(journey(), DECIDED, 40, worldOf());
    const g = kneziceAlarm(first.state)!.gates!;
    expect(gatesLeftShut(first.state, g.threatDay - 5)).toEqual([
      { villageId: 'knezice', day: g.threatDay + 1 },
    ]);
    expect(gatesLeftShut(first.state, g.threatDay + 9)).toEqual([
      { villageId: 'knezice', day: g.threatDay + 9 },
    ]);
    const opened = structuredClone(first.state);
    kneziceAlarm(opened)!.gates!.opened = true;
    expect(gatesLeftShut(opened, g.threatDay)).toEqual([]);
    expect(gatesLeftShut({}, g.threatDay)).toEqual([]);
  });
});

describe('ves použije rozhodnutí správce (`steward-gates`)', () => {
  /** Událost dne `day`. */
  const event = (closed: boolean, seq = 1): VillageEvent => ({
    id: `e${seq}`,
    villageId: 'knezice',
    day: SUMMER + 1,
    seq,
    body: { kind: 'steward-gates', closed },
  });

  /** Palisáda se čtyřmi branami: otevřená, zavřená hráčem, zbořená a na nepostaveném dílu. */
  function gated(): VillageState {
    const fort = palisadeAt();
    const g = fort.gates[0]!;
    const others = fort.segments.filter((x) => x.index !== g.segment).slice(0, 3);
    fort.gates = [
      g,
      { ...g, segment: others[0]!.index, closed: 'player' },
      { ...g, segment: others[1]!.index, demolishedDay: 1 },
      { ...g, segment: others[2]!.index },
    ];
    others[2]!.builtDay = null;
    return knezice(fort);
  }

  it('zavře jen použitelné otevřené, otevře jen zavřené správcem; dvakrát totéž nic nemění', () => {
    const state = gated();
    applyInboxDay(state, SUMMER + 1, [event(true), event(true, 2)]);
    expect(state.fortifications![0]!.gates.map((g) => g.closed ?? null)).toEqual([
      'steward',
      'player',
      null,
      null,
    ]);
    applyInboxDay(state, SUMMER + 1, [event(false), event(false, 2)]);
    expect(state.fortifications![0]!.gates.map((g) => g.closed ?? null)).toEqual([
      null,
      'player',
      null,
      null,
    ]);
  });

  it('brána zavřená správcem ve stavu vsi: lidé vsi projdou oba směry, cizí skupina ne', () => {
    const fort = palisadeAt();
    fort.gates[0]!.closed = 'steward';
    const w = worldOf(NPC_OWNER, knezice(fort));
    const ctx = tickContext(w);
    const people = { houseId: 'h2', villageIds: ['knezice'] };
    expect(marchPath(gridOf(CELL, SUMMER, ctx), OUT, IN)).toBeNull();
    expect(marchPath(gridOf(CELL, SUMMER, ctx, people), OUT, IN)).not.toBeNull();
    expect(marchPath(gridOf(CELL, SUMMER, ctx, people), IN, OUT)).not.toBeNull();
  });
});
