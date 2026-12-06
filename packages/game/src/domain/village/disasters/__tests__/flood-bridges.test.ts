import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { type Landscape, type Surface } from '../../../landscape';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { floodBridges, floodDay } from '../flood';
import { villageFordsClosed } from '../ford-closure';
import { BRIDGE_FLOOD } from '../../rules/rules-bridges';
import { FLOOD, FLOOD_WATER } from '../../rules/rules-disasters';
import type { Bridge, BridgeKind, FloodLevel, RegionFlood, VillageState } from '../../types';
import { yearWeather } from '../weather';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Povodeň strhává mosty (bridges.md – Povodeň; plán mostů – Rozhodnutí plánu 15, Úloha 12):
// dřevěný 1 : 6, kamenný 1 : 100, ves v ochraně ne, brody zavřené i tak; po kouscích = vcelku.

const SIZE = 128;
const CELL = 15;
const HALF = (SIZE * CELL) / 2;
const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const centerX = (tx: number): number => -HALF + (tx + 0.5) * CELL;
const centerZ = (ty: number): number => -HALF + (ty + 0.5) * CELL;
const FOUNDED = at(500, 9, 2);
const FLOOD_DAY = at(510, 7, 10);
const STREAM_X = 56;
/** Potok ve sloupci 56, rovina 10 m nad ním (jako flood.test.ts bez svahu). */
const landscape: Landscape = makeLandscape({
  size: SIZE,
  surface: (x): Surface => (x === STREAM_X ? 'water' : 'meadow'),
  height: (x) => (x === STREAM_X ? 0 : 10),
});

const bridge = (id: number, kind: BridgeKind = 'wood'): Bridge => ({
  id,
  kind,
  ends: [
    [centerX(STREAM_X - 1), centerZ(60 + id)],
    [centerX(STREAM_X + 1), centerZ(60 + id)],
  ],
  builtDay: FOUNDED + 100,
});

function village(founded = FOUNDED, weatherSeed: number | null = 12345): VillageState {
  const base = withBuiltFirstDwelling(
    foundVillage({
      seed: 7,
      day: founded,
      dwellingPosition: { x: centerX(64), z: centerZ(64), rotation: 0 },
    }),
  );
  if (weatherSeed === null) delete base.weatherSeed;
  else base.weatherSeed = weatherSeed;
  return base;
}

function forceFlood(state: VillageState, level: FloodLevel, day = FLOOD_DAY): void {
  const date = dateOfDayIndex(day);
  const heightM = FLOOD_WATER.levels.find((l) => l.level === level)!.heightM;
  const flood: RegionFlood = { level, heightM, season: 'summer', month: date.month, day: date.day };
  state.disasters = { ...state.disasters, override: { weather: { [date.year]: { flood } } } };
}

/** Podíl stržených mostů druhu `kind` za `n` povodní (každá den jindy, most nový). */
function lostShare(kind: BridgeKind, n: number): number {
  let lost = 0;
  for (let k = 0; k < n; k++) {
    const s = {
      seed: 7,
      weatherSeed: 99,
      bridges: [bridge(1, kind)],
      constructions: [],
    } as unknown as VillageState;
    if (floodBridges(s, FLOOD_DAY + k).length > 0) lost++;
  }
  return lost / n;
}

