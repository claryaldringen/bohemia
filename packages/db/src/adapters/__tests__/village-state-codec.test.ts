import { readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { advanceVillage, dayIndexOf, foundVillage, type VillageState } from '@bohemia/game';
import { LAND, decodeVillageState, encodeVillageState } from '../village-state-codec';

const DAY = dayIndexOf({ year: 503, month: 4, day: 12 });

const village = (): VillageState =>
  foundVillage({
    seed: 7,
    day: DAY,
    dwellingPosition: { x: -50.25, z: 12.125, rotation: 0.3 },
    firstField: {
      outline: [
        [0, 0],
        [40, 0],
        [40, 40],
      ],
      parts: Array.from({ length: 12 }, (_, i) => ({
        areaM2: 133.333333,
        distanceM: 40 + i * 3.7,
        naturalFertility: 61,
        surface: 'meadow' as const,
        obstacleCost: 0,
        cell: { x: 60 + i, y: 64 },
      })),
    },
  });

const roundTrip = (state: VillageState): VillageState => {
  const encoded = encodeVillageState(state);
  return decodeVillageState(encoded.day, encoded.land());
};

/** Libovolný objekt jako stav – kodek tvar stavu nezná, jen klíče země. */
const asState = (value: Record<string, unknown>): VillageState => value as unknown as VillageState;

const landJson = (state: VillageState): Record<string, unknown> =>
  JSON.parse(zstdDecompressSync(encodeVillageState(state).land()).toString('utf8')) as Record<
    string,
    unknown
  >;

describe('kodek stavu vsi', () => {
  it('vrátí tentýž JSON včetně pořadí klíčů – i rozdělených `roads`', () => {
    const state = asState({
      zeta: 1,
      parts: [{ id: 2, cell: { x: 1, y: 2 } }],
      alpha: { b: 1, a: 2 },
      roads: { wear: [3], earthworks: [{ x: 1 }], labor: { m: 1 }, roads: [], nextId: 4 },
      clearedObstacles: ['a', 'b'],
      lastDay: 9,
      nil: null,
    });
    const back = roundTrip(state);
    expect(JSON.stringify(back)).toBe(JSON.stringify(state));
    expect(Object.keys(back)).toEqual(Object.keys(state));
    expect(Object.keys(back.roads as object)).toEqual([
      'wear',
      'earthworks',
      'labor',
      'roads',
      'nextId',
    ]);
  });

  it('čluny, mola a rozdělaný člun tesaře jdou kodekem beze změny (boats.md)', () => {
    const state = village();
    state.boats = [{ id: 1, builtDay: 10 }];
    state.piers = [
      { id: 1, position: { x: 3.5, z: -8.25, rotation: 1.1 }, builtDay: 9 },
      { id: 2, position: { x: 4, z: 2, rotation: 0 }, builtDay: 12, disusedDay: 40 },
    ];
    state.crafts = {
      ...state.crafts,
      workshops: [{ craft: 'carpenter', boat: { startedDay: 11, doneManDays: 7.5 } }],
    } as unknown as VillageState['crafts'];
    const back = roundTrip(state);
    expect(JSON.stringify(back)).toBe(JSON.stringify(state));
    expect(back.boats).toEqual(state.boats);
    expect(back.piers).toEqual(state.piers);
  });

  it('mosty a rozestavěný most jdou kodekem beze změny (bridges.md)', () => {
    const state = village();
    state.bridges = [
      {
        id: 1,
        kind: 'wood',
        ends: [
          [3.5, -8.25],
          [3.5, 21.75],
        ],
        builtDay: 40,
        wear: { condition: 0.8, abandonedDay: 40 },
      },
      {
        id: 2,
        kind: 'stone',
        ends: [
          [10, 0],
          [10, 12],
        ],
        builtDay: 400,
        goneDay: 900,
        gone: 'flood',
      },
    ];
    state.constructions = [
      {
        id: 7,
        kind: 'bridge',
        startedDay: 50,
        cost: 240,
        done: 16,
        bridge: {
          kind: 'wood',
          ends: [
            [0, 0],
            [0, 30],
          ],
        },
      } as unknown as VillageState['constructions'][number],
    ];
    const back = roundTrip(state);
    expect(JSON.stringify(back)).toBe(JSON.stringify(state));
    expect(back.bridges).toEqual(state.bridges);
    expect(back.constructions).toEqual(state.constructions);
  });

  it('vinice, práce ve vinici a víno jdou kodekem beze změny (wine.md)', () => {
    const state = village();
    state.vineyards = [
      {
        id: 1,
        squares: [
          {
            cell: { x: 61, y: 64 },
            areaM2: 133.5,
            distanceM: 40.25,
            plantingCost: 2.67,
            plantingDone: 2.67,
            plantedDay: 12,
            sunny: true,
          },
          {
            cell: { x: 62, y: 64 },
            areaM2: 133.5,
            distanceM: 44,
            plantingCost: 2.67,
            plantingDone: 0,
            plantedDay: null,
          },
        ],
        disusedDay: 99,
      },
    ];
    state.vineyardWork = { task: 'vintage', required: 15.5, done: 3.25, yieldL: 120 };
    state.wineL = 87.5;
    const back = roundTrip(state);
    expect(JSON.stringify(back)).toBe(JSON.stringify(state));
    expect(back.vineyards).toEqual(state.vineyards);
    expect(back.vineyardWork).toEqual(state.vineyardWork);
    expect(back.wineL).toBe(87.5);
  });

  it('zlato, kapacita šperkaře a vyrýžované gramy jdou kodekem beze změny (gold.md)', () => {
    const state = village();
    state.gold = 12.75;
    state.jewelleryG = 20;
    state.goldPanned = [12.5, 0, 1500];
    const back = roundTrip(state);
    expect(JSON.stringify(back)).toBe(JSON.stringify(state));
    expect(back).toMatchObject({ gold: 12.75, jewelleryG: 20, goldPanned: [12.5, 0, 1500] });
  });

  it('kurz cen `coinKg` trhu a zpráv o trzích jde kodekem beze změny (gold.md – Mince 2,4 g, bod 3)', () => {
    const state = village();
    state.market = {
      prices: { swords: 25 },
      coinKg: 90,
      level: 2,
      visitors: [],
      nextOrder: 1,
      arrivals: [],
    };
    state.news = [
      {
        villageId: 'm',
        name: 'Lhota',
        report: { day: DAY, people: 10, houses: 2, crafts: [], traders: [] },
        prices: { swords: 22 },
        coinKg: 90,
      },
    ];
    const back = roundTrip(state);
    expect(JSON.stringify(back)).toBe(JSON.stringify(state));
    expect(back.market?.coinKg).toBe(90);
    expect(back.news?.[0]?.coinKg).toBe(90);
  });

  it('nákazy, zavřená ves a sarančata jdou kodekem beze změny (plán 2026-12-04-plagues.md)', () => {
    const state = village();
    state.contagion = { seed: 123_456_789, x: -3, y: 7 };
    state.cattlePlague = {
      from: DAY - 5,
      until: DAY + 55,
      infectDay: { 1: DAY + 3, 4: DAY + 20 },
      sick: [{ penId: 1, since: DAY + 3, cows: 6.5, oxen: 2 }],
      dead: { cows: 1.25, oxen: 1 },
    };
    state.plague = {
      since: DAY - 2,
      source: 'market',
      fromName: 'Lhota',
      sick: { 3: DAY + 12 },
      done: [1],
      dead: 2,
    };
    state.plagueNews = [{ villageId: 'v-2', name: 'Lipnice', cells: 2, since: DAY - 10 }];
    state.closed = { since: DAY - 1, by: 'steward' };
    state.locusts = {
      firstYear: 502,
      landedDay: null,
      share: 0.4,
      hatch: { year: 503, need: 12, done: 3.5, left: 0.3 },
    };
    const [first] = state.people;
    first!.plagueUntil = DAY + 12;
    first!.plagueDeathDay = DAY + 9;
    first!.away = { kind: 'quarantine', untilDay: DAY + 30 };
    state.disasters = {
      losses: { year: 503, locusts: { 2: 0.8 } },
      override: { cattlePlague: { [DAY]: true }, plague: { [DAY]: 3 }, locusts: { [DAY]: true } },
    };
    const back = roundTrip(state);
    expect(JSON.stringify(back)).toBe(JSON.stringify(state));
    expect(back).toMatchObject({
      contagion: state.contagion,
      cattlePlague: state.cattlePlague,
      plague: state.plague,
      plagueNews: state.plagueNews,
      closed: state.closed,
      locusts: state.locusts,
      disasters: state.disasters,
    });
    expect(back.people[0]).toMatchObject({ plagueUntil: DAY + 12, plagueDeathDay: DAY + 9 });
  });

  it('zem nese jen klíče země a vyjmenované podklíče – i o dvě úrovně níž', () => {
    const state = asState({
      parts: [1],
      felledTrees: [2],
      roads: { wear: [3], earthworks: [4] },
      wildlife: { deer: 1, damage: { risk: [5], parts: { 7: { kg: 1 } } } },
      lastDay: 9,
    });
    expect(landJson(state)).toEqual({
      parts: [1],
      felledTrees: [2],
      roads: { earthworks: [4] },
      wildlife: { damage: { risk: [5] } },
    });
    expect(JSON.stringify(roundTrip(state))).toBe(JSON.stringify(state));
    expect(LAND).not.toHaveProperty('lastDay');
    expect(LAND.roads).not.toHaveProperty('wear');
  });

  it('klíče s undefined vynechá jako JSON.stringify; `roads` jiného tvaru jde do dne celé', () => {
    const state = asState({ a: undefined, parts: undefined, roads: [1, 2], b: 2 });
    const back = roundTrip(state);
    expect(JSON.stringify(back)).toBe(JSON.stringify(state));
    expect(Object.keys(back)).toEqual(['roads', 'b']);
    expect(roundTrip(asState({ roads: null, lastDay: 1 }))).toEqual({ roads: null, lastDay: 1 });
  });

  it('otrok (`slave: true` – markets.md, plán 5) projde kodekem beze změny jako jiná část stavu', () => {
    const state = village();
    const [first, second] = state.people;
    first!.slave = true;
    second!.slave = true;
    second!.faith = 'christian';
    const back = roundTrip(state);
    expect(JSON.stringify(back)).toBe(JSON.stringify(state));
    expect(back.people.filter((p) => p.slave === true)).toHaveLength(2);
  });

  it('otisk země se nezmění, když se změní jen den, a změní se se zemí', () => {
    const state = village();
    const next = advanceVillage(state, DAY + 3, null);
    const hash = (s: VillageState): string => encodeVillageState(s).landHash;
    expect(hash({ ...state, lastDay: state.lastDay + 1, storesKg: 1 })).toBe(hash(state));
    expect(hash({ ...state, parts: state.parts.slice(1) })).not.toBe(hash(state));
    expect(JSON.stringify(roundTrip(next))).toBe(JSON.stringify(next));
  });

  it('chybějící zem nebo neznámý formát je chyba, ne jiný stav', () => {
    const encoded = encodeVillageState(village());
    expect(() => decodeVillageState(encoded.day, null)).toThrow(/chybí klíč parts/);
    expect(() => decodeVillageState(encoded.land(), encoded.land())).toThrow(/formát/);
  });

  // Stavy všech vsí z vývojové databáze (jen čtení): psql -Atc "select state from village" > soubor;
  // VILLAGE_STATES_FILE=soubor npx vitest run village-state-codec
  const file = process.env.VILLAGE_STATES_FILE;
  it.runIf(file)('round-trip bajt po bajtu na stavech všech vsí ze souboru', () => {
    const lines = readFileSync(file!, 'utf8').split('\n').filter(Boolean);
    for (const line of lines) {
      const state = JSON.parse(line) as VillageState;
      expect(JSON.stringify(roundTrip(state))).toBe(JSON.stringify(state));
    }
    expect(lines.length).toBeGreaterThan(0);
  });
});
