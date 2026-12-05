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
  type SkeletonRiverPort,
  type SkeletonSlice,
} from '../../../landscape';
import { riverNetwork, type RiverVertex } from '../../boats/river-route';
import { squareVintageWork } from '../../buildings/vineyard';
import { boatDrive } from '../boat-jobs';
import {
  EVERYWHERE,
  vineyardCartReach,
  vineyardHaulSpots,
  type CartAccess,
  type CartFleet,
  type HaulPlan,
} from '../carts';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import {
  planTaskBoatHauls,
  planTaskHauls,
  taskBoatDemand,
  taskCarryDemand,
} from '../../core/simulate-hauls';
import { laborDay } from '../../core/labor-report';
import { NO_CRAFTS } from '../../core/productivity';
import type { DayTask } from '../../core/simulate-plan';
import { squareCenter } from '../../placement/square-grid';
import { CARTS, VINEYARD } from '../../rules';
import type { Person, Pier, TileCell, VillageState, Vineyard, VineyardSquare } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Hrozny vozem a člunem (wine.md – Převoz; plán vína, Rozhodnutí plánu, bod 10): odnos hroznů je
// VINEYARD.vintageCarryShare práce vinobraní a převezme ho vůz či člun tam, kam ke čtverci
// dojede – jako jablka ze sadu.

const YEAR = 365.25;
/** 20. 9. 600 – vinobraní běží. */
const VINTAGE = dayIndexOf({ year: 600, month: 9, day: 20 });
/** Vysazeno před 10 lety – plná úroda. */
const ADULT = VINTAGE - Math.ceil(10 * YEAR);

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });
/** Výřez kostry s jednou řekou ze severu na jih (jako v testu člunů ve svozu). */
const ROVNE: SkeletonSlice = {
  world: 1,
  rivers: [port('N', 60, 35, 'in'), port('S', 70, 35, 'out')],
  trails: [],
};
const river = generateLandscape(1, SKELETON, undefined, ROVNE);
const axis = riverNetwork(river)!.axes[0]!;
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

function pierAt(i: number): Pier {
  const bank = leftBank(i, 5);
  return {
    id: 1,
    position: { x: bank.x, z: bank.z, rotation: detAtan2(-bank.n.x, -bank.n.z) },
    builtDay: VINTAGE - 100,
  };
}

/** Ves se dvorem u mola (cíl svozu), molem a `boats` čluny. */
function riverVillage(boats: number): VillageState {
  const home = leftBank(PIER_AT, 25);
  const base = withBuiltFirstDwelling(
    foundVillage({
      seed: 5,
      day: VINTAGE,
      dwellingPosition: { x: home.x, z: home.z, rotation: 0 },
    }),
  );
  return {
    ...base,
    piers: [pierAt(PIER_AT)],
    ...(boats > 0
      ? { boats: Array.from({ length: boats }, (_, k) => ({ id: k + 1, builtDay: VINTAGE - 5 })) }
      : {}),
  };
}

/** Políčko u břehu u bodu osy `i`, odkud člun nakládá bez nošení (střed do dosahu). */
function bankCell(state: VillageState, i: number): TileCell {
  for (let beyond = 1; beyond < 30; beyond += 2) {
    const at = leftBank(i, beyond);
    const cell = tileOfWorldPoint(river, at.x, at.z)!;
    const center = tileCenterWorld(river, cell.x, cell.y);
    const drive = boatDrive(state, river, center, { x: 0, z: 0 });
    if (drive && drive.carryFromM === 0) return cell;
  }
  throw new Error('žádné políčko u břehu');
}

function square(cell: TileCell, more: Partial<VineyardSquare> = {}): VineyardSquare {
  return {
    cell,
    areaM2: 400,
    distanceM: 100,
    plantingCost: 8,
    plantingDone: 8,
    plantedDay: ADULT,
    ...more,
  };
}

/** Vinice `vineyards` a rozběhnuté vinobraní z jejich ošetřovaných čtverců. */
function withVintage(s: VillageState, vineyards: Vineyard[], day = VINTAGE): VillageState {
  s.vineyards = vineyards;
  const tended = vineyards.filter((v) => v.disusedDay === undefined).flatMap((v) => v.squares);
  s.vineyardWork = {
    task: 'vintage',
    required: tended.reduce((sum, sq) => sum + squareVintageWork(sq, day), 0),
    done: 0,
    yieldL: 1_000,
  };
  return s;
}

const vintageTask = (remaining: number): DayTask => ({
  name: 'vintage',
  remaining,
  end: 0,
  tie: 0,
  rank: 0,
});

