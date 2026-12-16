import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import { dwellingGatePoint } from '../../village/paths/network-grid';
import type { Person, VillageState } from '../../village/types';
import type { CampaignWorld, UnitAdoption } from '../war-types';
import type { TickOut } from '../tick-context';
import {
  applyCaptiveHoused,
  applyCaptiveReconciled,
  applyCaptiveSettled,
  applyCaptivesTaken,
} from '../captives';
import { newJourney, stepJourney } from '../journey';
import { takeCaptives, type TakenPerson } from '../journey-captives';
import { memberKey } from '../journey-homes';
import type {
  CaptiveHome,
  JourneyCommand,
  JourneyGroup,
  JourneyIntent,
  JourneyState,
} from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { CAPTIVES, JOURNEY } from '../rules-war';
import { hoursPerTick, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './war-fixtures';

// Zajatec v domě – útěk a smíření (plán 2026-12-08-captives-forest-herds – Úloha 8; groups.md,
// řádky 40, 41, 50 a 51): zajatec v domě je ponechaný člověk – po 3 dnech vyjde a jde domů sám
// (předání výpravě své vsi); hlídka je obyčejná Stráž bez zvláštního dosahu. Rok ode dne zajetí
// v domě se smíří – jeho ves ho ztratí, ves věznitele ho usadí (pohan otrok, křesťan svobodný).

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const BROD = { villageId: 'brod', name: 'Brod', cell: { x: 1, y: 0 }, pos: { x: 40, z: 40 } };
const BROD_HOME: CaptiveHome = { villageId: 'brod', playerId: 'p2', houseId: 'h2', home: BROD };
const NEAR: Pos = { x: 85, z: 5 };
const HOUSE_AT = { x: 60, z: 5, rotation: 0 };
// dveře = brána obydlí (`dwellingGatePoint` – journey-inside.test.ts)
const GATE = dwellingGatePoint(MEADOW.landscape, { type: 'zemnice', position: HOUSE_AT });
const DOOR: Pos = { x: GATE.x, z: GATE.z };
const DAY = Math.round(24 / hoursPerTick(clock));
const WAIT = Math.round((JOURNEY.waitDays * 24) / hoursPerTick(clock));
const HOUSE = { kind: 'house', villageId: 'lhota', dwellingId: 5 } as const;
/** Stráž – hlídání s blokováním cesty dovnitř (patrols.md – Pravidla 3). */
const GUARD = {
  inward: { blocked: true, feeCoins: 0, ownPass: true },
  outward: { blocked: false, feeCoins: 0, ownPass: true },
};

const man = (id: number): Person => kin({ id, age: 30, sex: 'male' }, SUMMER);
const woman = (id: number): Person => kin({ id, age: 30, sex: 'female' }, SUMMER);

function villages(brod = true): Record<string, VillageState> {
  const house = dwelling(5);
  house.position = { ...HOUSE_AT };
  return {
    // ženy: neozbrojení do domu nevcházejí (Úloha 4 plánu Dobývání budov)
    lhota: village([woman(1), woman(2), woman(3)], [dwelling(1), house]),
    ...(brod ? { brod: village([woman(2), woman(3)]) } : {}),
  };
}

function worldOf(vs: Record<string, VillageState>): CampaignWorld {
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
  };
}

/** Výprava j1 (1, 2, 3 Lhoty) se zajatými ženami Brodu 2 a 3 (2 křesťanka) na místě NEAR. */
function withCaptives(): JourneyState {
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
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  const out: TickOut = { events: [], notices: [] };
  const taken: TakenPerson[] = [{ ...woman(2), faith: 'christian' as const }, woman(3)].map(
    (person) => ({ person, home: BROD_HOME, cell: { ...HOME.cell }, pos: NEAR }),
  );
  takeCaptives(s, taken, 'lhota', s.tick, out);
  return s;
}

const intent = (tick: number, seq: number, body: JourneyCommand): JourneyIntent => ({
  tick,
  seq,
  byPlayer: 'p1',
  body,
});

const insideOf = (s: JourneyState): JourneyGroup[] => s.groups.filter((g) => g.inside);
const groupOf = (s: JourneyState, key: string): JourneyGroup | undefined =>
  s.groups.find((g) => g.id === s.members.find((m) => memberKey(m) === key)?.group);

interface Run {
  state: JourneyState;
  events: NewVillageEvent[];
  adoptions: UnitAdoption[];
}

