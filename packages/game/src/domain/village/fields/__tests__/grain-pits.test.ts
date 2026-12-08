import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { foundVillage, type PartInput } from '../../core/actions';
import { eatDiet } from '../../core/diet';
import {
  addThreshedGrain,
  currentGrainPits,
  drawGrainPits,
  grainInPitsKg,
  grainPitTask,
  grainStoresKeep,
  looseGrainKg,
  moveGrainFromPits,
  openGrainPits,
  settleGrainPits,
  storeThreshedGrain,
  workGrainPits,
} from '../grain-pits';
import {
  chooseGrainPitSite,
  coveredGrainPitIds,
  grainPitSites,
  withGrainPits,
  withoutBuiltOverGrainPits,
} from '../grain-pit-site';
import { laborDay } from '../../core/labor-report';
import { HUMNO, GRAIN_PITS } from '../../rules';
import { advanceVillage } from '../../core/simulate';
import { threshingFloorFootprint } from '../threshing-floors';
import { pointInPolygon } from '../../placement/polygon';
import type { GrainPit, RoadProfilePoint, VillageRoads, VillageState } from '../../types';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { withThreshingFloor } from '../../__tests__/village-fixtures';

// Obilné jámy (production-chains.md – Obilné jámy): vesničané po výmlatu vykopou jámy, naplní je
// zrnem a zapečetí; během roku otvírají jednu jámu po druhé. Zásoba obilí `storesKg` zůstává celá
// (jámy + zrno mimo ně), v zapečetěné jámě ubývá méně. Prázdná jáma se znovu naplní, stavba na
// zavřené jámě zrno přendá bez ztráty.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const HOME = { x: 0, z: 0, rotation: 0 };
const OUTLINE: [number, number][] = [
  [0, 0],
  [10, 0],
  [10, 10],
];
const field = (count = 75): PartInput[] =>
  Array.from({ length: count }, (_, i) => ({
    areaM2: 225,
    distanceM: 50 + Math.round((50 * i) / (count - 1)),
    naturalFertility: 70,
    surface: 'meadow',
    obstacleCost: 0,
  }));
const village = (day: number, withField = true): VillageState =>
  foundVillage({
    seed: 42,
    day,
    dwellingPosition: HOME,
    ...(withField ? { firstField: { outline: OUTLINE, parts: field() } } : {}),
  });
/** Den, kdy testovací jámy vykopali (rok před testy). */
const DUG = at(599, 9, 1);
const pit = (
  id: number,
  grainKg: number,
  state: GrainPit['state'],
  filledDay = DUG + 10,
): GrainPit => ({
  id,
  x: 20 + id,
  z: 0,
  capacityKg: GRAIN_PITS.capacityKg,
  grainKg,
  state,
  dugDay: DUG,
  ...(state === 'empty' ? {} : { filledDay }),
});
/** Pevné cesty vsi s jednou rozestavěnou vozovou cestou (zemní práce) po ose `profile`. */
function roadsWith(profile: RoadProfilePoint[]): VillageRoads {
  return {
    nextId: 1,
    roads: [],
    trees: [],
    labor: { from: 0, days: 0, shares: [] },
    earthworks: [
      {
        id: 900,
        profile,
        pieces: [{ toM: 200, manDays: 100, builtDay: null }],
        startedDay: 0,
        constructionId: 900,
      },
    ],
  };
}
/** Ves uložená před jamami (převod – `withGrainPits`). */
const oldVillage = (day: number, withField = true): VillageState => {
  const s = village(day, withField);
  delete s.grainPits;
  return s;
};
/** Ves s jamami a zásobou (bez simulace) – den `day` je poslední odsimulovaný. */
function withPits(day: number, pits: GrainPit[], looseKg = 0): VillageState {
  const s = village(day);
  s.lastDay = day;
  s.grainPits = pits.map((p) => ({ ...p }));
  s.storesKg = grainInPitsKg(pits) + looseKg;
  delete s.reservedSeedKg;
  return s;
}

