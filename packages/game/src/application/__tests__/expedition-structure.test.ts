import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD, milliDayAt } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horsePen, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import type { AttackedStructureRef, Fortification, VillageState } from '../../domain/village/types';
import type { CampaignMap, Pos } from '../../domain/war';
import { land, palisade } from '../../domain/war/__tests__/battle-fixtures';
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

// Útok na dřevěnou stavbu (plán 2026-12-10-wooden-fire – Úloha 4; groups.md – Útok na dřevěné
// stavby, Rozhodnutí plánu 1, 3 a 8): úsek hradby, brána a ohrada cizí vsi na mapě vůdce výběru –
// ves a rod podle Útoku na ves (za války i pravým tlačítkem, v míru tlačítkem Útok); cíl nese
// `ref` a místo u stavby. Důvody u kurzoru: „Úsek už je prolomený.“, „Val se prolomit nedá.“,
// „Ohrada je za hradbou.“.

const DAY_MS = 86_400_000;
const NOW = new Date(OFFICIAL_WORLD.startMs + 400 * DAY_MS);
const OLD = new Date(NOW.getTime() - 400 * DAY_MS);
/** Herní den výběru. */
const TODAY = Math.floor(milliDayAt(NOW.getTime(), OFFICIAL_WORLD) / 1000);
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

async function setup(): Promise<World> {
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

/** Brod hráče pb na mapě výpravy Lhoty s ohradou 90 uprostřed opevnění `fort` (bez něj ohrada venku). */
async function brod(
  w: World,
  fort?: Fortification,
  sacred?: VillageState['sacredBuildings'],
): Promise<string> {
  const seat = await w.deps.settlements.createSeat({
    ownerId: 'pb',
    landscapeSeed: 2,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 1, y: 0 },
  });
  const state = lhota();
  state.pens = [{ ...horsePen(90, [horse(1, 5)]), x: fort ? 0 : 300, z: 0 }];
  if (fort) state.fortifications = [fort];
  if (sacred) state.sacredBuildings = sacred;
  const v = await w.villages.add(seat!.id, 'Brod', state);
  const map: CampaignMap = { ...MAP, villageIds: [w.homeId, v.id] };
  w.deps.cells = { mapOf: () => Promise.resolve(map), villageMapOf: () => Promise.resolve(map) };
  return v.id;
}

async function war(w: World): Promise<void> {
  await w.wars.start({
    houses: [w.ids.a, w.ids.b],
    startedAt: OLD,
    startedDay: 1,
    how: 'declared',
  });
}

const structureAt = (
  villageId: string,
  structure: AttackedStructureRef,
  force = false,
): ExpeditionCommand => ({ kind: 'attack', target: { villageId, structure }, force });

/**
 * Čerstvě dostavěná palisáda (nechátrá do dne výběru); `closed` – brána zavřená hráčem
 * (fortifications.md – Kdo zavírá bránu: sama se nezavře).
 */
function fresh(gate: boolean, closed = false): Fortification {
  const fort = palisade(gate);
  return {
    ...fort,
    segments: fort.segments.map((s) => ({ ...s, builtDay: TODAY })),
    gates: closed ? fort.gates.map((g) => ({ ...g, closed: 'player' as const })) : fort.gates,
  };
}

const SECTION: AttackedStructureRef = { structure: 'section', fortificationId: 1, segment: 0 };
const PEN: AttackedStructureRef = { structure: 'pen', id: 90 };

