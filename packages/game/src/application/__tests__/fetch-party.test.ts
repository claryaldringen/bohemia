import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { marketCrew, tradeCarts, type VillageState } from '../../domain/village';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { homeVillage } from '../../domain/village/trade/__tests__/market-fixtures';
import type { CampaignMap } from '../../domain/war';
import { enemyVillage } from '../../domain/war/__tests__/capture-fixtures';
import { sendFetchParty, type FetchDeps } from '../fetch-party';
import { marketOverview, type MarketDeps } from '../market';
import type { LandscapeSource } from '../settlements';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Výprava pro věci z vlastní vsi (plán Dobývání budov – Úloha 8): ze vsi hráče `pa` (Vlkov, 0,0)
// do sousední vsi rodu `pb` (Kněžice, -1,0) ve válce s rodem – lidé a vozy jdou pryč s výpravou
// vsi, přehled trhu nese u vsi ve válce vybavení budov.

const NOW = new Date('2027-01-01T00:00:00Z');
const landscape = makeLandscape({ size: 48 });
const landscapes: LandscapeSource = { landscapeOf: () => landscape };
const MAP: CampaignMap = { landscape, obstacles: null, villageIds: [] };

interface World {
  deps: FetchDeps;
  villages: InMemoryVillages;
  journeys: InMemoryJourneys;
  wars: InMemoryWars;
  lhota: string;
  knezice: string;
}

async function setup(opts: { home?: VillageState; peace?: true } = {}): Promise<World> {
  const houses = new InMemoryHouses();
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const knowledge = new InMemoryKnowledge();
  const wars = new InMemoryWars();
  const ha = await houses.create({ playerId: 'pa', kind: 'player', createdAt: NOW });
  const hb = await houses.create({ playerId: 'pb', kind: 'player', createdAt: NOW });
  knowledge.world = { settlements, villages, houses };
  const seat = (ownerId: string, x: number): Parameters<InMemorySettlements['createSeat']>[0] => ({
    ownerId,
    landscapeSeed: 7 + x,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x, y: 0 },
  });
  const a = (await settlements.createSeat(seat('pa', 0)))!;
  const b = (await settlements.createSeat(seat('pb', -1)))!;
  const lhota = (await villages.add(a.id, 'Vlkov', opts.home ?? homeVillage())).id;
  const knezice = (await villages.add(b.id, 'Kněžice', enemyVillage())).id;
  if (!opts.peace) {
    await wars.start({ houses: [ha.id, hb.id], startedAt: NOW, startedDay: 1, how: 'declared' });
  }
  const journeys = new InMemoryJourneys();
  let n = 0;
  const deps: FetchDeps = {
    villages,
    settlements,
    houses,
    knowledge,
    landscapes,
    wars,
    fetch: { wars },
    journeys,
    cells: { mapOf: () => Promise.resolve(MAP), villageMapOf: () => Promise.resolve(MAP) },
    world: OFFICIAL_WORLD,
    seeds: { nextSeed: () => 77 },
    newId: () => `jny-${++n}`,
  };
  return { deps, villages, journeys, wars, lhota, knezice };
}

const awayPeople = (w: World, villageId: string): number =>
  w.villages.records.get(villageId)!.state.people.filter((p) => p.away?.kind === 'journey').length;

const cartKinds = (w: World): string[] => {
  const s = w.villages.records.get(w.lhota)!.state;
  return tradeCarts(s, s.lastDay).map((c) => c.kind);
};