describe('zrno z humna rovnou do jam', () => {
  it('vymlácené zrno jde rovnou do prázdné jámy i v lednu – bez práce, zásoby se nemění', () => {
    const day = at(601, 1, 15);
    const s = withPits(day, [pit(1, 0, 'empty'), pit(2, 0, 'empty')]);
    s.storesKg = 2000;
    addThreshedGrain(s, 2000);
    storeThreshedGrain(s, day);
    expect(s.grainPits!.map((p) => [p.state, p.grainKg, p.filledDay])).toEqual([
      ['sealed', 1500, day],
      ['sealed', 500, day],
    ]);
    expect(s.storesKg).toBe(2000);
    expect(looseGrainKg(s)).toBe(0);
    expect(s.grainPitWork!.queueKg).toBe(0);
    // další den se plní jáma, kterou začali – nic se nekope, práce žádná
    s.storesKg += 400;
    addThreshedGrain(s, 400);
    expect(grainPitTask(s, day + 1, 0)).toBe(0);
    storeThreshedGrain(s, day + 1);
    expect(s.grainPits!.map((p) => [p.grainKg, p.filledDay])).toEqual([
      [1500, day],
      [900, day],
    ]);
  });

  it('zbytek, na který jáma nezbyla, zůstane doma – do později vykopané jámy se nenosí', () => {
    const day = at(600, 9, 10);
    const s = withPits(day, [pit(1, 0, 'empty')]);
    s.storesKg = 3000;
    addThreshedGrain(s, 3000);
    storeThreshedGrain(s, day);
    expect(s.grainPits!.map((p) => p.grainKg)).toEqual([1500]);
    expect(looseGrainKg(s)).toBe(1500);
    expect(s.grainPitWork!.queueKg).toBe(0);
    s.grainPits!.push({ ...pit(2, 0, 'empty'), dugDay: day });
    storeThreshedGrain(s, day + 1);
    expect(s.grainPits!.map((p) => p.grainKg)).toEqual([1500, 0]);
    expect(looseGrainKg(s)).toBe(1500);
  });

  it('osivo, které ves drží, zůstane doma', () => {
    const day = at(600, 9, 10);
    const s = withPits(day, [pit(1, 0, 'empty')]);
    s.storesKg = 1500;
    s.reservedSeedKg = 400;
    addThreshedGrain(s, 1500);
    storeThreshedGrain(s, day);
    expect(s.grainPits![0]!.grainKg).toBe(1100);
    expect(looseGrainKg(s)).toBe(400);
  });

  it('starší ves se zrnem čekajícím na humně: první den se uloží, co se vejde do prázdných jam, zbytek zůstane doma', () => {
    const day = at(600, 12, 10);
    const s = withPits(day, [pit(1, 0, 'empty')], 2000);
    s.grainPitWork = { queueKg: 2000, manDays: 0 };
    const next = advanceVillage(s, day + 1, null);
    expect(next.grainPits![0]).toMatchObject({ id: 1, state: 'sealed' });
    expect(next.grainPits![0]!.grainKg).toBeGreaterThan(1400);
    expect(next.grainPitWork!.queueKg).toBe(0);
    expect(looseGrainKg(next)).toBeGreaterThan(0);
    expect(grainInPitsKg(next.grainPits) + looseGrainKg(next)).toBeCloseTo(next.storesKg, 9);
  });

  it('ves bez výmlatu jámy nekope – zásoby osadníků leží doma', () => {
    const s = advanceVillage(village(at(600, 3, 1), false), at(601, 2, 1), null);
    expect(s.grainPits).toEqual([]);
    expect(s.grainPitWork).toBeUndefined();
  });
});

