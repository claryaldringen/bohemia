import { describe, expect, it } from 'vitest';
import { SURFACE_CODES, type Landscape, type StreamPoint } from '../../domain/landscape';
import { dwelling, kin, village } from '../../domain/village/__tests__/kin-fixtures';
import type { Bridge, VillageState } from '../../domain/village/types';
import {
  msOfTick,
  newJourney,
  type BridgeTarget,
  type CampaignMap,
  type JourneyState,
  type ReinforcementOrigin,
} from '../../domain/war';
import { LAUNCH, MEADOW, SUMMER, world } from '../../domain/war/__tests__/campaign-fixtures';
import { defenderRoster } from '../../domain/war/defenders';
import { stepJourneys, type StepJourneysDeps } from '../step-journeys';
import { InMemoryCampaignLock } from './in-memory-campaign-lock';
import { InMemoryDisputes } from './in-memory-disputes';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryPatrols } from './in-memory-patrols';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Správce brání most ve workeru (plán 2026-12-10-bridge-defence – Úloha 5; groups.md, řádky 36–38):
// výprava A seká most vsi B, vojvoda B není doma – správce pošle ozbrojené muže B hráči B jako novou
// výpravu se skupinou s Útokem na sekáče (`deliverAdoptions`); výprava B je ohlásí vsi
// (`defence-joined`). Další kola nic nezdvojí.

const DAY_MS = 86_400_000;
const HOME_CELL = { x: 0, y: 0 };
const CELL = { x: 1, y: 0 };
const SIZE = 128;
const ENDS: Bridge['ends'] = [
  [-6, 0],
  [21, 0],
];

/** Louka s potokem přes celou mapu (bez brodu); `forestEast` – hustý les za potokem. */
function landOf(forestEast: boolean): Landscape {
  const stream: StreamPoint[] = [];
  for (let y = 0; y < SIZE; y++) {
    stream.push({ x: 64, y, halfWidthLeft: 0.3, halfWidthRight: 0.3, level: 0, shallow: false });
  }
  const surface = new Uint8Array(SIZE * SIZE).fill(SURFACE_CODES.meadow);
  if (forestEast) {
    for (let ty = 60; ty <= 68; ty++) {
      for (let tx = 100; tx <= 106; tx++) surface[ty * SIZE + tx] = SURFACE_CODES.forest;
    }
  }
  return {
    size: SIZE,
    cellSizeM: 15,
    heights: new Float32Array(SIZE * SIZE),
    surface,
    fertility: new Uint8Array(SIZE * SIZE),
    villageSite: { x: 64, y: 64 },
    stream,
    obstacleLayer: null,
  };
}

const man = (id: number): ReturnType<typeof kin> => kin({ id, age: 30, sex: 'male' }, SUMMER);

/** Kněžice: dvorec u (−100, 0), muži 1–6, žena 7, dřevěný most 7 přes potok. */
function knezice(): VillageState {
  const v = village(
    [1, 2, 3, 4, 5, 6].map(man).concat(kin({ id: 7, age: 30, sex: 'female' }, SUMMER)),
    [{ ...dwelling(1), position: { x: -100, z: 0, rotation: 0 } }],
    { lastDay: SUMMER + 30 },
  );
  v.bridges = [{ id: 7, kind: 'wood', ends: ENDS, builtDay: SUMMER - 400 }];
  return v;
}

const VILLAGER = defenderRoster(knezice(), SUMMER)[0]!.strength;

interface Setup {
  deps: StepJourneysDeps;
  journeys: InMemoryJourneys;
  villages: InMemoryVillages;
  started: string[];
}

async function setup(opts: {
  forestEast: boolean;
  reinforcements?: ReinforcementOrigin[];
}): Promise<Setup> {
  const houses = new InMemoryHouses();
  const old = new Date(msOfTick(LAUNCH, world) - 60 * DAY_MS);
  const a = await houses.create({ playerId: 'pa', kind: 'player', createdAt: old });
  const b = await houses.create({ playerId: 'pb', kind: 'player', createdAt: old });
  const villages = new InMemoryVillages();
  villages.records.set('lhota', {
    id: 'lhota',
    settlementId: 's-lhota',
    name: 'Lhota',
    state: village([1, 2, 3].map(man), undefined, { lastDay: SUMMER + 30 }),
    version: 1,
  });
  villages.records.set('knezice', {
    id: 'knezice',
    settlementId: 's-knezice',
    name: 'Kněžice',
    state: knezice(),
    version: 1,
  });
  const journeys = new InMemoryJourneys();
  const j1 = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'pa',
      houseId: a.id,
      home: { villageId: 'lhota', name: 'Lhota', cell: HOME_CELL, pos: { x: 5, z: 5 } },
      recruits: [1, 2, 3].map((p) => ({
        ref: { villageId: 'lhota', personId: p },
        lord: false,
        strength: VILLAGER,
        fight: 50,
      })),
      startMs: msOfTick(LAUNCH, world),
    },
    world,
  );
  for (const g of j1.groups) {
    g.cell = { ...CELL };
    g.pos = { x: -60, z: 40 };
    g.goal = null;
    g.arrived = true;
  }
  await journeys.create(j1);
  const target: BridgeTarget = {
    kind: 'bridge',
    villageId: 'knezice',
    bridgeId: 7,
    houseId: b.id,
    cell: CELL,
    pos: { x: -6, z: 0 },
  };
  await journeys.addIntent('j1', {
    tick: LAUNCH + 2,
    byPlayer: 'pa',
    body: { kind: 'attack', target },
  });
  const river: CampaignMap = {
    landscape: landOf(opts.forestEast),
    obstacles: null,
    villageIds: ['knezice'],
  };
  const wars = new InMemoryWars();
  const notices = new InMemoryNotices();
  const started: string[] = [];
  const deps: StepJourneysDeps = {
    journeys,
    campaignLock: new InMemoryCampaignLock(),
    cells: {
      mapOf: (cell) => Promise.resolve(cell.x === 1 && cell.y === 0 ? river : MEADOW),
      villageMapOf: () => Promise.reject(new Error('jen výprava místní mřížky')),
    },
    villages,
    notices,
    knowledge: new InMemoryKnowledge(),
    patrols: new InMemoryPatrols(),
    world,
    wars,
    houses,
    alarmOwners: {
      ownerOf: (id) =>
        Promise.resolve(
          id === 'knezice'
            ? { playerId: 'pb', npc: false, houseId: b.id }
            : { playerId: 'pa', npc: false, houseId: a.id },
        ),
      refugeHostsOf: () => Promise.resolve([]),
      domainOf: () => Promise.resolve([]),
      ...(opts.reinforcements
        ? {
            reinforcementsOf: (id: string) =>
              Promise.resolve(id === 'knezice' ? opts.reinforcements! : []),
          }
        : {}),
    },
    fightDelivery: {
      journeys,
      war: {
        houses,
        wars,
        notices,
        villages,
        disputes: new InMemoryDisputes(),
        vassalages: new InMemoryVassalages(),
      },
      adoption: {
        journeys,
        world,
        journeyStart: (playerId, villageId, adopt, tick) => {
          const id = `jb${started.length + 1}`;
          started.push(id);
          return Promise.resolve(
            newJourney(
              {
                id,
                seed: 3,
                playerId,
                houseId: b.id,
                home: { villageId, name: 'Kněžice', cell: CELL, pos: { x: -100, z: 0 } },
                recruits: [],
                startMs: msOfTick(tick, world),
                adopt,
              },
              world,
            ),
          );
        },
      },
    },
  };
  return { deps, journeys, villages, started };
}

