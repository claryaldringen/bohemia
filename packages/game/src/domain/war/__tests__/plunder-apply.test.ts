import { describe, expect, it } from 'vitest';
import type { HouseStock } from '../../village/core/house-stores';
import { applyInboxDay, type VillageEvent } from '../../village/core/inbox';
import type { GrainPit, VillageState } from '../../village/types';
import { DAY, dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import { applyHousePlunder, applyPileBack } from '../plunder-apply';
import { applyCampaignReturn, lootTotals, noLoot, sumLoot } from '../raid-apply';

// Vyplenění domu a hromada zpět ve vsi (groups.md – řádky 61 a 64, Útok na dům – rozhodnutí plánu
// 7 a 8; plán 2026-12-09-house-plunder – Úloha 3).

const food = (part: Partial<HouseStock>): HouseStock => ({
  grainKg: 0,
  legumesKg: 0,
  meatKg: 0,
  cheeseKg: 0,
  wineL: 0,
  ...part,
});

const sealedPit = (grainKg: number): GrainPit =>
  ({ id: 1, state: 'sealed', grainKg, filledDay: DAY - 10 }) as GrainPit;

function stocked(extra: Partial<VillageState> = {}): VillageState {
  return village([kin({ id: 1, age: 30, sex: 'male', home: 1 })], [dwelling(1), dwelling(2)], {
    storesKg: 500,
    legumesKg: 40,
    meatKg: 30,
    cheeseKg: 20,
    wineL: 12,
    ...extra,
  });
}

const event = (seq: number, body: VillageEvent['body']): VillageEvent => ({
  id: `e${seq}`,
  villageId: 'v',
  day: DAY + 1,
  seq,
  body,
});

describe('vyplenění domu (applyHousePlunder)', () => {
  it('vynesené ubude ze zásob', () => {
    const v = stocked({ slaughterMeatKg: 15 });
    applyHousePlunder(v, DAY + 1, {
      journeyId: 'j1',
      dwellingId: 1,
      food: food({ grainKg: 120, legumesKg: 4, meatKg: 10, cheeseKg: 2, wineL: 5 }),
    });
    expect(v.storesKg).toBeCloseTo(380, 9);
    expect(v.legumesKg).toBeCloseTo(36, 9);
    expect(v.meatKg).toBeCloseTo(20, 9);
    // zásoba z porážky ubude poměrně jako ostatní uzené (`takeVillageMeatKg`)
    expect(v.slaughterMeatKg).toBeCloseTo(10, 9);
    expect(v.cheeseKg).toBeCloseTo(18, 9);
    expect(v.wineL).toBeCloseTo(7, 9);
  });

  it('zrno nesáhne do jam', () => {
    const v = stocked({ storesKg: 500, grainPits: [sealedPit(400)] });
    applyHousePlunder(v, DAY + 1, { journeyId: 'j1', dwellingId: 1, food: food({ grainKg: 300 }) });
    // mimo jámy je jen 100 kg – jáma zůstane zapečetěná a plná
    expect(v.storesKg).toBeCloseTo(400, 9);
    expect(v.grainPits![0]).toMatchObject({ state: 'sealed', grainKg: 400 });
  });

  it('nic pod nulu', () => {
    const v = stocked();
    const events = applyHousePlunder(v, DAY + 1, {
      journeyId: 'j1',
      dwellingId: 1,
      food: food({ grainKg: 900, legumesKg: 90, meatKg: 90, cheeseKg: 90, wineL: 90 }),
    });
    expect([v.storesKg, v.legumesKg, v.meatKg, v.cheeseKg, v.wineL]).toEqual([0, 0, 0, 0, 0]);
    // do kroniky jde, co opravdu ubylo
    expect(events).toEqual([
      {
        day: DAY + 1,
        kind: 'house-plundered',
        dwellingId: 1,
        food: food({ grainKg: 500, legumesKg: 40, meatKg: 30, cheeseKg: 20, wineL: 12 }),
      },
    ]);
  });

  it('kronika house-plundered jednou za den a dům', () => {
    const v = stocked();
    const chronicle = applyInboxDay(v, DAY + 1, [
      event(1, {
        kind: 'house-plunder',
        journeyId: 'j1',
        dwellingId: 1,
        food: food({ grainKg: 25 }),
      }),
      event(2, {
        kind: 'house-plunder',
        journeyId: 'j1',
        dwellingId: 2,
        food: food({ meatKg: 5 }),
      }),
      event(3, {
        kind: 'house-plunder',
        journeyId: 'j1',
        dwellingId: 1,
        food: food({ grainKg: 20, wineL: 5 }),
      }),
    ]);
    expect(chronicle).toEqual([
      {
        day: DAY + 1,
        kind: 'house-plundered',
        dwellingId: 1,
        food: food({ grainKg: 45, wineL: 5 }),
      },
      { day: DAY + 1, kind: 'house-plundered', dwellingId: 2, food: food({ meatKg: 5 }) },
    ]);
    expect(v.storesKg).toBeCloseTo(455, 9);
  });

  it('nic nevynesli – bez kroniky', () => {
    const v = stocked();
    expect(
      applyHousePlunder(v, DAY + 1, { journeyId: 'j1', dwellingId: 1, food: food({}) }),
    ).toEqual([]);
  });
});

describe('hromada zpět (applyPileBack)', () => {
  it('pile-back přičte i víno', () => {
    const v = village([kin({ id: 1, age: 30, sex: 'male', home: 1 })], [dwelling(1)], {
      storesKg: 100,
    });
    const chronicle = applyInboxDay(v, DAY + 1, [
      event(1, {
        kind: 'pile-back',
        journeyId: 'j1',
        dwellingId: 1,
        food: food({ grainKg: 50, legumesKg: 3, meatKg: 4, cheeseKg: 2, wineL: 6 }),
      }),
    ]);
    expect(chronicle).toEqual([]);
    expect(v.storesKg).toBeCloseTo(150, 9);
    expect([v.legumesKg, v.meatKg, v.cheeseKg, v.wineL]).toEqual([3, 4, 2, 6]);
  });

  it('záporné ani prázdné nic nezmění', () => {
    const v = stocked();
    applyPileBack(v, DAY + 1, { journeyId: 'j1', dwellingId: 1, food: food({ grainKg: -5 }) });
    expect(v.storesKg).toBe(500);
    expect(v.wineL).toBe(12);
  });
});

describe('víno v kořisti', () => {
  it('campaign-return s vínem přičte wineL', () => {
    const v = village([kin({ id: 1, age: 30, sex: 'male', home: 1 })]);
    applyCampaignReturn(v, DAY + 10, {
      campaignId: 'c1',
      back: [],
      wounded: [],
      fallen: [],
      loot: { ...noLoot(), grainKg: 10, wineL: 8 },
    });
    expect(v.storesKg).toBe(10);
    expect(v.wineL).toBe(8);
  });

  it('lootTotals počítá víno do kg, sumLoot ho sečte', () => {
    const loot = { ...noLoot(), grainKg: 10, meatKg: 2, wineL: 3 };
    expect(lootTotals(loot).foodKg).toBe(15);
    expect(sumLoot(loot, { ...noLoot(), wineL: 4 }).wineL).toBe(7);
    // kořist bez vína zůstane bez něj (starší body a výsledky)
    expect(sumLoot(noLoot(), noLoot())).toEqual(noLoot());
  });
});
