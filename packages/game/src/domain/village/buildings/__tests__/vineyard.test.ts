import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { foundOrchard, foundVillage, type PartInput } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { fruitPlantingNeed, plantFruit } from '../../core/simulate-build';
import { claimedObstacles, woodLogs } from '../../forest/wood';
import { LOGS_PER_CLEARED_TREE, VINEYARD } from '../../rules';
import type { Position, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { cancelConstruction } from '../cancel-construction';
import {
  isVineyardPlanted,
  vineyardPlantingCost,
  vineyardPlantingNeed,
  villageVineyards,
  villageWineL,
} from '../vineyard';
import { foundVineyard, type VineyardFoundSquare } from '../../core/actions';

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const POSITION: Position = { x: 0, z: 0, rotation: 0 };

/** Startovní pole (jako u sadu) – ves se uživí. */
const field = (count: number): PartInput[] =>
  Array.from({ length: count }, (_, i) => ({
    areaM2: 225,
    distanceM: 50 + Math.round((50 * i) / (count - 1)),
    naturalFertility: 70,
    surface: 'meadow',
    obstacleCost: 0,
  }));

/** Pole o 40 dílech – jarní práce nechá výsadbě práci už na jaře. */
const LIGHT_FIELD = 40;

function village(day: number, fieldParts = LIGHT_FIELD): VillageState {
  const founded = foundVillage({
    seed: 42,
    day: day - 200,
    dwellingPosition: POSITION,
    firstField: { parts: field(fieldParts) },
  });
  return advanceVillage(withBuiltFirstDwelling(founded), day, null);
}

/** Čtverce vinice v řadě (x = 0…n−1), od obydlí 60 m a dál. */
const squares = (count: number, obstacleIds: number[] = []): VineyardFoundSquare[] =>
  Array.from({ length: count }, (_, i) => ({
    cell: { x: i, y: 0 },
    areaM2: 225,
    distanceM: 60 + i,
    obstacleCost: i === 0 ? obstacleIds.length : 0,
    ...(i === 0 && obstacleIds.length > 0 ? { obstacleIds } : {}),
  }));

describe('foundVineyard', () => {
  it('nová vinice se čtverci, které se sázejí, a stavba ze společné práce', () => {
    const s = village(at(851, 1, 5));
    const input = squares(4, [7, 8]);
    input[1]!.sunny = true;
    const next = foundVineyard(s, s.lastDay, { squares: input });
    expect(s.vineyards).toBeUndefined(); // vstup se nemění
    const vineyard = villageVineyards(next)[0]!;
    expect(vineyard.squares).toHaveLength(4);
    expect(vineyard.squares[0]).toMatchObject({ plantedDay: null, obstacles: [7, 8] });
    expect(vineyard.squares[0]!.sunny).toBeUndefined();
    expect(vineyard.squares[1]!.sunny).toBe(true);
    expect(next.constructions.at(-1)).toMatchObject({ kind: 'vineyard', vineyardId: vineyard.id });
    expect(next.constructions.at(-1)!.cost).toBeCloseTo(4 * vineyardPlantingCost(225, 0) + 2);
    expect(vineyardPlantingCost(10_000, 0)).toBe(VINEYARD.plantingPerHa);
    expect(villageWineL(next)).toBe(0);
    expect(next.wineL).toBeUndefined();
  });

  it('neplatný vstup a čtverec jiné vinice odmítne', () => {
    const s = village(at(851, 1, 5));
    expect(() => foundVineyard(s, s.lastDay, { squares: [] })).toThrow(RangeError);
    const twice = [...squares(1), ...squares(1)];
    expect(() => foundVineyard(s, s.lastDay, { squares: twice })).toThrow(RangeError);
    const one = foundVineyard(s, s.lastDay, { squares: squares(2) });
    expect(() => foundVineyard(one, one.lastDay, { squares: squares(1) })).toThrow(/vinici/);
    expect(() => foundVineyard(s, s.lastDay - 1, { squares: squares(1) })).toThrow(RangeError);
  });
});

describe('výsadba vinice (advanceVillage)', () => {
  it('výsadba jen v dubnu a květnu – v březnu a v zimě stavba čeká', () => {
    const day = at(851, 1, 5);
    const s = foundVineyard(village(day), day, { squares: squares(4) });
    const c = s.constructions.at(-1)!;
    expect(vineyardPlantingNeed(s, c, at(851, 3, 31))).toBe(0);
    expect(vineyardPlantingNeed(s, c, at(851, 4, 1))).toBeGreaterThan(0);
    expect(vineyardPlantingNeed(s, c, at(851, 6, 1))).toBe(0);
    const march = advanceVillage(s, at(851, 3, 31), null);
    expect(villageVineyards(march)[0]!.squares.every((q) => q.plantingDone === 0)).toBe(true);
    const spring = advanceVillage(march, at(851, 5, 31), null);
    const planted = villageVineyards(spring)[0]!.squares;
    expect(planted.every((q) => q.plantedDay !== null)).toBe(true);
    expect(planted.every((q) => [4, 5].includes(dateOfDayIndex(q.plantedDay!).month))).toBe(true);
    // od nejbližšího čtverce
    expect(planted[0]!.plantedDay!).toBeLessThanOrEqual(planted[3]!.plantedDay!);
    expect(spring.constructions.some((x) => x.kind === 'vineyard')).toBe(false);
    expect(isVineyardPlanted(spring, c)).toBe(true);
  });

  it('založená v červnu čeká do příštího dubna', () => {
    const day = at(851, 6, 10);
    const s = foundVineyard(village(day), day, { squares: squares(2) });
    const autumn = advanceVillage(s, at(851, 12, 31), null);
    expect(villageVineyards(autumn)[0]!.squares.every((q) => q.plantingDone === 0)).toBe(true);
    const spring = advanceVillage(autumn, at(852, 5, 31), null);
    expect(villageVineyards(spring)[0]!.squares.every((q) => q.plantedDay !== null)).toBe(true);
  });

  it('překážky zmizí s první prací na čtverci', () => {
    const day = at(851, 1, 5);
    const input = [{ ...squares(1)[0]!, obstacleCost: 400, obstacleIds: [7] }];
    const s = foundVineyard(village(day), day, { squares: input });
    const spring = advanceVillage(s, at(851, 4, 30), null);
    const square = villageVineyards(spring)[0]!.squares[0]!;
    expect(square.plantingDone).toBeGreaterThan(0);
    expect(square.plantedDay).toBeNull();
    expect(square.obstacles).toBeUndefined();
    expect(spring.clearedObstacles?.some((c) => c.id === 7)).toBe(true);
  });

  it('dospělé stromy dají klády; do té doby je nekácí nikdo jiný', () => {
    const day = at(851, 1, 5);
    const input = [{ ...squares(1)[0]!, obstacleCost: 6, obstacleIds: [7, 8], trees: 2 }];
    const s = foundVineyard(village(day), day, { squares: input });
    expect([...claimedObstacles(s)]).toEqual(expect.arrayContaining([7, 8]));
    const before = woodLogs(s);
    const spring = advanceVillage(s, at(851, 4, 30), null);
    expect(villageVineyards(spring)[0]!.squares[0]!.trees).toBeUndefined();
    expect(woodLogs(spring)).toBeGreaterThan(before + 2 * LOGS_PER_CLEARED_TREE * 0.9);
  });
});

describe('zrušení a ves bez vinice', () => {
  it('zrušení vrátí nevysázené čtverce; prázdná vinice zmizí', () => {
    const day = at(851, 1, 5);
    const s = village(day);
    const started = foundVineyard(s, day, { squares: squares(3) });
    const cancelled = cancelConstruction(started, day, started.constructions.at(-1)!.id);
    expect(cancelled.vineyards).toBeUndefined();
    expect(cancelled.constructions).toHaveLength(s.constructions.length);
  });

  it('zrušení po částečné výsadbě nechá vysázené čtverce', () => {
    const day = at(851, 1, 5);
    const started = foundVineyard(village(day), day, { squares: squares(3) });
    villageVineyards(started)[0]!.squares[0]!.plantedDay = day;
    const cancelled = cancelConstruction(started, day, started.constructions.at(-1)!.id);
    expect(villageVineyards(cancelled)[0]!.squares).toHaveLength(1);
  });

  it('ves bez vinice: výsadba ovoce se nezměnila – stav bit po bitu', () => {
    const day = at(851, 4, 10);
    const s = foundOrchard(village(day), day, {
      squares: [{ cell: { x: 3, y: 1 }, areaM2: 225, distanceM: 70, obstacleCost: 0 }],
    });
    const before = structuredClone(s);
    const need = fruitPlantingNeed(s, day);
    expect(need).toBeGreaterThan(0);
    const work = plantFruit(s, day, 1);
    expect(work.every((w) => w.construction.kind === 'orchard')).toBe(true);
    expect(s.vineyards).toBeUndefined();
    expect(Object.keys(s)).toEqual(Object.keys(before));
  });

  it('výsadba ovoce dává sadu přednost před vinicí', () => {
    const day = at(851, 4, 10);
    let s = foundOrchard(village(day), day, {
      squares: [{ cell: { x: 3, y: 1 }, areaM2: 225, distanceM: 70, obstacleCost: 0 }],
    });
    s = foundVineyard(s, day, { squares: squares(2) });
    const orchardNeed = s.constructions.find((c) => c.kind === 'orchard')!.cost;
    const work = plantFruit(s, day, orchardNeed + 0.5);
    expect(work.map((w) => w.construction.kind)).toEqual(['orchard', 'vineyard']);
    expect(work[1]!.manDays).toBeCloseTo(0.5);
  });
});
