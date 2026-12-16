import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import { villageManor } from '../../domain/village/people/manor';
import type { VillageState } from '../../domain/village/types';
import {
  houseProtectedUntil,
  newJourney,
  protectedReason,
  protectionDaysLeft,
  type CampaignMap,
  type JourneyCommand,
  type JourneyRaid,
  stepJourney,
  type CampaignWorld,
  type JourneyState,
  type Pos,
} from '../../domain/war';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import { WOODS_CLICK, woodsMap } from '../../domain/war/__tests__/forest-fixtures';
import {
  commandParty,
  musterExpedition,
  type ExpeditionCommand,
  type ExpeditionDeps,
  type ExpeditionInput,
} from '../expedition';
import { houseName } from '../negotiation-chronicle';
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

/** Výprava `id` hráče `playerId` z rodu `houseId` – lidé 31 a 32 stojí na mapě `cell` v místě `pos`. */
async function stranger(
  w: World,
  id: string,
  playerId: string,
  houseId: string,
  pos: Pos,
  cell = ORIGIN,
): Promise<void> {
  await w.journeys.create(
    newJourney(
      {
        id,
        seed: 5,
        playerId,
        houseId,
        home: { villageId: `v-${id}`, name: 'Brod', cell, pos },
        recruits: [31, 32].map((personId) => ({
          ref: { villageId: `v-${id}`, personId },
          lord: false,
          strength: 1,
          fight: 50,
        })),
        startMs: NOW.getTime(),
      },
      OFFICIAL_WORLD,
    ),
  );
}

function rewrite(w: World, id: string, change: (s: JourneyState) => void): void {
  const row = w.journeys.rows.get(id)! as { state: string };
  const s = JSON.parse(row.state) as JourneyState;
  change(s);
  row.state = JSON.stringify(s);
}

const attack = (journeyId: string, force = false, personId?: number): ExpeditionCommand => ({
  kind: 'attack',
  target: { journeyId, partyId: 0, ...(personId === undefined ? {} : { personId }) },
  force,
});

const near = (w: World): Pos => ({ x: w.gate.x + 50, z: w.gate.z });

async function startWar(w: World, other: string): Promise<void> {
  await w.wars.start({ houses: [w.ids.a, other], startedAt: OLD, startedDay: 1, how: 'declared' });
}

const intentBodies = (w: World): unknown[] => w.journeys.intents.map((i) => i.body);

