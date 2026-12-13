import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import { churchDoor, defaultChurchDims } from '../../domain/village/buildings/church-geometry';
import type { Landscape, StreamPoint } from '../../domain/landscape';
import type { Church, VillageState } from '../../domain/village/types';
import type { CampaignMap, JourneyState, Pos } from '../../domain/war';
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

// Útok na kostel (groups.md – řádky 55–56; plán 2026-12-10-church-attack – Rozhodnutí plánu 1, 3, 7
// a 12; Úloha 4): kostel cizí vsi na mapě vůdce výběru – ves a rod podle Útoku na ves (za války
// i pravým tlačítkem, v míru tlačítkem Útok); cíl jsou dveře kostela a střed hlavní lodi (střecha).
// Vyhořelý kostel „Kostel už vyhořel.“. Střechu zapálí střelec, nebo muž po žebříku z lesa (Úloha 5):
// bez luku a bez dosažitelného lesa „Není les na žebřík a nikdo nemá luk.“, kostel za vodou bez luku
// „Kostel je za vodou a nikdo nemá luk.“.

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
  villages: InMemoryVillages;
  homeId: string;
  ids: { a: string; b: string };
  gate: Pos;
}

async function setup(running = true): Promise<World> {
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
  const w = { deps, journeys, wars, villages, homeId: home.id };
  // bez běžící výpravy (ves bez lidí venku)
  if (!running) return { ...w, ids: { a: a.id, b: b.id }, gate: { x: 0, z: 0 } };
  // výprava Lhoty: vesničané 20 a 22 stojí u branky (bod bez kroku workeru)
  const go = await musterExpedition(
    deps,
    attackInput(w, [20, 22], { kind: 'order', order: { kind: 'go', pos: { x: 100, z: 100 } } }),
  );
  if (!go.ok) throw new Error(go.reason);
  const gate = (await journeys.checkpoint('jny-1'))!.state.home.pos;
  return { ...w, ids: { a: a.id, b: b.id }, gate };
}

function attackInput(
  w: Pick<World, 'homeId'>,
  people: number[],
  command: ExpeditionCommand,
): Parameters<typeof commandParty>[1] {
  return { playerId: 'pa', villageId: w.homeId, people, command, now: NOW };
}

const intentBodies = (w: World): unknown[] => w.journeys.intents.map((i) => i.body);

/** Kostel 50 Brodu 80 m východně od branky Lhoty. */
function church(w: World, extra: Partial<Church> = {}): Church {
  return {
    id: 50,
    type: 'chancel',
    dims: defaultChurchDims('chancel'),
    position: { x: w.gate.x + 80, z: w.gate.z, rotation: 0 },
    finishedDay: 1,
    priestId: 20,
    ...extra,
  };
}

/** Brod hráče pb na mapě výpravy Lhoty (krajina `landscape`) s kostelem `c`. */
async function brod(w: World, c: Church, landscape: Landscape = MAP.landscape): Promise<string> {
  const seat = await w.deps.settlements.createSeat({
    ownerId: 'pb',
    landscapeSeed: 2,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 1, y: 0 },
  });
  const state = lhota();
  state.churches = [c];
  const v = await w.villages.add(seat!.id, 'Brod', state);
  const map: CampaignMap = { ...MAP, landscape, villageIds: [w.homeId, v.id] };
  w.deps.cells = { mapOf: () => Promise.resolve(map), villageMapOf: () => Promise.resolve(map) };
  return v.id;
}

/** Vesničan 22 výpravy je muž rodu – má luk (s `quiver` – tolik šípů v toulci; chybí – plný). */
function archer22(w: World, quiver?: number, mounted = false): void {
  const row = w.journeys.rows.get('jny-1')!;
  const st = JSON.parse(row.state) as JourneyState;
  const m = st.members.find((x) => x.ref.personId === 22)!;
  m.line = true;
  if (quiver !== undefined) m.quiver = quiver;
  if (mounted) m.mounted = true;
  row.state = JSON.stringify(st);
}

