import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../calendar';
import { FLOOD } from '../../village/rules/rules-disasters';
import { yearWeather } from '../../village/disasters/weather';
import { floodWaitDays, routeRiverSteps, tripFloodWaits, type RouteFord } from '../route-floods';
import { skeletonSlice } from '../skeleton/slice';

// Brody na cestě výpravy mezi mapami za povodně (plán mostů, mýta a karavan – Úloha 18).

/** Svět 106: mapou (−1, 0) teče řeka kostry od východu na západ. */
const WORLD = 106;
const RIVER = { x: -1, y: 0 };

/** Seed počasí 1 má v roce 600 povodeň (11. 3.). */
const WEATHER = 1;
const flood = yearWeather(WEATHER, 600).flood!;
const FLOOD_DAY = dayIndexOf({ year: 600, month: flood.month, day: flood.day });

describe('routeRiverSteps – mapy cesty, kde trasa přechází řeku kostry', () => {
  it('řeka od východu na západ: cesta od jihu na sever ji na prostřední mapě přejde', () => {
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

describe('floodWaitDays – čekání u zatopeného brodu', () => {
  const ford: RouteFord[] = [{ step: 1, weatherSeed: WEATHER }];

  it('výprava přijde k brodu v den povodně – čeká, než voda opadne', () => {
    // 2 mapy, 1 den cesty: brod první mapy hned v den odjezdu
    expect(floodWaitDays(ford, 2, FLOOD_DAY, 1)).toBe(FLOOD.standDays);
    expect(floodWaitDays(ford, 2, FLOOD_DAY + 1, 1)).toBe(FLOOD.standDays - 1);
    expect(floodWaitDays(ford, 2, FLOOD_DAY + FLOOD.standDays, 1)).toBe(0);
    expect(floodWaitDays(ford, 2, FLOOD_DAY - 1, 1)).toBe(0);
  });

  it('den u brodu podle polohy mapy na cestě (uprostřed mapy, dny rovnoměrně)', () => {
    // zásilka: 3 mapy za 6 dní – brod 2. mapy ve 3. dni, cestou zpět (k = 1) v 1. dni
    const second: RouteFord[] = [{ step: 2, weatherSeed: WEATHER }];
    expect(floodWaitDays(second, 3, FLOOD_DAY - 3, 6)).toBe(FLOOD.standDays);
    expect(floodWaitDays(second, 3, FLOOD_DAY - 4, 6)).toBe(0);
    expect(floodWaitDays(second, 3, FLOOD_DAY - 1, 6, true)).toBe(FLOOD.standDays);
  });

  it('čekání u prvního brodu posune den u dalšího', () => {
    // dvě mapy s touž povodní: první čeká celou vodu, ke druhé dojde po opadnutí
    const two: RouteFord[] = [
      { step: 2, weatherSeed: WEATHER },
      { step: 1, weatherSeed: WEATHER },
    ];
    expect(floodWaitDays(two, 3, FLOOD_DAY, 2)).toBe(FLOOD.standDays);
  });

  it('bez brodů, na sousední mapu a bez povodně – nic', () => {
    expect(floodWaitDays([], 5, FLOOD_DAY, 4)).toBe(0);
    expect(floodWaitDays(ford, 1, FLOOD_DAY, 0)).toBe(0);
    expect(
      tripFloodWaits(undefined, 3, {
        departDay: FLOOD_DAY,
        thereDays: 2,
        stayDays: 1,
        backDays: 2,
      }),
    ).toEqual({ there: 0, back: 0 });
  });

  it('tam i zpět: cesta zpět začíná den po pobytu i s čekáním tam', () => {
    expect(
      tripFloodWaits(ford, 2, { departDay: FLOOD_DAY, thereDays: 1, stayDays: 1, backDays: 1 }),
    ).toEqual({ there: FLOOD.standDays, back: 0 });
    // tam suchou nohou, zpět v den povodně
    expect(
      tripFloodWaits(ford, 2, { departDay: FLOOD_DAY - 3, thereDays: 1, stayDays: 2, backDays: 1 }),
    ).toEqual({ there: 0, back: FLOOD.standDays });
  });
});
