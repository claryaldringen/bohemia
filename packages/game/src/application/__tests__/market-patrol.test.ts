import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import type { MarketOrder, VillageState } from '../../domain/village';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import {
  D,
  homeVillage,
  marketVillage,
} from '../../domain/village/trade/__tests__/market-fixtures';
import { bundle, sender } from '../../domain/vassalage/__tests__/shipment-fixtures';
import { PATROL_BLOCKED_REASON } from '../../domain/war/patrol-route';
import type { PatrolPoint } from '../patrols';
import { sendMarketExpedition, type MarketDeps } from '../market';
import type { LandscapeSource } from '../settlements';
import { sendShipment } from '../shipments';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemoryPlayerLock } from './in-memory-locks';
import { InMemoryPatrols, testPatrol } from './in-memory-patrols';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryShipments } from './in-memory-shipments';
import { InMemoryVillages } from './in-memory-villages';

// Výprava na trh a zásilka u hlídek z registru (docs/design/patrols.md – Rozhodnutí plánu 7; plán
// 2026-12-05-patrols – Úloha 10). Vlkov (H, hráč `pa`) na (0,0) s deseti mincemi (zásilku posílá odesílatel z testů zásilek), Lhota (M, hráč
// `pb`) na sousední mapě (1,0).

const NOW = new Date('2027-01-01T00:00:00Z');
const landscape = makeLandscape({ size: 48 });
const landscapes: LandscapeSource = { landscapeOf: () => landscape };
const ORDER: MarketOrder = { give: { grain: 600 }, wants: {}, stayDays: 1 };

interface World {
  deps: MarketDeps;
  villages: InMemoryVillages;
  patrols: InMemoryPatrols;
  h: string;
  m: string;
}

async function world(home: VillageState = homeVillage()): Promise<World> {
  const houses = new InMemoryHouses();
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const knowledge = new InMemoryKnowledge();
  const patrols = new InMemoryPatrols();
  for (const player of ['pa', 'pb']) {
    await houses.create({ playerId: player, kind: 'player', createdAt: NOW });
  }
  knowledge.world = { settlements, villages, houses };
  const place = (ownerId: string, x: number): Parameters<InMemorySettlements['create']>[0] => ({
    ownerId,
    landscapeSeed: 7 + x,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x, y: 0 },
  });
  const sH = (await settlements.createSeat(place('pa', 0)))!;
  const sM = (await settlements.create(place('pb', 1)))!;
  const h = (await villages.add(sH.id, 'Vlkov', { ...home, coins: 10 })).id;
  const m = (await villages.add(sM.id, 'Lhota', marketVillage())).id;
  return {
    deps: { villages, settlements, houses, knowledge, landscapes, patrols },
    villages,
    patrols,
    h,
    m,
  };
}

const send = (w: World): ReturnType<typeof sendMarketExpedition> =>
  sendMarketExpedition(w.deps, {
    playerId: 'pa',
    villageId: w.h,
    targetVillageId: w.m,
    order: ORDER,
    today: D,
  });

/** Hlídka Lhoty přes celou její mapu – cizí platí `feeCoins` oběma směry. */
const hostPatrol = (w: World, feeCoins: number): PatrolPoint =>
  testPatrol({ journeyId: 'jm', homeVillageId: w.m, cell: { x: 1, y: 0 }, feeCoins });

/** Mýto zapsané do schránky vsi `villageId`. */
const tolls = (w: World, villageId: string): number[] =>
  w.villages.inbox.events.flatMap((e) =>
    e.villageId === villageId && e.body.kind === 'toll-paid' ? [e.body.coins] : [],
  );

describe('výprava na trh u hlídek z registru', () => {
  it('cizí hlídka na cílové mapě – mince ubudou a vsi hlídky přijde mýto tam i zpět', async () => {
    const w = await world();
    await w.patrols.syncJourney('jm', [hostPatrol(w, 2)]);
    const result = await send(w);
    expect(result).toMatchObject({ ok: true });
    expect((await w.villages.find(w.h))!.state.coins).toBe(6);
    expect(tolls(w, w.m)).toEqual([4]);
  });

  it('vlastní hlídka doma bez průchodu vlastních – nejede a nic se neuloží', async () => {
    const w = await world();
    const closed = { blocked: true, feeCoins: 0, ownPass: false };
    await w.patrols.syncJourney('jh', [
      {
        ...testPatrol({ journeyId: 'jh', homeVillageId: w.h, cell: { x: 0, y: 0 }, feeCoins: 0 }),
        settings: { inward: closed, outward: closed },
      },
    ]);
    const version = (await w.villages.find(w.h))!.version;
    expect(await send(w)).toEqual({ ok: false, reason: PATROL_BLOCKED_REASON });
    expect((await w.villages.find(w.h))!.version).toBe(version);
  });

  it('hlídka mimo cestu i bez registru – beze změny', async () => {
    const plain = await world();
    const expected = await send(plain);
    const w = await world();
    await w.patrols.syncJourney('jx', [
      testPatrol({ journeyId: 'jx', homeVillageId: w.m, cell: { x: 1, y: 1 }, feeCoins: 5 }),
    ]);
    expect(await send(w)).toEqual(expected);
    expect((await w.villages.find(w.h))!.state).toEqual(
      (await plain.villages.find(plain.h))!.state,
    );
    expect(tolls(w, w.m)).toEqual([]);
  });
});

describe('zásilka u hlídek z registru', () => {
  it('cizí hlídka na cílové mapě – zaplatí při odeslání, vsi hlídky přijde mýto', async () => {
    // odesílatel zásilek – Vlkov z testů trhu nemá na dopravu společnou práci
    const w = await world({ ...sender(), lastDay: D });
    await w.patrols.syncJourney('jm', [hostPatrol(w, 1)]);
    const result = await sendShipment(
      {
        shipments: new InMemoryShipments(),
        villages: w.villages,
        settlements: w.deps.settlements as InMemorySettlements,
        locks: new InMemoryPlayerLock(),
        now: () => NOW,
        landscapes,
        patrols: w.patrols,
      },
      {
        fromVillageId: w.h,
        toVillageId: w.m,
        bundle: bundle({ grainKg: 100 }),
        purpose: 'levy',
        refId: 'levy:patrol',
        today: D,
      },
    );
    expect(result).toMatchObject({ ok: true });
    expect((await w.villages.find(w.h))!.state.coins).toBe(8);
    expect(tolls(w, w.m)).toEqual([2]);
  });
});
