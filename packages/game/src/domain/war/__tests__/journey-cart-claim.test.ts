import { describe, expect, it } from 'vitest';
import { applyInboxDay, type NewVillageEvent, type VillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Person, VillageState } from '../../village/types';
import type { CampaignWorld, FightCommand, UnitAdoption } from '../campaign-types';
import { newJourney, stepJourney } from '../journey';
import { journeyCarts } from '../journey-carts';
import { cartOnly } from '../journey-cart-stand';
import { strayHerdsIn } from '../journey-herd-claim';
import type { JourneyCommand, JourneyIntent, JourneyState } from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Cizí výprava odvede vůz bez vozky (groups.md – Doplnění 10. 12. 2026, vozy u hustého lesa): stejná
// cesta jako u cizího stáda bez pasáka (`herd-claim` → `adopt`), jen s vozy: i s nákladem
// a spřežením přejdou do výpravy, která je vzala; původní ves o ně přijde (`cart-lost`), ves
// odvádějící je dostane jako kořist (`cart-won`).

const CELL = { x: 0, y: 0 };
const LHOTA = { villageId: 'lhota', name: 'Lhota', cell: CELL, pos: { x: 5, z: 5 } };
const BROD = { villageId: 'brod', name: 'Brod', cell: CELL, pos: { x: -300, z: 5 } };
const FIELD: Pos = { x: 205, z: 5 };
const BY_FIELD: Pos = { x: 208, z: 5 };

const man = (id: number): Person => kin({ id, age: 30, sex: 'male' }, SUMMER);

const villages = (): Record<string, VillageState> => ({
  lhota: village([man(1), man(2)]),
  brod: village([man(1)]),
});

