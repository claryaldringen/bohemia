import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import type { Landscape } from '../../../landscape';
import { TIDINGS } from '../../../world/rules-tidings';
import type { TidingFact } from '../../../world/tidings';
import type { VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { foundVillage } from '../actions';
import type { VillageEvent } from '../inbox';
import { raidTracesDay } from '../raid-traces';
import { advanceVillage } from '../simulate';

// Stopy přepadení na mapě vsi (news.md – Přepadení karavany, bod 2; Martin 8. 12. 2026: „ves se
// to dozví až když kolem místa přepadení někdo projde“ – kdokoli do 150 m, i vesničan, který tam
// pracuje na poli nebo v lese). Ne druhý den, ale první den, kdy tam někdo z vsi je.

const APR1_852 = dayIndexOf({ year: 852, month: 4, day: 1 });
const raid: Extract<TidingFact, { kind: 'raid' }> = {
  kind: 'raid',
  cell: { x: 3, y: 4 },
  day: APR1_852 - 2,
};
/** Mapa 128 políček po 15 m – střed v počátku, okraj ±960 m. */
const LAND = { size: 128, cellSizeM: 15 } as unknown as Landscape;
/** Políčko krajiny se středem nejblíž bodu (x, z). */
const tileAt = (x: number, z: number): { x: number; y: number } => ({
  x: Math.floor((x + 960) / 15),
  y: Math.floor((z + 960) / 15),
});

/** Ves s domem v počátku, polem 2 o dvou dílech (u bodů `a`, `b`) a stopami v (600, 0). */
function village(a: { x: number; z: number }, b: { x: number; z: number }): VillageState {
  return {
    lastDay: APR1_852 - 1,
    chronicle: [],
    people: [{ id: 1, dwellingId: 1 }],
    dwellings: [{ id: 1, position: { x: 0, z: 0, rotation: 0 } }],
    constructions: [],
    fields: [{ id: 2 }],
    parts: [
      { id: 10, fieldId: 2, cell: tileAt(a.x, a.z) },
      { id: 11, fieldId: 2, cell: tileAt(b.x, b.z) },
    ],
    raidTraces: [{ fact: raid, x: 600, z: 0 }],
  } as unknown as VillageState;
}

/** Práce dne `day` na dílech `parts` pole 2. */
function worksOn(state: VillageState, day: number, parts: number[]): void {
  state.labor = {
    day,
    shares: [{ activity: 'plow', target: { kind: 'field', id: 2, parts }, manDays: 1 }],
  } as unknown as VillageState['labor'];
}

describe('ves se o přepadení dozví, až kolem místa někdo projde (`raidTracesDay`)', () => {
  it('pole 500 m od místa a dům 600 m – nic; den práce na dílu do 150 m – zpráva ten den', () => {
    const state = village({ x: 100, z: 0 }, { x: 520, z: 0 });
    worksOn(state, APR1_852, [10]);
    raidTracesDay(state, APR1_852, LAND, null);
    expect(state.tidings).toBeUndefined();
    expect(state.raidTraces).toHaveLength(1);
    worksOn(state, APR1_852 + 1, [11]);
    raidTracesDay(state, APR1_852 + 1, LAND, null);
    expect(state.tidings).toEqual([{ fact: raid, since: APR1_852 + 1 }]);
    expect(state.chronicle).toEqual([
      { day: APR1_852 + 1, kind: 'tiding', fact: raid, source: 'traces' },
    ]);
    expect(state.raidTraces).toBeUndefined();
  });

  it('rozdělení práce z jiného dne se nepočítá; po roce stopy zmizí', () => {
    const state = village({ x: 520, z: 0 }, { x: 100, z: 0 });
    worksOn(state, APR1_852 - 1, [10]);
    raidTracesDay(state, APR1_852, LAND, null);
    expect(state.tidings).toBeUndefined();
    raidTracesDay(state, raid.day + TIDINGS.raidDays + 1, LAND, null);
    expect(state.raidTraces).toBeUndefined();
  });

  it('cesta vsi kolem místa, po které se chodí – ano; opuštěná ne', () => {
    const state = village({ x: 100, z: 0 }, { x: 100, z: 15 });
    const road = {
      id: 7,
      points: [
        { x: 0, z: 0 },
        { x: 600, z: -140 },
      ],
      traffic: [3],
    };
    state.roads = { roads: [{ ...road, abandoned: true }] } as unknown as VillageState['roads'];
    raidTracesDay(state, APR1_852, LAND, null);
    expect(state.tidings).toBeUndefined();
    state.roads = { roads: [road] } as unknown as VillageState['roads'];
    raidTracesDay(state, APR1_852 + 1, LAND, null);
    expect(state.tidings).toEqual([{ fact: raid, since: APR1_852 + 1 }]);
  });
});

describe('stopy ze schránky v dopočtu vsi', () => {
  const start = withBuiltFirstDwelling(
    foundVillage({ seed: 7, day: APR1_852 - 3, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  const d = start.lastDay + 3;
  const end = start.lastDay + 8;
  const events = (at: { x: number; z: number }): VillageEvent[] => [
    { id: 'e1', villageId: 'v1', day: d, seq: 1, body: { kind: 'raid-traces', fact: raid, at } },
  ];

  it('dům do 150 m – zpráva v den stop (ne druhý den); po dnech = vcelku', () => {
    const whole = advanceVillage(start, end, null, null, events({ x: 140, z: 0 }));
    expect(whole.tidings).toEqual([{ fact: raid, since: d }]);
    expect(whole.raidTraces).toBeUndefined();
    let chunked = start;
    while (chunked.lastDay < end) {
      chunked = JSON.parse(
        JSON.stringify(
          advanceVillage(chunked, chunked.lastDay + 1, null, null, events({ x: 140, z: 0 })),
        ),
      ) as VillageState;
    }
    expect(JSON.stringify(chunked)).toBe(JSON.stringify(whole));
  });

  it('místo daleko od vsi – ves o přepadení neví, stopy si drží', () => {
    const whole = advanceVillage(start, end, null, null, events({ x: 900, z: -900 }));
    expect(whole.tidings).toBeUndefined();
    expect(whole.raidTraces).toEqual([{ fact: raid, x: 900, z: -900 }]);
  });
});
