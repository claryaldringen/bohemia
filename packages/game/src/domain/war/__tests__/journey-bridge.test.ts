import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import { cutBridge } from '../../village/bridges/bridge';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { WOODEN_BRIDGE } from '../../village/rules/rules-bridges';
import type { Bridge, Person, VillageState } from '../../village/types';
import type { CampaignAttack, CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { bridgeCutAt, bridgeCutSpot } from '../journey-bridge';
import type { BridgeTarget, JourneyCommand, JourneyIntent, JourneyState } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { WAR } from '../rules-war';
import { hoursPerTick, msOfTick } from '../ticks';
import { flat, LAUNCH, SUMMER, world as clock } from './campaign-fixtures';

// Útok skupiny na most (bridges.md – Zničení ve válce; Martin 8. 12. 2026: „U mostu ať přesekají
// pilíře - i řeka se svažuje do hloubky a proudu postupně“): skupina dojde k pilíři u bližšího
// konce mostu, kde je voda ještě mělká, a seká; hotovo – most se zřítí (událost vsi, které patří),
// válka prvním útokem. Kamenný most zničit nejde. Kdo je v boji, neseká.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
const TARGET_MAP: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
const ENDS: Bridge['ends'] = [
  [-540, 60],
  [-540, 90],
];

const man = (id: number, age = 30): Person => kin({ id, age, sex: 'male' }, SUMMER);

function knezice(kind: Bridge['kind'] = 'wood', gone = false): VillageState {
  const v = village([man(1), man(2)], undefined, { lastDay: SUMMER });
  v.bridges = [
    { id: 7, kind, ends: ENDS, builtDay: SUMMER - 400, ...(gone ? { goneDay: SUMMER - 5 } : {}) },
  ];
  return v;
}

function worldOf(target: VillageState): CampaignWorld {
  const villages: Record<string, VillageState> = {
    lhota: village([man(1, 40), man(2), man(3)], undefined, { lastDay: SUMMER }),
    knezice: target,
  };
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? TARGET_MAP : MEADOW),
    villageAt: (id) => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    grids: new MarchGridMemo(),
  };
}

const T: BridgeTarget = {
  kind: 'bridge',
  villageId: 'knezice',
  bridgeId: 7,
  houseId: 'h2',
  cell: CELL,
  pos: { x: -540, z: 60 },
};

/** Výprava `j1` (lidé 1–3 Lhoty) stojí na mapě Kněžic ≈ 50 m od mostu. */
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

function command(tick: number, seq: number, body: JourneyCommand): JourneyIntent {
  return { tick, seq, byPlayer: 'p1', body };
}

const ATTACK = command(LAUNCH + 1, 1, { kind: 'attack', target: T });

interface Run {
  state: JourneyState;
  events: NewVillageEvent[];
  attacks: CampaignAttack[];
}