function worldOf(from: JourneyState | null = null): CampaignWorld {
  const vs = villages();
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
    herdsOn: (cell) => (from === null ? [] : strayHerdsIn(from, cell)),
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

const go = (pos: Pos) => ({ kind: 'order', order: { kind: 'go', pos, cell: CELL } }) as const;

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

/** Výprava A (p1, Lhota): muži 1–2 nechali na louce dvoukolák s 30 kg jídla a 5 kg kořisti. */
function cartLeft(): JourneyState {
  const s = journey('j1', 'p1', LHOTA, [1, 2]);
  const world = worldOf();
  const field = run(
    s,
    [intent(LAUNCH + 1, 1, 'p1', go(FIELD))],
    world,
    (x) => x.tick < LAUNCH + 2 || x.groups.some((g) => !g.arrived),
  ).state;
  const own = field.groups[0]!;
  const stand = {
    ...structuredClone(own),
    id: field.nextId + 1,
    party: field.nextId,
    arrived: true,
  };
  field.nextId += 2;
  field.parties.push({ id: stand.party, phase: 'out', arrivedTick: field.tick });
  field.groups.push(stand);
  field.carts = [
    { cartId: 7, kind: 'two-wheel', group: stand.id, foodKg: 30, lootKg: 5, builtDay: 40 },
  ];
  const home = intent(field.tick + 1, 1, 'p1', {
    kind: 'order',
    order: { kind: 'home' },
    people: [1, 2],
    animals: [],
  });
  return run(field, [home], world, (x) => x.members.length > 0).state;
}

const standId = (s: JourneyState): number => s.groups.find((g) => cartOnly(s, g))!.id;

function claimant(left: JourneyState, to: Pos = BY_FIELD): Run {
  return run(
    journey('j2', 'p2', BROD, [1]),
    [intent(LAUNCH + 1, 1, 'p2', go(to))],
    worldOf(left),
    (x) => x.tick < LAUNCH + 2 || x.groups.some((g) => !g.arrived),
  );
}

const apply = (state: VillageState, body: VillageEvent['body']): void => {
  applyInboxDay(state, 100, [{ id: 'e', villageId: 'x', day: 100, seq: 1, body }]);
};

describe('Cizí vůz bez vozky (groups.md – Doplnění 10. 12. 2026)', () => {
  it('fakta: vůz bez vozky na mapě vidět je, s vozkou ne', () => {
    const left = cartLeft();
    expect(strayHerdsIn(left, CELL)).toEqual([
      {
        journeyId: 'j1',
        group: standId(left),
        cell: CELL,
        pos: FIELD,
        animals: 0,
        carts: 1,
        tick: left.tick,
      },
    ]);
    const driven = journey('j1', 'p1', LHOTA, [1]);
    driven.carts = [{ cartId: 7, kind: 'two-wheel', group: driven.groups[0]!.id, foodKg: 1 }];
    expect(strayHerdsIn(driven, CELL)).toEqual([]);
  });

  it('člověk cizí výpravy dojde k vozu → herd-claim, předání vozu i s nákladem, ves o vůz přijde', () => {
    const a = cartLeft();
    const group = standId(a);
    const b = claimant(a);
    expect(b.commands.map((c) => [c.journeyId, c.body.kind])).toEqual([['j1', 'herd-claim']]);

    const t = a.tick + 1;
    const given = run(a, [intent(t, 1, 'p1', b.commands[0]!.body)], worldOf(), (x) => x.tick < t);
    expect(journeyCarts(given.state)).toEqual([]);
    expect(given.state.phase).toBe('done');
    expect(given.events.filter((e) => e.body.kind === 'cart-lost')).toEqual([
      expect.objectContaining({
        villageId: 'lhota',
        body: { kind: 'cart-lost', refId: 'j1', cartIds: [7] },
      }),
    ]);
    expect(given.adoptions).toEqual([
      {
        playerId: 'p2',
        villageId: 'brod',
        tick: t,
        body: {
          kind: 'adopt',
          adoptId: `herd:j1:${group}:${t}`,
          cell: CELL,
          pos: FIELD,
          people: [],
          animals: [],
          carts: [{ kind: 'two-wheel', foodKg: 30, lootKg: 5, builtDay: 40 }],
          herder: { villageId: 'brod', personId: 1 },
        },
      },
    ]);

    // B vůz přijme do hloučku člověka; doručené dvakrát – vůz jednou
    const body = given.adoptions[0]!.body;
    const u = b.state.tick + 1;
    const took = run(
      b.state,
      [intent(u, 1, 'p2', body), intent(u + 1, 1, 'p2', body)],
      worldOf(),
      (x) => x.tick < u + 2,
    ).state;
    const herder = took.members.find((m) => m.ref.personId === 1)!.group;
    expect(journeyCarts(took)).toHaveLength(1);
    expect(journeyCarts(took)[0]).toMatchObject({
      group: herder,
      kind: 'two-wheel',
      won: true,
      builtDay: 40,
    });

    // domů do Brodu: jídlo i kořist s ním, vůz je kořist vsi (cart-won) – ne vrácený vůz
    const home = run(
      took,
      [intent(took.tick + 1, 1, 'p2', { kind: 'order', order: { kind: 'home' } })],
      worldOf(),
      (x) => x.phase !== 'done',
    );
    const won = home.events.filter((e) => e.body.kind === 'cart-won');
    expect(won).toHaveLength(1);
    expect(won[0]).toMatchObject({
      villageId: 'brod',
      body: { kinds: ['two-wheel'], builtDays: [40] },
    });
    const away = home.events.filter((e) => e.body.kind === 'away-ends');
    expect(away.every((e) => e.body.kind === 'away-ends' && e.body.cartIds === undefined)).toBe(
      true,
    );
  });

  it('vypřažený vůz (spřežení v lese) cizí výprava neodvede', () => {
    const a = cartLeft();
    for (const c of journeyCarts(a)) c.unyoked = true;
    expect(strayHerdsIn(a, CELL)).toEqual([]);
  });

  it('nárok podruhé (vůz už je pryč) nic, jen první vezme', () => {
    const a = cartLeft();
    const claim = {
      kind: 'herd-claim',
      group: standId(a),
      by: {
        playerId: 'p2',
        villageId: 'brod',
        person: { villageId: 'brod', personId: 1 },
        cell: CELL,
        pos: BY_FIELD,
      },
    } as const;
    const t = a.tick + 1;
    const r = run(
      a,
      [
        intent(t, 1, 'p1', claim),
        intent(t, 2, 'p1', { ...claim, by: { ...claim.by, playerId: 'p3' } }),
      ],
      worldOf(),
      (x) => x.tick < t,
    );
    expect(r.adoptions.map((x) => x.playerId)).toEqual(['p2']);
  });

  it('vlastní člověk vůz vzal dřív – nárok cizího nic', () => {
    const a = cartLeft();
    const claim = {
      kind: 'herd-claim',
      group: standId(a),
      by: {
        playerId: 'p2',
        villageId: 'brod',
        person: { villageId: 'brod', personId: 1 },
        cell: CELL,
        pos: { x: 400, z: 5 },
      },
    } as const;
    const t = a.tick + 1;
    const r = run(a, [intent(t, 1, 'p1', claim)], worldOf(), (x) => x.tick < t);
    expect(r.adoptions).toEqual([]);
    expect(journeyCarts(r.state)).toHaveLength(1);
  });

  it('události: cart-lost odebere vůz vsi, cart-won přidá nový', () => {
    const vs = villages();
    const lhota = vs.lhota!;
    lhota.carts = [
      { id: 7, kind: 'two-wheel', builtDay: 0, journeyId: 'j1' },
      { id: 8, kind: 'two-wheel', builtDay: 0 },
    ];
    apply(lhota, { kind: 'cart-lost', refId: 'j1', cartIds: [7] });
    apply(lhota, { kind: 'cart-lost', refId: 'j1', cartIds: [7] });
    expect(lhota.carts.map((c) => c.id)).toEqual([8]);
    const brod = vs.brod!;
    apply(brod, { kind: 'cart-won', kinds: ['two-wheel'], builtDays: [40] });
    // vůz se odvedením neomladí – nese své stáří (oprava 10. 12. 2026)
    expect(brod.carts).toEqual([expect.objectContaining({ kind: 'two-wheel', builtDay: 40 })]);
    // starší událost bez stáří: jako nový ke dni události
    lhota.carts = [];
    apply(lhota, { kind: 'cart-won', kinds: ['two-wheel'] });
    expect(lhota.carts).toEqual([expect.objectContaining({ builtDay: 100 })]);
  });
});