/** Po taktu přes JSON, dokud platí `going` (nejvýš `max`). */
function run(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  world: CampaignWorld,
  going: (s: JourneyState) => boolean,
  max = 4000,
): Run {
  let current = state;
  const events: NewVillageEvent[] = [];
  const adoptions: UnitAdoption[] = [];
  for (let i = 0; i < max && going(current); i++) {
    const step = stepJourney(current, current.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    adoptions.push(...(step.adoptions ?? []));
    current = JSON.parse(JSON.stringify(step.state)) as JourneyState;
  }
  return { state: current, events, adoptions };
}

const kinds = (events: readonly NewVillageEvent[], kind: string): NewVillageEvent[] =>
  events.filter((e) => e.body.kind === kind);

/** Zajatci vejdou do domu 5 Lhoty, vlastní lidé dojdou ke dveřím. */
function housed(vs = villages()): Run & { world: CampaignWorld; enter: JourneyIntent } {
  const world = worldOf(vs);
  const enter = intent(LAUNCH + 1, 1, { kind: 'enter', target: HOUSE });
  const r = run(withCaptives(), [enter], world, (s) => insideOf(s).length === 0);
  return { ...r, world, enter };
}

describe('Útěk z domu (groups.md, řádky 40 a 51)', () => {
  it('v domě méně než 3 dny – zůstane', () => {
    const { state, world } = housed();
    const r = run(state, [], world, (s) => s.tick < state.tick + WAIT);
    expect(insideOf(r.state)).toHaveLength(1);
    expect(kinds(r.events, 'captive-left')).toEqual([]);
    expect(r.adoptions).toEqual([]);
  });

  it('po 3 dnech v domě odejde: captive-left, předání své výpravě (escapee, Domů) ze dveří', () => {
    const { state, world } = housed();
    const r = run(state, [], world, (s) => s.tick <= state.tick + WAIT);
    expect(insideOf(r.state)).toEqual([]);
    expect(r.state.members.some((m) => m.captive)).toBe(false);
    expect(kinds(r.events, 'captive-left').map((e) => e.body)).toEqual([
      { kind: 'captive-left', prisonerId: 'journey:j1:brod:2' },
      { kind: 'captive-left', prisonerId: 'journey:j1:brod:3' },
    ]);
    expect(r.adoptions).toHaveLength(1);
    const [a] = r.adoptions;
    expect(a).toMatchObject({ playerId: 'p2', villageId: 'brod', tick: r.state.tick });
    expect(a!.body).toMatchObject({ pos: DOOR, then: { kind: 'home' } });
    expect(a!.body.people.map((p) => [p.recruit.ref.personId, p.escapee])).toEqual([
      [2, 'journey:j1:brod:2'],
      [3, 'journey:j1:brod:3'],
    ]);
  });

  it('Stráž u dveří stojí i po 3 dnech (obyčejná hlídka), zajatec se o odchod přesto pokusí', () => {
    const { state, world } = housed();
    const at = run(state, [], world, (s) => !groupOf(s, 'lhota:1')!.arrived).state;
    const own = at.parties.find((p) => p.id === groupOf(at, 'lhota:1')!.party)!;
    own.patrol = GUARD;
    const r = run(at, [], world, (s) => s.tick <= state.tick + WAIT + DAY);
    // hlídka stojí na místě – nečeká a nejde domů
    const guard = r.state.parties.find((p) => p.id === own.id);
    expect(guard?.phase).toBe('out');
    expect(guard?.patrol).toEqual(GUARD);
    // zajatci vyšli a jdou domů – dostihnout je je věc Stráže (boj skupin), ne zvláštního pravidla
    expect(kinds(r.events, 'captive-left')).toHaveLength(2);
    expect(r.adoptions.flatMap((a) => a.body.people)).toHaveLength(2);
  });

  it('celá ves domu odešla (opuštěná ves spí) – zajatec po 3 dnech odejde domů, nezmizí', () => {
    // r2-people-files – nález 3: opuštěná ves není zaniklá (`villageGone`), ale skupina v domě běží
    // dál (`villageAt` vrací uložený stav spící vsi) a nikdo ji nehlídá
    const vs = villages();
    const { state, world } = housed(vs);
    vs.lhota = { ...vs.lhota!, people: [], abandonedDay: vs.lhota!.lastDay };
    const r = run(state, [], world, (s) => s.tick <= state.tick + WAIT);
    expect(insideOf(r.state)).toEqual([]);
    expect(r.state.members.some((m) => m.captive)).toBe(false);
    expect(kinds(r.events, 'captive-left')).toHaveLength(2);
    expect(kinds(r.events, 'captive-reconciled')).toEqual([]);
    expect(r.adoptions.flatMap((a) => a.body.people)).toHaveLength(2);
  });

  it('ves zajatce zanikla – neutíká', () => {
    const { state, world } = housed(villages(false));
    const r = run(state, [], world, (s) => s.tick <= state.tick + WAIT + DAY);
    expect(insideOf(r.state)).toHaveLength(1);
    expect(kinds(r.events, 'captive-left')).toEqual([]);
    expect(r.adoptions).toEqual([]);
  });

  it('vcelku = po taktech přes JSON', () => {
    const { state, world } = housed();
    const until = state.tick + WAIT + 5;
    const whole = stepJourney(state, until, [], world);
    const parts = run(state, [], world, (s) => s.tick < until);
    expect(JSON.parse(JSON.stringify(whole.state))).toEqual(parts.state);
    expect(whole.villageEvents).toEqual(parts.events);
    expect(whole.adoptions).toEqual(parts.adoptions);
  });
});

describe('Smíření (groups.md, řádek 41)', () => {
  /** Zajatci v domě s dnem zajetí tak, aby rok uplynul zítra. */
  function almostYear(): ReturnType<typeof housed> {
    const h = housed();
    for (const m of h.state.members) {
      if (m.captive) m.captive.sinceDay = h.state.day + 1 - CAPTIVES.reconcileDays;
    }
    return h;
  }

  it('rok ode dne zajetí v domě: jeho ves captive-reconciled, ves domu captive-settled; z výpravy zmizí', () => {
    const { state, world } = almostYear();
    const r = run(state, [], world, (s) => s.day <= state.day);
    expect(r.state.members.some((m) => m.captive)).toBe(false);
    expect(insideOf(r.state)).toEqual([]);
    expect(kinds(r.events, 'captive-reconciled')).toEqual([
      expect.objectContaining({
        villageId: 'brod',
        day: state.day + 1,
        body: { kind: 'captive-reconciled', prisonerId: 'journey:j1:brod:2', personId: 2 },
      }),
      expect.objectContaining({
        villageId: 'brod',
        body: { kind: 'captive-reconciled', prisonerId: 'journey:j1:brod:3', personId: 3 },
      }),
    ]);
    const settled = kinds(r.events, 'captive-settled');
    expect(settled.map((e) => [e.villageId, e.body])).toEqual([
      ['lhota', expect.objectContaining({ prisonerId: 'journey:j1:brod:2', dwellingId: 5 })],
      ['lhota', expect.objectContaining({ prisonerId: 'journey:j1:brod:3', dwellingId: 5 })],
    ]);
    expect(kinds(r.events, 'captive-left')).toEqual([]);
    expect(r.adoptions).toEqual([]);
    // vlastní lidé výpravy zůstanou
    expect(r.state.phase).not.toBe('done');
  });

  it('zajatec venku se nesmíří – až v domě', () => {
    const { state, world } = almostYear();
    const exit = intent(state.tick + 1, 2, { kind: 'exit' });
    const r = run(state, [exit], world, (s) => s.day <= state.day);
    expect(r.state.members.filter((m) => m.captive)).toHaveLength(2);
    expect(kinds(r.events, 'captive-reconciled')).toEqual([]);
  });
});

describe('Smíření ve vsích', () => {
  const PRISONER = 'journey:j1:brod:2';

  /** Lhota se zajatcem Brodu 2 v domě 5. */
  function captor(person: Person): VillageState {
    const house = dwelling(5);
    const v = village([man(1)], [dwelling(1), house]);
    applyCaptiveHoused(v, SUMMER, {
      prisonerId: PRISONER,
      journeyId: 'j1',
      dwellingId: 5,
      ref: { villageId: 'brod', personId: person.id },
      ...(person.faith === 'christian' ? {} : { pagan: true as const }),
      bornDay: person.bornDay,
      sinceDay: SUMMER,
    });
    return v;
  }

  it('pohan se usadí jako otrok v domě, kde bydlel; zajatec i host zmizí; podruhé nic', () => {
    const v = captor(woman(2));
    const before = v.people.length;
    const body = { prisonerId: PRISONER, person: woman(2), dwellingId: 5 };
    const events = applyCaptiveSettled(v, SUMMER + 400, body);
    expect(events).toEqual([{ day: SUMMER + 400, kind: 'led-settled', slaves: 1, free: 0 }]);
    expect(v.people).toHaveLength(before + 1);
    const p = v.people.at(-1)!;
    expect(p).toMatchObject({ dwellingId: 5, slave: true, bornDay: woman(2).bornDay });
    expect(p.away).toBeUndefined();
    expect(v.prisoners).toBeUndefined();
    expect(v.guests?.some((g) => g.kind === 'captive') ?? false).toBe(false);
    expect(applyCaptiveSettled(v, SUMMER + 400, body)).toEqual([]);
    expect(v.people).toHaveLength(before + 1);
  });

  it('křesťan se usadí svobodný; dům nestojí – jako příchozí', () => {
    const christian = { ...woman(2), faith: 'christian' as const };
    const v = captor(christian);
    v.dwellings = v.dwellings.filter((d) => d.id !== 5);
    const events = applyCaptiveSettled(v, SUMMER + 400, {
      prisonerId: PRISONER,
      person: christian,
      dwellingId: 5,
    });
    expect(events).toEqual([{ day: SUMMER + 400, kind: 'led-settled', slaves: 0, free: 1 }]);
    const p = v.people.at(-1)!;
    expect(p.slave).toBeUndefined();
    expect(p.dwellingId).toBe(1);
  });

  it('jeho ves ho ztratí – manžel ovdoví; jen osoba v tomto zajetí, podruhé nic', () => {
    const wife = woman(2);
    const husband = man(4);
    wife.spouseId = 4;
    husband.spouseId = 2;
    const brod = village([wife, husband, woman(3)]);
    applyCaptivesTaken(brod, SUMMER, {
      captorVillageId: 'lhota',
      taken: [{ prisonerId: PRISONER, personId: 2 }],
    });
    applyCaptiveReconciled(brod, SUMMER + 400, { prisonerId: 'jiné', personId: 2 });
    expect(brod.people.some((p) => p.id === 2)).toBe(true);
    applyCaptiveReconciled(brod, SUMMER + 400, { prisonerId: PRISONER, personId: 2 });
    expect(brod.people.map((p) => p.id)).toEqual([4, 3]);
    expect(brod.people.find((p) => p.id === 4)?.spouseId).toBeUndefined();
    applyCaptiveReconciled(brod, SUMMER + 400, { prisonerId: PRISONER, personId: 2 });
    expect(brod.people).toHaveLength(2);
  });
});

describe('Zajatec zemřel ve své vsi (captive-out – oprava 9. 12. 2026)', () => {
  const died = (tick: number, seq: number, key = 2, byPlayer = 'p1'): JourneyIntent => ({
    tick,
    seq,
    byPlayer,
    body: { kind: 'captive-out', prisonerId: `journey:j1:brod:${key}`, why: 'died' },
  });
  const has = (s: JourneyState, key: string): boolean =>
    s.members.some((m) => memberKey(m) === key);

  it('zajatec v domě zmizí z výpravy, ves domu captive-left; neznámý klíč a opakování nic', () => {
    const h = housed();
    const t = h.state.tick + 1;
    const r = run(h.state, [died(t, 1), died(t, 2), died(t, 3, 9)], h.world, (s) => s.tick < t);
    expect(has(r.state, 'brod:2')).toBe(false);
    expect(groupOf(r.state, 'brod:3')?.inside?.kind).toBe('house');
    expect(kinds(r.events, 'captive-left').map((e) => e.body)).toEqual([
      { kind: 'captive-left', prisonerId: 'journey:j1:brod:2' },
    ]);
  });

  it('zajatec venku zmizí bez události; ostatní stojí dál', () => {
    const world = worldOf(villages());
    const s = withCaptives();
    const t = s.tick + 1;
    const r = run(s, [died(t, 1)], world, (x) => x.tick < t);
    expect(has(r.state, 'brod:2')).toBe(false);
    expect(has(r.state, 'brod:3')).toBe(true);
    expect(r.events).toEqual([]);
  });

  it('od cizího hráče se zahodí', () => {
    const h = housed();
    const t = h.state.tick + 1;
    const r = run(h.state, [died(t, 1, 2, 'p2')], h.world, (s) => s.tick < t);
    expect(has(r.state, 'brod:2')).toBe(true);
  });
});

describe('captive-out – poprava, prodej, výkupné (Úloha 9)', () => {
  it.each(['executed', 'sold', 'released'] as const)(
    '%s: zajatec v domě zmizí, ves domu captive-left',
    (why) => {
      const h = housed();
      const t = h.state.tick + 1;
      const body = { kind: 'captive-out', prisonerId: 'journey:j1:brod:3', why } as const;
      const r = run(
        h.state,
        [{ tick: t, seq: 1, byPlayer: 'p1', body }],
        h.world,
        (s) => s.tick < t,
      );
      expect(r.state.members.some((m) => memberKey(m) === 'brod:3')).toBe(false);
      expect(kinds(r.events, 'captive-left').map((e) => e.body)).toEqual([
        { kind: 'captive-left', prisonerId: 'journey:j1:brod:3' },
      ]);
    },
  );
});
