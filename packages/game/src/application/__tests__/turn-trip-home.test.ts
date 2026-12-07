import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD, TOTAL_GAME_DAYS, realTimeOfMilliDay } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { TURN_HOMEWARD, type MarketOrder, type VillageState } from '../../domain/village';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import {
  D,
  homeVillage,
  marketVillage,
} from '../../domain/village/trade/__tests__/market-fixtures';
import { loadVillage } from '../load-village';
import { sendMarketExpedition, type MarketDeps } from '../market';
import type { LandscapeSource } from '../settlements';
import { travellersOnCell } from '../travellers-on-cell';
import { turnTripHome } from '../turn-trip-home';
import { deliverVillageMail } from '../village-mail';
import { InMemoryCaravans } from './in-memory-caravans';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryTravel } from './in-memory-travel';
import { InMemoryVillages } from './in-memory-villages';

// Návrat výpravy na rozkaz – tlačítko Domů (trade.md – Jak je postavené, Návrat výpravy; Martin
// 6. 12. 2026: „U výpravy tvé vsi bude navíc tlačítko Domů.“ – „Ano“). Vlkov (hráč `pa`, mapa 0,0)
// pošle v den D do Lhoty (`pb`, −1,0) 300 kg obilí – na trhu D + 7, doma D + 14.

const NOW = new Date('2027-01-01T00:00:00Z');
const landscape = makeLandscape({ size: 48 });
const landscapes: LandscapeSource = { landscapeOf: () => landscape };
const ORDER: MarketOrder = { give: { grain: 300 }, wants: { cows: 1 }, stayDays: 1 };

interface World {
  deps: MarketDeps & { travel: InMemoryTravel };
  villages: InMemoryVillages;
  h: string;
  m: string;
}

async function world(): Promise<World> {
  const houses = new InMemoryHouses();
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const knowledge = new InMemoryKnowledge();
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
  const sM = (await settlements.create(place('pb', -1)))!;
  const h = (await villages.add(sH.id, 'Vlkov', homeVillage())).id;
  const m = (await villages.add(sM.id, 'Lhota', marketVillage())).id;
  const travel = new InMemoryTravel();
  return { deps: { villages, settlements, houses, knowledge, landscapes, travel }, villages, h, m };
}

/** Výprava odeslaná v den D – id výpravy a klíč. */
async function sent(w: World): Promise<{ id: number; key: string }> {
  const out = await sendMarketExpedition(w.deps, {
    playerId: 'pa',
    villageId: w.h,
    targetVillageId: w.m,
    order: ORDER,
    today: D,
  });
  expect(out).toEqual({ ok: true, arriveDay: D + 7, returnDay: D + 14 });
  const e = (await w.villages.find(w.h))!.state.trade!.expeditions.at(-1)!;
  return { id: e.id, key: e.market!.key };
}

/** Dopočet vsi do dne `today` bez doručení její pošty. */
async function advance(w: World, villageId: string, today: number): Promise<VillageState> {
  await loadVillage(w.deps, { villageId, today, landscape });
  return (await w.villages.find(villageId))!.state;
}

/** Dopočet vsi do dne `today` a doručení její pošty – jako web i worker. */
async function load(w: World, villageId: string, today: number): Promise<VillageState> {
  await loadVillage(w.deps, { villageId, today, landscape });
  await deliverVillageMail(w.deps, villageId);
  return (await w.villages.find(villageId))!.state;
}

const turn = (w: World, expeditionId: number, today: number): ReturnType<typeof turnTripHome> =>
  turnTripHome(w.deps, { villageId: w.h, expeditionId, today, landscape });