describe('commandParty – Útok', () => {
  it('rod ve válce: záměr attack s cílem z bodu cizí výpravy; klik na člověka cíle', async () => {
    const w = await setup();
    await stranger(w, 'jb', 'pb', w.ids.b, near(w));
    await startWar(w, w.ids.b);
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, attackInput(w, [20, 22], attack('jb')))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    const target = {
      kind: 'party',
      journeyId: 'jb',
      partyId: 0,
      playerId: 'pb',
      houseId: w.ids.b,
      villageId: 'v-jb',
    };
    expect(intentBodies(w).slice(before)).toEqual([{ kind: 'attack', people: [20, 22], target }]);
    await commandParty(w.deps, attackInput(w, [20], attack('jb', false, 31)));
    await commandParty(w.deps, attackInput(w, [20], attack('jb', false, 99)));
    expect(intentBodies(w).slice(before + 1)).toEqual([
      { kind: 'attack', people: [20], target: { ...target, personId: 31 } },
      { kind: 'attack', people: [20], target },
    ]);
  });

  it('cíl není, je mimo dohled nebo na jiné mapě – no-target; nic se nezapíše', async () => {
    const w = await setup();
    await stranger(w, 'jb', 'pb', w.ids.b, { x: w.gate.x + 400, z: w.gate.z });
    await stranger(w, 'jc', 'pc', w.ids.c, near(w), { x: 1, y: 0 });
    await startWar(w, w.ids.b);
    const before = w.journeys.intents.length;
    for (const id of ['jb', 'jc', 'jx']) {
      expect(await commandParty(w.deps, attackInput(w, [20, 22], attack(id, true)))).toEqual({
        ok: false,
        reason: 'no-target',
      });
    }
    expect(w.journeys.intents.length).toBe(before);
  });

  it('bez války: bez tlačítka not-at-war, tlačítko Útok projde (přepadení – válka až bojem); chráněný rod protected s textem', async () => {
    const w = await setup();
    await stranger(w, 'jb', 'pb', w.ids.b, near(w));
    await stranger(w, 'jc', 'pc', w.ids.c, { x: w.gate.x, z: w.gate.z + 60 });
    expect(await commandParty(w.deps, attackInput(w, [20], attack('jb')))).toEqual({
      ok: false,
      reason: 'not-at-war',
    });
    expect((await commandParty(w.deps, attackInput(w, [20], attack('jb', true)))).ok).toBe(true);
    expect(await w.wars.listActive()).toEqual([]);
    const house = (await w.houses.byId(w.ids.c))!;
    const left = protectionDaysLeft(houseProtectedUntil(house, null), NOW);
    expect(left).toBeGreaterThan(0);
    const text = protectedReason(await houseName(w.deps, house), left);
    const result = await commandParty(w.deps, attackInput(w, [22], attack('jc', true)));
    expect(result).toEqual({ ok: false, reason: 'protected', text });
  });

  it('cíl bojuje s jinou výpravou – útok projde, přidá se k boji (groups.md, bod 30)', async () => {
    const w = await setup();
    await stranger(w, 'jb', 'pb', w.ids.b, near(w));
    await startWar(w, w.ids.b);
    rewrite(w, 'jb', (s) => (s.parties[0]!.engaged = { journeyId: 'jz', fightId: 1 }));
    expect((await commandParty(w.deps, attackInput(w, [20], attack('jb')))).ok).toBe(true);
    expect(intentBodies(w).at(-1)).toMatchObject({ kind: 'attack', target: { journeyId: 'jb' } });
    rewrite(w, 'jb', (s) => (s.parties[0]!.engaged = { journeyId: 'jny-1', fightId: 1 }));
    expect((await commandParty(w.deps, attackInput(w, [20], attack('jb')))).ok).toBe(true);
  });

  it('vlastní rod: jen tlačítkem Útok (boj bez války), bez něj not-at-war', async () => {
    const w = await setup();
    await stranger(w, 'jo', 'pa', w.ids.a, near(w));
    expect(await commandParty(w.deps, attackInput(w, [20], attack('jo')))).toEqual({
      ok: false,
      reason: 'not-at-war',
    });
    expect((await commandParty(w.deps, attackInput(w, [20], attack('jo', true)))).ok).toBe(true);
    expect(intentBodies(w).at(-1)).toMatchObject({ kind: 'attack', target: { houseId: w.ids.a } });
    expect(await w.wars.listActive()).toEqual([]);
  });

  it('lidé v cizím boji – Jdi, Domů a Útok na člověka jdou záměrem defend do výpravy boje (Úloha B6)', async () => {
    const w = await setup();
    await stranger(w, 'jb', 'pb', w.ids.b, near(w));
    await startWar(w, w.ids.b);
    rewrite(w, 'jny-1', (s) => (s.parties[0]!.engaged = { journeyId: 'jb', fightId: 1 }));
    const before = w.journeys.intents.length;
    const commands: ExpeditionCommand[] = [
      { kind: 'order', order: { kind: 'home' } },
      { kind: 'order', order: { kind: 'go', pos: near(w), cell: ORIGIN } },
      attack('jb', false, 31),
    ];
    for (const command of commands) {
      expect(await commandParty(w.deps, attackInput(w, [20, 22], command))).toEqual({
        ok: true,
        journeyId: 'jny-1',
      });
    }
    const all = w.journeys.intents.slice(before);
    // Jdi a Domů dostane i vlastní výprava – provede je, skončí-li boj dřív, než je přijme
    expect(all.filter((i) => i.journeyId === 'jny-1').map((i) => i.body)).toMatchObject([
      { kind: 'order', people: [20, 22], order: { kind: 'home' }, fight: { journeyId: 'jb' } },
      { kind: 'order', people: [20, 22], order: { kind: 'go' }, fight: { journeyId: 'jb' } },
    ]);
    const added = all.filter((i) => i.journeyId === 'jb');
    expect(added.map((i) => i.byPlayer)).toEqual(commands.map(() => 'pa'));
    expect(added.map((i) => i.body)).toMatchObject([
      { kind: 'defend', fightId: 1, journeyId: 'jny-1', people: [20, 22], order: { kind: 'home' } },
      {
        kind: 'defend',
        fightId: 1,
        journeyId: 'jny-1',
        people: [20, 22],
        order: { kind: 'go', pos: near(w), cell: ORIGIN },
      },
      {
        kind: 'defend',
        fightId: 1,
        journeyId: 'jny-1',
        people: [20, 22],
        order: {
          kind: 'assault',
          target: { kind: 'party', journeyId: 'jb', houseId: w.ids.b, personId: 31 },
        },
      },
    ]);
    const tick = (await w.journeys.checkpoint('jb'))!.state.tick;
    for (const i of added) expect(i.tick).toBeGreaterThan(tick);
  });

  it('lidé v cizím boji – Stráž a Pobít do vlastní výpravy, Útok na skupinu ověřený záměrem do výpravy boje jako útočníkovi; s člověkem ze vsi rozkaz v boji i rekrutovi', async () => {
    const w = await setup();
    await stranger(w, 'jb', 'pb', w.ids.b, near(w));
    rewrite(w, 'jny-1', (s) => (s.parties[0]!.engaged = { journeyId: 'jb', fightId: 1 }));
    // bez války Útok odmítne jako útočníkovi
    expect(await commandParty(w.deps, attackInput(w, [20, 22], attack('jb')))).toEqual({
      ok: false,
      reason: 'not-at-war',
    });
    await startWar(w, w.ids.b);
    const start = w.journeys.intents.length;
    for (const command of [
      { kind: 'patrol', settings: null },
      { kind: 'surrender', order: 'lead' },
      attack('jb'),
    ] as ExpeditionCommand[]) {
      expect(await commandParty(w.deps, attackInput(w, [20, 22], command))).toEqual({
        ok: true,
        journeyId: 'jny-1',
      });
    }
    const sent = w.journeys.intents.slice(start);
    expect(sent.map((i) => [i.journeyId, i.body.kind])).toEqual([
      ['jny-1', 'patrol'],
      ['jny-1', 'surrender'],
      ['jb', 'defend'],
    ]);
    expect(sent[2]!.body).toMatchObject({
      order: { kind: 'assault', target: { journeyId: 'jb', houseId: w.ids.b } },
    });
    const before = w.journeys.intents.length;
    // člověk ze vsi ve výběru – rozkaz v boji obráncům jednou, rekrut vyjde
    const home = await musterExpedition(
      w.deps,
      attackInput(w, [20, 22, 11], { kind: 'order', order: { kind: 'go', pos: near(w) } }),
    );
    expect(home).toEqual({ ok: true, journeyId: 'jny-1' });
    const added = w.journeys.intents.slice(before);
    expect(added.map((i) => [i.journeyId, i.body.kind])).toEqual([
      ['jny-1', 'order'],
      ['jb', 'defend'],
      ['jny-1', 'order'],
    ]);
  });
});

