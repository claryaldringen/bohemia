import { describe, expect, it } from 'vitest';
import { caravanCrossingMilliDays } from '../caravans/route';
import { TRAVEL } from '../rules-travel';
import {
  TRAVEL_MAP_MILLI_DAYS,
  messengerLegDays,
  travelLegDays,
  travelLegMilliDays,
  travelStages,
  travelWindows,
  typicalTravelDays,
  villageCrossingMilliDays,
} from '../travel-tempo';

// Čas cesty po mapách (travel.md – Pravidla 1; plán 2026-12-05-travel-tempo – Úloha 1, Návrh
// Clauda 1–3): přejezd mapy z faktů, úseky domov – mapy mezi – cíl, dny nahoru a okna map.

describe('travelStages', () => {
  it('travelStages – domov a cíl polovinou, mapy mezi celé', () => {
    expect(travelStages([5000, 4000, 6000])).toEqual([2500, 4000, 3000]);
    expect(travelStages([5000, 3001])).toEqual([2500, 1501]);
    expect(travelStages([5000])).toEqual([2500]);
    expect(travelStages([])).toEqual([]);
  });

  it('travelStages – nejméně tisícina', () => expect(travelStages([1, 1])).toEqual([1, 1]));
});

describe('travelLegDays', () => {
  it('travelLegDays – nahoru na celé dny, čekání a objížďka', () => {
    expect(travelLegDays({ stages: [2500, 1500] })).toBe(4);
    expect(travelLegDays({ stages: [2500, 1501] })).toBe(5);
    expect(travelLegDays({ stages: [1] })).toBe(1);
    expect(travelLegDays({ stages: [2500, 1500], waitDays: [0, 2] })).toBe(6);
    expect(travelLegDays({ stages: [2500, 4000, 2500], detours: [1] })).toBe(
      Math.ceil((9000 + TRAVEL_MAP_MILLI_DAYS) / 1000),
    );
  });

  it('prázdná noha je aspoň den', () => {
    expect(travelLegMilliDays({ stages: [] })).toBe(0);
    expect(travelLegDays({ stages: [] })).toBe(1);
  });
});

describe('messengerLegDays', () => {
  it('posel běží – tisíciny výpravy ÷ TRAVEL.messengerSpeedup nahoru na celé dny, nejméně 1', () => {
    expect(TRAVEL.messengerSpeedup).toBe(2);
    // výprava k sousední mapě 5,168 dne (6 dní) – posel 2,584 dne → 3 dny
    expect(messengerLegDays({ stages: [2584, 2584] })).toBe(3);
    // výprava 4,2 dne (5 dní) – posel 2,1 dne → 3 dny (celé dny, ne 2,5)
    expect(messengerLegDays({ stages: [2100, 2100] })).toBe(3);
    // výprava 4 dny – posel přesně 2
    expect(messengerLegDays({ stages: [2500, 1500] })).toBe(2);
    expect(messengerLegDays({ stages: [1] })).toBe(1);
    expect(messengerLegDays({ stages: [] })).toBe(1);
  });
});

describe('travelWindows', () => {
  it('okna s čekáním a objížďkou navazují', () => {
    const leg = { stages: [2500, 4000, 1500], waitDays: [0, 0, 2], detours: [1] };
    const w = travelWindows(7000, leg);
    expect(w[0]).toEqual({ enter: 7000, exit: 9500 });
    expect(w[1]).toEqual({ enter: 9500, exit: 13500 + TRAVEL_MAP_MILLI_DAYS, detour: true });
    expect(w[2]).toEqual({
      waitFrom: w[1]!.exit,
      enter: w[1]!.exit + 2000,
      exit: w[1]!.exit + 3500,
    });
    expect(w[2]!.exit).toBe(7000 + travelLegMilliDays(leg));
  });
});

describe('villageCrossingMilliDays', () => {
  it('villageCrossingMilliDays – bez faktů typická mapa, jinak jako karavana', () => {
    expect(villageCrossingMilliDays(null)).toBe(TRAVEL_MAP_MILLI_DAYS);
    expect(villageCrossingMilliDays(undefined)).toBe(TRAVEL_MAP_MILLI_DAYS);
    expect(villageCrossingMilliDays({ milliDays: 1000 })).toBe(TRAVEL_MAP_MILLI_DAYS);
    for (const f of [
      { milliDays: 800, trailM: 2000 },
      { milliDays: 1300, trailM: 3100 },
    ]) {
      expect(villageCrossingMilliDays(f)).toBe(caravanCrossingMilliDays(f.trailM, f.milliDays));
    }
  });
});

describe('typicalTravelDays', () => {
  it('typicalTravelDays – typické mapy nahoru na celé dny, 0 map = 0', () => {
    expect(typicalTravelDays(0)).toBe(0);
    expect(typicalTravelDays(1)).toBe(Math.ceil(TRAVEL_MAP_MILLI_DAYS / 1000));
    expect(typicalTravelDays(3)).toBe(Math.ceil((3 * TRAVEL_MAP_MILLI_DAYS) / 1000));
    expect(typicalTravelDays(3)).toBeGreaterThan(typicalTravelDays(2));
  });
});