const churchAt = (
  villageId: string,
  churchId = 50,
  burn = false,
  force = false,
): ExpeditionCommand => ({
  kind: 'attack',
  target: { villageId, churchId, ...(burn ? { burn: true as const } : {}) },
  force,
});

describe('commandParty – Útok na kostel', () => {
  it('kostel rodu ve válce: cíl dveře a střed lodi, kudy podle kliku; v míru jen tlačítkem Útok', async () => {
    const w = await setup();
    const c = church(w);
    const id = await brod(w, c);
    archer22(w);
    expect(await commandParty(w.deps, attackInput(w, [20, 22], churchAt(id)))).toEqual({
      ok: false,
      reason: 'not-at-war',
    });
    // v míru tlačítkem Útok – Útok na kostel je nájezd, válku začne (Rozhodnutí plánu 1)
    expect(
      (await commandParty(w.deps, attackInput(w, [20, 22], churchAt(id, 50, true, true)))).ok,
    ).toBe(true);
    const door = churchDoor(c.type, c.dims, c.position);
    expect(intentBodies(w).at(-1)).toEqual({
      kind: 'attack',
      people: [20, 22],
      target: {
        kind: 'church',
        villageId: id,
        name: 'Brod',
        churchId: 50,
        houseId: w.ids.b,
        cell: ORIGIN,
        pos: { x: door.x, z: door.z },
        roof: { x: c.position.x, z: c.position.z },
        way: 'roof',
        mode: 'burn',
      },
    });
    await w.wars.start({
      houses: [w.ids.a, w.ids.b],
      startedAt: OLD,
      startedDay: 1,
      how: 'declared',
    });
    expect((await commandParty(w.deps, attackInput(w, [20, 22], churchAt(id)))).ok).toBe(true);
    expect(intentBodies(w).at(-1)).toMatchObject({
      target: { kind: 'church', way: 'door', mode: 'enter' },
    });
  });

  it('neznámý kostel – no-target; vyhořelý – „Kostel už vyhořel.“', async () => {
    const w = await setup();
    const id = await brod(w, church(w, { roofBurnedDay: 3 }));
    archer22(w);
    await w.wars.start({
      houses: [w.ids.a, w.ids.b],
      startedAt: OLD,
      startedDay: 1,
      how: 'declared',
    });
    expect(await commandParty(w.deps, attackInput(w, [20, 22], churchAt(id, 99)))).toEqual({
      ok: false,
      reason: 'no-target',
    });
    expect(await commandParty(w.deps, attackInput(w, [20, 22], churchAt(id)))).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Kostel už vyhořel.',
    });
  });

  it('nikdo z výběru nemá luk a les není – „Není les na žebřík a nikdo nemá luk.“', async () => {
    const w = await setup();
    const id = await brod(w, church(w));
    await w.wars.start({
      houses: [w.ids.a, w.ids.b],
      startedAt: OLD,
      startedDay: 1,
      how: 'declared',
    });
    expect(await commandParty(w.deps, attackInput(w, [20, 22], churchAt(id, 50, true)))).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Není les na žebřík a nikdo nemá luk.',
    });
  });

  it('luk bez šípů a les není – „Není les na žebřík a nikdo nemá šípy.“ (archery.md – Rozhodnutí plánu 16)', async () => {
    const w = await setup();
    const id = await brod(w, church(w));
    archer22(w, 0);
    await w.wars.start({
      houses: [w.ids.a, w.ids.b],
      startedAt: OLD,
      startedDay: 1,
      how: 'declared',
    });
    expect(await commandParty(w.deps, attackInput(w, [20, 22], churchAt(id, 50, true)))).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Není les na žebřík a nikdo nemá šípy.',
    });
  });

  it('luk má jen jezdec a les není – „Není les na žebřík a nikdo nemá pěšího s lukem.“ (Martin 10. 12. 2026: střelci jsou vždy pěší)', async () => {
    const w = await setup();
    const id = await brod(w, church(w));
    archer22(w, undefined, true);
    await w.wars.start({
      houses: [w.ids.a, w.ids.b],
      startedAt: OLD,
      startedDay: 1,
      how: 'declared',
    });
    expect(await commandParty(w.deps, attackInput(w, [20, 22], churchAt(id, 50, true)))).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Není les na žebřík a nikdo nemá pěšího s lukem.',
    });
  });

  it('les na žebřík bez luku – ok; kostel za vodou bez luku – „Kostel je za vodou a nikdo nemá luk.“', async () => {
    const w = await setup();
    // hustý les na západním okraji mapy (políčka x < 16)
    const forest = land((tx) => tx < 16);
    const id = await brod(w, church(w), forest);
    await w.wars.start({
      houses: [w.ids.a, w.ids.b],
      startedAt: OLD,
      startedDay: 1,
      how: 'declared',
    });
    expect((await commandParty(w.deps, attackInput(w, [20, 22], churchAt(id, 50, true)))).ok).toBe(
      true,
    );
    expect(intentBodies(w).at(-1)).toMatchObject({ target: { kind: 'church', churchId: 50 } });
    // řeka bez brodu mezi výpravou a kostelem: les je dosažitelný, kostel ne
    const water = await setup();
    const across = await brod(water, church(water), {
      ...forest,
      rivers: [riverAt(water.gate.x + 40)],
    });
    await water.wars.start({
      houses: [water.ids.a, water.ids.b],
      startedAt: OLD,
      startedDay: 1,
      how: 'declared',
    });
    expect(
      await commandParty(water.deps, attackInput(water, [20, 22], churchAt(across, 50, true))),
    ).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Kostel je za vodou a nikdo nemá luk.',
    });
  });
});