describe('commandParty – Útok na ves (Úloha B4)', () => {
  /** Brod hráče pb na mapě výpravy Lhoty (mapa vidí obě vsi). */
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
  const raid = (villageId: string, force = false): ExpeditionCommand => ({
    kind: 'attack',
    target: { villageId },
    force,
  });

  it('ves rodu ve válce: záměr attack s cílem ves (rod, branka dvorce); bez války jen tlačítkem Útok', async () => {
    const w = await setup();
    const id = await brod(w);
    expect(await commandParty(w.deps, attackInput(w, [20], raid(id)))).toEqual({
      ok: false,
      reason: 'not-at-war',
    });
    await startWar(w, w.ids.b);
    expect((await commandParty(w.deps, attackInput(w, [20], raid(id)))).ok).toBe(true);
    const body = intentBodies(w).at(-1) as JourneyCommand;
    expect(body).toMatchObject({
      kind: 'attack',
      people: [20],
      target: { kind: 'village', villageId: id, name: 'Brod', cell: ORIGIN, houseId: w.ids.b },
    });
    expect(await w.wars.listActive()).toHaveLength(1);
  });

  it('vlastní domovská ves a ves mimo mapu – no-target; přepadení bez války projde', async () => {
    const w = await setup();
    const id = await brod(w);
    expect(await commandParty(w.deps, attackInput(w, [20], raid(w.homeId, true)))).toEqual({
      ok: false,
      reason: 'no-target',
    });
    expect(await commandParty(w.deps, attackInput(w, [20], raid('jinde', true)))).toEqual({
      ok: false,
      reason: 'no-target',
    });
    expect((await commandParty(w.deps, attackInput(w, [20], raid(id, true)))).ok).toBe(true);
    expect(await w.wars.listActive()).toEqual([]);
  });

  it('Útok na vesničana v nájezdu – cíl ves s člověkem (řízení mužů v nájezdu, bod 7)', async () => {
    const w = await setup();
    const id = await brod(w);
    await startWar(w, w.ids.b);
    const at = { kind: 'attack', target: { villageId: id, personId: 20 }, force: false } as const;
    expect((await commandParty(w.deps, attackInput(w, [20], at))).ok).toBe(true);
    expect(intentBodies(w).at(-1)).toMatchObject({
      kind: 'attack',
      people: [20],
      target: { kind: 'village', villageId: id, personId: 20 },
    });
  });

  it('obránce: vesničané v boji nájezdu dostanou Jdi, Domů a Útok záměrem defend-raid do výpravy útočníka; jiný příkaz V boji.', async () => {
    const w = await setup();
    const id = await brod(w);
    // výprava Lhoty (jny-1) vede nájezd na Brod hráče pb: vesničan 20 bojuje, 12 leží
    rewrite(w, 'jny-1', (s) => {
      s.raids = [
        {
          id: 3,
          target: { villageId: id, name: 'Brod', cell: ORIGIN, pos: { x: 0, z: 0 } },
          houseId: w.ids.b,
          parties: [0],
          people: [20, 22],
          openedTick: s.tick,
          loot: {} as JourneyRaid['loot'],
          captives: [],
          discovered: [],
          battle: {
            outcome: 'ongoing',
            fighters: [
              { id: 'd:20', side: 'defend', state: 'fight' },
              { id: 'd:12', side: 'defend', state: 'down' },
            ],
          } as unknown as JourneyRaid['battle'],
        },
      ];
      s.alarm = {
        villages: [{ villageId: id, owner: { playerId: 'pb', npc: false, houseId: w.ids.b } }],
        flights: [],
      } as unknown as JourneyState['alarm'];
    });
    const asB = (people: number[], command: ExpeditionCommand): ExpeditionInput => ({
      playerId: 'pb',
      villageId: id,
      people,
      command,
      now: NOW,
    });
    const pos = { x: 40, z: 60 };
    const go: ExpeditionCommand = { kind: 'order', order: { kind: 'go', pos } };
    expect(await commandParty(w.deps, asB([20], go))).toEqual({ ok: true, journeyId: 'jny-1' });
    const last = (): unknown => w.journeys.intents.at(-1);
    expect(last()).toMatchObject({
      byPlayer: 'pb',
      body: {
        kind: 'defend-raid',
        raidId: 3,
        villageId: id,
        people: [20],
        order: { kind: 'go', pos },
      },
    });
    const home: ExpeditionCommand = { kind: 'order', order: { kind: 'home' } };
    expect((await musterExpedition(w.deps, asB([20], home))).ok).toBe(true);
    expect(last()).toMatchObject({ body: { kind: 'defend-raid', order: { kind: 'home' } } });
    expect((await commandParty(w.deps, asB([20], attack('jny-1', false, 22)))).ok).toBe(true);
    expect(last()).toMatchObject({
      body: { kind: 'defend-raid', people: [20], order: { kind: 'attack', personId: 22 } },
    });
    // „Jdi sem“ do dvorce vsi je Domů (jako pro lidi výpravy – `homeByManor`)
    const manor = villageManor((await w.villages.find(id))!.state)!.position;
    const toManor: ExpeditionCommand = {
      kind: 'order',
      order: { kind: 'go', pos: { x: manor.x, z: manor.z } },
    };
    expect((await commandParty(w.deps, asB([20], toManor))).ok).toBe(true);
    expect(last()).toMatchObject({ body: { kind: 'defend-raid', order: { kind: 'home' } } });
    const count = w.journeys.intents.length;
    expect(await commandParty(w.deps, asB([20], { kind: 'saddle' }))).toEqual({
      ok: false,
      reason: 'engaged',
    });
    // cizí hráč s vesničany Brodu – nic do výpravy útočníka
    await commandParty(w.deps, { ...asB([20], go), playerId: 'pc' });
    expect(w.journeys.intents).toHaveLength(count);
    // výprava pro obránce nevznikla
    expect(await w.journeys.activeIn('pb', id)).toBeNull();
  });

  it('Pobít / Odvést / Nechat – záměr surrender lidem výpravy; špatná volba nobody', async () => {
    const w = await setup();
    const kill: ExpeditionCommand = { kind: 'surrender', order: 'kill' };
    expect((await commandParty(w.deps, attackInput(w, [20, 22], kill))).ok).toBe(true);
    expect(intentBodies(w).at(-1)).toEqual({ kind: 'surrender', people: [20, 22], order: 'kill' });
    const bad = { kind: 'surrender', order: 'burn' } as unknown as ExpeditionCommand;
    expect(await commandParty(w.deps, attackInput(w, [20], bad))).toEqual({
      ok: false,
      reason: 'nobody',
    });
  });
});

