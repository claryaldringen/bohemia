import { beforeAll, describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  length2,
  obstaclesOf,
  type Landscape,
  type LayerVersions,
  type ObstacleLayer,
  type SkeletonRiverPort,
  type SkeletonSlice,
} from '../../../landscape';
import { riverNetwork } from '../../boats/river-route';
import { startChurch } from '../../buildings/church-build';
import { defaultChurchDims } from '../../buildings/church-geometry';
import { foundVillage, startPier } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { cartTargets } from '../../livestock/draft';
import { checkWorkshopPlacement } from '../../placement/placement-dwellings';
import { checkPierPlacement } from '../../placement/placement-pier';
import { CRAFT_BASE, MASON_CRAFTS } from '../../rules';
import { newSteward } from '../../steward/steward-state';
import { TRADE_GOODS, isPeopleGood } from '../../trade/goods';
import { villageGoodStock } from '../../trade/trade';
import type { Construction, Person, VillageState } from '../../types';
import { boatYearCost, boatsWanted } from '../boats';
import { newWorkshop } from '../crafts';

// Dva roky vsi s molem (plán Monoxyly a molo, Úloha 14; boats.md – Ověření): ves u řeky kostry,
// kterou 12 let řídí správce, dostane dílnu tesaře, hřivny na kování vozu, kamenický kostel
// s lomem na břehu ≈ 600 m po proudu a začne stavět molo. Za dva roky se molo postaví, tesař
// vydlabe člun a člun veze kámen z lomu, seno a snopy. Dopočet po dnech i po náhodných kouscích
// (i přes 1. 11. – rok člunů a vozů) dá týž stav jako vcelku; nikde NaN ani záporná zásoba. Táž ves
// bez mola nemá po člunech stopu a vozů nechce méně než ves s molem. Vlkov (bez řeky) hlídá zlatý
// otisk vsi (village-golden*.test.ts) – přepočet se nespouští.

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });
/** Výřez kostry s jednou řekou ze severu na jih (jako v testech jízd a svozu člunem). */
const ROVNE: SkeletonSlice = {
  world: 1,
  rivers: [port('N', 60, 35, 'in'), port('S', 70, 35, 'out')],
  trails: [],
};

const YEAR = 365;
const FOUNDED = dayIndexOf({ year: 503, month: 3, day: 1 });
const GROW_YEARS = 12;
const YEARS = 2;
/** Dvorec u bodu osy 100, lom u bodu 180 (po proudu), kostel u bodu 97. */
const HOME_AT = 100;
const QUARRY_AT = 180;
const CHURCH_AT = 97;
const EPS = 1e-6;

interface World {
  landscape: Landscape;
  obstacles: ObstacleLayer;
  /** Ves po 12 letech správce, dvorec 40 m od řeky. */
  grown: VillageState;
}

/** Bod `beyondM` za levým okrajem vody u bodu osy `i`. */
function leftBank(landscape: Landscape, i: number, beyondM: number): { x: number; z: number } {
  const axis = riverNetwork(landscape)!.axes[0]!;
  const a = axis[i - 2]!;
  const b = axis[i + 2]!;
  const v = axis[i]!;
  const len = length2(b.x - a.x, b.z - a.z);
  const n = { x: -(b.z - a.z) / len, z: (b.x - a.x) / len };
  return { x: v.x + n.x * (v.halfLeft + beyondM), z: v.z + n.z * (v.halfLeft + beyondM) };
}

function buildWorld(): World {
  const landscape = generateLandscape(1, SKELETON, undefined, ROVNE);
  const obstacles = obstaclesOf(landscape);
  const home = leftBank(landscape, HOME_AT, 40);
  const founded = foundVillage({
    seed: 4242,
    day: FOUNDED,
    dwellingPosition: { x: Math.round(home.x), z: Math.round(home.z), rotation: 0 },
  });
  const grown = advanceVillage(
    { ...founded, steward: newSteward(FOUNDED, true) },
    FOUNDED + GROW_YEARS * YEAR,
    obstacles,
    landscape,
  );
  return { landscape, obstacles, grown };
}

/** Dílna tesaře co nejblíž dvorci (mřížka po 5 m) bez překážek a bez půdy vsi pod sebou. */
function addCarpenter(s: VillageState, world: World): void {
  const center = s.dwellings[0]!.position;
  const offsets: { dx: number; dz: number }[] = [];
  for (let dx = -120; dx <= 120; dx += 5) {
    for (let dz = -120; dz <= 120; dz += 5) offsets.push({ dx, dz });
  }
  offsets.sort((a, b) => a.dx * a.dx + a.dz * a.dz - (b.dx * b.dx + b.dz * b.dz) || a.dx - b.dx);
  const position = offsets
    .map(({ dx, dz }) => ({
      x: Math.round(center.x + dx),
      z: Math.round(center.z + dz),
      rotation: 0,
    }))
    .find((p) => {
      const c = checkWorkshopPlacement(world.landscape, s, 'carpenter', p, world.obstacles);
      return c.ok && c.obstacleIds.length === 0 && c.takenLand.length === 0;
    });
  if (!position) throw new Error('Pro dílnu tesaře se nenašlo místo.');
  const day = s.lastDay;
  const id = s.nextId++;
  s.dwellings.push({
    id,
    type: CRAFT_BASE.carpenter,
    builtDay: day,
    condition: 1,
    position,
    workshop: { ...newWorkshop('carpenter'), skillTracked: true },
  });
  const father = s.nextId++;
  s.people.push(
    {
      id: father,
      bornDay: day - 30 * 366,
      dwellingId: id,
      sex: 'male',
      practice: { carpenter: 10 },
    },
    {
      id: s.nextId++,
      bornDay: day - 16 * 366,
      dwellingId: id,
      sex: 'male',
      practice: { carpenter: 2 },
      fatherId: father,
    },
  );
}

