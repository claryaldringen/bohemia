import { describe, expect, it } from 'vitest';
import { legMaps, type TravelLegPlan, type TravelParty } from '../travel-legs';
import { TRAVEL_MAP_MILLI_DAYS } from '../travel-tempo';

// Registr cest (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo – Úloha 5): noha cesty
// po mapách s okny z téhož výpočtu jako dny cesty (`travelWindows`).

const party: TravelParty = { people: 3, carts: 1, cattle: 2, horses: 0 };

const route = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 2, y: 0 },
];

const plan: TravelLegPlan = {
  key: 'k:there',
  kind: 'market',
  back: false,
  startMilli: 10_000,
  leg: { stages: [2500, 5000, 2500] },
  party,
};

describe('legMaps', () => {
  it('legMaps – tam po mapách, zpět pozpátku', () => {
    expect(legMaps(plan, route)).toEqual([
      { cell: { x: 0, y: 0 }, enter: 10_000, exit: 12_500 },
      { cell: { x: 1, y: 0 }, enter: 12_500, exit: 17_500 },
      { cell: { x: 2, y: 0 }, enter: 17_500, exit: 20_000 },
    ]);
    expect(legMaps({ ...plan, back: true }, route).map((m) => m.cell.x)).toEqual([2, 1, 0]);
    expect(legMaps(plan, route.slice(0, 2))).toEqual([]);
  });

  it('legMaps – čekání u brodu a objížďka v oknech map', () => {
    const maps = legMaps(
      { ...plan, leg: { stages: [2500, 5000, 2500], waitDays: [0, 2, 0], detours: [1] } },
      route,
    );
    expect(maps[1]).toEqual({
      cell: { x: 1, y: 0 },
      waitFrom: 12_500,
      enter: 14_500,
      exit: 19_500 + TRAVEL_MAP_MILLI_DAYS,
      detour: true,
    });
    expect(maps[2]!.exit).toBe(22_000 + TRAVEL_MAP_MILLI_DAYS);
  });

  it('legMaps – vstupní trasu nemění', () => {
    const copy = structuredClone(route);
    legMaps({ ...plan, back: true }, route);
    expect(route).toEqual(copy);
  });
});
