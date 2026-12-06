import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  CURRENT_LAYER_VERSIONS,
  detAtan2,
  generateLandscape,
  length2,
  tileCenterWorld,
  tileOfWorldPoint,
  type LayerVersions,
  type ObstacleLayer,
  type SkeletonRiverPort,
  type SkeletonSlice,
} from '../../../landscape';
import { riverNetwork, type RiverVertex } from '../../boats/river-route';
import { boatDrive } from '../boat-jobs';
import {
  boatCarrierManDays,
  boatHaulPlan,
  boatHaulSavings,
  boatReachOf,
  logsBoatReach,
  withBoats,
} from '../boat-hauls';
import { EVERYWHERE, NO_HAUL, haulPlan, type HaulPlan } from '../carts';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { logBoatPlan, planSeedBoats, planTaskBoatHauls } from '../../core/simulate-hauls';
import { NO_CRAFTS } from '../../core/productivity';
import type { DayTask } from '../../core/simulate-plan';
import { BOATS, CARTS, CART_JOBS, TEAM_TRAVEL } from '../../rules';
import { harvestCarryShare } from '../../core/productivity';
import type { Construction, CropWork, FieldPart, HaySquare, Pier, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Čluny ve svozu (boats.md – Vozí všechno, co vůz; plán Monoxyly a molo, Úloha 9): snopy, seno,
// jablka, osivo a klády člunem tam, kam nedojede vůz a kde člun ušetří práci.

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });
/** Výřez kostry s jednou řekou ze severu na jih (jako v testu jízd člunu). */
const ROVNE: SkeletonSlice = {
  world: 1,
  rivers: [port('N', 60, 35, 'in'), port('S', 70, 35, 'out')],
  trails: [],
};
const river = generateLandscape(1, SKELETON, undefined, ROVNE);
const net = riverNetwork(river)!;
const axis = net.axes[0]!;

/** Polovina června – seč 1. sena běží. */
const DAY = dayIndexOf({ year: 600, month: 6, day: 10 });
const PIER_AT = 100;

/** Levý břeh u bodu osy `i`: bod `beyondM` za okrajem vody. */
function leftBank(
  i: number,
  beyondM: number,
): { n: { x: number; z: number }; x: number; z: number } {
  const a = axis[i - 2]!;
  const b = axis[i + 2]!;
  const len = length2(b.x - a.x, b.z - a.z);
  const n = { x: -(b.z - a.z) / len, z: (b.x - a.x) / len };
  const v: RiverVertex = axis[i]!;
  return { n, x: v.x + n.x * (v.halfLeft + beyondM), z: v.z + n.z * (v.halfLeft + beyondM) };
}

function pierAt(i: number, id = 1): Pier {
  const bank = leftBank(i, 5);
  return {
    id,
    position: { x: bank.x, z: bank.z, rotation: detAtan2(-bank.n.x, -bank.n.z) },
    builtDay: DAY - 100,
  };
}

/** Políčko louky u břehu u bodu osy `i`, odkud člun nakládá bez nošení (střed do dosahu). */
function bankCell(state: VillageState, i: number): HaySquare {
  for (let beyond = 1; beyond < 30; beyond += 2) {
    const at = leftBank(i, beyond);
    const cell = tileOfWorldPoint(river, at.x, at.z)!;
    const center = tileCenterWorld(river, cell.x, cell.y);
    const drive = boatDrive(state, river, center, { x: 0, z: 0 });
    if (drive && drive.carryFromM === 0) return { cell, areaM2: 400, distanceM: 600 };
  }
  throw new Error('žádné políčko u břehu');
}

/** Ves se dvorem u mola (cíl svozu), molem a `boats` čluny. */
function riverVillage(boats: number, pier = true): VillageState {
  const home = leftBank(PIER_AT, 25);
  const base = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: home.x, z: home.z, rotation: 0 } }),
  );
  return {
    ...base,
    ...(pier ? { piers: [pierAt(PIER_AT)] } : {}),
    ...(boats > 0
      ? { boats: Array.from({ length: boats }, (_, k) => ({ id: k + 1, builtDay: DAY - 5 })) }
      : {}),
  };
}

