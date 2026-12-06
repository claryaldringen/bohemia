import { describe, expect, it } from 'vitest';
import { DAIRY } from '../../livestock/dairy';
import { LEGUMES } from '../../rules/rules-fields';
import {
  DIET,
  PROTEIN,
  dietOf,
  fruitEnergy,
  meatEnergy,
  satiationParts,
  type Eaten,
  type SatiationParts,
} from '../diet';

// Rozpis nasycení po složkách stravy (diet.md – Co hráč vidí; Martin 6. 12. 2026, rozdělení návrh
// Clauda): nasycení = E × (0,60 + 0,34 × P + 0,06 × F); díl složky = 0,60 × její energie
// + 0,34 × E × její bílkoviny + 0,06 × E × ovoce (jen ovoce) – součet dílů = nasycení.

/** Potřeba energie 10 kg obilí za den. */
const NEED = 10;
/** Potřeba bílkovin k NEED – dospělí (180 kg obilí ročně, 60 kg × 1,6 g na den). */
const PROTEIN_NEED = (NEED / (180 / 365)) * ((PROTEIN.bodyKg.adult * PROTEIN.gPerKgBody) / 1000);

const NONE: Eaten = {
  grainKg: 0,
  meatKg: 0,
  fruitKg: 0,
  milkL: 0,
  milkProteinKg: 0,
  milkEnergy: 0,
  cheeseKg: 0,
  eggsKg: 0,
  legumesKg: 0,
  honeyKg: 0,
};

/** Bílkoviny snědeného (kg) – mléko podle druhu, sýr, maso, obilí, vejce, luštěniny. */
const proteinKg = (eaten: Eaten): number =>
  eaten.grainKg * PROTEIN.perKg.grain +
  eaten.meatKg * PROTEIN.perKg.meat +
  eaten.cheeseKg * PROTEIN.perKg.cheese +
  eaten.eggsKg * PROTEIN.perKg.eggs +
  eaten.legumesKg * PROTEIN.perKg.legumes +
  eaten.milkProteinKg;

const sum = (parts: SatiationParts): number =>
  Object.values(parts).reduce((total, part) => total + part, 0);

