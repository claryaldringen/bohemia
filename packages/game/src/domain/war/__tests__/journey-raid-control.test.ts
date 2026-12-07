import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Person, VillageState } from '../../village/types';
import type { Fighter } from '../battle';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type { JourneyCommand, JourneyIntent, JourneyState, VillageTarget } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { msOfTick } from '../ticks';
import { flat, LAUNCH, SUMMER, world as clock } from './campaign-fixtures';

// Řízení mužů v nájezdu skupiny na ves (groups.md, bod 7 – Martin 7. 12. 2026: „Obránce by měl
// řídit svoje lidi v boji stejně jako útočník a stejně jako je tomu v klasických realtimových
// strategiích, třeba v 0AD.“): útočník dá svému muži v nájezdu za cíl konkrétního vesničana nebo ho
// z nájezdu vyvede, obránce (hráč napadené vsi) řídí své vesničany v boji – záměr `defend-raid` do
// výpravy útočníka; cizí hráč nic.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
const TARGET_MAP: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
const T: VillageTarget = {
  kind: 'village',
  villageId: 'knezice',
  name: 'Kněžice',
  cell: CELL,
  pos: { x: -880, z: 30 },
  houseId: 'h2',
};

const man = (id: number, age = 30): Person => kin({ id, age, sex: 'male' }, SUMMER);

/** Kněžice: tři muži u jednoho domu – přesile dvou útočníků se nevzdají, brání se. */
function knezice(): VillageState {
  const v = village([man(1), man(4, 25), man(5, 35)], undefined, {
    lastDay: SUMMER,
    storesKg: 1000,
    defense: { stance: 'defend' },
  });
  v.dwellings[0]!.position = { x: -860, z: 30, rotation: 0 };
  return v;
}

const VILLAGES: Record<string, VillageState> = {
  lhota: village([man(1, 40), man(2), man(3)], undefined, { lastDay: SUMMER }),
  knezice: knezice(),
};

const world: CampaignWorld = {
  clock,
  landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? TARGET_MAP : MEADOW),
  villageAt: (id) => VILLAGES[id] ?? null,
  villageGone: (id) => !(id in VILLAGES),
  grids: new MarchGridMemo(),
  alarmOf: (id) =>
    id === 'knezice'
      ? { playerId: 'p2', npc: false, houseId: 'h2' }
      : { playerId: 'p1', npc: false, houseId: 'h1' },
};

/** Výprava `j1` hráče p1 (lidé 1–3 Lhoty) stojí na mapě Kněžic 300 m od vsi. */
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
    g.pos = { x: -580, z: 30 };
    g.goal = null;
    g.arrived = true;
  }
  return s;
}

function command(tick: number, seq: number, body: JourneyCommand, byPlayer = 'p1'): JourneyIntent {
  return { tick, seq, byPlayer, body };
}

