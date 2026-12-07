import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../calendar';
import { WAR } from '../../war/rules-war';
import { caravanCrossingMilliDays } from '../caravans/route';
import { TRAVEL } from '../rules-travel';
import {
  TRAVEL_MAP_MILLI_DAYS,
  messengerLegDays,
  snowLeg,
  snowLegEndingAt,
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

// Sníh na cestách mezi vsemi (travel.md – Pravidla 1, sníh; Martin 7. 12. 2026: „Ano“): úsek, který
// na mapu vstoupí v zimě (prosinec až únor – jako u vojska, `isMarchWinter`), trvá ÷ `TRAVEL.snowPace`.
describe('sníh', () => {
  const JAN = dayIndexOf({ year: 501, month: 1, day: 10 }) * 1000;
  const JUL = dayIndexOf({ year: 501, month: 7, day: 10 }) * 1000;
  const FEB_END = dayIndexOf({ year: 501, month: 2, day: 28 }) * 1000;

  it('sníh je jedno číslo s vojskem', () => {
    expect(TRAVEL.snowPace).toBe(WAR.snowPace);
  });

  it('úsek vstupující na mapu v zimě trvá ÷ 0,75', () => {
    const [w] = travelWindows(JAN, snowLeg({ stages: [4000] }, JAN));
    expect(w!.exit - w!.enter).toBe(Math.round(4000 / 0.75));
    const [s] = travelWindows(JUL, snowLeg({ stages: [4000] }, JUL));
    expect(s!.exit - s!.enter).toBe(4000);
  });

  it('rozhoduje vstup na mapu – úsek začatý v únoru dojde celý sněhem, další v březnu ne', () => {
    const leg = snowLeg({ stages: [2000, 2000] }, FEB_END + 500);
    expect(leg.snow).toEqual([0]);
    const w = travelWindows(FEB_END + 500, leg);
    expect(w[0]!.exit - w[0]!.enter).toBe(Math.round(2000 / 0.75));
    expect(w[1]!.exit - w[1]!.enter).toBe(2000);
  });

  it('dny a tisíciny s kalendářem – v zimě déle, v létě beze změny', () => {
    const leg = { stages: [2582, 5164, 2582] };
    expect(travelLegMilliDays(leg, JUL)).toBe(travelLegMilliDays(leg));
    expect(travelLegDays(leg, JUL)).toBe(travelLegDays(leg));
    expect(travelLegMilliDays(leg, JAN)).toBe(
      Math.round(2582 / 0.75) + Math.round(5164 / 0.75) + Math.round(2582 / 0.75),
    );
    expect(travelLegDays(leg, JAN)).toBe(14);
    expect(travelLegDays(leg)).toBe(11);
  });

  it('objížďka i čekání – sníh podle vstupu po čekání, objetá mapa celá sněhem', () => {
    const start = dayIndexOf({ year: 501, month: 11, day: 29 }) * 1000;
    const leg = snowLeg({ stages: [1000, 1000], waitDays: [0, 3], detours: [1] }, start);
    expect(leg.snow).toEqual([1]);
    const w = travelWindows(start, leg);
    expect(w[1]!.enter).toBe(start + 1000 + 3000);
    expect(w[1]!.exit - w[1]!.enter).toBe(Math.round((1000 + TRAVEL_MAP_MILLI_DAYS) / 0.75));
    expect(w[1]!.detour).toBe(true);
    expect(w[0]!.detour).toBeUndefined();
  });

  it('noha zpět od konce – končí přesně v konci, sníh podle vstupu', () => {
    const end = JAN + 20_000;
    const leg = snowLegEndingAt({ stages: [3000, 3000] }, end);
    expect(leg.snow).toEqual([0, 1]);
    const start = end - travelLegMilliDays(leg);
    const w = travelWindows(start, leg);
    expect(w[1]!.exit).toBe(end);
    expect(snowLeg({ stages: [3000, 3000] }, start).snow).toEqual(leg.snow);
  });

  it('posel – v zimě po týchž úsecích také ÷ 0,75', () => {
    const leg = { stages: [2582, 2582] };
    expect(messengerLegDays(leg, JUL)).toBe(messengerLegDays(leg));
    expect(messengerLegDays(leg, JAN)).toBe(Math.ceil(5164 / 2 / 0.75 / 1000));
  });

  it('opakovaný výpočet nic nezdvojí – snowLeg na hotovou nohu dá totéž', () => {
    const leg = snowLeg({ stages: [3000, 3000] }, JAN);
    expect(snowLeg(leg, JAN)).toEqual(leg);
    expect(travelLegMilliDays(leg, JAN)).toBe(travelLegMilliDays(leg));
  });
});
