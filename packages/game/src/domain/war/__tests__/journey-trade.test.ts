import { describe, expect, it } from 'vitest';
import { DAY, kin, village } from '../../village/__tests__/kin-fixtures';
import type { VillageState } from '../../village/types';
import type { GridCell } from '../../village/people/world-grid';
import { sameCell } from '../../village/people/world-grid';
import type { CampaignMap, CampaignNotice, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type {
  JourneyCommand,
  JourneyIntent,
  JourneyRecruit,
  JourneyState,
  JourneyStep,
} from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { dayOfTick, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, world as clock } from './campaign-fixtures';

// Obchod skupiny ve vsi v kroku výpravy (groups.md – Obchod skupiny ve vsi; plán
// 2026-12-11-group-trade – Úloha 3): příkaz `trade` stojícímu hloučku na mapě vsi, mince rodu bez
// hotovosti, odmítnutí s důvodem, vcelku = po kouscích a výprava bez příkazu beze změny.

void DAY;
const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const EAST: GridCell = { x: 1, y: 0 };
const BROD_MAP: CampaignMap = { ...MEADOW, villageIds: ['brod'] };

function recruit(personId: number): JourneyRecruit {
  return {
    ref: { villageId: 'lhota', personId },
    lord: personId === 1,
    strength: 1,
    fight: 50,
    foodKg: 5,
  };
}

/** Ves s obilím `storesKg` a mincemi `coins`; lidé podle `ids`. */
function mkVillage(ids: number[], storesKg: number, coins: number): VillageState {
  const v = village(ids.map((id) => kin({ id, age: 30, sex: 'male' })));
  v.storesKg = storesKg;
  v.coins = coins;
  return v;
}

interface Setup {
  brod?: VillageState | null;
  lhota?: VillageState;
  zdar?: VillageState;
  /** rod vsi Brod */
  house?: string;
  enemies?: string[];
  rod?: string[] | null;
}

function worldOf(o: Setup = {}): CampaignWorld {
  const villages: Record<string, VillageState | null> = {
    lhota: o.lhota ?? mkVillage([1, 2, 3], 1000, 100),
    brod: o.brod === undefined ? mkVillage([11, 12], 50_000, 500) : o.brod,
    ...(o.zdar ? { zdar: o.zdar } : {}),
  };
  return {
    clock,
    landscapeOf: (cell): CampaignMap => (sameCell(cell, EAST) ? BROD_MAP : MEADOW),
    villageAt: (id) => villages[id] ?? null,
    villageGone: (id) => villages[id] === null || !(id in villages),
    alarmOf: (id) =>
      id === 'brod' ? { playerId: 'p2', npc: false, houseId: o.house ?? 'h2' } : null,
    enemyHouses: new Set(o.enemies ?? []),
    houseVillagesOf: (id) => (o.rod === undefined ? [id] : o.rod),
    grids: new MarchGridMemo(),
  };
}

/** Tři lidé stojí na mapě Brodu a čekají na rozkaz. */
function atBrod(): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: [1, 2, 3].map(recruit),
      startMs: msOfTick(LAUNCH, clock),
      order: { kind: 'go', pos: { x: 150, z: 150 }, cell: EAST },
    },
    clock,
  );
  const g = s.groups[0]!;
  g.cell = { ...EAST };
  g.pos = { x: 150, z: 150 };
  g.goal = null;
  g.route = [];
  g.leg = null;
  g.arrived = true;
  s.parties[0]!.arrivedTick = s.tick;
  return s;
}

type Trade = Extract<JourneyCommand, { kind: 'trade' }>;

function trade(o: Partial<Trade> = {}): Trade {
  return { kind: 'trade', hostId: 'brod', give: {}, wants: { grain: 20 }, maxCoins: 99, ...o };
}

/** Jeden takt s příkazem. */
function run(
  s: JourneyState,
  world: CampaignWorld,
  command: Trade = trade(),
  toTick = s.tick + 1,
): JourneyStep {
  const intents: JourneyIntent[] = [{ tick: s.tick + 1, seq: 1, byPlayer: 'p1', body: command }];
  return stepJourney(s, toTick, intents, world);
}

const noticesOf = (step: JourneyStep, kind: string): CampaignNotice[] =>
  step.notices.filter((n) => n.kind === kind);
const eventsOf = (step: JourneyStep, kind: string): JourneyStep['villageEvents'] =>
  step.villageEvents.filter((e) => e.body.kind === kind);
