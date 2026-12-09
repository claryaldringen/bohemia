import { describe, expect, it } from 'vitest';
import { TOTAL_GAME_DAYS } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import {
  MARKET_BAD_ORDER,
  MARKET_NO_PEOPLE,
  MARKET_OVER_STOCK,
  foundVillage,
  type MarketOrder,
  type VillageState,
} from '../../domain/village';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import {
  D,
  homeVillage,
  marketVillage,
  report,
} from '../../domain/village/trade/__tests__/market-fixtures';
import type { SeenCell, SeenPart } from '../../domain/war';
import { cellWeatherSeed } from '../../domain/world/cell-weather';
import { routeRiverSteps } from '../../domain/world/route-floods';
import { FLOOD } from '../../domain/village/rules/rules-disasters';
import { loadVillage } from '../load-village';
import { travelLegDays } from '../../domain/world/travel-tempo';
import { routeFloodFords, routeStages } from '../nearby';
import {
  MARKET_GONE,
  MARKET_UNKNOWN,
  marketOverview,
  sendMarketExpedition,
  type MarketDeps,
} from '../market';
import type { LandscapeSource } from '../settlements';
import { VILLAGE_TRAVELLING } from '../update-village';
import { deliverVillageMail } from '../village-mail';
import { InMemoryCaravans, caravanRow } from './in-memory-caravans';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';

// Přehled vsí a odeslání výpravy na trh (markets.md – Pravidla 2, 3 a 8; Rozhodnutí plánu 2, body
// 2 a 7). Hráč `pa` má Vlkov (H, 0,0) a druhou ves Dolní (1,0); cizí Lhota (M, hráč `pb`) je na
// mapě (-1,0), Horní (hráč `pc`) na (3,0) jen ze znalosti rodu a Daleká (hráč `pd`, 7,0) jen ze zprávy.

import { InMemoryWorldReports } from './in-memory-world-reports';

const NOW = new Date('2027-01-01T00:00:00Z');
const landscape = makeLandscape({ size: 48 });
const landscapes: LandscapeSource = { landscapeOf: () => landscape };
const ORDER: MarketOrder = { give: { grain: 600 }, wants: { cows: 1 }, stayDays: 1 };