// Lidé do kostela – Vejít (groups.md, řádek 55; plán 2026-12-10-church-attack – Rozhodnutí plánu 4,
// Úloha 6): kostel vlastní vsi se střechou – členové výpravy i lidé ze vsi; cizí, neznámý (staveniště)
// či vyhořelý kostel „Kostel nestojí.“ (`no-church`).
describe('commandParty – Vejít do kostela', () => {
  /** Kostel 50 ve Lhotě (vlastní ves výpravy). */
  function ownChurch(w: World, extra: Partial<Church> = {}): void {
    w.villages.edit(w.homeId, (state) => {
      state.churches = [church(w, extra)];
    });
  }
  const enterChurch = (villageId: string, churchId = 50): ExpeditionCommand => ({
    kind: 'enter',
    target: { kind: 'church', villageId, churchId },
  });

  it('členové výpravy – záměr enter s kostelem', async () => {
    const w = await setup();
    ownChurch(w);
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, attackInput(w, [20, 22], enterChurch(w.homeId)))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(intentBodies(w).slice(before)).toEqual([
      {
        kind: 'enter',
        people: [20, 22],
        target: { kind: 'church', villageId: w.homeId, churchId: 50 },
      },
    ]);
  });

  it('s lidmi ze vsi – musterExpedition pošle i je', async () => {
    const w = await setup();
    ownChurch(w);
    const before = w.journeys.intents.length;
    const input = attackInput(w, [12, 20, 22], enterChurch(w.homeId));
    expect(await commandParty(w.deps, input)).toEqual({ ok: false, reason: 'recruits' });
    expect(await musterExpedition(w.deps, input)).toEqual({ ok: true, journeyId: 'jny-1' });
    const [body] = intentBodies(w).slice(before) as Record<string, unknown>[];
    expect(body).toMatchObject({
      kind: 'enter',
      people: [20, 22],
      target: { kind: 'church', villageId: w.homeId, churchId: 50 },
    });
    expect((body!.recruits as { ref: { personId: number } }[]).map((r) => r.ref.personId)).toEqual([
      12,
    ]);
  });

  it('ozbrojení vejdou do cizího kostela, který mají k dispozici', async () => {
    const w = await setup();
    const foreign = await brod(w, church(w));
    // bez války kostel k dispozici není
    expect(await commandParty(w.deps, attackInput(w, [20, 22], enterChurch(foreign)))).toEqual({
      ok: false,
      reason: 'no-church',
    });
    await w.wars.start({
      houses: [w.ids.a, w.ids.b],
      startedAt: OLD,
      startedDay: 1,
      how: 'declared',
    });
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, attackInput(w, [20, 22], enterChurch(foreign)))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(intentBodies(w).slice(before)).toEqual([
      {
        kind: 'enter',
        people: [20, 22],
        target: { kind: 'church', villageId: foreign, churchId: 50 },
      },
    ]);
  });

  it('kostel cizí vsi, neznámý či vyhořelý – no-church, nic se nezapíše', async () => {
    const w = await setup();
    ownChurch(w);
    const foreign = await brod(w, church(w));
    const burned = await setup();
    ownChurch(burned, { roofBurnedDay: 1 });
    const refused = { ok: false, reason: 'no-church' };
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, attackInput(w, [20, 22], enterChurch(foreign)))).toEqual(
      refused,
    );
    expect(await commandParty(w.deps, attackInput(w, [20, 22], enterChurch(w.homeId, 51)))).toEqual(
      refused,
    );
    expect(w.journeys.intents.length).toBe(before);
    expect(
      await commandParty(burned.deps, attackInput(burned, [20, 22], enterChurch(burned.homeId))),
    ).toEqual(refused);
  });
});

