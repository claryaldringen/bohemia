import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { defaultChurchDims } from '../../buildings/church-geometry';
import { villageFoodNeed } from '../../core/diet';
import { daysUntilHarvest } from '../../core/food';
import { NO_CRAFTS } from '../../core/productivity';
import { eat } from '../../core/simulate-food';
import { WINE } from '../../rules';
import { withoutSmallGame } from '../../__tests__/village-fixtures';
import type { Person, VillageState } from '../../types';
import { happinessFactors, happinessTarget } from '../happiness';
import { hungerSplit } from '../hunger-groups';
import { foodNeedPerDay } from '../people';
import { communionTodayL, drinkWine, drunkL, wineWantedL } from '../wine-drink';

// Přijímání a pití vína (wine.md – K čemu víno je; plán vína – Rozhodnutí plánu, bod 7): přijímání,
// šlechta 0,5 l, vesničané 0,1 l, otroci 0,05 l na dospělého denně; děti nic.

const YEAR = 365.25;
const DAY = dayIndexOf({ year: 860, month: 9, day: 1 });
const born = (age: number): number => DAY - Math.ceil((age + 0.5) * YEAR);
const COMMUNION = WINE.communionLPerYear / YEAR;

/**
 * Ves se třemi obydlími: 1 – dvorec vojvody (muž, žena a dítě), 2 – dílna kováře (čtyři dospělí),
 * 3 – zbytek (čtyři dospělí, z toho dva otroci). Zásoby obilí na rok; bez polí a stád.
 */
function village(wineL?: number): VillageState {
  const adult = (id: number, dwellingId: number, extra: Partial<Person> = {}): Person => ({
    id,
    bornDay: born(25 + (id % 5)),
    dwellingId,
    ...extra,
  });
  const people: Person[] = [
    adult(10, 1, { sex: 'male', spouseId: 11 }),
    adult(11, 1, { sex: 'female', spouseId: 10 }),
    { id: 12, bornDay: born(5), dwellingId: 1, fatherId: 10, motherId: 11 },
    ...[0, 1, 2, 3].map((i) => adult(20 + i, 2)),
    ...[0, 1].map((i) => adult(30 + i, 3)),
    ...[0, 1].map((i) => adult(40 + i, 3, { slave: true })),
  ];
  const state = withoutSmallGame({
    seed: 1,
    foundedDay: DAY - 100 * 366,
    lastDay: DAY - 1,
    nextId: 10_000,
    people,
    manorId: 1,
    dwellings: [1, 2, 3].map((id) => ({
      id,
      type: 'zemnice' as const,
      builtDay: DAY - 100,
      condition: 1,
      position: { x: id * 10, z: 0, rotation: 0 },
      ...(id === 2 ? { workshop: { craft: 'smith' as const } } : {}),
    })),
    fields: [],
    parts: [],
    constructions: [],
    season: null,
    threshingSeason: null,
    storesKg: 0,
    hungry: false,
    commonLaborHistory: [],
    chronicle: [],
    livestock: {
      herds: { sheep: 0, goat: 0, pig: 0, cow: 0 },
      young: { sheep: 0, goat: 0, pig: 0, cow: 0 },
    },
  } as unknown as VillageState);
  state.storesKg = villageFoodNeed(state, DAY) * daysUntilHarvest(DAY) * 2;
  if (wineL !== undefined) state.wineL = wineL;
  return state;
}

/** Kostel s knězem (kněz = vesničan 30) nebo bez něj. */
function withChurch(state: VillageState, priest = true): VillageState {
  state.churches = [
    {
      id: 50,
      type: 'chancel',
      dims: defaultChurchDims('chancel'),
      position: { x: 0, z: 0, rotation: 0 },
      finishedDay: DAY - 100,
      ...(priest ? { priestId: 30 } : {}),
    },
  ];
  return state;
}

