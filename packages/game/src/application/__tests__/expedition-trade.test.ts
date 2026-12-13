import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import type { TradeGoods, VillageState } from '../../domain/village/types';
import type { CampaignMap, JourneyState } from '../../domain/war';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import {
  commandParty,
  musterExpedition,
  type ExpeditionCommand,
  type ExpeditionDeps,
} from '../expedition';
import { expeditionViewsFor, type PartyView } from '../expedition-view';
import { groupTradeQuote } from '../group-trade';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Příkaz Obchod skupiny (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade – Úloha 5):
// ověření stojící skupiny na mapě vsi, války a tvaru objednávky; záměr `trade` a náhled ceny.

const DAY_MS = 86_400_000;
// 100 dní od začátku světa: pohled `take` (`stockAtHand`) počítá herní datum, a to musí být do roku 1500
const NOW = new Date(OFFICIAL_WORLD.startMs + 100 * DAY_MS);
const OLD = new Date(NOW.getTime() - 400 * DAY_MS);

/** Lhota: vesničané 20 a 22 (muži), jedna kobyla. */
function lhota(): VillageState {
  const s = horseVillage([{ ...horse(1, 6), riderId: 12 }], 1, 4);
  s.coins = 40;
  return s;
}

/** Brod s přebytkem obilí a mincemi. */
function brodState(): VillageState {
  const s = horseVillage([]);
  s.storesKg = 50_000;
  s.coins = 300;
  return s;
}

interface World {
  deps: ExpeditionDeps;
  journeys: InMemoryJourneys;
  wars: InMemoryWars;
  homeId: string;
  brodId: string;
  /** Rody: `a` (Lhota), `b` (Brod). */
  ids: { a: string; b: string };
}

async function setup(): Promise<World> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  const a = await houses.create({ playerId: 'pa', kind: 'player', createdAt: OLD });
  const b = await houses.create({ playerId: 'pb', kind: 'player', createdAt: OLD });
  const seat = await settlements.seatAtOrigin({
    ownerId: 'pa',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const home = await villages.add(seat.id, 'Lhota', lhota());
  const seatB = await settlements.createSeat({
    ownerId: 'pb',
    landscapeSeed: 2,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 1, y: 0 },
  });
  const brod = await villages.add(seatB!.id, 'Brod', brodState());
  const map: CampaignMap = { landscape: land(), obstacles: null, villageIds: [brod.id] };
  const journeys = new InMemoryJourneys();
  const wars = new InMemoryWars();
  let n = 0;
  const deps: ExpeditionDeps = {
    houses,
    villages,
    settlements,
    journeys,
    cells: { mapOf: () => Promise.resolve(map), villageMapOf: () => Promise.resolve(map) },
    world: OFFICIAL_WORLD,
    seeds: { nextSeed: () => 77 },
    worldSeed: 1,
    newId: () => `jny-${++n}`,
    wars,
  };
  const w = { deps, journeys, wars, homeId: home.id, brodId: brod.id, ids: { a: a.id, b: b.id } };
  const go = await musterExpedition(
    deps,
    input(w, [20, 22], {
      kind: 'order',
      order: { kind: 'go', pos: { x: 100, z: 100 } },
    }),
  );
  if (!go.ok) throw new Error(go.reason);
  // skupina dorazila a stojí (bod bez kroku workeru)
  rewrite(w, (s) => {
    for (const g of s.groups) g.goal = null;
  });
  return w;
}

function input(
  w: Pick<World, 'homeId'>,
  people: number[],
  command: ExpeditionCommand,
): Parameters<typeof commandParty>[1] {
  return { playerId: 'pa', villageId: w.homeId, people, command, now: NOW };
}

function rewrite(w: Pick<World, 'journeys'>, change: (s: JourneyState) => void): void {
  const row = w.journeys.rows.get('jny-1')! as { state: string };
  const s = JSON.parse(row.state) as JourneyState;
  change(s);
  row.state = JSON.stringify(s);
}

const buy = (hostId: string, wants: TradeGoods = { grain: 10 }): ExpeditionCommand => ({
  kind: 'trade',
  hostId,
  give: {},
  wants,
  maxCoins: 50,
});

