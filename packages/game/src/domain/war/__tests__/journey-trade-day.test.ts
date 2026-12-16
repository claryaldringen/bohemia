import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { VillageState } from '../../village/types';
import type { GridCell } from '../../village/people/world-grid';
import { sameCell } from '../../village/people/world-grid';
import { villageGoodStock } from '../../village/trade/trade';
import {
  applyGroupTrade,
  earnGroupTrade,
  payGroupTrade,
} from '../../village/trade/group-trade-apply';
import type { CampaignMap, CampaignWorld } from '../war-types';
import { newJourney, stepJourney } from '../journey';
import type {
  JourneyCommand,
  JourneyRecruit,
  JourneyState,
  JourneyStep,
  PartyPresence,
} from '../journey-types';
import { carriedForTrade } from '../journey-trade-load';
import { tradedByOthers } from '../journey-trade';
import { MarchGridMemo } from '../march-grid';
import { msOfTick } from '../ticks';
import { LAUNCH, MEADOW, world as clock } from './war-fixtures';

// Obchod skupiny – víc obchodů týž herní den (CR 2. kola, r2-trade-rest nález 1, r2-war-rest
// nález 1): druhý obchod vidí, co ves ještě nezapsala (jako Odvézt – `s.taken`), takže zboží ani
// mince nevzniknou ani nezmizí. Kontrola: skupiny + hostitel + domovská ves před a po zápisu
// událostí do vsí (týž den, bez práce vsi mezi tím).

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const EAST: GridCell = { x: 1, y: 0 };
const BROD_MAP: CampaignMap = { ...MEADOW, villageIds: ['brod'] };
const GOODS = ['grain', 'pottery'] as const;

type Trade = Extract<JourneyCommand, { kind: 'trade' }>;
type Event = JourneyStep['villageEvents'][number];

function recruit(personId: number): JourneyRecruit {
  return {
    ref: { villageId: 'lhota', personId },
    lord: personId === 1,
    strength: 1,
    fight: 50,
    foodKg: 5,
  };
}

function mkVillage(ids: number[], storesKg: number, coins: number): VillageState {
  const v = village(ids.map((id) => kin({ id, age: 30, sex: 'male' })));
  v.storesKg = storesKg;
  v.coins = coins;
  return v;
}

/** Brod s hrnci `potteryKg` (prodá jich `potteryKg − 14`), obilím a mincemi. */
function mkBrod(o: {
  storesKg?: number;
  coins?: number;
  potteryKg?: number;
  level?: number;
}): VillageState {
  const v = mkVillage([11, 12], o.storesKg ?? 50_000, o.coins ?? 500);
  if (o.potteryKg !== undefined) {
    v.crafts = { ...(v.crafts ?? {}), potteryKg: o.potteryKg } as VillageState['crafts'];
  }
  if (o.level !== undefined) v.market = { prices: {}, level: o.level } as VillageState['market'];
  return v;
}

function worldOf(villages: Record<string, VillageState>): CampaignWorld {
  return {
    clock,
    landscapeOf: (cell): CampaignMap => (sameCell(cell, EAST) ? BROD_MAP : MEADOW),
    villageAt: (id) => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    alarmOf: (id) => (id === 'brod' ? { playerId: 'p2', npc: false, houseId: 'h2' } : null),
    enemyHouses: new Set(),
    houseVillagesOf: (id) => [id],
    grids: new MarchGridMemo(),
  };
}

/** Tři lidé stojí na mapě Brodu; `split` – člověk 3 tvoří druhou skupinu na témž místě. */
function atBrod(split = false): JourneyState {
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
  if (split) {
    const party = { ...structuredClone(s.parties[0]!), id: s.nextId++ };
    const group = { ...structuredClone(g), id: s.nextId++, party: party.id };
    s.parties.push(party);
    s.groups.push(group);
    s.members.find((m) => m.ref.personId === 3)!.group = group.id;
  }
  return s;
}

