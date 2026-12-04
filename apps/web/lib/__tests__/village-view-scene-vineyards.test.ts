import { describe, expect, it } from 'vitest';
import { dayIndexOf, type Landscape, type VillageState, type VineyardSquare } from '@bohemia/game';
import { sceneVineyardSquare, sceneVineyards } from '../village-view-scene-vineyards';

const landscape = { size: 128, cellSizeM: 15 } as unknown as Landscape;
const planted = (year: number): VineyardSquare => ({
  cell: { x: 60, y: 61 },
  areaM2: 225,
  distanceM: 40,
  plantingCost: 10,
  plantingDone: 10,
  plantedDay: dayIndexOf({ year, month: 4, day: 20 }),
  sunny: true,
});
const at = (year: number, month: number): number => dayIndexOf({ year, month, day: 15 });

describe('vinice ve scéně', () => {
  it('rok 1–2 mladé keře, 3. rok v září hrozny, před 1. 9. dospělé', () => {
    const square = planted(900);
    expect(sceneVineyardSquare(landscape, square, at(900, 9), false).stage).toBe('young');
    expect(sceneVineyardSquare(landscape, square, at(901, 9), false).stage).toBe('young');
    expect(sceneVineyardSquare(landscape, square, at(902, 8), false).stage).toBe('adult');
    expect(sceneVineyardSquare(landscape, square, at(902, 9), false).stage).toBe('grapes');
    expect(sceneVineyardSquare(landscape, square, at(902, 9), true).stage).toBe('adult');
    expect(sceneVineyardSquare(landscape, square, at(902, 11), false).stage).toBe('adult');
  });

  it('výsadba po průběhu, svah ke slunci se přenese, střed políčka krajiny', () => {
    const square: VineyardSquare = { ...planted(900), plantedDay: null, plantingDone: 5 };
    const scene = sceneVineyardSquare(landscape, square, at(900, 4), false);
    expect(scene).toMatchObject({ planting: 0.5, sunny: true, size: 15 });
    expect(scene.x).toBe(-960 + 60.5 * 15);
  });

  it('opuštěná vinice hrozny nemá; bez vinic prázdný seznam; vinobraní hotové podle práce', () => {
    const vineyard = { id: 1, squares: [planted(900)] };
    const state = (extra: object): VillageState =>
      ({ vineyards: [{ ...vineyard, ...extra }] }) as unknown as VillageState;
    const day = at(905, 10);
    expect(sceneVineyards(state({}), landscape, day)[0]!.squares[0]!.stage).toBe('grapes');
    expect(sceneVineyards(state({ disusedDay: 5 }), landscape, day)[0]!.squares[0]!.stage).toBe(
      'adult',
    );
    expect(sceneVineyards({} as VillageState, landscape, day)).toEqual([]);
    const done = {
      ...state({}),
      vineyardWork: { task: 'vintage', required: 10, done: 10, yieldL: 100 },
    } as unknown as VillageState;
    expect(sceneVineyards(done, landscape, day)[0]!.squares[0]!.stage).toBe('adult');
  });
});
