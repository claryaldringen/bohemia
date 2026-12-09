import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../actions';
import { HOUSE_FOODS, houseShares, houseStock, type HouseFood } from '../house-stores';
import { tierMealOn } from '../tier-meal-on';
import { foodNeedPerDay } from '../../people/people';
import type { Dwelling, Person, VillageState } from '../../types';
import { withBuiltFirstDwelling, withoutSmallGame } from '../../__tests__/village-fixtures';

// Zásoby domu podle obyvatel (groups.md, řádek 61; disasters.md – Požár, Co shoří): každá potravina
// v poměru, v jakém ji obyvatelé domu ve vsi spotřebují – po vrstvách stravy.

const FOUNDED = dayIndexOf({ year: 500, month: 1, day: 1 });
const WINTER = dayIndexOf({ year: 510, month: 1, day: 15 });

function house(id: number, x: number, type: Dwelling['type'] = 'polozemnice'): Dwelling {
  return { id, type, builtDay: FOUNDED, condition: 1, position: { x, z: 0, rotation: 0 } };
}

function adult(
  id: number,
  dwellingId: number,
  sex: 'male' | 'female',
  extra: Partial<Person> = {},
): Person {
  return { id, bornDay: WINTER - 30 * 365, dwellingId, sex, ...extra };
}

/** Ves: dvorec (1) s rodem vojvody (vrstva 0) a tři chalupy (2–4) po dvou dospělých (vrstva 3). */
function manorVillage(): VillageState {
  const base = withBuiltFirstDwelling(
    foundVillage({ seed: 11, day: FOUNDED, dwellingPosition: { x: -500, z: 0, rotation: 0 } }),
  );
  base.dwellings = [house(1, 0, 'dvorec'), house(2, 40), house(3, 80), house(4, 120)];
  base.manorId = 1;
  base.people = [
    adult(1, 1, 'male', { spouseId: 2 }),
    adult(2, 1, 'female', { spouseId: 1 }),
    adult(3, 2, 'male'),
    adult(4, 2, 'female'),
    adult(5, 3, 'male'),
    adult(6, 3, 'female'),
    adult(7, 4, 'male'),
    adult(8, 4, 'female'),
  ];
  base.storesKg = 5000;
  base.grainPits = [];
  delete base.reservedSeedKg;
  // maso jen na příděl rodu (uzené se jí do konce masa – víc by dostali i ostatní) – vrstva 0 ho
  // dostane napřed; bez stád (zimní porážka), bez zásoby z porážky 1. 11. a bez ryb
  base.meatKg = 2;
  delete base.livestock;
  delete base.slaughterMeatKg;
  return withoutSmallGame(base);
}

describe('podíl domu na zásobách (houseShares)', () => {
  it('dvorec s rodem pána má většinu masa, chalupy víc obilí než dvorec', () => {
    const state = manorVillage();
    const shares = houseShares(state, WINTER);
    const manor = shares.get(1)!;
    expect(manor.meatKg).toBeGreaterThan(0.5);
    for (const id of [2, 3, 4]) {
      // stejně lidí, ale rod jí maso místo obilí
      expect(shares.get(id)!.grainKg).toBeGreaterThan(manor.grainKg);
    }
  });

  it('součet podílů přes obydlí je 1 pro každou potravinu, prázdné obydlí 0', () => {
    const state = manorVillage();
    state.dwellings.push(house(5, 160));
    state.cheeseKg = 50;
    state.wineL = 30;
    state.legumesKg = 80;
    const shares = houseShares(state, WINTER);
    expect(shares.get(5)).toEqual({ grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0, wineL: 0 });
    for (const food of HOUSE_FOODS) {
      const sum = [...shares.values()].reduce((s, share) => s + share[food], 0);
      expect(sum, food).toBeCloseTo(1, 9);
    }
  });

  it('potravina, kterou dnes nikdo nejí, podle potřeby jídla obyvatel', () => {
    const state = manorVillage();
    // dítě v chalupě 2 – menší potřeba jídla
    state.people.push({
      id: 9,
      bornDay: WINTER - 5 * 365,
      dwellingId: 2,
      fatherId: 3,
      motherId: 4,
    });
    // víno nikdo nepije, když ho ves nemá – podíl vína ze zásoby 0 jde podle potřeby jídla
    delete state.wineL;
    const { tiers } = tierMealOn(state, WINTER);
    const drunk = tiers.eaten.reduce((s, t) => s + (t.wineL ?? 0), 0);
    expect(drunk).toBe(0);
    const shares = houseShares(state, WINTER);
    const need = (ids: number[]): number =>
      ids.reduce(
        (s, id) =>
          s +
          foodNeedPerDay(
            state.people.find((p) => p.id === id)!,
            WINTER,
          ),
        0,
      );
    const all = need([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(shares.get(2)!.wineL).toBeCloseTo(need([3, 4, 9]) / all, 9);
    expect(shares.get(1)!.wineL).toBeCloseTo(need([1, 2]) / all, 9);
  });

  it('ves bez obyvatel v domech – prázdná mapa a nulové zásoby', () => {
    const state = manorVillage();
    // zakladatelé na staveništi – obydlí ještě nestojí
    for (const p of state.people) p.dwellingId = 99;
    expect(houseShares(state, WINTER).size).toBe(0);
    const zero: Record<HouseFood, number> = {
      grainKg: 0,
      legumesKg: 0,
      meatKg: 0,
      cheeseKg: 0,
      wineL: 0,
    };
    expect(houseStock(state, WINTER, 1)).toEqual(zero);
  });
});

describe('zásoby domu (houseStock)', () => {
  it('zrno bez jam, bez osiva a bez odneseného při útěku × podíl domu', () => {
    const state = manorVillage();
    state.storesKg = 1000;
    state.reservedSeedKg = 200;
    state.grainPits = [
      { id: 9, x: 200, z: 0, capacityKg: 300, grainKg: 300, state: 'sealed', dugDay: FOUNDED },
    ];
    state.meatKg = 40;
    state.cheeseKg = 60;
    state.legumesKg = 90;
    state.wineL = 12;
    const share = houseShares(state, WINTER).get(2)!;
    const stock = houseStock(state, WINTER, 2, { withoutSeed: true, keptGrainKg: 100 });
    expect(stock.grainKg).toBeCloseTo((1000 - 300 - 200 - 100) * share.grainKg, 9);
    expect(stock.meatKg).toBeCloseTo(40 * share.meatKg, 9);
    expect(stock.cheeseKg).toBeCloseTo(60 * share.cheeseKg, 9);
    expect(stock.legumesKg).toBeCloseTo(90 * share.legumesKg, 9);
    expect(stock.wineL).toBeCloseTo(12 * share.wineL, 9);
    // bez voleb osivo k zásobám domu patří (požár ho spálí)
    expect(houseStock(state, WINTER, 2).grainKg).toBeCloseTo((1000 - 300) * share.grainKg, 9);
  });
});
