import { describe, expect, it } from 'vitest';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import type { VillageState } from '../../domain/village/types';
import { msOfTick, newJourney, type JourneyCommand } from '../../domain/war';
import { LAUNCH, MEADOW, SUMMER, world } from '../../domain/war/__tests__/campaign-fixtures';
import { stepJourneys, type StepJourneysDeps } from '../step-journeys';
import { InMemoryCampaignLock } from './in-memory-campaign-lock';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryPatrols } from './in-memory-patrols';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Obchod skupiny ve vsi ve workeru (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade –
// Úloha 5): kolo načte vsi rodu hráče jen výpravě se záměrem Obchod, krok provede obchod a schránky
// vsí dostanou mince a zboží; výprava bez příkazu nic navíc nečte.

const DAY_MS = 86_400_000;

const man = (id: number): ReturnType<typeof kin> => kin({ id, age: 30, sex: 'male' }, SUMMER);

function villageOf(ids: number[], storesKg: number, coins: number): VillageState {
  const v = village(ids.map(man), undefined, { lastDay: SUMMER + 30 });
  v.storesKg = storesKg;
  v.coins = coins;
  return v;
}

interface Setup {
  deps: StepJourneysDeps;
  journeys: InMemoryJourneys;
  villages: InMemoryVillages;
  notices: InMemoryNotices;
  settlementReads: { count: number };
  wars: InMemoryWars;
  a: string;
  b: string;
}

/**
 * Lhota a Zdar (rod hráče `pa`, mince 30 a 100) jsou na mapě (1, 0) a (2, 0); hlouček výpravy j1
 * stojí na mapě (0, 0) s Brodem (rod `pb`, plná sýpka, 500 mincí); jídlo na cestu mají plné.
 */
async function setup(): Promise<Setup> {
  const houses = new InMemoryHouses();
  const old = new Date(msOfTick(LAUNCH, world) - 60 * DAY_MS);
  const a = await houses.create({ playerId: 'pa', kind: 'player', createdAt: old });
  const b = await houses.create({ playerId: 'pb', kind: 'player', createdAt: old });
  const settlements = new InMemorySettlements();
  const seat = await settlements.seatAtOrigin({
    ownerId: 'pa',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const second = await settlements.createSeat({
    ownerId: 'pa',
    landscapeSeed: 3,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 2, y: 0 },
  });
  const villages = new InMemoryVillages();
  for (const [id, settlementId, state] of [
    ['lhota', seat.id, villageOf([1, 2, 3], 0, 30)],
    ['zdar', second!.id, villageOf([21], 0, 100)],
    ['brod', 's-brod', villageOf([11, 12], 20_000, 500)],
  ] as const) {
    villages.records.set(id, { id, settlementId, name: id, state, version: 1 });
  }
  const journeys = new InMemoryJourneys();
  const state = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'pa',
      houseId: a.id,
      home: { villageId: 'lhota', name: 'lhota', cell: { x: 1, y: 0 }, pos: { x: 5, z: 5 } },
      recruits: [1, 2, 3].map((personId) => ({
        ref: { villageId: 'lhota', personId },
        lord: false,
        strength: 1,
        fight: 50,
        foodKg: 5,
      })),
      startMs: msOfTick(LAUNCH, world),
    },
    world,
  );
  state.groups[0]!.cell = { x: 0, y: 0 };
  await journeys.create(state);
  const wars = new InMemoryWars();
  const settlementReads = { count: 0 };
  const deps: StepJourneysDeps = {
    journeys,
    campaignLock: new InMemoryCampaignLock(),
    cells: {
      mapOf: (cell) => Promise.resolve(cell.x === 0 ? { ...MEADOW, villageIds: ['brod'] } : MEADOW),
      villageMapOf: () => Promise.reject(new Error('jen výprava místní mřížky')),
    },
    villages,
    settlements: {
      listActive: (ownerId) => {
        settlementReads.count++;
        return settlements.listActive(ownerId);
      },
    },
    notices: new InMemoryNotices(),
    knowledge: new InMemoryKnowledge(),
    patrols: new InMemoryPatrols(),
    world,
    houses,
    wars,
    vassalages: new InMemoryVassalages(),
    alarmOwners: {
      ownerOf: (id) =>
        Promise.resolve(
          id === 'brod'
            ? { playerId: 'pb', npc: false, houseId: b.id }
            : { playerId: 'pa', npc: false, houseId: a.id },
        ),
      refugeHostsOf: () => Promise.resolve([]),
      domainOf: () => Promise.resolve([]),
    },
  };
  return {
    deps,
    journeys,
    villages,
    notices: deps.notices as InMemoryNotices,
    settlementReads,
    wars,
    a: a.id,
    b: b.id,
  };
}