describe('commandParty – Útok na dřevěnou stavbu', () => {
  it('úsek palisády cizí vsi ve válce: cíl s ref a místem venku; v míru jen tlačítkem Útok', async () => {
    const w = await setup();
    const id = await brod(w, fresh(false));
    expect(await commandParty(w.deps, attackInput(w, [20, 22], structureAt(id, SECTION)))).toEqual({
      ok: false,
      reason: 'not-at-war',
    });
    expect(
      (await commandParty(w.deps, attackInput(w, [20, 22], structureAt(id, SECTION, true)))).ok,
    ).toBe(true);
    const body = intentBodies(w).at(-1) as {
      target: { kind: string; ref: unknown; pos: Pos; houseId: string; name: string };
    };
    expect(body.target).toMatchObject({
      kind: 'structure',
      villageId: id,
      name: 'Brod',
      houseId: w.ids.b,
      cell: ORIGIN,
      ref: SECTION,
    });
    expect(Math.hypot(body.target.pos.x, body.target.pos.z)).toBeGreaterThan(25);
    await war(w);
    expect(
      (await commandParty(w.deps, attackInput(w, [20, 22], structureAt(id, SECTION)))).ok,
    ).toBe(true);
  });

  it('brána', async () => {
    const w = await setup();
    const fort = fresh(true);
    const id = await brod(w, fort);
    await war(w);
    const gate: AttackedStructureRef = {
      structure: 'gate',
      fortificationId: 1,
      segment: fort.gates[0]!.segment,
    };
    expect((await commandParty(w.deps, attackInput(w, [20, 22], structureAt(id, gate)))).ok).toBe(
      true,
    );
    expect(intentBodies(w).at(-1)).toMatchObject({ target: { kind: 'structure', ref: gate } });
  });

  it('ohrada venku – cíl na přístřešku; za zavřenou hradbou „Ohrada je za hradbou.“', async () => {
    const w = await setup();
    const outside = await brod(w);
    await war(w);
    expect(
      (await commandParty(w.deps, attackInput(w, [20, 22], structureAt(outside, PEN)))).ok,
    ).toBe(true);
    expect(intentBodies(w).at(-1)).toMatchObject({
      target: { kind: 'structure', ref: PEN, pos: { x: 300, z: 0 } },
    });
    const w2 = await setup();
    const inside = await brod(w2, fresh(true, true));
    await war(w2);
    expect(
      await commandParty(w2.deps, attackInput(w2, [20, 22], structureAt(inside, PEN))),
    ).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Ohrada je za hradbou.',
    });
  });

  it('modla a svatyně – cíl stavby na místě modly; za zavřenou hradbou „Modla je za hradbou.“', async () => {
    const sacred = (kind: 'idol' | 'shrine'): VillageState['sacredBuildings'] => [
      { id: 40, kind, position: { x: 300, z: 0, rotation: 0 }, builtDay: TODAY - 50 },
    ];
    for (const kind of ['idol', 'shrine'] as const) {
      const w = await setup();
      const id = await brod(w, undefined, sacred(kind));
      await war(w);
      const ref: AttackedStructureRef = { structure: kind, id: 40 };
      expect((await commandParty(w.deps, attackInput(w, [20, 22], structureAt(id, ref)))).ok).toBe(
        true,
      );
      expect(intentBodies(w).at(-1)).toMatchObject({
        target: { kind: 'structure', ref, pos: { x: 300, z: 0 } },
      });
    }
    const w2 = await setup();
    const inside = await brod(w2, fresh(true, true), [
      { id: 40, kind: 'idol', position: { x: 0, z: 0, rotation: 0 }, builtDay: TODAY - 50 },
    ]);
    await war(w2);
    expect(
      await commandParty(
        w2.deps,
        attackInput(w2, [20, 22], structureAt(inside, { structure: 'idol', id: 40 })),
      ),
    ).toEqual({ ok: false, reason: 'no-target', text: 'Modla je za hradbou.' });
    expect(
      (
        await commandParty(
          w2.deps,
          attackInput(w2, [20, 22], structureAt(inside, { structure: 'idol', id: 41 })),
        )
      ).ok,
    ).toBe(false);
  });

  it('úsek jen valu – „Val se prolomit nedá.“; prolomený úsek – „Úsek už je prolomený.“', async () => {
    const w = await setup();
    const rampart: Fortification = { ...fresh(false), kind: 'rampart' };
    const id = await brod(w, rampart);
    await war(w);
    expect(await commandParty(w.deps, attackInput(w, [20, 22], structureAt(id, SECTION)))).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Val se prolomit nedá.',
    });
    const w2 = await setup();
    const fort = fresh(false);
    const broken: Fortification = {
      ...fort,
      segments: fort.segments.map((s) => ({ ...s, breachedDay: 1, state: 0 })),
    };
    const id2 = await brod(w2, broken);
    await war(w2);
    expect(
      await commandParty(w2.deps, attackInput(w2, [20, 22], structureAt(id2, SECTION))),
    ).toEqual({
      ok: false,
      reason: 'no-target',
      text: 'Úsek už je prolomený.',
    });
  });

  it('neznámá ohrada a neznámé opevnění – no-target; vlastní ves nejde', async () => {
    const w = await setup();
    const id = await brod(w, fresh(false));
    await war(w);
    for (const ref of [
      { structure: 'pen', id: 99 },
      { ...SECTION, fortificationId: 9 },
    ] as AttackedStructureRef[]) {
      const r = await commandParty(w.deps, attackInput(w, [20, 22], structureAt(id, ref)));
      expect(r).toMatchObject({ ok: false, reason: 'no-target' });
    }
    expect(
      await commandParty(w.deps, attackInput(w, [20, 22], structureAt(w.homeId, PEN, true))),
    ).toEqual({ ok: false, reason: 'no-target' });
  });
});