describe('jámy se kopou dopředu', () => {
  it('kope se, když prázdné jámy nestačí na čekané zrno; na zbytek pod GRAIN_PITS.minFillKg ne', () => {
    const day = at(600, 5, 10);
    const s = withPits(day, [pit(1, 0, 'empty')]);
    const dig = GRAIN_PITS.digManDays;
    expect(grainPitTask(s, day, 1500)).toBe(0);
    expect(grainPitTask(s, day, 1500 + GRAIN_PITS.minFillKg - 1)).toBe(0);
    expect(grainPitTask(s, day, 1500 + GRAIN_PITS.minFillKg)).toBeCloseTo(dig, 9);
    expect(grainPitTask(s, day, 3000 + GRAIN_PITS.minFillKg)).toBeCloseTo(2 * dig, 9);
    // jáma, kterou plní, se počítá s místem, které v ní zbývá
    const filling = withPits(day, [pit(1, 1000, 'sealed')]);
    filling.grainPitWork = { queueKg: 0, manDays: 0, fillingId: 1 };
    expect(grainPitTask(filling, day, 500)).toBe(0);
    expect(grainPitTask(filling, day, 500 + GRAIN_PITS.minFillKg)).toBeCloseTo(dig, 9);
  });

  it('v zamrzlé zemi se nekope – od prosince do února', () => {
    const s = withPits(at(600, 5, 10), []);
    expect(grainPitTask(s, at(600, 11, 30), 3000)).toBeGreaterThan(0);
    expect(grainPitTask(s, at(600, 12, 1), 3000)).toBe(0);
    expect(grainPitTask(s, at(601, 1, 15), 3000)).toBe(0);
    expect(grainPitTask(s, at(601, 2, 28), 3000)).toBe(0);
    expect(grainPitTask(s, at(601, 3, 1), 3000)).toBeGreaterThan(0);
  });

  it('práce se střádá – jáma je hotová, až na ni práce stačí; místo nové jámy se drží', () => {
    const day = at(600, 6, 5);
    const s = withPits(day, []);
    let picks = 0;
    const site = (): { x: number; z: number } => ({ x: 10 + picks++, z: 0 });
    const first = workGrainPits(s, day, 1, site);
    expect(s.grainPits).toEqual([]);
    expect(s.grainPitWork!.site).toMatchObject({ x: 10, z: 0 });
    expect(first?.pit).toEqual(s.grainPitWork!.site);
    workGrainPits(s, day, 1, site);
    expect(picks).toBe(1);
    workGrainPits(s, day + 1, GRAIN_PITS.digManDays - 2, site);
    expect(s.grainPits).toEqual([
      expect.objectContaining({
        id: first!.pit.id,
        x: 10,
        grainKg: 0,
        state: 'empty',
        dugDay: day + 1,
      }),
    ]);
    expect(s.grainPitWork!.site).toBeUndefined();
    expect(s.grainPitWork!.manDays).toBe(0);
  });

  it('ves, které jámy nestačí na čekanou úrodu, kope před žní, když má volnou práci; naplnění nestojí práci', () => {
    // první sklizeň vsi založené v březnu je malá – sleduje se druhý rok
    let s = advanceVillage(withThreshingFloor(village(at(600, 3, 1))), at(601, 2, 28), null);
    expect(s.grainPits).toEqual([]);
    const dugIn = (from: number, to: number): number =>
      s.grainPits!.filter((p) => p.dugDay >= from && p.dugDay <= to).length;
    let pitLabor = 0;
    for (let day = at(601, 3, 1); day <= at(601, 11, 30); day++) {
      s = advanceVillage(s, day, null);
      for (const share of s.labor?.shares ?? []) {
        if (share.activity === 'grain-pit') pitLabor += share.manDays;
      }
      expect(grainInPitsKg(s.grainPits) + looseGrainKg(s)).toBeCloseTo(s.storesKg, 6);
      expect(s.grainPits!.filter((p) => p.state === 'open').length).toBeLessThanOrEqual(1);
      expect(s.grainPitWork?.queueKg ?? 0).toBe(0);
    }
    // jáma na ozim a jař je vykopaná dřív, než se žne
    expect(dugIn(at(601, 3, 1), at(601, 7, 31))).toBeGreaterThan(0);
    // práce na jamách je jen kopání – zrno z humna do jam nic nestojí
    const dug = dugIn(at(601, 3, 1), at(601, 11, 30));
    expect(pitLabor).toBeGreaterThan((dug - 1) * GRAIN_PITS.digManDays);
    expect(pitLabor).toBeLessThan((dug + 1) * GRAIN_PITS.digManDays);
    expect(grainInPitsKg(s.grainPits)).toBeGreaterThan(0);
    // v zamrzlé zemi (prosinec–únor) se nekopalo
    for (const p of s.grainPits!) {
      expect([12, 1, 2]).not.toContain(dateOfDayIndex(p.dugDay).month);
    }
  }, 120_000);
});

