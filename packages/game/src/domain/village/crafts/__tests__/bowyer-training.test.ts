import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { defenderRoster } from '../../../war/defenders';
import { fightStrength } from '../../../war/fight-strength';
import { WAR } from '../../../war/rules-war';
import { foundVillage } from '../../core/actions';
import { NO_CRAFTS } from '../../core/productivity';
import { advanceVillage } from '../../core/simulate';
import { harvestHandsDay } from '../../fields/harvest-hands';
import { trainLordDay } from '../../people/lord';
import { BOWYER, CRAFT_BASE } from '../../rules';
import type { Dwelling, Person, VillageState } from '../../types';
import { withBuiltFirstDwelling, withoutSmallGame } from '../../__tests__/village-fixtures';
import { applyHuntResult } from '../../wildlife/hunt';
import { bowyerTrainees } from '../bowyer';
import { newWorkshop, restingCrafters } from '../crafts';

// Výcvik a boj lukaře (archery.md – Lukař, bod 11–15; plán luku – Úloha 10).

// září: žádné žně ani okno setí, rod nepomáhá na poli
const DAY = dayIndexOf({ year: 600, month: 9, day: 15 });
const YEAR = 365.25;
const SHOP = 50;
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

/**
 * Ves s obydlenou dílnou lukaře (lukař 60 – 30 let, syn 61 – 12 let, žena 62) a rodem ze 4 mužů
 * s luky; zásoba luků a šípů je plná, takže lukař nemá co vyrábět a cvičí.
 */
function village(opts: { stocked?: boolean } = {}): VillageState {
  const stocked = opts.stocked ?? true;
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.people = [
    person(2, 30, 1, { line: true, hasBow: true }),
    person(3, 28, 1, { line: true, hasBow: true }),
    person(4, 20, 1, { line: true, hasBow: true }),
    person(5, 19, 1, { line: true, hasBow: true }),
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
    person(60, 30, SHOP, { practice: { bowyer: 5 }, hasBow: true }),
    person(61, 12, SHOP, { fatherId: 60 }),
    person(62, 28, SHOP, { sex: 'female', spouseId: 60 }),
  );
  s.crafts = { charcoalKg: 0, potteryKg: 100, arrowheads: 100_000 };
  s.arms = stocked ? { bows: 10, arrows: 20 * FULL } : { bows: 0, arrows: 0 };
  return withoutSmallGame(s);
}

const by = (s: VillageState, id: number): Person => s.people.find((p) => p.id === id)!;
const shopOf = (s: VillageState): Dwelling => s.dwellings.find((d) => d.id === SHOP)!;
/** Přírůstek dovednosti za den výcviku: `(strop − x) × gainPerHour × hodiny` (6 h, strop doma 50). */
const GAIN_6H = (50 - BOWYER.startBow) * 0.00047 * 6;

