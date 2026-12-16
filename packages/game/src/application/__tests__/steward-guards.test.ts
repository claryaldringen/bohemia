import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import { newSteward } from '../../domain/village/steward/steward-state';
import type { Road } from '../../domain/village/types';
import {
  ROAD_PATROL,
  STEWARD_CLOSURE,
  type CampaignMap,
  type JourneyCommand,
  type JourneyState,
  type Pos,
} from '../../domain/war';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import { journeyHome } from '../expedition';
import { stepStewardGuards, type StewardGuardsDeps } from '../steward-guards';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Správce zavírá ves hlídkami (patrols.md – Pravidla 10, Rozhodnutí plánu 11; plán
// 2026-12-05-patrols – Úloha 7): úloha světa pošle po jednom dospělém na každý výstup vsi k okraji
// mapy (záměr `go` a pak `patrol` s úplným uzavřením a `bySteward`) a po konci moru je pošle domů.

const NOW = new Date(OFFICIAL_WORLD.startMs + 400 * 86_400_000);
const LAND = land();
const MAP: CampaignMap = { landscape: LAND, obstacles: null, villageIds: [] };

/** Cesta vsi od dvorce ke kraji mapy, končící v bodě (x, z) (trasy se neukládají – Úloha 13). */
function edgeRoad(id: number, x: number, z: number): Road {
  return {
    id,
    points: [
      { x: 0, z: 0 },
      { x, z },
    ],
    bornDay: 0,
    grade: 'trodden',
    traffic: [],
    spots: [],
  };
}

interface World {
  deps: StewardGuardsDeps;
  villages: InMemoryVillages;
  journeys: InMemoryJourneys;
  homeId: string;
  guarded: string[];
}

/**
 * Lhota (`horseVillage` – vojvoda 10, syn 12, vesničané 20 a 22 muži, ženy 11, 13, 21, 23) se
 * správcem, hlídky chce (`wanted`); cesty vsi ke kraji `roads` (výchozí sever, východ, jih).
 */
async function setup(
  roads = [edgeRoad(1, 0, 940), edgeRoad(2, 940, 0), edgeRoad(3, 0, -940)],
): Promise<World> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  await houses.create({ playerId: 'pa', kind: 'player', createdAt: NOW });
  const seat = await settlements.seatAtOrigin({
    ownerId: 'pa',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const state = horseVillage();
  state.dynasty = { lordId: 10, lords: [] };
  for (const p of state.people) if (p.id === 10 || p.id === 12) p.line = true;
  state.steward = newSteward(state.lastDay, true);
  state.stewardGuards = { wanted: true, since: state.lastDay };
  state.roads = {
    nextId: roads.length + 1,
    roads,
    trees: [],
    labor: { from: 0, days: 0, shares: [] },
  };
  const home = await villages.add(seat.id, 'Lhota', state);
  const journeys = new InMemoryJourneys();
  const guarded = [home.id];
  let n = 0;
  const deps: StewardGuardsDeps = {
    houses,
    villages,
    settlements,
    journeys,
    cells: { mapOf: () => Promise.resolve(MAP), villageMapOf: () => Promise.resolve(MAP) },
    world: OFFICIAL_WORLD,
    seeds: { nextSeed: () => 77 },
    worldSeed: 1,
    newId: () => `jny-${++n}`,
    wars: new InMemoryWars(),
    guardVillages: { list: () => Promise.resolve([...guarded]) },
    locks: { tryRun: async (_playerId, run) => ({ ran: true, value: await run() }) },
  };
  return { deps, villages, journeys, homeId: home.id, guarded };
}

const run = (w: World): ReturnType<typeof stepStewardGuards> =>
  stepStewardGuards(w.deps, { nowMs: NOW.getTime() });

/** Záměry `patrol` výprav (těla). */
function patrolBodies(w: World): JourneyCommand[] {
  return w.journeys.intents.map((i) => i.body as JourneyCommand).filter((b) => b.kind === 'patrol');
}

/** Stav uložené výpravy `id` – úprava a zpět (jako krok výpravy). */
function editJourney(w: World, id: string, change: (s: JourneyState) => void): void {
  const row = w.journeys.rows.get(id)!;
  const s = JSON.parse(row.state) as JourneyState;
  change(s);
  row.state = JSON.stringify(s);
}

describe('stepStewardGuards – vyslání', () => {
  it('úloha pošle 1 člověka na každý výstup – 3 výstupy, 3 hlídači s úplným uzavřením', async () => {
    const w = await setup();
    expect(await run(w)).toEqual([{ villageId: w.homeId, sent: 3, recalled: 0 }]);
    const village = (await w.villages.find(w.homeId))!.state;
    const away = village.people.filter((p) => p.away?.kind === 'journey').map((p) => p.id);
    // muži napřed, vesničané před rodem, vojvoda ne
    expect(away.sort((a, b) => a - b)).toEqual([12, 20, 22]);
    expect(patrolBodies(w)).toEqual([
      { kind: 'patrol', people: [20], settings: STEWARD_CLOSURE, bySteward: true },
      { kind: 'patrol', people: [22], settings: STEWARD_CLOSURE, bySteward: true },
      { kind: 'patrol', people: [12], settings: STEWARD_CLOSURE, bySteward: true },
    ]);
    // místa: první rozkaz nese nová výprava, další dva záměry `go` – každé 150 m od branky
    const journey = JSON.parse(w.journeys.rows.get('jny-1')!.state) as JourneyState;
    const gate = journeyHome(village, { x: 0, y: 0 }, LAND);
    const goals: Pos[] = [
      journey.groups[0]!.goal!.pos,
      ...w.journeys.intents.flatMap((i) => {
        const b = i.body as JourneyCommand;
        return b.kind === 'order' && b.order.kind === 'go' ? [b.order.pos] : [];
      }),
    ];
    expect(goals).toHaveLength(3);
    for (const g of goals) {
      expect(Math.hypot(g.x - gate.x, g.z - gate.z)).toBeCloseTo(ROAD_PATROL.stewardGuardM, 3);
    }
    expect(goals[0]!.z).toBeGreaterThan(gate.z + 100);
    expect(goals[1]!.x).toBeGreaterThan(gate.x + 100);
    expect(goals[2]!.z).toBeLessThan(gate.z - 100);
    // `patrol` jde po `go` téhož člověka
    const ticks = w.journeys.intents.map((i) => i.tick);
    expect(Math.min(...ticks)).toBe(Math.max(...ticks));
  });

  it('druhé kolo nic nezdvojí – ani s hlídkou na cestě', async () => {
    const w = await setup();
    await run(w);
    const intents = w.journeys.intents.length;
    expect(await run(w)).toEqual([]);
    // záměry už krok výpravy přečetl – hlídači jdou (skupina se značkou správce)
    w.journeys.intents.length = 0;
    editJourney(w, 'jny-1', (s) => {
      s.parties[0]!.bySteward = true;
      s.parties[0]!.patrol = STEWARD_CLOSURE;
    });
    expect(await run(w)).toEqual([]);
    expect(intents).toBe(5);
  });

  it('druhá cesta tímtéž směrem hlídače navíc nemá', async () => {
    const w = await setup([edgeRoad(1, 0, 940), edgeRoad(2, 200, 940)]);
    expect(await run(w)).toEqual([{ villageId: w.homeId, sent: 1, recalled: 0 }]);
  });

  it('ves bez správce nic; ves bez stewardGuards nic', async () => {
    const w = await setup();
    const record = (await w.villages.find(w.homeId))!;
    const off = { ...record.state, steward: newSteward(record.state.lastDay, false) };
    await w.villages.save(w.homeId, off, record.version);
    expect(await run(w)).toEqual([]);
    const none = await setup();
    const r2 = (await none.villages.find(none.homeId))!;
    const rest = structuredClone(r2.state);
    delete rest.stewardGuards;
    await none.villages.save(none.homeId, rest, r2.version);
    expect(await run(none)).toEqual([]);
    expect(w.journeys.intents).toEqual([]);
    expect(none.journeys.rows.size).toBe(0);
  });
});

describe('stepStewardGuards – odvolání', () => {
  it('nechce → hlídky správce domů', async () => {
    const w = await setup();
    await run(w);
    w.journeys.intents.length = 0;
    // krok výpravy: hlídač 20 (založil výpravu) stojí jako hlídka správce; záměry s 22 a 12 jsou pryč
    editJourney(w, 'jny-1', (s) => {
      s.parties[0]!.bySteward = true;
      s.parties[0]!.patrol = STEWARD_CLOSURE;
    });
    const record = (await w.villages.find(w.homeId))!;
    const stop = { ...record.state, stewardGuards: { wanted: false, since: record.state.lastDay } };
    await w.villages.save(w.homeId, stop, record.version);
    expect(await run(w)).toEqual([{ villageId: w.homeId, sent: 0, recalled: 1 }]);
    expect(w.journeys.intents.map((i) => i.body)).toEqual([
      { kind: 'order', order: { kind: 'home' }, people: [20] },
    ]);
  });

  it('vypnutý správce hlídky nepošle, ale ty své odvolá (CR 2026-12-15)', async () => {
    const w = await setup();
    await run(w);
    w.journeys.intents.length = 0;
    editJourney(w, 'jny-1', (s) => {
      s.parties[0]!.bySteward = true;
      s.parties[0]!.patrol = STEWARD_CLOSURE;
    });
    const record = (await w.villages.find(w.homeId))!;
    const stop = {
      ...record.state,
      steward: newSteward(record.state.lastDay, false),
      stewardGuards: { wanted: false, since: record.state.lastDay },
    };
    await w.villages.save(w.homeId, stop, record.version);
    expect(await run(w)).toEqual([{ villageId: w.homeId, sent: 0, recalled: 1 }]);
    expect(w.journeys.intents.map((i) => i.body)).toEqual([
      { kind: 'order', order: { kind: 'home' }, people: [20] },
    ]);
  });
});