describe('turnTripHome – výprava na trh se na rozkaz vrátí domů', () => {
  it('otočí se ráno D + 3, doma D + 5 se vším, co nesla; hostitel o ní neví', async () => {
    const w = await world();
    const { id, key } = await sent(w);
    await load(w, w.h, D + 2);
    expect(await turn(w, id, D + 2)).toEqual({ ok: true, returnDay: D + 5 });
    // příjezd zmizel ze schránky hostitele, domov má výsledek `turned` na den návratu
    const hostMail = await w.villages.inbox.pending(w.m, D - 6, TOTAL_GAME_DAYS);
    expect(hostMail.filter((e) => e.body.kind === 'market-arrive')).toEqual([]);
    const homeMail = await w.villages.inbox.pending(w.h, D + 2, TOTAL_GAME_DAYS);
    expect(homeMail.map((e) => [e.body.kind, e.day])).toEqual([['market-result', D + 5]]);
    expect(homeMail[0]!.body).toMatchObject({
      result: { key, sold: {}, bought: {}, unsold: { grain: 300 }, turned: true },
    });
    const turned = (await w.villages.find(w.h))!.state;
    expect(turned.outbox).toBeUndefined();
    expect(turned.trade!.expeditions.at(-1)!.market).toMatchObject({
      turnedDay: D + 3,
      returnDay: D + 5,
    });
    // druhé Domů – už jde domů
    expect(await turn(w, id, D + 2)).toEqual({ ok: false, reason: TURN_HOMEWARD });

    // v den návratu je doma i s obilím, nic neprodala ani nekoupila
    const before = await load(w, w.h, D + 4);
    const back = await load(w, w.h, D + 5);
    expect(back.trade?.expeditions.filter((e) => e.kind === 'market') ?? []).toEqual([]);
    expect(back.chronicle.find((e) => e.kind === 'market-returned')).toMatchObject({
      villageName: 'Lhota',
      sold: {},
      bought: {},
      unsold: { grain: 300 },
      turned: true,
    });
    expect(back.storesKg - before.storesKg).toBeGreaterThan(250);
    // hostitel výpravu nikdy neviděl – po dni trhu žádný výsledek pro ni nevydal
    const host = await advance(w, w.m, D + 9);
    expect(host.outbox?.filter((m) => m.body.kind === 'market-result') ?? []).toEqual([]);
  });

  it('registr cest: noha tam končí ráno D + 3, noha zpět jde domů a končí na začátku D + 5', async () => {
    const w = await world();
    const { id, key } = await sent(w);
    await load(w, w.h, D + 2);
    await turn(w, id, D + 2);
    const there = w.deps.travel.legs.get(`${key}:there`)!;
    const back = w.deps.travel.legs.get(`${key}:back`)!;
    expect(there.maps.at(-1)!.exit).toBe((D + 3) * 1000);
    expect(back.maps[0]!.enter).toBe((D + 3) * 1000);
    expect(back.maps.at(-1)!.exit).toBe((D + 5) * 1000);
    // scéna: na mapě, kde výprava v čase D + 3,5 je, jde domů
    const t = (D + 3) * 1000 + 500;
    const cell = back.maps.find((m) => m.enter <= t && t < m.exit)!.cell;
    const onCell = await travellersOnCell(
      {
        caravans: new InMemoryCaravans(),
        travel: w.deps.travel,
        worldSeed: 1,
        world: OFFICIAL_WORLD,
      },
      cell,
      realTimeOfMilliDay(t, OFFICIAL_WORLD),
    );
    expect(onCell).toEqual([
      expect.objectContaining({ key: `${key}:back`, back: true, expeditionId: id }),
    ]);
  });

  it('výsledek nezávisí na tom, po jakých kouscích se ves dopočítá', async () => {
    const run = async (days: number[]): Promise<string> => {
      const w = await world();
      const { id } = await sent(w);
      await load(w, w.h, D + 2);
      await turn(w, id, D + 2);
      let state: VillageState | null = null;
      for (const day of days) state = await load(w, w.h, day);
      return JSON.stringify(state);
    };
    const whole = await run([D + 8]);
    const pieces = await run([D + 3, D + 4, D + 5, D + 6, D + 7, D + 8]);
    expect(pieces).toBe(whole);
  });

  it('ves bez rozkazu Domů se chová stejně – výprava dojde na trh a vrátí se D + 14', async () => {
    const w = await world();
    const { key } = await sent(w);
    const host = await advance(w, w.m, D + 9);
    expect(host.outbox?.filter((m) => m.body.kind === 'market-result')).toEqual([
      expect.objectContaining({ villageId: w.h, ref: `${key}:out`, day: D + 14 }),
    ]);
  });
});

describe('turnTripHome – kovář a partner na žádost jiné vsi (Martin 7. 12. 2026: „Ano, mají“)', () => {
  /** Výprava z D jako kovář nebo partner – `by` doma i služba / partner v příjezdu u hostitele. */
  async function errand(w: World, by: 'smith' | 'kin'): Promise<{ id: number; key: string }> {
    const trip = await sent(w);
    const rec = (await w.villages.find(w.h))!;
    const state = structuredClone(rec.state);
    state.trade!.expeditions.find((e) => e.id === trip.id)!.by = by;
    await w.villages.save(w.h, state, rec.version);
    const event = w.villages.inbox.events.find(
      (e) => e.body.kind === 'market-arrive' && e.body.arrival.key === trip.key,
    )!;
    if (event.body.kind !== 'market-arrive') throw new Error('Chybí příjezd.');
    if (by === 'smith') event.body.arrival.service = { kind: 'shoeing', horses: 2 };
    else {
      event.body.arrival.kin = { seekerId: 5 };
      event.body.arrival.people = [{ good: 'men', people: [] }];
    }
    return trip;
  }

  it('kovář se vrátí a ves, která o něj žádala, dostane zprávu v den otočení', async () => {
    const w = await world();
    const { id, key } = await errand(w, 'smith');
    await load(w, w.h, D + 2);
    expect(await turn(w, id, D + 2)).toEqual({ ok: true, returnDay: D + 5 });
    const hostMail = await w.villages.inbox.pending(w.m, D - 6, TOTAL_GAME_DAYS);
    expect(hostMail.map((e) => [e.body.kind, e.day])).toEqual([['trip-turned', D + 3]]);
    expect(hostMail[0]!.body).toEqual({
      kind: 'trip-turned',
      key,
      by: 'smith',
      fromVillageId: w.h,
      fromName: 'Vlkov',
    });
    const host = await advance(w, w.m, D + 3);
    expect(host.chronicle.find((e) => e.kind === 'trip-turned')).toEqual({
      day: D + 3,
      kind: 'trip-turned',
      by: 'smith',
      villageName: 'Vlkov',
      villageId: w.h,
    });
  });

  it('ženich se vrátí – nevěstina ves dostane zprávu, že svatba nebude', async () => {
    const w = await world();
    const { id } = await errand(w, 'kin');
    await load(w, w.h, D + 2);
    expect(await turn(w, id, D + 2)).toEqual({ ok: true, returnDay: D + 5 });
    const hostMail = await w.villages.inbox.pending(w.m, D - 6, TOTAL_GAME_DAYS);
    expect(hostMail.map((e) => e.body)).toEqual([
      expect.objectContaining({ kind: 'trip-turned', by: 'kin', groom: true }),
    ]);
  });
});
