import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import type { CampaignMap, JourneyState } from '../../domain/war';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import {
  commandParty,
  musterExpedition,
  type ExpeditionCommand,
  type ExpeditionDeps,
} from '../expedition';
import { InMemoryCampaigns } from './in-memory-campaigns';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Rozkazy hráče skupině s NPC velitelem (groups.md, bod 12d; plán 2026-12-06-groups – Úloha B7):
// jen celé skupině Jdi, Útok, Stráž a Domů; rozkaz části skupiny nebo jiný příkaz server odmítne
// „Vede je {jméno}.“ a nic nezapíše.

const DAY_MS = 86_400_000;
const NOW = new Date(OFFICIAL_WORLD.startMs + 400 * DAY_MS);
const OLD = new Date(NOW.getTime() - 400 * DAY_MS);
const MAP: CampaignMap = { landscape: land(), obstacles: null, villageIds: [] };
const GO: ExpeditionCommand = { kind: 'order', order: { kind: 'go', pos: { x: 120, z: 90 } } };

interface World {
  deps: ExpeditionDeps;
  journeys: InMemoryJourneys;
  homeId: string;
}

/** Lhota s výpravou – vesničané 20 a 22 venku ve skupině, kterou vede NPC velitel Přemysl (20). */
async function setup(): Promise<World> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  await houses.create({ playerId: 'pa', kind: 'player', createdAt: OLD });
  const seat = await settlements.seatAtOrigin({
    ownerId: 'pa',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const state = horseVillage([{ ...horse(1, 6), riderId: 12 }], 1, 4);
  const home = await villages.add(seat.id, 'Lhota', state);
  const journeys = new InMemoryJourneys();
  let n = 0;
  const deps: ExpeditionDeps = {
    houses,
    villages,
    settlements,
    campaigns: new InMemoryCampaigns(),
    journeys,
    cells: { mapOf: () => Promise.resolve(MAP), villageMapOf: () => Promise.resolve(MAP) },
    world: OFFICIAL_WORLD,
    seeds: { nextSeed: () => 77 },
    worldSeed: 1,
    newId: () => `jny-${++n}`,
    wars: new InMemoryWars(),
  };
  const w = { deps, journeys, homeId: home.id };
  const go = await musterExpedition(deps, input(w, [20, 22], GO));
  if (!go.ok) throw new Error(go.reason);
  const row = journeys.rows.get('jny-1')! as { state: string };
  const s = JSON.parse(row.state) as JourneyState;
  s.parties[0]!.npcLead = { personId: 20 };
  s.members.find((m) => m.ref.personId === 20)!.name = 'Přemysl';
  row.state = JSON.stringify(s);
  return w;
}

function input(
  w: Pick<World, 'homeId'>,
  people: number[],
  command: ExpeditionCommand,
): Parameters<typeof commandParty>[1] {
  return { playerId: 'pa', villageId: w.homeId, people, command, now: NOW };
}

describe('commandParty – skupina s NPC velitelem (groups.md, bod 12d)', () => {
  it('rozkaz části skupiny: npc-led „Vede je Přemysl.“, nic se nezapíše', async () => {
    const w = await setup();
    const before = w.journeys.intents.length;
    expect(await commandParty(w.deps, input(w, [22], GO))).toEqual({
      ok: false,
      reason: 'npc-led',
      text: 'Vede je Přemysl.',
    });
    expect(w.journeys.intents).toHaveLength(before);
  });

  it('Sesednout celé skupině odmítne, Jdi celé skupině projde', async () => {
    const w = await setup();
    expect(await commandParty(w.deps, input(w, [20, 22], { kind: 'dismount' }))).toMatchObject({
      ok: false,
      reason: 'npc-led',
    });
    expect(await commandParty(w.deps, input(w, [20, 22], GO))).toEqual({
      ok: true,
      journeyId: 'jny-1',
    });
  });
});