describe('musterExpedition – Útok člověka doma', () => {
  it('vesničan ze vsi vyjde jako rekrut se záměrem attack', async () => {
    const w = await setup();
    await stranger(w, 'jb', 'pb', w.ids.b, near(w));
    await startWar(w, w.ids.b);
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, attackInput(w, [10], attack('jb')))).toEqual({
      ok: false,
      reason: 'recruits',
    });
    expect(await musterExpedition(w.deps, attackInput(w, [10], attack('jb')))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    const [body] = intentBodies(w).slice(before) as { kind: string; recruits?: unknown[] }[];
    expect(body).toMatchObject({ kind: 'attack', people: [], target: { journeyId: 'jb' } });
    expect(body!.recruits?.length).toBe(1);
    const lhota = (await w.villages.find(w.homeId))!.state;
    expect(lhota.people.find((p) => p.id === 10)!.away).toEqual({
      kind: 'journey',
      refId: 'jny-1',
      fed: true,
    });
  });
});

describe('zajatci – rozkaz a Útok (plán 2026-12-08-captives-forest-herds – Úloha 6)', () => {
  /** Zajatá žena Brodu s číslem 20 (jako vlastní vesničan) ve vlastní skupině 9 výpravy Lhoty. */
  function withCaptive(w: World, cell = ORIGIN): void {
    rewrite(w, 'jny-1', (s) => {
      const group = { ...structuredClone(s.groups[0]!), id: 50, party: 9, cell: { ...cell } };
      s.groups.push(group);
      s.parties.push({ ...structuredClone(s.parties[0]!), id: 9 });
      s.members.push({
        ...structuredClone(s.members[0]!),
        ref: { villageId: 'v-brod', personId: 20 },
        group: 50,
        female: true,
        captive: {
          prisonerId: 'journey:jny-1:v-brod:20',
          home: null,
          captorVillageId: w.homeId,
          sinceDay: 1,
          person: structuredClone(lhota().people[0]!),
        },
      });
    });
  }
  const BROD_20 = { villageId: 'v-brod', personId: 20 };
  const kill = (captive = BROD_20): ExpeditionCommand => ({
    kind: 'attack',
    target: { captive },
    force: true,
  });

  it('Útok na vlastního zajatce – cíl vlastní výprava s jeho vsí a číslem; vlastní člověk no-target', async () => {
    const w = await setup();
    withCaptive(w);
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, attackInput(w, [22], kill()))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(intentBodies(w).slice(before)).toEqual([
      {
        kind: 'attack',
        people: [22],
        target: {
          kind: 'party',
          journeyId: 'jny-1',
          partyId: 9,
          playerId: 'pa',
          houseId: w.ids.a,
          villageId: 'v-brod',
          personId: 20,
        },
      },
    ]);
    const own = { villageId: w.homeId, personId: 20 };
    expect(await commandParty(w.deps, attackInput(w, [22], kill(own)))).toEqual({
      ok: false,
      reason: 'no-target',
    });
  });

  it('zajatec na jiné mapě než vůdce výběru – no-target', async () => {
    const w = await setup();
    withCaptive(w, { x: 1, y: 0 });
    expect(await commandParty(w.deps, attackInput(w, [22], kill()))).toEqual({
      ok: false,
      reason: 'no-target',
    });
  });

  it('rozkaz zajatcům – záměr order s people [] a captives; jiný příkaz a cizí zajatec nobody', async () => {
    const w = await setup();
    withCaptive(w);
    const before = w.journeys.intents.length;
    const go: ExpeditionCommand = { kind: 'order', order: { kind: 'go', pos: { x: 100, z: 120 } } };
    const input = { ...attackInput(w, [], go), captives: [BROD_20] };
    expect(await commandParty(w.deps, input)).toEqual({ ok: true, journeyId: 'jny-1' });
    expect(intentBodies(w).slice(before)).toEqual([
      {
        kind: 'order',
        order: { kind: 'go', pos: { x: 100, z: 120 } },
        people: [],
        captives: [BROD_20],
      },
    ]);
    const nobody = { ok: false, reason: 'nobody' };
    expect(await commandParty(w.deps, { ...input, command: { kind: 'saddle' } })).toEqual(nobody);
    const stranger = { ...input, captives: [{ villageId: 'v-x', personId: 20 }] };
    expect(await commandParty(w.deps, stranger)).toEqual(nobody);
    expect(w.journeys.intents.length).toBe(before + 1);
  });

  it('vlastní lidé se zajatci – jeden záměr order s people i captives; skupina se nerozdělí', async () => {
    const w = await setup();
    // zajatá žena stojí v hloučku vlastních lidí 20 a 22 (skupina 0)
    rewrite(w, 'jny-1', (s) => {
      s.members.push({
        ...structuredClone(s.members[0]!),
        ref: BROD_20,
        female: true,
        captive: {
          prisonerId: 'journey:jny-1:v-brod:20',
          home: null,
          captorVillageId: w.homeId,
          sinceDay: 1,
          person: structuredClone(lhota().people[0]!),
        },
      });
    });
    const before = w.journeys.intents.length;
    const go: ExpeditionCommand = { kind: 'order', order: { kind: 'go', pos: { x: 100, z: 120 } } };
    const input = { ...attackInput(w, [20, 22], go), captives: [BROD_20] };
    expect(await commandParty(w.deps, input)).toEqual({ ok: true, journeyId: 'jny-1' });
    expect(intentBodies(w).slice(before)).toEqual([
      {
        kind: 'order',
        order: { kind: 'go', pos: { x: 100, z: 120 } },
        people: [20, 22],
        captives: [BROD_20],
      },
    ]);
    // krok výpravy: celá skupina i se zajatou jde dál pod svým id – nic se neoddělí
    const point = (await w.journeys.checkpoint('jny-1'))!;
    const village = (await w.villages.find(w.homeId))!.state;
    const world: CampaignWorld = {
      clock: OFFICIAL_WORLD,
      landscapeOf: () => MAP,
      villageAt: () => village,
    };
    const intents = await w.journeys.intentsAfter('jny-1', point.state.tick);
    const { state } = stepJourney(point.state, point.state.tick + 5, intents, world);
    const partyIds = state.members.map((m) => state.groups.find((g) => g.id === m.group)!.party);
    expect(new Set(partyIds)).toEqual(new Set([point.state.parties[0]!.id]));
    expect(state.parties).toHaveLength(1);
  });

  it('vlastní lidé se zajatci – Útok a Stráž jen vlastním lidem, zajatci stojí', async () => {
    const w = await setup();
    withCaptive(w);
    const before = w.journeys.intents.length;
    const patrol: ExpeditionCommand = { kind: 'patrol', settings: null };
    const mixed = { ...attackInput(w, [20, 22], patrol), captives: [BROD_20] };
    expect(await commandParty(w.deps, mixed)).toEqual({ ok: true, journeyId: 'jny-1' });
    expect(await commandParty(w.deps, { ...mixed, command: kill() })).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    const bodies = intentBodies(w).slice(before) as Record<string, unknown>[];
    expect(bodies.map((b) => [b.kind, b.people, 'captives' in b])).toEqual([
      ['patrol', [20, 22], false],
      ['attack', [20, 22], false],
    ]);
    // špatný vstup zajatců (dvakrát týž) – nobody i s vlastními lidmi
    const twice = { ...mixed, command: { kind: 'order', order: { kind: 'home' } } as const };
    expect(await commandParty(w.deps, { ...twice, captives: [BROD_20, BROD_20] })).toEqual({
      ok: false,
      reason: 'nobody',
    });
  });

  it('lidé ze vsi, lidé výpravy a zajatci – záměr s novými lidmi i se zajatci', async () => {
    const w = await setup();
    withCaptive(w);
    const before = w.journeys.intents.length;
    const go: ExpeditionCommand = { kind: 'order', order: { kind: 'go', pos: { x: 100, z: 120 } } };
    const input = { ...attackInput(w, [10, 22], go), captives: [BROD_20] };
    expect(await commandParty(w.deps, input)).toEqual({ ok: false, reason: 'recruits' });
    expect(await musterExpedition(w.deps, input)).toEqual({ ok: true, journeyId: 'jny-1' });
    const [body] = intentBodies(w).slice(before) as Record<string, unknown>[];
    expect(body).toMatchObject({ kind: 'order', people: [22], captives: [BROD_20] });
    expect((body!.recruits as unknown[]).length).toBe(1);
  });
});

