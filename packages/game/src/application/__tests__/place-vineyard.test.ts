import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { villageVineyards, type Position } from '../../domain/village';
import { block, makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { foundVillageForSettlement } from '../found-village';
import { placeVineyard } from '../place-vineyard';
import type { SeedSource } from '../settlements';
import { InMemoryVillages } from './in-memory-villages';

// Založení vinice (wine.md – Vinice jako stavba) s in-memory porty. Ruční krajina 16 × 16
// políček po 15 m se středem v počátku, voda ve sloupci x = 15.

const landscape = makeLandscape({ surface: (x) => (x === 15 ? 'water' : 'meadow') });
const seeds: SeedSource = { nextSeed: () => 4242 };
const at = (x: number, z: number): Position => ({ x, z, rotation: 0 });
const FOUNDED = dayIndexOf({ year: 850, month: 2, day: 10 });
/** Ve vsi ještě není pole – vinici stačí volné místo u obydlí. */
const CELLS = block(10, 6, 2, 2);

async function founded(today = FOUNDED): Promise<InMemoryVillages> {
  const villages = new InMemoryVillages();
  const result = await foundVillageForSettlement(
    { villages, seeds },
    {
      settlementId: 'settlement-1',
      landscape,
      today,
      name: 'Libice',
      dwelling: at(-50, -50),
      fieldCells: block(6, 6, 4, 4),
      lordName: 'Bořivoj',
    },
  );
  if (!result.ok) throw new Error(result.reason);
  return villages;
}

describe('placeVineyard', () => {
  it('založí vinici a stavbu výsadby, nese villageId a ves se uloží', async () => {
    const villages = await founded();
    const today = FOUNDED + 2;
    const result = await placeVineyard(
      { villages },
      { villageId: 'village-1', landscape, today, cells: CELLS },
    );
    if (!result.ok) throw new Error(result.reason);
    expect(result.village.id).toBe('village-1');
    const { state } = result.village;
    expect(villageVineyards(state)).toHaveLength(1);
    const vineyard = villageVineyards(state)[0]!;
    expect(vineyard.squares.map((s) => s.cell)).toEqual(CELLS);
    expect(vineyard.squares.every((s) => s.plantedDay === null)).toBe(true);
    expect(state.constructions.at(-1)).toMatchObject({
      kind: 'vineyard',
      vineyardId: vineyard.id,
      startedDay: today,
    });
    expect(villages.records.get('village-1')?.version).toBe(2);
  });

  it('před rokem 850 vinici odmítne a ves se nezmění', async () => {
    const villages = await founded(dayIndexOf({ year: 849, month: 2, day: 10 }));
    const result = await placeVineyard(
      { villages },
      {
        villageId: 'village-1',
        landscape,
        today: dayIndexOf({ year: 849, month: 12, day: 31 }),
        cells: CELLS,
      },
    );
    expect(result).toEqual({ ok: false, reason: 'Zatím neznámé' });
    expect(villages.records.get('village-1')?.version).toBe(1);
  });

  it('cizí ves odmítne a vinici ve vodě také', async () => {
    const villages = await founded();
    const other = await placeVineyard(
      { villages },
      { villageId: 'village-99', landscape, today: FOUNDED + 1, cells: CELLS },
    );
    expect(other.ok).toBe(false);
    const inWater = await placeVineyard(
      { villages },
      { villageId: 'village-1', landscape, today: FOUNDED + 1, cells: block(14, 2, 2, 1) },
    );
    expect(inWater.ok).toBe(false);
    expect(villages.records.get('village-1')?.version).toBe(1);
  });
});