describe('jedna otevřená jáma', () => {
  it('ubude-li víc zásob, než je zrna mimo jámy, otevře se jáma zapečetěná nejdéle', () => {
    const s = withPits(at(600, 12, 1), [pit(1, 1500, 'sealed', 300), pit(2, 1500, 'sealed', 200)]);
    s.storesKg -= 200;
    drawGrainPits(s);
    expect(s.grainPits!.map((p) => [p.id, p.state, p.grainKg])).toEqual([
      [1, 'sealed', 1500],
      [2, 'open', 1300],
    ]);
    // jí se z otevřené – druhá zůstane zapečetěná, dokud se otevřená nevyprázdní
    s.storesKg -= 1500;
    drawGrainPits(s);
    expect(s.grainPits!.map((p) => [p.id, p.state, p.grainKg])).toEqual([
      [1, 'open', 1300],
      [2, 'empty', 0],
    ]);
    expect(openGrainPits(s).map((p) => p.id)).toEqual([1]);
  });

  it('zrno mimo jámy se jí napřed; pohled ukáže jámy po odběru i před dalším dnem', () => {
    const s = withPits(at(600, 12, 1), [pit(1, 1500, 'sealed')], 300);
    s.storesKg -= 200;
    drawGrainPits(s);
    expect(s.grainPits![0]!.state).toBe('sealed');
    // akce hráče (prodej) ubere zásoby – pohled odebere z jámy jako simulace, stav se nemění
    s.storesKg -= 400;
    expect(currentGrainPits(s)).toEqual([
      expect.objectContaining({ state: 'open', grainKg: 1200 }),
    ]);
    expect(s.grainPits![0]!.state).toBe('sealed');
  });

  it('za rok simulace je otevřená nejvýš jedna jáma a zrno se jí z jam', () => {
    let s = withGrainPits(oldVillage(at(600, 3, 1), false), null);
    expect(s.grainPits!.filter((p) => p.state === 'open')).toHaveLength(1);
    const before = s.storesKg;
    for (let day = at(600, 3, 1); day <= at(601, 2, 28); day += 7) {
      s = advanceVillage(s, day, null);
      expect(s.grainPits!.filter((p) => p.state === 'open').length).toBeLessThanOrEqual(1);
      expect(grainInPitsKg(s.grainPits)).toBeCloseTo(s.storesKg, 6);
    }
    expect(s.storesKg).toBeLessThan(before);
  }, 120_000);
});