/** Seč na loukách `squares` (přirozené louky). */
function withMowing(s: VillageState, squares: HaySquare[]): VillageState {
  return {
    ...s,
    hay: { kg: 0, mowing: { partIds: [], squares, required: 300, done: 0, yieldKg: 30_000 } },
  };
}

const mowTask = (remaining: number): DayTask => ({
  name: 'mow',
  remaining,
  end: 0,
  tie: 0,
  rank: 0,
});

describe('člun ve svozu – čísla', () => {
  it('za den převezme nošení jako vůz × náklad × rychlost tam a zpět ÷ tempo volů', () => {
    const drive = { downM: 600, upM: 600 };
    const speed = 1200 / (600 / BOATS.downMps + 600 / BOATS.upMps);
    expect(boatCarrierManDays(drive)).toBeCloseTo(
      (CARTS.carrierManDays * (BOATS.loadKg / CARTS.loadKg['two-wheel']) * speed) /
        TEAM_TRAVEL.speedMps,
      9,
    );
    expect(boatCarrierManDays({ downM: 0, upM: 0 })).toBe(0);
  });

  it('plán: veslař poměrně k nákladu a nošení od mola; bez úspory nic', () => {
    const reach = { carrierManDays: 8, bankShare: 0.1 };
    const full = boatHaulPlan(20, 1, reach);
    expect(full).toMatchObject({ work: 8, carts: 0, boats: 1, boatWork: 8 });
    expect(full.crew).toBeCloseTo(8 * (BOATS.crew / 8 + 0.1), 9);
    const part = boatHaulPlan(5, 3, reach);
    expect(part).toMatchObject({ work: 5, boats: 1 });
    expect(boatHaulPlan(20, 1, { carrierManDays: 8, bankShare: 0.9 })).toEqual(NO_HAUL);
    expect(boatHaulPlan(20, 0, reach)).toEqual(NO_HAUL);
  });

  it('vozy a čluny na téže úloze – jeden plán, díl vozů beze změny', () => {
    const cart: HaulPlan = haulPlan(4, 1);
    const both = withBoats(cart, boatHaulPlan(6, 1, { carrierManDays: 8, bankShare: 0.1 }));
    expect(both).toMatchObject({ carts: cart.carts, boats: 1, boatWork: 6 });
    expect(both.work).toBeCloseTo(cart.work + 6, 9);
    expect(withBoats(cart, NO_HAUL)).toBe(cart);
  });

  it('rok člunů: úspora po plných dnech člunu', () => {
    const reach = { carrierManDays: 8, bankShare: 0.1 };
    const per = 1 - 0.1 - BOATS.crew / 8;
    const savings = boatHaulSavings(20, reach);
    expect(savings).toHaveLength(3);
    expect(savings[0]).toBeCloseTo(8 * per, 9);
    expect(savings[2]).toBeCloseTo(4 * per, 9);
    expect(boatHaulSavings(20, { carrierManDays: 8, bankShare: 0.95 })).toEqual([]);
  });
});

