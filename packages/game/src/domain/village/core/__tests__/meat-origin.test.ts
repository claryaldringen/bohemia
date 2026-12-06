import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../actions';
import { NO_CRAFTS } from '../productivity';
import { PROTEIN, eatDiet, spoilMeat, type DietInput } from '../diet';
import { mealMeatOrigin } from '../meat-origin';
import { addMeatOrigin, takeVillageMeatKg, villageMeatOrigin } from '../meat-stocks';
import { advanceVillage } from '../simulate';
import { summarizeVillage } from '../summary';
import type { VillageState } from '../../types';

// Původ masa v zásobách pro rozpis nasycení (diet.md – Co hráč vidí; Martin 6. 12. 2026): ryby
// a zvěřina v čerstvém mase dne a v ostatním uzeném – jen evidence, jídlo ji nečte; snědené,
// vyuzené i ubrané se dělí poměrně.

/** Potřeba energie 10 kg obilí za den. */
const NEED = 10;
const PROTEIN_NEED = (NEED / (180 / 365)) * ((PROTEIN.bodyKg.adult * PROTEIN.gPerKgBody) / 1000);

function input(over: Partial<DietInput>): DietInput {
  return {
    grainKg: 1e6,
    meatKg: 0,
    fruitKg: 0,
    needPerDay: NEED,
    proteinNeedPerDay: PROTEIN_NEED,
    daysToHarvest: 100,
    daysToRot: 0,
    daysToMeatEnd: 100,
    potteryCoverage: NO_CRAFTS.pottery,
    ...over,
  };
}

const meatSum = (m: {
  freshKg: number;
  smokedKg: number;
  fishKg: number;
  gameKg: number;
}): number => m.freshKg + m.smokedKg + m.fishKg + m.gameKg;

describe('mealMeatOrigin – kolik snědeného masa byly ryby, zvěřina a maso z porážky', () => {
  it('čerstvé ryby a zvěřina se snědí poměrně, nesnědené se vyudí i s původem', () => {
    const meal = input({ freshMeatKg: 30 });
    const result = eatDiet(meal);
    const fresh = result.eaten.freshMeatKg ?? 0;
    expect(fresh).toBeGreaterThan(0);
    expect(fresh).toBeLessThan(30);
    const o = mealMeatOrigin(meal, result, undefined, { fishKg: 20, gameKg: 5 });
    expect(o.eaten.fishKg).toBeCloseTo((fresh * 20) / 30, 12);
    expect(o.eaten.gameKg).toBeCloseTo((fresh * 5) / 30, 12);
    expect(o.eaten.freshKg).toBeCloseTo((fresh * 5) / 30, 12);
    expect(o.eaten.smokedKg).toBe(0);
    expect(meatSum(o.eaten)).toBeCloseTo(result.eaten.meatKg, 12);
    // nesnědené čerstvé je v ostatním uzeném – i ryby a zvěřina z něj
    expect(o.smoked.fishKg).toBeCloseTo(((30 - fresh) * 20) / 30, 12);
    expect(o.smoked.gameKg).toBeCloseTo(((30 - fresh) * 5) / 30, 12);
  });

  it('uzení zachová původ: ryby a zvěřina v ostatním uzeném ubudou s jídlem poměrně', () => {
    // 50 kg uzeného, z toho 20 kg z porážky 1. 11. – ostatních 30 kg, třetina ryby, polovina zvěřina
    const meal = input({ meatKg: 50, slaughterMeatKg: 20 });
    const result = eatDiet(meal);
    const smoked = { fishKg: 10, gameKg: 15 };
    const o = mealMeatOrigin(meal, result, smoked, undefined);
    const otherLeft = result.meatKg - result.slaughterMeatKg;
    expect(otherLeft).toBeGreaterThan(0);
    expect(o.smoked.fishKg / otherLeft).toBeCloseTo(1 / 3, 12);
    expect(o.smoked.gameKg / otherLeft).toBeCloseTo(1 / 2, 12);
    expect(o.eaten.fishKg).toBeGreaterThan(0);
    expect(o.eaten.gameKg).toBeCloseTo(o.eaten.fishKg * 1.5, 12);
    expect(o.eaten.freshKg).toBe(0);
    expect(meatSum(o.eaten)).toBeCloseTo(result.eaten.meatKg, 12);
  });

  it('bez původu je snědené maso čerstvé a uzené z porážky', () => {
    const meal = input({ meatKg: 40, freshMeatKg: 2 });
    const result = eatDiet(meal);
    const o = mealMeatOrigin(meal, result, undefined, undefined);
    expect(o.eaten.fishKg).toBe(0);
    expect(o.eaten.gameKg).toBe(0);
    expect(o.eaten.freshKg).toBeCloseTo(result.eaten.freshMeatKg ?? 0, 12);
    expect(o.eaten.smokedKg).toBeCloseTo(result.eaten.meatKg - (result.eaten.freshMeatKg ?? 0), 12);
    expect(o.smoked).toEqual({ fishKg: 0, gameKg: 0 });
  });
});