describe('výcvik lukaře (bowyerTrainees, trainLordDay)', () => {
  it('ve volný den dílna cvičí a do práce vsi nic nejde', () => {
    const s = village();
    expect(restingCrafters(s, DAY, NO_CRAFTS).get(SHOP)).toBe('training');
    const next = advanceVillage(s, DAY + 1, null);
    expect(shopOf(next).workshop!.activity).toBe('training');
    // nový lukař začíná na 20 a za den výcviku přibyde 6 h luku (boj a jízdu necvičí)
    const skills = by(next, 60).arms!;
    expect(skills.bow).toBeCloseTo(BOWYER.startBow + GAIN_6H, 6);
    expect(skills.combat).toBe(0);
    expect(skills.riding).toBe(0);
    // do práce vsi dnes nikdo z domácnosti dílny nešel
    expect(next.labor?.day).toBe(DAY + 1);
  });

  it('syn 10–13 let cvičí cvičným lukem (luk se nepočítá, strop 40), žena necvičí', () => {
    let s = village();
    for (let d = 1; d <= 3; d++) s = advanceVillage(s, DAY + d, null);
    const son = by(s, 61);
    expect(son.arms!.bow).toBeGreaterThan(BOWYER.startBow);
    expect(son.hasBow).toBeUndefined();
    expect(by(s, 62).arms).toBeUndefined();
    // strop do 13 let 40: i dlouhý výcvik syna nad 40 nedotáhne
    const boy = village();
    shopOf(boy).workshop!.activity = 'training';
    for (let d = 0; d < 3000; d++) trainLordDay(boy, DAY, 0);
    expect(by(boy, 61).arms!.bow).toBeLessThanOrEqual(40 + 1e-9);
    expect(by(boy, 61).arms!.bow).toBeGreaterThan(39);
    expect(bowyerTrainees(boy, DAY).map((t) => t.person.id)).toEqual([60, 61]);
  });

  it('ve dny výroby necvičí a zapomíná', () => {
    const s = village({ stocked: false });
    by(s, 60).arms = { bow: 40, combat: 0, riding: 0, best: { bow: 40, combat: 0, riding: 0 } };
    const next = advanceVillage(s, DAY + 1, null);
    expect(shopOf(next).workshop!.activity).toBe('producing');
    expect(by(next, 60).arms!.bow).toBeLessThan(40);
  });

  it('žně a okno setí, které ves nestíhá: lukař je na poli jako rod, necvičí', () => {
    const s = village();
    let harvest: number | null = null;
    for (let d = DAY - 60; d < DAY + 300 && harvest === null; d++) {
      if (harvestHandsDay(s, d)) harvest = d;
    }
    // bez polí ves žňový den nezná – pak ověřujeme jen, že `resting` dílnu z výcviku vyřadí
    if (harvest !== null) {
      expect(restingCrafters(s, harvest, NO_CRAFTS).get(SHOP)).toBe('resting');
    }
    const resting = village();
    shopOf(resting).workshop!.activity = 'resting';
    expect(bowyerTrainees(resting, DAY)).toEqual([]);
  });

  it('za rok cvičí-li každý druhý den ≈ 32, za 3 roky ≈ 44, doma nejvýš 50', () => {
    const s = village();
    const shop = shopOf(s).workshop!;
    const run = (days: number): number => {
      for (let d = 0; d < days; d++) {
        shop.activity = d % 2 === 0 ? 'training' : 'producing';
        trainLordDay(s, DAY + d, 0);
      }
      return by(s, 60).arms!.bow;
    };
    expect(Math.abs(run(365) - 32)).toBeLessThan(2);
    expect(Math.abs(run(730) - 44)).toBeLessThan(3);
    // každý den celé roky: strop doma 50
    shop.activity = 'training';
    for (let d = 0; d < 4000; d++) trainLordDay(s, DAY + d, 0);
    expect(by(s, 60).arms!.bow).toBeLessThanOrEqual(50 + 1e-9);
  });

  it('lovem lukař roste nad 50 až do 70, nový začíná na 20', () => {
    const s = village();
    const hunt = (hours: number): void => {
      applyHuntResult(s, DAY, {
        quarry: 'boar',
        killed: false,
        names: [],
        trained: [{ personId: 60, hours: { bow: hours, combat: 0, riding: 0 } }],
        casualties: [],
        horsesLost: [],
      });
    };
    hunt(1);
    expect(by(s, 60).arms!.bow).toBeCloseTo(BOWYER.startBow + (70 - BOWYER.startBow) * 0.00047, 6);
    for (let i = 0; i < 6000; i++) hunt(10);
    expect(by(s, 60).arms!.bow).toBeGreaterThan(60);
    expect(by(s, 60).arms!.bow).toBeLessThanOrEqual(70 + 1e-9);
  });
});

describe('síla lukaře při střelbě (Rozhodnutí plánu 14)', () => {
  it('nový lukař šípem ubere 6 (bowStrength 1,2), vycvičený doma 7,5, zblízka jako vesničan', () => {
    const s = village();
    const fresh = fightStrength(s, by(s, 60), DAY, null);
    expect(fresh.bow).toBe(true);
    expect(fresh.bowStrength).toBeCloseTo(1.2, 9);
    // šíp ubere `hitPerStrength × bowStrength × bowFactor` = 10 × 1,2 × ½ = 6
    expect(fresh.bowStrength! * WAR.combat.hitPerStrength * WAR.combat.bowFactor).toBeCloseTo(6, 9);
    // zblízka dál síla vesničana
    expect(fresh.strength).toBeLessThan(1);
    expect(fresh.line).toBe(false);
    // dovednost nového lukaře chybí = jako vesničan 20 (`aim.ts`)
    expect(fresh.bowSkill).toBeUndefined();
    by(s, 60).arms = { bow: 50, combat: 0, riding: 0 };
    const trained = fightStrength(s, by(s, 60), DAY, null);
    expect(trained.bowStrength).toBeCloseTo(1.5, 9);
    expect(trained.bowStrength! * WAR.combat.hitPerStrength * WAR.combat.bowFactor).toBeCloseTo(
      7.5,
      9,
    );
    expect(trained.bowSkill).toBe(50);
    // muž rodu bowStrength nemá (střílí svou silou)
    expect(fightStrength(s, by(s, 2), DAY, null).bowStrength).toBeUndefined();
    // vesničan s lukem mimo dílnu lukaře také ne
    const villager = person(70, 30, 1, { hasBow: true });
    s.people.push(villager);
    expect(fightStrength(s, villager, DAY, null).bowStrength).toBeUndefined();
  });

  it('obránce vsi: lukař má luk, skill a bowStrength; s prázdným toulcem jen luk bez šípů', () => {
    const s = village();
    by(s, 60).arms = { bow: 30, combat: 0, riding: 0 };
    const roster = defenderRoster(s, DAY);
    const bowyer = roster.find((d) => d.personId === 60)!;
    expect(bowyer).toMatchObject({ bow: true, line: false, bowSkill: 30 });
    expect(bowyer.bowStrength).toBeCloseTo(1.3, 9);
    expect(roster.find((d) => d.personId === 2)!.bowStrength).toBeUndefined();
    by(s, 60).quiver = 0;
    expect(defenderRoster(s, DAY).find((d) => d.personId === 60)).toMatchObject({
      bow: true,
      quiver: 0,
    });
  });
});