/** Po taktu, dokud platí `going` (nejvýš `max` taktů). */
function stepWhile(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  going: (s: JourneyState) => boolean,
  max = 3000,
): JourneyState {
  let current = state;
  for (let i = 0; i < max && going(current) && !journeyFinished(current); i++) {
    const step = stepJourney(current, current.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    current = step.state;
  }
  return current;
}

/** Bojovník v boji nájezdu – útočník podle id osoby Lhoty, obránce `d:<id>`. */
function attacker(s: JourneyState, personId: number): Fighter | undefined {
  const raid = s.raids![0]!;
  const i = raid.people.indexOf(personId);
  return raid.battle!.fighters.find((f) => f.id === `a:${i}`);
}
const defender = (s: JourneyState, personId: number): Fighter | undefined =>
  s.raids![0]!.battle!.fighters.find((f) => f.id === `d:${personId}`);

const ATTACK = command(LAUNCH + 1, 1, { kind: 'attack', people: [2, 3], target: T });
const opened = (s: JourneyState): boolean => s.raids?.[0]?.battle !== undefined;

/** Nájezd lidí 2 a 3 na Kněžice s otevřeným bojem (bojovníci obou stran stojí). */
function battle(): JourneyState {
  const s = stepWhile(journey(), [ATTACK], (x) => !opened(x));
  expect(s.raids![0]!.battle!.outcome).toBe('ongoing');
  expect(defender(s, 1)?.state).toBe('fight');
  return s;
}

/** Jeden takt se záměry `bodies` (za hráče `byPlayer`). */
function next(s: JourneyState, bodies: JourneyCommand[], byPlayer = 'p1'): JourneyState {
  const intents = bodies.map((b, i) => command(s.tick + 1, i + 1, b, byPlayer));
  return stepJourney(s, s.tick + 1, intents, world).state;
}

describe('Útočník řídí své muže v nájezdu', () => {
  const start = battle();

  it('Útok na vesničana – muž ho napadne a z nájezdu neodejde', () => {
    const s = next(start, [{ kind: 'attack', people: [3], target: { ...T, personId: 1 } }]);
    const f = attacker(s, 3)!;
    expect(f.controlled).toBe(true);
    expect(f.chosen).toBe('d:1');
    expect(s.raids![0]!.people).toEqual(start.raids![0]!.people);
    expect(s.raids![0]!.parties).toEqual(start.raids![0]!.parties);
    // druhý muž bojuje dál sám
    expect(attacker(s, 2)!.controlled).toBe(false);
  });

  it('Útok na ves bez vesničana – muž v nájezdu bojuje dál sám, nájezd se nemění', () => {
    const s = next(start, [{ kind: 'attack', people: [3], target: T }]);
    expect(attacker(s, 3)!.controlled).toBe(false);
    expect(attacker(s, 3)!.state).toBe('fight');
    expect(s.raids![0]!.people).toEqual(start.raids![0]!.people);
    expect(s.raids![0]!.parties).toEqual(start.raids![0]!.parties);
  });

  it('Jdi jednomu muži – z nájezdu odejde, druhý bojuje dál', () => {
    const go = { kind: 'go', cell: CELL, pos: { x: -500, z: 30 } } as const;
    const s = next(start, [{ kind: 'order', order: go, people: [3] }]);
    expect(attacker(s, 3)!.state).toBe('fled');
    expect(attacker(s, 2)!.state).toBe('fight');
    expect(s.raids![0]!.battle!.outcome).toBe('ongoing');
  });
});

describe('Obránce řídí své vesničany v boji nájezdu (defend-raid)', () => {
  const start = battle();
  const raidId = start.raids![0]!.id;
  const defend = (
    people: number[],
    order: Extract<JourneyCommand, { kind: 'defend-raid' }>['order'],
  ): JourneyCommand => ({
    kind: 'defend-raid',
    raidId,
    villageId: 'knezice',
    people,
    order,
  });

  it('Útok na útočníka – vesničan ho napadne', () => {
    const s = next(start, [defend([1], { kind: 'attack', personId: 3 })], 'p2');
    const f = defender(s, 1)!;
    expect(f.controlled).toBe(true);
    expect(f.chosen).toBe(attacker(s, 3)!.id);
    expect(defender(s, 4)!.controlled).toBe(false);
  });

  it('Jdi – vesničan jde v boji na místo; Domů – brání se zase sám', () => {
    const to = { x: -840, z: 60 };
    const s = next(start, [defend([1, 4], { kind: 'go', pos: to })], 'p2');
    for (const id of [1, 4]) {
      expect(defender(s, id)!.controlled).toBe(true);
      expect(defender(s, id)!.state).not.toBe('fled');
    }
    expect(defender(s, 1)!.goal ?? to).toEqual(to);
    const back = next(s, [defend([1], { kind: 'home' })], 'p2');
    expect(defender(back, 1)!.controlled).toBe(false);
    expect(defender(back, 1)!.goal).toBeNull();
    expect(defender(back, 4)!.controlled).toBe(true);
  });

  it('cizí hráč, útočník, neznámý nájezd či cizí ves – nic', () => {
    const cases: [JourneyCommand, string][] = [
      [defend([1], { kind: 'attack', personId: 3 }), 'p3'],
      [defend([1], { kind: 'attack', personId: 3 }), 'p1'],
      [
        { ...defend([1], { kind: 'attack', personId: 3 }), raidId: raidId + 1 } as JourneyCommand,
        'p2',
      ],
      [
        { ...defend([1], { kind: 'attack', personId: 3 }), villageId: 'lhota' } as JourneyCommand,
        'p2',
      ],
    ];
    for (const [body, by] of cases) {
      const s = next(start, [body], by);
      expect(defender(s, 1)!.controlled).toBe(false);
    }
  });

  it('vcelku = po kouscích', () => {
    const intents = [
      command(start.tick + 2, 1, defend([1], { kind: 'attack', personId: 2 }), 'p2'),
      command(start.tick + 5, 2, defend([4], { kind: 'go', pos: { x: -850, z: 50 } }), 'p2'),
      command(start.tick + 7, 3, { kind: 'attack', people: [3], target: { ...T, personId: 5 } }),
    ];
    const whole = stepJourney(start, start.tick + 40, intents, world).state;
    let pieces = start;
    for (const to of [start.tick + 3, start.tick + 6, start.tick + 20, start.tick + 40]) {
      pieces = stepJourney(pieces, to, intents, world).state;
    }
    expect(pieces).toEqual(whole);
  });
});