describe('původ masa v zásobách vsi', () => {
  const stock = (): Pick<VillageState, 'meatKg' | 'slaughterMeatKg' | 'meatOrigin'> => ({
    meatKg: 100,
    slaughterMeatKg: 40,
    meatOrigin: { fishKg: 12, gameKg: 18 },
  });

  it('ubrané maso (oheň, prodej, kořist) ubere ryby a zvěřinu poměrně', () => {
    const s = stock();
    takeVillageMeatKg(s, 25);
    expect(s.meatKg).toBeCloseTo(75, 12);
    expect(s.meatOrigin!.fishKg).toBeCloseTo(9, 12);
    expect(s.meatOrigin!.gameKg).toBeCloseTo(13.5, 12);
    takeVillageMeatKg(s, 75);
    expect(s.meatOrigin).toBeUndefined();
  });

  it('původ nikdy nepřesáhne ostatní uzené', () => {
    expect(
      villageMeatOrigin({ meatKg: 50, slaughterMeatKg: 40, meatOrigin: { fishKg: 15, gameKg: 5 } }),
    ).toEqual({
      fishKg: 7.5,
      gameKg: 2.5,
    });
  });

  it('lov přidá zvěřinu do uzeného, ryby do čerstvého masa dne', () => {
    const s: Pick<VillageState, 'meatOrigin' | 'freshMeatOrigin'> = {};
    addMeatOrigin(s, 'smoked', 'game', 45);
    addMeatOrigin(s, 'fresh', 'fish', 3);
    addMeatOrigin(s, 'fresh', 'fish', 2);
    expect(s.meatOrigin).toEqual({ fishKg: 0, gameKg: 45 });
    expect(s.freshMeatOrigin).toEqual({ fishKg: 5, gameKg: 0 });
  });

  it('1. 9. se uzené zkazí i s rybami a zvěřinou', () => {
    const s = {
      ...foundVillage({ seed: 3, day: 0, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
      ...stock(),
    };
    expect(spoilMeat(s, dayIndexOf({ year: 503, month: 9, day: 1 }))).not.toBeNull();
    expect(s.meatOrigin).toBeUndefined();
  });
});

describe('původ masa simulaci neovlivní a lišta ho ukáže', () => {
  const DAY = dayIndexOf({ year: 503, month: 4, day: 12 });
  const found = (): VillageState => ({
    ...foundVillage({ seed: 3, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
    meatKg: 60,
  });
  const strip = (s: VillageState): string =>
    JSON.stringify({ ...s, meatOrigin: undefined, freshMeatOrigin: undefined });

  it('ves s rybami a zvěřinou v uzeném jí a žije stejně jako bez nich', () => {
    const plain = advanceVillage(found(), DAY + 40, null);
    const marked = advanceVillage(
      { ...found(), meatOrigin: { fishKg: 25, gameKg: 20 } },
      DAY + 40,
      null,
    );
    expect(strip(marked)).toBe(strip(plain));
  });

  it('ves jí uzené ryby a zvěřinu → v rozpisu nasycení řádky Ryby a Zvěřina, součet = nasycení', () => {
    const s = { ...found(), meatOrigin: { fishKg: 36, gameKg: 24 } };
    const summary = summarizeVillage(s, DAY);
    const parts = summary.satiationParts;
    expect(parts.fish).toBeGreaterThan(0);
    expect(parts.game).toBeCloseTo(parts.fish * (24 / 36), 12);
    expect(parts.smokedMeat).toBe(0);
    const total = Object.values(parts).reduce((sum, part) => sum + part, 0);
    expect(total).toBeCloseTo(summary.satiation, 12);
  });
});
