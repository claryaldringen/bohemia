import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { WAR } from '../../../war/rules-war';
import { foundVillage } from '../../core/actions';
import { NO_CRAFTS } from '../../core/productivity';
import { ARROWHEAD, CRAFT_BASE } from '../../rules';
import type { Dwelling, Person, VillageState } from '../../types';
import { withBuiltFirstDwelling, withoutSmallGame } from '../../__tests__/village-fixtures';
import { arrowheadBarsKg, arrowheadsWanted } from '../arrowheads';
import { bowyerTargets } from '../bowyer';
import { newWorkshop, restingCrafters, workCrafts } from '../crafts';

// Hroty od kováře (archery.md – Pravidla 6.10; plán luku – Úloha 9): kovář vlastní vsi kove hroty
// jako zakázku před nástroji; kolik jich lukař potřebuje, říká `arrowheadsWanted`.

const DAY = dayIndexOf({ year: 600, month: 9, day: 15 });
const YEAR = 365.25;
const SHOP = 50;
const SMITH = 51;
const FULL = WAR.archery.quiver;

const person = (
  id: number,
  years: number,
  dwellingId: number,
  extra: Partial<Person> = {},
): Person => ({
  id,
  bornDay: DAY - Math.ceil(years * YEAR),
  dwellingId,
  sex: 'male',
  ...extra,
});

/** Ves s dílnou lukaře (jako v `bowyer.test.ts`), rodem ze 4 mužů bez luku; bez kováře. */
function village(): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.people = [
    person(2, 30, 1, { line: true }),
    person(3, 28, 1, { line: true }),
    person(4, 20, 1, { line: true }),
    person(5, 19, 1, { line: true }),
    person(6, 40, 1, { sex: 'female' }),
  ];
  s.constructions = [];
  s.storesKg = 50_000;
  s.lastDay = DAY;
  s.nextId = 100;
  const shop: Dwelling = {
    id: SHOP,
    type: CRAFT_BASE.bowyer,
    builtDay: DAY,
    condition: 1,
    position: { x: 40, z: 0, rotation: 0 },
    workshop: { ...newWorkshop('bowyer'), skillTracked: true },
  };
  s.dwellings.push(shop);
  s.people.push(
    person(60, 30, SHOP, { practice: { bowyer: 5 } }),
    person(62, 28, SHOP, { sex: 'female', spouseId: 60 }),
  );
  s.crafts = { charcoalKg: 0, potteryKg: 100 };
  return withoutSmallGame(s);
}

/** Totéž s kovárnou (kovář s ženou) a zásobou hřiven a uhlí. */
function withSmith(bars = 100, charcoal = 100): VillageState {
  const s = village();
  s.dwellings.push({
    id: SMITH,
    type: CRAFT_BASE.smith,
    builtDay: DAY,
    condition: 1,
    position: { x: -40, z: 0, rotation: 0 },
    workshop: { ...newWorkshop('smith'), skillTracked: true, activity: 'producing' },
  });
  s.people.push(
    person(70, 35, SMITH, { practice: { smith: 5 }, spouseId: 71 }),
    person(71, 33, SMITH, { sex: 'female', spouseId: 70 }),
  );
  s.crafts = { charcoalKg: charcoal, potteryKg: 100, ironBarsKg: bars };
  return s;
}

describe('potřeba hrotů (arrowheadsWanted)', () => {
  it('hrot na každý šíp, který lukaři chybí, bez hrotů v dílně', () => {
    const s = village();
    const arrows = bowyerTargets(s, DAY).arrows;
    expect(arrows).toBe(10 * FULL);
    expect(arrowheadsWanted(s, DAY)).toBe(arrows);
    s.crafts!.arrowheads = 100;
    expect(arrowheadsWanted(s, DAY)).toBe(arrows - 100);
    s.crafts!.arrowheads = 5000;
    expect(arrowheadsWanted(s, DAY)).toBe(0);
  });

  it('ves bez lukaře hroty nechce', () => {
    const s = village();
    s.dwellings = s.dwellings.filter((d) => d.id !== SHOP);
    expect(arrowheadsWanted(s, DAY)).toBe(0);
  });

  it('hřivny na hroty: 8 g železa z 1,2 kg hřiven na kg', () => {
    expect(arrowheadBarsKg(240)).toBeCloseTo(((240 * ARROWHEAD.ironG) / 1000) * 1.2, 9);
  });
});

describe('kovář kove hroty (workCrafts)', () => {
  const forgeDay = (s: VillageState): number => {
    const days = workCrafts(s, DAY, null, NO_CRAFTS);
    return days.find((d) => d.dwellingId === SMITH)!.making;
  };

  it('před nástroji: hroty z hřiven a uhlí (2,5 kg uhlí na kg), 20 za člověkoden', () => {
    const s = withSmith();
    const made = forgeDay(s);
    const heads = s.crafts!.arrowheads ?? 0;
    expect(heads).toBeGreaterThan(0);
    expect(heads / ARROWHEAD.perManDay).toBeCloseTo(made, 6);
    expect(100 - s.crafts!.ironBarsKg!).toBeCloseTo(arrowheadBarsKg(heads), 6);
    expect(100 - s.crafts!.charcoalKg).toBeCloseTo(((heads * ARROWHEAD.ironG) / 1000) * 2.5, 6);
    // celý den kování šel na hroty – nástroje nepřibyly
    expect(s.toolEquipmentKg ?? 0).toBe(0);
  });

  it('240 hrotů za 12 čd (lukař z nich rovnou dělá šípy), víc kovář nekove', () => {
    const s = withSmith(1000, 1000);
    for (let d = 0; d < 40; d++) workCrafts(s, DAY + d, null, NO_CRAFTS);
    // hroty = šípy, které lukař udělal, a hroty, které čekají v dílně
    expect((s.arms?.arrows ?? 0) + (s.crafts!.arrowheads ?? 0)).toBe(240);
    // kovář kove i nástroje – hřivny ubyly aspoň o hroty
    expect(1000 - s.crafts!.ironBarsKg!).toBeGreaterThanOrEqual(arrowheadBarsKg(240));
    expect(arrowheadsWanted(s, DAY + 40)).toBe(0);
  });

  it('bez hřiven a uhlí hroty nevzniknou', () => {
    const s = withSmith(0, 0);
    workCrafts(s, DAY, null, NO_CRAFTS);
    expect(s.crafts!.arrowheads ?? 0).toBe(0);
  });

  it('ves bez lukaře hroty nekove', () => {
    const s = withSmith();
    s.dwellings = s.dwellings.filter((d) => d.id !== SHOP);
    forgeDay(s);
    expect(s.crafts!.arrowheads ?? 0).toBe(0);
  });

  it('kovář s hroty k ukování neodpočívá, bez nich s plnými zásobami ano', () => {
    const s = withSmith();
    s.toolEquipmentKg = 10_000;
    s.crafts!.ironBarsKg = 10_000;
    expect(restingCrafters(s, DAY, NO_CRAFTS).get(SMITH)).toBeUndefined();
    s.dwellings = s.dwellings.filter((d) => d.id !== SHOP);
    expect(restingCrafters(s, DAY, NO_CRAFTS).get(SMITH)).toBe('resting');
  });
});
