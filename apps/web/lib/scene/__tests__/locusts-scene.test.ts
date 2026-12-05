import { describe, expect, it } from 'vitest';
import type { SceneFieldPart, SceneVillage } from '../../village-view';
import { fieldPartViews } from '../field-look';
import { cloudPieces, CLOUD, hensOf, hatchParts, trenchesOf, MAX_HENS } from '../locust-layout';
import { createVillagerPose } from '../villager-motion';
import { planVillagers, type VillagerGround } from '../villager-plan';

// Sarančata ve scéně (disasters.md – Sarančata, Ve scéně): vzhled dílů po škodě, rozvrh vybíjení
// líhní jen s prací `locust-hatch`, tvar mraku.

const GROUND: VillagerGround = { walkable: () => true, tree: () => null, treesIn: () => [] };
const house = (id: number, x: number, z: number) => ({
  id,
  type: 'zemnice' as const,
  position: { x, z, rotation: 0 },
  built: true,
  progress: 1,
  inhabited: true,
});
const part = (id: number, x: number, z: number, stage: SceneFieldPart['stage']): SceneFieldPart =>
  ({ id, cell: { x: id, y: 0 }, x, z, size: 16, stage }) as SceneFieldPart;

function village(extra: Partial<SceneVillage> = {}, activity?: 'locust-hatch'): SceneVillage {
  return {
    dwellings: [house(1, 0, 0), house(2, 14, 3)],
    fields: [
      {
        id: 1,
        parts: [part(1, 30, 0, 'sown'), part(2, 50, 0, 'sown'), part(3, 70, 0, 'founding')],
      },
    ],
    cemeteries: [],
    labor: {
      day: 1000,
      month: 5,
      people: { children: 0, adults: 6, elders: 0 },
      shares: activity ? [{ activity, target: { kind: 'village' }, manDays: 6 } as never] : [],
    },
    ...extra,
  };
}

describe('vzhled dílů po sarančatech (field-look)', () => {
  const field = { parts: village().fields[0]!.parts };
  const ctx = (locusts?: SceneVillage['locusts']) => ({
    dayOfYear: 230,
    village: { dwellings: village().dwellings, ...(locusts ? { locusts } : {}) },
  });

  it('bez sarančat beze změny', () => {
    const views = fieldPartViews(field, ctx());
    expect(views.every((v) => v.tint === undefined && v.weather === undefined)).toBe(true);
  });

  it('osetý díl je holý a hnědý, zakládaný díl se nemění', () => {
    const views = fieldPartViews(field, ctx({ eaten: 0.8 }));
    const sown = views.find((v) => v.part.id === 1)!;
    expect(sown.weather!.density).toBeLessThan(0.3);
    expect(sown.weather!.bare).toBeCloseTo(0.8, 6);
    expect(sown.tint![2]).toBeLessThan(sown.tint![0]);
    expect(views.find((v) => v.part.id === 3)!.weather).toBeUndefined();
  });
});

describe('vybíjení líhní (villager-plan-locusts.ts)', () => {
  it('lidé s holemi jen s prací locust-hatch, na dílech nejblíž vsi', () => {
    expect(planVillagers(village(), GROUND, { seed: 3, herds: 0 })).toHaveLength(0);
    const people = planVillagers(village({}, 'locust-hatch'), GROUND, { seed: 3, herds: 0 });
    expect(people.length).toBeGreaterThan(0);
    const parts = hatchParts(village().fields, village().dwellings);
    expect(parts.map((p) => p.id)).toEqual([1, 2]);
    for (const p of people) {
      const pose = p.pose(0, [], createVillagerPose());
      expect(parts.some((q) => Math.hypot(pose.x - q.x, pose.z - q.z) <= q.size)).toBe(true);
      expect(pose.clip).toBe('hoe');
    }
  });
});

describe('rozmístění líhní a mrak (locust-layout.ts)', () => {
  it('příkop s ohni leží u okraje dílu, ohně v řadě podél něj', () => {
    const [t] = trenchesOf([part(1, 30, 0, 'sown')]);
    expect(Math.hypot(t!.x - 30, t!.z)).toBeCloseTo(6, 6);
    expect(t!.fires.length).toBeGreaterThan(2);
  });

  it('slepice jen na dílech do 100 m od obydlí, nejvýš MAX_HENS', () => {
    const near = part(1, 30, 0, 'sown');
    const far = part(2, 500, 0, 'sown');
    expect(hensOf([far], [{ x: 0, z: 0 }])).toHaveLength(0);
    expect(hensOf([near], [{ x: 0, z: 0 }])).toHaveLength(2);
    const many = Array.from({ length: 20 }, (_, i) => part(10 + i, 20, i, 'sown'));
    expect(hensOf(many, [{ x: 0, z: 0 }])).toHaveLength(MAX_HENS);
  });

  it('mrak: stejný seed dá stejný tvar, kusy v kruhu a ve výšce', () => {
    const a = cloudPieces(42);
    expect(a).toEqual(cloudPieces(42));
    expect(a).toHaveLength(CLOUD.pieces);
    for (const p of a) {
      expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(CLOUD.radiusM);
      expect(p.y).toBeGreaterThanOrEqual(CLOUD.lowM);
    }
  });
});
