import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import type { Bridge, VillageState } from '../../domain/village/types';
import type { CampaignMap, JourneyCommand, JourneyState, Pos } from '../../domain/war';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import {
  commandParty,
  musterExpedition,
  type ExpeditionCommand,
  type ExpeditionDeps,
} from '../expedition';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Příkaz Útok (groups.md – body 2, 8 a 15, Rozhodnutí plánu 1–3, 9 a 10; plán 2026-12-06-groups –
// Úloha A3): cíl ze skupiny jiné výpravy na mapě vůdce výběru v dohledu, válka (tlačítko Útok bez
// války = přepadení), ochrana rodu, boj s jinou výpravou, vlastní rod a lidé napadené skupiny.

const DAY_MS = 86_400_000;
const NOW = new Date(OFFICIAL_WORLD.startMs + 400 * DAY_MS);
const OLD = new Date(NOW.getTime() - 400 * DAY_MS);
const MAP: CampaignMap = { landscape: land(), obstacles: null, villageIds: [] };
const ORIGIN = { x: 0, y: 0 };

/** Lhota: vojvoda 10, syn 12 (jezdec), vesničané 20 a 22 (muži); dvorec v počátku. */
function lhota(): VillageState {
  const s = horseVillage([{ ...horse(1, 6), riderId: 12 }], 1, 4);
  for (const p of s.people) if (p.id === 10 || p.id === 12) p.line = true;
  s.dynasty = { lordId: 10, lords: [] };
  return s;
}

interface World {
  deps: ExpeditionDeps;
  journeys: InMemoryJourneys;
  wars: InMemoryWars;
  houses: InMemoryHouses;
  villages: InMemoryVillages;
  homeId: string;
  /** Rody: `pa` (Lhota), `pb` (starý), `pc` (nový – v ochraně). */
  ids: { a: string; b: string; c: string };
  /** Místo, odkud vyjíždí výprava Lhoty (branka dvorce). */
  gate: Pos;
}

async function setup(): Promise<World> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  const a = await houses.create({ playerId: 'pa', kind: 'player', createdAt: OLD });
  const b = await houses.create({ playerId: 'pb', kind: 'player', createdAt: OLD });
  const c = await houses.create({ playerId: 'pc', kind: 'player', createdAt: NOW });
  const seat = await settlements.seatAtOrigin({
    ownerId: 'pa',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const home = await villages.add(seat.id, 'Lhota', lhota());
  const journeys = new InMemoryJourneys();
  const wars = new InMemoryWars();
  let n = 0;
  const deps: ExpeditionDeps = {
    houses,
    villages,
    settlements,
    journeys,
    cells: { mapOf: () => Promise.resolve(MAP), villageMapOf: () => Promise.resolve(MAP) },
    world: OFFICIAL_WORLD,
    seeds: { nextSeed: () => 77 },
    worldSeed: 1,
    newId: () => `jny-${++n}`,
    wars,
  };
  const w = { deps, journeys, wars, houses, villages, homeId: home.id };
  // výprava Lhoty: vesničané 20 a 22 stojí u branky (bod bez kroku workeru)
  const go = await musterExpedition(
    deps,
    attackInput(w, [20, 22], { kind: 'order', order: { kind: 'go', pos: { x: 100, z: 100 } } }),
  );
  if (!go.ok) throw new Error(go.reason);
  const gate = (await journeys.checkpoint('jny-1'))!.state.home.pos;
  return { ...w, ids: { a: a.id, b: b.id, c: c.id }, gate };
}

function attackInput(
  w: Pick<World, 'homeId'>,
  people: number[],
  command: ExpeditionCommand,
): Parameters<typeof commandParty>[1] {
  return { playerId: 'pa', villageId: w.homeId, people, command, now: NOW };
}

async function startWar(w: World, other: string): Promise<void> {
  await w.wars.start({ houses: [w.ids.a, other], startedAt: OLD, startedDay: 1, how: 'declared' });
}

const intentBodies = (w: World): unknown[] => w.journeys.intents.map((i) => i.body);

// Útok na most (bridges.md – Zničení ve válce; Martin 8. 12. 2026: „U mostu ať přesekají pilíře“):
// cíl je dřevěný stojící most vsi na mapě vůdce výběru – ves a rod podle Útoku na ves; kamenný
// most zničit nejde (groups.md, řádek 57); pilíř u konce mostu bližšího k vůdci.

describe('commandParty – Útok na most', () => {
  /** Brod hráče pb na mapě výpravy Lhoty s mostem 7 (konce 30 a 60 m od branky Lhoty). */
  async function brod(w: World, bridge: Partial<Bridge> = {}): Promise<string> {
    const seat = await w.deps.settlements.createSeat({
      ownerId: 'pb',
      landscapeSeed: 2,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 1, y: 0 },
    });
    const state = lhota();
    state.bridges = [
      {
        id: 7,
        kind: 'wood',
        ends: [
          [w.gate.x + 60, w.gate.z],
          [w.gate.x + 30, w.gate.z],
        ],
        builtDay: 1,
        ...bridge,
      },
    ];
    const v = await w.villages.add(seat!.id, 'Brod', state);
    const map: CampaignMap = { ...MAP, villageIds: [w.homeId, v.id] };
    w.deps.cells = { mapOf: () => Promise.resolve(map), villageMapOf: () => Promise.resolve(map) };
    return v.id;
  }
  const cutAt = (villageId: string, bridgeId = 7, force = false): ExpeditionCommand => ({
    kind: 'attack',
    target: { villageId, bridgeId },
    force,
  });

  it('dřevěný most rodu ve válce: záměr attack s cílem most u bližšího konce; bez války jen tlačítkem Útok', async () => {
    const w = await setup();
    const id = await brod(w);
    expect(await commandParty(w.deps, attackInput(w, [20], cutAt(id)))).toEqual({
      ok: false,
      reason: 'not-at-war',
    });
    expect((await commandParty(w.deps, attackInput(w, [20], cutAt(id, 7, true)))).ok).toBe(true);
    await startWar(w, w.ids.b);
    expect((await commandParty(w.deps, attackInput(w, [20], cutAt(id)))).ok).toBe(true);
    const body = intentBodies(w).at(-1) as JourneyCommand;
    const pos: Pos = { x: w.gate.x + 30, z: w.gate.z };
    expect(body).toEqual({
      kind: 'attack',
      people: [20],
      target: { kind: 'bridge', villageId: id, bridgeId: 7, houseId: w.ids.b, cell: ORIGIN, pos },
    });
    // válku začne až první sekání
    expect(await w.wars.listActive()).toHaveLength(1);
  });

  it('kamenný most zničit nejde', async () => {
    const w = await setup();
    const id = await brod(w, { kind: 'stone' });
    await startWar(w, w.ids.b);
    expect(await commandParty(w.deps, attackInput(w, [20], cutAt(id)))).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Kamenný most zničit nejde.',
    });
  });

  it('zaniklý či neznámý most – no-target', async () => {
    const w = await setup();
    const id = await brod(w, { goneDay: 2, gone: 'flood' });
    await startWar(w, w.ids.b);
    const noTarget = { ok: false, reason: 'no-target' };
    expect(await commandParty(w.deps, attackInput(w, [20], cutAt(id)))).toEqual(noTarget);
    expect(await commandParty(w.deps, attackInput(w, [20], cutAt(id, 8)))).toEqual(noTarget);
  });

  // Vlastní most (Martin 11. 12. 2026: „Obránce může zadat útok na most kdykoli, stejně jako
  // útočník“; bridges.md – Rozhodnutí 16): ves rodu výpravy na mapě vůdce, i domovská – bez války
  // a bez tlačítka Útok.
  it('vlastní most (domovské vsi i jiné vsi rodu): útok kdykoli, rod je vlastní; kamenný ne', async () => {
    const w = await setup();
    const home = (await w.villages.find(w.homeId))!;
    home.state.bridges = [
      {
        id: 9,
        kind: 'wood',
        ends: [
          [0, 0],
          [0, 30],
        ],
        builtDay: 1,
      },
      {
        id: 10,
        kind: 'stone',
        ends: [
          [50, 0],
          [50, 30],
        ],
        builtDay: 1,
      },
    ];
    await w.villages.save(w.homeId, home.state, home.version);
    const map: CampaignMap = { ...MAP, villageIds: [w.homeId] };
    w.deps.cells = { mapOf: () => Promise.resolve(map), villageMapOf: () => Promise.resolve(map) };
    expect((await commandParty(w.deps, attackInput(w, [20], cutAt(w.homeId, 9)))).ok).toBe(true);
    expect(intentBodies(w).at(-1)).toMatchObject({
      kind: 'attack',
      target: { kind: 'bridge', villageId: w.homeId, bridgeId: 9, houseId: w.ids.a },
    });
    expect(await commandParty(w.deps, attackInput(w, [20], cutAt(w.homeId, 10)))).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Kamenný most zničit nejde.',
    });
    // ves, která na mapě vůdce nestojí – no-target
    w.deps.cells = {
      mapOf: () => Promise.resolve(MAP),
      villageMapOf: () => Promise.resolve(MAP),
    };
    expect(await commandParty(w.deps, attackInput(w, [20], cutAt(w.homeId, 9)))).toEqual({
      ok: false,
      reason: 'no-target',
    });
    // válku vlastní most nezaloží
    expect(await w.wars.listActive()).toHaveLength(0);
  });
});