/** Kamenický kostel u dvorce (přípravu má hotovou) s mistry, lomem na břehu po proudu a zásobou jídla. */
function addChurch(start: VillageState, world: World): VillageState {
  const s = start;
  const day = s.lastDay;
  const person = (extra: Partial<Person>): Person => ({
    id: s.nextId++,
    bornDay: day - 30 * 366,
    dwellingId: s.dwellings[0]!.id,
    sex: 'male',
    faith: 'christian',
    ...extra,
  });
  s.people.push(...MASON_CRAFTS.map((mason) => person({ mason })), person({}), person({}));
  s.storesKg += 30_000;
  s.lodge = { circle: 'carolingian', invitedDay: day - 60 };
  const quarry = leftBank(world.landscape, QUARRY_AT, 5);
  s.quarries = [{ outcropId: 7, x: quarry.x, z: quarry.z, rotation: 0, builtDay: day - 10 }];
  const at = leftBank(world.landscape, CHURCH_AT, 30);
  const r = startChurch(s, day, null, null, {
    type: 'rotunda',
    dims: defaultChurchDims('rotunda'),
    position: { x: at.x, z: at.z, rotation: 0 },
  });
  if (!r.ok) throw new Error(r.reason);
  const c = churchOf(r.state)!;
  c.done = c.church!.prepManDays;
  delete c.wood;
  return r.state;
}

/** Molo na prvním místě levého břehu od bodu osy HOME_AT, které projde kontrolou bez polí. */
function addPier(s: VillageState, world: World): VillageState {
  for (let d = 0; d < 40; d++) {
    for (const i of d === 0 ? [HOME_AT] : [HOME_AT + d, HOME_AT - d]) {
      for (const beyond of [3, 4, 5, 6]) {
        const at = leftBank(world.landscape, i, beyond);
        const check = checkPierPlacement(
          world.landscape,
          s,
          { ...at, rotation: 0 },
          world.obstacles,
        );
        if (!check.ok || check.takenLand.length > 0) continue;
        return startPier(s, s.lastDay, check.position!, world.obstacles, {
          obstacleCost: check.obstacleCost,
          obstacleIds: check.obstacleIds,
        });
      }
    }
  }
  throw new Error('Pro molo se nenašlo místo.');
}

/** Ves z vyrostlé vsi: tesař, hřivny na kování (ves nemá kováře), kostel s lomem a případně molo. */
function riverVillage(world: World, pier: boolean): VillageState {
  let s = structuredClone(world.grown);
  addCarpenter(s, world);
  s.crafts = { ...(s.crafts ?? { charcoalKg: 0, potteryKg: 0 }), ironBarsKg: 40 };
  s = addChurch(s, world);
  return pier ? addPier(s, world) : s;
}

const churchOf = (s: VillageState): Construction | undefined =>
  s.constructions.find((c) => c.kind === 'church');

/** Hotová práce na kostele (čd po druzích práce dohromady). */
const churchDone = (s: VillageState): number =>
  Object.values(churchOf(s)?.church?.done ?? {}).reduce((n, v) => n + (v ?? 0), 0);

/** Cesta k první hodnotě, která není konečné číslo (NaN, ±Infinity – JSON by uložil null). */
function nonFinite(value: unknown, path = 'stav'): string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? null : path;
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const found = nonFinite(v, `${path}.${k}`);
      if (found) return found;
    }
  }
  return null;
}

/** Záporná zásoba vsi (zboží bez lidí, klády); nic = null. */
function negativeStock(s: VillageState): string | null {
  for (const good of TRADE_GOODS) {
    if (isPeopleGood(good)) continue;
    const stock = villageGoodStock(s, good, s.lastDay);
    if (!(stock >= -EPS)) return `${good}: ${stock}`;
  }
  if (!((s.woodLogs ?? 0) >= -EPS)) return `woodLogs: ${s.woodLogs}`;
  return null;
}

/** Klíče stavu, které patří člunům a molu (ves bez mola je mít nesmí). */
function boatKeys(value: unknown, path = 'stav', found: string[] = []): string[] {
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (/boat|pier/i.test(k)) found.push(`${path}.${k}`);
      boatKeys(v, `${path}.${k}`, found);
    }
  }
  return found;
}

