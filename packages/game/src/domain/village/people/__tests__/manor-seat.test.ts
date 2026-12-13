import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { keepManor, villageManor, villageManorId } from '../manor';
import { villageSeat, villageSeatId } from '../seat';
import type { Dwelling, Position, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Sídlo vsi (manor.md – Jeden dvorec): dvorec, bez něj dům vojvody.

const DAY = dayIndexOf({ year: 600, month: 10, day: 1 });
const HOME: Position = { x: -100, z: -20, rotation: 0 };

function village(): VillageState {
  return withBuiltFirstDwelling(
    foundVillage({ seed: 3, day: DAY, dwellingPosition: HOME, lord: {} }),
  );
}

function addDwelling(state: VillageState, builtDay: number, extra: Partial<Dwelling> = {}): number {
  const id = state.nextId++;
  state.dwellings.push({
    id,
    type: 'polozemnice',
    builtDay,
    condition: 1,
    position: { x: 40, z: 40, rotation: 0 },
    ...extra,
  });
  return id;
}

describe('sídlo vsi', () => {
  it('dokud dvorec stojí, sídlem je dvorec', () => {
    const s = village();
    expect(villageSeatId(s)).toBe(villageManorId(s));
    expect(villageSeat(s)).toBe(villageManor(s));
  });
  it('ves bez dvorce – sídlem je dům vojvody; bez vojvody null', () => {
    const s = village();
    const house = addDwelling(s, DAY - 10);
    for (const p of s.people) p.dwellingId = house;
    s.dwellings = s.dwellings.filter((d) => d.id !== 1);
    keepManor(s);
    expect(villageSeatId(s)).toBe(house);
    expect(villageSeat(s)?.id).toBe(house);
    s.dynasty = { ...s.dynasty!, lordId: null };
    expect(villageSeatId(s)).toBeNull();
  });
  it('ves bez rodu bez dvorce – null', () => {
    const s = withBuiltFirstDwelling(foundVillage({ seed: 3, day: DAY, dwellingPosition: HOME }));
    s.dwellings = s.dwellings.filter((d) => d.id !== 1);
    keepManor(s);
    expect(villageSeatId(s)).toBeNull();
  });
});