describe('dosah člunu', () => {
  const s = riverVillage(1);
  const home = { x: s.dwellings[0]!.position.x, z: s.dwellings[0]!.position.z };
  const spot = (i: number, beyond: number, group = 'meadow') => ({
    ...leftBank(i, beyond),
    weight: 1,
    group,
  });

  it('louka na břehu po proudu – člun; louka daleko od řeky – nic', () => {
    const { reach, flags } = boatReachOf(
      s,
      river,
      [spot(180, 3), spot(180, 200)],
      () => home,
      null,
      { reachM: BOATS.bankReachM, cartReachM: CARTS.reachM },
    );
    expect(flags).toEqual([true, false]);
    expect(reach.share).toBeCloseTo(0.5, 9);
    expect(reach.piers).toBe('1');
    expect(reach.carts).toBe(false);
    expect(reach.bankShare).toBeGreaterThan(0);
    expect(reach.bankShare).toBeLessThan(0.1);
    expect(reach.points).toHaveLength(1);
  });

  it('kam dojede vůz, člun nebere (vozy mají přednost)', () => {
    const { reach, flags } = boatReachOf(s, river, [spot(180, 3)], () => home, EVERYWHERE, {
      reachM: BOATS.bankReachM,
      cartReachM: CARTS.reachM,
    });
    expect(flags).toEqual([false]);
    expect(reach.share).toBe(0);
    expect(reach.carts).toBe(true);
  });

  it('cíl daleko od mola – nošení od mola by stálo skoro jako nošení celou cestou – nic', () => {
    const far = leftBank(PIER_AT, 300);
    const { flags } = boatReachOf(s, river, [spot(104, 3)], () => far, null, {
      reachM: BOATS.bankReachM,
      cartReachM: CARTS.reachM,
    });
    expect(flags).toEqual([false]);
  });
});

describe('čluny ve svozu sena', () => {
  it('louka na břehu po proudu od mola – seno člunem, úloha chce méně práce', () => {
    const s = withMowing(riverVillage(1), [bankCell(riverVillage(1), 180)]);
    const task = mowTask(10);
    const hauls = new Map<DayTask, HaulPlan>();
    const boats = { left: 1 };
    planTaskBoatHauls(s, [task], hauls, boats, null, NO_CRAFTS, river, DAY);
    const plan = hauls.get(task)!;
    expect(plan).toMatchObject({ carts: 0, boats: 1 });
    // nejvýš podíl svozu sena ze zbývající práce (CARTS.haulShare.hay)
    expect(plan.work).toBeCloseTo(10 * CARTS.haulShare.hay, 9);
    expect(task.remaining).toBeCloseTo(10 - plan.work + plan.crew, 9);
    expect(plan.crew).toBeLessThan(plan.work);
    expect(boats.left).toBe(0);
    expect(s.hay!.mowing!.boatReach?.share).toBe(1);
  });

  it('louka daleko od řeky – nic; bez člunů doma nic', () => {
    const far = leftBank(180, 300);
    const cell = tileOfWorldPoint(river, far.x, far.z)!;
    const s = withMowing(riverVillage(1), [{ cell, areaM2: 400, distanceM: 600 }]);
    const task = mowTask(10);
    const hauls = new Map<DayTask, HaulPlan>();
    planTaskBoatHauls(s, [task], hauls, { left: 1 }, null, NO_CRAFTS, river, DAY);
    expect(hauls.size).toBe(0);
    expect(task.remaining).toBe(10);
    const near = withMowing(riverVillage(1), [bankCell(riverVillage(1), 180)]);
    planTaskBoatHauls(near, [task], hauls, { left: 0 }, null, NO_CRAFTS, river, DAY);
    expect(hauls.size).toBe(0);
  });

  it('vozy mají přednost – díl vozů beze změny, čluny jen nošení, které zbylo', () => {
    const s = withMowing(riverVillage(1), [bankCell(riverVillage(1), 180)]);
    const task = mowTask(10);
    const cart = haulPlan(1, 1);
    const hauls = new Map<DayTask, HaulPlan>([[task, cart]]);
    task.remaining = 10 - cart.work + cart.crew;
    planTaskBoatHauls(s, [task], hauls, { left: 2 }, null, NO_CRAFTS, river, DAY);
    const plan = hauls.get(task)!;
    expect(plan).toMatchObject({ carts: cart.carts, boats: 1 });
    // vozy a čluny dohromady nejvýš podíl svozu sena z práce úlohy
    expect(plan.work).toBeCloseTo(10 * CARTS.haulShare.hay, 9);
    expect(plan.boatWork).toBeCloseTo(10 * CARTS.haulShare.hay - cart.work, 9);
  });

  it('uložený dosah se nepřepočítá – jen po změně mol', () => {
    const s = withMowing(riverVillage(1), [bankCell(riverVillage(1), 180)]);
    const run = (): HaulPlan | undefined => {
      const task = mowTask(10);
      const hauls = new Map<DayTask, HaulPlan>();
      planTaskBoatHauls(s, [task], hauls, { left: 1 }, null, NO_CRAFTS, river, DAY);
      return hauls.get(task);
    };
    run();
    const stored = s.hay!.mowing!.boatReach!;
    stored.share = 0.5;
    expect(run()!.work).toBeCloseTo(10 * CARTS.haulShare.hay * 0.5, 9);
    expect(s.hay!.mowing!.boatReach).toBe(stored);
    s.piers = [...s.piers!, pierAt(150, 2)];
    run();
    expect(s.hay!.mowing!.boatReach!.piers).toBe('1,2');
    expect(s.hay!.mowing!.boatReach!.share).toBe(1);
  });
});

