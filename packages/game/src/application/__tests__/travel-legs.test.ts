import { describe, expect, it } from 'vitest';
import type { TravelLegPlan } from '../../domain/world/travel-legs';
import { legOnCellAt, recordTravelLegs, travelLegRecord } from '../travel-legs';
import { InMemoryTravel } from './in-memory-travel';

// Registr cest (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo – Úloha 5): nohy cest
// po mapách mezi sídly – zápis podle klíče jednou, mapa a okno pro scénu.

const party = { people: 2, carts: 1, cattle: 0, horses: 0 };

const there: TravelLegPlan = {
  key: 'market:h:1:there',
  kind: 'market',
  back: false,
  startMilli: 10_000,
  leg: { stages: [2500, 5000, 2500], waitDays: [0, 1, 0] },
  party,
  expeditionId: 1,
};
const back: TravelLegPlan = { ...there, key: 'market:h:1:back', back: true, startMilli: 30_000 };

const from = { x: 0, y: 0 };
const to = { x: 2, y: 0 };

describe('recordTravelLegs', () => {
  it('zapíše nohy s mapami po routeMaps – tam od domova, zpět od cíle', async () => {
    const travel = new InMemoryTravel();
    await recordTravelLegs({ travel }, { homeVillageId: 'h', from, to, plans: [there, back] });
    const t = travel.legs.get(there.key)!;
    expect(t).toMatchObject({ kind: 'market', homeVillageId: 'h', expeditionId: 1, party });
    expect(t.maps.map((m) => m.cell.x)).toEqual([0, 1, 2]);
    expect(t.maps[1]).toEqual({
      cell: { x: 1, y: 0 },
      waitFrom: 12_500,
      enter: 13_500,
      exit: 18_500,
    });
    expect(travel.legs.get(back.key)!.maps.map((m) => m.cell.x)).toEqual([2, 1, 0]);
  });

  it('bez registru nic, nesedí-li mapy, noha se nezapíše', async () => {
    await expect(
      recordTravelLegs({}, { homeVillageId: 'h', from, to, plans: [there] }),
    ).resolves.toBeUndefined();
    const travel = new InMemoryTravel();
    await recordTravelLegs(
      { travel },
      { homeVillageId: 'h', from, to: { x: 1, y: 0 }, plans: [there] },
    );
    expect(travel.legs.size).toBe(0);
  });

  it('record je idempotentní podle klíče', async () => {
    const travel = new InMemoryTravel();
    await recordTravelLegs({ travel }, { homeVillageId: 'h', from, to, plans: [there] });
    await recordTravelLegs(
      { travel },
      { homeVillageId: 'h', from, to, plans: [{ ...there, startMilli: 50_000 }] },
    );
    expect(travel.legs.get(there.key)!.maps[0]!.enter).toBe(10_000);
  });
});

describe('legOnCellAt – okno mapy pro scénu', () => {
  const record = travelLegRecord('h', there, [from, { x: 1, y: 0 }, to])!;

  it('noha je na mapě od čekání do odchodu, konec okna už ne', () => {
    const mid = { x: 1, y: 0 };
    expect(legOnCellAt(record, mid, 12_499)).toBe(false);
    expect(legOnCellAt(record, mid, 12_500)).toBe(true); // čeká na kraji mapy
    expect(legOnCellAt(record, mid, 18_499)).toBe(true);
    expect(legOnCellAt(record, mid, 18_500)).toBe(false);
    expect(legOnCellAt(record, from, 10_000)).toBe(true);
    expect(legOnCellAt(record, { x: 5, y: 5 }, 11_000)).toBe(false);
  });
});