/** Řeka kostry od jihu k severu ve sloupci políček u bodu `x` (m světa mapy), bez brodu. */
function riverAt(x: number): StreamPoint[] {
  const column = Math.round((x + 960 - 7.5) / 15);
  return Array.from({ length: 128 }, (_, k) => ({
    x: column,
    y: 127 - k,
    halfWidthLeft: 1,
    halfWidthRight: 1,
    level: 5 - k / 127,
    shallow: false,
    bankLeft: 0,
    bankRight: 0,
  }));
}

// Vejít do domu vlastní vsi – lidé ze vsi ve výběru jdou ozbrojení (plán Dobývání budov – Úloha 4,
// Rozhodnutí plánu 8) i neozbrojení (plán Dobytí vsi – Úloha 5, Rozhodnutí 8): žena a chlapec jdou
// ke dveřím obydlí své vsi, kde se nastěhují, je-li místo (nebo zůstanou stát – rodina ze dvorce).
describe('musterExpedition – Vejít do domu s lidmi ze vsi', () => {
  it('Vejít do domu – lidé ze vsi ve výběru jdou ozbrojení i neozbrojení', async () => {
    const w = await setup();
    const dwellingId = (await w.villages.find(w.homeId))!.state.dwellings[0]!.id;
    const before = w.journeys.intents.length;
    const input = attackInput(w, [11, 12, 14], {
      kind: 'enter',
      target: { villageId: w.homeId, dwellingId },
    });
    expect(await musterExpedition(w.deps, input)).toEqual({ ok: true, journeyId: 'jny-1' });
    const [body] = intentBodies(w).slice(before) as Record<string, unknown>[];
    expect((body!.recruits as { ref: { personId: number } }[]).map((r) => r.ref.personId)).toEqual([
      11, 12,
    ]);
  });

  it('Vejít do domu bez běžící výpravy – lidé ze vsi vyjdou do vlastního domu', async () => {
    const w = await setup(false);
    const dwellingId = (await w.villages.find(w.homeId))!.state.dwellings[0]!.id;
    const input = attackInput(w, [11, 12, 14], {
      kind: 'enter',
      target: { villageId: w.homeId, dwellingId },
    });
    expect(await musterExpedition(w.deps, input)).toEqual({ ok: true, journeyId: 'jny-1' });
    const state = (await w.journeys.checkpoint('jny-1'))!.state;
    expect(state.members.map((m) => m.ref.personId)).toEqual([11, 12]);
    expect(intentBodies(w)).toEqual([
      {
        kind: 'enter',
        people: [11, 12],
        target: { kind: 'house', villageId: w.homeId, dwellingId },
      },
    ]);
  });
});
