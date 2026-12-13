import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import type { VillageState } from '../../domain/village/types';
import type { CampaignMap, JourneyState } from '../../domain/war';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import {
  commandParty,
  musterExpedition,
  type ExpeditionCommand,
  type ExpeditionDeps,
} from '../expedition';
import { expeditionViewsFor } from '../expedition-view';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Odvoz skupinou (plán Dobývání budov – Úloha 7): ověření stojící skupiny na mapě vsi ve válce
// a tvaru objednávky, záměr `take-goods` a pohled `PartyView.take`.

const DAY_MS = 86_400_000;
const NOW = new Date(OFFICIAL_WORLD.startMs + 100 * DAY_MS);
const OLD = new Date(NOW.getTime() - 400 * DAY_MS);

function lhota(): VillageState {
  return horseVillage([{ ...horse(1, 6), riderId: 12 }], 1, 4);
}

/** Brod s mincemi v dvorci (`coins`). */
function brodState(): VillageState {
  const s = horseVillage([]);
  s.coins = 12;
  return s;
}

interface World {
  deps: ExpeditionDeps;
  journeys: InMemoryJourneys;
  wars: InMemoryWars;
  homeId: string;
  brodId: string;
  ids: { a: string; b: string };
}

async function setup(war = true): Promise<World> {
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
    input(w, [20, 22], { kind: 'order', order: { kind: 'go', pos: { x: 100, z: 100 } } }),
  );
  if (!go.ok) throw new Error(go.reason);
  rewrite(w, (s) => {
    for (const g of s.groups) g.goal = null;
  });
  if (war)
    await wars.start({ houses: [a.id, b.id], startedAt: OLD, startedDay: 1, how: 'declared' });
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

const take = (
  villageId: string,
  wants: Record<string, number> = { coins: 12 },
): ExpeditionCommand => ({ kind: 'take-goods', villageId, wants }) as ExpeditionCommand;

describe('commandParty – Odvézt', () => {
  it('stojící skupina na mapě vsi ve válce: záměr take-goods s očištěnou objednávkou', async () => {
    const w = await setup();
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, input(w, [20, 22], take(w.brodId)))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(w.journeys.intents.slice(before).map((i) => i.body)).toEqual([
      { kind: 'take-goods', people: [20, 22], villageId: w.brodId, wants: { coins: 12 } },
    ]);
  });

  it('suroviny dílen jdou taky', async () => {
    const w = await setup();
    const before = w.journeys.intents.length;
    const command = { kind: 'take-goods', villageId: w.brodId, wants: {}, raw: { oreKg: 5 } };
    expect(await commandParty(w.deps, input(w, [20], command as ExpeditionCommand))).toMatchObject({
      ok: true,
    });
    expect(w.journeys.intents.slice(before).map((i) => i.body)).toEqual([
      { kind: 'take-goods', people: [20], villageId: w.brodId, wants: {}, raw: { oreKg: 5 } },
    ]);
  });

  it('ves v míru – not-at-war, nic se nezapíše', async () => {
    const w = await setup(false);
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, input(w, [20, 22], take(w.brodId)))).toEqual({
      ok: false,
      reason: 'not-at-war',
    });
    expect(w.journeys.intents).toHaveLength(before);
  });

  it('skupina v pohybu nebo ves, která není na mapě – trade-not-here', async () => {
    const w = await setup();
    expect(await commandParty(w.deps, input(w, [20, 22], take('jina-ves')))).toEqual({
      ok: false,
      reason: 'trade-not-here',
    });
    rewrite(w, (s) => {
      s.groups[0]!.goal = { cell: { x: 0, y: 0 }, pos: { x: 300, z: 300 } } as never;
    });
    expect(await commandParty(w.deps, input(w, [20, 22], take(w.brodId)))).toEqual({
      ok: false,
      reason: 'trade-not-here',
    });
  });

  it('špatný tvar objednávky – trade-bad', async () => {
    const w = await setup();
    const bad: Record<string, number>[] = [
      {},
      { coins: -1 },
      { coins: Number.POSITIVE_INFINITY },
      { men: 2 },
      { sword: 1.5 },
    ];
    for (const wants of bad) {
      expect(await commandParty(w.deps, input(w, [20], take(w.brodId, wants)))).toEqual({
        ok: false,
        reason: 'trade-bad',
      });
    }
  });

  it('cizí hlouček – nic se nezapíše', async () => {
    const w = await setup();
    const before = w.journeys.intents.length;
    const r = await commandParty(w.deps, input(w, [999], take(w.brodId)));
    expect(r.ok).toBe(false);
    expect(w.journeys.intents).toHaveLength(before);
  });
});

describe('expeditionViewsFor – PartyView.take', () => {
  const views = async (w: World): ReturnType<typeof expeditionViewsFor> =>
    expeditionViewsFor({ ...w.deps, journeys: w.journeys, trade: w.deps }, { playerId: 'pa' });

  it('jen u stojící skupiny na mapě vsi ve válce: vybavení k dispozici, nesené, místo', async () => {
    const w = await setup();
    const take = (await views(w))[0]!.parties[0]!.take;
    expect(take).toMatchObject({ villageId: w.brodId, name: 'Brod', home: w.homeId });
    expect(take!.atHand.goods.coins).toBe(12);
    expect(take!.room).toBeGreaterThan(0);
    expect(take!.carried).toBeDefined();
  });

  it('v pohybu, v míru – nic', async () => {
    const peace = await setup(false);
    expect((await views(peace))[0]!.parties[0]!.take).toBeUndefined();
    const w = await setup();
    rewrite(w, (s) => {
      s.groups[0]!.goal = { cell: { x: 0, y: 0 }, pos: { x: 300, z: 300 } } as never;
    });
    expect((await views(w))[0]!.parties[0]!.take).toBeUndefined();
  });
});