async function rounds(deps: StepJourneysDeps, from: number, to: number, every = 4): Promise<void> {
  for (let tick = from; tick <= to; tick += every) {
    await stepJourneys(deps, { nowMs: msOfTick(tick, world) });
  }
}

const stored = async (s: Setup, id: string): Promise<JourneyState> =>
  (await s.journeys.checkpoint(id))!.state;

const KEY = 'bridge-defence:j1:knezice:7';

describe('stepJourneys – správce brání most (plán 2026-12-10-bridge-defence, Úloha 5)', () => {
  it('hráč vsi dostane výpravu s obránci, ves defence-joined; další kola nic nezdvojí', async () => {
    const s = await setup({ forestEast: true });
    await rounds(s.deps, LAUNCH + 1, LAUNCH + 40);
    // žena 7 šla do lesa (správce se brání – neozbrojení do lesa) – tím vznikla výprava hráče B;
    // obránci mostu do ní přišli záměrem `adopt`
    expect(s.started).toEqual(['jb1']);
    const jb = await stored(s, 'jb1');
    expect(jb.adopted).toEqual(['j1:a0', KEY]);
    const defenders = jb.parties.filter((p) => p.defends !== undefined);
    expect(defenders).toHaveLength(1);
    expect(defenders[0]!.attack).toMatchObject({ kind: 'party', journeyId: 'j1', partyId: 0 });
    const groups = new Set(jb.groups.filter((g) => g.party === defenders[0]!.id).map((g) => g.id));
    const men = jb.members.filter((m) => groups.has(m.group)).map((m) => m.ref.personId);
    expect(men.sort()).toEqual([1, 2, 3, 4, 5, 6]);
    const joined = s.villages.inbox.events.filter(
      (e) => e.villageId === 'knezice' && e.body.kind === 'defence-joined',
    );
    expect(joined).toMatchObject([
      { body: { kind: 'defence-joined', journeyId: 'jb1', personIds: [1, 2, 3, 4, 5, 6] } },
    ]);
    // rozhodnutí je zapsané ve výpravě útočníka – další kola nic nezdvojí
    const j1 = await stored(s, 'j1');
    expect(j1.alarm?.villages.find((v) => v.villageId === 'knezice')?.bridges).toMatchObject([
      { bridgeId: 7, defend: true },
    ]);
    await rounds(s.deps, LAUNCH + 41, LAUNCH + 80);
    expect(s.started).toEqual(['jb1']);
    const adopts = s.journeys.intents.filter((i) => i.body.kind === 'adopt');
    expect(adopts.map((i) => i.body.kind === 'adopt' && i.body.adoptId)).toEqual([KEY]);
    expect((await stored(s, 'jb1')).adopted).toEqual(['j1:a0', KEY]);
    expect(s.villages.inbox.events.filter((e) => e.body.kind === 'defence-joined')).toHaveLength(1);
  });

  it('ves s posilami z portu za mostem brání i bez lesa; bez posil ne', async () => {
    const helped = await setup({ forestEast: false, reinforcements: [{ cell: { x: 2, y: 0 } }] });
    await rounds(helped.deps, LAUNCH + 1, LAUNCH + 40);
    expect(helped.started).toEqual(['jb1']);
    const alone = await setup({ forestEast: false });
    await rounds(alone.deps, LAUNCH + 1, LAUNCH + 40);
    expect(alone.started).toEqual([]);
    const j1 = await stored(alone, 'j1');
    expect(j1.alarm?.villages.find((v) => v.villageId === 'knezice')?.bridges).toMatchObject([
      { bridgeId: 7, defend: false },
    ]);
  });
});