describe('ztráty v zapečetěné jámě', () => {
  it('zapečetěné zrno ubývá GRAIN_PITS.sealedLossPerYear, ostatní jako dosud', () => {
    const s = withPits(at(600, 12, 1), [pit(1, 1500, 'sealed'), pit(2, 500, 'open')], 0);
    const keep = grainStoresKeep(s, 0)!;
    const sealed = (1 - GRAIN_PITS.sealedLossPerYear) ** (1 / 365);
    const open = (1 - 0.1) ** (1 / 365);
    expect(keep).toBeCloseTo((1500 * sealed + 500 * open) / 2000, 12);
    // bez zapečetěného zrna jídlo počítá ztrátu jako dřív
    expect(grainStoresKeep(withPits(at(600, 12, 1), [pit(2, 500, 'open')]), 0)).toBeUndefined();
    // jídlo dne s jamami ubere méně zásob než bez nich
    const meal = (keepPerDay?: number): number =>
      eatDiet({
        grainKg: 2000,
        ...(keepPerDay === undefined ? {} : { grainKeepPerDay: keepPerDay }),
        meatKg: 0,
        fruitKg: 0,
        needPerDay: 10,
        daysToHarvest: 100,
        daysToRot: 0,
        daysToMeatEnd: 1,
        potteryCoverage: 0,
      }).grainKg;
    expect(meal(keep)).toBeGreaterThan(meal());
    // po jídle dne jámy ztratí totéž – zásoby pořád sedí se součtem jam
    s.storesKg = meal(keep);
    settleGrainPits(s, at(600, 12, 1), 0);
    expect(grainInPitsKg(s.grainPits)).toBeCloseTo(s.storesKg, 9);
    expect(s.grainPits![0]!.grainKg).toBeCloseTo(1500 * sealed, 9);
  });

  it('ves se zásobami v jamách má po roce víc obilí než ves bez jam', () => {
    const start = oldVillage(at(600, 3, 1), false);
    start.storesKg = 6000;
    const plain = advanceVillage(start, at(600, 12, 31), null);
    const pits = advanceVillage(withGrainPits(start, null), at(600, 12, 31), null);
    expect(plain.storesKg).toBeGreaterThan(0);
    expect(pits.storesKg).toBeGreaterThan(plain.storesKg);
  }, 120_000);
});

describe('prázdná jáma se použije znovu, dosloužilá se zasype', () => {
  it('zrno jde napřed do prázdné jámy – nová se nekope', () => {
    const day = at(600, 9, 15);
    const s = withPits(day, [pit(1, 0, 'empty')]);
    const noDig = (): never => {
      throw new Error('nová jáma se nekope');
    };
    expect(grainPitTask(s, day, 1500, noDig)).toBe(0);
    s.storesKg = 1500;
    addThreshedGrain(s, 1500);
    storeThreshedGrain(s, day);
    expect(s.grainPits).toEqual([
      expect.objectContaining({ id: 1, grainKg: 1500, state: 'sealed', filledDay: day }),
    ]);
  });

  it('prázdná jáma po GRAIN_PITS.lifeYears se zasype a kope se nová', () => {
    const day = at(600, 9, 15);
    const old = { ...pit(1, 0, 'empty'), dugDay: day - GRAIN_PITS.lifeYears * 365 };
    const s = withPits(day, [old]);
    expect(grainPitTask(s, day, 1500)).toBeCloseTo(GRAIN_PITS.digManDays, 9);
    settleGrainPits(s, day, 0);
    expect(s.grainPits).toEqual([]);
  });
});

describe('stavba na zavřené jámě', () => {
  it('zrno se přendá do prázdné jámy bez ztráty, jáma zmizí', () => {
    const s = withPits(at(600, 12, 1), [pit(1, 1500, 'sealed'), pit(2, 0, 'empty')]);
    const stores = s.storesKg;
    moveGrainFromPits(s, at(600, 12, 1), new Set([1]));
    expect(s.grainPits).toEqual([
      expect.objectContaining({ id: 2, grainKg: 1500, state: 'sealed' }),
    ]);
    expect(s.storesKg).toBe(stores);
  });

  it('bez prázdné jámy jde zrno domů – zásoby se nemění, jí se napřed', () => {
    const s = withPits(at(600, 12, 1), [pit(1, 1500, 'sealed'), pit(2, 800, 'sealed')]);
    moveGrainFromPits(s, at(600, 12, 1), new Set([1]));
    expect(s.grainPits!.map((p) => p.id)).toEqual([2]);
    expect(s.storesKg).toBe(2300);
    expect(looseGrainKg(s)).toBe(1500);
  });

  it('po akci hráče: obydlí přes zapečetěnou jámu – jáma zmizí, zrno se přendá', () => {
    const landscape = makeLandscape();
    const s = withPits(at(600, 12, 1), [pit(1, 1500, 'sealed'), pit(2, 0, 'empty')]);
    s.grainPits![0]!.x = 60;
    s.grainPits![0]!.z = 60;
    expect(withoutBuiltOverGrainPits(s, landscape)).toBe(s);
    const built: VillageState = {
      ...s,
      dwellings: [
        ...s.dwellings,
        {
          id: 999,
          type: 'zemnice',
          position: { x: 60, z: 60, rotation: 0 },
          builtDay: at(600, 11, 1),
          condition: 1,
        } as VillageState['dwellings'][number],
      ],
    };
    expect(coveredGrainPitIds(built, landscape)).toEqual(new Set([1]));
    const next = withoutBuiltOverGrainPits(built, landscape);
    expect(next.grainPits).toEqual([expect.objectContaining({ id: 2, grainKg: 1500 })]);
    expect(next.storesKg).toBe(built.storesKg);
    // vstup se nemění
    expect(built.grainPits).toHaveLength(2);
  });
});