describe('povodeň a most', () => {
  it('dřevěný most padne s četností ≈ 1/6, kamenný ≈ 1/100 (10 000 povodní)', () => {
    expect(Math.abs(lostShare('wood', 10_000) - BRIDGE_FLOOD.wood)).toBeLessThan(0.01);
    expect(Math.abs(lostShare('stone', 10_000) - BRIDGE_FLOOD.stone)).toBeLessThan(0.004);
  });

  it('stržený most zůstane se `goneDay` a `flood`, kronika `bridge-lost`, stržení zmizí s ním', () => {
    const bridges = Array.from({ length: 24 }, (_, k) => bridge(k + 1));
    const s = {
      seed: 7,
      weatherSeed: 5,
      bridges,
      constructions: bridges.map((b) => ({
        id: 500 + b.id,
        demolition: { structure: 'bridge', id: b.id },
      })),
    } as unknown as VillageState;
    const events = floodBridges(s, FLOOD_DAY);
    const lost = s.bridges!.filter((b) => b.goneDay !== undefined);
    expect(lost.length).toBeGreaterThan(0);
    expect(lost.length).toBeLessThan(24);
    for (const b of lost) expect(b).toMatchObject({ goneDay: FLOOD_DAY, gone: 'flood' });
    expect(events).toEqual(
      lost.map((b) => ({
        day: FLOOD_DAY,
        kind: 'bridge-lost',
        bridgeId: b.id,
        bridge: 'wood',
        cause: 'flood',
      })),
    );
    // stržení rozestavěné u spadlého mostu zmizí, u stojícího zůstává
    expect(s.constructions.map((c) => c.id)).toEqual(
      s.bridges!.filter((b) => b.goneDay === undefined).map((b) => 500 + b.id),
    );
    // zaniklý most se znovu nelosuje – další povodeň vezme jen stojící
    const again = floodBridges(s, FLOOD_DAY + 400);
    for (const e of again)
      expect(lost.some((b) => e.kind === 'bridge-lost' && b.id === e.bridgeId)).toBe(false);
  });

  it('floodDay losuje mosty (vynucená voda přebije ochranu), bez krajiny nic', () => {
    const s = village();
    s.bridges = Array.from({ length: 12 }, (_, k) => bridge(k + 1));
    forceFlood(s, 'twenty');
    const expected = structuredClone(s);
    const lost = floodBridges(expected, FLOOD_DAY);
    expect(lost.length).toBeGreaterThan(0);
    const events = floodDay(s, FLOOD_DAY, landscape);
    expect(events.filter((e) => e.kind === 'bridge-lost')).toEqual(lost);
    expect(s.bridges).toEqual(expected.bridges);
    const flat = village();
    flat.bridges = [bridge(1)];
    forceFlood(flat, 'thousand');
    expect(floodDay(flat, FLOOD_DAY, null)).toEqual([]);
    expect(flat.bridges).toEqual([bridge(1)]);
  });

  it('ves v ochraně (5 let) most neztratí, brod má ale zavřený', () => {
    const founded = at(507, 9, 2);
    let seed = 1;
    while (!yearWeather(seed, 510).flood) seed++;
    const flood = yearWeather(seed, 510).flood!;
    const day = at(510, flood.month, flood.day);
    const young = village(founded, seed);
    young.bridges = Array.from({ length: 12 }, (_, k) => bridge(k + 1));
    expect(floodDay(young, day, landscape)).toEqual([]);
    expect(young.bridges.every((b) => b.goneDay === undefined)).toBe(true);
    expect(villageFordsClosed(young, day)).toBe(true);
    expect(villageFordsClosed(young, day + FLOOD.standDays - 1)).toBe(true);
    expect(villageFordsClosed(young, day + FLOOD.standDays)).toBe(false);
    expect(villageFordsClosed(young, day - 1)).toBe(false);
  });

  it('ves bez seedu počasí: brody nikdy zavřené, most stojí', () => {
    const s = village(FOUNDED, null);
    s.bridges = [bridge(1)];
    for (let day = at(510, 1, 1); day < at(512, 1, 1); day++) {
      expect(villageFordsClosed(s, day)).toBe(false);
      expect(floodDay(s, day, landscape)).toEqual([]);
    }
    expect(s.bridges).toEqual([bridge(1)]);
  });

  it('vcelku = po kouscích přes povodeň s mosty', () => {
    const start = at(510, 7, 1);
    const end = at(510, 7, 16);
    const make = (): VillageState => {
      const s = village();
      s.bridges = Array.from({ length: 6 }, (_, k) => bridge(k + 1));
      forceFlood(s, 'hundred');
      return { ...s, lastDay: start };
    };
    const whole = advanceVillage(make(), end, null, landscape);
    let chunked = make();
    while (chunked.lastDay < end) {
      chunked = advanceVillage(chunked, Math.min(end, chunked.lastDay + 2), null, landscape);
    }
    expect(whole.bridges!.some((b) => b.gone === 'flood')).toBe(true);
    expect(whole.chronicle.some((e) => e.kind === 'bridge-lost')).toBe(true);
    expect(chunked.bridges).toEqual(whole.bridges);
    expect(chunked.chronicle).toEqual(whole.chronicle);
    expect(chunked.parts).toEqual(whole.parts);
    expect(chunked.walkLayoutKey).toEqual(whole.walkLayoutKey);
    expect(chunked.routes).toEqual(whole.routes);
  }, 60_000);
});
