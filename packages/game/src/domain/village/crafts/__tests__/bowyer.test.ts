import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { WAR } from '../../../war/rules-war';
import { foundVillage } from '../../core/actions';
import { NO_CRAFTS } from '../../core/productivity';
import { advanceVillage } from '../../core/simulate';
import { isVillageArcher } from '../../people/archers';
import { BOWYER, CRAFT_BASE } from '../../rules';
import { STEWARD_CRAFTS } from '../../rules/rules-steward';
import type { Dwelling, Person, VillageState } from '../../types';
import { withBuiltFirstDwelling, withoutSmallGame } from '../../__tests__/village-fixtures';
import { bowyerTargets, workBowyer } from '../bowyer';
import { newWorkshop, restingCrafters, type WorkshopLabor } from '../crafts';

// Lukař – dílna, výroba luků a šípů (archery.md – Pravidla 6; plán luku – Úloha 8).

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

/** Ves s obydlenou dílnou lukaře (lukař 30 let s praxí 5 let a syn 12 let) a rodem ze 4 mužů bez luku. */
function village(opts: { arrowheads?: number; heads?: boolean } = {}): VillageState {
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
    person(61, 12, SHOP, { fatherId: 60 }),
    person(62, 28, SHOP, { sex: 'female', spouseId: 60 }),
  );
  s.crafts = { charcoalKg: 0, potteryKg: 100, arrowheads: opts.arrowheads ?? 100_000 };
  return withoutSmallGame(s);
}

const labor = (craft: number, skill = 1): WorkshopLabor => ({
  capacity: craft,
  dailyMin: 0,
  craft,
  light: 0,
  harvest: 0,
  skill,
});

const shopOf = (s: VillageState): Dwelling => s.dwellings.find((d) => d.id === SHOP)!;

describe('střelci vsi', () => {
  it('muž domácnosti dílny lukaře od 14 let je střelec, chlapec, žena a vesničan ne', () => {
    const s = village();
    const yes = (id: number): boolean =>
      isVillageArcher(
        s,
        s.people.find((p) => p.id === id)!,
        DAY,
      );
    expect([60, 61, 62, 2].map(yes)).toEqual([true, false, false, true]);
    const villager = person(70, 30, 1);
    s.people.push(villager);
    expect(isVillageArcher(s, villager, DAY)).toBe(false);
  });
});

describe('potřeba vsi (bowyerTargets)', () => {
  it('rod se 4 muži a lukař: 5 luků a 240 šípů (toulce a zásoba)', () => {
    expect(bowyerTargets(village(), DAY)).toEqual({ bows: 5, arrows: 10 * FULL });
  });

  it('zásoba a toulce v ruce se odečtou, syn rodu, kterému do roka bude 14, dostane luk předem', () => {
    const s = village();
    for (const p of s.people.filter((q) => q.line)) {
      p.hasBow = true;
      if (p.id === 2) p.quiver = 4;
    }
    s.people.push(person(7, 13.5, 1, { line: true }));
    s.people.push(person(8, 9, 1, { line: true }));
    s.arms = { bows: 1, arrows: 50 };
    // luky: lukař + chlapec 13,5 let – zásoba 1 = 1; šípy: (24 × 5 − (4 × 24 − 20)) + 24 × 5 − 50
    expect(bowyerTargets(s, DAY)).toEqual({ bows: 1, arrows: 120 - 76 + 120 - 50 });
  });

  it('ves bez střelců nic nepotřebuje', () => {
    const s = village();
    s.people = s.people.filter((p) => !p.line && p.dwellingId !== SHOP);
    expect(bowyerTargets(s, DAY)).toEqual({ bows: 0, arrows: 0 });
  });
});