describe('místo jámy', () => {
  const landscape = makeLandscape({
    // voda na políčku východně od humna
    surface: (x, y) => (x === 10 && y === 8 ? 'water' : 'meadow'),
  });
  const floor = { x: 20, z: 7.5, rotation: 0 };
  const withFloor = (): VillageState => {
    const s = village(at(600, 3, 1));
    s.threshingFloors = [{ id: 70_000, position: floor, builtDay: at(600, 4, 1) }];
    s.grainPits = [];
    return s;
  };

  /** Místa jam – všechna nalezená. */
  const found = (sites: ({ x: number; z: number } | null)[]): { x: number; z: number }[] =>
    sites.map((p) => {
      expect(p).not.toBeNull();
      return p!;
    });

  it('u humna (do GRAIN_PITS.siteM), mimo humno, jeho vstup, pole a vodu, jámy od sebe', () => {
    const s = withFloor();
    const sites = found(grainPitSites(s, at(600, 9, 1), landscape, null, 6));
    const footprint = threshingFloorFootprint(floor);
    for (const p of sites) {
      expect(Math.hypot(p.x - floor.x, p.z - floor.z)).toBeLessThanOrEqual(GRAIN_PITS.siteM);
      expect(pointInPolygon([p.x, p.z], footprint)).toBe(false);
      // vstup na předku (+z) zůstane volný
      expect(Math.hypot(p.x - floor.x, p.z - (floor.z + HUMNO.sizeM.z / 2 + 1))).toBeGreaterThan(4);
      // voda – políčko (10, 8) = x 30–45, z 0–15
      expect(p.x >= 30 && p.x <= 45 && p.z >= 0 && p.z <= 15).toBe(false);
    }
    for (let i = 0; i < sites.length; i++) {
      for (let j = i + 1; j < sites.length; j++) {
        expect(
          Math.hypot(sites[i]!.x - sites[j]!.x, sites[i]!.z - sites[j]!.z),
        ).toBeGreaterThanOrEqual(GRAIN_PITS.spacingM);
      }
    }
    // deterministicky
    expect(grainPitSites(withFloor(), at(600, 9, 1), landscape, null, 6)).toEqual(sites);
    expect(chooseGrainPitSite(s, at(600, 9, 1), landscape)).toEqual(sites[0]);
  });

  it('bez humna u dvorce; bez krajiny řada jam kus od humna', () => {
    const s = village(at(600, 3, 1));
    s.grainPits = [];
    const site = chooseGrainPitSite(s, at(600, 9, 1), landscape)!;
    expect(Math.hypot(site.x - HOME.x, site.z - HOME.z)).toBeLessThanOrEqual(GRAIN_PITS.siteM);
    const flat = grainPitSites(withFloor(), at(600, 9, 1), null, null, 2);
    expect(flat).toEqual([
      { x: floor.x + 12, z: floor.z },
      { x: floor.x + 12 + GRAIN_PITS.spacingM, z: floor.z },
    ]);
  });

  it('mimo zemní práce vozové cesty – pláň i svah úvozu celé plánované osy', () => {
    const before = found(grainPitSites(withFloor(), at(600, 9, 1), landscape, null, 6));
    // osa vozové cesty přes první místo jámy, úvoz 2 m (svah 1 : 1 do 4,75 m od osy), nehotová
    const z = before[0]!.z;
    const s = withFloor();
    s.roads = roadsWith([
      { x: -100, z, y: -2 },
      { x: 100, z, y: -2 },
    ]);
    const sites = found(grainPitSites(s, at(600, 9, 1), landscape, null, 6));
    // jáma s okrajem (2,2 m) ani nezasahuje do svahu úvozu
    for (const p of sites) expect(Math.abs(p.z - z)).toBeGreaterThanOrEqual(4.75 + 2.2 - 0.01);
    expect(before.some((p) => Math.abs(p.z - z) < 6.9)).toBe(true);
  });

  it('míjí rudiště a hliniště (Martin 31. 10. 2026)', () => {
    const before = found(grainPitSites(withFloor(), at(600, 9, 1), landscape, null, 3));
    const s = withFloor();
    s.orePits = [
      { x: before[0]!.x, z: before[0]!.z, smithId: 1, kg: 100, day: at(600, 8, 1) },
      { x: before[1]!.x, z: before[1]!.z, smithId: 2, kg: 100, day: at(600, 8, 1), clay: true },
    ];
    const sites = found(grainPitSites(s, at(600, 9, 1), landscape, null, 3));
    for (const p of sites) {
      for (const o of s.orePits) {
        expect(Math.hypot(p.x - o.x, p.z - o.z)).toBeGreaterThanOrEqual(GRAIN_PITS.orePitClearM);
      }
    }
  });

  it('bez vhodného místa do 180 m jámu nevykopou – zrno zůstane mimo jámy', () => {
    const forest = makeLandscape({ surface: () => 'forest' });
    const s = withFloor();
    expect(grainPitSites(s, at(600, 9, 1), forest, null, 2)).toEqual([null, null]);
    expect(chooseGrainPitSite(s, at(600, 9, 1), forest)).toBeNull();
    // převod: zásoby zůstanou doma, jámy žádné
    const old = oldVillage(at(600, 3, 1));
    old.storesKg = 3000;
    const converted = withGrainPits(old, forest);
    expect(converted.grainPits).toEqual([]);
    expect(looseGrainKg(converted)).toBe(3000);
  });
});

