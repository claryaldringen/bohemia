import { describe, expect, it } from 'vitest';
import type { SceneVillage } from '../../village-view';
import { createVillagerPose } from '../villager-motion';
import { planVillagers, type VillagerGround } from '../villager-plan';
import { campSite } from '../plague-layout';

// Lidé tábora karantény (disasters.md – Zavřená ves, Ve scéně): jen s táborem, kolem ohně.

const GROUND: VillagerGround = {
  walkable: () => true,
  tree: () => null,
  treesIn: () => [],
};
const house = (id: number, x: number, z: number) => ({
  id,
  type: 'zemnice' as const,
  position: { x, z, rotation: 0 },
  built: true,
  progress: 1,
  inhabited: true,
});

function village(camp?: { people: number; seed: number }): SceneVillage {
  return {
    dwellings: [house(1, 0, 0), house(2, 14, 3), house(3, -12, 6)],
    fields: [],
    cemeteries: [],
    labor: { day: 1000, month: 7, people: { children: 0, adults: 0, elders: 0 }, shares: [] },
    ...(camp ? { plague: { sick: [], camp } } : {}),
  };
}

describe('lidé tábora karantény (villager-plan-plague.ts)', () => {
  it('bez tábora žádní lidé navíc', () => {
    expect(planVillagers(village(), GROUND, { seed: 3, herds: 0 })).toHaveLength(0);
  });

  it('s táborem stojí lidé kolem ohně na místě tábora, čelem k němu', () => {
    const v = village({ people: 5, seed: 11 });
    const people = planVillagers(v, GROUND, { seed: 3, herds: 0 });
    expect(people).toHaveLength(5);
    const site = campSite(
      v.dwellings.map((d) => d.position),
      11,
      GROUND.walkable,
    )!;
    for (const p of people) {
      const pose = p.pose(0, [], createVillagerPose());
      expect(Math.hypot(pose.x - site.x, pose.z - site.z)).toBeCloseTo(2.1, 6);
      // směr pohledu míří k ohni
      const toFire = Math.hypot(site.x - pose.x, site.z - pose.z);
      expect(pose.headingX * (site.x - pose.x) + pose.headingZ * (site.z - pose.z)).toBeGreaterThan(
        toFire * 0.99,
      );
    }
  });
});