describe('čluny ve svozu snopů', () => {
  /** Žeň (setí) na jednom dílu na políčku `cell` (díl bez mřížky pole – střed políčka krajiny). */
  function harvest(
    s: VillageState,
    cell: { x: number; y: number },
    name: 'harvest' | 'sow' = 'harvest',
  ): DayTask {
    const part = { id: 7001, fieldId: 999, areaM2: 2500, cell } as unknown as FieldPart;
    s.parts = [...s.parts, part];
    const work = {
      partIds: [part.id],
      required: { [name]: 100 },
      done: { [name]: 0 },
    } as unknown as CropWork;
    return {
      name,
      remaining: 20,
      end: 0,
      tie: 0,
      rank: 0,
      field: { name, crop: 'winter', remaining: 20, work, end: 0, rank: 0 },
    };
  }

  it('pole na břehu po proudu od mola – snopy člunem ke dvorci u mola', () => {
    const s = riverVillage(1);
    const task = harvest(s, bankCell(s, 180).cell!);
    const hauls = new Map<DayTask, HaulPlan>();
    planTaskBoatHauls(s, [task], hauls, { left: 1 }, null, NO_CRAFTS, river, DAY);
    const plan = hauls.get(task)!;
    expect(plan).toMatchObject({ carts: 0, boats: 1 });
    expect(plan.work).toBeCloseTo(20 * harvestCarryShare(NO_CRAFTS.tools), 9);
    expect(task.field!.work.boatReach?.share).toBe(1);
  });

  it('osivo ode dvorce člunem na díl u břehu (po vozech, s jízdami); svoz setí nebere', () => {
    const s = riverVillage(1);
    const task = harvest(s, bankCell(s, 180).cell!, 'sow');
    const hauls = new Map<DayTask, HaulPlan>();
    planTaskBoatHauls(s, [task], hauls, { left: 1 }, null, NO_CRAFTS, river, DAY);
    expect(hauls.size).toBe(0);
    planSeedBoats(s, [task], hauls, { left: 1 }, null, river);
    expect(hauls.get(task)).toMatchObject({ carts: 0, boats: 1 });
    expect(hauls.get(task)!.work).toBeCloseTo(20 * CART_JOBS.seed.carryShare, 9);
    expect(task.field!.work.seedBoatReach?.share).toBe(1);
  });

  it('humno daleko od mola – snopy se nesou na humno, člun nic neušetří', () => {
    const s = riverVillage(1);
    const far = leftBank(PIER_AT, 300);
    s.threshingFloors = [{ id: 50, position: { x: far.x, z: far.z, rotation: 0 }, builtDay: DAY }];
    const task = harvest(s, bankCell(s, 104).cell!);
    const hauls = new Map<DayTask, HaulPlan>();
    planTaskBoatHauls(s, [task], hauls, { left: 1 }, null, NO_CRAFTS, river, DAY);
    expect(hauls.size).toBe(0);
    expect(task.field!.work.boatReach?.share).toBe(0);
  });
});

