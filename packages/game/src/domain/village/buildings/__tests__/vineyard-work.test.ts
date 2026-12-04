import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage, foundVineyard, type PartInput } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { vineyardTask } from '../../core/simulate-work';
import { autumnFruitLoad, orchardHarvestLoad } from '../../core/simulate-plan';
import { distanceFactor } from '../../fields/fields';
import { VINEYARD } from '../../rules';
import type { VillageState, VineyardSquare } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import {
  pressedWineL,
  squareExpectedWineL,
  squareSeasonWork,
  squareVineCareWork,
  squareVintageWork,
  squareWineL,
  vineyardSeasonDay,
  vineyardYear,
  vineyardYieldShare,
  villageVineyards,
  villageWineL,
  workVineyards,
} from '../vineyard';
import { summarizeVillage } from '../../core/summary';

// Péče o vinici a vinobraní (wine.md – Práce a úroda; plán vína, Rozhodnutí plánu, bod 2): péče
// 1. 3.–31. 8., vinobraní 1. 9.–31. 10. poměrně k úrodě, víno přibývá poměrně k hotové práci
// a nekazí se; co se do 1. 11. nesklidí, zůstane na keřích.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const HA = 10_000;
const CELL = 225;

/** Čtverec vinice vysazený v den `plantedDay`. */
const square = (
  plantedDay: number | null,
  extra: Partial<VineyardSquare> = {},
): VineyardSquare => ({
  cell: { x: 0, y: 0 },
  areaM2: CELL,
  distanceM: 20,
  plantingCost: 0,
  plantingDone: 0,
  plantedDay,
  ...extra,
});

/** Startovní pole – ves se uživí. */
const field = (count: number): PartInput[] =>
  Array.from({ length: count }, (_, i) => ({
    areaM2: 225,
    distanceM: 50 + Math.round((50 * i) / (count - 1)),
    naturalFertility: 70,
    surface: 'meadow',
    obstacleCost: 0,
  }));

/** Ves s vysazenou vinicí o `count` čtvercích (první na svahu ke slunci), založená v den `day`. */
function withVineyard(day: number, plantedDay: number, count = 4): VillageState {
  const founded = withBuiltFirstDwelling(
    foundVillage({
      seed: 42,
      day,
      dwellingPosition: { x: 0, z: 0, rotation: 0 },
      firstField: { parts: field(40) },
    }),
  );
  const s = foundVineyard(founded, day, {
    squares: Array.from({ length: count }, (_, i) => ({
      cell: { x: i, y: 0 },
      areaM2: CELL,
      distanceM: 60 + i,
      obstacleCost: 0,
      ...(i === 0 ? { sunny: true as const } : {}),
    })),
  });
  for (const q of villageVineyards(s)[0]!.squares) {
    q.plantingDone = q.plantingCost;
    q.plantedDay = plantedDay;
  }
  return s;
}

describe('rok vinice a úroda', () => {
  it('1. a 2. rok bez hroznů, 3. rok třetina, 4. rok dvě třetiny, od 5. roku plná', () => {
    expect([0, 1, 2, 3, 4, 5, 30].map(vineyardYieldShare)).toEqual([0, 0, 0, 1 / 3, 2 / 3, 1, 1]);
    // rok vinice od 1. 3. – vysazeno v dubnu 851 = 1. rok až do února 852
    const planted = at(851, 4, 20);
    expect(vineyardYear(planted, at(851, 10, 1))).toBe(1);
    expect(vineyardYear(planted, at(852, 2, 28))).toBe(1);
    expect(vineyardYear(planted, at(852, 3, 1))).toBe(2);
    const q = square(planted);
    expect(squareWineL(q, at(852, 9, 1))).toBe(0);
    expect(squareWineL(q, at(853, 9, 1))).toBeCloseTo((VINEYARD.fullYieldLPerHa * CELL) / HA / 3);
    expect(squareWineL(q, at(855, 9, 1))).toBeCloseTo((VINEYARD.fullYieldLPerHa * CELL) / HA);
    expect(squareWineL(square(null), at(855, 9, 1))).toBe(0);
  });

  it('čtverec na svahu ke slunci dá dvojnásob vína i práce vinobraní, péče stejná', () => {
    const plain = square(at(850, 5, 1));
    const sunny = square(at(850, 5, 1), { sunny: true });
    const day = at(856, 9, 1);
    expect(squareWineL(sunny, day)).toBeCloseTo(VINEYARD.sunFactor * squareWineL(plain, day));
    expect(squareVintageWork(sunny, day)).toBeCloseTo(
      VINEYARD.sunFactor * squareVintageWork(plain, day),
    );
    expect(squareVineCareWork(sunny)).toBe(squareVineCareWork(plain));
    // plná úroda: 15 čd/ha vinobraní, 100 čd/ha péče (do 30 m bez příplatku za vzdálenost)
    expect(squareVintageWork(plain, day)).toBeCloseTo((VINEYARD.vintagePerHa * CELL) / HA);
    expect(squareVineCareWork(plain)).toBeCloseTo((VINEYARD.carePerHa * CELL) / HA);
    expect(squareVineCareWork(square(null))).toBe(0);
    expect(squareVintageWork(square(at(855, 5, 1)), at(855, 9, 1))).toBe(0);
  });

  it('práce je dražší se vzdáleností – chůze po pěšinách, bez ní vzdálenost při založení', () => {
    const day = at(856, 9, 1);
    const near = square(at(850, 5, 1));
    const far = square(at(850, 5, 1), { distanceM: 400 });
    expect(squareVineCareWork(far)).toBeCloseTo(squareVineCareWork(near) * distanceFactor(400));
    expect(squareVintageWork(far, day)).toBeGreaterThan(squareVintageWork(near, day));
    const walked = square(at(850, 5, 1), { distanceM: 20, walkDistanceM: 400 });
    expect(squareVineCareWork(walked)).toBeCloseTo(squareVineCareWork(far));
  });

  it('odhad úrody nejbližšího vinobraní – po vinobraní až příští rok', () => {
    const q = square(at(851, 4, 20));
    // v listopadu 852 (2. rok) je nejbližší vinobraní 853 – 3. rok, třetina
    expect(squareExpectedWineL(q, at(852, 11, 15))).toBeCloseTo(squareWineL(q, at(853, 9, 1)));
    expect(squareExpectedWineL(q, at(853, 8, 1))).toBeCloseTo(squareWineL(q, at(853, 9, 1)));
  });
});