describe('Výprava pro věci – odeslání', () => {
  it('odeslání do vsi ve válce v okolí – lidé a vozy pryč s výpravou', async () => {
    const w = await setup();
    const kinds = cartKinds(w) as Parameters<typeof marketCrew>[2];
    const crew = marketCrew({}, { ironBars: 40 }, kinds);
    expect(
      await sendFetchParty(w.deps, {
        playerId: 'pa',
        villageId: w.lhota,
        targetId: w.knezice,
        wants: { ironBars: 40 },
      }),
    ).toBe('sent');
    expect(awayPeople(w, w.lhota)).toBe(crew.porters);
    const id = await w.journeys.activeIn('pa', w.lhota);
    const j = (await w.journeys.checkpoint(id!))!.state;
    expect(j.parties).toHaveLength(1);
    expect(j.parties[0]!.fetch).toMatchObject({
      to: { villageId: w.knezice },
      wants: { ironBars: 40 },
    });
    expect(j.carts ?? []).toHaveLength(crew.carts);
    // vozy jsou pryč s výpravou
    const cartsAway = w.villages.records
      .get(w.lhota)!
      .state.carts!.filter((c) => c.journeyId === id);
    expect(cartsAway).toHaveLength(crew.carts);
  });

  it('posádka se počítá i se surovinami – 300 kg rudy neunese jeden nosič', async () => {
    const w = await setup();
    const kinds = cartKinds(w) as Parameters<typeof marketCrew>[2];
    const crew = marketCrew({}, {}, kinds, { kg: 300 });
    expect(crew.porters).toBeGreaterThan(1);
    expect(
      await sendFetchParty(w.deps, {
        playerId: 'pa',
        villageId: w.lhota,
        targetId: w.knezice,
        wants: {},
        raw: { oreKg: 300 },
      }),
    ).toBe('sent');
    expect(awayPeople(w, w.lhota)).toBe(crew.porters);
  });

  it('do běžící výprava přijde záměrem fetch', async () => {
    const w = await setup();
    const sent = await sendFetchParty(w.deps, {
      playerId: 'pa',
      villageId: w.lhota,
      targetId: w.knezice,
      wants: { coins: 12 },
    });
    expect(sent).toBe('sent');
    const first = await w.journeys.activeIn('pa', w.lhota);
    const again = await sendFetchParty(w.deps, {
      playerId: 'pa',
      villageId: w.lhota,
      targetId: w.knezice,
      wants: { coins: 1 },
    });
    expect(again).toBe('sent');
    expect(await w.journeys.activeIn('pa', w.lhota)).toBe(first);
    expect(w.journeys.intents.some((i) => i.body.kind === 'fetch')).toBe(true);
  });

  it('ves v míru – not-at-war; nikdo volný – nobody; zboží mimo seznam obchodu – bad', async () => {
    const input = (w: World): Parameters<typeof sendFetchParty>[1] => ({
      playerId: 'pa',
      villageId: w.lhota,
      targetId: w.knezice,
      wants: { ironBars: 40 },
    });
    const peace = await setup({ peace: true });
    expect(await sendFetchParty(peace.deps, input(peace))).toBe('not-at-war');
    const lonely = homeVillage();
    for (const p of lonely.people) p.away = { kind: 'labor', untilDay: lonely.lastDay + 30 };
    const empty = await setup({ home: lonely });
    expect(await sendFetchParty(empty.deps, input(empty))).toBe('nobody');
    const w = await setup();
    expect(await sendFetchParty(w.deps, { ...input(w), wants: { sheep: 2 } as never })).toBe('bad');
    expect(await sendFetchParty(w.deps, { ...input(w), targetId: 'nikdo' })).toBe('unreachable');
  });
});

describe('Přehled trhu – vybavení vsi ve válce', () => {
  const query = (w: World): { playerId: string; villageId: string } => ({
    playerId: 'pa',
    villageId: w.lhota,
  });

  it('ves ve válce nese fetch s vybavením budov', async () => {
    const w = await setup();
    const view = (await marketOverview(w.deps as MarketDeps, query(w)))!.find(
      (v) => v.villageId === w.knezice,
    );
    expect(view?.fetch?.goods.coins).toBe(12);
    expect(view?.fetch?.goods.ironBars).toBe(40);
  });

  it('ves v míru nebo přehled bez portu fetch nese bez vybavení', async () => {
    const peace = await setup({ peace: true });
    expect(
      (await marketOverview(peace.deps, query(peace)))!.find((v) => v.villageId === peace.knezice)
        ?.fetch,
    ).toBeUndefined();
    const w = await setup();
    const bare: FetchDeps = { ...w.deps };
    delete bare.fetch;
    expect(
      (await marketOverview(bare, query(w)))!.find((v) => v.villageId === w.knezice)?.fetch,
    ).toBeUndefined();
  });
});
