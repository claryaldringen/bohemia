import { describe, expect, it } from 'vitest';
import {
  churchCapacity,
  churchDoor,
  defaultChurchDims,
} from '../../village/buildings/church-geometry';
import type { NewVillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Church, Person, VillageState } from '../../village/types';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import type { TickOut } from '../campaign-tick';
import { newJourney, stepJourney } from '../journey';
import { journeyAlarmHost } from '../journey-alarm';
import { takeCaptives, type TakenPerson } from '../journey-captives';
import { churchGroupsIn, outsidePresences } from '../journey-inside';
import type {
  CaptiveHome,
  JourneyCommand,
  JourneyGroup,
  JourneyIntent,
  JourneyState,
  PartyPresence,
} from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { JOURNEY } from '../rules-war';
import { hoursPerTick, msOfTick } from '../ticks';
import { OPEN_DIRECTION, type PatrolSettings } from '../patrol-types';
import { LAUNCH, SUMMER, flat, world as clock } from './campaign-fixtures';

// Lidé do kostela – Vejít a Vyjít (groups.md – řádek 55; plán 2026-12-10-church-attack – Rozhodnutí
// plánu 4, Otázka 4 – návrh Clauda 10. 12. 2026, Úloha 6): vlastní lidé (členové výpravy i lidé ze
// vsi) jdou ke dveřím kostela vlastní vsi se střechou a vejdou – jen tolik, kolik má kostel míst
// (`churchCapacity`), ostatní a zajatci stojí u dveří. Uvnitř je nikdo nevidí ani nenapadne, jedí, co
// nesou, nečekají; vyjdou rozkazem Vyjít, nebo když kostel zanikne či vyhoří.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: -470, z: 20 } };
const BROD = { villageId: 'brod', name: 'Brod', cell: { x: 1, y: 0 }, pos: { x: 40, z: 40 } };
const BROD_HOME: CaptiveHome = { villageId: 'brod', playerId: 'p2', houseId: 'h2', home: BROD };
const NAVE = { x: -540, z: 60 };
const WAIT = Math.round((JOURNEY.waitDays * 24) / hoursPerTick(clock));

function church(type: Church['type'] = 'chancel', extra: Partial<Church> = {}): Church {
  return {
    id: 50,
    type,
    dims: defaultChurchDims(type),
    position: { ...NAVE, rotation: 0 },
    finishedDay: SUMMER - 400,
    priestId: 1,
    ...extra,
  };
}

const doorOf = (c: Church): Pos => {
  const d = churchDoor(c.type, c.dims, c.position);
  return { x: d.x, z: d.z };
};
const DOOR = doorOf(church());

const man = (id: number): Person => kin({ id, age: 30, sex: 'male' }, SUMMER);
const woman = (id: number): Person => kin({ id, age: 30, sex: 'female' }, SUMMER);

/** Lhota s `men` muži a kostelem `c`; Brod se ženami 2 a 3 (zajatkyně) a kostelem 60. */
function villages(c: Church = church(), men = 6): Record<string, VillageState> {
  return {
    lhota: village(
      Array.from({ length: men }, (_, i) => man(i + 1)),
      undefined,
      { churches: [c] },
    ),
    brod: village([woman(2), woman(3), man(11), man(12)], undefined, {
      churches: [{ ...church(), id: 60 }],
    }),
  };
}

const MAP: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['lhota'] };

function worldOf(
  vs: Record<string, VillageState>,
  presences: PartyPresence[] = [],
  enemyHouses?: ReadonlySet<string>,
): CampaignWorld {
  return {
    clock,
    landscapeOf: () => MAP,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
    partiesOn: () => presences,
    ...(enemyHouses ? { enemyHouses } : {}),
  };
}

