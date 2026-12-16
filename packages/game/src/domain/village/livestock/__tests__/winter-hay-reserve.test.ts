import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { eatDiet } from '../../core/diet';
import { craftCoverage } from '../../crafts/crafts';
import { haySpareKg } from '../../../vassalage/spare';
import { dayMealInput, emergencySlaughterPlan, emergencySpare } from '../emergency-slaughter';
import { winterHayAvailable, winterHayKg } from '../hay';
import { winterInput } from '../husbandry';
import { HORSE_PEN_STOCK, HORSES } from '../../rules';
import { slaughter } from '../livestock';
import { oxenStrength } from '../oxen';
import { penCapacity } from '../pens';
import type { HerdSpecies, Pen, Person, VillageState } from '../../types';
import { withBuiltFirstDwelling, withRoomyPens } from '../../__tests__/village-fixtures';

// Zimní seno a místa stád (CR 15. 12. 2026 – r2-livestock-rest 1, 2, 6, 7, 12; r2-crafts-trade-code
// 2): chyby výpočtu bez změny pravidel.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const herds = (over: Partial<Record<HerdSpecies, number>>): Record<HerdSpecies, number> => ({
  sheep: 0,
  goat: 0,
  pig: 0,
  cow: 0,
  ...over,
});

function village(day: number): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 7, day, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.lastDay = day;
  s.storesKg = 50_000;
  s.meatKg = 0;
  s.livestock!.land = { meadowHa: 1000, forestHa: 1000 };
  withRoomyPens(s);
  return s;
}

/** Rozestavěná (zaplacená) ohrada koní – koně přijdou v den dokončení. */
function unbuiltHorsePen(id: number, villageId?: string): Pen {
  return {
    id,
    species: 'horse',
    cell: { x: 120, y: 120 },
    x: 1800,
    z: 1800,
    builtDay: null,
    ...(villageId ? { villageId } : {}),
  };
}

describe('koně z rozestavěné ohrady', () => {
  it('seno na zimu počítá i s koňmi, které ohrada teprve přivede', () => {
    const day = at(600, 11, 1);
    const s = village(day);
    expect(winterInput(s, day, 0).horseHayKg ?? 0).toBe(0);
    s.pens = [...(s.pens ?? []), unbuiltHorsePen(60_000)];
    const daily = (HORSE_PEN_STOCK.stallions + HORSE_PEN_STOCK.mares) * HORSES.hayKg.horse;
    expect(winterInput(s, day, 0).horseHayKg).toBeGreaterThanOrEqual(daily * 150);
  });
});

describe('čekající kusy a seno koní', () => {
  it('kusy čekající na zimní porážku nesnědí seno, které 1. 11. patří koním', () => {
    const day = at(600, 11, 1);
    const s = village(day);
    s.livestock!.herds = herds({ cow: 2, sheep: 40 });
    s.livestock!.young = herds({});
    const horseHayKg = 15 * 151;
    // seno jen na chovný pár a na koně
    const keepHay = winterHayKg(herds({ cow: 2, sheep: 2 }), 0);
    const hayKg = (keepHay + horseHayKg) / winterHayAvailable(1);
    slaughter(s, day, { oxen: 0, hayKg, horseHayKg, minCows: 2, minSheep: 2 });
    const wait = s.livestock!.culling;
    expect((wait?.sheep ?? 0) + (wait?.cow ?? 0) + (wait?.goat ?? 0)).toBeCloseTo(0, 6);
  });
});

describe('místa stád', () => {
  it('opuštěná ohrada stádu místa nedává', () => {
    const s = village(at(600, 6, 1));
    const before = penCapacity(s).sheep;
    expect(before).toBeGreaterThan(0);
    s.pens = s.pens!.map((p) => (p.species === 'sheep' ? { ...p, disusedDay: s.lastDay } : p));
    expect(penCapacity(s).sheep).toBe(0);
  });

  it('síla spřežení nepočítá voly cizí vsi na sdílené mapě', () => {
    const day = at(601, 3, 10);
    const s = village(day);
    s.mapShare = { villageId: 'mine', host: false };
    s.pens = [
      {
        ...unbuiltHorsePen(70_000, 'other'),
        species: 'team',
        builtDay: day - 400,
        oxen: [
          { trainedDay: day - 300, weak: 0.2 },
          { trainedDay: day - 300, weak: 0.2 },
        ],
      },
    ];
    expect(oxenStrength(s, day)).toBe(1);
  });
});

describe('přebytek sena', () => {
  it('loňská sláma nezvětší seno, které ves nabídne – počítá se sláma letošní zimy', () => {
    const day = at(600, 10, 15);
    const s = village(day);
    s.livestock!.herds = herds({ cow: 10, sheep: 30 });
    s.hay = { kg: 20_000, mowing: null, straw: { kg: 0, yearKg: 0 } };
    const cov = craftCoverage(s, day);
    const none = haySpareKg(s, day, cov);
    s.hay.straw = { kg: 0, yearKg: 0, lastYearKg: 30_000 };
    expect(haySpareKg(s, day, cov)).toBe(none);
    // sláma ve stohu na zimu potřebu sena zmenší
    s.hay.straw = { kg: 30_000, yearKg: 30_000 };
    expect(haySpareKg(s, day, cov)).toBeGreaterThan(none);
  });
});

describe('nouzová porážka a čekající kusy', () => {
  it('kusy, které na porážku už čekají, výhled jídla nezlepší podruhé', () => {
    const day = at(600, 12, 1);
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 11, day: day - 1, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
    );
    const home = s.people[0]!.dwellingId;
    const extra: Person[] = Array.from({ length: 8 }, (_, i) => ({
      id: s.nextId + i,
      bornDay: day - 30 * 365,
      dwellingId: home,
      sex: i % 2 === 0 ? 'male' : 'female',
    }));
    s.nextId += extra.length;
    s.people.push(...extra);
    s.lastDay = day - 1;
    s.storesKg = 300;
    s.meatKg = 0;
    s.applesKg = 0;
    s.cheeseKg = 0;
    s.legumesKg = 0;
    s.livestock!.land = { meadowHa: 60, forestHa: 0 };
    s.livestock!.herds = herds({ pig: 12 });
    s.livestock!.young = herds({});
    // všechna prasata navíc už čekají na zimní porážku – jejich maso výhled zná (méně, než ves do
    // konce zimy sní čerstvého)
    const spare = emergencySpare(s, day).pig;
    expect(spare).toBeGreaterThan(0);
    s.livestock!.culling = herds({ pig: 12 });
    expect(eatDiet(dayMealInput(s, day, 0, 1)).outlook).toBeLessThan(1);
    expect(emergencySlaughterPlan(s, day, 0, 1)).toBeNull();
    // bez čekajících kusů ves v téže nouzi porazí
    delete s.livestock!.culling;
    expect(emergencySlaughterPlan(s, day, 0, 1)?.kg).toBeGreaterThan(0);
  });
});