const fleet = (): CartFleet => ({ 'two-wheel': 1, 'four-wheel': 0, oxen: 2 });
/** Vůz nedojede nikam. */
const NOWHERE: CartAccess = (_state, targets) => targets.map(() => null);
/** Vůz dojede jen k bodu `at`. */
const onlyTo =
  (at: { x: number; z: number }): CartAccess =>
  (_state, targets) =>
    targets.map((t) => (Math.abs(t.x - at.x) < 1e-6 && Math.abs(t.z - at.z) < 1e-6 ? 0 : null));

describe('místa svozu hroznů', () => {
  it('váha = práce vinobraní čtverce: svah ke slunci dvojnásob, mladá a opuštěná vinice nic', () => {
    const s = riverVillage(0);
    withVintage(s, [
      {
        id: 1,
        squares: [
          square({ x: 10, y: 10 }, { sunny: true }),
          square({ x: 11, y: 10 }),
          // vysazeno letos – rok 1, vinobraní nemá
          square({ x: 12, y: 10 }, { plantedDay: VINTAGE - 100 }),
        ],
      },
      { id: 2, squares: [square({ x: 20, y: 10 })], disusedDay: VINTAGE - 30 },
    ]);
    const spots = vineyardHaulSpots(s, river, VINTAGE);
    expect(spots).toHaveLength(2);
    expect(spots.map((p) => p.group)).toEqual(['vineyard:1', 'vineyard:1']);
    expect(spots[0]!.weight).toBeCloseTo(2 * spots[1]!.weight, 9);
    expect(spots[0]).toMatchObject(squareCenter(river, undefined, { x: 10, y: 10 }));
  });
});