describe('výroba (workBowyer)', () => {
  it('vyučený lukař dělá potřebu 5 luků a 240 šípů 17 dní, nový (50 %) dvakrát déle', () => {
    for (const [skill, days] of [
      [1, 17],
      [0.5, 34],
    ] as const) {
      const s = village();
      let made = 0;
      for (let i = 0; i < days + 3; i++) {
        const t = bowyerTargets(s, DAY);
        if (t.bows === 0 && t.arrows === 0) break;
        workBowyer(s, DAY + i, shopOf(s), labor(1, skill));
        made++;
      }
      expect(made).toBe(days);
      expect(s.arms).toMatchObject({ bows: 5, arrows: 240 });
    }
  });

  it('pořadí: napřed luky, šípy až po nich; hotové jde do zásoby vsi', () => {
    const s = village();
    workBowyer(s, DAY, shopOf(s), labor(3));
    expect(s.arms?.bows).toBe(3);
    expect(s.arms?.arrows ?? 0).toBe(0);
    workBowyer(s, DAY + 1, shopOf(s), labor(3));
    expect(s.arms?.bows).toBe(5);
    // 3 čd = 2 na luky + 1 čd = 20 šípů
    expect(s.arms?.arrows).toBe(20);
    expect(s.crafts?.arrowheads).toBe(100_000 - 20);
  });

  it('zlomek práce se přenáší do dalšího dne', () => {
    const s = village();
    workBowyer(s, DAY, shopOf(s), labor(0.6));
    expect(s.arms?.bows ?? 0).toBe(0);
    workBowyer(s, DAY + 1, shopOf(s), labor(0.6));
    expect(s.arms?.bows).toBe(1);
  });

  it('bez hrotů jen luky, pak Čeká na hroty (no-heads)', () => {
    const s = village({ arrowheads: 0 });
    expect(workBowyer(s, DAY, shopOf(s), labor(5))).toBe('producing');
    expect(s.arms).toMatchObject({ bows: 5 });
    expect(s.arms?.arrows ?? 0).toBe(0);
    expect(workBowyer(s, DAY + 1, shopOf(s), labor(5))).toBe('no-heads');
    expect(s.arms?.arrows ?? 0).toBe(0);
  });

  it('šípů je nejvýš tolik, kolik je hrotů', () => {
    const s = village({ arrowheads: 7 });
    s.arms = { bows: 5 };
    workBowyer(s, DAY, shopOf(s), labor(5));
    expect(s.arms?.arrows).toBe(7);
    expect(s.crafts?.arrowheads).toBe(0);
  });
});

describe('den dílny (restingCrafters, advanceVillage)', () => {
  const today = (s: VillageState): string | undefined =>
    restingCrafters(s, DAY, NO_CRAFTS).get(SHOP);

  it('co je k výrobě, dílna pracuje; plná zásoba = cvičí luk (training)', () => {
    const s = village();
    expect(today(s)).toBeUndefined();
    for (const p of s.people) if (isVillageArcher(s, p, DAY)) p.hasBow = true;
    s.arms = { bows: 1 + 1, arrows: 10 * FULL };
    expect(today(s)).toBe('training');
  });

  it('bez hrotů a bez luků k dělání čeká na hroty a pracuje se vsí', () => {
    const s = village({ arrowheads: 0 });
    s.arms = { bows: 5 };
    expect(today(s)).toBe('no-heads');
  });

  it('syn od 10 let se učí, hotové luky jdou do zásoby, vcelku = po dnech', () => {
    const whole = advanceVillage(village(), DAY + 20, null);
    let stepped = village();
    for (let d = 1; d <= 20; d++) stepped = advanceVillage(stepped, DAY + d, null);
    expect(stepped.arms).toEqual(whole.arms);
    expect(shopOf(stepped).workshop).toEqual(shopOf(whole).workshop);
    expect(whole.people.find((p) => p.id === 61)!.practice?.bowyer ?? 0).toBeGreaterThan(0);
    // hotové luky ráno dostanou střelci bez luku (nejstarší první: lukař 60 a rod), zbytek leží
    // v zásobě – za 20 dní jich lukař udělá aspoň 5
    const armed = whole.people.filter((p) => p.hasBow === true).length;
    expect(armed + (whole.arms?.bows ?? 0)).toBe(5);
    expect(armed).toBeGreaterThan(0);
  });

  it('správce dílnu lukaře nestaví a dílna má cenu jako tesař', () => {
    expect(STEWARD_CRAFTS).not.toContain('bowyer');
    expect(CRAFT_BASE.bowyer).toBe(CRAFT_BASE.carpenter);
    expect(BOWYER.bowManDays / BOWYER.arrowManDays).toBe(20);
  });
});
