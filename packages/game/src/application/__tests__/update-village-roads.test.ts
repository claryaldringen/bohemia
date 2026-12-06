import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { generateLandscape, tileCenterWorld } from '../../domain/landscape';
import type { LegacyRoadFields, VillageRoads, VillageState } from '../../domain/village';
import { foundedVillageState } from '../found-village';
import { updateVillage } from '../update-village';
import { InMemoryVillages } from './in-memory-villages';

const SEED = 1;

/** Stará ves z doby před novým systémem cest: s loňskými kandidáty, bez vyšlapanosti a příznaku. */
function oldVillage(): { state: VillageState; today: number } {
  const landscape = generateLandscape(SEED);
  const today = dayIndexOf({ year: 500, month: 3, day: 1 });
  const at = tileCenterWorld(landscape, landscape.villageSite.x, landscape.villageSite.y);
  const founded = foundedVillageState(SEED, {
    landscape,
    today,
    dwelling: { ...at, rotation: 0 },
  });
  if (!founded.ok) throw new Error(founded.reason);
  const state = structuredClone(founded.state);
  const roads: VillageRoads & LegacyRoadFields = {
    nextId: 1,
    roads: [],
    trees: [],
    labor: { from: today, days: 0, shares: [] },
    candidates: [
      [
        { x: at.x, z: at.z },
        { x: at.x + 40, z: at.z },
      ],
    ],
  };
  state.roads = roads;
  delete state.routes;
  return { state, today };
}

describe('updateVillage – převod staré vsi na nový systém cest', () => {
  // 6. 12. 2026 – vyšlapanost se z kandidátů už nezakládá (převod `wear-seed` zmizel) a převod
  // `building-paths` ves převede (building-paths.md – Pravidlo 5: z chůze cesty nevznikají)
  it('kandidáti zmizí, ves dostane příznak roads.v2 a převod cest ke stavbám', async () => {
    const landscape = generateLandscape(SEED);
    const { state } = oldVillage();
    expect((state.roads as VillageRoads & LegacyRoadFields).wear).toBeUndefined();
    expect(state.roads!.v2).toBeUndefined();
    expect(state.roads!.settledDay).toBeUndefined();
    const villages = new InMemoryVillages();
    const record = await villages.add('settlement-1', 'Ves', state);
    const result = await updateVillage(villages, record.id, state.lastDay, landscape, (s) => ({
      ok: true,
      state: s,
    }));
    if (!result.ok) throw new Error(result.reason);
    const roads = result.village.state.roads!;
    expect(roads.v2).toBe(true);
    expect((roads as VillageRoads & LegacyRoadFields).candidates).toBeUndefined();
    expect((roads as VillageRoads & LegacyRoadFields).wear).toBeUndefined();
    expect(roads.settledDay).toBeDefined();
    // druhé načtení nic nepřevádí znovu
    const again = await updateVillage(villages, record.id, state.lastDay, landscape, (s) => ({
      ok: true,
      state: s,
    }));
    if (!again.ok) throw new Error(again.reason);
    expect(again.village.state.roads).toEqual(roads);
  }, 120_000);
});