// Útok na dřevěnou stavbu (groups.md – Rozhodnutí Martina 31–35): cíl je obydlí vsi na mapě vůdce
// výběru (i dílna a dvorec) – ves a rod podle Útoku na ves; cíl je střed stavby.
describe('commandParty – Útok na stavbu', () => {
  async function brod(w: World): Promise<string> {
    const seat = await w.deps.settlements.createSeat({
      ownerId: 'pb',
      landscapeSeed: 2,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 1, y: 0 },
    });
    const v = await w.villages.add(seat!.id, 'Brod', lhota());
    const map: CampaignMap = { ...MAP, villageIds: [w.homeId, v.id] };
    w.deps.cells = { mapOf: () => Promise.resolve(map), villageMapOf: () => Promise.resolve(map) };
    return v.id;
  }
  const burnAt = (
    villageId: string,
    dwellingId: number,
    force = false,
    burn = false,
  ): ExpeditionCommand => ({
    kind: 'attack',
    target: { villageId, dwellingId, ...(burn ? { burn: true as const } : {}) },
    force,
  });

  it('obydlí rodu ve válce: záměr attack s cílem stavba u jejího středu; neznámé – no-target', async () => {
    const w = await setup();
    const id = await brod(w);
    const house = (await w.villages.find(id))!.state.dwellings[0]!;
    expect(await commandParty(w.deps, attackInput(w, [20], burnAt(id, house.id)))).toEqual({
      ok: false,
      reason: 'not-at-war',
    });
    // v míru tlačítkem Útok – Útok na dům je nájezd, válku začne (groups.md – řádek 58)
    expect((await commandParty(w.deps, attackInput(w, [20], burnAt(id, house.id, true)))).ok).toBe(
      true,
    );
    expect(intentBodies(w).at(-1)).toMatchObject({
      kind: 'attack',
      target: { kind: 'building', villageId: id, dwellingId: house.id, houseId: w.ids.b },
    });
    await startWar(w, w.ids.b);
    expect((await commandParty(w.deps, attackInput(w, [20], burnAt(id, house.id)))).ok).toBe(true);
    expect(intentBodies(w).at(-1)).toEqual({
      kind: 'attack',
      people: [20],
      target: {
        kind: 'building',
        villageId: id,
        name: 'Brod',
        dwellingId: house.id,
        houseId: w.ids.b,
        cell: ORIGIN,
        pos: { x: house.position.x, z: house.position.z },
        mode: 'enter',
      },
    });
    expect(await commandParty(w.deps, attackInput(w, [20], burnAt(id, 999)))).toEqual({
      ok: false,
      reason: 'no-target',
    });
  });

  // Zápalné šípy (groups.md – řádky 60 a 62; plán 2026-12-09-house-plunder – Úloha 7): dům, ke
  // kterému vůdce výběru nedojde (za řekou bez brodu), zapálí jen muži rodu – luk mají jen oni.
  it('dům za vodou: bez muže rodu ve výběru důvod u kurzoru, s ním záměr útoku', async () => {
    const w = await setup();
    const id = await brod(w);
    const v = (await w.villages.find(id))!;
    const house = v.state.dwellings[0]!;
    house.position = { x: 400, z: 0, rotation: 0 };
    await w.villages.save(id, v.state, v.version);
    // řeka kostry od jihu k severu ve sloupci políček 84 (svět x ≈ 290–325 m), bez brodu
    const river = Array.from({ length: 128 }, (_, k) => ({
      x: 84,
      y: 127 - k,
      halfWidthLeft: 1,
      halfWidthRight: 1,
      level: 5 - k / 127,
      shallow: false,
      bankLeft: 0,
      bankRight: 0,
    }));
    const map: CampaignMap = {
      landscape: { ...land(), rivers: [river] },
      obstacles: null,
      villageIds: [w.homeId, id],
    };
    w.deps.cells = { mapOf: () => Promise.resolve(map), villageMapOf: () => Promise.resolve(map) };
    await startWar(w, w.ids.b);
    expect(
      await commandParty(w.deps, attackInput(w, [20], burnAt(id, house.id, false, true))),
    ).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Dům je za vodou a nikdo nemá luk.',
    });
    // vesničan 22 výpravy je muž rodu (luk má) – výběr se střelcem smí
    const row = w.journeys.rows.get('jny-1')!;
    const st = JSON.parse(row.state) as JourneyState;
    st.members.find((m) => m.ref.personId === 22)!.line = true;
    row.state = JSON.stringify(st);
    expect(
      (await commandParty(w.deps, attackInput(w, [20, 22], burnAt(id, house.id, false, true)))).ok,
    ).toBe(true);
    expect(intentBodies(w).at(-1)).toMatchObject({
      kind: 'attack',
      target: { kind: 'building', dwellingId: house.id, pos: { x: 400, z: 0 } },
    });
  });
});