async function trade(
  s: Setup,
  body: Partial<Extract<JourneyCommand, { kind: 'trade' }>>,
): Promise<void> {
  await s.journeys.addIntent('j1', {
    tick: LAUNCH + 3,
    byPlayer: 'pa',
    body: { kind: 'trade', hostId: 'brod', give: {}, wants: {}, maxCoins: 1000, ...body },
  });
  await stepJourneys(s.deps, { nowMs: msOfTick(LAUNCH + 12, world) });
}

const bodies = (s: Setup, villageId: string, kind: string): unknown[] =>
  s.villages.inbox.events
    .filter((e) => e.villageId === villageId && e.body.kind === kind)
    .map((e) => e.body);

describe('stepJourneys – Obchod skupiny ve vsi (Úloha 5)', () => {
  it('nákup obilí: mince z domovské vsi, Brod dostane mince a ubere zboží, skupina nese koupené', async () => {
    const s = await setup();
    await trade(s, { wants: { grain: 10 } });
    const paid = bodies(s, 'lhota', 'group-trade-paid') as { coins: number }[];
    expect(paid).toHaveLength(1);
    expect(paid[0]!.coins).toBeGreaterThan(0);
    expect(paid[0]!.coins).toBeLessThanOrEqual(30);
    expect(bodies(s, 'brod', 'group-trade')).toEqual([
      expect.objectContaining({ take: { grain: 10 }, give: {}, coins: paid[0]!.coins }),
    ]);
    expect(s.notices.notices.map((n) => n.kind)).toContain('group-traded');
  });

  it('domovská ves bez mincí – platí další ves rodu', async () => {
    const s = await setup();
    s.villages.records.get('lhota')!.state.coins = 0;
    await trade(s, { wants: { grain: 10 } });
    const lhota = bodies(s, 'lhota', 'group-trade-paid') as { coins: number }[];
    const zdar = bodies(s, 'zdar', 'group-trade-paid') as { coins: number }[];
    expect(lhota).toEqual([]);
    expect(zdar).toHaveLength(1);
    expect(zdar[0]!.coins).toBeGreaterThan(0);
  });

  it('ves rodu ve válce s rodem výpravy – refused, žádná schránka', async () => {
    const s = await setup();
    await s.wars.start({
      houses: [s.a, s.b],
      startedAt: new Date(0),
      startedDay: 1,
      how: 'declared',
    });
    await trade(s, { wants: { grain: 10 } });
    expect(s.villages.inbox.events.filter((e) => e.body.kind.startsWith('group-trade'))).toEqual(
      [],
    );
    expect(s.notices.notices.map((n) => n.kind)).toEqual(['group-trade-refused']);
  });

  it('výprava bez příkazu Obchod nečte sídla hráče', async () => {
    const s = await setup();
    await stepJourneys(s.deps, { nowMs: msOfTick(LAUNCH + 12, world) });
    expect(s.settlementReads.count).toBe(0);
    await trade(s, { wants: { grain: 1 } });
    expect(s.settlementReads.count).toBeGreaterThan(0);
  });
});
