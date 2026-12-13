import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import { defaultChurchDims } from '../../domain/village/buildings/church-geometry';
import type { VillageState } from '../../domain/village/types';
import type { CampaignMap, Pos } from '../../domain/war';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import { expeditionViewsFor } from '../expedition-view';
import { enterableBuildings } from '../../domain/village/core/building-stores';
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

// Zapálit tlačítkem (plán Dobývání budov – Úloha 6; building-capture.md – Zapálit): příkaz bez
// výběru lidí – válka rodů (`not-at-war`), budova k dispozici a nikdo schopný (`no-target`), jinak
// záměr `set-fire`; pohled výpravy nese budovy k dispozici (`ExpeditionView.atHand`).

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
async function setup(river = false, war = true): Promise<{ w: World; brod: string }> {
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
  if (war)
    await wars.start({ houses: [a.id, b.id], startedAt: OLD, startedDay: 1, how: 'declared' });
  return { w: { ...base, gate }, brod: brod.id };
}

const fireInput = (
  w: Pick<World, 'homeId'>,
  command: ExpeditionCommand,
): Parameters<typeof commandParty>[1] => ({ ...input(w, command), people: [] });

async function verdict(
  w: World,
  brod: string,
  building: { kind: 'dwelling'; dwellingId: number } | { kind: 'church'; churchId: number },
): Promise<unknown> {
  return commandParty(w.deps, fireInput(w, { kind: 'set-fire', villageId: brod, building }));
}

describe('commandParty – Zapálit', () => {
  it('v míru → not-at-war', async () => {
    const { w, brod } = await setup(false, false);
    const id = (await w.deps.villages.find(brod))!.state.dwellings[0]!.id;
    expect(await verdict(w, brod, { kind: 'dwelling', dwellingId: id })).toEqual({
      ok: false,
      reason: 'not-at-war',
    });
  });

  it('budova, která nestojí, nebo nikdo schopný → no-target', async () => {
    const { w, brod } = await setup();
    expect(await verdict(w, brod, { kind: 'dwelling', dwellingId: 999 })).toMatchObject({
      ok: false,
      reason: 'no-target',
    });
    const id = (await w.deps.villages.find(brod))!.state.dwellings[0]!.id;
    const row = (w.journeys as InMemoryJourneys).rows.get('jny-1')!;
    const st = JSON.parse(row.state);
    for (const m of st.members) m.wounded = true;
    row.state = JSON.stringify(st);
    expect(await verdict(w, brod, { kind: 'dwelling', dwellingId: id })).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Nikdo nemůže zapálit.',
    });
  });

  it('budova k dispozici a muž je → záměr set-fire bez lidí', async () => {
    const { w, brod } = await setup();
    const id = (await w.deps.villages.find(brod))!.state.dwellings[0]!.id;
    const r = await verdict(w, brod, { kind: 'dwelling', dwellingId: id });
    expect(r).toMatchObject({ ok: true });
    expect(w.journeys.intents.at(-1)!.body).toEqual({
      kind: 'set-fire',
      villageId: brod,
      building: { kind: 'dwelling', dwellingId: id },
    });
  });

  it('pohled výpravy nese budovy k dispozici jen vsi ve válce na mapě výpravy', async () => {
    const { w, brod } = await setup();
    const state = (await w.deps.villages.find(brod))!.state;
    const deps = { ...w.deps, journeys: w.journeys, trade: w.deps };
    const views = await expeditionViewsFor(deps, { playerId: 'pa' });
    expect(views[0]!.atHand).toEqual([{ villageId: brod, buildings: enterableBuildings(state) }]);
    const peace = await setup(false, false);
    const none = await expeditionViewsFor(
      { ...peace.w.deps, journeys: peace.w.journeys, trade: peace.w.deps },
      { playerId: 'pa' },
    );
    expect(none[0]!.atHand).toBeUndefined();
  });
});