describe('vineyardSeasonDay a workVineyards', () => {
  it('1. 3. péče z vysazených čtverců, 1. 9. vinobraní podle úrody; opuštěná vinice nic', () => {
    const s = withVineyard(at(855, 1, 10), at(851, 4, 20));
    const squares = villageVineyards(s)[0]!.squares;
    vineyardSeasonDay(s, at(855, 3, 1));
    const care = squares.reduce((sum, q) => sum + squareVineCareWork(q), 0);
    expect(s.vineyardWork).toEqual({ task: 'care', required: care, done: 0, yieldL: 0 });
    vineyardSeasonDay(s, at(855, 9, 1));
    const vintage = squares.reduce((sum, q) => sum + squareVintageWork(q, at(855, 9, 1)), 0);
    const yieldL = squares.reduce((sum, q) => sum + squareWineL(q, at(855, 9, 1)), 0);
    expect(s.vineyardWork).toEqual({ task: 'vintage', required: vintage, done: 0, yieldL });
    // první čtverec na svahu ke slunci: 4 čtverce dají úrodu 5 obyčejných
    expect(yieldL).toBeCloseTo((5 * VINEYARD.fullYieldLPerHa * CELL) / HA);

    const disused = withVineyard(at(855, 1, 10), at(851, 4, 20));
    villageVineyards(disused)[0]!.disusedDay = at(855, 1, 10);
    vineyardSeasonDay(disused, at(855, 3, 1));
    expect(disused.vineyardWork).toBeUndefined();
  });

  it('rok výsadby péči nemá, mladá vinice vinobraní nemá', () => {
    const s = withVineyard(at(856, 1, 10), at(855, 4, 20));
    // 1. 3. 856 je 2. rok – péče ano, vinobraní (bez hroznů) ne
    vineyardSeasonDay(s, at(856, 3, 1));
    expect(s.vineyardWork?.task).toBe('care');
    vineyardSeasonDay(s, at(856, 9, 1));
    expect(s.vineyardWork).toBeNull();
    // čtverec vysazený letos v dubnu není v péči od 1. 3. (zábor ho z práce neubere)
    const work = { task: 'care' as const, required: 1, done: 0, yieldL: 0 };
    expect(squareSeasonWork(work, square(at(856, 4, 20)), at(856, 6, 1)).required).toBe(0);
    expect(squareSeasonWork(work, square(at(855, 4, 20)), at(856, 6, 1)).required).toBeGreaterThan(
      0,
    );
  });

  it('víno přibývá poměrně k hotové práci, 1. 11. zbytek zůstane na keřích, víno se nekazí', () => {
    const s = withVineyard(at(855, 1, 10), at(851, 4, 20));
    s.wineL = 7;
    vineyardSeasonDay(s, at(855, 9, 1));
    const work = s.vineyardWork!;
    workVineyards(s, work.required / 4);
    expect(villageWineL(s)).toBeCloseTo(7 + work.yieldL / 4);
    workVineyards(s, work.required / 4);
    expect(villageWineL(s)).toBeCloseTo(7 + work.yieldL / 2);
    expect(pressedWineL(work)).toBeCloseTo(work.yieldL / 2);
    const events = vineyardSeasonDay(s, at(855, 11, 1));
    expect(events).toEqual([
      { day: at(855, 11, 1), kind: 'vintage', wineL: Math.round(work.yieldL / 2) },
    ]);
    expect(s.vineyardWork).toBeNull();
    expect(villageWineL(s)).toBeCloseTo(7 + work.yieldL / 2);
    // přes 1. 3. víno zůstává (péče ho nebere) a péče začne znovu
    vineyardSeasonDay(s, at(856, 3, 1));
    expect(villageWineL(s)).toBeCloseTo(7 + work.yieldL / 2);
    workVineyards(s, 1);
    expect(villageWineL(s)).toBeCloseTo(7 + work.yieldL / 2);
    // víc práce, než chybí, víno nepřidá
    vineyardSeasonDay(s, at(856, 9, 1));
    workVineyards(s, 1e6);
    expect(s.vineyardWork!.done).toBe(s.vineyardWork!.required);
    expect(villageWineL(s)).toBeCloseTo(7 + work.yieldL / 2 + s.vineyardWork!.yieldL);
  });

  it('úloha dne: vinobraní v září a říjnu s koncem okna, po okně nic', () => {
    const s = withVineyard(at(855, 1, 10), at(851, 4, 20));
    vineyardSeasonDay(s, at(855, 9, 1));
    expect(vineyardTask(s, at(855, 9, 1))).toEqual({
      name: 'vintage',
      remaining: s.vineyardWork!.required,
      end: 10,
    });
    expect(vineyardTask(s, at(855, 11, 2))).toBeNull();
    vineyardSeasonDay(s, at(856, 3, 1));
    expect(vineyardTask(s, at(856, 3, 1))).toMatchObject({ name: 'vine-care', end: 8 });
  });
});

