import { describe, expect, it, vi } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import {
  msOfTick,
  newJourney,
  OPEN_DIRECTION,
  type CampaignMap,
  type JourneyState,
  type PatrolSettings,
} from '../../domain/war';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import { LAUNCH, world } from '../../domain/war/__tests__/campaign-fixtures';
import {
  commandParty,
  musterExpedition,
  type ExpeditionCommand,
  type ExpeditionDeps,
  type ExpeditionInput,
} from '../expedition';
import { expeditionViewsFor } from '../expedition-view';
import { InMemoryCampaigns } from './in-memory-campaigns';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryPatrols, testPatrol } from './in-memory-patrols';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Hlídka ve výpravě – příkaz a pohled (patrols.md – Pravidla 2 a 3; plán 2026-12-05-patrols –
// Úloha 1): nastavení hlídání jde jen členům výpravy jako záměr, pohled ho ukazuje a s blokováním
// nepočítá dny do návratu.

const NOW = new Date(OFFICIAL_WORLD.startMs + 400 * 86_400_000);
const MAP: CampaignMap = { landscape: land(), obstacles: null, villageIds: [] };
const GO: ExpeditionCommand = { kind: 'order', order: { kind: 'go', pos: { x: 100, z: 100 } } };
const TOLL: PatrolSettings = {
  inward: { blocked: true, feeCoins: 5, ownPass: true },
  outward: OPEN_DIRECTION,
};

interface World {
  deps: ExpeditionDeps;
  villages: InMemoryVillages;
  journeys: InMemoryJourneys;
  homeId: string;
}

/** Lhota (`horseVillage`): vojvoda 10, vesničané 20–23 doma; dvorec v počátku. */
async function setup(): Promise<World> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  await houses.create({ playerId: 'pa', kind: 'player', createdAt: NOW });
  const seat = await settlements.seatAtOrigin({
    ownerId: 'pa',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const state = horseVillage([{ ...horse(1, 6), riderId: 12 }], 1, 4);
  state.dynasty = { lordId: 10, lords: [] };
  const home = await villages.add(seat.id, 'Lhota', state);
  const journeys = new InMemoryJourneys();
  let n = 0;
  const deps: ExpeditionDeps = {
    houses,
    villages,
    settlements,
    campaigns: new InMemoryCampaigns(),
    journeys,
    cells: { mapOf: () => Promise.resolve(MAP), villageMapOf: () => Promise.resolve(MAP) },
    world: OFFICIAL_WORLD,
    seeds: { nextSeed: () => 77 },
    worldSeed: 1,
    newId: () => `jny-${++n}`,
    wars: new InMemoryWars(),
  };
  return { deps, villages, journeys, homeId: home.id };
}

const input = (homeId: string, people: number[], command: ExpeditionCommand): ExpeditionInput => ({
  playerId: 'pa',
  villageId: homeId,
  people,
  command,
  now: NOW,
});

/** Výprava s vesničany 20 a 22 (jdou k cíli); záměry založení se zapomenou. */
async function withParty(): Promise<World> {
  const w = await setup();
  expect(await musterExpedition(w.deps, input(w.homeId, [20, 22], GO))).toEqual({
    ok: true,
    journeyId: 'jny-1',
  });
  w.journeys.intents.length = 0;
  return w;
}

describe('commandParty – hlídání', () => {
  it('commandParty patrol zapíše záměr s people', async () => {
    const w = await withParty();
    const patrol: ExpeditionCommand = { kind: 'patrol', settings: TOLL };
    expect(await commandParty(w.deps, input(w.homeId, [20, 22], patrol))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    const off: ExpeditionCommand = { kind: 'patrol', settings: null };
    expect(await commandParty(w.deps, input(w.homeId, [22], off))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(w.journeys.intents.map((i) => i.body)).toEqual([
      { kind: 'patrol', settings: TOLL, people: [20, 22] },
      { kind: 'patrol', settings: null, people: [22] },
    ]);
  });

  it('pole navíc od klienta do záměru nejdou; neplatné nastavení odmítne', async () => {
    const w = await withParty();
    const extra = { ...TOLL, inward: { ...TOLL.inward, x: 1 }, y: 2 } as PatrolSettings;
    await commandParty(w.deps, input(w.homeId, [20], { kind: 'patrol', settings: extra }));
    expect(w.journeys.intents.map((i) => i.body)).toEqual([
      { kind: 'patrol', settings: TOLL, people: [20] },
    ]);
    const bad = { inward: { ...TOLL.inward, feeCoins: 1.5 }, outward: OPEN_DIRECTION };
    expect(
      await commandParty(w.deps, input(w.homeId, [20], { kind: 'patrol', settings: bad })),
    ).toEqual({ ok: false, reason: 'nobody' });
    expect(w.journeys.intents).toHaveLength(1);
  });

  it('s rekrutem odmítne – commandParty recruits, musterExpedition nikoho nevyšle', async () => {
    const w = await withParty();
    const patrol = input(w.homeId, [20, 21], { kind: 'patrol', settings: TOLL });
    expect(await commandParty(w.deps, patrol)).toEqual({ ok: false, reason: 'recruits' });
    expect(await musterExpedition(w.deps, patrol)).toEqual({ ok: false, reason: 'nobody' });
    expect(w.journeys.intents).toEqual([]);
    const village = (await w.villages.find(w.homeId))!.state;
    expect(village.people.find((p) => p.id === 21)!.away).toBeUndefined();
    // bez výpravy jen rekruti – nic se nezaloží
    const fresh = await setup();
    const alone = input(fresh.homeId, [20], { kind: 'patrol', settings: TOLL });
    expect(await musterExpedition(fresh.deps, alone)).toEqual({ ok: false, reason: 'nobody' });
    expect(fresh.journeys.rows.size).toBe(0);
  });
});

describe('pohled – hlídka', () => {
  /** Výprava se skupinou 0 stojící doma (bez rozkazu) a s nastavením `patrol`. */
  async function viewOf(patrol?: PatrolSettings, patrols?: InMemoryPatrols) {
    const s: JourneyState = newJourney(
      {
        id: 'j1',
        seed: 5,
        playerId: 'pa',
        houseId: 'h-pa',
        home: { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } },
        recruits: [
          { ref: { villageId: 'lhota', personId: 1 }, lord: true, strength: 2, fight: 50 },
        ],
        startMs: msOfTick(LAUNCH, world),
      },
      world,
    );
    if (patrol) s.parties[0]!.patrol = patrol;
    const journeys = new InMemoryJourneys();
    await journeys.create(s);
    return (await expeditionViewsFor({ journeys, world, patrols }, { playerId: 'pa' }))[0]!
      .parties[0]!;
  }

  it('PartyView.patrol a waitDaysLeft null při blokování', async () => {
    expect(await viewOf(TOLL)).toMatchObject({ patrol: TOLL, waitDaysLeft: null });
    const plain = await viewOf();
    expect(plain.waitDaysLeft).toBe(3);
    expect(plain).not.toHaveProperty('patrol');
  });

  it('hlouček v registru hlídek nese cíl a blokované směry (závora ve scéně), jiný ne', async () => {
    const patrols = new InMemoryPatrols();
    const point = testPatrol({
      journeyId: 'j1',
      homeVillageId: 'lhota',
      cell: { x: 0, y: 0 },
      feeCoins: 5,
    });
    await patrols.syncJourney('j1', [
      { ...point, key: 'j1:0', groupId: 0, target: { x: 30, z: -4 } },
      // bod jiné výpravy téže vsi se stejným hloučkem – nepatří sem
      { ...point, key: 'j9:0', journeyId: 'j9', groupId: 0 },
    ]);
    const party = await viewOf(
      { ...TOLL, outward: { blocked: true, feeCoins: 0, ownPass: false } },
      patrols,
    );
    expect(party.groups[0]!.patrol).toEqual({
      target: { x: 30, z: -4 },
      inward: true,
      outward: true,
    });
    // výprava, která nehlídá, registr ani nečte
    const quiet = new InMemoryPatrols();
    const ofVillage = vi.spyOn(quiet, 'ofVillage');
    expect((await viewOf(undefined, quiet)).groups[0]).not.toHaveProperty('patrol');
    expect(ofVillage).not.toHaveBeenCalled();
  });
});
