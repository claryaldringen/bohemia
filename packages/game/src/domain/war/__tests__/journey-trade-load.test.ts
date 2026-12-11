import { describe, expect, it } from 'vitest';
import { CARTS } from '../../village/rules';
import { newJourney } from '../journey';
import {
  carriedForTrade,
  loadPurchase,
  purchaseFits,
  roomForPurchase,
  unloadGoods,
} from '../journey-trade-load';
import type { JourneyRecruit, JourneyState } from '../journey-types';
import { WAR } from '../rules-war';
import { LAUNCH, world as clock } from './campaign-fixtures';
import { msOfTick } from '../ticks';

// Nosnost a nakládka obchodu skupiny (groups.md – Obchod skupiny ve vsi; plán
// 2026-12-11-group-trade – Úloha 3, Rozhodnutí plánu 2 a 9): jídlo do `foodKg`, kořist do
// `lootFood` a `lootKg`, ostatní zboží do nákladu stáda; co se nevejde, nekupuje se.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };

function recruit(personId: number, foodKg: number): JourneyRecruit {
  return {
    ref: { villageId: 'lhota', personId },
    lord: personId === 1,
    strength: 1,
    fight: 50,
    foodKg,
  };
}

/** Tři lidé v jednom hloučku, každý s jídlem `foodKg`. */
function trio(foodKg = 5): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: [1, 2, 3].map((id) => recruit(id, foodKg)),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
}

const groups = (s: JourneyState): number[] => s.groups.map((g) => g.id);

describe('carriedForTrade a roomForPurchase', () => {
  it('jídlo na cestu je obilí, kořist se bere v podílu, který nesou hloučky', () => {
    const s = trio(5);
    s.lootFood = { grainKg: 6, legumesKg: 0, meatKg: 0, cheeseKg: 0, waxKg: 3 };
    for (const m of s.members) m.lootKg = 3;
    const carried = carriedForTrade(s, groups(s));
    expect(carried.grain).toBeCloseTo(15 + 6, 9);
    expect(carried.wax).toBeCloseTo(3, 9);
    expect(carried.coins).toBeUndefined();
  });

  it('mince a zlato v nákladu stáda se nenesou ani nezabírají místo', () => {
    const s = trio(0);
    s.herd = {
      group: s.groups[0]!.id,
      livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 },
      goods: { coins: 400, gold: 20, ironBars: 4 },
    };
    const carried = carriedForTrade(s, groups(s));
    expect(carried.coins).toBeUndefined();
    expect(carried.gold).toBeUndefined();
    expect(carried.ironBars).toBe(4);
    expect(roomForPurchase(s, groups(s))).toBeCloseTo(3 * WAR.carryKg.man - 4, 9);
  });

  it('vozy hloučku přidají místo (bez jídla a kořisti na nich)', () => {
    const s = trio(0);
    s.carts = [{ cartId: 1, kind: 'two-wheel', group: s.groups[0]!.id, foodKg: 100, lootKg: 50 }];
    expect(roomForPurchase(s, groups(s))).toBeCloseTo(
      3 * WAR.carryKg.man + CARTS.loadKg['two-wheel'] - 150,
      9,
    );
  });
});

describe('loadPurchase', () => {
  it('koupené jídlo jde do foodKg lidí nejvýš do jejich volného místa', () => {
    const s = trio(5);
    expect(loadPurchase(s, groups(s), { grain: 30 })).toBe(true);
    const food = s.members.reduce((sum, m) => sum + (m.foodKg ?? 0), 0);
    expect(food).toBeCloseTo(15 + 30, 9);
    expect(s.lootFood).toBeUndefined();
    for (const m of s.members) expect(m.foodKg!).toBeLessThanOrEqual(WAR.carryKg.man);
  });

  it('jídlo nad volné místo lidí jde jako kořist', () => {
    const s = trio(WAR.carryKg.man - 1);
    expect(loadPurchase(s, groups(s), { grain: 3 })).toBe(true);
    expect(s.members.reduce((sum, m) => sum + (m.foodKg ?? 0), 0)).toBeCloseTo(
      3 * (WAR.carryKg.man - 1) + 3,
      9,
    );
  });

  it('vosk jde jako kořist (lootFood a lootKg), železo do nákladu stáda', () => {
    const s = trio(0);
    expect(loadPurchase(s, groups(s), { wax: 4, ironBars: 2 })).toBe(true);
    expect(s.lootFood?.waxKg).toBeCloseTo(4, 9);
    expect(s.members.reduce((sum, m) => sum + (m.lootKg ?? 0), 0)).toBeCloseTo(4, 9);
    expect(s.herd?.goods).toEqual({ ironBars: 2 });
  });

  it('nevejde se – nic se nenaloží a vrátí false', () => {
    const s = trio(0);
    const before = JSON.stringify(s);
    const full = 3 * WAR.carryKg.man;
    expect(purchaseFits(s, groups(s), { grain: full + 1 })).toBe(false);
    expect(loadPurchase(s, groups(s), { grain: full + 1 })).toBe(false);
    expect(loadPurchase(s, groups(s), { grain: full - 10, wax: 11 })).toBe(false);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('prodané zboží uvolní místo pro koupi', () => {
    const s = trio(WAR.carryKg.man);
    expect(purchaseFits(s, groups(s), { wax: 10 })).toBe(false);
    expect(purchaseFits(s, groups(s), { wax: 10 }, { grain: 10 })).toBe(true);
  });
});

describe('unloadGoods', () => {
  it('prodej kořisti ubere nosiče od posledního, skladba lootFood klesne', () => {
    const s = trio(0);
    s.lootFood = { grainKg: 30, legumesKg: 0, meatKg: 0, cheeseKg: 0 };
    for (const m of s.members) m.lootKg = 10;
    unloadGoods(s, groups(s), { grain: 12 });
    expect(s.members.map((m) => m.lootKg ?? 0)).toEqual([10, 8, 0]);
    expect(s.lootFood?.grainKg).toBeCloseTo(18, 9);
  });

  it('prodej obilí ubere napřed kořist a náklad, jídlo na cestu až naposled', () => {
    const s = trio(5);
    s.lootFood = { grainKg: 4, legumesKg: 0, meatKg: 0, cheeseKg: 0 };
    s.members[0]!.lootKg = 4;
    s.herd = {
      group: s.groups[0]!.id,
      livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 },
      goods: { grain: 3 },
    };
    unloadGoods(s, groups(s), { grain: 9 });
    expect(s.lootFood).toBeUndefined();
    expect(s.members[0]!.lootKg).toBeUndefined();
    expect(s.herd.goods?.grain).toBeUndefined();
    // zbylá 2 kg z jídla na cestu: poslední člověk napřed
    expect(s.members.map((m) => m.foodKg)).toEqual([5, 5, 3]);
  });
});
