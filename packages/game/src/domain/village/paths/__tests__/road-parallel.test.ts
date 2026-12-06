import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { absorbParallelRoads, mergeParallelRoads } from '../roads-tidy';
import type { Road, RoadGrade, VillageRoads } from '../../types';

// Souběžné pevné cesty (roads.md – Úseky a rozcestí; paths.md – Zdvojená vozová cesta): dostavěná
// vozová cesta vyřízne kusy slabších cest souběžné s ní (`absorbParallelRoads`). Měsíční úklid sítě
// (copánky, díry, pahýly) se do 5. 12. 2026 testoval tady – cesty dnes vznikají se stavbami
// (building-paths.md – Pravidla 1 a 2).

const Y1 = dayIndexOf({ year: 600, month: 11, day: 1 });
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function road(
  id: number,
  points: [number, number][],
  bornDay = Y1 - 10 * 365,
  grade: RoadGrade = 'trodden',
): Road {
  return {
    id,
    points: points.map(([x, z]) => ({ x, z })),
    bornDay,
    grade,
    traffic: [4, 4],
    spots: [],
    ground: { wet: [], fords: [] },
  };
}

const wagon = (id: number, points: [number, number][], bornDay: number): Road =>
  road(id, points, bornDay, 'wagon');

/** Starší vozová (0, 0)–(100, 0) a mladší 8 m vedle ní z (-20, 30) do (120, 30). */
const doubled = (): Road[] => [
  wagon(
    1,
    [
      [0, 0],
      [100, 0],
    ],
    Y1 - 2000,
  ),
  wagon(
    2,
    [
      [-20, 30],
      [0, 8],
      [100, 8],
      [120, 30],
    ],
    Y1 - 365,
  ),
];

const roadsOf = (list: Road[]): VillageRoads => ({
  nextId: 3,
  roads: list,
  trees: [],
  labor: { from: 0, days: 0, shares: [] },
});

describe('zdvojená vozová cesta (paths.md – Zdvojená vozová cesta, Martin 26. 10. 2026)', () => {
  it('rozestavěná vozová není partner – hotová mladší vozová se kvůli ní nevyřízne', () => {
    const roads = roadsOf(doubled());
    const before = json(roads.roads);
    // starší (silnější) vozová se ještě staví – vůz po ní nejezdí
    const building = [{ roadIds: [1] }] as unknown as Parameters<typeof mergeParallelRoads>[1];
    expect(mergeParallelRoads(roads, building)).toBe(false);
    expect(roads.roads).toEqual(before);
    // hotová starší – souběžný kus mladší se vyřízne
    expect(mergeParallelRoads(roads, [])).toBe(true);
  });

  it('po dostavění vozové (`absorbParallelRoads`) není co slučovat – znovu nic nezmění', () => {
    const roads = roadsOf(doubled());
    absorbParallelRoads(roads, []);
    const once = json(roads.roads);
    // starší vozová zůstala celá, z mladší zmizel souběžný kus
    expect(once.find((r) => r.id === 1)!.points).toEqual(doubled()[0]!.points);
    expect(mergeParallelRoads(roads, [])).toBe(false);
    absorbParallelRoads(roads, []);
    expect(roads.roads).toEqual(once);
  });
});
