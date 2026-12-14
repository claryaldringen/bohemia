import { OFFICIAL_WORLD, realTimeOf } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import type { VillageState } from '../../domain/village/types';
import type { CampaignMap, JourneyState } from '../../domain/war';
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

// Svět testů Odzbrojit a Vejít neozbrojených (plán Dobytí vsi, fáze 1 – Úloha 5): Lhota na mapě
// a běžící výprava dvou mužů rodu hráče; `edit` upraví bod výpravy.

export const DAY_MS = 86_400_000;
// den vsi z fixtury (601-01-10), ať věk lidí sedí (muž 26–28 let je v letech obránce)
export const NOW = new Date(realTimeOf({ year: 601, month: 1, day: 10 }, OFFICIAL_WORLD));
const OLD = new Date(NOW.getTime() - 400 * DAY_MS);
/** Obydlí vesničanů (zemnice, kapacita 6; bydlí v něm lidé 20–23). */
export const OUTSIDE = 500;

export interface World {
  deps: ExpeditionDeps;
  journeys: InMemoryJourneys;
  homeId: string;
}

/** Lhota; `crowded` – v obydlí 500 bydlí navíc dva lidé (je plné). */
function lhota(crowded: boolean): VillageState {
  const s = horseVillage([{ ...horse(1, 6), riderId: 12 }], 1, 4);
  for (const p of s.people) if (p.id === 10 || p.id === 12) p.line = true;
  s.dynasty = { lordId: 10, lords: [] };
  if (crowded) {
    for (const id of [30, 31]) {
      s.people.push({ ...s.people.find((p) => p.id === 20)!, id, sex: 'female' });
    }
  }
  return s;
}

export const input = (
  w: Pick<World, 'homeId'>,
  command: ExpeditionCommand,
  people: number[],
): Parameters<typeof commandParty>[1] => ({
  playerId: 'pa',
  villageId: w.homeId,
  people,
  command,
  now: NOW,
});

/** Lhota na mapě a běžící výprava dvou mužů (20, 22). */
export async function setup(crowded = false): Promise<World> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  await houses.create({ playerId: 'pa', kind: 'player', createdAt: OLD });
  const seat = await settlements.seatAtOrigin({
    ownerId: 'pa',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const home = await villages.add(seat.id, 'Lhota', lhota(crowded));
  const journeys = new InMemoryJourneys();
  const map: CampaignMap = { landscape: land(), obstacles: null, villageIds: [home.id] };
  let n = 0;
  const deps: ExpeditionDeps = {
    houses,
    villages,
    settlements,
    journeys,
    cells: { mapOf: () => Promise.resolve(map), villageMapOf: () => Promise.resolve(map) },
    world: OFFICIAL_WORLD,
    seeds: { nextSeed: () => 77 },
    worldSeed: 1,
    newId: () => `jny-${++n}`,
    wars: new InMemoryWars(),
  };
  const w = { deps, journeys, homeId: home.id };
  const go = await musterExpedition(
    deps,
    input(w, { kind: 'order', order: { kind: 'go', pos: { x: 100, z: 100 } } }, [20, 22]),
  );
  if (!go.ok) throw new Error(go.reason);
  return w;
}

/** Zapíše do bodu výpravy změnu stavu (odzbrojení, nastěhovaní, kteří ves ještě nezapsala). */
export function edit(w: World, change: (s: JourneyState) => void): void {
  const row = w.journeys.rows.get('jny-1')!;
  const st = JSON.parse(row.state) as JourneyState;
  change(st);
  row.state = JSON.stringify(st);
}