describe('commandParty – Obchod skupiny', () => {
  it('stojící skupina na mapě vsi: záměr trade s objednávkou a maxCoins', async () => {
    const w = await setup();
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, input(w, [20, 22], buy(w.brodId)))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(w.journeys.intents.slice(before).map((i) => i.body)).toEqual([
      {
        kind: 'trade',
        people: [20, 22],
        hostId: w.brodId,
        give: {},
        wants: { grain: 10 },
        maxCoins: 50,
      },
    ]);
  });

  it('skupina v pohybu – odmítnuto, nic se nezapíše', async () => {
    const w = await setup();
    rewrite(w, (s) => {
      s.groups[0]!.goal = { cell: { x: 0, y: 0 }, pos: { x: 300, z: 300 } } as never;
    });
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, input(w, [20, 22], buy(w.brodId)))).toEqual({
      ok: false,
      reason: 'trade-not-here',
    });
    expect(w.journeys.intents).toHaveLength(before);
  });

  it('skupina v boji (napadená) – engaged', async () => {
    const w = await setup();
    rewrite(w, (s) => {
      s.parties[0]!.engaged = { journeyId: 'jx', fightId: 'f1' } as never;
    });
    expect(await commandParty(w.deps, input(w, [20, 22], buy(w.brodId)))).toMatchObject({
      ok: false,
      reason: 'engaged',
    });
  });

  it('cizí hlouček (člověk ze vsi, kterého výprava nezná) – nic', async () => {
    const w = await setup();
    const before = w.journeys.intents.length;
    const r = await commandParty(w.deps, input(w, [999], buy(w.brodId)));
    expect(r.ok).toBe(false);
    expect(w.journeys.intents).toHaveLength(before);
  });

  it('podvržené hostId (ne ves na mapě skupiny) – trade-not-here', async () => {
    const w = await setup();
    expect(await commandParty(w.deps, input(w, [20, 22], buy('jina-ves')))).toEqual({
      ok: false,
      reason: 'trade-not-here',
    });
  });

  it('ves rodu ve válce – at-war, nic se nezapíše', async () => {
    const w = await setup();
    await w.wars.start({
      houses: [w.ids.a, w.ids.b],
      startedAt: OLD,
      startedDay: 1,
      how: 'declared',
    });
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, input(w, [20, 22], buy(w.brodId)))).toEqual({
      ok: false,
      reason: 'at-war',
    });
    expect(w.journeys.intents).toHaveLength(before);
  });

  it('špatný tvar objednávky – trade-bad', async () => {
    const w = await setup();
    const bad: TradeGoods[] = [
      {},
      { grain: -1 },
      { grain: Number.POSITIVE_INFINITY },
      { men: 2 } as never,
      { gold: 1 } as never,
    ];
    for (const wants of bad) {
      expect(await commandParty(w.deps, input(w, [20], buy(w.brodId, wants)))).toEqual({
        ok: false,
        reason: 'trade-bad',
      });
    }
    const maxBad: ExpeditionCommand = {
      kind: 'trade',
      hostId: w.brodId,
      give: {},
      wants: { grain: 1 },
      maxCoins: -3,
    };
    expect(await commandParty(w.deps, input(w, [20], maxBad))).toEqual({
      ok: false,
      reason: 'trade-bad',
    });
  });
});

describe('groupTradeQuote – náhled ceny', () => {
  it('ceny, nabídka, co skupina nese, mince rodu a volné místo', async () => {
    const w = await setup();
    const quote = await groupTradeQuote(w.deps, {
      playerId: 'pa',
      villageId: w.homeId,
      people: [20, 22],
      hostId: w.brodId,
    });
    if ('refused' in quote) throw new Error(quote.refused);
    expect(quote.sells.grain).toBeGreaterThan(0);
    expect(quote.prices.grain).toBeGreaterThan(0);
    expect(quote.coins).toBe(40);
    expect(quote.room).toBeGreaterThan(0);
    expect(quote.carried).toBeDefined();
  });

  it('skupina nestojí u vsi hostId – refused', async () => {
    const w = await setup();
    const quote = await groupTradeQuote(w.deps, {
      playerId: 'pa',
      villageId: w.homeId,
      people: [20, 22],
      hostId: 'jina',
    });
    expect(quote).toEqual({ refused: 'trade-not-here' });
  });
});

describe('pohled skupiny – kde smí obchodovat', () => {
  async function party(w: World): Promise<PartyView> {
    const views = await expeditionViewsFor(
      { journeys: w.journeys, world: OFFICIAL_WORLD, trade: w.deps },
      { playerId: 'pa' },
    );
    return views[0]!.parties[0]!;
  }

  it('stojící skupina u vsi cizího rodu má trade (ves, jméno, rod) i nesené a volné místo', async () => {
    const w = await setup();
    rewrite(w, (s) => {
      s.lootFood = { grain: 20 } as never;
    });
    const p = await party(w);
    expect(p.trade).toMatchObject({ villageId: w.brodId, name: 'Brod', houseId: w.ids.b });
    expect(p.trade?.room).toBeGreaterThan(0);
    expect(p.trade?.carried).toBeDefined();
    expect(p.tradeWhy).toBeUndefined();
  });

  it('pohled a příkaz rozhodnou stejně – ves ve válce: bez trade, tradeWhy at-war', async () => {
    const w = await setup();
    await w.wars.start({
      houses: [w.ids.a, w.ids.b],
      startedAt: OLD,
      startedDay: 1,
      how: 'declared',
    });
    const p = await party(w);
    expect(p.trade).toBeUndefined();
    expect(p.tradeWhy).toBe('at-war');
    expect(await commandParty(w.deps, input(w, [20, 22], buy(w.brodId)))).toEqual({
      ok: false,
      reason: 'at-war',
    });
  });

  it('skupina v pohybu – bez trade i důvodu', async () => {
    const w = await setup();
    rewrite(w, (s) => {
      s.groups[0]!.goal = { cell: { x: 0, y: 0 }, pos: { x: 300, z: 300 } } as never;
    });
    const p = await party(w);
    expect(p.trade).toBeUndefined();
    expect(p.tradeWhy).toBeUndefined();
  });

  it('bez portů obchodu (starší volající) – pohled beze změny', async () => {
    const w = await setup();
    const views = await expeditionViewsFor(
      { journeys: w.journeys, world: OFFICIAL_WORLD },
      { playerId: 'pa' },
    );
    expect(views[0]!.parties[0]).not.toHaveProperty('trade');
    expect(views[0]!.parties[0]).not.toHaveProperty('tradeWhy');
  });
});