function trade(o: Partial<Trade>): Trade {
  return { kind: 'trade', hostId: 'brod', give: {}, wants: {}, maxCoins: 99, ...o };
}

/** Obchody po jednom taktu (týž herní den); vrátí stav, události a důvody odmítnutí. */
function runAll(
  s: JourneyState,
  world: CampaignWorld,
  commands: Trade[],
): { state: JourneyState; events: Event[]; refused: string[] } {
  let state = s;
  const events: Event[] = [];
  const refused: string[] = [];
  for (const body of commands) {
    const step = stepJourney(
      state,
      state.tick + 1,
      [{ tick: state.tick + 1, seq: 1, byPlayer: 'p1', body }],
      world,
    );
    expect(step.waiting).toBeNull();
    state = step.state;
    events.push(...step.villageEvents);
    for (const n of step.notices) {
      if (n.kind === 'group-trade-refused') refused.push((n.payload as { reason: string }).reason);
    }
  }
  expect(state.day).toBe(s.day);
  return { state, events, refused };
}

/** Zápis událostí obchodu do kopií vsí (jako schránka – v pořadí vydání). */
function settle(
  villages: Record<string, VillageState>,
  events: Event[],
): Record<string, VillageState> {
  const after = structuredClone(villages);
  for (const e of events) {
    const v = after[e.villageId]!;
    const b = e.body;
    if (b.kind === 'group-trade') applyGroupTrade(v, e.day, b);
    else if (b.kind === 'group-trade-paid') payGroupTrade(v, e.day, b.coins);
    else if (b.kind === 'group-trade-earned') earnGroupTrade(v, e.day, b.coins);
  }
  return after;
}

/** Součet každého zboží a mincí přes všechny skupiny výpravy a vsi `villages` v den `day`. */
function totals(
  s: JourneyState,
  villages: Record<string, VillageState>,
  day: number,
): Record<string, number> {
  const carried = carriedForTrade(
    s,
    s.groups.map((g) => g.id),
  );
  const out: Record<string, number> = {};
  for (const good of GOODS) {
    out[good] =
      (carried[good] ?? 0) +
      Object.values(villages).reduce((sum, v) => sum + villageGoodStock(v, good, day), 0);
  }
  out.coins = Object.values(villages).reduce((sum, v) => sum + (v.coins ?? 0), 0);
  return out;
}

function expectKept(
  start: JourneyState,
  villages: Record<string, VillageState>,
  run: ReturnType<typeof runAll>,
): void {
  const day = start.day + 1;
  const before = totals(start, villages, day);
  const after = totals(run.state, settle(villages, run.events), day);
  for (const key of Object.keys(before)) expect(after[key], key).toBeCloseTo(before[key]!, 6);
}

