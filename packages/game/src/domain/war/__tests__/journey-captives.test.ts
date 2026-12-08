import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { sameCell } from '../../village/people/world-grid';
import type { Person, VillageState } from '../../village/types';
import { applyCaptivesTaken } from '../captives';
import type { CampaignWorld, UnitAdoption } from '../campaign-types';
import type { TickOut } from '../campaign-tick';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { adoptUnits } from '../journey-adopt';
import { takeCaptives, type TakenPerson } from '../journey-captives';
import { memberKey } from '../journey-homes';
import type {
  CaptiveHome,
  FightTarget,
  JourneyCommand,
  JourneyIntent,
  JourneyMember,
  JourneyState,
  JourneyStep,
  PartyPresence,
} from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { JOURNEY } from '../rules-war';
import { hoursPerTick, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Zajatec jako jednotka ve výpravě (plán 2026-12-08-captives-forest-herds – Úloha 4; groups.md,
// řádky 39–40): kdo se v boji skupin vzdá, je člen výpravy toho, komu se vzdal (`captive`);
// poslouchá Jdi a Domů (do vsi věznitele), neútočí, nehlídá; po 3 dnech bez rozkazu jde domů sám
// (předání výpravě svého hráče); Útok na vlastního zajatce ho zabije. Ženy Brodu mají čísla 2 a 3
// jako muži Lhoty – výprava rozlišuje ves a číslo.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const BROD = { villageId: 'brod', name: 'Brod', cell: { x: 1, y: 0 }, pos: { x: 40, z: 40 } };
const NEAR: Pos = { x: 85, z: 5 };
const WAIT = Math.round((JOURNEY.waitDays * 24) / hoursPerTick(clock));

/** Cíl Útoku – skupina 7 výpravy `j2` hráče p2 z Brodu. */
const T: FightTarget = {
  kind: 'party',
  journeyId: 'j2',
  partyId: 7,
  playerId: 'p2',
  houseId: 'h2',
  villageId: 'brod',
};
const BROD_HOME: CaptiveHome = { villageId: 'brod', playerId: 'p2', houseId: 'h2', home: BROD };

const man = (id: number, age = 30, extra: Partial<Person> = {}): Person => ({
  ...kin({ id, age, sex: 'male' }, SUMMER),
  ...extra,
});
const woman = (id: number): Person => kin({ id, age: 30, sex: 'female' }, SUMMER);

function presence(members: number[], pos: Pos = NEAR): PartyPresence {
  return {
    journeyId: 'j2',
    partyId: 7,
    playerId: 'p2',
    houseId: 'h2',
    villageId: 'brod',
    fight: null,
    groups: [{ cell: { ...HOME.cell }, pos, members }],
    home: BROD,
  };
}

function worldOf(presences: PartyPresence[], vs: Record<string, VillageState>): CampaignWorld {
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
    partiesOn: (cell) => presences.filter((p) => p.groups.some((g) => sameCell(g.cell, cell))),
  };
}

/** Výprava `j1` lidí Lhoty `ids` stojí doma – bez rozkazu. */
function journey(ids: number[] = [1, 2, 3]): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: ids.map((id) => ({
        ref: { villageId: 'lhota', personId: id },
        lord: id === 1,
        strength: 1,
        fight: 50,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
}

function intent(tick: number, seq: number, body: JourneyCommand): JourneyIntent {
  return { tick, seq, byPlayer: 'p1', body };
}

function stepWhile(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  world: CampaignWorld,
  going: (s: JourneyState) => boolean,
  max = 4000,
): { state: JourneyState; steps: JourneyStep[] } {
  let current = state;
  const steps: JourneyStep[] = [];
  for (let i = 0; i < max && going(current) && !journeyFinished(current); i++) {
    const step = stepJourney(current, current.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    steps.push(step);
    current = step.state;
  }
  return { state: current, steps };
}

const emptyOut = (): TickOut => ({ events: [], notices: [] });

/** Výprava j1 (1, 2, 3 Lhoty doma) se zajatými ženami Brodu 2 a 3 na místě `at`. */
function withCaptives(
  at: Pos = NEAR,
  home: CaptiveHome | null = BROD_HOME,
): { s: JourneyState; out: TickOut } {
  const s = journey();
  const out = emptyOut();
  const taken: TakenPerson[] = [woman(2), woman(3)].map((person) => ({
    person,
    home,
    cell: { ...HOME.cell },
    pos: at,
    health: 80,
  }));
  takeCaptives(s, taken, 'lhota', s.tick, out);
  return { s, out };
}

const captives = (s: JourneyState): JourneyMember[] => s.members.filter((m) => m.captive);
const groupOf = (s: JourneyState, m: JourneyMember) => s.groups.find((g) => g.id === m.group)!;
const partyOf = (s: JourneyState, m: JourneyMember) =>
  s.parties.find((p) => p.id === groupOf(s, m).party)!;

describe('Zajetí v boji skupin', () => {
  // muži bez luku – dojdou k ženám na dosah úderu (lučištník by je jen střílel)
  const vs = (): Record<string, VillageState> => ({
    lhota: village([man(1, 40), man(2), man(3)]),
    brod: village([woman(2), woman(3)]),
  });

  it('vzdaný obránce je člen výpravy útočníka se značkou captive v nové stojící skupině', () => {
    const w = worldOf([presence([2, 3])], vs());
    const run = stepWhile(
      journey(),
      [intent(LAUNCH + 1, 1, { kind: 'attack', target: T })],
      w,
      (s) => (s.tick <= LAUNCH ? true : s.fights !== undefined || captives(s).length === 0),
    );
    const taken = captives(run.state);
    // první vzdaná je bod zlomu dvou žen – druhá utekla
    expect(taken.map(memberKey)).toEqual(['brod:2']);
    for (const m of taken) {
      expect(m.captive).toMatchObject({
        prisonerId: `journey:j1:brod:${m.ref.personId}`,
        home: BROD_HOME,
        captorVillageId: 'lhota',
        sinceDay: run.state.day,
      });
      expect(m.female).toBe(true);
      expect(m.strength).toBe(0);
      const party = partyOf(run.state, m);
      expect(party.arrivedTick).toBe(run.state.tick);
      expect(party.attack).toBeUndefined();
    }
    // vlastní muži 2 a 3 Lhoty jsou dál ve výpravě
    expect(run.state.members.filter((m) => !m.captive).map(memberKey)).toEqual([
      'lhota:1',
      'lhota:2',
      'lhota:3',
    ]);
  });

  it('napadená výprava dostane army-losses s captured a ves captives-taken', () => {
    const w = worldOf([presence([2, 3])], vs());
    const run = stepWhile(
      journey(),
      [intent(LAUNCH + 1, 1, { kind: 'attack', target: T })],
      w,
      (s) => (s.tick <= LAUNCH ? true : s.fights !== undefined || captives(s).length === 0),
    );
    const commands = run.steps.flatMap((x) => x.journeyCommands ?? []);
    const losses = commands.find((c) => c.body.kind === 'army-losses')!;
    expect(losses.body).toMatchObject({ party: 7, captured: [2], fallen: [], wounded: [] });
    const events = run.steps.flatMap((x) => x.villageEvents);
    expect(events).toContainEqual(
      expect.objectContaining({
        villageId: 'brod',
        body: {
          kind: 'captives-taken',
          captorVillageId: 'lhota',
          taken: [{ prisonerId: 'journey:j1:brod:2', personId: 2 }],
        },
      }),
    );
    // napadená výprava j2: zajatá žena zmizí bez journey-casualty, druhá zůstane
    const j2 = newJourney(
      {
        id: 'j2',
        seed: 7,
        playerId: 'p2',
        houseId: 'h2',
        home: BROD,
        recruits: [2, 3].map((id) => ({
          ref: { villageId: 'brod', personId: id },
          lord: false,
          strength: 0.1,
          fight: 0,
        })),
        startMs: msOfTick(LAUNCH, clock),
      },
      clock,
    );
    const lost: JourneyCommand = {
      kind: 'army-losses',
      party: 0,
      fallen: [],
      wounded: [],
      captured: [2],
      turnHome: false,
    };
    const step = stepJourney(
      j2,
      LAUNCH + 1,
      [{ tick: LAUNCH + 1, seq: 1, byPlayer: 'p2', body: lost }],
      w,
    );
    expect(step.state.members.map((m) => m.ref.personId)).toEqual([3]);
    expect(step.villageEvents.filter((e) => e.body.kind === 'journey-casualty')).toEqual([]);
  });

  it('vzdaný útočník přejde předáním do výpravy hráče obránce', () => {
    const w = worldOf([presence([11, 12, 13, 14, 15, 16])], {
      lhota: village([woman(1), woman(2), woman(3)]),
      brod: village([11, 12, 13, 14, 15, 16].map((id) => man(id))),
    });
    const run = stepWhile(
      journey(),
      [intent(LAUNCH + 1, 1, { kind: 'attack', target: T })],
      w,
      (s) => (s.tick <= LAUNCH ? true : s.fights !== undefined),
    );
    const adoptions = run.steps.flatMap((x) => x.adoptions ?? []);
    expect(adoptions).toHaveLength(1);
    const a = adoptions[0]!;
    expect(a).toMatchObject({ playerId: 'p2', villageId: 'brod' });
    const people = a.body.people;
    expect(people.length).toBeGreaterThan(0);
    for (const p of people) {
      expect(p.captive).toMatchObject({
        prisonerId: `journey:j1:lhota:${p.recruit.ref.personId}`,
        captorVillageId: 'brod',
        home: { villageId: 'lhota', playerId: 'p1', houseId: 'h1' },
      });
      // u sebe zmizeli
      expect(run.state.members.some((m) => m.ref.personId === p.recruit.ref.personId)).toBe(false);
    }
    const events = run.steps.flatMap((x) => x.villageEvents);
    expect(events).toContainEqual(
      expect.objectContaining({
        villageId: 'lhota',
        body: expect.objectContaining({ kind: 'captives-taken', captorVillageId: 'brod' }),
      }),
    );
    // výprava Brodu je přijme jako zajatce – bez domova Lhoty, stojí na místě vzdání
    const j2 = newJourney(
      {
        id: 'j2',
        seed: 7,
        playerId: 'p2',
        houseId: 'h2',
        home: BROD,
        recruits: [{ ref: { villageId: 'brod', personId: 1 }, lord: true, strength: 1, fight: 90 }],
        startMs: msOfTick(LAUNCH, clock),
      },
      clock,
    );
    adoptUnits(j2, a.body, a.tick);
    const held = j2.members.filter((m) => m.captive);
    // muž Brodu 1 má číslo jako žena Lhoty 1 – výprava je rozliší vsí
    expect(held.map(memberKey)).toEqual(people.map((p) => `lhota:${p.recruit.ref.personId}`));
    expect(j2.homes).toBeUndefined();
    expect(held[0]!.strength).toBe(0);
  });
});

describe('Zajatec ve výpravě', () => {
  const vs = (): Record<string, VillageState> => ({
    lhota: village([man(1, 40), man(2), man(3)]),
    brod: village([woman(2), woman(3)]),
  });

  it('ves zajatého dostane captives-taken – osoba je pryč v zajetí, dřívější nepřítomnost zmizí', () => {
    const { out } = withCaptives();
    expect(out.events).toHaveLength(1);
    const brod = village([
      { ...woman(2), away: { kind: 'journey', refId: 'j2', horseId: 4 } },
      woman(3),
    ]);
    const body = out.events[0]!.body;
    if (body.kind !== 'captives-taken') throw new Error(body.kind);
    applyCaptivesTaken(brod, 10, body);
    applyCaptivesTaken(brod, 11, body);
    expect(brod.people.map((p) => p.away)).toEqual([
      { kind: 'captive', hostVillageId: 'lhota', refId: 'journey:j1:brod:2' },
      { kind: 'captive', hostVillageId: 'lhota', refId: 'journey:j1:brod:3' },
    ]);
  });

  it('zajatec nesmí útočit, hlídat, sedlat – příkaz ho vynechá; čísla platí jen vlastním', () => {
    const { s } = withCaptives();
    const w = worldOf([presence([11], { x: 300, z: 5 })], vs());
    const away: Pos = { x: -200, z: 5 };
    const step = stepJourney(
      s,
      LAUNCH + 1,
      [
        intent(LAUNCH + 1, 1, { kind: 'order', order: { kind: 'go', pos: away }, people: [2] }),
        intent(LAUNCH + 1, 2, { kind: 'attack', target: T, people: [1, 3] }),
        intent(LAUNCH + 1, 3, { kind: 'saddle' }),
      ],
      w,
    );
    const st = step.state;
    const held = captives(st);
    expect(held).toHaveLength(2);
    for (const m of held) {
      expect(groupOf(st, m).goal).toBeNull();
      expect(partyOf(st, m).attack).toBeUndefined();
      expect(partyOf(st, m).horseWork).toBeUndefined();
    }
    const own2 = st.members.find((m) => memberKey(m) === 'lhota:2')!;
    expect(groupOf(st, own2).goal?.pos).toEqual(away);
    // Útok dostali jen vlastní lidé, kteří nešli jinam
    expect(
      partyOf(
        st,
        st.members.find((m) => memberKey(m) === 'lhota:1')!,
      ).attack,
    ).toEqual(T);
  });

  it('Jdi se zajatci – rozkaz s captives, bez people všem', () => {
    const { s } = withCaptives();
    const w = worldOf([], vs());
    const to: Pos = { x: 200, z: 50 };
    const one = stepJourney(
      s,
      LAUNCH + 1,
      [
        intent(LAUNCH + 1, 1, {
          kind: 'order',
          order: { kind: 'go', pos: to },
          people: [],
          captives: [{ villageId: 'brod', personId: 2 }],
        }),
      ],
      w,
    ).state;
    const moved = one.members.filter((m) => groupOf(one, m).goal !== null).map(memberKey);
    expect(moved).toEqual(['brod:2']);
    const all = stepJourney(
      s,
      LAUNCH + 1,
      [intent(LAUNCH + 1, 1, { kind: 'order', order: { kind: 'go', pos: to } })],
      w,
    ).state;
    expect(all.members.every((m) => groupOf(all, m).goal?.pos === to || sameGoal(all, m, to))).toBe(
      true,
    );
  });

  it('Domů zajatce vede do vsi věznitele; doma stojí dál jako jeho jednotka', () => {
    const { s } = withCaptives();
    const w = worldOf([], vs());
    const home = intent(LAUNCH + 1, 1, {
      kind: 'order',
      order: { kind: 'home' },
      people: [],
      captives: [
        { villageId: 'brod', personId: 2 },
        { villageId: 'brod', personId: 3 },
      ],
    });
    const step = stepJourney(s, LAUNCH + 1, [home], w).state;
    for (const m of captives(step)) {
      expect(groupOf(step, m).goal).toEqual({ cell: HOME.cell, pos: HOME.pos });
    }
    const back = stepWhile(step, [home], w, (x) => captives(x).some((m) => !groupOf(x, m).arrived));
    for (const m of captives(back.state)) {
      expect(groupOf(back.state, m).pos).toEqual(HOME.pos);
      expect(partyOf(back.state, m).phase).toBe('out');
    }
    // nikdo nedostal away-ends ani captive-returns
    const kinds = back.steps.flatMap((x) => x.villageEvents.map((e) => e.body.kind));
    expect(kinds).not.toContain('captive-returns');
    expect(kinds.filter((k) => k === 'away-ends')).toHaveLength(0);
  });

  it('zajatec 3 dny bez rozkazu: předání své výpravě s escapee, u věznitele zmizí', () => {
    const { s } = withCaptives();
    const w = worldOf([], vs());
    const stood = stepJourney(s, s.tick + WAIT, [], w);
    expect(captives(stood.state)).toHaveLength(2);
    expect(stood.adoptions).toBeUndefined();
    const left = stepJourney(stood.state, s.tick + WAIT + 1, [], w);
    expect(captives(left.state)).toEqual([]);
    const adoptions: UnitAdoption[] = left.adoptions ?? [];
    expect(adoptions).toHaveLength(1);
    expect(adoptions[0]).toMatchObject({
      playerId: 'p2',
      villageId: 'brod',
      body: { kind: 'adopt', cell: HOME.cell, pos: NEAR, then: { kind: 'home' } },
    });
    expect(adoptions[0]!.body.people.map((p) => [p.escapee, p.health, p.home])).toEqual([
      ['journey:j1:brod:2', 80, BROD],
      ['journey:j1:brod:3', 80, BROD],
    ]);
    expect(adoptions[0]!.tick).toBe(s.tick + WAIT + 1);
  });

  it('kupec 3 dny bez rozkazu odejde ze světa', () => {
    const { s, out } = withCaptives(NEAR, null);
    expect(out.events).toEqual([]);
    expect(captives(s).map(memberKey)).toEqual(['caravan:2', 'caravan:3']);
    const left = stepJourney(s, s.tick + WAIT + 1, [], worldOf([], vs()));
    expect(captives(left.state)).toEqual([]);
    expect(left.adoptions).toBeUndefined();
    // jen konec vlastní skupiny doma (Lhota) – o kupcích se nikdo nedozví
    expect(left.villageEvents.filter((e) => e.villageId !== 'lhota')).toEqual([]);
  });

  it('Útok na vlastního zajatce – padne bez boje, ves dostane journey-casualty', () => {
    const { s } = withCaptives();
    const captive = captives(s)[0]!;
    const own: FightTarget = {
      kind: 'party',
      journeyId: 'j1',
      partyId: partyOf(s, captive).id,
      playerId: 'p1',
      houseId: 'h1',
      villageId: 'brod',
      personId: 2,
    };
    const step = stepJourney(
      s,
      LAUNCH + 1,
      [intent(LAUNCH + 1, 1, { kind: 'attack', target: own })],
      worldOf([], vs()),
    );
    expect(step.state.members.map(memberKey)).toEqual(['lhota:1', 'lhota:2', 'lhota:3', 'brod:3']);
    expect(step.state.fights).toBeUndefined();
    expect(step.villageEvents).toEqual([
      expect.objectContaining({
        villageId: 'brod',
        body: {
          kind: 'journey-casualty',
          journeyId: 'j1',
          personId: 2,
          outcome: 'dead',
          by: 'army',
        },
      }),
    ]);
  });

  it('zajatec jí s hloučkem z vozu; vcelku = po kouscích přes JSON', () => {
    const { s } = withCaptives();
    const g = groupOf(s, captives(s)[0]!);
    s.carts = [{ cartId: 1, kind: 'two-wheel', group: g.id, foodKg: 50 }];
    const w = worldOf([], vs());
    const fed = stepJourney(s, s.tick + Math.round((WAIT * 2) / 3), [], w).state;
    expect(captives(fed)).toHaveLength(2);
    expect(fed.carts?.[0]?.foodKg).toBeLessThan(50);
    // přes útěk po 3 dnech – od bodu kousek před ním
    const base = stepJourney(s, s.tick + WAIT - 30, [], w).state;
    const end = base.tick + 100;
    const whole = stepJourney(base, end, [], w);
    expect(captives(whole.state)).toEqual([]);
    expect(whole.adoptions).toHaveLength(1);
    for (const chunk of [1, 7, 40]) {
      let cur: JourneyState = JSON.parse(JSON.stringify(base)) as JourneyState;
      const adoptions: UnitAdoption[] = [];
      // vlastní skupina doma po 3 dnech skončí – výprava pak dál nejde
      while (cur.tick < end && !journeyFinished(cur)) {
        const step = stepJourney(cur, Math.min(end, cur.tick + chunk), [], w);
        adoptions.push(...(step.adoptions ?? []));
        cur = JSON.parse(JSON.stringify(step.state)) as JourneyState;
      }
      expect(cur).toEqual(JSON.parse(JSON.stringify(whole.state)));
      expect(adoptions).toEqual(whole.adoptions ?? []);
    }
  });
});

/** Má člověk `m` cíl `to` (hloučky skupiny jdou ke stejnému místu)? */
function sameGoal(s: JourneyState, m: JourneyMember, to: Pos): boolean {
  const goal = groupOf(s, m).goal;
  return goal !== null && goal.pos.x === to.x && goal.pos.z === to.z;
}