describe('bez místa pro novou jámu', () => {
  it('letos se nekope, zrno jde jen do prázdných jam, zbytek domů; příští rok se místo hledá znovu', () => {
    const day = at(600, 9, 15);
    const s = withPits(day, [pit(1, 0, 'empty')]);
    let asked = 0;
    const none = (): null => {
      asked++;
      return null;
    };
    expect(grainPitTask(s, day, 3000, none)).toBe(0);
    expect(asked).toBe(1);
    expect(s.grainPitWork!.noSiteYear).toBe(600);
    expect(s.grainPitWork!.site).toBeUndefined();
    s.storesKg = 3000;
    addThreshedGrain(s, 3000);
    storeThreshedGrain(s, day);
    expect(s.grainPits!.map((p) => [p.id, p.grainKg, p.state])).toEqual([[1, 1500, 'sealed']]);
    expect(looseGrainKg(s)).toBe(1500);
    // letos už nic – místo se nehledá znovu
    expect(grainPitTask(s, day + 1, 3000, none)).toBe(0);
    expect(asked).toBe(1);
    // příští rok znovu
    const next = at(601, 5, 20);
    expect(grainPitTask(s, next, 3000, () => ({ x: 9, z: 9 }))).toBeCloseTo(
      2 * GRAIN_PITS.digManDays,
      9,
    );
    expect(s.grainPitWork!.site).toMatchObject({ x: 9, z: 9 });
  });
});

