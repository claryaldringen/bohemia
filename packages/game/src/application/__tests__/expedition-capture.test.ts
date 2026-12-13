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
  DOOR_UNREACHABLE,
  musterExpedition,
  type ExpeditionCommand,
  type ExpeditionDeps,
} from '../expedition';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Útok = probít se dovnitř, s Ctrl zapálit (plán Dobývání budov – Úloha 3; building-capture.md):
// cíl Útoku nese `mode` – bez `burn` `enter` (kostel `way: 'door'`), s `burn` `burn` (kostel
// `way: 'roof'`); dům nebo kostel, ke kterému se nedá dojít, bez Ctrl odmítne důvodem u kurzoru.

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
async function setup(river = false): Promise<{ w: World; brod: string }> {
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
  await wars.start({ houses: [a.id, b.id], startedAt: OLD, startedDay: 1, how: 'declared' });
  return { w: { ...base, gate }, brod: brod.id };
}

async function target(
  w: World,
  t: Record<string, unknown>,
): Promise<Record<string, unknown> | undefined> {
  const r = await commandParty(
    w.deps,
    input(w, { kind: 'attack', target: t, force: false } as ExpeditionCommand),
  );
  if (!r.ok) throw new Error(r.reason);
  const body = w.journeys.intents.at(-1)!.body as { target: Record<string, unknown> };
  return body.target;
}

async function refusal(w: World, t: Record<string, unknown>): Promise<unknown> {
  return commandParty(
    w.deps,
    input(w, { kind: 'attack', target: t, force: false } as ExpeditionCommand),
  );
}

describe('commandParty – Útok: probít se, s Ctrl zapálit', () => {
  it('attack bez burn → mode enter; s burn → mode burn', async () => {
    const { w, brod } = await setup();
    const id = (await w.deps.villages.find(brod))!.state.dwellings[0]!.id;
    expect(await target(w, { villageId: brod, dwellingId: id })).toMatchObject({
      kind: 'building',
      mode: 'enter',
    });
    expect(await target(w, { villageId: brod, dwellingId: id, burn: true })).toMatchObject({
      kind: 'building',
      mode: 'burn',
    });
  });

  it('kostel bez burn → way door, mode enter; s burn → way roof, mode burn', async () => {
    const { w, brod } = await setup();
    // bez luku a bez lesa – Útok bez Ctrl střechu nezapaluje, žebřík ani luk nepotřebuje
    expect(await target(w, { villageId: brod, churchId: 50 })).toMatchObject({
      way: 'door',
      mode: 'enter',
    });
    expect(await refusal(w, { villageId: brod, churchId: 50, burn: true })).toMatchObject({
      ok: false,
      text: 'Není les na žebřík a nikdo nemá luk.',
    });
  });

  it('kostel s luky: s burn → way roof, mode burn', async () => {
    const { w, brod } = await setup();
    const row = (w.journeys as InMemoryJourneys).rows.get('jny-1')!;
    const st = JSON.parse(row.state);
    st.members.find((m: { ref: { personId: number } }) => m.ref.personId === 22).line = true;
    row.state = JSON.stringify(st);
    expect(await target(w, { villageId: brod, churchId: 50, burn: true })).toMatchObject({
      way: 'roof',
      mode: 'burn',
    });
  });

  it('dům za vodou bez burn → no-target „Ke dveřím se nedá dojít.“; s burn bez luku → dnešní důvod', async () => {
    const { w, brod } = await setup(true);
    const id = (await w.deps.villages.find(brod))!.state.dwellings[0]!.id;
    expect(DOOR_UNREACHABLE).toBe('Ke dveřím se nedá dojít.');
    expect(await refusal(w, { villageId: brod, dwellingId: id })).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Ke dveřím se nedá dojít.',
    });
    expect(await refusal(w, { villageId: brod, dwellingId: id, burn: true })).toMatchObject({
      text: 'Dům je za vodou a nikdo nemá luk.',
    });
  });

  it('kostel za vodou bez burn → „Ke dveřím se nedá dojít.“', async () => {
    const { w, brod } = await setup(true);
    expect(await refusal(w, { villageId: brod, churchId: 50 })).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Ke dveřím se nedá dojít.',
    });
  });
});