describe('obchod skupiny – víc obchodů týž den', () => {
  it('jedna skupina koupí dvakrát – druhý nákup vidí zbytek nabídky (hrnce nevzniknou)', () => {
    const villages = { lhota: mkVillage([1, 2, 3], 1000, 100), brod: mkBrod({ potteryKg: 30 }) };
    const start = atBrod();
    const run = runAll(start, worldOf(villages), [
      trade({ wants: { pottery: 16 } }),
      trade({ wants: { pottery: 16 } }),
    ]);
    expect(run.refused).toEqual(['not-sold']);
    expectKept(start, villages, run);
  });

  it('jedna skupina koupí dvakrát – rod zaplatí jen mince, které má (mince nevzniknou)', () => {
    const villages = { lhota: mkVillage([1, 2, 3], 1000, 1), brod: mkBrod({}) };
    const start = atBrod();
    const run = runAll(start, worldOf(villages), [
      trade({ wants: { grain: 20 } }),
      trade({ wants: { grain: 20 } }),
    ]);
    expect(run.refused).toEqual(['no-coins']);
    expectKept(start, villages, run);
  });

  it('dnešní mýto domovské vsi ves ještě nezapsala – obchod ho od mincí odečte', () => {
    const villages = { lhota: mkVillage([1, 2, 3], 1000, 1), brod: mkBrod({}) };
    const start = atBrod();
    start.tollSpent = { day: start.day, coins: 1 };
    const run = runAll(start, worldOf(villages), [trade({ wants: { grain: 20 } })]);
    expect(run.refused).toEqual(['no-coins']);
  });

  it('jedna skupina prodá dvakrát – ves zaplatí jen mince, které jí zbyly', () => {
    const villages = {
      lhota: mkVillage([1, 2, 3], 1000, 0),
      brod: mkBrod({ storesKg: 300, coins: 2, level: 30 }),
    };
    const start = atBrod();
    const run = runAll(start, worldOf(villages), [
      trade({ give: { grain: 6 } }),
      trade({ give: { grain: 6 } }),
    ]);
    expect(run.refused).toEqual(['host-no-coins']);
    expectKept(start, villages, run);
  });

  it('dvě skupiny téže výpravy kupují u téže vsi – druhá vidí, co koupila první', () => {
    // Brod prodá 20 kg obilí (zásoba 420 kg, v den výpravy si nechá 400 kg)
    const villages = { lhota: mkVillage([1, 2, 3], 1000, 100), brod: mkBrod({ storesKg: 420 }) };
    const start = atBrod(true);
    const run = runAll(start, worldOf(villages), [
      trade({ people: [1, 2], wants: { grain: 12 } }),
      trade({ people: [3], wants: { grain: 12 } }),
    ]);
    expect(run.refused).toEqual(['not-sold']);
    expectKept(start, villages, run);
  });

  it('dvě skupiny téže výpravy prodávají téže vsi – druhá dostane jen zbylé mince', () => {
    const villages = {
      lhota: mkVillage([1, 2, 3], 1000, 0),
      brod: mkBrod({ storesKg: 300, coins: 2, level: 30 }),
    };
    const start = atBrod(true);
    const run = runAll(start, worldOf(villages), [
      trade({ people: [1, 2], give: { grain: 6 } }),
      trade({ people: [3], give: { grain: 3 } }),
    ]);
    expect(run.refused).toEqual(['host-no-coins']);
    expectKept(start, villages, run);
  });

  it('prodej a pak nákup za utržené mince týž den – mince i zboží sedí', () => {
    const villages = {
      lhota: mkVillage([1, 2, 3], 1000, 0),
      brod: mkBrod({ storesKg: 300, coins: 50, level: 30, potteryKg: 30 }),
    };
    const start = atBrod(true);
    const run = runAll(start, worldOf(villages), [
      trade({ people: [1, 2], give: { grain: 6 } }),
      trade({ people: [3], wants: { pottery: 1 } }),
    ]);
    expect(run.refused).toEqual([]);
    expectKept(start, villages, run);
  });
});

describe('dvě výpravy u jedné vsi týž den', () => {
  it('druhá vidí, co už koupila první – zásoby vsi se neprodají dvakrát', () => {
    const villages = { lhota: mkVillage([1, 2, 3], 5000, 500), brod: mkBrod({ potteryKg: 24 }) };
    const world = worldOf(villages);
    const buy = trade({ wants: { pottery: 10 } });
    const first = runAll(atBrod(), world, [buy]);
    expect(first.refused).toEqual([]);
    // bez fakt o první výpravě by druhá koupila totéž
    const second = { ...atBrod(), id: 'j2' };
    expect(runAll(second, world, [buy]).refused).toEqual([]);
    // fakta první výpravy (`presencesIn` – z celých jen to, co obchod čte), po skupinách dvakrát
    const fact = { journeyId: 'j1', traded: first.state.traded } as PartyPresence;
    const seen: CampaignWorld = { ...world, partiesOn: () => [fact, fact] };
    expect(runAll(second, seen, [buy]).refused).toHaveLength(1);
    // vlastní obchody se nepočítají dvakrát
    expect(tradedByOthers(first.state, [fact])).toEqual([]);
  });
});
