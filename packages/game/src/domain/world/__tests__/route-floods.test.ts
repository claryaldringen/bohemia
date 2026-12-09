import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../calendar';
import { FLOOD } from '../../village/rules/rules-disasters';
import { yearWeather } from '../../village/disasters/weather';
import { fordsOpenFrom } from '../../village/disasters/ford-closure';
import { legFloodWaits, routeRiverSteps, type RouteFord } from '../route-floods';
import { TRAVEL_MAP_MILLI_DAYS } from '../travel-tempo';
import { skeletonSlice } from '../skeleton/slice';

// Brody na cestě výpravy mezi mapami za povodně (plán mostů, mýta a karavan – Úloha 18).

/** Svět 106: mapou (−1, 2) teče řeka kostry mezi východem a západem. */
const WORLD = 106;
const RIVER = { x: -1, y: 2 };

/**
 * Seed počasí 1 má v roce 601 povodeň (26. 7.) – cesty k brodu v létě, bez sněhu (sníh – travel.md,
 * Martin 7. 12. 2026; povodeň roku 600 – 11. 3. – by čekala na cestu vyšlou ještě v únoru).
 */
const WEATHER = 1;
const flood = yearWeather(WEATHER, 601).flood!;
const FLOOD_DAY = dayIndexOf({ year: 601, month: flood.month, day: flood.day });

describe('routeRiverSteps – mapy cesty, kde trasa přechází řeku kostry', () => {
  it('řeka mezi východem a západem: cesta od jihu na sever ji na prostřední mapě přejde', () => {
    const slice = skeletonSlice(WORLD, RIVER)!;
    expect(slice.rivers.map((r) => r.side).sort()).toEqual(['E', 'W']);
    const north = { x: RIVER.x, y: RIVER.y + 1 };
    const south = { x: RIVER.x, y: RIVER.y - 1 };
    expect(routeRiverSteps(WORLD, south, north)).toEqual([{ step: 1, cell: RIVER }]);
    expect(routeRiverSteps(WORLD, north, south)).toEqual([{ step: 1, cell: RIVER }]);
  });

  it('domovská mapa ani cíl se nepočítají – sousední mapa brod nemá', () => {
    expect(routeRiverSteps(WORLD, RIVER, { x: RIVER.x, y: RIVER.y + 1 })).toEqual([]);
    expect(routeRiverSteps(WORLD, { x: RIVER.x, y: RIVER.y - 1 }, RIVER)).toEqual([]);
    expect(routeRiverSteps(WORLD, RIVER, RIVER)).toEqual([]);
  });

  it('cesta zpět přejde tytéž mapy (pořadí od druhého konce)', () => {
    for (const [from, to] of [
      [
        { x: -8, y: 0 },
        { x: 8, y: 0 },
      ],
      [
        { x: -1, y: -8 },
        { x: -1, y: 8 },
      ],
      [
        { x: -6, y: -6 },
        { x: 6, y: 6 },
      ],
    ] as const) {
      const cells = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
      const there = routeRiverSteps(WORLD, from, to);
      const back = routeRiverSteps(WORLD, to, from);
      expect(back.map((s) => cells - s.step).sort((a, b) => a - b)).toEqual(
        there.map((s) => s.step),
      );
      for (const s of there) expect(s.step).toBeGreaterThan(0);
      for (const s of there) expect(s.step).toBeLessThan(cells);
    }
  });
});

describe('legFloodWaits – brod v den průchodu svou mapou (plán 2026-12-05-travel-tempo – Úloha 1)', () => {
  const S = WEATHER;
  const flooded = FLOOD_DAY;
  const stand = fordsOpenFrom(S, flooded) - flooded;

  it('legFloodWaits – brod v den průchodu svou mapou, zpět pozpátku', () => {
    const stages = [2500, 5000, 5000, 2500]; // brod na mapě 1 (routeMaps)
    // tam: střed mapy 1 = D + ⌊(2500 + 2500) / 1000⌋ = D + 5; zpět: úsek 2 → D + ⌊(2500 + 5000 + 2500) / 1000⌋ = D + 10
    expect(legFloodWaits([{ step: 1, weatherSeed: S }], { stages }, flooded - 5)).toEqual([
      0,
      stand,
      0,
      0,
    ]);
    expect(legFloodWaits([{ step: 1, weatherSeed: S }], { stages }, flooded - 10, true)).toEqual([
      0,
      0,
      stand,
      0,
    ]);
    expect(legFloodWaits(undefined, { stages }, 0)).toEqual([0, 0, 0, 0]);
    expect(stand).toBe(FLOOD.standDays);
  });

  it('o den dřív u brodu suchou nohou', () => {
    const stages = [2500, 5000, 5000, 2500];
    expect(legFloodWaits([{ step: 1, weatherSeed: S }], { stages }, flooded - 6)).toEqual([
      0, 0, 0, 0,
    ]);
  });

  it('čekání a objížďka posunou den u dalšího brodu', () => {
    const stages = [2500, 5000, 5000, 2500];
    // objížďka mapy 1: střed mapy 2 = D + ⌊(2500 + 5000 + TRAVEL_MAP_MILLI_DAYS + 2500) / 1000⌋
    const at = Math.floor((10000 + TRAVEL_MAP_MILLI_DAYS) / 1000);
    const ford: RouteFord[] = [{ step: 2, weatherSeed: S }];
    expect(legFloodWaits(ford, { stages, detours: [1] }, flooded - at)).toEqual([0, 0, stand, 0]);
    expect(legFloodWaits(ford, { stages }, flooded - at)).toEqual([0, 0, 0, 0]);
    // dva brody s touž povodní: u prvního čeká celou vodu, ke druhému dojde po opadnutí
    const two: RouteFord[] = [
      { step: 2, weatherSeed: S },
      { step: 1, weatherSeed: S },
    ];
    expect(legFloodWaits(two, { stages }, flooded - 5)).toEqual([0, stand, 0, 0]);
  });
});
