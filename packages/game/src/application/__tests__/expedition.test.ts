import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { dwellingGatePoint } from '../../domain/village/paths/network-grid';
import { villageManor } from '../../domain/village/people/manor';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage, START, YEAR } from '../../domain/village/__tests__/horse-fixtures';
import { isAway } from '../../domain/village/people/people';
import { WILDLIFE_LAND } from '../../domain/village/rules/rules-wildlife';
import type { Pen, Person, VillageState } from '../../domain/village/types';
import { freshWildlife } from '../../domain/village/wildlife/wildlife';
import { endAway } from '../../domain/vassalage/guests';
import {
  INTENT_LEAD_TICKS,
  newJourney,
  releaseQuarry,
  stepJourney,
  tickOfMs,
  type CampaignMap,
  type CampaignWorld,
  type HuntStart,
  type JourneyCommand,
  type JourneyOrder,
  type JourneyState,
} from '../../domain/war';
import { travelFoodKg } from '../../domain/war/journey-food';
import { startHunt } from '../../domain/war/journey-hunt';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import { campaign } from '../../domain/war/__tests__/campaign-fixtures';
import {
  commandParty,
  musterExpedition,
  type ExpeditionCommand,
  type ExpeditionDeps,
  type ExpeditionInput,
} from '../expedition';
import { InMemoryCampaigns } from './in-memory-campaigns';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Rozkaz vybraným lidem a přidání lidí ze vsi (expeditions.md – Kdo smí jít, Výběr a skupina;
// plán 2026-11-14 – Rozhodnutí 3, 11, Review Focus 2 a 5; Úloha 5): rozdělení výběru, ověření
// příkazu, záměr bez zámku vsi a přidání lidí ze vsi se souběhem s koncem výpravy.

const DAY_MS = 86_400_000;
const NOW = new Date(OFFICIAL_WORLD.startMs + 400 * DAY_MS);
const MAP: CampaignMap = { landscape: land(), obstacles: null, villageIds: [] };
const go = (x: number, z: number): ExpeditionCommand => ({
  kind: 'order',
  order: { kind: 'go', pos: { x, z } },
});
const GO = go(100, 100);

/**
 * Lhota: vojvoda Bořivoj 10 (40), žena 11, syn Radim 12 (17, jezdecký kůň 1 v ohradě), snacha 13,
 * syn 14 (11); vesničané 20 (muž 26), 21 (žena 27), 22 (muž 28), 23 (žena 29). Dvorec v počátku.
 */
function lhota(): VillageState {
  const s = horseVillage([{ ...horse(1, 6), riderId: 12 }], 1, 4);
  for (const p of s.people) if (p.id === 10 || p.id === 12) p.line = true;
  s.people.find((p) => p.id === 10)!.name = 'Bořivoj';
  s.people.find((p) => p.id === 12)!.name = 'Radim';
  s.dynasty = { lordId: 10, lords: [] };
  return s;
}

interface World {
  deps: ExpeditionDeps;
  villages: InMemoryVillages;
  journeys: InMemoryJourneys;
  campaigns: InMemoryCampaigns;
  homeId: string;
}

async function setup(change?: (s: VillageState) => void): Promise<World> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  await houses.create({ playerId: 'pa', kind: 'player', createdAt: NOW });
  const seat = await settlements.seatAtOrigin({
    ownerId: 'pa',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const state = lhota();
  change?.(state);
  const home = await villages.add(seat.id, 'Lhota', state);
  const journeys = new InMemoryJourneys();
  const campaigns = new InMemoryCampaigns();
  let n = 0;
  const deps: ExpeditionDeps = {
    houses,
    villages,
    settlements,
    campaigns,
    journeys,
    cells: { mapOf: () => Promise.resolve(MAP), villageMapOf: () => Promise.resolve(MAP) },
    world: OFFICIAL_WORLD,
    seeds: { nextSeed: () => 77 },
    worldSeed: 1,
    newId: () => `jny-${++n}`,
    wars: new InMemoryWars(),
  };
  return { deps, villages, journeys, campaigns, homeId: home.id };
}

const input = (homeId: string, people: number[], command: ExpeditionCommand): ExpeditionInput => ({
  playerId: 'pa',
  villageId: homeId,
  people,
  command,
  now: NOW,
});

/** Ohrada spřežení s `oxen` vycvičenými voly (Úloha B2). */
function oxPen(oxen: number): Pen {
  return {
    id: 91,
    species: 'team',
    cell: { x: 2, y: 2 },
    x: 30,
    z: 30,
    builtDay: 0,
    oxen: Array.from({ length: oxen }, () => ({ trainedDay: 0 })),
  };
}

async function villageOf(w: World): Promise<VillageState> {
  return (await w.villages.find(w.homeId))!.state;
}
function personOf(s: VillageState, id: number): Person {
  return s.people.find((p) => p.id === id)!;
}
async function journeyOf(w: World, id: string): Promise<JourneyState> {
  return (await w.journeys.checkpoint(id))!.state;
}
/** Uložený bod výpravy upravený jako po kroku workeru. */
function rewrite(w: World, id: string, change: (s: JourneyState) => void): void {
  const row = w.journeys.rows.get(id)!;
  const s = JSON.parse(row.state) as JourneyState;
  change(s);
  row.state = JSON.stringify(s);
}
const AWAY_1 = { kind: 'journey', refId: 'jny-1', fed: true };

describe('musterExpedition – přidání lidí ze vsi', () => {
  it('založení: dva vesničané doma → nová výprava, oba pryč se stejným refId, jedna skupina s cílem', async () => {
    const w = await setup();
    expect(await musterExpedition(w.deps, input(w.homeId, [20, 22], GO))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    const v = await villageOf(w);
    expect(personOf(v, 20).away).toEqual(AWAY_1);
    expect(personOf(v, 22).away).toEqual(AWAY_1);
    expect(personOf(v, 21).away).toBeUndefined();
    const j = await journeyOf(w, 'jny-1');
    expect(j.parties).toHaveLength(1);
    expect(j.groups).toHaveLength(1);
    expect(j.members.map((m) => [m.ref, m.group, m.lord])).toEqual([
      [{ villageId: w.homeId, personId: 20 }, 0, false],
      [{ villageId: w.homeId, personId: 22 }, 0, false],
    ]);
    expect(j.groups[0]!.goal).toEqual({ cell: { x: 0, y: 0 }, pos: { x: 100, z: 100 } });
    // vyjíždí se brankou dvorce, ne ze středu domu (D49) – dvorec bez pozemku: před vchodem
    const manor = villageManor(v)!;
    const gate = dwellingGatePoint(MAP.landscape, manor);
    expect(gate.z).toBeGreaterThan(manor.position.z + 4);
    expect(j.home).toMatchObject({
      villageId: w.homeId,
      cell: { x: 0, y: 0 },
      pos: { x: gate.x, z: gate.z },
    });
  });

  it('další skupina: druhý příkaz jiným lidem → stejná výprava, záměr s recruits, žádné druhé create', async () => {
    const w = await setup();
    await musterExpedition(w.deps, input(w.homeId, [20, 22], GO));
    expect(await musterExpedition(w.deps, input(w.homeId, [21, 23], go(50, 50)))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(w.journeys.rows.size).toBe(1);
    expect(w.journeys.intents).toHaveLength(1);
    const intent = w.journeys.intents[0]!;
    expect(intent.tick).toBe(tickOfMs(NOW.getTime(), OFFICIAL_WORLD) + INTENT_LEAD_TICKS);
    const body = intent.body as Extract<JourneyCommand, { kind: 'order' }>;
    expect(body).toMatchObject({ kind: 'order', order: { kind: 'go', pos: { x: 50, z: 50 } } });
    expect(body.people).toEqual([]);
    expect(body.recruits!.map((r) => [r.ref.personId, r.female])).toEqual([
      [21, true],
      [23, true],
    ]);
    const v = await villageOf(w);
    expect(personOf(v, 21).away).toEqual(AWAY_1);
    expect(personOf(v, 23).away).toEqual(AWAY_1);
  });

  it('lidé z víc vsí (Úloha B9): druhá ves hráče přidá lidi do jeho výpravy s domovem své vsi; stejné číslo jako člověk první vsi – clash', async () => {
    const w = await setup();
    const seat = await w.deps.settlements.create({
      ownerId: 'pa',
      landscapeSeed: 2,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 1, y: 0 },
    });
    const brod = await w.villages.add(seat!.id, 'Brod', lhota());
    await musterExpedition(w.deps, input(w.homeId, [20, 22], GO));
    // z Brodu jdou do výpravy hráče – žádná druhá výprava
    expect(await musterExpedition(w.deps, input(brod.id, [21, 23], go(50, 50)))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(w.journeys.rows.size).toBe(1);
    const body = w.journeys.intents[0]!.body as Extract<JourneyCommand, { kind: 'order' }>;
    expect(body.recruits!.map((r) => r.ref)).toEqual([
      { villageId: brod.id, personId: 21 },
      { villageId: brod.id, personId: 23 },
    ]);
    expect(body.home).toMatchObject({ villageId: brod.id, name: 'Brod', cell: { x: 1, y: 0 } });
    const b = (await w.villages.find(brod.id))!.state;
    expect(personOf(b, 21).away).toEqual(AWAY_1);
    // muž 20 Brodu má stejné číslo jako muž 20 Lhoty ve výpravě – nejde
    expect(await musterExpedition(w.deps, input(brod.id, [20], go(50, 50)))).toEqual({
      ok: false,
      reason: 'clash',
    });
    expect(personOf((await w.villages.find(brod.id))!.state, 20).away).toBeUndefined();
  });

  it('nezpůsobilí zůstanou doma: {dítě 8 let, raněný, zdravý} → jde jen zdravý; jen dítě → young', async () => {
    const child = (s: VillageState): void => {
      s.people.push({ ...personOf(s, 14), id: 30, bornDay: START - Math.ceil(8 * YEAR) });
      personOf(s, 22).woundedUntil = START + 5;
    };
    const w = await setup(child);
    expect(await musterExpedition(w.deps, input(w.homeId, [30, 22, 20], GO))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    const v = await villageOf(w);
    expect([20, 22, 30].map((id) => personOf(v, id).away?.refId)).toEqual([
      'jny-1',
      undefined,
      undefined,
    ]);
    expect((await journeyOf(w, 'jny-1')).members.map((m) => m.ref.personId)).toEqual([20]);

    const w2 = await setup(child);
    const before = JSON.stringify(await villageOf(w2));
    expect(await musterExpedition(w2.deps, input(w2.homeId, [30], GO))).toEqual({
      ok: false,
      reason: 'young',
    });
    expect(await musterExpedition(w2.deps, input(w2.homeId, [22, 30], GO))).toEqual({
      ok: false,
      reason: 'wounded',
    });
    expect(JSON.stringify(await villageOf(w2))).toBe(before);
    expect(w2.journeys.rows.size).toBe(0);
  });

  it('výběr, který nedává smysl (duplicita, necelé číslo, prázdný, cizí člověk), → nobody', async () => {
    const w = await setup();
    for (const people of [[20, 20], [20.5], [], [999], Array.from({ length: 201 }, (_, i) => i)]) {
      expect(await musterExpedition(w.deps, input(w.homeId, people, GO))).toEqual({
        ok: false,
        reason: 'nobody',
      });
    }
    expect(await musterExpedition(w.deps, input('cizi', [20], GO))).toEqual({
      ok: false,
      reason: 'no-village',
    });
    expect(w.journeys.rows.size).toBe(0);
  });

  it('napadená ves: rekruti village-attacked, commandParty členům projde', async () => {
    const w = await setup();
    await musterExpedition(w.deps, input(w.homeId, [20], GO));
    await w.campaigns.create(campaign({ target: { ...campaign().target, villageId: w.homeId } }));
    expect(await musterExpedition(w.deps, input(w.homeId, [22], GO))).toEqual({
      ok: false,
      reason: 'village-attacked',
    });
    expect(personOf(await villageOf(w), 22).away).toBeUndefined();
    expect(await commandParty(w.deps, input(w.homeId, [20], go(60, 60)))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(w.journeys.intents.map((i) => i.body)).toEqual([
      { kind: 'order', order: { kind: 'go', pos: { x: 60, z: 60 } }, people: [20] },
    ]);
  });

  it('nedosažitelný cíl; na mapu rodu ve válce smí', async () => {
    const w = await setup();
    expect(await musterExpedition(w.deps, input(w.homeId, [20], go(1e7, 0)))).toEqual({
      ok: false,
      reason: 'unreachable',
    });
    const cross: ExpeditionCommand = {
      kind: 'order',
      order: { kind: 'cross', cell: { x: 5, y: 5 } },
    };
    expect(await musterExpedition(w.deps, input(w.homeId, [20], cross))).toEqual({
      ok: false,
      reason: 'unreachable',
    });
    // Jdi sem na mapu, na které nikdo z výběru nestojí
    const elsewhere: JourneyOrder = { kind: 'go', pos: { x: 10, z: 10 }, cell: { x: 1, y: 0 } };
    expect(
      await musterExpedition(w.deps, input(w.homeId, [20], { kind: 'order', order: elsewhere })),
    ).toEqual({ ok: false, reason: 'unreachable' });
    // na mapu rodu ve válce smí (groups.md, bod 8 – dřív `war-there`)
    const east: ExpeditionCommand = {
      kind: 'order',
      order: { kind: 'cross', cell: { x: 1, y: 0 } },
    };
    expect(await musterExpedition(w.deps, input(w.homeId, [20], east))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
  });

  it('Osedlat: jezdec doma založí výpravu bez rozkazu a záměr saddle; venku s koněm v ohradě horse-home', async () => {
    const w = await setup();
    expect(await musterExpedition(w.deps, input(w.homeId, [12, 20], { kind: 'saddle' }))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    const j = await journeyOf(w, 'jny-1');
    // Osedlat bere z vsi jen jezdce (návrh Clauda) – vesničan 20 pracuje dál
    expect(j.members.map((m) => [m.ref.personId, m.horseId, m.mounted])).toEqual([[12, 1, false]]);
    expect(j.groups[0]!.goal).toBeNull();
    expect(w.journeys.intents.map((i) => i.body)).toEqual([{ kind: 'saddle', people: [12] }]);
    expect(personOf(await villageOf(w), 20).away).toBeUndefined();
    // vesničan bez koně – nikdo k osedlání
    expect(await musterExpedition(w.deps, input(w.homeId, [20], { kind: 'saddle' }))).toEqual({
      ok: false,
      reason: 'nobody',
    });

    const out = await setup();
    await musterExpedition(out.deps, input(out.homeId, [12], GO));
    rewrite(out, 'jny-1', (s) => (s.groups[0]!.cell = { x: 1, y: 0 }));
    const saddle = input(out.homeId, [12], { kind: 'saddle' });
    expect(await commandParty(out.deps, saddle)).toEqual({ ok: false, reason: 'horse-home' });
    expect(await musterExpedition(out.deps, saddle)).toEqual({ ok: false, reason: 'horse-home' });
    // Sesednout jen někomu na koni
    const dismount = input(out.homeId, [12], { kind: 'dismount' });
    expect(await commandParty(out.deps, dismount)).toEqual({ ok: false, reason: 'nobody' });
    rewrite(out, 'jny-1', (s) => {
      s.members[0]!.mounted = true;
      s.members[0]!.horse = 'ridden';
    });
    expect(await commandParty(out.deps, dismount)).toEqual({ ok: true, journeyId: 'jny-1' });
    expect(out.journeys.intents.map((i) => i.body)).toEqual([{ kind: 'dismount', people: [12] }]);
  });

  it('commandParty s rekrutem → recruits, nic se nezapíše', async () => {
    const w = await setup();
    expect(await commandParty(w.deps, input(w.homeId, [20], GO))).toEqual({
      ok: false,
      reason: 'recruits',
    });
    await musterExpedition(w.deps, input(w.homeId, [20], GO));
    const before = JSON.stringify(await villageOf(w));
    expect(await commandParty(w.deps, input(w.homeId, [20, 22], GO))).toEqual({
      ok: false,
      reason: 'recruits',
    });
    expect(w.journeys.intents).toHaveLength(0);
    expect(JSON.stringify(await villageOf(w))).toBe(before);
  });

  it('„Jdi sem“ do dvorce je pro lidi výpravy Domů (Martin 18. 11. 2026); lidé doma zůstanou doma', async () => {
    const w = await setup();
    await musterExpedition(w.deps, input(w.homeId, [20], GO));
    const manor = villageManor(await villageOf(w))!.position;
    const orderOf = (n: number): JourneyOrder =>
      (w.journeys.intents[n]!.body as Extract<JourneyCommand, { kind: 'order' }>).order;
    // do domu dvorce (s políčkem mapy i bez – mapa vůdce)
    expect(await commandParty(w.deps, input(w.homeId, [20], go(manor.x, manor.z)))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(orderOf(0)).toEqual({ kind: 'home' });
    const inside: ExpeditionCommand = {
      kind: 'order',
      order: { kind: 'go', pos: { x: manor.x + 1, z: manor.z - 1 }, cell: { x: 0, y: 0 } },
    };
    await commandParty(w.deps, input(w.homeId, [20], inside));
    expect(orderOf(1)).toEqual({ kind: 'home' });
    // vedle dvorce je to dál „Jdi sem“
    await commandParty(w.deps, input(w.homeId, [20], go(manor.x + 30, manor.z)));
    expect(orderOf(2)).toMatchObject({ kind: 'go' });
    // s člověkem doma: člen jde domů, člověk ze vsi zůstane doma – bez zámku vsi (commandParty)
    const before = JSON.stringify(await villageOf(w));
    expect(await commandParty(w.deps, input(w.homeId, [20, 22], go(manor.x, manor.z)))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    const body = w.journeys.intents[3]!.body as Extract<JourneyCommand, { kind: 'order' }>;
    expect(body).toEqual({ kind: 'order', order: { kind: 'home' }, people: [20] });
    expect(JSON.stringify(await villageOf(w))).toBe(before);
    // totéž přes musterExpedition (pod zámkem hráče): člen domů, rekrut ze vsi nikam neodejde
    expect(await musterExpedition(w.deps, input(w.homeId, [20, 21], go(manor.x, manor.z)))).toEqual(
      { ok: true, journeyId: 'jny-1' },
    );
    expect(w.journeys.intents[4]!.body).toEqual({
      kind: 'order',
      order: { kind: 'home' },
      people: [20],
    });
    expect(personOf(await villageOf(w), 21).away).toBeUndefined();
    expect(JSON.stringify(await villageOf(w))).toBe(before);
    // jen lidé doma: do dvorce jako dřív (vyjdou k němu)
    await musterExpedition(w.deps, input(w.homeId, [22], go(manor.x, manor.z)));
    const recruits = w.journeys.intents[5]!.body as Extract<JourneyCommand, { kind: 'order' }>;
    expect(recruits.order).toMatchObject({ kind: 'go' });
    expect(recruits.recruits!.map((r) => r.ref.personId)).toEqual([22]);
  });

  it('souběh: addIntent vrátí null → lidé vráceni a nová výprava; nikdo pryč se skončenou', async () => {
    const w = await setup();
    await musterExpedition(w.deps, input(w.homeId, [20], GO));
    // worker výpravu mezi zápisem vsi a záměrem ukončí – 20 je doma (away-ends posledního hloučku)
    let ended = false;
    const deps: ExpeditionDeps = {
      ...w.deps,
      journeys: {
        activeIn: (playerId, villageId) => w.journeys.activeIn(playerId, villageId),
        checkpoint: (id) => w.journeys.checkpoint(id),
        create: (state) => w.journeys.create(state),
        onCell: (cell) => w.journeys.onCell(cell),
        addIntent: async (id, intent) => {
          if (!ended) {
            ended = true;
            expect(personOf(await villageOf(w), 22).away).toEqual(AWAY_1);
            await w.journeys.end(id);
            w.villages.edit(w.homeId, (s) => delete personOf(s, 20).away);
          }
          return w.journeys.addIntent(id, intent);
        },
      },
    };
    expect(await musterExpedition(deps, input(w.homeId, [22], GO))).toEqual({
      ok: true,
      journeyId: 'jny-2',
    });
    const v = await villageOf(w);
    expect(v.people.filter((p) => p.away?.refId === 'jny-1')).toEqual([]);
    expect(personOf(v, 22).away).toEqual({ kind: 'journey', refId: 'jny-2', fed: true });
    expect((await journeyOf(w, 'jny-2')).members.map((m) => m.ref.personId)).toEqual([22]);
  });

  it('souběh: záměr přijat, výprava ale skončí dřív – poslední away-ends vrátí i nového člověka', async () => {
    const w = await setup();
    // hlouček stojí doma s rozkazem Domů – první takt výpravu ukončí
    const home: ExpeditionCommand = { kind: 'order', order: { kind: 'home' } };
    await musterExpedition(w.deps, input(w.homeId, [20], home));
    expect(await musterExpedition(w.deps, input(w.homeId, [22], GO))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    const point = (await w.journeys.checkpoint('jny-1'))!;
    const village = await villageOf(w);
    const world: CampaignWorld = {
      clock: OFFICIAL_WORLD,
      landscapeOf: () => MAP,
      villageAt: () => village,
    };
    const intents = await w.journeys.intentsAfter('jny-1', point.state.tick);
    const step = stepJourney(point.state, point.state.tick + 10, intents, world);
    expect(step.state.phase).toBe('done');
    expect(step.state.tick).toBeLessThan(intents[0]!.tick);
    const ends = step.villageEvents.map((e) => e.body).filter((b) => b.kind === 'away-ends');
    expect(ends).toEqual([{ kind: 'away-ends', refId: 'jny-1', untilDay: expect.any(Number) }]);
    const untilDay = (ends[0] as { untilDay: number }).untilDay;
    endAway(village, 'jny-1', untilDay);
    expect([20, 22].map((id) => isAway(personOf(village, id), untilDay))).toEqual([false, false]);
  });

  it('jídlo na cestu (groups.md – body 21–23): plná sýpka – 10 dní každému; poloprázdná – poměrně', async () => {
    const day = (await villageOf(await setup())).lastDay;
    const need = (id: number, v: VillageState): number =>
      travelFoodKg(personOf(v, id).bornDay, day);
    const full = await setup((s) => {
      s.storesKg = 1000;
      s.reservedSeedKg = 0;
    });
    const fullBefore = await villageOf(full);
    const want = need(20, fullBefore) + need(22, fullBefore);
    await musterExpedition(full.deps, input(full.homeId, [20, 22], GO));
    const fullAfter = await villageOf(full);
    expect(fullAfter.storesKg).toBeCloseTo(1000 - want, 9);
    const j = await journeyOf(full, 'jny-1');
    expect(j.members.map((m) => m.foodKg)).toEqual([
      expect.closeTo(need(20, fullBefore), 9),
      expect.closeTo(need(22, fullBefore), 9),
    ]);
    expect(personOf(fullAfter, 20).away?.fed).toBe(true);

    const half = await setup((s) => {
      s.storesKg = want / 2;
      s.reservedSeedKg = 0;
    });
    const halfBefore = await villageOf(half);
    await musterExpedition(half.deps, input(half.homeId, [20, 22], GO));
    expect((await villageOf(half)).storesKg).toBeCloseTo(0, 9);
    const k = await journeyOf(half, 'jny-1');
    expect(k.members.map((m) => m.foodKg)).toEqual([
      expect.closeTo(need(20, halfBefore) / 2, 9),
      expect.closeTo(need(22, halfBefore) / 2, 9),
    ]);
  });

  it('pád create → lidé zpět doma i s jídlem, chyba propadne', async () => {
    const w = await setup();
    w.journeys.failCreate = new Error('db');
    const before = (await villageOf(w)).storesKg;
    await expect(musterExpedition(w.deps, input(w.homeId, [20, 22], GO))).rejects.toThrow('db');
    expect((await villageOf(w)).people.some((p) => p.away !== undefined)).toBe(false);
    expect((await villageOf(w)).storesKg).toBeCloseTo(before, 9);
    expect(w.journeys.rows.size).toBe(0);
  });

  it('vozy s jídlem (Úloha B2): vůz se spřežením vyjede naložený s lidmi ze vsi', async () => {
    const w = await setup((s) => {
      s.storesKg = 2000;
      s.reservedSeedKg = 0;
      s.pens = [...(s.pens ?? []), oxPen(2)];
      s.carts = [
        { id: 1, kind: 'two-wheel', builtDay: s.lastDay - 10 },
        { id: 2, kind: 'four-wheel', builtDay: s.lastDay - 10 },
      ];
    });
    const before = await villageOf(w);
    const day = before.lastDay;
    const food = travelFoodKg(personOf(before, 20).bornDay, day);
    // čtyřkolák vezme oba voly – dvoukolák už nemá spřežení
    await musterExpedition(w.deps, { ...input(w.homeId, [20], GO), carts: [2, 1] });
    const after = await villageOf(w);
    expect(after.carts!.map((c) => c.journeyId)).toEqual([undefined, 'jny-1']);
    expect(after.storesKg).toBeCloseTo(2000 - food - 800, 9);
    const j = await journeyOf(w, 'jny-1');
    expect(j.carts).toEqual([
      { cartId: 2, kind: 'four-wheel', group: 0, foodKg: 800, builtDay: expect.any(Number) },
    ]);

    // s výpravou: vůz jde záměrem s novými lidmi; bez lidí ze vsi vůz nejede
    const w2 = await setup((s) => {
      s.storesKg = 2000;
      s.reservedSeedKg = 0;
      s.pens = [...(s.pens ?? []), oxPen(2)];
      s.carts = [{ id: 1, kind: 'two-wheel', builtDay: s.lastDay - 10 }];
    });
    await musterExpedition(w2.deps, input(w2.homeId, [20], GO));
    await musterExpedition(w2.deps, { ...input(w2.homeId, [20], GO), carts: [1] });
    expect((await villageOf(w2)).carts![0]!.journeyId).toBeUndefined();
    await musterExpedition(w2.deps, { ...input(w2.homeId, [22], GO), carts: [1] });
    expect((await villageOf(w2)).carts![0]!.journeyId).toBe('jny-1');
    const body = w2.journeys.intents.at(-1)!.body as Extract<JourneyCommand, { kind: 'order' }>;
    expect(body.carts).toEqual([
      { cartId: 1, kind: 'two-wheel', foodKg: 400, builtDay: expect.any(Number) },
    ]);
  });

  it('kusy dobytka vsi (Úloha 13 plánu 2026-12-08): ves je vydá s lidmi ze vsi, napřed dospělé', async () => {
    const herds = { sheep: 2, goat: 0, pig: 0, cow: 1 };
    const young = { sheep: 3, goat: 0, pig: 0, cow: 0 };
    const w = await setup((s) => {
      s.livestock = { ...s.livestock, herds: { ...herds }, young: { ...young } };
    });
    const sheep = { sheep: 4, pig: 2 };
    await musterExpedition(w.deps, { ...input(w.homeId, [20], GO), villageAnimals: sheep });
    const after = await villageOf(w);
    // ovce: 2 dospělé a 2 mláďata; prasata ves nemá
    expect(after.livestock!.herds).toEqual({ sheep: 0, goat: 0, pig: 0, cow: 1 });
    expect(after.livestock!.young.sheep).toBe(1);
    const j = await journeyOf(w, 'jny-1');
    expect(j.animals!.map((a) => [a.species, a.villageId, a.group])).toEqual(
      Array.from({ length: 4 }, () => ['sheep', w.homeId, 0]),
    );

    // s výpravou: kusy jdou záměrem s novými lidmi; bez lidí ze vsi ves nic nevydá
    await musterExpedition(w.deps, { ...input(w.homeId, [20], GO), villageAnimals: { cow: 1 } });
    expect((await villageOf(w)).livestock!.herds.cow).toBe(1);
    await musterExpedition(w.deps, {
      ...input(w.homeId, [22], GO),
      villageAnimals: { cow: 1 },
      animals: [1, 2],
    });
    expect((await villageOf(w)).livestock!.herds.cow).toBe(0);
    const body = w.journeys.intents.at(-1)!.body as Extract<JourneyCommand, { kind: 'order' }>;
    expect(body.villageAnimals).toEqual({ sheep: 0, goat: 0, pig: 0, cow: 1 });
    expect(body.animals).toEqual([1, 2]);

    // jen lidé výpravy (bez zámku – `commandParty`): vybrané kusy jdou záměrem, ze vsi nic
    const n = w.journeys.intents.length;
    const r = await commandParty(w.deps, {
      ...input(w.homeId, [20], GO),
      villageAnimals: { sheep: 1 },
      animals: [3],
    });
    expect(r.ok).toBe(true);
    expect(w.journeys.intents).toHaveLength(n + 1);
    const only = w.journeys.intents.at(-1)!.body as Extract<JourneyCommand, { kind: 'order' }>;
    expect(only.animals).toEqual([3]);
    expect(only.villageAnimals).toBeUndefined();
  });

  it('jen kusy výpravy (Úloha 15 plánu 2026-12-08): rozkaz dostane pasák u stáda, jinak nobody', async () => {
    const w = await setup((s) => {
      s.livestock = { ...s.livestock!, herds: { sheep: 3, goat: 0, pig: 0, cow: 0 } };
    });
    await musterExpedition(w.deps, { ...input(w.homeId, [20], GO), villageAnimals: { sheep: 3 } });
    const n = w.journeys.intents.length;
    // bez lidí ve výběru – nejbližší vlastní člověk u stáda (20) je pasák a jde s kusy
    const r = await commandParty(w.deps, {
      ...input(w.homeId, [], GO),
      animals: [1, 2],
      villageAnimals: { sheep: 1 },
    });
    expect(r.ok).toBe(true);
    expect(w.journeys.intents).toHaveLength(n + 1);
    const body = w.journeys.intents.at(-1)!.body as Extract<JourneyCommand, { kind: 'order' }>;
    expect(body.people).toEqual([20]);
    expect(body.animals).toEqual([1, 2]);
    expect(body.villageAnimals).toBeUndefined();
    // kusy, které výprava nemá, a jiný příkaz než rozkaz – nikdo
    expect(await commandParty(w.deps, { ...input(w.homeId, [], GO), animals: [99] })).toEqual({
      ok: false,
      reason: 'nobody',
    });
    expect(
      await commandParty(w.deps, {
        ...input(w.homeId, [], { kind: 'saddle' }),
        animals: [1],
      }),
    ).toEqual({ ok: false, reason: 'nobody' });
    expect(w.journeys.intents).toHaveLength(n + 1);
  });

  it('pád create → vůz zpět doma i s obilím', async () => {
    const w = await setup((s) => {
      s.storesKg = 2000;
      s.reservedSeedKg = 0;
      s.pens = [...(s.pens ?? []), oxPen(1)];
      s.carts = [{ id: 1, kind: 'two-wheel', builtDay: s.lastDay - 10 }];
    });
    w.journeys.failCreate = new Error('db');
    await expect(
      musterExpedition(w.deps, { ...input(w.homeId, [20], GO), carts: [1] }),
    ).rejects.toThrow('db');
    const after = await villageOf(w);
    expect(after.carts![0]!.journeyId).toBeUndefined();
    expect(after.storesKg).toBeCloseTo(2000, 9);
  });

  it('člověk z hloučku, který právě došel domů → away; s dalšími jde jen zbytek', async () => {
    const w = await setup();
    await musterExpedition(w.deps, input(w.homeId, [20, 22], GO));
    // hlouček s 20 došel domů – v bodu už není, ves ho má pryč do away-ends
    rewrite(w, 'jny-1', (s) => (s.members = s.members.filter((m) => m.ref.personId !== 20)));
    expect(await commandParty(w.deps, input(w.homeId, [20], GO))).toEqual({
      ok: false,
      reason: 'away',
    });
    expect(await musterExpedition(w.deps, input(w.homeId, [20], GO))).toEqual({
      ok: false,
      reason: 'away',
    });
    expect(await commandParty(w.deps, input(w.homeId, [20, 22], GO))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(w.journeys.intents.map((i) => (i.body as { people: number[] }).people)).toEqual([[22]]);
  });
});

describe('povel strike – útok na zvíře (plán 2026-11-22-hunting, Úloha 9)', () => {
  const STRIKE: ExpeditionCommand = { kind: 'strike' };
  /** Lov z dvorce: dveře lesa 100 m na západ, výběh 40 m od nich. */
  const HUNT_START: HuntStart = {
    quarry: 'stag',
    day: START,
    door: { x: -100, z: 0 },
    out: { x: -60, z: 0 },
    dogs: 0,
  };

  /** Lhota se zvěří (honci a útočníci se platí z rezervace lovu); chlapec 14 má 13 let. */
  function withGame(s: VillageState): void {
    s.wildlife = freshWildlife({ ...WILDLIFE_LAND.defaultLand }, 0);
    personOf(s, 14).bornDay = s.lastDay - Math.ceil(13.5 * YEAR);
  }

  /** Lov výpravy `id` začne a zvíře hned vyběhne z lesa (honci došli). */
  function quarryOutIn(w: World, id: string): void {
    rewrite(w, id, (s) => {
      startHunt(s, HUNT_START, s.tick);
      releaseQuarry(s.hunt!.fight, s.hunt!.out, s.tick);
    });
  }

  /** Výprava Lhoty jen s lovem (`jny-h`, lov 1), zvíře venku. */
  async function huntOnly(): Promise<World> {
    const w = await setup(withGame);
    const state = newJourney(
      {
        id: 'jny-h',
        seed: 3,
        playerId: 'pa',
        houseId: 'h-pa',
        home: { villageId: w.homeId, name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 0, z: 6 } },
        recruits: [],
        startMs: NOW.getTime() - 10_000,
        hunt: HUNT_START,
      },
      OFFICIAL_WORLD,
    );
    await w.journeys.create(state);
    rewrite(w, 'jny-h', (s) => releaseQuarry(s.hunt!.fight, s.hunt!.out, s.tick));
    return w;
  }

  function recruitIds(w: World): number[] {
    const body = w.journeys.intents.at(-1)!.body as JourneyCommand;
    return body.kind === 'strike' ? (body.recruits ?? []).map((r) => r.ref.personId) : [];
  }

  it('vojvoda ze vsi: odejde se značkou lovu, ves zaplatí den jeho práce, záměr strike s ním', async () => {
    const w = await huntOnly();
    expect(await commandParty(w.deps, input(w.homeId, [10], STRIKE))).toEqual({
      ok: false,
      reason: 'recruits',
    });
    expect(await musterExpedition(w.deps, input(w.homeId, [10], STRIKE))).toEqual({
      ok: true,
      journeyId: 'jny-h',
    });
    const v = await villageOf(w);
    expect(personOf(v, 10).away).toEqual({ kind: 'journey', refId: 'jny-h', huntId: 1, fed: true });
    expect(v.wildlife?.hunt?.beaters).toEqual({ day: v.lastDay + 1, men: 1 });
    expect(w.journeys.intents).toHaveLength(1);
    expect(w.journeys.intents[0]).toMatchObject({
      journeyId: 'jny-h',
      tick: tickOfMs(NOW.getTime(), OFFICIAL_WORLD) + INTENT_LEAD_TICKS,
      body: { kind: 'strike', people: [] },
    });
    expect(recruitIds(w)).toEqual([10]);
  });

  it('žena – woman, chlapec 13 let – young; s vojvodou z výběru vypadnou a zůstanou doma', async () => {
    const w = await huntOnly();
    expect(await commandParty(w.deps, input(w.homeId, [11], STRIKE))).toEqual({
      ok: false,
      reason: 'woman',
    });
    expect(await musterExpedition(w.deps, input(w.homeId, [11], STRIKE))).toEqual({
      ok: false,
      reason: 'woman',
    });
    expect(await musterExpedition(w.deps, input(w.homeId, [14], STRIKE))).toEqual({
      ok: false,
      reason: 'young',
    });
    expect(w.journeys.intents).toEqual([]);
    expect(await musterExpedition(w.deps, input(w.homeId, [11, 14, 10], STRIKE))).toEqual({
      ok: true,
      journeyId: 'jny-h',
    });
    const v = await villageOf(w);
    expect([10, 11, 14].map((id) => personOf(v, id).away?.huntId)).toEqual([
      1,
      undefined,
      undefined,
    ]);
    expect(recruitIds(w)).toEqual([10]);
  });

  it('bez lovu, bez výpravy i se zvířetem ještě v lese – no-quarry, nic se nezapíše', async () => {
    const w = await setup(withGame);
    const none = { ok: false, reason: 'no-quarry' };
    expect(await commandParty(w.deps, input(w.homeId, [10], STRIKE))).toEqual(none);
    expect(await musterExpedition(w.deps, input(w.homeId, [10], STRIKE))).toEqual(none);
    await musterExpedition(w.deps, input(w.homeId, [20], GO));
    const saves = w.villages.saves;
    expect(await musterExpedition(w.deps, input(w.homeId, [10, 20], STRIKE))).toEqual(none);
    rewrite(w, 'jny-1', (s) => startHunt(s, HUNT_START, s.tick));
    expect(await commandParty(w.deps, input(w.homeId, [20], STRIKE))).toEqual(none);
    expect(await musterExpedition(w.deps, input(w.homeId, [10], STRIKE))).toEqual(none);
    expect(w.villages.saves).toBe(saves);
    expect(w.journeys.intents).toHaveLength(0);
  });

  it('člen výpravy útočí bez zámku vsi; člen se značkou předchozího lovu dostane značku tohoto a zaplatí další den', async () => {
    const w = await setup(withGame);
    await musterExpedition(w.deps, input(w.homeId, [20, 21, 22], GO));
    quarryOutIn(w, 'jny-1');
    const huntId = (await journeyOf(w, 'jny-1')).hunt!.id;
    const saves = w.villages.saves;
    expect(await commandParty(w.deps, input(w.homeId, [20, 21], STRIKE))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(w.villages.saves).toBe(saves);
    expect(w.journeys.intents.at(-1)!.body).toEqual({ kind: 'strike', people: [20] });
    // žena ve výpravě na zvíře nejde
    expect(await commandParty(w.deps, input(w.homeId, [21], STRIKE))).toEqual({
      ok: false,
      reason: 'woman',
    });

    // 22 přišel na předchozí lov téže výpravy (lov 7) a ves ho počítá jako jeho útočníka
    rewrite(w, 'jny-1', (s) => {
      s.members.find((m) => m.ref.personId === 22)!.huntId = 7;
    });
    w.villages.edit(w.homeId, (s) => {
      personOf(s, 22).away = { kind: 'journey', refId: 'jny-1', huntId: 7 };
    });
    expect(await commandParty(w.deps, input(w.homeId, [22], STRIKE))).toEqual({
      ok: false,
      reason: 'recruits',
    });
    expect(await musterExpedition(w.deps, input(w.homeId, [22, 20], STRIKE))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    const v = await villageOf(w);
    expect(personOf(v, 22).away).toEqual({ kind: 'journey', refId: 'jny-1', huntId });
    expect(personOf(v, 20).away).toEqual({ kind: 'journey', refId: 'jny-1', fed: true });
    expect(v.wildlife?.hunt?.beaters).toEqual({ day: v.lastDay + 1, men: 1 });
    expect(w.journeys.intents.at(-1)!.body).toEqual({ kind: 'strike', people: [22, 20] });
  });

  it('značka lovu ve výpravě se liší od značky ve vsi: ves přeznačí jen, co sedí – bez značky ve vsi nezaplatí', async () => {
    const w = await setup(withGame);
    await musterExpedition(w.deps, input(w.homeId, [20, 21, 22], GO));
    quarryOutIn(w, 'jny-1');
    // výprava eviduje 22 jako útočníka lovu 7, ves o značce neví (away bez huntId)
    rewrite(w, 'jny-1', (s) => {
      s.members.find((m) => m.ref.personId === 22)!.huntId = 7;
    });
    expect(await musterExpedition(w.deps, input(w.homeId, [22], STRIKE))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    const v = await villageOf(w);
    expect(personOf(v, 22).away).toEqual({ kind: 'journey', refId: 'jny-1', fed: true });
    expect(v.wildlife?.hunt?.beaters).toBeUndefined();
  });
});