const foodOf = (s: JourneyState): number => s.members.reduce((sum, m) => sum + (m.foodKg ?? 0), 0);

describe('obchod skupiny – příkaz trade v kroku výpravy', () => {
  it('stojící hlouček koupí jídlo: zboží ve skupině, mince z domovské vsi', () => {
    const start = atBrod();
    const step = run(start, worldOf());
    expect(step.waiting).toBeNull();
    expect(foodOf(step.state)).toBeCloseTo(foodOf(start) + 20, 6);
    const paid = eventsOf(step, 'group-trade-paid');
    expect(paid.map((e) => [e.villageId, e.body])).toEqual([
      ['lhota', { kind: 'group-trade-paid', journeyId: 'j1', coins: 1 }],
    ]);
    const host = eventsOf(step, 'group-trade');
    expect(host).toHaveLength(1);
    expect(host[0]!.villageId).toBe('brod');
    expect(host[0]!.body).toEqual({
      kind: 'group-trade',
      journeyId: 'j1',
      give: {},
      take: { grain: 20 },
      coins: 1,
    });
    expect(noticesOf(step, 'group-traded')).toHaveLength(1);
    expect(noticesOf(step, 'group-trade-refused')).toHaveLength(0);
  });

  it('nestačí domovská ves – platí další vsi rodu podle id', () => {
    const world = worldOf({
      lhota: mkVillage([1, 2, 3], 1000, 0),
      zdar: mkVillage([21], 1000, 5),
      rod: ['lhota', 'zdar'],
    });
    const step = run(atBrod(), world, trade({ wants: { grain: 60 } }));
    expect(eventsOf(step, 'group-trade-paid').map((e) => e.villageId)).toEqual(['zdar']);
    expect((eventsOf(step, 'group-trade-paid')[0]!.body as { coins: number }).coins).toBe(1);
  });

  it('rod nemá mince – odmítnuto a nic se nezmění', () => {
    const world = worldOf({ lhota: mkVillage([1, 2, 3], 1000, 0) });
    const start = atBrod();
    const step = run(start, world);
    expect(noticesOf(step, 'group-trade-refused')[0]!.payload).toMatchObject({
      reason: 'no-coins',
    });
    expect(step.villageEvents.filter((e) => e.body.kind.startsWith('group-trade'))).toHaveLength(0);
    expect(foodOf(step.state)).toBeCloseTo(foodOf(start), 9);
  });

  it('hlouček dorazil na cíl a cíl mu zůstal (arrived) – obchoduje', () => {
    const s = atBrod();
    Object.assign(s.groups[0]!, {
      goal: { cell: { ...s.groups[0]!.cell }, pos: { ...s.groups[0]!.pos } },
      arrived: true,
    });
    const step = run(s, worldOf());
    expect(noticesOf(step, 'group-traded')).toHaveLength(1);
  });

  it('ves ve válce s rodem výpravy – odmítnuto', () => {
    const step = run(atBrod(), worldOf({ enemies: ['h2'] }));
    expect(noticesOf(step, 'group-trade-refused')[0]!.payload).toMatchObject({ reason: 'war' });
  });

  it.each([
    [
      'hlouček jde',
      (s: JourneyState) =>
        void Object.assign(s.groups[0]!, {
          goal: { cell: { ...s.groups[0]!.cell }, pos: { x: 1, z: 1 } },
          arrived: false,
        }),
    ],
    [
      'skupina bojuje',
      (s: JourneyState) => void (s.parties[0]!.engaged = { journeyId: 'x', fightId: 1 }),
    ],
    ['dezertér', (s: JourneyState) => void (s.parties[0]!.deserter = true)],
    [
      'zajatec',
      (s: JourneyState) =>
        void s.members.forEach((m) => (m.captive = { captorVillageId: 'lhota' } as never)),
    ],
  ])('%s – odmítnuto (busy)', (_, tweak) => {
    const s = atBrod();
    tweak(s);
    const step = run(s, worldOf());
    expect(eventsOf(step, 'group-trade')).toHaveLength(0);
    if (noticesOf(step, 'group-traded').length > 0) throw new Error('obchod proběhl');
  });

  it('cena se změnila nad maxCoins – odmítnuto', () => {
    const step = run(atBrod(), worldOf(), trade({ maxCoins: 0 }));
    expect(noticesOf(step, 'group-trade-refused')[0]!.payload).toMatchObject({ reason: 'price' });
  });

  it('podvržené zboží a prázdná objednávka – odmítnuto, nic se nezmění', () => {
    for (const command of [
      trade({ wants: { fourWheelCarts: 1 } as never }),
      trade({ wants: {} }),
      trade({ wants: { grain: -5 } }),
      trade({ give: { ironBars: 5 }, wants: {} }),
    ]) {
      const start = atBrod();
      const step = run(start, worldOf(), command);
      expect(noticesOf(step, 'group-trade-refused')).toHaveLength(1);
      expect(eventsOf(step, 'group-trade')).toHaveLength(0);
      expect(foodOf(step.state)).toBeCloseTo(foodOf(start), 9);
    }
  });

  it('jiná ves než ta na mapě hloučku – odmítnuto', () => {
    const step = run(atBrod(), worldOf(), trade({ hostId: 'lhota' }));
    expect(noticesOf(step, 'group-trade-refused')[0]!.payload).toMatchObject({
      reason: 'no-host',
    });
  });

  it('nevejde se do nosnosti – odmítnuto celé', () => {
    const start = atBrod();
    const step = run(start, worldOf(), trade({ wants: { grain: 5000 } }));
    expect(noticesOf(step, 'group-trade-refused')[0]!.payload).toMatchObject({
      reason: 'no-room',
    });
    expect(foodOf(step.state)).toBeCloseTo(foodOf(start), 9);
  });

  it('obchod s vlastní vsí rodu – ves neplatí sama sobě', () => {
    const world = worldOf({
      lhota: mkVillage([1, 2, 3], 1000, 0),
      house: 'h1',
      rod: ['lhota', 'brod'],
    });
    const step = run(atBrod(), world, trade({ wants: { grain: 60 } }));
    expect(eventsOf(step, 'group-trade-paid')).toHaveLength(0);
    expect((eventsOf(step, 'group-trade')[0]!.body as { coins: number }).coins).toBe(0);
    expect(noticesOf(step, 'group-traded')).toHaveLength(1);
  });

  it('prodej nad nákup platí ves: mince do domovské vsi, hostiteli ubudou', () => {
    const start = atBrod();
    start.herd = {
      group: start.groups[0]!.id,
      livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 },
      goods: { pottery: 4 },
    };
    const brod = mkVillage([11, 12], 50_000, 500);
    brod.market = { prices: {}, level: 30 } as VillageState['market'];
    const world = worldOf({ brod });
    const step = run(start, world, trade({ give: { pottery: 4 }, wants: {} }));

    expect(eventsOf(step, 'group-trade-earned').map((e) => [e.villageId, e.body])).toEqual([
      ['lhota', { kind: 'group-trade-earned', journeyId: 'j1', coins: 4 }],
    ]);
    expect((eventsOf(step, 'group-trade')[0]!.body as { coins: number }).coins).toBe(-4);
    expect(step.state.herd?.goods?.pottery).toBeUndefined();
  });

  it('vcelku = po kouscích (1 / 7 / 40 taktů, přes JSON)', () => {
    const world = worldOf();
    const start = atBrod();
    const intents: JourneyIntent[] = [
      { tick: start.tick + 3, seq: 1, byPlayer: 'p1', body: trade() },
    ];
    const toTick = start.tick + 40;
    const whole = stepJourney(start, toTick, intents, world);
    expect(noticesOf(whole, 'group-traded')).toHaveLength(1);
    for (const chunk of [1, 7]) {
      let current = start;
      const events: JourneyStep['villageEvents'] = [];
      const notices: CampaignNotice[] = [];
      while (current.tick < toTick && !journeyFinished(current)) {
        const step = stepJourney(current, Math.min(toTick, current.tick + chunk), intents, world);
        expect(step.waiting).toBeNull();
        events.push(...step.villageEvents);
        notices.push(...step.notices);
        current = JSON.parse(JSON.stringify(step.state)) as JourneyState;
      }
      expect(current).toEqual(JSON.parse(JSON.stringify(whole.state)));
      expect(events).toEqual(whole.villageEvents);
      expect(notices).toEqual(whole.notices);
    }
  });

  it('výprava bez příkazu trade se nemění (žádné události obchodu)', () => {
    const start = atBrod();
    const step = stepJourney(start, start.tick + 5, [], worldOf());
    expect(step.villageEvents.filter((e) => e.body.kind.startsWith('group-trade'))).toHaveLength(0);
    expect(step.notices.filter((n) => n.kind.startsWith('group-trade'))).toHaveLength(0);
    expect(dayOfTick(step.state.tick, clock)).toBe(start.day);
  });
});