describe('zajatci v domě – Vejít a Vyjít (groups.md, řádky 41–45)', () => {
  const BROD_20 = { villageId: 'v-brod', personId: 20 };
  /** Zajatá žena Brodu s číslem 20 v hloučku vlastních lidí 20 a 22 (skupina 0). */
  function withCaptive(w: World): void {
    rewrite(w, 'jny-1', (s) => {
      s.members.push({
        ...structuredClone(s.members[0]!),
        ref: BROD_20,
        female: true,
        captive: {
          prisonerId: 'journey:jny-1:v-brod:20',
          home: null,
          captorVillageId: w.homeId,
          sinceDay: 1,
          person: structuredClone(lhota().people[0]!),
        },
      });
    });
  }
  const enter = (villageId: string, dwellingId: number): ExpeditionCommand => ({
    kind: 'enter',
    target: { villageId, dwellingId },
  });
  async function house(w: World): Promise<number> {
    return (await w.villages.find(w.homeId))!.state.dwellings[0]!.id;
  }

  it('Vejít – samotní zajatci: záměr enter s people [] a captives do domu vlastní vsi', async () => {
    const w = await setup();
    withCaptive(w);
    const id = await house(w);
    const before = w.journeys.intents.length;
    const input = { ...attackInput(w, [], enter(w.homeId, id)), captives: [BROD_20] };
    expect(await commandParty(w.deps, input)).toEqual({ ok: true, journeyId: 'jny-1' });
    expect(intentBodies(w).slice(before)).toEqual([
      {
        kind: 'enter',
        people: [],
        captives: [BROD_20],
        target: { kind: 'house', villageId: w.homeId, dwellingId: id },
      },
    ]);
  });

  it('Vejít s vlastními lidmi – jeden záměr; lidé ze vsi zůstanou doma', async () => {
    const w = await setup();
    withCaptive(w);
    const id = await house(w);
    const before = w.journeys.intents.length;
    const input = { ...attackInput(w, [10, 20, 22], enter(w.homeId, id)), captives: [BROD_20] };
    expect(await commandParty(w.deps, input)).toEqual({ ok: true, journeyId: 'jny-1' });
    expect(intentBodies(w).slice(before)).toEqual([
      {
        kind: 'enter',
        people: [20, 22],
        captives: [BROD_20],
        target: { kind: 'house', villageId: w.homeId, dwellingId: id },
      },
    ]);
  });

  it('Vejít do cizího nebo nestojícího domu – no-house, nic se nezapíše', async () => {
    const w = await setup();
    withCaptive(w);
    const before = w.journeys.intents.length;
    const foreign = { ...attackInput(w, [], enter('v-brod', 1)), captives: [BROD_20] };
    const missing = { ...attackInput(w, [], enter(w.homeId, 999)), captives: [BROD_20] };
    const refused = { ok: false, reason: 'no-house' };
    expect(await commandParty(w.deps, foreign)).toEqual(refused);
    expect(await commandParty(w.deps, missing)).toEqual(refused);
    expect(w.journeys.intents.length).toBe(before);
  });

  it('Vyjít – záměr exit se zajatci domu', async () => {
    const w = await setup();
    withCaptive(w);
    const before = w.journeys.intents.length;
    const input = { ...attackInput(w, [], { kind: 'exit' }), captives: [BROD_20] };
    expect(await commandParty(w.deps, input)).toEqual({ ok: true, journeyId: 'jny-1' });
    expect(intentBodies(w).slice(before)).toEqual([
      { kind: 'exit', people: [], captives: [BROD_20] },
    ]);
  });
});

