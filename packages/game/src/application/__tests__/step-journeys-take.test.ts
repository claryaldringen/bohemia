import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import { applyInboxDay } from '../../domain/village/core/inbox';
import type { VillageState } from '../../domain/village/types';
import { msOfTick, newJourney, type JourneyCommand } from '../../domain/war';
import { DAY_TICKS, enemyVillage } from '../../domain/war/__tests__/capture-fixtures';
import { LAUNCH, MEADOW, SUMMER, world } from '../../domain/war/__tests__/war-fixtures';
import { expeditionViewsFor } from '../expedition-view';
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

// Odvoz skupinou ve workeru (plán Dobývání budov – Úloha 7): skutečné schránky vsí – zpráva
// `building-taken` pro už spočtený den připadne na `lastDay + 1` a výprava do té doby vzaté
// odečítá, takže nic nevezme dvakrát (ani týž den, ani další den, ani s vsí dopočtenou dál).

const DAY_MS = 86_400_000;

const man = (id: number): ReturnType<typeof kin> => kin({ id, age: 30, sex: 'male' }, SUMMER);

interface Setup {
  deps: StepJourneysDeps;
  journeys: InMemoryJourneys;
  villages: InMemoryVillages;
  notices: InMemoryNotices;
  wars: InMemoryWars;
  settlements: InMemorySettlements;
  a: string;
  b: string;
}

/** Lhota (rod `pa`) a výprava j1 stojí na mapě (0, 0) s Knězicemi (`brod`, rod `pb`, mince 12). */
async function setup(brodLastDay: number, war = true): Promise<Setup> {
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
  const seatB = await settlements.createSeat({
    ownerId: 'pb',
    landscapeSeed: 2,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 1, y: 0 },
  });
  const villages = new InMemoryVillages();
  const lhota: VillageState = village([1, 2, 3].map(man), undefined, { lastDay: SUMMER + 30 });
  const brod = enemyVillage();
  brod.lastDay = brodLastDay;
  for (const [id, settlementId, state] of [
    ['lhota', seat.id, lhota],
    ['brod', seatB!.id, brod],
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
      carts: [{ cartId: 1, kind: 'four-wheel' as const, foodKg: 0 }],
      startMs: msOfTick(LAUNCH, world),
    },
    world,
  );
  state.groups[0]!.cell = { x: 0, y: 0 };
  await journeys.create(state);
  const wars = new InMemoryWars();
  if (war) {
    await wars.start({
      houses: [a.id, b.id],
      startedAt: new Date(0),
      startedDay: 1,
      how: 'declared',
    });
  }
  const deps: StepJourneysDeps = {
    journeys,
    campaignLock: new InMemoryCampaignLock(),
    cells: {
      mapOf: (cell) => Promise.resolve(cell.x === 0 ? { ...MEADOW, villageIds: ['brod'] } : MEADOW),
      villageMapOf: () => Promise.reject(new Error('jen výprava místní mřížky')),
    },
    villages,
    settlements: { listActive: (ownerId) => settlements.listActive(ownerId) },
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
    wars,
    settlements,
    a: a.id,
    b: b.id,
  };
}

/** Takt prvního dne výpravy, `n` taktů od začátku, a příkaz Odvézt mince (`coins`). */
async function takeAt(s: Setup, tick: number, coins = 12): Promise<void> {
  const body: JourneyCommand = {
    kind: 'take-goods',
    villageId: 'brod',
    wants: { coins },
  };
  await s.journeys.addIntent('j1', { tick: tick + 1, byPlayer: 'pa', body });
  await stepJourneys(s.deps, { nowMs: msOfTick(tick + 3, world) });
}

const brodState = (s: Setup): VillageState => s.villages.records.get('brod')!.state;
const carriedCoins = async (s: Setup): Promise<number> =>
  (await s.journeys.checkpoint('j1'))!.state.herd?.goods?.coins ?? 0;
const takenCoins = (s: Setup): number =>
  s.villages.inbox.events.reduce((sum, e) => {
    const b = e.body as { kind: string; eaten?: true; goods?: { coins?: number } };
    return sum + (b.kind === 'building-taken' && !b.eaten ? (b.goods?.coins ?? 0) : 0);
  }, 0);

/** Ves dopočte den `day` – schránka dne se použije a `lastDay` se posune. */
async function advanceVillage(s: Setup, day: number): Promise<void> {
  const record = s.villages.records.get('brod')!;
  const pending = await s.villages.inbox.pending('brod', record.state.lastDay, day);
  for (let d = record.state.lastDay + 1; d <= day; d++) {
    applyInboxDay(
      record.state,
      d,
      pending.filter((e) => e.day === d),
    );
    record.state.lastDay = d;
  }
}

describe.each([
  ['ves spočtená do dne výpravy', SUMMER],
  ['ves dopočtená dál než výprava', SUMMER + 30],
])('stepJourneys – Odvoz skupinou, %s', (_name, brodLastDay) => {
  it('součet vsi a nákladu se nemění – dvakrát týž den, po zápisu vsi a další den', async () => {
    const s = await setup(brodLastDay);
    const total = async (): Promise<number> => (brodState(s).coins ?? 0) + (await carriedCoins(s));
    const before = await total();
    expect(before).toBe(12);
    await takeAt(s, LAUNCH + 2);
    await takeAt(s, LAUNCH + 6);
    expect(await carriedCoins(s)).toBe(12);
    expect(takenCoins(s)).toBe(12);
    // ves dopočte dny, ve kterých čeká zpráva o odvozu (`lastDay + 1`)
    await advanceVillage(s, brodLastDay + 1);
    expect(brodState(s).coins ?? 0).toBe(0);
    // další den výpravy: ves už o odvozu ví, výprava ho z budov neodečítá podruhé
    await takeAt(s, LAUNCH + 6 + DAY_TICKS);
    await advanceVillage(s, brodLastDay + 2);
    expect(await total()).toBe(before);
    expect(takenCoins(s)).toBe(12);
    expect(await carriedCoins(s)).toBe(12);
  });
});

describe('stepJourneys – Odvoz skupinou', () => {
  it('ves v míru – odmítnuto, schránka beze změny', async () => {
    const s = await setup(SUMMER, false);
    await takeAt(s, LAUNCH + 2);
    expect(s.villages.inbox.events.filter((e) => e.body.kind === 'building-taken')).toEqual([]);
    expect(s.notices.notices.map((n) => n.kind)).toEqual(['group-take-refused']);
  });

  it('upozornění group-took a pohled PartyView.take u stojící skupiny ve válce', async () => {
    const s = await setup(SUMMER);
    const view = async (): Promise<unknown> => {
      const full = { ...s.deps, settlements: s.settlements };
      const deps = { ...full, journeys: s.journeys, trade: full };
      return (await expeditionViewsFor(deps as never, { playerId: 'pa' }))[0]?.parties[0]?.take;
    };
    expect(await view()).toMatchObject({ villageId: 'brod', atHand: { goods: { coins: 12 } } });
    await takeAt(s, LAUNCH + 2);
    expect(s.notices.notices.map((n) => n.kind)).toEqual(['group-took']);
    // ves o odvozu ještě neví, přesto pohled ukáže, co zbylo
    expect(
      ((await view()) as { atHand: { goods: { coins?: number } } }).atHand.goods.coins,
    ).toBeUndefined();
  });
});