/** Deterministická „náhoda“ dělení dnů (LCG) – Math.random v jádru nesmí být. */
function chunkEnds(from: number, to: number): number[] {
  const steps = [1, 1, 1, 2, 3, 5, 8, 13, 21, 40];
  let r = 20261204;
  const ends = new Set<number>();
  for (let day = from; day < to;) {
    r = (Math.imul(r, 1103515245) + 12345) >>> 0;
    day = Math.min(to, day + steps[(r >>> 16) % steps.length]!);
    ends.add(day);
  }
  // rok člunů a vozů se uzavírá 1. 11. – kousek končí den před ním, v něm i den po něm
  for (let year = dateOfDayIndex(from).year; year <= dateOfDayIndex(to).year; year++) {
    const first = dayIndexOf({ year, month: 11, day: 1 });
    for (const d of [first - 1, first, first + 1]) if (d > from && d < to) ends.add(d);
  }
  return [...ends].sort((a, b) => a - b);
}

/** Jízdy člunu za dva roky – dny s podílem práce člunu podle cíle (`LaborShare.boat`). */
type BoatDays = Record<string, number>;

interface Runs {
  whole: VillageState;
  daily: VillageState;
  chunked: VillageState;
  /** Stav po každém kousku náhodného dělení (kontrola NaN a záporných zásob). */
  pieces: VillageState[];
  boatDays: BoatDays;
  /** Ves bez mola (vcelku). */
  without: VillageState;
}

let world: World;
let runs: Runs;

beforeAll(() => {
  world = buildWorld();
  const start = riverVillage(world, true);
  const end = start.lastDay + YEARS * YEAR;
  const step = (s: VillageState, to: number): VillageState =>
    advanceVillage(s, to, world.obstacles, world.landscape);
  const whole = step(structuredClone(start), end);
  let daily = structuredClone(start);
  const boatDays: BoatDays = {};
  while (daily.lastDay < end) {
    daily = step(daily, daily.lastDay + 1);
    for (const share of daily.labor?.shares ?? []) {
      if (!share.boat) continue;
      const key = `${share.job ?? share.activity}:${share.target.kind}`;
      boatDays[key] = (boatDays[key] ?? 0) + 1;
    }
  }
  let chunked = structuredClone(start);
  const pieces: VillageState[] = [];
  for (const to of chunkEnds(start.lastDay, end)) {
    chunked = step(chunked, to);
    pieces.push(chunked);
  }
  const without = step(riverVillage(world, false), end);
  runs = { whole, daily, chunked, pieces, boatDays, without };
}, 600_000);

describe('dva roky vsi s molem (boats.md – Ověření)', () => {
  it('molo se postaví, tesař vydlabe člun, člun veze kámen z lomu, seno a snopy', () => {
    const { whole, boatDays } = runs;
    expect(whole.piers).toHaveLength(1);
    expect(whole.piers![0]!.builtDay).not.toBeNull();
    expect(whole.chronicle.some((e) => e.kind === 'boat-made')).toBe(true);
    expect(whole.boats?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(boatDays['stone:quarry'] ?? 0).toBeGreaterThan(100);
    expect(boatDays['haul:meadow'] ?? 0).toBeGreaterThan(0);
    expect(boatDays['haul:field'] ?? 0).toBeGreaterThan(0);
    expect(churchOf(whole)!.stoneBoat?.drive).not.toBeNull();
  });

  it('rok člunů: první člun ušetří víc, než stojí – ves ho chce a má', () => {
    const { whole } = runs;
    const year = whole.boatDemand?.lastYear;
    expect(year).toBeDefined();
    expect(year!.saved[0]!).toBeGreaterThan(boatYearCost());
    expect(boatsWanted(whole)).toBeGreaterThanOrEqual(1);
    expect(whole.boats!.length).toBeGreaterThanOrEqual(boatsWanted(whole));
  });

  it('člun zlevní kostel – ves s molem postaví víc než bez mola', () => {
    expect(churchDone(runs.whole)).toBeGreaterThan(churchDone(runs.without));
  });

  it('vozů s molem ves nechce víc než bez mola', () => {
    const withPier = cartTargets(runs.whole);
    const without = cartTargets(runs.without);
    expect(withPier['two-wheel']).toBeLessThanOrEqual(without['two-wheel']);
    expect(withPier['four-wheel']).toBeLessThanOrEqual(without['four-wheel']);
    expect(runs.whole.carts?.length ?? 0).toBeLessThanOrEqual(runs.without.carts?.length ?? 0);
  });

  it('dopočet po dnech i po náhodných kouscích (i přes 1. 11.) = vcelku', () => {
    expect(runs.daily).toEqual(runs.whole);
    expect(runs.chunked).toEqual(runs.whole);
  });

  it('nikde NaN ani nekonečno, žádná záporná zásoba', () => {
    for (const s of [...runs.pieces, runs.without]) {
      expect(nonFinite(s)).toBeNull();
      expect(negativeStock(s)).toBeNull();
    }
  });

  it('ves bez mola stejné krajiny – po člunech ani molu ani stopa', () => {
    expect(boatKeys(runs.without)).toEqual([]);
    expect(runs.without.chronicle.some((e) => /boat|pier/.test(e.kind))).toBe(false);
  });
});
