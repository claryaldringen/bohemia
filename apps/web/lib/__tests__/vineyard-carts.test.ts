import { describe, expect, it } from 'vitest';
import { CARTS, dayIndexOf, foundVillage, squareCenter, type VillageState } from '@bohemia/game';
import { sceneCarts } from '../village-view-crafts';
import { makeLandscapeForTests, withBuiltFirstDwelling } from './departure-fixtures';

// Hrozny vozem (wine.md – Převoz; plán vína, Úloha 11): vůz, který dnes sváží hrozny, veze koše
// jako u jablek a jede na kraj vinice k vysazenému čtverci.

const landscape = makeLandscapeForTests();
const DAY = dayIndexOf({ year: 600, month: 9, day: 20 });

function village(): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.pens = [
    {
      id: 900,
      cell: { x: 8, y: 9 },
      x: -22.5,
      z: -7.5,
      builtDay: DAY - 800,
      team: { readyDay: DAY - 10 },
      training: null,
    },
  ];
  s.carts = [{ id: 1, kind: 'two-wheel', builtDay: DAY - 10 }];
  s.vineyards = [
    {
      id: 7,
      squares: [
        {
          cell: { x: 20, y: 16 },
          areaM2: 225,
          distanceM: 60,
          plantingCost: 4,
          plantingDone: 4,
          plantedDay: DAY - 4000,
        },
        // ještě se sází – vůz k ní nejede
        {
          cell: { x: 21, y: 16 },
          areaM2: 225,
          distanceM: 60,
          plantingCost: 4,
          plantingDone: 0,
          plantedDay: null,
        },
      ],
    },
  ];
  s.labor = {
    day: DAY,
    shares: [{ activity: 'haul', target: { kind: 'vineyard', id: 7 }, manDays: 1, carts: 1 }],
  };
  return s;
}

describe('hrozny vozem ve scéně', () => {
  it('vůz veze koše a jede na kraj vinice k vysazenému čtverci', () => {
    const [cart] = sceneCarts(village(), DAY, landscape, []);
    expect(cart!.job).toMatchObject({
      activity: 'haul',
      target: { kind: 'vineyard', id: 7 },
      load: 'apples',
    });
    const at = squareCenter(landscape, undefined, { x: 20, y: 16 });
    expect(cart!.goal).toEqual({ anyOf: [{ x: at.x, z: at.z }], reachM: CARTS.reachM });
  });
});