describe('satiationParts – kolik nasycení tvoří která složka stravy', () => {
  it('jen obilí: celé nasycení (≈ 80 %) je obilí, ostatní složky nula', () => {
    const eaten = { ...NONE, grainKg: NEED };
    const diet = dietOf(NEED, PROTEIN_NEED, eaten);
    const parts = satiationParts(diet, eaten);
    expect(parts.grain).toBeCloseTo(diet.satiation, 12);
    expect(parts.grain).toBeGreaterThan(0.76);
    expect(parts.grain).toBeLessThan(0.84);
    expect({ ...parts, grain: 0 }).toEqual({
      grain: 0,
      legumes: 0,
      freshMeat: 0,
      smokedMeat: 0,
      fish: 0,
      game: 0,
      milk: 0,
      cheese: 0,
      eggs: 0,
      fruit: 0,
      honey: 0,
      wine: 0,
    });
  });

  it('maso dá na jednotku energie víc nasycení než obilí (bílkoviny)', () => {
    const meatKg = 5;
    const eaten = { ...NONE, grainKg: NEED - meatEnergy(meatKg), meatKg };
    const diet = dietOf(NEED, PROTEIN_NEED, eaten);
    const parts = satiationParts(diet, eaten);
    expect(parts.smokedMeat / diet.shares.meat).toBeGreaterThan(parts.grain / diet.shares.grain);
    expect(sum(parts)).toBeCloseTo(diet.satiation, 12);
  });

  it('pestrá strava: součet dílů = nasycení, každá potravina svůj díl (maso po původu, mléko a sýr zvlášť)', () => {
    const eaten: Eaten = {
      grainKg: 6,
      meatKg: 1.2,
      freshMeatKg: 0.4,
      fruitKg: (0.03 * NEED) / fruitEnergy(1),
      milkL: 2,
      milkProteinKg: 0.066,
      milkEnergy: 0.4,
      cheeseKg: 0.3,
      eggsKg: 0.5,
      legumesKg: 0.8,
      honeyKg: 0.05,
      wineL: 0.3,
    };
    const diet = dietOf(NEED, PROTEIN_NEED, eaten);
    // 1,2 kg masa: 0,4 čerstvé (z toho 0,1 ryby), uzené 0,5 a z něj 0,2 zvěřina
    const meat = { freshKg: 0.3, smokedKg: 0.3, fishKg: 0.1 + 0.2, gameKg: 0.3 };
    const parts = satiationParts(diet, eaten, meat);
    expect(sum(parts)).toBeCloseTo(diet.satiation, 12);
    for (const key of Object.keys(parts) as (keyof SatiationParts)[]) {
      expect(parts[key]).toBeGreaterThan(0);
    }
    // med a víno jen energie – díl 0,60 × jejich podíl na energii (energie tu oříznutá není)
    expect(diet.energy).toBeLessThan(1);
    expect(parts.honey).toBeCloseTo(DIET.quality.base * (diet.shares.honey ?? 0), 12);
    expect(parts.wine).toBeCloseTo(DIET.quality.base * (diet.shares.wine ?? 0), 12);
    // mléko a sýr zvlášť: mléko energií a bílkovinami podle druhu, sýr DAIRY.cheeseEnergy a
    // DAIRY.cheeseProtein (energie tu oříznutá není, bílkoviny ano – dělí se podle kg)
    const shareOf = (energy: number): number => energy / NEED;
    expect(parts.milk).toBeCloseTo(
      DIET.quality.base * shareOf(eaten.milkEnergy) +
        DIET.quality.protein *
          diet.energy *
          diet.protein *
          (eaten.milkProteinKg / proteinKg(eaten)),
      12,
    );
    expect(parts.cheese).toBeCloseTo(
      DIET.quality.base * shareOf(eaten.cheeseKg * DAIRY.cheeseEnergy) +
        DIET.quality.protein *
          diet.energy *
          diet.protein *
          ((eaten.cheeseKg * DAIRY.cheeseProtein) / proteinKg(eaten)),
      12,
    );
    // maso po původu: díly jako kg (stejná energie i bílkoviny na kg)
    expect(parts.fish / parts.freshMeat).toBeCloseTo(meat.fishKg / meat.freshKg, 12);
    expect(parts.game / parts.smokedMeat).toBeCloseTo(meat.gameKg / meat.smokedKg, 12);
    // ovoce pod 5 % energie: díl ovoce = 0,60 × podíl + 0,06 × E × pokrytí ovoce
    expect(parts.fruit).toBeCloseTo(
      DIET.quality.base * diet.shares.fruit +
        DIET.quality.fruit * diet.energy * (diet.shares.fruit / DIET.fruitShare),
      12,
    );
  });

  it('oříznutá energie: díly energie se zmenší poměrně, součet = nasycení', () => {
    // 15 kg obilí a 3 kg luštěnin na potřebu 10 – energie 1,8 → 1
    const eaten = { ...NONE, grainKg: 15, legumesKg: 3 };
    const diet = dietOf(NEED, PROTEIN_NEED, eaten);
    expect(diet.energy).toBe(1);
    expect(diet.protein).toBe(1);
    const parts = satiationParts(diet, eaten);
    expect(sum(parts)).toBeCloseTo(diet.satiation, 12);
    const grainProtein = 15 * PROTEIN.perKg.grain;
    const legumesProtein = 3 * LEGUMES.protein;
    expect(parts.grain).toBeCloseTo(
      DIET.quality.base * (15 / 18) +
        DIET.quality.protein * (grainProtein / (grainProtein + legumesProtein)),
      12,
    );
  });

  it('oříznuté bílkoviny: díl bílkovin podle kg bílkovin složek, součet = nasycení', () => {
    const meatKg = 9.5;
    const eaten = { ...NONE, grainKg: NEED - meatEnergy(meatKg), meatKg };
    const diet = dietOf(NEED, PROTEIN_NEED, eaten);
    expect(diet.protein).toBe(1);
    const parts = satiationParts(diet, eaten);
    expect(sum(parts)).toBeCloseTo(DIET.quality.base + DIET.quality.protein, 12);
    const grainProtein = eaten.grainKg * PROTEIN.perKg.grain;
    const meatProtein = meatKg * PROTEIN.perKg.meat;
    expect(parts.smokedMeat).toBeCloseTo(
      DIET.quality.base * diet.shares.meat +
        (DIET.quality.protein * meatProtein) / (grainProtein + meatProtein),
      12,
    );
  });

  it('ovoce nad 5 % energie: díl ovoce z kvality nejvýš 0,06 × energie', () => {
    const fruitKg = (0.2 * NEED) / fruitEnergy(1);
    const eaten = { ...NONE, grainKg: NEED * 0.8, fruitKg };
    const diet = dietOf(NEED, PROTEIN_NEED, eaten);
    const parts = satiationParts(diet, eaten);
    expect(parts.fruit).toBeCloseTo(DIET.quality.base * 0.2 + DIET.quality.fruit, 12);
    expect(sum(parts)).toBeCloseTo(diet.satiation, 12);
  });

  it('bez původu masa: čerstvé maso dne je čerstvé maso, zbytek uzené', () => {
    const eaten = { ...NONE, grainKg: 8, meatKg: 1, freshMeatKg: 0.25 };
    const diet = dietOf(NEED, PROTEIN_NEED, eaten);
    const parts = satiationParts(diet, eaten);
    expect(parts.smokedMeat / parts.freshMeat).toBeCloseTo(3, 12);
    expect(parts.fish + parts.game).toBe(0);
    expect(sum(parts)).toBeCloseTo(diet.satiation, 12);
  });

  it('nikdo nejí (bez potřeby) – žádné díly', () => {
    expect(sum(satiationParts(dietOf(0, 0, NONE), NONE))).toBe(0);
  });
});
