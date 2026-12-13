import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import {
  MANOR_STANDS,
  foundVillage,
  keepManor,
  manorPlotAt,
  placementVillageOf,
  type VillageState,
} from '../../domain/village';
import { addLogs } from '../../domain/village/forest/wood';
import { plotHousePosition } from '../../domain/village/placement/placement-geometry';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../domain/village/__tests__/village-fixtures';
import { tileCenterWorld, obstaclesOf } from '../../domain/landscape';
import { MANOR_MISSING } from '../../domain/village/buildings/stone-manor';
import { placeManorForVillage, stoneManorForVillage } from '../place-manor';
import { InMemoryVillages } from './in-memory-villages';

// Postavit dvorec ve vsi bez dvorce (manor.md – Ves bez dvorce) s in-memory porty.

const DAY = dayIndexOf({ year: 600, month: 10, day: 1 });
const landscape = makeLandscape();

function stored(withManor: boolean): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({
      seed: 3,
      day: DAY,
      dwellingPosition: { x: -100, z: -20, rotation: 0 },
      lord: {},
    }),
  );
  if (!withManor) {
    const plot = { cell: { x: 10, y: 10 }, variant: 'center' as const };
    const id = s.nextId++;
    s.dwellings.push({
      id,
      type: 'polozemnice',
      builtDay: DAY - 10,
      condition: 1,
      plot,
      position: { ...plotHousePosition(landscape, plot), rotation: 0 },
    });
    for (const p of s.people) p.dwellingId = id;
    s.dwellings = s.dwellings.filter((d) => d.id !== 1);
    keepManor(s);
  }
  addLogs(s, 100, null);
  return s;
}

async function setup(
  withManor: boolean,
): Promise<{ villages: InMemoryVillages; villageId: string }> {
  const villages = new InMemoryVillages();
  const created = await villages.create('settlement-1', 'Libice', stored(withManor));
  if (!created) throw new Error('Ves se nezaložila.');
  return { villages, villageId: created.id };
}

describe('placeManorForVillage', () => {
  it('ve vsi bez dvorce uloží stavbu, ve vsi se stojícím dvorcem odmítne', async () => {
    const empty = await setup(false);
    const state = empty.villages.records.get(empty.villageId)!.state;
    const point = tileCenterWorld(landscape, 4, 4);
    const site = manorPlotAt(
      landscape,
      placementVillageOf(state, state.lastDay),
      point,
      obstaclesOf(landscape),
    );
    if (!site) throw new Error('Dvorec sem nepatří.');
    const input = {
      villageId: empty.villageId,
      landscape,
      today: DAY,
      position: { x: point.x, z: point.z, rotation: 0 },
      plot: site.plot,
    };
    const r = await placeManorForVillage(empty, input);
    if (!r.ok) throw new Error(r.reason);
    expect(r.village.state.constructions.some((c) => c.dwellingType === 'dvorec')).toBe(true);
    expect(empty.villages.records.get(empty.villageId)!.state.constructions).toHaveLength(
      r.village.state.constructions.length,
    );

    const full = await setup(true);
    const refused = await placeManorForVillage(full, { ...input, villageId: full.villageId });
    expect(refused).toEqual({ ok: false, reason: MANOR_STANDS });
  });
});

describe('stoneManorForVillage', () => {
  it('odmítne s důvodem (ves bez dvorce) a nic neuloží', async () => {
    const full = await setup(false);
    const record = full.villages.records.get(full.villageId)!;
    record.state = { ...record.state, discoveries: { stoneManor: 500 } };
    const r = await stoneManorForVillage(full, {
      villageId: full.villageId,
      today: DAY,
      landscape,
    });
    expect(r).toEqual({ ok: false, reason: MANOR_MISSING });
  });
});
