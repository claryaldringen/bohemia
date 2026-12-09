import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Person, VillageState } from '../../village/types';
import type { CampaignWorld, FightCommand, UnitAdoption } from '../campaign-types';
import { addAnimals, herdOf, isStray } from '../journey-animals';
import { strayHerdsIn } from '../journey-herd-claim';
import { newJourney, stepJourney } from '../journey';
import type { HerdClaim, JourneyCommand, JourneyIntent, JourneyState } from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { HERDS } from '../rules-war';
import { hoursPerTick, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Cizí stádo bez pasáka (plán 2026-12-08-captives-forest-herds – Úloha 14; groups.md, řádky 49
// a 54): člověk jiné výpravy, který u stáda bez pasáka stojí, si ho vezme – výprava stáda dostane
// nárok (`herd-claim`), v příštím taktu kusy odebere a předá jeho výpravě (`adopt` s `animals`).

const CELL = { x: 0, y: 0 };
const LHOTA = { villageId: 'lhota', name: 'Lhota', cell: CELL, pos: { x: 5, z: 5 } };
const BROD = { villageId: 'brod', name: 'Brod', cell: CELL, pos: { x: -300, z: 5 } };
const FIELD: Pos = { x: 205, z: 5 };
const BY_FIELD: Pos = { x: 208, z: 5 };
const HOME_TICKS = Math.round((HERDS.strayHomeDays * 24) / hoursPerTick(clock));

const man = (id: number): Person => kin({ id, age: 30, sex: 'male' }, SUMMER);

const villages = (): Record<string, VillageState> => ({
  lhota: village([man(1), man(2)]),
  brod: village([man(1)]),
  kral: village([man(1)]),
});

function worldOf(herdsFrom: JourneyState | null = null): CampaignWorld {
  const vs = villages();
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
    herdsOn: (cell) => (herdsFrom === null ? [] : strayHerdsIn(herdsFrom, cell)),
  };
}

function journey(
  id: string,
  playerId: string,
  home: typeof LHOTA,
  people: readonly number[],
): JourneyState {
  return newJourney(
    {
      id,
      seed: 42,
      playerId,
      houseId: `h-${playerId}`,
      home,
      recruits: people.map((personId) => ({
        ref: { villageId: home.villageId, personId },
        lord: personId === 1,
        strength: 1,
        fight: 50,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
}

const intent = (
  tick: number,
  seq: number,
  byPlayer: string,
  body: JourneyCommand,
): JourneyIntent => ({ tick, seq, byPlayer, body });

const go = (pos: Pos, extra: Partial<Extract<JourneyCommand, { kind: 'order' }>> = {}) =>
  ({ kind: 'order', order: { kind: 'go', pos, cell: CELL }, ...extra }) as const;

interface Run {
  state: JourneyState;
  events: NewVillageEvent[];
  commands: FightCommand[];
  adoptions: UnitAdoption[];
}

function run(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  world: CampaignWorld,
  going: (s: JourneyState) => boolean,
  max = 6000,
): Run {
  let current = state;
  const out: Omit<Run, 'state'> = { events: [], commands: [], adoptions: [] };
  for (let i = 0; i < max && going(current); i++) {
    const step = stepJourney(current, current.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    out.events.push(...step.villageEvents);
    out.commands.push(...(step.journeyCommands ?? []));
    out.adoptions.push(...(step.adoptions ?? []));
    current = step.state;
  }
  return { state: current, ...out };
}

/** Výprava A (p1, Lhota): muži 1–2 dovedli 6 ovcí na louku a odešli domů – stádo tam stojí samo. */
function herdLeft(): JourneyState {
  const s = journey('j1', 'p1', LHOTA, [1, 2]);
  addAnimals(s, 'lhota', { sheep: 6 }, 0);
  const world = worldOf();
  const field = run(
    s,
    [intent(LAUNCH + 1, 1, 'p1', go(FIELD))],
    world,
    (x) => x.tick < LAUNCH + 2 || x.groups.some((g) => !g.arrived),
  ).state;
  const home = intent(field.tick + 1, 1, 'p1', {
    kind: 'order',
    order: { kind: 'home' },
    people: [1, 2],
    animals: [],
  });
  return run(field, [home], world, (x) => x.members.length > 0).state;
}

/** Výprava A, jejíž lidé odešli jen o 50 m dál – stádo bez pasáka stojí na louce. */
function herdLeftNearby(): JourneyState {
  const s = journey('j1', 'p1', LHOTA, [1, 2]);
  addAnimals(s, 'lhota', { sheep: 6 }, 0);
  const world = worldOf();
  const field = run(
    s,
    [intent(LAUNCH + 1, 1, 'p1', go(FIELD))],
    world,
    (x) => x.tick < LAUNCH + 2 || x.groups.some((g) => !g.arrived),
  ).state;
  const away = intent(
    field.tick + 1,
    1,
    'p1',
    go({ x: 255, z: 5 }, { people: [1, 2], animals: [] }),
  );
  return run(
    field,
    [away],
    world,
    (x) => x.tick < field.tick + 2 || x.groups.some((g) => !g.arrived),
  ).state;
}

const strayGroup = (s: JourneyState): number => s.groups.find((g) => isStray(s, g))!.id;

/** Muž 1 Brodu (výprava B, p2) dojde ke stádu na louce a stojí u něj. */
function claimant(herds: JourneyState, to: Pos = BY_FIELD): Run {
  const b = journey('j2', 'p2', BROD, [1]);
  return run(
    b,
    [intent(LAUNCH + 1, 1, 'p2', go(to))],
    worldOf(herds),
    (x) => x.tick < LAUNCH + 2 || x.groups.some((g) => !g.arrived),
  );
}

const claimBy = (playerId: string, villageId: string, group: number, at = BY_FIELD): HerdClaim => ({
  kind: 'herd-claim',
  group,
  by: { playerId, villageId, person: { villageId, personId: 1 }, cell: CELL, pos: at },
});

describe('Cizí stádo bez pasáka (Úloha 14)', () => {
  it('fakta: stádo bez pasáka na mapě vidět je, stádo s pasákem ne', () => {
    const left = herdLeft();
    expect(strayHerdsIn(left, CELL)).toEqual([
      { journeyId: 'j1', group: strayGroup(left), cell: CELL, pos: FIELD, animals: 6 },
    ]);
    expect(strayHerdsIn(left, { x: 1, y: 0 })).toEqual([]);
    const herded = journey('j1', 'p1', LHOTA, [1]);
    addAnimals(herded, 'lhota', { sheep: 2 }, 0);
    expect(strayHerdsIn(herded, CELL)).toEqual([]);
  });

  it('člověk výpravy B dojde ke stádu A → A dostane herd-claim, v příštím taktu předá kusy B', () => {
    const a = herdLeft();
    const group = strayGroup(a);
    const b = claimant(a);
    expect(b.commands).toEqual([
      {
        journeyId: 'j1',
        tick: expect.any(Number) as number,
        body: {
          kind: 'herd-claim',
          group,
          by: {
            playerId: 'p2',
            villageId: 'brod',
            person: { villageId: 'brod', personId: 1 },
            cell: CELL,
            pos: BY_FIELD,
          },
        },
      },
    ]);
    // nárok se neopakuje, dokud stádo ve faktech je
    const more = run(b.state, [], worldOf(a), (x) => x.tick < b.state.tick + 5);
    expect(more.commands).toEqual([]);

    const claim = intent(a.tick + 1, 1, 'p1', b.commands[0]!.body);
    const given = run(a, [claim], worldOf(), (x) => x.tick < a.tick + 1);
    expect(given.state.animals ?? []).toEqual([]);
    expect(given.state.phase).toBe('done');
    expect(given.adoptions).toEqual([
      {
        playerId: 'p2',
        villageId: 'brod',
        tick: a.tick + 1,
        body: {
          kind: 'adopt',
          adoptId: `herd:j1:${group}:${a.tick + 1}`,
          cell: CELL,
          pos: FIELD,
          people: [],
          animals: Array.from({ length: 6 }, () => ({ species: 'sheep', villageId: 'brod' })),
          herder: { villageId: 'brod', personId: 1 },
        },
      },
    ]);

    // B kusy přijme do hloučku toho člověka; doručené dvakrát – kusy jednou (Review Focus 4)
    const body = given.adoptions[0]!.body;
    const t = b.state.tick + 1;
    const took = run(
      b.state,
      [intent(t, 1, 'p2', body), intent(t + 1, 1, 'p2', body)],
      worldOf(),
      (x) => x.tick < t + 2,
    ).state;
    const herder = took.members.find((m) => m.ref.personId === 1)!.group;
    expect(herdOf(took, herder)).toHaveLength(6);
    expect(took.animals).toHaveLength(6);
    expect(took.animals!.every((x) => x.villageId === 'brod')).toBe(true);

    // pasák jde domů do Brodu – kusy se sečtou tam
    const home = run(
      took,
      [intent(took.tick + 1, 1, 'p2', { kind: 'order', order: { kind: 'home' } })],
      worldOf(),
      (x) => x.phase !== 'done',
    );
    expect(home.events.filter((e) => e.body.kind === 'herd-in').map((e) => e.villageId)).toEqual([
      'brod',
    ]);
  });

  it('dva nároky téhož taktu – vyhraje první v pořadí záměrů, druhý nic', () => {
    const a = herdLeft();
    const group = strayGroup(a);
    const t = a.tick + 1;
    const r = run(
      a,
      [
        intent(t, 1, 'p1', claimBy('p3', 'kral', group)),
        intent(t, 2, 'p1', claimBy('p2', 'brod', group)),
      ],
      worldOf(),
      (x) => x.tick < t,
    );
    expect(r.adoptions.map((x) => x.playerId)).toEqual(['p3']);
    expect(r.adoptions[0]!.body.animals).toHaveLength(6);
  });

  it('stádo mezitím dostalo vlastního pasáka – nárok nic', () => {
    const a = herdLeftNearby();
    const group = strayGroup(a);
    const back = intent(a.tick + 1, 1, 'p1', go(FIELD, { people: [1] }));
    const claim = intent(a.tick + 60, 1, 'p1', claimBy('p2', 'brod', group));
    const r = run(a, [back, claim], worldOf(), (x) => x.tick < a.tick + 61);
    expect(r.adoptions).toEqual([]);
    const herder = r.state.members.find((m) => m.ref.personId === 1)!.group;
    expect(herdOf(r.state, herder)).toHaveLength(6);
  });

  it('stádo mezitím šlo domů – nárok nic', () => {
    const a = herdLeft();
    const group = strayGroup(a);
    const claim = intent(a.tick + HOME_TICKS + 5, 1, 'p1', claimBy('p2', 'brod', group));
    const r = run(a, [claim], worldOf(), (x) => x.tick < a.tick + HOME_TICKS + 5);
    expect(r.adoptions).toEqual([]);
    expect(r.state.animals).toHaveLength(6);
  });

  it('nárok z místa dál než herderM od stáda – nic', () => {
    const a = herdLeft();
    const claim = intent(
      a.tick + 1,
      1,
      'p1',
      claimBy('p2', 'brod', strayGroup(a), { x: 230, z: 5 }),
    );
    const r = run(a, [claim], worldOf(), (x) => x.tick < a.tick + 1);
    expect(r.adoptions).toEqual([]);
  });

  it('stádo s pasákem si cizí nevezme (řádek 54)', () => {
    const a = journey('j1', 'p1', LHOTA, [1]);
    addAnimals(a, 'lhota', { sheep: 6 }, 0);
    const field = run(
      a,
      [intent(LAUNCH + 1, 1, 'p1', go(FIELD))],
      worldOf(),
      (x) => x.tick < LAUNCH + 2 || x.groups.some((g) => !g.arrived),
    ).state;
    expect(claimant(field).commands).toEqual([]);
    // podvržený nárok na hlouček s pasákem – nic
    const g = field.members[0]!.group;
    const r = run(
      field,
      [intent(field.tick + 1, 1, 'p1', claimBy('p2', 'brod', g, FIELD))],
      worldOf(),
      (x) => x.tick < field.tick + 1,
    );
    expect(r.adoptions).toEqual([]);
    expect(r.state.animals).toHaveLength(6);
  });

  it('kdo stádo převzal, odešel – kusy stojí u B bez pasáka a po 3 dnech jdou do vsi B', () => {
    const a = herdLeft();
    const b = claimant(a);
    const given = run(
      a,
      [intent(a.tick + 1, 1, 'p1', b.commands[0]!.body)],
      worldOf(),
      (x) => x.tick < a.tick + 1,
    );
    const body = given.adoptions[0]!.body;
    // muž 1 Brodu mezitím odešel z louky
    const gone = intent(b.state.tick + 1, 1, 'p2', go({ x: -100, z: 5 }));
    const r = run(
      b.state,
      [gone, intent(b.state.tick + 20, 1, 'p2', body)],
      worldOf(),
      (x) => x.phase !== 'done',
    );
    const herdIns = r.events.filter((e) => e.body.kind === 'herd-in');
    expect(herdIns.map((e) => [e.villageId, e.body])).toEqual([
      ['brod', { kind: 'herd-in', refId: 'j2', livestock: { sheep: 6, goat: 0, pig: 0, cow: 0 } }],
    ]);
  });

  it('vcelku = po 1 / 7 / 40 taktech přes JSON (nárok)', () => {
    const a = herdLeft();
    const b = journey('j2', 'p2', BROD, [1]);
    const intents = [intent(LAUNCH + 1, 1, 'p2', go(BY_FIELD))];
    const to = LAUNCH + 700;
    const whole = stepJourney(b, to, intents, worldOf(a));
    for (const chunk of [1, 7, 40]) {
      let s = b;
      const commands: FightCommand[] = [];
      while (s.tick < to) {
        const step = stepJourney(s, Math.min(to, s.tick + chunk), intents, worldOf(a));
        commands.push(...(step.journeyCommands ?? []));
        s = JSON.parse(JSON.stringify(step.state)) as JourneyState;
      }
      expect(s).toEqual(JSON.parse(JSON.stringify(whole.state)));
      expect(commands).toEqual(whole.journeyCommands ?? []);
    }
    expect(whole.journeyCommands).toHaveLength(1);
  });
});