describe('autumnFruitLoad', () => {
  it('podzimní zátěž oken nese i zbytek vinobraní, péči ne', () => {
    const s = withVineyard(at(855, 1, 10), at(851, 4, 20));
    vineyardSeasonDay(s, at(855, 3, 1));
    expect(autumnFruitLoad(s)).toBe(orchardHarvestLoad(s));
    vineyardSeasonDay(s, at(855, 9, 1));
    workVineyards(s, 0.5);
    expect(autumnFruitLoad(s)).toBeCloseTo(orchardHarvestLoad(s) + s.vineyardWork!.required - 0.5);
  });
});

describe('vinice v simulaci', () => {
  it('ves s vinicí: péče, vinobraní, víno do zásob a kronika; panel vinice', () => {
    const start = withVineyard(at(855, 8, 20), at(851, 4, 20));
    const s1 = advanceVillage(start, at(855, 9, 1), null);
    expect(s1.constructions.some((c) => c.kind === 'vineyard')).toBe(false);
    expect(s1.vineyardWork).toMatchObject({ task: 'vintage' });
    const s2 = advanceVillage(s1, at(855, 11, 1), null);
    expect(s2.vineyardWork).toBeNull();
    const vintage = s2.chronicle.filter((e) => e.kind === 'vintage');
    expect(vintage).toHaveLength(1);
    const full = villageVineyards(s2)[0]!.squares.reduce(
      (sum, q) => sum + squareWineL(q, at(855, 10, 1)),
      0,
    );
    // vesnice v září a říjnu vinobraní stihne – vylisuje celou úrodu; co se vylisovalo, lidé hned
    // pijí (wine.md – K čemu víno je), v zásobě zbude zbytek
    expect(vintage[0]).toMatchObject({ kind: 'vintage', wineL: Math.round(full) });
    expect(villageWineL(s2)).toBeGreaterThan(0);
    expect(villageWineL(s2)).toBeLessThan(full);
    const labor = s1.labor?.shares ?? [];
    expect(labor.some((x) => x.activity === 'vintage' && x.target.kind === 'vineyard')).toBe(true);
    const summary = summarizeVillage(s2, s2.lastDay);
    expect(summary.vineyards).toHaveLength(1);
    expect(summary.vineyards[0]).toMatchObject({
      sunnyM2: CELL,
      plantedSquares: 4,
      ageYears: 4,
    });
    expect(summary.vineyards[0]!.squares[0]).toMatchObject({ year: 5, sunny: true });
    expect(summary.vineyards[0]!.expectedYieldL).toBeCloseTo(full);
  });

  it('ves bez vinice nemá práci vinic ani víno', () => {
    const founded = withBuiltFirstDwelling(
      foundVillage({
        seed: 7,
        day: at(855, 2, 20),
        dwellingPosition: { x: 0, z: 0, rotation: 0 },
        firstField: { parts: field(40) },
      }),
    );
    const s = advanceVillage(founded, at(855, 11, 2), null);
    expect('vineyardWork' in s).toBe(false);
    expect('wineL' in s).toBe(false);
    expect(s.chronicle.some((e) => e.kind === 'vintage')).toBe(false);
  });
});