/** Výprava j1: muži 1–`n` Lhoty doma, každý s 15 kg jídla. */
function journey(n = 3): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: Array.from({ length: n }, (_, i) => ({
        ref: { villageId: 'lhota', personId: i + 1 },
        lord: i === 0,
        strength: 1,
        fight: 50,
        bornDay: SUMMER - 30 * 365,
        foodKg: 15,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
}

/** Výprava j1 (muži 1–3) se zajatými ženami Brodu 2 a 3 doma. */
function withCaptives(): JourneyState {
  const s = journey();
  const out: TickOut = { events: [], notices: [] };
  const taken: TakenPerson[] = [woman(2), woman(3)].map((person) => ({
    person,
    home: BROD_HOME,
    cell: { ...HOME.cell },
    pos: { ...HOME.pos },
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

const enter = (churchId = 50, villageId = 'lhota'): JourneyCommand => ({
  kind: 'enter',
  target: { kind: 'church', villageId, churchId },
});

/** Po taktu, dokud platí `going` (nejvýš `max`); vrátí stav a události vsí. */
function run(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  world: CampaignWorld,
  going: (s: JourneyState) => boolean,
  max = 2000,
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

const entering = (s: JourneyState): boolean => s.groups.some((g) => g.entering !== undefined);
const inChurch = (s: JourneyState): JourneyGroup[] =>
  s.groups.filter((g) => g.inside?.kind === 'church');
const peopleIn = (s: JourneyState, groups: readonly JourneyGroup[]): number[] => {
  const ids = new Set(groups.map((g) => g.id));
  return s.members
    .filter((m) => ids.has(m.group) && m.status === 'active')
    .map((m) => m.ref.personId)
    .sort((a, b) => a - b);
};
const near = (a: Pos, b: Pos, m: number): boolean => Math.hypot(a.x - b.x, a.z - b.z) <= m;

/** Všichni muži výpravy (`n`) vešli do kostela; vrátí stav a svět. */
function hidden(n = 3, vs = villages()): { state: JourneyState; world: CampaignWorld } {
  const world = worldOf(vs);
  const r = run(journey(n), [intent(LAUNCH + 1, 1, enter())], world, (s) => {
    return s.tick <= LAUNCH + 1 || entering(s);
  });
  return { state: r.state, world };
}

describe('Vejít do kostela vlastní vsi', () => {
  it('členové i lidé ze vsi dojdou ke dveřím a vejdou; zajatci zůstanou u dveří', () => {
    const world = worldOf(villages());
    const go = intent(LAUNCH + 1, 1, {
      kind: 'enter',
      recruits: [
        {
          ref: { villageId: 'lhota', personId: 4 },
          lord: false,
          strength: 1,
          fight: 50,
          bornDay: SUMMER - 30 * 365,
        },
      ],
      target: { kind: 'church', villageId: 'lhota', churchId: 50 },
    });
    const r = run(withCaptives(), [go], world, (s) => s.tick <= LAUNCH + 1 || entering(s));
    const inside = inChurch(r.state);
    expect(inside).toHaveLength(1);
    expect(inside[0]!.inside).toEqual({
      kind: 'church',
      villageId: 'lhota',
      churchId: 50,
      door: DOOR,
      enteredTick: expect.any(Number) as number,
    });
    expect(inside[0]!.pos).toEqual(DOOR);
    expect(peopleIn(r.state, inside)).toEqual([1, 2, 3, 4]);
    // zajatkyně stojí venku u dveří
    const outside = r.state.groups.filter((g) => g.inside === undefined);
    expect(outside).toHaveLength(1);
    expect(r.state.members.filter((m) => m.group === outside[0]!.id).every((m) => m.captive)).toBe(
      true,
    );
    expect(near(outside[0]!.pos, DOOR, 5)).toBe(true);
    expect(outside[0]!.party).not.toBe(inside[0]!.party);
    // ves nic nedostane (do kostela zajatci nevcházejí)
    expect(r.events.filter((e) => e.body.kind === 'captive-housed')).toEqual([]);
  });

  it('vejde jen tolik, kolik má kostel míst – rotunda 44 z 50, ostatní stojí u dveří', () => {
    const rotunda = church('rotunda');
    expect(churchCapacity(rotunda.type, rotunda.dims)).toBe(44);
    const vs = villages(rotunda, 50);
    const { state, world } = hidden(50, vs);
    const inside = inChurch(state);
    expect(peopleIn(state, inside)).toHaveLength(44);
    const outside = state.groups.filter((g) => g.inside === undefined);
    expect(peopleIn(state, outside)).toHaveLength(6);
    expect(outside.every((g) => near(g.pos, doorOf(rotunda), 5))).toBe(true);
    expect(new Set(outside.map((g) => g.party)).size).toBe(1);
    expect(inside.every((g) => g.party !== outside[0]!.party)).toBe(true);
    // ti venku po 3 dnech jdou domů, ti uvnitř stojí dál (vejít je rozkaz)
    const later = run(state, [], world, (s) => s.tick < state.tick + WAIT + 5).state;
    expect(peopleIn(later, inChurch(later))).toHaveLength(44);
    expect(later.groups.filter((g) => g.inside === undefined).every((g) => g.goal !== null)).toBe(
      true,
    );
  });

  it('kostel jiné vsi, neznámý či vyhořelý – příkaz se zahodí, nikdo nejde', () => {
    const burned = villages(church('chancel', { roofBurnedDay: SUMMER - 10 }));
    for (const [cmd, vs] of [
      [enter(60, 'brod'), villages()],
      [enter(999), villages()],
      [enter(), burned],
    ] as const) {
      const r = run(journey(), [intent(LAUNCH + 1, 1, cmd)], worldOf(vs), (s) => {
        return s.tick < LAUNCH + 20;
      });
      expect(r.state.groups.some((g) => g.entering !== undefined || g.inside !== undefined)).toBe(
        false,
      );
      expect(r.state.groups[0]!.pos).toEqual(HOME.pos);
    }
  });

  it('jedí, co nesou, a nečekají – stojí uvnitř i po 3 dnech; rozkaz Jdi neplatí', () => {
    const { state, world } = hidden();
    const food = state.members[0]!.foodKg!;
    const go = intent(state.tick + 1, 2, { kind: 'order', order: { kind: 'go', pos: HOME.pos } });
    const later = run(state, [go], world, (s) => s.tick < state.tick + 2 * WAIT).state;
    expect(later.groups.map((g) => g.inside?.kind)).toEqual(['church']);
    expect(later.groups[0]!.pos).toEqual(DOOR);
    expect(later.members[0]!.foodKg).toBeLessThan(food);
  });

  it('vcelku = po kouscích', () => {
    const go = intent(LAUNCH + 1, 1, enter());
    const { state } = hidden();
    const end = state.tick + 7;
    const whole = stepJourney(journey(), end, [go], worldOf(villages()));
    const parts = run(journey(), [go], worldOf(villages()), (s) => s.tick < end);
    expect(whole.state).toEqual(parts.state);
    expect(whole.villageEvents).toEqual(parts.events);
  });
});

describe('Uvnitř kostela je nikdo nevidí ani nenapadne', () => {
  /** Fakta skupiny j1 v kostele 50 Lhoty (`church`) – bez něj by stála u dveří venku. */
  const facts = (inside: boolean): PartyPresence => ({
    journeyId: 'j1',
    partyId: 1,
    playerId: 'p1',
    houseId: 'h1',
    villageId: 'lhota',
    fight: null,
    groups: [{ cell: { ...HOME.cell }, pos: { ...DOOR }, members: [1, 2, 3] }],
    ...(inside ? { church: { villageId: 'lhota', churchId: 50 } } : {}),
  });

  /** Výprava Brodu j2 (muži 11 a 12) stojí 10 m od dveří kostela Lhoty. */
  function attacker(): JourneyState {
    const s = newJourney(
      {
        id: 'j2',
        seed: 7,
        playerId: 'p2',
        houseId: 'h2',
        home: BROD,
        recruits: [11, 12].map((id) => ({
          ref: { villageId: 'brod', personId: id },
          lord: id === 11,
          strength: 1,
          fight: 50,
        })),
        startMs: msOfTick(LAUNCH, clock),
      },
      clock,
    );
    for (const g of s.groups) {
      g.cell = { ...HOME.cell };
      g.pos = { x: DOOR.x - 10, z: DOOR.z };
      g.goal = null;
      g.arrived = true;
    }
    return s;
  }
  const brodIntent = (body: JourneyCommand): JourneyIntent => ({
    tick: LAUNCH + 1,
    seq: 1,
    byPlayer: 'p2',
    body,
  });
  const GUARD: PatrolSettings = {
    inward: { blocked: true, feeCoins: 0, ownPass: true },
    outward: OPEN_DIRECTION,
  };

  it('Stráž ani Útok na skupinu je nenajde; venku u dveří ano', () => {
    const war = new Set(['h1']);
    const guard = brodIntent({ kind: 'patrol', settings: GUARD });
    const strike = brodIntent({
      kind: 'attack',
      target: {
        kind: 'party',
        journeyId: 'j1',
        partyId: 1,
        playerId: 'p1',
        houseId: 'h1',
        villageId: 'lhota',
      },
    });
    for (const order of [guard, strike]) {
      const hiddenStep = stepJourney(
        attacker(),
        LAUNCH + 3,
        [order],
        worldOf(villages(), [facts(true)], war),
      );
      expect(hiddenStep.state.fights).toBeUndefined();
      const seenStep = stepJourney(
        attacker(),
        LAUNCH + 3,
        [order],
        worldOf(villages(), [facts(false)], war),
      );
      expect(seenStep.state.fights).toHaveLength(1);
    }
  });

  it('fakta kostela: jen útok na kostel je najde (`churchGroupsIn`), ostatní ne', () => {
    const all = [facts(true), { ...facts(false), partyId: 2 }];
    expect(outsidePresences(all).map((p) => p.partyId)).toEqual([2]);
    expect(churchGroupsIn(all, 'lhota', 50).map((p) => p.partyId)).toEqual([1]);
    expect(churchGroupsIn(all, 'lhota', 51)).toEqual([]);
    expect(churchGroupsIn(all, 'brod', 50)).toEqual([]);
  });

  it('varování ani objevování z kostela ven nevidí', () => {
    const { state, world } = hidden();
    const host = journeyAlarmHost(state);
    expect(host.groups).toEqual([]);
    expect(host.members).toEqual([]);
    // domov jinde – mapa kostela je cizí, z kostela si ji výprava nezapamatuje
    const away = { ...state, home: { ...state.home, cell: { x: 9, y: 9 } } };
    const vs = villages();
    const awayWorld: CampaignWorld = { ...world, villageAt: (id) => vs[id] ?? null };
    expect(stepJourney(away, away.tick + 1, [], awayWorld).state.seen).toBeUndefined();
  });
});

describe('Vyjít z kostela', () => {
  it('Vyjít – vyjdou na dveře a čekají od teď', () => {
    const { state, world } = hidden();
    const exit = intent(state.tick + 1, 2, { kind: 'exit' });
    const out = run(state, [exit], world, (s) => s.tick < state.tick + 1).state;
    expect(inChurch(out)).toEqual([]);
    expect(out.groups[0]!.pos).toEqual(DOOR);
    expect(out.parties[0]!.arrivedTick).toBe(out.tick);
  });

  it('kostel vyhořel či ves zanikla – vyjdou na dveře, nikdo se neztratí', () => {
    const { state } = hidden();
    const burned = villages(church('chancel', { roofBurnedDay: state.day }));
    const vs = villages();
    for (const world of [
      worldOf(burned),
      { ...worldOf(vs), villageGone: (id: string): boolean => id === 'lhota' },
    ]) {
      const out = run(state, [], world, (s) => s.tick < state.tick + 1).state;
      expect(inChurch(out)).toEqual([]);
      expect(out.groups[0]!.pos).toEqual(DOOR);
      expect(peopleIn(out, out.groups)).toEqual([1, 2, 3]);
    }
  });
});