describe('pití vína – pořadí a příděly', () => {
  it('kostel s knězem a 1 l: napřed přijímání, zbytek šlechtě rovným dílem, ostatní nic', () => {
    const s = withChurch(village(1));
    const drink = drinkWine(s, DAY, hungerSplit(s, DAY));
    expect(drink.communionL).toBeCloseTo(COMMUNION, 12);
    expect(drink.byGroup[0]).toBeCloseTo(1 - COMMUNION, 12);
    expect(drink.byGroup.slice(1)).toEqual([0, 0, 0]);
    // šlechta jsou dva dospělí z dvorce – dítě nepije
    expect(drink.drinkers).toEqual([2, 0, 0, 0]);
    expect(drink.communionL + drunkL(drink)).toBeCloseTo(1, 12);
  });

  it('kostel bez kněze přijímání nemá', () => {
    const s = withChurch(village(1), false);
    expect(communionTodayL(s)).toBe(0);
    expect(drinkWine(s, DAY, hungerSplit(s, DAY)).communionL).toBe(0);
  });

  it('dost vína: šlechta 0,5 l, vesničan 0,1 l, otrok 0,05 l na dospělého, děti nic', () => {
    const s = village(100);
    const split = hungerSplit(s, DAY);
    const drink = drinkWine(s, DAY, split);
    const { noble, free, slave } = WINE.ration;
    // rod (2), řemeslníci (4), zbytek – 2 vesničané a 2 otroci
    expect(drink.byGroup[0]).toBeCloseTo(2 * noble, 12);
    expect(drink.byGroup[1]).toBe(0);
    expect(drink.byGroup[2]).toBeCloseTo(4 * free, 12);
    expect(drink.byGroup[3]).toBeCloseTo(2 * free + 2 * slave, 12);
    expect(drink.drinkers).toEqual([2, 0, 4, 4]);
    expect(drunkL(drink)).toBeCloseTo(wineWantedL(s, DAY, split), 12);
  });

  it('nedostatek: šlechta celý příděl, vesničanům zbytek rovným dílem, otroci nic', () => {
    const s = village(1 + 0.3);
    const drink = drinkWine(s, DAY, hungerSplit(s, DAY));
    expect(drink.byGroup[0]).toBeCloseTo(1, 12);
    // 0,3 l na 6 vesničanů (4 řemeslníci, 2 ve zbytku) po 0,05 l
    expect(drink.byGroup[2]).toBeCloseTo(0.2, 12);
    expect(drink.byGroup[3]).toBeCloseTo(0.1, 12);
    expect(drink.drinkers).toEqual([2, 0, 4, 2]);
  });

  it('kdo je pryč, doma nepije', () => {
    const s = village(100);
    const away = s.people.find((p) => p.id === 30)!;
    away.away = { kind: 'labor', untilDay: DAY + 10 } as Person['away'];
    expect(foodNeedPerDay(away, DAY)).toBe(0);
    const drink = drinkWine(s, DAY, hungerSplit(s, DAY));
    expect(drink.drinkers[3]).toBe(3);
  });

  it('Vlkov – 20 dospělých, 4 z rodu vojvody – vypije za rok ≈ 1 300 l (wine.md)', () => {
    const s = village();
    const adult = (id: number, dwellingId: number): Person => ({
      id,
      bornDay: born(30),
      dwellingId,
    });
    s.people = [
      ...[0, 1, 2, 3].map((i) => adult(100 + i, 1)),
      ...Array.from({ length: 16 }, (_, i) => adult(200 + i, 3)),
    ];
    const year = wineWantedL(s, DAY, hungerSplit(s, DAY)) * YEAR;
    expect(year).toBeGreaterThan(1_250);
    expect(year).toBeLessThan(1_350);
  });
});

describe('víno v jídle dne', () => {
  it('ves bez vína: zásoba ani štěstí nemají klíč vína', () => {
    const s = village();
    const meal = eat(s, DAY, NO_CRAFTS);
    expect(s).not.toHaveProperty('wineL');
    expect(meal.diet).not.toHaveProperty('wine');
    expect(s.diet?.shares).not.toHaveProperty('wine');
    expect(happinessFactors(s, DAY, meal.satiation, meal.diet)).not.toHaveProperty('wine');
  });

  it('zásoba ubude o přijímání a vypité, energie vína ubere obilí, štěstí +2 pijícím', () => {
    const dry = withChurch(village());
    const wet = withChurch(village(100));
    const split = hungerSplit(wet, DAY);
    const drink = drinkWine(wet, DAY, split);
    const dryMeal = eat(dry, DAY, NO_CRAFTS);
    const wetMeal = eat(wet, DAY, NO_CRAFTS);
    expect(wet.wineL).toBeCloseTo(100 - COMMUNION - drunkL(drink), 9);
    // víno je jen dnešní energie – obilí ubylo méně o energii vypitého
    const grainSaved = wet.storesKg - dry.storesKg;
    expect(grainSaved).toBeCloseTo(drunkL(drink) * WINE.energyPerL, 9);
    expect(wetMeal.energy).toBeCloseTo(dryMeal.energy, 9);
    expect(wet.diet?.shares.wine).toBeCloseTo(
      (drunkL(drink) * WINE.energyPerL) / villageFoodNeed(wet, DAY),
      9,
    );
    // pijí všichni dospělí (10 z 11 jedlíků – dítě ne)
    expect(wetMeal.diet.wine).toBeCloseTo((10 * WINE.happiness) / 11, 9);
    const factors = happinessFactors(wet, DAY, wetMeal.satiation, wetMeal.diet);
    expect(factors.wine).toBeCloseTo((10 * WINE.happiness) / 11, 9);
    const without = happinessTarget({ ...factors, wine: 0 });
    expect(happinessTarget(factors) - without).toBeCloseTo((10 * WINE.happiness) / 11, 9);
  });

  it('kostel bez vína – přijímání se nekoná, zásoba se nezaloží', () => {
    const s = withChurch(village());
    eat(s, DAY, NO_CRAFTS);
    expect(s).not.toHaveProperty('wineL');
  });
});