describe('čluny s kládami', () => {
  it('strom u břehu (do CARTS.dragM) člunem ke staveništi u mola, strom v lese ne', () => {
    const s = riverVillage(1);
    const bank = leftBank(180, 20);
    const forest = leftBank(180, 400);
    const obstacles = {
      count: 2,
      id: Uint32Array.from([10, 11]),
      x: Float32Array.from([bank.x, forest.x]),
      z: Float32Array.from([bank.z, forest.z]),
    } as unknown as ObstacleLayer;
    const wood = {
      fell: [
        { id: 10, cost: 5 },
        { id: 11, cost: 5 },
        { id: null, cost: 5 },
      ],
    };
    const site = leftBank(PIER_AT, 20);
    const reach = logsBoatReach(s, wood, river, obstacles, null, site);
    expect(reach.trees).toEqual([true, false, false]);
    expect(reach.share).toBeCloseTo(0.5, 9);
    // vůz dojede ke všem stromům – člun nebere nic
    expect(logsBoatReach(s, wood, river, obstacles, EVERYWHERE, site).trees).toEqual([
      false,
      false,
      false,
    ]);
    // plán čluny dne z dovozu staveb
    const c = { wood: { ...wood, felled: 0, boatReach: reach } } as unknown as Construction;
    const boats = { left: 2 };
    const plan = logBoatPlan([{ c, haulable: 3, road: 0 }], boats);
    expect(plan).toMatchObject({ work: 3, carts: 0, boats: 1 });
    expect(boats.left).toBe(1);
  });
});

describe('čluny ve svozu v simulaci', () => {
  const strip = (v: VillageState): VillageState => {
    const copy = structuredClone(v);
    delete copy.piers;
    delete copy.boats;
    delete copy.boatDemand;
    if (copy.hay?.mowing) {
      delete copy.hay.mowing.boatReach;
      delete copy.hay.mowing.boatHauled;
    }
    for (const c of copy.constructions) {
      if (c.wood) delete c.wood.boatReach;
    }
    return copy;
  };
  const cell = bankCell(riverVillage(1), 180);
  const meadow = (v: VillageState): VillageState => withMowing(v, [cell]);

  it('ves s molem bez člunu simuluje jako ves s opuštěným molem', () => {
    const withPier = advanceVillage(meadow(riverVillage(0)), DAY + 2, null, river);
    // opuštěné molo neslouží (`builtPiers`), ale stojí jako stavba s vchodem a cestou
    // (building-paths.md – Kostel, molo, lom a most) – ves bez mola by měla jinou síť cest
    const disused = riverVillage(0);
    disused.piers = disused.piers!.map((p) => ({ ...p, disusedDay: DAY - 1 }));
    const without = advanceVillage(meadow(disused), DAY + 2, null, river);
    expect(strip(withPier)).toEqual(strip(without));
    // rok člunů běží – ves s molem ví, co by člun ušetřil na seči
    expect(withPier.boatDemand?.demand?.saved[0] ?? 0).toBeGreaterThan(0);
  });

  it('seno člunem – posádka člunu ve svozu, seč postoupí víc než bez člunu', () => {
    const next = advanceVillage(meadow(riverVillage(1)), DAY + 1, null, river);
    const walk = advanceVillage(meadow(riverVillage(0)), DAY + 1, null, river);
    const haul = (next.labor?.shares ?? []).filter((x) => x.job === undefined && x.boat);
    expect(haul.length).toBeGreaterThan(0);
    expect(haul[0]).toMatchObject({ activity: 'haul', boat: true });
    expect(haul[0]!.carts).toBeUndefined();
    expect(next.hay!.mowing!.boatHauled ?? 0).toBeGreaterThan(0);
    expect(next.hay!.mowing!.hauled).toBeUndefined();
    expect(next.hay!.mowing!.done).toBeGreaterThan(walk.hay!.mowing!.done);
    expect(next.boatDemand?.demand?.saved[0] ?? 0).toBeGreaterThan(0);
    // dopočet po kouscích dá týž stav
    const twice = advanceVillage(
      advanceVillage(meadow(riverVillage(1)), DAY + 1, null, river),
      DAY + 2,
      null,
      river,
    );
    expect(twice).toEqual(advanceVillage(meadow(riverVillage(1)), DAY + 2, null, river));
  });
});
