import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { summarizeVillage } from '../../core/summary';
import { happinessParts, type HappinessParts } from '../happiness-parts';
import { happinessTarget, type HappinessFactors } from '../happiness';

// Rozpis štěstí v liště (Martin 7. 12. 2026: „Když v panelu rozkliknu ikonku štěstí, chtěl bych
// vidět panýlek, ve kterém bude nějaký přehled co štěstí přidává a co ubírá“; happiness.md – Co
// hráč vidí): body se znaménkem, součet = cíl.

const NONE: HappinessFactors = {
  hunger: 0,
  deaths: 0,
  crowding: 0,
  toil: 0,
  stores: 0,
  fruit: 0,
  meat: 0,
  honey: 0,
  sacred: 0,
  wool: 0,
  linen: 0,
};

const sum = (parts: HappinessParts): number =>
  Object.values(parts).reduce((total, value) => total + value, 0);

describe('happinessParts – rozpis cíle štěstí', () => {
  it('pohanská ves: plusy kladně, minusy záporně, nuly jsou nuly (ne −0), součet je cíl', () => {
    const f: HappinessFactors = {
      ...NONE,
      hunger: 4,
      deaths: 3.2,
      crowding: 1.5,
      toil: 2,
      stores: 5,
      fruit: 3.4,
      meat: 1.2,
      honey: 0.6,
      wine: 0.5,
      sacred: 12,
      wool: 0.7,
    };
    const parts = happinessParts(f);
    expect(parts).toEqual({
      base: 50,
      stores: 5,
      fruit: 3.4,
      meat: 1.2,
      honey: 0.6,
      wine: 0.5,
      sacred: 12,
      church: 0,
      hunger: -4,
      deaths: -3.2,
      crowding: -1.5,
      toil: -2,
      wool: -0.7,
      linen: 0,
      desecration: 0,
      clamp: 0,
    });
    expect(Object.is(parts.linen, -0)).toBe(false);
    expect(Object.is(parts.desecration, -0)).toBe(false);
    expect(sum(parts)).toBeCloseTo(happinessTarget(f), 9);
  });

  it('pohané a křesťané: posvátná místa a znesvěcení × podíl pohanů, kostel × podíl křesťanů', () => {
    const f: HappinessFactors = {
      ...NONE,
      stores: 5,
      sacred: 20,
      desecration: 8,
      church: 12,
      christianShare: 0.25,
    };
    const parts = happinessParts(f);
    expect(parts.sacred).toBeCloseTo(15, 9);
    expect(parts.desecration).toBeCloseTo(-6, 9);
    expect(parts.church).toBeCloseTo(3, 9);
    expect(parts.stores).toBe(5);
    expect(parts.clamp).toBe(0);
    expect(sum(parts)).toBeCloseTo(happinessTarget(f), 9);
  });

  it('ořez na 0–100: `clamp` je posun ořezem, součet včetně něj je cíl', () => {
    // pohané nad 100 – cíl 100, ne 50 + 40 + 5 + 5 + 3 + 2 = 105
    const over: HappinessFactors = { ...NONE, sacred: 40, stores: 5, fruit: 5, meat: 3, honey: 2 };
    expect(happinessParts(over).clamp).toBeCloseTo(-5, 9);
    expect(sum(happinessParts(over))).toBeCloseTo(100, 9);
    // hladová ves pod 0 – cíl 0
    const under: HappinessFactors = { ...NONE, hunger: 40, deaths: 20, crowding: 15 };
    expect(happinessParts(under).clamp).toBeCloseTo(25, 9);
    expect(sum(happinessParts(under))).toBeCloseTo(0, 9);
    // ořez jen u pohanů – posun váhou jejich podílu
    const mixed: HappinessFactors = { ...over, church: 0, christianShare: 0.5 };
    expect(happinessParts(mixed).clamp).toBeCloseTo(-2.5, 9);
    expect(sum(happinessParts(mixed))).toBeCloseTo(happinessTarget(mixed), 9);
  });
});

it('souhrn vsi nese rozpis cíle štěstí (`HappinessSummary.parts`) – součet je cíl', () => {
  const day = dayIndexOf({ year: 600, month: 10, day: 1 });
  const summary = summarizeVillage(
    foundVillage({ seed: 11, day, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
    day,
  );
  expect(summary.happiness.parts).toEqual(happinessParts(summary.happiness.factors));
  expect(sum(summary.happiness.parts)).toBeCloseTo(summary.happiness.target, 9);
});