describe('hustý les – Vejít (groups.md, řádky 44–46; Úloha 11 plánu 2026-12-08-captives-forest-herds)', () => {
  /** Mapa výpravy s hustým lesem západně od vsi (`woodsMap` – klik `WOODS_CLICK`). */
  function withWoods(w: World, map: CampaignMap = woodsMap()): void {
    w.deps.cells = { mapOf: () => Promise.resolve(map), villageMapOf: () => Promise.resolve(map) };
  }
  const forest = (pos: Pos): ExpeditionCommand => ({
    kind: 'enter',
    target: { kind: 'forest', cell: { ...ORIGIN }, pos },
  });

  it('členové výpravy – záměr enter s lesem', async () => {
    const w = await setup();
    withWoods(w);
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, attackInput(w, [20, 22], forest(WOODS_CLICK)))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(intentBodies(w).slice(before)).toEqual([
      {
        kind: 'enter',
        people: [20, 22],
        target: { kind: 'forest', cell: ORIGIN, pos: WOODS_CLICK },
      },
    ]);
  });

  it('s lidmi ze vsi – commandParty chce zámek, musterExpedition pošle i je', async () => {
    const w = await setup();
    withWoods(w);
    const before = w.journeys.intents.length;
    const input = attackInput(w, [12, 20, 22], forest(WOODS_CLICK));
    expect(await commandParty(w.deps, input)).toEqual({ ok: false, reason: 'recruits' });
    expect(await musterExpedition(w.deps, input)).toEqual({ ok: true, journeyId: 'jny-1' });
    const [body] = intentBodies(w).slice(before) as Record<string, unknown>[];
    expect(body).toMatchObject({
      kind: 'enter',
      people: [20, 22],
      target: { kind: 'forest', cell: ORIGIN, pos: WOODS_CLICK },
    });
    expect((body!.recruits as { ref: { personId: number } }[]).map((r) => r.ref.personId)).toEqual([
      12,
    ]);
    expect(body).not.toHaveProperty('home');
  });

  it('jen lidé ze vsi bez výpravy – nová výprava a záměr enter jejích lidí', async () => {
    const w = await setup();
    withWoods(w);
    // výprava jny-1 skončila – lidé 20 a 22 jsou doma
    w.journeys.rows.delete('jny-1');
    w.villages.edit(w.homeId, (state) => {
      for (const p of state.people) delete p.away;
    });
    const result = await musterExpedition(w.deps, attackInput(w, [20, 22], forest(WOODS_CLICK)));
    expect(result).toEqual({ ok: true, journeyId: 'jny-2' });
    const last = intentBodies(w).at(-1);
    expect(last).toEqual({
      kind: 'enter',
      people: [20, 22],
      target: { kind: 'forest', cell: ORIGIN, pos: WOODS_CLICK },
    });
  });

  it('klik mimo hustý les – no-forest, nic se nezapíše', async () => {
    const w = await setup();
    withWoods(w);
    const before = w.journeys.intents.length;
    const meadow = forest({ x: 200, z: 200 });
    expect(await commandParty(w.deps, attackInput(w, [20, 22], meadow))).toEqual({
      ok: false,
      reason: 'no-forest',
    });
    expect(w.journeys.intents.length).toBe(before);
  });

  it('les na mapě, kde nikdo z výběru nestojí – unreachable', async () => {
    const w = await setup();
    withWoods(w);
    const far: ExpeditionCommand = {
      kind: 'enter',
      target: { kind: 'forest', cell: { x: 3, y: 0 }, pos: WOODS_CLICK },
    };
    expect(await commandParty(w.deps, attackInput(w, [20, 22], far))).toEqual({
      ok: false,
      reason: 'unreachable',
    });
  });

  it('Vyjít – záměr exit vybraným lidem', async () => {
    const w = await setup();
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, attackInput(w, [20, 22], { kind: 'exit' }))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
    expect(intentBodies(w).slice(before)).toEqual([{ kind: 'exit', people: [20, 22] }]);
  });
});