/** Ves v nejmenší podobě – má jen žít. */
const plain = (): VillageState => ({
  ...foundVillage({ seed: 5, day: 0, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  lastDay: D,
});

interface World {
  deps: MarketDeps & { knowledge: InMemoryKnowledge };
  villages: InMemoryVillages;
  settlements: InMemorySettlements;
  ids: Record<'h' | 'own' | 'm' | 'far' | 'news', string>;
  settlementOf: Record<string, string>;
}

const place = (
  ownerId: string,
  x: number,
  y = 0,
): Parameters<InMemorySettlements['create']>[0] => ({
  ownerId,
  landscapeSeed: 7 + x,
  layerVersions: CURRENT_LAYER_VERSIONS,
  worldCell: { x, y },
});

async function world(options: { home?: VillageState; isolatedHome?: true } = {}): Promise<World> {
  const houses = new InMemoryHouses();
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const knowledge = new InMemoryKnowledge();
  for (const player of ['pa', 'pb', 'pc', 'pd']) {
    await houses.create({ playerId: player, kind: 'player', createdAt: NOW });
  }
  knowledge.world = { settlements, villages, houses };
  const sH = (await settlements.createSeat(
    options.isolatedHome
      ? { ...place('pa', 0), worldCell: undefined as never, localCell: { x: 0, y: 0 } }
      : place('pa', 0),
  ))!;
  const sOwn = (await settlements.create(
    options.isolatedHome
      ? { ...place('pa', 1), worldCell: undefined as never, localCell: { x: 1, y: 0 } }
      : place('pa', 1),
  ))!;
  const sM = (await settlements.create(place('pb', -1)))!;
  const sFar = (await settlements.create(place('pc', 3)))!;
  const sNews = (await settlements.create(place('pd', 7)))!;
  const ids = {
    h: (await villages.add(sH.id, 'Vlkov', options.home ?? homeVillage())).id,
    own: (await villages.add(sOwn.id, 'Dolní', plain())).id,
    m: (await villages.add(sM.id, 'Lhota', marketVillage())).id,
    far: (await villages.add(sFar.id, 'Horní', plain())).id,
    news: (await villages.add(sNews.id, 'Daleká', plain())).id,
  };
  return {
    deps: { villages, settlements, houses, knowledge, landscapes },
    villages,
    settlements,
    ids,
    settlementOf: {
      [ids.h]: sH.id,
      [ids.own]: sOwn.id,
      [ids.m]: sM.id,
      [ids.far]: sFar.id,
      [ids.news]: sNews.id,
    },
  };
}

/** Rod `pa` viděl na mapě (3,0) tři obydlí, jedno z nich hrnčířskou dílnu. */
async function seeFar(w: World): Promise<void> {
  const dwelling = (id: number, craft?: 'potter'): SeenPart => ({
    key: `dwelling:${id}`,
    pos: { x: id, z: 0 },
    day: D - 20 + id,
    data: {
      kind: 'dwelling',
      id,
      type: 'zemnice',
      position: { x: id, z: 0, rotation: 0 },
      condition: 1,
      ...(craft ? { craft } : {}),
    },
  });
  const seen: SeenCell = {
    villageId: w.ids.far,
    trail: [[1, 0]],
    parts: [dwelling(1), dwelling(2, 'potter'), dwelling(3)],
  };
  const house = (await w.deps.houses.activeOf('pa'))!;
  await w.deps.knowledge.merge(house.id, { x: 3, y: 0 }, seen);
}

async function setState(
  w: World,
  villageId: string,
  change: (s: VillageState) => VillageState,
): Promise<void> {
  const record = (await w.villages.find(villageId))!;
  await w.villages.save(villageId, change(record.state), record.version);
}

const input = (w: World, targetVillageId?: string): Parameters<typeof sendMarketExpedition>[1] => ({
  playerId: 'pa',
  villageId: w.ids.h,
  targetVillageId: targetVillageId ?? w.ids.m,
  order: ORDER,
  today: D,
});

describe('marketOverview', () => {
  it('vlastní ves, cizí soused, ves ze znalosti rodu a ves jen ze zprávy', async () => {
    const w = await world();
    await seeFar(w);
    await setState(w, w.ids.h, (s) => ({
      ...s,
      news: [{ villageId: w.ids.news, name: 'Daleká', report, prices: { grain: 0.9 } }],
    }));
    const overview = (await marketOverview(w.deps, { playerId: 'pa', villageId: w.ids.h }))!;
    expect(overview.map((v) => v.name)).toEqual(['Dolní', 'Lhota', 'Horní', 'Daleká']);
    const by = (name: string) => overview.find((v) => v.name === name)!;
    // dny tempem výprav (travel.md – Pravidla 1): soused 2 × 2,584 dne → 6, 3 mapy 15,502 → 16,
    // 7 map 36,170 → 37
    expect(by('Dolní')).toMatchObject({ own: true, cells: 1, travelDays: 6, blocked: null });
    expect(by('Lhota')).toMatchObject({ own: false, cells: 1, travelDays: 6, seen: null });
    expect(by('Lhota').stages).toEqual([2584, 2584]);
    expect(by('Horní')).toMatchObject({ cells: 3, travelDays: 16, blocked: null });
    expect(by('Horní').seen).toEqual({ day: D - 17, houses: 3, crafts: ['potter'] });
    expect(by('Daleká')).toMatchObject({ cells: 7, travelDays: 37, seen: null });
    expect(by('Daleká').news).toMatchObject({ report, prices: { grain: 0.9 } });
    // domovská ves v přehledu není
    expect(overview.some((v) => v.villageId === w.ids.h)).toBe(false);
  });

  it('bez znalosti rodu a bez zprávy cizí vzdálená ves v přehledu není', async () => {
    const w = await world();
    const overview = (await marketOverview(w.deps, { playerId: 'pa', villageId: w.ids.h }))!;
    expect(overview.map((v) => v.name)).toEqual(['Dolní', 'Lhota']);
  });

  it('vymřelá ves je zablokovaná s důvodem', async () => {
    const w = await world();
    await setState(w, w.ids.m, (s) => ({ ...s, extinctDay: D - 3 }));
    const overview = (await marketOverview(w.deps, { playerId: 'pa', villageId: w.ids.h }))!;
    expect(overview.find((v) => v.name === 'Lhota')?.blocked).toBe(MARKET_GONE);
  });

  it('archivovaná ves v přehledu není', async () => {
    const w = await world();
    w.settlements.archived.add(w.settlementOf[w.ids.m]!);
    const overview = (await marketOverview(w.deps, { playerId: 'pa', villageId: w.ids.h }))!;
    expect(overview.map((v) => v.name)).toEqual(['Dolní']);
  });

  it('odříznutý rod vidí jen své vsi', async () => {
    const w = await world({ isolatedHome: true });
    await setState(w, w.ids.h, (s) => ({
      ...s,
      news: [{ villageId: w.ids.m, name: 'Lhota', report }],
    }));
    const overview = (await marketOverview(w.deps, { playerId: 'pa', villageId: w.ids.h }))!;
    expect(overview.map((v) => v.name)).toEqual(['Dolní']);
  });

  it('správce cizí vsi nevidí ostatní vsi držitele ani jeho znalost mapy, sousedy a zprávy ano', async () => {
    const w = await world();
    await seeFar(w);
    await setState(w, w.ids.h, (s) => ({
      ...s,
      news: [{ villageId: w.ids.news, name: 'Daleká', report, prices: { grain: 0.9 } }],
    }));
    const overview = (await marketOverview(w.deps, {
      playerId: 'pa',
      actorId: 'ps',
      villageId: w.ids.h,
    }))!;
    // Dolní (druhá ves držitele) a Horní (jen ze znalosti rodu) mizí; Lhota (soused) a Daleká (zpráva) zůstávají
    expect(overview.map((v) => v.name)).toEqual(['Lhota', 'Daleká']);
  });

  it('zpráva o druhé vsi držitele: držitel ji v přehledu vidí, správce ne', async () => {
    const w = await world();
    await setState(w, w.ids.h, (s) => ({
      ...s,
      news: [{ villageId: w.ids.own, name: 'Dolní', report }],
    }));
    const input = { playerId: 'pa', villageId: w.ids.h };
    const holder = (await marketOverview(w.deps, input))!;
    expect(holder.find((v) => v.name === 'Dolní')?.news).toMatchObject({ report });
    const steward = (await marketOverview(w.deps, { ...input, actorId: 'ps' }))!;
    expect(steward.map((v) => v.name)).toEqual(['Lhota']);
  });

  it('zpráva o sousední vsi: obchodníci z jiných vsí držitele jsou správci bez jména, držiteli se jménem', async () => {
    const w = await world();
    const traders = [
      { name: 'Dolní', villageId: w.ids.own, day: D - 1, goods: [] },
      { name: 'Cizí', villageId: w.ids.far, day: D - 2, goods: [] },
      { name: 'Starý', day: D - 3, goods: [] },
      { name: 'Domů', villageId: w.ids.h, day: D - 4, goods: [] },
    ];
    await setState(w, w.ids.h, (s) => ({
      ...s,
      news: [{ villageId: w.ids.m, name: 'Lhota', report: { ...report, traders } }],
    }));
    const input = { playerId: 'pa', villageId: w.ids.h };
    const names = (list: Awaited<ReturnType<typeof marketOverview>>): string[] =>
      list!.find((v) => v.name === 'Lhota')!.news!.report.traders.map((t) => t.name);
    expect(names(await marketOverview(w.deps, input))).toEqual(['Dolní', 'Cizí', 'Starý', 'Domů']);
    // správce: jen ves, kterou zná (domovská ves správcovské vsi), jinak bez jména
    expect(names(await marketOverview(w.deps, { ...input, actorId: 'ps' }))).toEqual([
      '',
      '',
      '',
      'Domů',
    ]);
  });

  it('ves, která není hráče, vrátí null', async () => {
    const w = await world();
    expect(await marketOverview(w.deps, { playerId: 'pb', villageId: w.ids.h })).toBeNull();
    expect(await marketOverview(w.deps, { playerId: 'pa', villageId: 'neni' })).toBeNull();
  });
});

describe('sendMarketExpedition', () => {
  it('neznámý cíl vrátí MARKET_UNKNOWN a nic se neuloží', async () => {
    const w = await world();
    const version = (await w.villages.find(w.ids.h))!.version;
    for (const target of [w.ids.far, 'neni']) {
      expect(await sendMarketExpedition(w.deps, input(w, target))).toEqual({
        ok: false,
        reason: MARKET_UNKNOWN,
      });
    }
    expect((await w.villages.find(w.ids.h))!.version).toBe(version);
  });

  it('nedostatek zboží vrátí důvod z jádra a nic se neuloží', async () => {
    const w = await world();
    const version = (await w.villages.find(w.ids.h))!.version;
    const result = await sendMarketExpedition(w.deps, {
      ...input(w),
      order: { give: { grain: 1e9 }, wants: {}, stayDays: 1 },
    });
    expect(result).toEqual({ ok: false, reason: 'Tolik ves nemá.' });
    expect((await w.villages.find(w.ids.h))!.version).toBe(version);
  });

  it('vlastní domovská ves, zaniklá, na cestě, archivovaná a odříznutá se odmítnou', async () => {
    const w = await world();
    expect(await sendMarketExpedition(w.deps, input(w, w.ids.h))).toEqual({
      ok: false,
      reason: MARKET_UNKNOWN,
    });
    await setState(w, w.ids.own, (s) => ({ ...s, extinctDay: D - 1 }));
    expect(await sendMarketExpedition(w.deps, input(w, w.ids.own))).toEqual({
      ok: false,
      reason: MARKET_GONE,
    });
    await setState(w, w.ids.m, (s) => ({ ...s, abandonedDay: D - 1 }));
    expect(await sendMarketExpedition(w.deps, input(w, w.ids.m))).toEqual({
      ok: false,
      reason: MARKET_GONE,
    });
    await setState(w, w.ids.m, (s) => {
      const next: VillageState = { ...s, journey: {} as never };
      delete next.abandonedDay;
      return next;
    });
    expect(await sendMarketExpedition(w.deps, input(w, w.ids.m))).toEqual({
      ok: false,
      reason: VILLAGE_TRAVELLING,
    });
    w.settlements.archived.add(w.settlementOf[w.ids.m]!);
    expect(await sendMarketExpedition(w.deps, input(w, w.ids.m))).toEqual({
      ok: false,
      reason: MARKET_UNKNOWN,
    });
    // nic z toho výpravu nezaložilo
    expect((await w.villages.find(w.ids.h))!.state.trade?.expeditions ?? []).toEqual([]);
    const iso = await world({ isolatedHome: true });
    await setState(iso, iso.ids.h, (s) => ({
      ...s,
      news: [{ villageId: iso.ids.m, name: 'Lhota', report }],
    }));
    expect(await sendMarketExpedition(iso.deps, input(iso))).toEqual({
      ok: false,
      reason: MARKET_UNKNOWN,
    });
  });

  it('správce nesmí zvolit ostatní vsi držitele ani vsi z jeho znalosti mapy', async () => {
    const w = await world();
    await seeFar(w);
    const version = (await w.villages.find(w.ids.h))!.version;
    for (const target of [w.ids.own, w.ids.far]) {
      expect(await sendMarketExpedition(w.deps, { ...input(w, target), actorId: 'ps' })).toEqual({
        ok: false,
        reason: MARKET_UNKNOWN,
      });
    }
    expect((await w.villages.find(w.ids.h))!.version).toBe(version);
    // soused projde i za správce
    const ok = await sendMarketExpedition(w.deps, { ...input(w), actorId: 'ps' });
    expect(ok.ok).toBe(true);
  });

  it('pobyt musí být celý a kladný', async () => {
    const w = await world();
    for (const stayDays of [0, -1, 1.5, Number.NaN, Infinity]) {
      const result = await sendMarketExpedition(w.deps, {
        ...input(w),
        order: { ...ORDER, stayDays },
      });
      expect(result.ok).toBe(false);
    }
    expect((await w.villages.find(w.ids.h))!.state.trade?.expeditions ?? []).toEqual([]);
  });

  it('úspěch: výprava na trh a příjezd ve schránce hostitele po dnech cesty', async () => {
    const w = await world();
    const result = await sendMarketExpedition(w.deps, input(w));
    // k sousedovi 6 dní tam a 6 zpět (tempo výprav – travel.md, Pravidla 1)
    expect(result).toEqual({ ok: true, arriveDay: D + 7, returnDay: D + 14 });
    const home = (await w.villages.find(w.ids.h))!.state;
    const trip = home.trade!.expeditions.find((e) => e.kind === 'market');
    expect(trip?.market?.villageId).toBe(w.ids.m);
    expect(trip?.destination?.firstStep).toBe('W');
    const pending = await w.villages.inbox.pending(w.ids.m, D - 6, TOTAL_GAME_DAYS);
    expect(
      pending.map((e) => [e.body.kind === 'market-arrive' ? e.body.arrival.key : '', e.day]),
    ).toEqual([[`market:${w.ids.h}:${trip!.id}`, D + 7]]);
    expect(home.outbox).toBeUndefined();
  });

  it('cíl na řece kostry, molo a člun doma – výprava člunem (boats.md – Vozí všechno, co vůz)', async () => {
    // svět 153: z Vlkova (0,0) teče řeka kostry na západ do Lhoty (−1,0), Vlkov (1,0) na ní neleží
    const home = homeVillage();
    home.piers = [{ id: 1, position: { x: 10, z: 10, rotation: 0 }, builtDay: D - 100 }];
    home.boats = [{ id: 1, builtDay: D - 50 }];
    const w = await world({ home });
    const deps = { ...w.deps, worldSeed: 153 };
    const overview = (await marketOverview(deps, { playerId: 'pa', villageId: w.ids.h }))!;
    const lhota = overview.find((v) => v.villageId === w.ids.m)!;
    expect(lhota.river).toEqual({ direction: 'down', cells: 1 });
    expect(overview.find((v) => v.villageId === w.ids.own)).not.toHaveProperty('river');
    // 300 kg obilí: čtyřkolák se 2 lidmi, nebo člun s jedním – jede člun
    const order: MarketOrder = { give: { grain: 300 }, wants: {}, stayDays: 1 };
    const result = await sendMarketExpedition(deps, { ...input(w), order });
    // člunem po proudu 3 dny, zpět proti proudu 7 (člun drží poměr k chůzi)
    expect(result).toEqual({ ok: true, arriveDay: D + 4, returnDay: D + 12 });
    const state = (await w.villages.find(w.ids.h))!.state;
    const trip = state.trade!.expeditions.find((e) => e.kind === 'market')!;
    expect(trip).toMatchObject({ porters: 1, boats: [1] });
    expect(trip.carts).toBeUndefined();
    expect(trip.market).toMatchObject({ boats: 1, travelDays: 3, backDays: 7 });
    // bez seedu světa (testy) cíl řeku nemá – vůz
    const plain = await world({ home: structuredClone(home) });
    await sendMarketExpedition(plain.deps, { ...input(plain), order });
    const byCart = (await plain.villages.find(plain.ids.h))!.state.trade!.expeditions[0]!;
    expect(byCart).toMatchObject({ porters: 2, carts: [1] });
    expect(byCart.boats).toBeUndefined();
  });

  it('rod si zapíše mapy cesty (travel) se dnem odeslání a snímkem sídla; bez úložiště nic', async () => {
    const w = await world();
    await seeFar(w);
    const reports = new InMemoryWorldReports();
    reports.settlements.push({
      cell: { x: 3, y: 0 },
      houseId: 'h-c',
      villages: [{ id: w.ids.far, name: 'Horní', asleep: false }],
    });
    const deps = {
      ...w.deps,
      worldReports: reports,
      worldDirectory: { entriesOf: () => Promise.resolve([]) },
    };
    expect(await sendMarketExpedition(deps, input(w, w.ids.far))).toMatchObject({ ok: true });
    const written = await reports.ofHouse((await w.deps.houses.activeOf('pa'))!.id);
    // domovská mapa (0,0) ne, cíl a mapy mezi ano
    expect(written.map((r) => `${r.cell.x},${r.cell.y}`)).toEqual(['1,0', '2,0', '3,0']);
    expect(written.every((r) => r.source === 'travel' && r.day === D)).toBe(true);
    expect(written[2]!.settlement).toMatchObject({ villages: [{ name: 'Horní' }] });
    expect(written[0]!.settlement).toBeNull();
    // cizí rod nic
    expect(await reports.ofHouse((await w.deps.houses.activeOf('pb'))!.id)).toEqual([]);
    // bez úložiště se výprava odešle beze změny
    const plain = await world();
    await seeFar(plain);
    expect(await sendMarketExpedition(plain.deps, input(plain, plain.ids.far))).toMatchObject({
      ok: true,
    });
  });

  it('výprava člunem po řece zapíše mapy řeky (světa 153: Lhota po proudu)', async () => {
    const home = homeVillage();
    home.piers = [{ id: 1, position: { x: 10, z: 10, rotation: 0 }, builtDay: D - 100 }];
    home.boats = [{ id: 1, builtDay: D - 50 }];
    const w = await world({ home });
    const reports = new InMemoryWorldReports();
    const deps = {
      ...w.deps,
      worldSeed: 153,
      worldReports: reports,
      worldDirectory: { entriesOf: () => Promise.resolve([]) },
    };
    const order: MarketOrder = { give: { grain: 300 }, wants: {}, stayDays: 1 };
    await sendMarketExpedition(deps, { ...input(w), order });
    const written = await reports.ofHouse((await w.deps.houses.activeOf('pa'))!.id);
    expect(written.map((r) => `${r.cell.x},${r.cell.y}`)).toEqual(['-1,0']);
  });

  it('ves pozadu se napřed dopočte a příjezd padne na den po dnech cesty', async () => {
    const w = await world({ home: { ...homeVillage(), lastDay: D - 5 } });
    const result = await sendMarketExpedition(w.deps, input(w));
    expect(result).toEqual({ ok: true, arriveDay: D + 7, returnDay: D + 14 });
    const home = (await w.villages.find(w.ids.h))!.state;
    expect(home.lastDay).toBe(D);
    const trip = home.trade!.expeditions.find((e) => e.kind === 'market');
    expect(trip?.startedDay).toBe(D + 1);
    const pending = await w.villages.inbox.pending(w.ids.m, D - 6, TOTAL_GAME_DAYS);
    expect(pending.map((e) => e.day)).toEqual([D + 7]);
  });

  // Výprava hráče s mincemi (markets.md – Rozhodnutí plánu 4, body 1 a 4; Martin 25. 11. 2026: „Mince
  // utrácí jen vojvoda/správce“)
  const coinsHome = (): VillageState => ({ ...homeVillage(), coins: 400 });
  const send = (
    w: World,
    order: MarketOrder,
    fields: { actorId?: string; targetVillageId?: string } = {},
  ): ReturnType<typeof sendMarketExpedition> =>
    sendMarketExpedition(w.deps, { ...input(w), order, ...fields });
  const coinOrder: MarketOrder = { give: { coins: 400 }, wants: { grain: 200 }, stayDays: 1 };

  it('mince na seznamu i víc mincí, než ves má, se odmítnou a nic se neuloží', async () => {
    const w = await world({ home: coinsHome() });
    const version = (await w.villages.find(w.ids.h))!.version;
    expect(await send(w, { ...coinOrder, wants: { grain: 200, coins: 1 } })).toEqual({
      ok: false,
      reason: MARKET_BAD_ORDER,
    });
    expect(await send(w, { ...coinOrder, give: { coins: 401 } })).toEqual({
      ok: false,
      reason: MARKET_OVER_STOCK,
    });
    // co lidé domů neunesou, se za mince koupit nedá (8 dospělých a čtyřkolák)
    expect(await send(w, { ...coinOrder, wants: { pottery: 2_000 } })).toEqual({
      ok: false,
      reason: MARKET_NO_PEOPLE,
    });
    const home = (await w.villages.find(w.ids.h))!;
    expect(home.version).toBe(version);
    expect(home.state.coins).toBe(400);
    expect(await w.villages.inbox.pending(w.ids.m, D - 6, TOTAL_GAME_DAYS)).toEqual([]);
  });

  it('výprava se 400 mincemi a seznamem 200 kg obilí: 180 kg za 2 mince, 398 se vrátí domů', async () => {
    const w = await world({ home: coinsHome() });
    await setState(w, w.ids.m, () => {
      const host = marketVillage(0);
      return { ...host, storesKg: host.storesKg + 1_000 };
    });
    expect(await send(w, coinOrder)).toEqual({ ok: true, arriveDay: D + 7, returnDay: D + 14 });
    const left = (await w.villages.find(w.ids.h))!.state;
    expect(left).not.toHaveProperty('coins');
    const [arrive] = await w.villages.inbox.pending(w.ids.m, D - 6, TOTAL_GAME_DAYS);
    expect(arrive!.body).toMatchObject({
      kind: 'market-arrive',
      arrival: { goods: { coins: 400 }, wants: { grain: 200 } },
    });

    // trh u hostitele a pošta domů – stejné use-casy volá web i worker
    const load = async (villageId: string, today: number): Promise<VillageState> => {
      await loadVillage(w.deps, { villageId, today, landscape });
      await deliverVillageMail(w.deps, villageId);
      return (await w.villages.find(villageId))!.state;
    };
    const host = await load(w.ids.m, D + 7);
    // 200 kg ÷ 90 = 2,22 – za celé mince dolů 2 mince = 180 kg (gold.md – Mince 2,4 g, bod 9)
    expect(host.coins).toBe(2);
    expect(host.chronicle.find((e) => e.kind === 'market-held')).toMatchObject({
      sold: { grain: expect.closeTo(180, 6) },
      bought: { coins: 2 },
    });
    const back = await load(w.ids.h, D + 14);
    expect(back.coins).toBe(398);
    expect(back.chronicle.find((e) => e.kind === 'market-returned')).toMatchObject({
      bought: { grain: expect.closeTo(180, 6) },
      sold: {},
    });
    expect(back.trade!.expeditions.filter((e) => e.kind === 'market')).toEqual([]);
    // přibylo 180 kg proti téže vsi, které výprava nic nepřivezla (sýpka z nich den ztratila zlomek)
    const other = await world({ home: structuredClone(left) });
    await loadVillage(other.deps, { villageId: other.ids.h, today: D + 14, landscape });
    const without = (await other.villages.find(other.ids.h))!.state;
    expect(back.storesKg - without.storesKg).toBeCloseTo(180, 0);
  });

  it('správce cizí vsi utratí její mince u souseda, do vsí držitele je nepošle', async () => {
    const w = await world({ home: coinsHome() });
    await seeFar(w);
    for (const target of [w.ids.own, w.ids.far]) {
      expect(await send(w, coinOrder, { actorId: 'ps', targetVillageId: target })).toEqual({
        ok: false,
        reason: MARKET_UNKNOWN,
      });
    }
    expect((await w.villages.find(w.ids.h))!.state.coins).toBe(400);
    expect(await send(w, coinOrder, { actorId: 'ps' })).toMatchObject({ ok: true });
    expect((await w.villages.find(w.ids.h))!.state).not.toHaveProperty('coins');
  });
});

/**
 * Fakta map cesty (`caravans.mapsOn` – travel.md, Pravidla 1): Dolní (1,0) se stezkou rychlejší než
 * typická mapa, Horní (3,0) s vlastní stezkou a na téže mapě rychlejší ves U; (2,0) bez sídla.
 */
function withMaps(w: World): InMemoryCaravans {
  const caravans = new InMemoryCaravans();
  const dolni = caravanRow({ x: 1, y: 0 }, { milliDays: 700 });
  caravans.rows = [
    { ...dolni, villages: dolni.villages.map((v) => ({ ...v, id: w.ids.own })) },
    {
      ...caravanRow({ x: 3, y: 0 }),
      villages: [
        {
          id: w.ids.far,
          asleep: false,
          caravanFacts: { milliDays: 900, fordBridges: false, trailM: 3_000 },
        },
        { id: 'U', asleep: false, caravanFacts: { milliDays: 500, fordBridges: false } },
      ],
    },
  ];
  w.deps.caravans = caravans;
  return caravans;
}

describe('výprava na trh – dny z map cesty (travel.md – Pravidla 1)', () => {
  it('přehled – úseky z map cesty jedním dotazem, odříznutý rod bez dotazu', async () => {
    const w = await world();
    await seeFar(w);
    const caravans = withMaps(w);
    const overview = (await marketOverview(w.deps, { playerId: 'pa', villageId: w.ids.h }))!;
    expect(caravans.mapsOnQueries).toHaveLength(1);
    const home = (await w.villages.find(w.ids.h))!;
    const horni = overview.find((v) => v.villageId === w.ids.far)!;
    expect(horni.stages).toEqual(
      await routeStages(
        { caravans },
        { from: { x: 0, y: 0 }, to: { x: 3, y: 0 }, targetVillageId: w.ids.far, home: home.state },
      ),
    );
    // typicky 3 mapy 15,502 dne → 16; Dolní na mapě mezi je rychlejší, Horní má delší stezku
    expect(horni.travelDays).toBe(travelLegDays({ stages: horni.stages }));
    expect(horni.travelDays).toBe(15);
    // Lhota (-1,0) mapu se sídlem v registru nemá – typická
    expect(overview.find((v) => v.villageId === w.ids.m)!.travelDays).toBe(6);

    const isolated = await world({ isolatedHome: true });
    const none = withMaps(isolated);
    expect(
      await marketOverview(isolated.deps, { playerId: 'pa', villageId: isolated.ids.h }),
    ).not.toBeNull();
    expect(none.mapsOnQueries).toHaveLength(0);
  });

  it('sendMarketExpedition – dny cesty z map cesty', async () => {
    const w = await world();
    await seeFar(w);
    const caravans = withMaps(w);
    const home = (await w.villages.find(w.ids.h))!;
    const from = { x: 0, y: 0 };
    const to = { x: 3, y: 0 };
    const targetVillageId = w.ids.far;
    const stages = await routeStages(
      { caravans },
      {
        from,
        to,
        targetVillageId,
        home: home.state,
      },
    );
    const today = D;
    const result = await sendMarketExpedition(w.deps, input(w, targetVillageId));
    expect(result).toMatchObject({ ok: true, arriveDay: today + 1 + travelLegDays({ stages }) });
    expect(travelLegDays({ stages })).toBe(15);
  });
});

describe('výprava přes mapu s povodní (plán mostů, mýta a karavan – Úloha 18)', () => {
  /** Den odeslání výpravy do Brodku a den příjezdu a návratu bez čekání (21 dní tam i zpět). */
  const DEPART = D - 9;
  const ARRIVE = DEPART + 1 + 21;
  const RETURN = ARRIVE + 1 + 21;
  const floodInput = (w: World, target: string): ReturnType<typeof input> => ({
    ...input(w, target),
    today: DEPART,
  });

  // svět 144: cesta z Vlkova (0,0) do Brodku (−4,0) přechází řeku kostry na mapě Zátoky (−2,0);
  // počasí Zátoky (seed 105) tam pustí povodeň D + 2 … D + 4. Cesta 4 mapy tempem výprav: 2,584 +
  // 3 × 5,167 + 2,584 dne → 21 dní; mapou Zátoky (routeMaps 2) jde výprava 10. den – Vlkov ji pošle
  // D − 9 (vyrazí D − 8, Zátokou D + 2)
  async function floodWorld(bridge?: 'river' | 'stream'): Promise<{ w: World; target: string }> {
    const w = await world({ home: { ...homeVillage(), lastDay: DEPART } });
    const far = (await w.settlements.create(place('pa', -4)))!;
    const target = (await w.villages.add(far.id, 'Brodek', plain())).id;
    const mid = (await w.settlements.create(place('pc', -2)))!;
    await w.villages.add(mid.id, 'Zátoka', {
      ...plain(),
      weatherSeed: 105,
      ...(bridge
        ? {
            bridges: [
              {
                id: 1,
                kind: 'wood' as const,
                ends: [
                  [0, 0],
                  [0, 10],
                ],
                over: bridge,
                builtDay: D - 10,
              },
            ],
          }
        : {}),
    });
    return { w, target };
  }

  it('brod Zátoky leží na cestě, sousední mapa brod nemá', async () => {
    const { w } = await floodWorld();
    expect(routeRiverSteps(144, { x: 0, y: 0 }, { x: -4, y: 0 })).toEqual([
      { step: 2, cell: { x: -2, y: 0 } },
    ]);
    expect(await routeFloodFords(w.deps, 144, { x: 0, y: 0 }, { x: -4, y: 0 })).toEqual([
      { step: 2, weatherSeed: 105 },
    ]);
    expect(await routeFloodFords(w.deps, 144, { x: 0, y: 0 }, { x: -1, y: 0 })).toEqual([]);
  });

  it('mapa bez sídla bere počasí políčka, sídlo bez počasí povodeň nemá', async () => {
    const { w } = await floodWorld();
    const from = { x: -12, y: 9 };
    const to = { x: 12, y: 9 };
    const steps = routeRiverSteps(144, from, to);
    expect(steps.length).toBeGreaterThan(0);
    expect(await routeFloodFords(w.deps, 144, from, to)).toEqual(
      steps.map((s) => ({ step: s.step, weatherSeed: cellWeatherSeed(144, s.cell) })),
    );
    // Lhota (−1,0) leží na cestě z jihu na sever přes řeku, souhrn bez seedu počasí – brod bez povodně
    const lhota = routeRiverSteps(144, { x: -1, y: -1 }, { x: -1, y: 1 });
    expect(lhota).toEqual([{ step: 1, cell: { x: -1, y: 0 } }]);
    expect(await routeFloodFords(w.deps, 144, { x: -1, y: -1 }, { x: -1, y: 1 })).toEqual([]);
  });

  it('za povodně počká u brodu a vrátí se později; bez seedu světa jako dřív', async () => {
    const { w, target } = await floodWorld();
    const sent = await sendMarketExpedition({ ...w.deps, worldSeed: 144 }, floodInput(w, target));
    // brod mapy Zátoky v den D + 2 – čeká, než voda opadne
    expect(sent).toEqual({
      ok: true,
      arriveDay: ARRIVE + FLOOD.standDays,
      returnDay: RETURN + FLOOD.standDays,
    });
    const dry = await floodWorld();
    expect(await sendMarketExpedition(dry.w.deps, floodInput(dry.w, dry.target))).toEqual({
      ok: true,
      arriveDay: ARRIVE,
      returnDay: RETURN,
    });
  });

  it('most přes řeku na mapě brodu – projde; most přes potok ne', async () => {
    const river = await floodWorld('river');
    expect(
      await sendMarketExpedition(
        { ...river.w.deps, worldSeed: 144 },
        floodInput(river.w, river.target),
      ),
    ).toEqual({ ok: true, arriveDay: ARRIVE, returnDay: RETURN });
    const stream = await floodWorld('stream');
    expect(
      await sendMarketExpedition(
        { ...stream.w.deps, worldSeed: 144 },
        floodInput(stream.w, stream.target),
      ),
    ).toMatchObject({ ok: true, returnDay: RETURN + FLOOD.standDays });
  });
});