/** Po jednom taktu `n` taktů (nebo do konce výpravy). */
function run(world: CampaignWorld, intents: readonly JourneyIntent[], n: number): Run {
  let state = journey();
  const events: NewVillageEvent[] = [];
  const attacks: CampaignAttack[] = [];
  for (let i = 0; i < n && !journeyFinished(state); i++) {
    const step = stepJourney(state, state.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    attacks.push(...(step.attacks ?? []));
    state = step.state;
  }
  return { state, events, attacks };
}

const cuts = (r: Run): NewVillageEvent[] => r.events.filter((e) => e.body.kind === 'bridge-cut');
/** Takty sekání, než most padne (3 muži). */
const CUT_TICKS = Math.ceil(WOODEN_BRIDGE.cutManHours / (3 * hoursPerTick(clock)));

describe('Útok skupiny na most – přeseknou pilíře', () => {
  it('místo u pilíře je konec mostu blíž ke skupině', () => {
    expect(bridgeCutSpot(ENDS, { x: -580, z: 30 })).toEqual({ x: -540, z: 60 });
    expect(bridgeCutSpot(ENDS, { x: -500, z: 200 })).toEqual({ x: -540, z: 90 });
  });

  it('skupina dojde k pilíři, seká a most se zřítí – událost vsi jednou, válka prvním útokem', () => {
    const r = run(worldOf(knezice()), [ATTACK], 400);
    expect(cuts(r)).toHaveLength(1);
    expect(cuts(r)[0]).toMatchObject({
      villageId: 'knezice',
      body: { kind: 'bridge-cut', journeyId: 'j1', bridgeId: 7 },
    });
    expect(r.attacks).toEqual([
      { defenderHouseId: 'h2', defenderVillageId: expect.any(String), day: expect.any(Number) },
    ]);
    // most padl – útok skončil, skupina stojí u pilíře
    expect(r.state.parties[0]!.attack).toBeUndefined();
    const g = r.state.groups[0]!;
    const d = Math.hypot(g.pos.x - T.pos.x, g.pos.z - T.pos.z);
    expect(d).toBeLessThanOrEqual(WAR.bridge.reachM);
  });

  it('pohled: pilíř, u kterého hlouček seká – jen v dosahu a dokud most nepadl', () => {
    const world = worldOf(knezice());
    // před útokem nic, hlouček daleko od pilíře také nic
    let state = journey();
    expect(bridgeCutAt(state, state.groups[0]!)).toBeNull();
    let seen: { x: number; z: number } | null = null;
    for (let i = 0; i < 400 && !journeyFinished(state); i++) {
      const step = stepJourney(state, state.tick + 1, [ATTACK], world);
      state = step.state;
      const g = state.groups[0]!;
      const at = bridgeCutAt(state, g);
      const d = Math.hypot(g.pos.x - T.pos.x, g.pos.z - T.pos.z);
      if (state.parties[0]!.attack && d <= WAR.bridge.reachM) expect(at).toEqual(T.pos);
      else expect(at).toBeNull();
      seen ??= at;
      if (step.villageEvents.some((e) => e.body.kind === 'bridge-cut')) break;
    }
    expect(seen).toEqual(T.pos);
    // most padl – útok skončil, hlouček u pilíře už neseká
    expect(bridgeCutAt(state, state.groups[0]!)).toBeNull();
  });

  it('práce v člověkohodinách: tři muži sekají `cutManHours` ÷ (3 × hodin taktu) taktů', () => {
    const world = worldOf(knezice());
    let state = journey();
    let started = -1;
    let fell = -1;
    for (let i = 0; i < 400 && fell < 0; i++) {
      const step = stepJourney(state, state.tick + 1, [ATTACK], world);
      state = step.state;
      if (started < 0 && (step.attacks ?? []).length > 0) started = state.tick;
      const cut = step.villageEvents.find((e) => e.body.kind === 'bridge-cut');
      if (cut) {
        fell = state.tick;
        // ves dostane pád mostu na následující den (jako výsledek nájezdu)
        expect(cut.day).toBe(state.day + 1);
      }
    }
    expect(started).toBeGreaterThan(0);
    // první takt sekání je takt začátku
    expect(fell - started + 1).toBe(CUT_TICKS);
  });

  it('kamenný ani zaniklý most zničit nejde – útok skončí bez události', () => {
    for (const target of [knezice('stone'), knezice('wood', true)]) {
      const r = run(worldOf(target), [ATTACK], 200);
      expect(cuts(r)).toEqual([]);
      expect(r.attacks).toEqual([]);
      expect(r.state.parties[0]!.attack).toBeUndefined();
    }
  });

  it('kdo je v boji, neseká – napadená skupina přestane, rozdělaná práce zůstane', () => {
    const world = worldOf(knezice());
    const r = run(world, [ATTACK], 120);
    const job = r.state.bridgeCuts?.[0];
    expect(job).toMatchObject({ villageId: 'knezice', bridgeId: 7 });
    const done = job!.done;
    expect(done).toBeGreaterThan(0);
    const engaged = command(r.state.tick + 1, 1, {
      kind: 'engaged',
      party: 0,
      by: { journeyId: 'j2', fightId: 1 },
    });
    const step = stepJourney(r.state, r.state.tick + 5, [engaged], world);
    expect(step.state.parties[0]!.attack).toBeUndefined();
    expect(step.state.bridgeCuts?.[0]?.done).toBe(done);
    expect(step.villageEvents.filter((e) => e.body.kind === 'bridge-cut')).toEqual([]);
  });

  it('po kouscích = vcelku', () => {
    const world = worldOf(knezice());
    const pieces = run(world, [ATTACK], 300);
    const whole = stepJourney(journey(), pieces.state.tick, [ATTACK], world);
    expect(whole.state).toEqual(pieces.state);
    expect(whole.villageEvents.filter((e) => e.body.kind === 'bridge-cut')).toEqual(cuts(pieces));
  });
});

describe('Pád přeseknutého mostu ve vsi (`cutBridge` – událost `bridge-cut`)', () => {
  it('dřevěný most zmizí (`gone: cut`), stržení zmizí s ním, kronika `bridge-lost`', () => {
    const v = knezice();
    v.constructions.push({
      id: 99,
      kind: 'demolition',
      demolition: { structure: 'bridge', id: 7 },
    } as unknown as VillageState['constructions'][number]);
    const events = cutBridge(v, SUMMER + 1, 7);
    expect(v.bridges![0]).toMatchObject({ goneDay: SUMMER + 1, gone: 'cut' });
    expect(v.constructions.some((c) => c.id === 99)).toBe(false);
    expect(events).toEqual([
      { day: SUMMER + 1, kind: 'bridge-lost', bridgeId: 7, bridge: 'wood', cause: 'cut' },
    ]);
    // podruhé nic (doručení dvakrát)
    expect(cutBridge(v, SUMMER + 2, 7)).toEqual([]);
  });

  it('kamenný most zůstane', () => {
    const v = knezice('stone');
    expect(cutBridge(v, SUMMER + 1, 7)).toEqual([]);
    expect(v.bridges![0]!.goneDay).toBeUndefined();
  });
});
