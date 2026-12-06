import { describe, expect, it } from 'vitest';
import { dayIndexOf, type Road, type VillageState } from '@bohemia/game';
import { roadTolls } from '../village-view-roads';

// Mýto u cesty (patrols.md – Rozhraní hlídky; Martin 6. 12. 2026: „Ty mýtné statistiky patří
// k cestě, ne k hlídce.“): letošní mýto míst hlídek na mapě vsi se přičte nejbližšímu úseku cesty.

const DAY = dayIndexOf({ year: 600, month: 6, day: 1 });
const CELL = { x: 3, y: 1 };

const road = (id: number, z: number, abandoned = false): Road =>
  ({
    id,
    points: [
      { x: 0, z },
      { x: 200, z },
    ],
    ...(abandoned ? { abandoned: true } : {}),
  }) as Road;

const place = (x: number, z: number, coins: number, cell = CELL) => ({
  cell,
  x,
  z,
  coins,
  paid: coins > 0 ? 1 : 0,
  turned: coins > 0 ? 0 : 1,
});

function state(
  places: ReturnType<typeof place>[],
  year = 600,
): Pick<VillageState, 'toll' | 'roads'> {
  return {
    toll: { year, coins: 0, paid: 0, turned: 0, places },
    roads: { roads: [road(1, 100), road(2, 160), road(3, 40, true)] } as VillageState['roads'],
  };
}

describe('roadTolls', () => {
  it('místa hlídek na mapě vsi se sečtou po nejbližším úseku cesty', () => {
    const tolls = roadTolls(
      state([place(50, 102, 4), place(120, 98, 3), place(80, 158, 0)]),
      DAY,
      CELL,
    );
    expect(tolls.get(1)).toEqual({ coins: 7, paid: 2, turned: 0 });
    expect(tolls.get(2)).toEqual({ coins: 0, paid: 0, turned: 1 });
  });

  it('místo daleko od cest, u opuštěného kusu, na jiné mapě nebo z jiného roku se nepočítá', () => {
    expect(roadTolls(state([place(50, 130, 4)]), DAY, CELL).size).toBe(0);
    expect(roadTolls(state([place(50, 40, 4)]), DAY, CELL).size).toBe(0);
    expect(roadTolls(state([place(50, 100, 4, { x: 0, y: 0 })]), DAY, CELL).size).toBe(0);
    expect(roadTolls(state([place(50, 100, 4)], 599), DAY, CELL).size).toBe(0);
    expect(roadTolls(state([place(50, 100, 4)]), DAY, null).size).toBe(0);
  });
});
