import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import { dwellingGatePoint } from '../../village/paths/network-grid';
import type { Person, VillageState } from '../../village/types';
import type { CampaignWorld } from '../campaign-types';
import type { TickOut } from '../campaign-tick';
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
import { JOURNEY } from '../rules-war';
import { hoursPerTick, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Budova – vejít a vyjít; zajatec v domě (plán 2026-12-08-captives-forest-herds – Úloha 7;
// groups.md, řádky 40 a 42): zajatci, které hráč pošle do domu vlastní vsi, vejdou (`inside`) a ves
// je vede jako zajatce v domě (`captive-housed`); vlastní lidé stojí u dveří. Vyjít a zánik domu je
// pustí ven na dveře (`captive-left`).

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const BROD = { villageId: 'brod', name: 'Brod', cell: { x: 1, y: 0 }, pos: { x: 40, z: 40 } };
const BROD_HOME: CaptiveHome = { villageId: 'brod', playerId: 'p2', houseId: 'h2', home: BROD };
const NEAR: Pos = { x: 85, z: 5 };
const HOUSE_AT = { x: 60, z: 5, rotation: 0 };
// dveře = brána obydlí, odkud vychází síť pěšin (`dwellingGatePoint`), ne střed domu
const GATE = dwellingGatePoint(MEADOW.landscape, { type: 'zemnice', position: HOUSE_AT });
const DOOR: Pos = { x: GATE.x, z: GATE.z };
const WAIT = Math.round((JOURNEY.waitDays * 24) / hoursPerTick(clock));
const HOUSE = { kind: 'house', villageId: 'lhota', dwellingId: 5 } as const;

const man = (id: number): Person => kin({ id, age: 30, sex: 'male' }, SUMMER);
const woman = (id: number): Person => kin({ id, age: 30, sex: 'female' }, SUMMER);

function villages(): Record<string, VillageState> {
  const house = dwelling(5);
  house.position = { ...HOUSE_AT };
  return {
    lhota: village([man(1), man(2), man(3)], [dwelling(1), house]),
    brod: village([woman(2), woman(3)]),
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

/** Výprava j1 (1, 2, 3 Lhoty doma) se zajatými ženami Brodu 2 a 3 na místě NEAR. */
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
  const taken: TakenPerson[] = [woman(2), woman(3)].map((person) => ({
    person,
    home: BROD_HOME,
    cell: { ...HOME.cell },
    pos: NEAR,
  }));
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
const groupOf = (s: JourneyState, key: string): JourneyGroup =>
  s.groups.find((g) => g.id === s.members.find((m) => memberKey(m) === key)!.group)!;

/** Po taktu, dokud platí `going` (nejvýš `max`); vrátí stav a události vsí. */
function run(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  world: CampaignWorld,
  going: (s: JourneyState) => boolean,
  max = 4000,
): { state: JourneyState; events: NewVillageEvent[] } {
  let current = state;
  const events: NewVillageEvent[] = [];
  for (let i = 0; i < max && going(current); i++) {
    const step = stepJourney(current, current.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    current = step.state;
  }
  return { state: current, events };
}

const kinds = (events: readonly NewVillageEvent[], kind: string): NewVillageEvent[] =>
  events.filter((e) => e.body.kind === kind);

/** Všichni (vlastní i zajatci) do domu 5 Lhoty – zajatci vejdou. */
function housedRun(vs = villages()): ReturnType<typeof run> & { world: CampaignWorld } {
  const world = worldOf(vs);
  const enter = intent(LAUNCH + 1, 1, { kind: 'enter', target: HOUSE });
  const r = run(withCaptives(), [enter], world, (s) => insideOf(s).length === 0);
  return { ...r, world };
}

describe('Vejít do domu vlastní vsi', () => {
  it('zajatci dojdou ke dveřím a vejdou, vlastní lidé stojí u dveří; ves captive-housed', () => {
    expect(Math.hypot(DOOR.x - HOUSE_AT.x, DOOR.z - HOUSE_AT.z)).toBeGreaterThan(2);
    const { state, events, world } = housedRun();
    const [g] = insideOf(state);
    expect(g?.inside).toEqual({ ...HOUSE, door: DOOR, enteredTick: state.tick });
    expect(g?.pos).toEqual(DOOR);
    const inside = state.members.filter((m) => m.group === g?.id).map(memberKey);
    expect(inside).toEqual(['brod:2', 'brod:3']);
    // vlastní lidé (šli z domova dál) dojdou ke dveřím a stojí venku, ve své skupině
    const at = run(state, [], world, (s) => !groupOf(s, 'lhota:1').arrived).state;
    const own = groupOf(at, 'lhota:1');
    expect(own.entering).toBeUndefined();
    expect(own.inside).toBeUndefined();
    expect(own.party).not.toBe(g?.party);
    expect(Math.hypot(own.pos.x - DOOR.x, own.pos.z - DOOR.z)).toBeLessThan(5);
    const housed = kinds(events, 'captive-housed');
    expect(housed.map((e) => e.villageId)).toEqual(['lhota', 'lhota']);
    expect(housed[0]!.body).toEqual({
      kind: 'captive-housed',
      prisonerId: 'journey:j1:brod:2',
      journeyId: 'j1',
      dwellingId: 5,
      ref: { villageId: 'brod', personId: 2 },
      pagan: true,
      bornDay: woman(2).bornDay,
      sinceDay: withCaptives().day,
    });
  });

  it('rozkaz Jdi všem je nevyvede (útěk po 3 dnech – journey-house.test.ts)', () => {
    const { state, world } = housedRun();
    const go = intent(state.tick + 1, 2, { kind: 'order', order: { kind: 'go', pos: NEAR } });
    const later = run(state, [go], world, (s) => s.tick < state.tick + WAIT);
    const g = groupOf(later.state, 'brod:2');
    expect(g.inside?.kind).toBe('house');
    expect(g.pos).toEqual(DOOR);
    expect(kinds(later.events, 'captive-left')).toEqual([]);
  });

  it('dům cizí vsi – příkaz se zahodí, nikdo nejde', () => {
    const world = worldOf(villages());
    const s = withCaptives();
    const before = groupOf(s, 'brod:2').pos;
    const enter = intent(LAUNCH + 1, 1, {
      kind: 'enter',
      target: { kind: 'house', villageId: 'brod', dwellingId: 1 },
    });
    const r = run(s, [enter], world, (x) => x.tick < LAUNCH + 30);
    expect(r.state.groups.some((g) => g.entering !== undefined || g.inside !== undefined)).toBe(
      false,
    );
    expect(groupOf(r.state, 'brod:2').pos).toEqual(before);
  });

  it('dům, který nestojí – příkaz se zahodí', () => {
    const world = worldOf(villages());
    const enter = intent(LAUNCH + 1, 1, {
      kind: 'enter',
      target: { ...HOUSE, dwellingId: 99 },
    });
    const r = run(withCaptives(), [enter], world, (x) => x.tick < LAUNCH + 30);
    expect(r.state.groups.some((g) => g.entering !== undefined)).toBe(false);
  });

  it('vcelku = po kouscích', () => {
    const enter = intent(LAUNCH + 1, 1, { kind: 'enter', target: HOUSE });
    const { state } = housedRun();
    const whole = stepJourney(withCaptives(), state.tick + 7, [enter], worldOf(villages()));
    const parts = run(withCaptives(), [enter], worldOf(villages()), (s) => s.tick < state.tick + 7);
    expect(whole.state).toEqual(parts.state);
    expect(whole.villageEvents).toEqual(parts.events);
  });
});

describe('Vyjít z domu', () => {
  it('Vyjít jen zajatce 2 – vyjde na dveře v nové stojící skupině, ves captive-left', () => {
    const { state, world } = housedRun();
    const exit = intent(state.tick + 1, 2, {
      kind: 'exit',
      captives: [{ villageId: 'brod', personId: 2 }],
    });
    const r = run(state, [exit], world, (s) => s.tick < state.tick + 1);
    const out = groupOf(r.state, 'brod:2');
    expect(out.inside).toBeUndefined();
    expect(out.pos).toEqual(DOOR);
    expect(r.state.parties.find((p) => p.id === out.party)?.arrivedTick).toBe(r.state.tick);
    expect(groupOf(r.state, 'brod:3').inside?.kind).toBe('house');
    expect(kinds(r.events, 'captive-left').map((e) => e.body)).toEqual([
      { kind: 'captive-left', prisonerId: 'journey:j1:brod:2' },
    ]);
  });

  it('dům zanikne (shořel, zbořen) – všichni vyjdou na dveře a stojí (Review Focus 1)', () => {
    const vs = villages();
    const { state, world } = housedRun(vs);
    vs.lhota!.dwellings = vs.lhota!.dwellings.filter((d) => d.id !== 5);
    const r = run(state, [], world, (s) => s.tick < state.tick + 1);
    expect(insideOf(r.state)).toEqual([]);
    for (const key of ['brod:2', 'brod:3']) expect(groupOf(r.state, key).pos).toEqual(DOOR);
    expect(r.state.members.filter((m) => m.captive).length).toBe(2);
    expect(kinds(r.events, 'captive-left').map((e) => e.body)).toEqual([
      { kind: 'captive-left', prisonerId: 'journey:j1:brod:2' },
      { kind: 'captive-left', prisonerId: 'journey:j1:brod:3' },
    ]);
  });
});
