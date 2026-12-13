import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import { defaultChurchDims } from '../../domain/village/buildings/church-geometry';
import type { VillageState } from '../../domain/village/types';
import type { CampaignMap, Pos } from '../../domain/war';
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

// Vejít do budovy cizí vsi (plán Dobývání budov – Úloha 4; building-capture.md – Lidé v budově,
// Rozhodnutí plánu 8): obydlí, dílnu a dvorec cizí vsi, která je ve válce s rodem výpravy a v níž
// nejsou lidé jiného rodu, smí obsadit ozbrojení; jinak `no-house`.

const DAY_MS = 86_400_000;
const NOW = new Date(OFFICIAL_WORLD.startMs + 400 * DAY_MS);
const OLD = new Date(NOW.getTime() - 400 * DAY_MS);
const MAP: CampaignMap = { landscape: land(), obstacles: null, villageIds: [] };

function lhota(): VillageState {
  const s = horseVillage([{ ...horse(1, 6), riderId: 12 }], 1, 4);
  for (const p of s.people) if (p.id === 10 || p.id === 12) p.line = true;
  s.dynasty = { lordId: 10, lords: [] };
  return s;
}

interface World {
  deps: ExpeditionDeps;
  journeys: InMemoryJourneys;
  homeId: string;
  gate: Pos;
}

const input = (
  w: Pick<World, 'homeId'>,
  command: ExpeditionCommand,
): Parameters<typeof commandParty>[1] => ({
  playerId: 'pa',
  villageId: w.homeId,
  people: [20, 22],
  command,
  now: NOW,
});

/** Lhota a válka s Brodem (kostel 50 a obydlí 80 m východně od branky); `river` – řeka mezi nimi. */
async function setup(river = false, peace = false): Promise<{ w: World; brod: string }> {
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
  const base = { deps, journeys, homeId: home.id };
  const go = await musterExpedition(
    deps,
    input(base, { kind: 'order', order: { kind: 'go', pos: { x: 100, z: 100 } } }),
  );
  if (!go.ok) throw new Error(go.reason);
  const gate = (await journeys.checkpoint('jny-1'))!.state.home.pos;
  const brodSeat = await settlements.createSeat({
    ownerId: 'pb',
    landscapeSeed: 2,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 1, y: 0 },
  });
  const state = lhota();
  state.churches = [
    {
      id: 50,
      type: 'chancel',
      dims: defaultChurchDims('chancel'),
      position: { x: gate.x + 80, z: gate.z, rotation: 0 },
      finishedDay: 1,
      priestId: 20,
    },
  ];
  state.dwellings[0]!.position = { x: gate.x + 80, z: gate.z + 40, rotation: 0 };
  const brod = await villages.add(brodSeat!.id, 'Brod', state);
  const stream = Array.from({ length: 128 }, (_, k) => ({
    x: Math.round((gate.x + 40 + 960 - 7.5) / 15),
    y: 127 - k,
    halfWidthLeft: 1,
    halfWidthRight: 1,
    level: 5 - k / 127,
    shallow: false,
    bankLeft: 0,
    bankRight: 0,
  }));
  const map: CampaignMap = {
    landscape: river ? { ...land(), rivers: [stream] } : land(),
    obstacles: null,
    villageIds: [home.id, brod.id],
  };
  deps.cells = { mapOf: () => Promise.resolve(map), villageMapOf: () => Promise.resolve(map) };
  if (!peace)
    await wars.start({ houses: [a.id, b.id], startedAt: OLD, startedDay: 1, how: 'declared' });
  return { w: { ...base, gate }, brod: brod.id };
}

const HOUSE = (villageId: string, dwellingId: number): ExpeditionCommand => ({
  kind: 'enter',
  target: { villageId, dwellingId },
});

async function verdict(w: World, command: ExpeditionCommand): Promise<unknown> {
  const r = await commandParty(w.deps, input(w, command));
  return r.ok ? { ok: true } : { ok: false, reason: r.reason };
}

describe('commandParty – Vejít do cizí budovy', () => {
  it('budova cizí vsi ve válce je záměr enter', async () => {
    const { w, brod } = await setup();
    const id = (await w.deps.villages.find(brod))!.state.dwellings[0]!.id;
    expect(await verdict(w, HOUSE(brod, id))).toEqual({ ok: true });
    const body = w.journeys.intents.at(-1)!.body;
    expect(body).toMatchObject({ kind: 'enter', target: { kind: 'house', villageId: brod } });
  });

  it('bez války no-house', async () => {
    const { w, brod } = await setup(false, true);
    const id = (await w.deps.villages.find(brod))!.state.dwellings[0]!.id;
    expect(await verdict(w, HOUSE(brod, id))).toEqual({ ok: false, reason: 'no-house' });
  });

  it('do budovy s lidmi jiného rodu no-house', async () => {
    const { w, brod } = await setup();
    const id = (await w.deps.villages.find(brod))!.state.dwellings[0]!.id;
    const rows = (w.journeys as InMemoryJourneys).rows;
    const st = JSON.parse(rows.get('jny-1')!.state);
    const other = await w.deps.houses.activeOf('pb');
    st.id = 'jny-2';
    st.playerId = 'pb';
    st.houseId = other!.id;
    st.home = { ...st.home, villageId: 'cizi-domov' };
    for (const g of st.groups) {
      g.inside = { kind: 'house', villageId: brod, dwellingId: id, door: g.pos, enteredTick: 1 };
    }
    rows.set('jny-2', { status: 'active', tick: st.tick, state: JSON.stringify(st), outbox: null });
    expect(await verdict(w, HOUSE(brod, id))).toEqual({ ok: false, reason: 'no-house' });
  });
});