describe('zemní práce vozové cesty přes jámu', () => {
  const landscape = makeLandscape();
  const sealed = (): VillageState => {
    const s = withPits(at(600, 12, 1), [pit(1, 1500, 'sealed'), pit(2, 0, 'empty')]);
    s.grainPits![0]!.x = 60;
    s.grainPits![0]!.z = 60;
    return s;
  };

  it('pláň nebo svah úvozu přes zavřenou jámu – zrno se přendá jako pod stavbou', () => {
    // pláň přes jámu (bez úpravy výšky)
    const flat = sealed();
    flat.roads = roadsWith([
      { x: 0, z: 61, y: 0 },
      { x: 100, z: 61, y: 0 },
    ]);
    expect(coveredGrainPitIds(flat, landscape)).toEqual(new Set([1]));
    expect(coveredGrainPitIds(flat, null)).toEqual(new Set([1]));
    // osa 4 m vedle: pláň (2,75 m) jámu (1,2 m) mine, úvoz 2 m se svahem ji zasáhne
    const cut = sealed();
    cut.roads = roadsWith([
      { x: 0, z: 64, y: -2 },
      { x: 100, z: 64, y: -2 },
    ]);
    expect(coveredGrainPitIds(cut, landscape)).toEqual(new Set([1]));
    const level = sealed();
    level.roads = roadsWith([
      { x: 0, z: 64, y: 0 },
      { x: 100, z: 64, y: 0 },
    ]);
    expect(coveredGrainPitIds(level, landscape)).toEqual(new Set());
    const next = withoutBuiltOverGrainPits(cut, landscape);
    expect(next.grainPits).toEqual([expect.objectContaining({ id: 2, grainKg: 1500 })]);
    expect(next.storesKg).toBe(cut.storesKg);
  });
});

describe('převod starší vsi', () => {
  it('zásoby jdou do jam u dvorce bez práce – zapečetěné kromě poslední; jednou', () => {
    const old = oldVillage(at(600, 3, 1));
    old.storesKg = 3711.4;
    const next = withGrainPits(old, makeLandscape());
    expect(next).not.toBe(old);
    expect(old.grainPits).toBeUndefined();
    expect(next.storesKg).toBe(3711.4);
    expect(next.grainPits!.map((p) => [p.state, p.grainKg])).toEqual([
      ['sealed', 1500],
      ['sealed', 1500],
      ['open', expect.closeTo(711.4, 9)],
    ]);
    expect(grainInPitsKg(next.grainPits)).toBeCloseTo(next.storesKg, 9);
    expect(next.grainPitWork).toBeUndefined();
    expect(new Set(next.grainPits!.map((p) => p.id)).size).toBe(3);
    expect(next.nextId).toBe(old.nextId + 3);
    for (const p of next.grainPits!) {
      expect(Math.hypot(p.x - HOME.x, p.z - HOME.z)).toBeLessThanOrEqual(GRAIN_PITS.siteM);
    }
    expect(withGrainPits(next, makeLandscape())).toBe(next);
  });
});

describe('práce na jámách v rozdělení práce', () => {
  it('práce dne jde k jámě, do které se ukládá', () => {
    const s = village(at(600, 9, 2));
    const labor = laborDay(s, at(600, 9, 2), {
      allocation: {
        dailyMin: 0,
        eldersDailyMin: 0,
        lordField: 0,
        harvestHands: 0,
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
          'grain-pit': 2,
          watch: 0,
          herding: 0,
          'orchard-care': 0,
          'orchard-harvest': 0,
          'vine-care': 0,
          vintage: 0,
          'locust-hatch': 0,
        },
        taskAmounts: [2],
        common: 0,
      },
      repairs: [],
      constructions: [],
      grainPits: { manDays: 2, pit: { id: 77, x: 12, z: 3 } },
    });
    expect(labor.shares).toContainEqual({
      activity: 'grain-pit',
      target: { kind: 'grain-pit', id: 77, x: 12, z: 3 },
      manDays: 2,
    });
  });
});
