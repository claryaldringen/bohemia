import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  length2,
  tileCenterWorld,
  type LayerVersions,
  type SkeletonRiverPort,
  type SkeletonSlice,
} from '../../domain/landscape';
import {
  checkPierPlacement,
  freeManorSite,
  riverNetwork,
  villagePiers,
} from '../../domain/village';
import { foundVillageForSettlement } from '../found-village';
import { placePier } from '../place-pier';
import type { SeedSource } from '../settlements';
import { InMemoryVillages } from './in-memory-villages';

// Stavba mola (boats.md – Molo) s in-memory porty.

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });
const slice = (...rivers: SkeletonRiverPort[]): SkeletonSlice => ({ world: 1, rivers, trails: [] });
const landscape = generateLandscape(
  1,
  SKELETON,
  undefined,
  slice(port('N', 60, 35, 'in'), port('S', 70, 35, 'out')),
);
const seeds: SeedSource = { nextSeed: () => 4242 };
const FOUNDED = dayIndexOf({ year: 503, month: 4, day: 12 });

/** Přijatý bod na břehu řeky mapy. */
function bank(): { x: number; z: number; rotation: number } {
  const axis = riverNetwork(landscape)!.axes[0]!;
  for (let k = 1; k <= 19; k++) {
    const i = Math.floor((k / 20) * (axis.length - 2));
    const a = axis[i]!;
    const b = axis[i + 1]!;
    const len = length2(b.x - a.x, b.z - a.z);
    for (const side of [1, -1]) {
      const half = side > 0 ? a.halfLeft : a.halfRight;
      const position = {
        x: a.x + (side * -(b.z - a.z) * (half + 3)) / len,
        z: a.z + (side * (b.x - a.x) * (half + 3)) / len,
        rotation: 0,
      };
      if (checkPierPlacement(landscape, null, position).ok) return position;
    }
  }
  throw new Error('na břehu se nenašlo místo');
}

async function setup(): Promise<{ villages: InMemoryVillages; villageId: string }> {
  const villages = new InMemoryVillages();
  const plot = freeManorSite(landscape)!;
  const center = tileCenterWorld(landscape, plot.cell.x, plot.cell.y);
  const site = { x: center.x, z: center.z, yard: plot.yard! };
  const founded = await foundVillageForSettlement(
    { villages, seeds },
    {
      settlementId: 'settlement-1',
      landscape,
      today: FOUNDED,
      name: 'Libice',
      // dvorec na nejbližším volném místě u místa vsi (trade.md – Dvůr od prvního dne)
      dwelling: { x: site.x, z: site.z, rotation: 0 },
      yard: site.yard,
      lordName: 'Bořivoj',
    },
  );
  if (!founded.ok) throw new Error(founded.reason);
  return { villages, villageId: founded.village.id };
}

describe('placePier', () => {
  it('molo na břehu řeky se uloží se stavbou a nese villageId', async () => {
    const { villages, villageId } = await setup();
    const result = await placePier(
      { villages },
      { villageId, landscape, today: FOUNDED + 1, position: bank() },
    );
    if (!result.ok) throw new Error(result.reason);
    expect(result.village.id).toBe(villageId);
    const state = villages.records.get(villageId)!.state;
    expect(state.constructions.some((c) => c.kind === 'pier')).toBe(true);
    expect(villagePiers(state)).toHaveLength(1);
    expect(villagePiers(state)[0]!.builtDay).toBeNull();
  });

  it('mimo břeh řeky molo nezačne a stav se nezmění', async () => {
    const { villages, villageId } = await setup();
    const before = structuredClone(villages.records.get(villageId)!.state);
    const result = await placePier(
      { villages },
      { villageId, landscape, today: FOUNDED + 1, position: { x: -50, z: 90, rotation: 0 } },
    );
    expect(result).toEqual({ ok: false, reason: 'Molo jen na břehu řeky.' });
    expect(villages.records.get(villageId)!.state.piers).toEqual(before.piers);
  });
});
