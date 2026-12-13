import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../calendar';
import { foundVillage } from '../../village/core/actions';
import { withBuiltFirstDwelling } from '../../village/__tests__/village-fixtures';
import { yearlyCommonLabor } from '../../village/buildings/dwellings';
import { ageGroup } from '../../village/people/people';
import type { VillageState } from '../../village/types';
import { noMacroGoods, type MacroSpare } from '../macro';
import { stockGrowth, sumSpare, villageInventory } from '../stock';

// Skutečné zásoby vsi (záložka Doména – roční přírůstek; Martin 13. 12. 2026: „prostě spočítej
// přírůstek obce za rok“): všech 16 položek tabulky, ne „nad pojistku“.

const DAY = dayIndexOf({ year: 600, month: 12, day: 31 });

function village(): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 11, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.lastDay = DAY;
  s.storesKg = 4_345.6;
  s.sheaves = { ...(s.sheaves ?? { legumesKg: 0 }), grainKg: 500 };
  s.woodLogs = 36.9;
  s.stoneM3 = 4.5;
  s.wineL = 120.4;
  s.coins = 17;
  s.gold = 12.7;
  return s;
}

describe('villageInventory', () => {
  it('vezme skutečné zásoby vsi – obilí i ve snopech, klády, kámen, víno, mince a zlato', () => {
    const stock = villageInventory(village(), DAY);
    expect(stock.grainKg).toBe(4_845);
    expect(stock.logs).toBe(36);
    expect(stock.stoneM3).toBe(4);
    expect(stock.wineL).toBe(120);
    expect(stock.coins).toBe(17);
    expect(stock.goldG).toBe(12);
  });

  it('lidé: dospělí muži a ženy (i starci) a rodiny = ženatí muži se ženou ve vsi', () => {
    const s = village();
    const stock = villageInventory(s, DAY);
    const grown = s.people.filter((p) => ageGroup(p, DAY) !== 'child');
    expect(stock.people.men).toBe(grown.filter((p) => p.sex === 'male').length);
    expect(stock.people.women).toBe(grown.filter((p) => p.sex === 'female').length);
    const husbands = new Set(
      s.people.filter((p) => p.sex === 'female' && p.spouseId !== undefined).map((p) => p.spouseId),
    );
    expect(stock.people.families).toBe(husbands.size);
    expect(stock.people.men).toBeGreaterThan(0);
  });

  it('robota = společná práce vsi za rok (bez odečtu rozestavěných staveb)', () => {
    const s = village();
    s.commonLaborYearly = 3.25;
    expect(villageInventory(s, DAY).laborDays).toBe(Math.floor(yearlyCommonLabor(s) * 365));
  });

  it('vstupní stav nemění', () => {
    const s = village();
    const before = JSON.stringify(s);
    villageInventory(s, DAY);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('stockGrowth a sumSpare', () => {
  function spare(grainKg: number, men: number, laborDays: number): MacroSpare {
    return {
      ...noMacroGoods(),
      grainKg,
      cattle: { cows: 2, youngOxen: 1, trainedOxen: 0 },
      people: { families: 1, men, women: 2 },
      laborDays,
    };
  }

  it('přírůstek je rozdíl po položkách, úbytek je záporný', () => {
    const growth = stockGrowth(spare(1_000, 5, 300), spare(1_500, 3, 200));
    expect(growth.grainKg).toBe(-500);
    expect(growth.people).toEqual({ families: 0, men: 2, women: 0 });
    expect(growth.laborDays).toBe(100);
    expect(growth.cattle).toEqual({ cows: 0, youngOxen: 0, trainedOxen: 0 });
  });

  it('součet sečte i záporné hodnoty', () => {
    const total = sumSpare([spare(-200, 1, 10), spare(500, 2, -5)]);
    expect(total.grainKg).toBe(300);
    expect(total.people.men).toBe(3);
    expect(total.laborDays).toBe(5);
    expect(total.cattle.cows).toBe(4);
  });
});