describe('hrozny vozem', () => {
  it('vinice u vozové cesty – vůz převezme odnos, úloha chce o díl méně práce', () => {
    const s = withVintage(riverVillage(0), [{ id: 1, squares: [square({ x: 10, y: 10 })] }]);
    const R = s.vineyardWork!.required;
    const task = vintageTask(R);
    const hauls = new Map<DayTask, HaulPlan>();
    planTaskHauls(s, [task], hauls, fleet(), EVERYWHERE, null, NO_CRAFTS, river, VINTAGE);
    const plan = hauls.get(task)!;
    expect(plan.carts).toBe(1);
    expect(plan.work).toBeCloseTo(R * VINEYARD.vintageCarryShare, 9);
    expect(task.remaining).toBeCloseTo(R - plan.work + plan.crew, 9);
    expect(plan.crew).toBeLessThan(plan.work);
    expect(s.vineyardWork!.cartReach?.share).toBe(1);
  });

  it('vůz dojede jen k části vinice – převezme jen odnos z čtverců, kam dojede (podle práce)', () => {
    const s = withVintage(riverVillage(0), [
      {
        id: 1,
        squares: [square({ x: 10, y: 10 }, { sunny: true }), square({ x: 30, y: 30 })],
      },
    ]);
    const near = squareCenter(river, undefined, { x: 10, y: 10 });
    const R = s.vineyardWork!.required;
    const task = vintageTask(R);
    const hauls = new Map<DayTask, HaulPlan>();
    planTaskHauls(s, [task], hauls, fleet(), onlyTo(near), null, NO_CRAFTS, river, VINTAGE);
    expect(s.vineyardWork!.cartReach!.share).toBeCloseTo(2 / 3, 9);
    expect(hauls.get(task)!.work).toBeCloseTo(R * VINEYARD.vintageCarryShare * (2 / 3), 9);
  });

  it('vinice daleko od cesty – nic', () => {
    const s = withVintage(riverVillage(0), [{ id: 1, squares: [square({ x: 10, y: 10 })] }]);
    const R = s.vineyardWork!.required;
    const task = vintageTask(R);
    const hauls = new Map<DayTask, HaulPlan>();
    planTaskHauls(s, [task], hauls, fleet(), NOWHERE, null, NO_CRAFTS, river, VINTAGE);
    expect(hauls.size).toBe(0);
    expect(task.remaining).toBe(R);
    expect(s.vineyardWork!.cartReach!.share).toBe(0);
    expect(taskCarryDemand(s, task, R, NOWHERE, null, NO_CRAFTS, river, VINTAGE)).toEqual({
      road: 0,
      other: 0,
    });
  });

  it('uložený dosah se nepřepočítá', () => {
    const s = withVintage(riverVillage(0), [{ id: 1, squares: [square({ x: 10, y: 10 })] }]);
    const R = s.vineyardWork!.required;
    const run = (): HaulPlan | undefined => {
      const task = vintageTask(R);
      const hauls = new Map<DayTask, HaulPlan>();
      planTaskHauls(s, [task], hauls, fleet(), EVERYWHERE, null, NO_CRAFTS, river, VINTAGE);
      return hauls.get(task);
    };
    run();
    const stored = s.vineyardWork!.cartReach!;
    stored.share = 0.5;
    expect(run()!.work).toBeCloseTo(R * VINEYARD.vintageCarryShare * 0.5, 9);
    expect(s.vineyardWork!.cartReach).toBe(stored);
    expect(vineyardCartReach(s, null, NOWHERE, VINTAGE).share).toBe(1);
  });

  it('nošení, které by vozy ušetřily – podíl odnosu z dnešní práce vinobraní', () => {
    const s = withVintage(riverVillage(0), [{ id: 1, squares: [square({ x: 10, y: 10 })] }]);
    const R = s.vineyardWork!.required;
    const task = vintageTask(R);
    const demand = taskCarryDemand(s, task, 2, EVERYWHERE, null, NO_CRAFTS, river, VINTAGE);
    expect(demand.other).toBeCloseTo(2 * VINEYARD.vintageCarryShare, 9);
    expect(demand.road).toBe(0);
  });

  it('ves s vozem – vinobraní postoupí víc, odnos u vinice, nejvýš díl odnosu', () => {
    const HARVEST = VINTAGE + 365;
    const at = (day: number): VillageState => {
      const s = withBuiltFirstDwelling(
        foundVillage({ seed: 5, day, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
      );
      const person = (id: number, years: number): Person => ({
        id,
        bornDay: day - Math.ceil(years * YEAR),
        dwellingId: 1,
      });
      s.people = [25, 25, 20, 19, 5].map((age, i) => person(2 + i, age));
      s.constructions = [];
      s.storesKg = 5_000;
      s.lastDay = day;
      s.nextId = 100;
      s.pens = [
        {
          id: 900,
          cell: { x: 8, y: 9 },
          x: -22.5,
          z: -7.5,
          builtDay: day - 800,
          team: { readyDay: day - 10 },
          training: null,
        },
      ];
      s.carts = [{ id: 1, kind: 'two-wheel', builtDay: day - 10 }];
      const squares = Array.from({ length: 40 }, (_, k) =>
        square({ x: 2 + (k % 10), y: 6 + Math.floor(k / 10) }, { distanceM: 60 }),
      );
      return withVintage(s, [{ id: 700, squares }], HARVEST);
    };
    const withCart = advanceVillage(at(HARVEST - 1), HARVEST, null);
    const noCart = at(HARVEST - 1);
    delete noCart.carts;
    const plain = advanceVillage(noCart, HARVEST, null);
    const haul = withCart.labor!.shares.find((share) => share.activity === 'haul')!;
    expect(haul.target).toEqual({ kind: 'vineyard', id: 700 });
    expect(haul.carts).toBe(1);
    const work = withCart.vineyardWork!;
    expect(work.hauled).toBeGreaterThan(0);
    expect(work.hauled!).toBeLessThanOrEqual(work.required * VINEYARD.vintageCarryShare + 1e-9);
    expect(work.done).toBeGreaterThan(plain.vineyardWork!.done);
    expect(plain.vineyardWork!.hauled).toBeUndefined();
  });

  it('rozdělení práce: honáci a nakladači u vinice, ze sběru vinobraní ubraní', () => {
    const s = withVintage(riverVillage(0), [{ id: 7, squares: [square({ x: 10, y: 10 })] }]);
    const labor = laborDay(s, VINTAGE, {
      allocation: {
        horseCare: 0,
        away: 0,
        carting: 0,
        tasks: {
          reclaim: 0,
          dig: 0,
          sow: 0,
          weed: 0,
          harvest: 0,
          thresh: 0,
          plough: 0,
          mow: 0,
          slaughter: 0,
          'grain-pit': 0,
          watch: 0,
          herding: 0,
          'orchard-care': 0,
          'orchard-harvest': 0,
          'vine-care': 0,
          vintage: 5,
          'locust-hatch': 0,
        },
        taskAmounts: [],
        dailyMin: 0,
        eldersDailyMin: 0,
        lordField: 0,
        harvestHands: 0,
        common: 0,
      },
      repairs: [],
      constructions: [],
      hauls: [{ job: 'grapes', manDays: 1, carts: 1 }],
    });
    const at = { kind: 'vineyard', id: 7 };
    expect(labor.shares.filter((x) => x.activity === 'vintage')).toEqual([
      { activity: 'vintage', target: at, manDays: 4 },
    ]);
    expect(labor.shares.filter((x) => x.activity === 'haul')).toEqual([
      { activity: 'haul', target: at, manDays: 1, carts: 1 },
    ]);
  });
});

describe('hrozny člunem', () => {
  it('vinice na břehu po proudu od mola – hrozny člunem ke dvorci, úloha chce méně práce', () => {
    const s = riverVillage(1);
    withVintage(s, [{ id: 1, squares: [square(bankCell(s, 180))] }]);
    const R = s.vineyardWork!.required;
    const task = vintageTask(R);
    const hauls = new Map<DayTask, HaulPlan>();
    const boats = { left: 1 };
    planTaskBoatHauls(s, [task], hauls, boats, null, NO_CRAFTS, river, VINTAGE);
    const plan = hauls.get(task)!;
    expect(plan).toMatchObject({ carts: 0, boats: 1 });
    expect(plan.work).toBeCloseTo(R * VINEYARD.vintageCarryShare, 9);
    expect(task.remaining).toBeCloseTo(R - plan.work + plan.crew, 9);
    expect(boats.left).toBe(0);
    expect(s.vineyardWork!.boatReach?.share).toBe(1);
    expect(taskBoatDemand(s, task, R, null, NO_CRAFTS, river, VINTAGE).length).toBeGreaterThan(0);
  });

  it('vozy mají přednost – čluny jen odnos, který vozy nepobraly', () => {
    const s = riverVillage(1);
    withVintage(s, [{ id: 1, squares: [square(bankCell(s, 180))] }]);
    // velké vinobraní – jeden vůz nepobere celý odnos
    const remaining = (3 * CARTS.carrierManDays) / VINEYARD.vintageCarryShare;
    s.vineyardWork!.required = remaining;
    const task = vintageTask(remaining);
    const hauls = new Map<DayTask, HaulPlan>();
    planTaskHauls(s, [task], hauls, fleet(), EVERYWHERE, null, NO_CRAFTS, river, VINTAGE);
    const cart = hauls.get(task)!;
    expect(cart.carts).toBe(1);
    planTaskBoatHauls(s, [task], hauls, { left: 1 }, EVERYWHERE, NO_CRAFTS, river, VINTAGE);
    const plan = hauls.get(task)!;
    expect(plan).toMatchObject({ carts: 1, boats: 1 });
    expect(plan.work - (plan.boatWork ?? 0)).toBeCloseTo(cart.work, 9);
    expect(plan.boatWork).toBeGreaterThan(0);
    expect(plan.work).toBeLessThanOrEqual(remaining * VINEYARD.vintageCarryShare + 1e-9);
  });

  it('vinice daleko od řeky – nic; bez člunů doma nic', () => {
    const s = riverVillage(1);
    const far = leftBank(180, 300);
    withVintage(s, [{ id: 1, squares: [square(tileOfWorldPoint(river, far.x, far.z)!)] }]);
    const R = s.vineyardWork!.required;
    const task = vintageTask(R);
    const hauls = new Map<DayTask, HaulPlan>();
    planTaskBoatHauls(s, [task], hauls, { left: 1 }, null, NO_CRAFTS, river, VINTAGE);
    expect(hauls.size).toBe(0);
    expect(task.remaining).toBe(R);
    const near = riverVillage(1);
    withVintage(near, [{ id: 1, squares: [square(bankCell(near, 180))] }]);
    planTaskBoatHauls(near, [task], hauls, { left: 0 }, null, NO_CRAFTS, river, VINTAGE);
    expect(hauls.size).toBe(0);
  });
});

describe('ves bez vinice', () => {
  it('úloha vinobraní bez práce ve vinicích – vůz ani člun nic, stav bez klíčů vína', () => {
    const s = riverVillage(1);
    const R = 4;
    const task = vintageTask(R);
    const hauls = new Map<DayTask, HaulPlan>();
    planTaskHauls(s, [task], hauls, fleet(), EVERYWHERE, null, NO_CRAFTS, river, VINTAGE);
    planTaskBoatHauls(s, [task], hauls, { left: 1 }, null, NO_CRAFTS, river, VINTAGE);
    expect(hauls.size).toBe(0);
    expect(taskCarryDemand(s, task, R, EVERYWHERE, null, NO_CRAFTS, river, VINTAGE)).toEqual({
      road: 0,
      other: 0,
    });
    expect(taskBoatDemand(s, task, R, null, NO_CRAFTS, river, VINTAGE)).toEqual([]);
    expect('vineyardWork' in s).toBe(false);
    expect('vineyards' in s).toBe(false);
  });
});
