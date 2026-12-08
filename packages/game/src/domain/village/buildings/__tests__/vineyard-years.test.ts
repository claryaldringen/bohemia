import { beforeAll, describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  obstaclesOf,
  tileCenterWorld,
  type Landscape,
  type ObstacleLayer,
} from '../../../landscape';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { summarizeVillage, type WineSummary } from '../../core/summary';
import { hungerSplit } from '../../people/hunger-groups';
import { communionTodayL, drinkWine } from '../../people/wine-drink';
import { placementVillageOf, villageDwellingPositions } from '../../placement/placement-village';
import { vineyardPartsFromCells } from '../../placement/placement-vineyard';
import { vineyardGround } from '../../placement/vineyard-slope';
import { VINEYARD, WINE } from '../../rules';
import { newSteward } from '../../steward/steward-state';
import { TRADE_GOODS, isPeopleGood } from '../../trade/goods';
import { marketStance } from '../../trade/market-stance';
import { villageGoodStock } from '../../trade/trade';
import { drinkingNeedL, wineYearNeedL } from '../../trade/wine-need';
import type { TileCell, VillageState, VineyardWork } from '../../types';
import { applyBuildIntent } from '../build-intent';
import { defaultChurchDims } from '../church-geometry';
import { pressedWineL, squareWineL, villageVineyards, villageWineL } from '../vineyard';

// Dva roky vsi s vinicí (plán vína, Úloha 18; wine.md – Ověření): ves na krajině s kopcem, kterou
// 12 let řídil správce (vinici tehdy neznala), dostane od hráče starou vinici vysazenou v dubnu 851
// se čtverci na svahu ke slunci i jinde (na pole smí – ubere díl pole), novou vinici k výsadbě,
// kostel s knězem, otroka a dvoukolák. Dva roky: péče, vinobraní před setím ozimu, víno přibývá
// a nekazí se, přijímání a pití podle postavení, štěstí z vína a přebytek na trhu. Dopočet po dnech
// i po náhodných kouscích (i přes 1. 3., 1. 9. a 1. 11.) dá týž stav jako vcelku; nikde NaN ani
// záporná zásoba. Táž ves bez vinice nemá po víně stopu. Vlkov (bez vinice) hlídá zlatý otisk vsi
// (village-golden*.test.ts) – přepočet se nespouští.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const YEAR = 365;
const FOUNDED = at(845, 2, 15);
const START = at(857, 2, 15);
const END = START + 2 * YEAR;
/** Stará vinice – vysazená před šesti lety, od 5. roku plná úroda. */
const PLANTED = at(851, 4, 20);
const EPS = 1e-6;
const HA = 10_000;

interface World {
  landscape: Landscape;
  obstacles: ObstacleLayer;
  /** Ves po 12 letech správce (bez vinice – novinku nezná). */
  grown: VillageState;
}

function buildWorld(): World {
  const landscape = generateLandscape(1, CURRENT_LAYER_VERSIONS);
  const obstacles = obstaclesOf(landscape);
  const site = landscape.villageSite;
  const c = tileCenterWorld(landscape, site.x, site.y);
  const founded = foundVillage({
    seed: 4242,
    day: FOUNDED,
    dwellingPosition: { x: c.x, z: c.z, rotation: 0 },
  });
  // správce vinici nezná (novinka až „v roce 3000“) – vinice zasadí jen hráč v testu
  const grown = advanceVillage(
    { ...founded, steward: newSteward(FOUNDED, true), discoveries: { vineyard: 3000 } },
    START,
    obstacles,
    landscape,
  );
  return { landscape, obstacles, grown };
}

/** Políčko, kam jde vinice bez překážek: svah ke slunci, pod polem, vzdálenost od obydlí. */
interface Site {
  cell: TileCell;
  sunny: boolean;
  field: boolean;
  distanceM: number;
}

const key = (c: TileCell): string => `${c.x},${c.y}`;

/** Políčka do 16 od sídla, kam jde vinice (ne neprůchodný svah, bez překážek a posvátných míst). */
function vineyardSites(s: VillageState, world: World): Map<string, Site> {
  const village = placementVillageOf(s, s.lastDay);
  const homes = villageDwellingPositions(village);
  const site = world.landscape.villageSite;
  const sites = new Map<string, Site>();
  for (let dx = -16; dx <= 16; dx++) {
    for (let dy = -16; dy <= 16; dy++) {
      const cell = { x: site.x + dx, y: site.y + dy };
      const ground = vineyardGround(world.landscape, undefined, cell);
      if (ground === 'steep') continue;
      const p = vineyardPartsFromCells(world.landscape, village, [cell], homes, world.obstacles);
      if (!p.check.ok || p.obstacleCost > 0 || p.sacredCells.length > 0) continue;
      sites.set(key(cell), {
        cell,
        sunny: ground === 'sun',
        field: p.takenLand.length > 0,
        distanceM: p.squares[0]!.distanceM,
      });
    }
  }
  return sites;
}

/**
 * Souvislá vinice: od políčka ke slunci nejblíž obydlí přibírá sousedy – napřed `sun` čtverců ke
 * slunci, pak `plain` ostatních (vždy nejbližší k obydlí). `whole` – začne od nejbližšího políčka
 * ke slunci, odkud vinice doroste do plné velikosti (cesty k místům bez stavění – building-paths.md
 * – mohou nejbližší políčko odříznout); žádné takové – od nejbližšího.
 */
function region(sites: Map<string, Site>, sun: number, plain: number, whole = false): TileCell[] {
  const seeds = [...sites.values()]
    .sort((a, b) => a.distanceM - b.distanceM)
    .filter((x) => x.sunny);
  const first = grow(sites, seeds[0]!, sun, plain);
  if (!whole) return first;
  for (const seed of seeds) {
    const cells = grow(sites, seed, sun, plain);
    if (cells.length === sun + plain) return cells;
  }
  return first;
}

/** Vinice od políčka `seed` (`region`). */
function grow(sites: Map<string, Site>, seed: Site, sun: number, plain: number): TileCell[] {
  const chosen = new Map<string, Site>([[key(seed.cell), seed]]);
  const neighbours = (x: Site): Site[] =>
    [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]
      .map(([dx, dy]) => sites.get(key({ x: x.cell.x + dx!, y: x.cell.y + dy! })))
      .filter((n): n is Site => n !== undefined && !chosen.has(key(n.cell)));
  for (const [sunny, want] of [
    [true, sun],
    [false, plain],
  ] as const) {
    while ([...chosen.values()].filter((x) => x.sunny === sunny).length < want) {
      const next = [...chosen.values()]
        .flatMap(neighbours)
        .filter((n) => n.sunny === sunny)
        .sort((a, b) => a.distanceM - b.distanceM)[0];
      if (!next) break;
      chosen.set(key(next.cell), next);
    }
  }
  return [...chosen.values()].map((x) => x.cell);
}

function plantVineyard(s: VillageState, world: World, cells: TileCell[]): VillageState {
  const r = applyBuildIntent(s, s.lastDay, world.landscape, world.obstacles, {
    kind: 'vineyard',
    cells,
  });
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/**
 * Ves hráče (bez správce) se znalostí vinice od 850, kostelem s knězem, otrokem a dvoukolákem;
 * s `vineyards` i se starou vinicí (40 čtverců ke slunci, 20 jinde – kolik jich souvisle je)
 * a novou vinicí (3 + 3 čtverce mimo pole, ne u staré vinice) k výsadbě v dubnu.
 */
function wineVillage(world: World, vineyards: boolean, knowsVineyard = true): VillageState {
  let s = structuredClone(world.grown);
  delete s.steward;
  s.discoveries = { ...s.discoveries, vineyard: knowsVineyard ? 850 : 3000 };
  const home = s.dwellings[s.dwellings.length - 1]!;
  const priestId = s.nextId++;
  s.people.push(
    {
      id: priestId,
      bornDay: START - 35 * 366,
      dwellingId: home.id,
      sex: 'male',
      faith: 'christian',
      priest: true,
    },
    { id: s.nextId++, bornDay: START - 25 * 366, dwellingId: home.id, sex: 'male', slave: true },
  );
  const lord = s.dwellings[0]!.position;
  s.churches = [
    {
      id: s.nextId++,
      type: 'chancel',
      dims: defaultChurchDims('chancel'),
      position: { x: lord.x, z: lord.z - 27.5, rotation: 0 },
      finishedDay: START - 200,
      priestId,
    },
  ];
  s.carts = [{ id: s.nextId++, kind: 'two-wheel', builtDay: START - 30 }];
  if (!vineyards) return s;
  const sites = vineyardSites(s, world);
  const old = region(sites, 40, 20);
  s = plantVineyard(s, world, old);
  const oldId = villageVineyards(s)[0]!.id;
  for (const q of villageVineyards(s)[0]!.squares) {
    q.plantingDone = q.plantingCost;
    q.plantedDay = PLANTED;
  }
  s.constructions = s.constructions.filter((c) => c.vineyardId !== oldId);
  const near = (c: TileCell): boolean =>
    old.some((o) => Math.abs(o.x - c.x) + Math.abs(o.y - c.y) <= 1);
  const free = new Map([...sites].filter(([, x]) => !x.field && !near(x.cell)));
  return plantVineyard(s, world, region(free, 3, 3, true));
}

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

/** Záporná zásoba vsi (zboží bez lidí, klády, víno); nic = null. */
function negativeStock(s: VillageState): string | null {
  for (const good of TRADE_GOODS) {
    if (isPeopleGood(good)) continue;
    const stock = villageGoodStock(s, good, s.lastDay);
    if (!(stock >= -EPS)) return `${good}: ${stock}`;
  }
  if (!((s.woodLogs ?? 0) >= -EPS)) return `woodLogs: ${s.woodLogs}`;
  if (!(villageWineL(s) >= 0)) return `wineL: ${s.wineL}`;
  return null;
}

/** Klíče stavu, které patří vinici a vínu (ves bez vinice je mít nesmí). */
function wineKeys(value: unknown, path = 'stav', found: string[] = []): string[] {
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      // rok novinky `discoveries.vineyard` je znalost, ne vinice
      if (k === 'discoveries') continue;
      if (/vine|wine|vintage/i.test(k)) found.push(`${path}.${k}`);
      wineKeys(v, `${path}.${k}`, found);
    }
  }
  return found;
}

/** Deterministická „náhoda“ dělení dnů (LCG) a hranice roku vinice 1. 3., 1. 9. a 1. 11. */
function chunkEnds(from: number, to: number): number[] {
  const steps = [1, 1, 1, 2, 3, 5, 8, 13, 21, 40];
  let r = 20261204;
  const ends = new Set<number>();
  for (let day = from; day < to;) {
    r = (Math.imul(r, 1103515245) + 12345) >>> 0;
    day = Math.min(to, day + steps[(r >>> 16) % steps.length]!);
    ends.add(day);
  }
  for (let year = dateOfDayIndex(from).year; year <= dateOfDayIndex(to).year; year++) {
    for (const month of [3, 9, 11]) {
      const first = at(year, month, 1);
      for (const d of [first - 1, first, first + 1]) if (d > from && d < to) ends.add(d);
    }
  }
  return [...ends].sort((a, b) => a - b);
}

const TILLAGE = new Set(['reclaim', 'dig', 'plough', 'sow']);

/** Den dopočtu po dnech – co se dnes s vínem a vinicí stalo. */
interface DayLog {
  day: number;
  wineL: number;
  /** Vylisováno dnes (l). */
  pressedL: number;
  /** Vypito a na přijímání dnes (l) – zásoba včera + vylisováno − zásoba dnes. */
  usedL: number;
  work: VineyardWork | null | undefined;
  /**
   * Člověkodny dne: vinobraní (sběr s lisováním i posádka vozu s hrozny – `haul` do vinice; obojí
   * je práce vinobraní, `vineyardShares`) a polní práce (příprava půdy a setí).
   */
  vintageMd: number;
  tillageMd: number;
  /** Pomoc rodu vojvody se setím (podíl dne, `FarmSeason.lordSowing`). */
  lordSowing: number;
  /** Člověkodny po činnostech vinice (`vine-plant`, `vine-care`, `vintage`, odnos hroznů). */
  vineMd: Record<string, number>;
  /** Panel (každý 7. den): víno příštího dne, štěstí z vína a roční potřeba pití. */
  summary?: { wine?: WineSummary; happinessWine?: number; drinkPerDayL: number };
}

interface Runs {
  start: VillageState;
  whole: VillageState;
  daily: VillageState;
  chunked: VillageState;
  pieces: VillageState[];
  log: DayLog[];
  /** Ves bez vinice (vcelku) – zná vinici, a táž bez znalosti vinice. */
  without: VillageState;
  unknowing: VillageState;
}

const pressedOf = (w: VineyardWork | null | undefined): number =>
  w?.task === 'vintage' ? pressedWineL(w) : 0;

let runs: Runs;

beforeAll(() => {
  const world = buildWorld();
  const start = wineVillage(world, true);
  const step = (s: VillageState, to: number): VillageState =>
    advanceVillage(s, to, world.obstacles, world.landscape);
  const whole = step(structuredClone(start), END);
  let daily = structuredClone(start);
  const log: DayLog[] = [];
  while (daily.lastDay < END) {
    const before = daily;
    daily = step(daily, daily.lastDay + 1);
    const day = daily.lastDay;
    const work = daily.vineyardWork;
    const pressedL =
      work?.task === 'vintage'
        ? pressedOf(work) -
          (before.vineyardWork?.task === 'vintage' ? pressedOf(before.vineyardWork) : 0)
        : 0;
    let vintageMd = 0;
    let tillageMd = 0;
    const vineMd: Record<string, number> = {};
    for (const share of daily.labor?.shares ?? []) {
      // posádka vozu s hrozny je díl práce vinobraní – s větší vinicí převezme vůz víc nošení
      // a sběr sám jeden den klesne pod setí rodu (5. 12. 2026: cesty ke stavbám změnily ves –
      // stará vinice má 40 čtverců ke slunci místo 22, 2. 9. 857 sběr 1,34 + vůz 1,61 čd proti
      // setí rodu 1,88; building-paths.md – Pravidlo 1)
      if (
        share.activity === 'vintage' ||
        (share.activity === 'haul' && share.target.kind === 'vineyard')
      ) {
        vintageMd += share.manDays;
      }
      if (TILLAGE.has(share.activity)) tillageMd += share.manDays;
      if (share.target.kind === 'vineyard') {
        vineMd[share.activity] = (vineMd[share.activity] ?? 0) + share.manDays;
      }
    }
    const entry: DayLog = {
      day,
      wineL: villageWineL(daily),
      pressedL,
      usedL: villageWineL(before) + pressedL - villageWineL(daily),
      work: structuredClone(work),
      vintageMd,
      tillageMd,
      lordSowing: Object.values(daily.season?.lordSowing ?? {}).reduce((a, b) => a + b, 0),
      vineMd,
    };
    if (dateOfDayIndex(day).day % 7 === 0) {
      const summary = summarizeVillage(daily, day);
      entry.summary = {
        wine: summary.wine,
        happinessWine: summary.happiness.factors.wine,
        drinkPerDayL: drinkingNeedL(daily, day + 1) / 365.25,
      };
    }
    log.push(entry);
  }
  let chunked = structuredClone(start);
  const pieces: VillageState[] = [];
  for (const to of chunkEnds(start.lastDay, END)) {
    chunked = step(chunked, to);
    pieces.push(chunked);
  }
  const without = step(wineVillage(world, false), END);
  const unknowing = step(wineVillage(world, false, false), END);
  runs = { start, whole, daily, chunked, pieces, log, without, unknowing };
}, 600_000);

const yearOf = (day: number): number => dateOfDayIndex(day).year;
const monthOf = (day: number): number => dateOfDayIndex(day).month;
const VINTAGE_YEARS = [857, 858];

describe('dva roky vsi s vinicí (wine.md – Ověření)', () => {
  it('stará vinice má čtverce ke slunci i jinde, nová se vysadí v dubnu a květnu', () => {
    const [old, young] = villageVineyards(runs.whole);
    const sunny = old!.squares.filter((q) => q.sunny).length;
    expect(sunny).toBeGreaterThanOrEqual(10);
    expect(old!.squares.length - sunny).toBeGreaterThanOrEqual(10);
    // 6. 12. 2026 – provoz pěších bez uložených tras 0 (plán cest ke stavbám, Úloha 13): správce
    // vylepšuje cesty jen podle vozů a nová vinice má 5 čtverců (HEAD s nulovým provozem pěších
    // také 5); dřív 6
    // 6. 12. 2026 – provoz pěších ze sítě cest zapojený (Úloha 13 – oprava): správce vylepšuje cesty
    // i podle chůze a nová vinice má zase 6 čtverců; dřív 5
    // 8. 12. 2026 – zrno z humna rovnou do jam, jámy se kopou dopředu (fields.md – Obilné jámy,
    // Změna 8. 12. 2026): ves světa testu má za 10 let jiné jámy a pole, volné místo pro novou
    // vinici (`region` 3 × 3 mimo pole) dá 4 čtverce, všechny vysazené v dubnu 857; dřív 6
    expect(young!.squares.length).toBe(4);
    for (const q of young!.squares) {
      expect(q.plantedDay).not.toBeNull();
      expect(yearOf(q.plantedDay!)).toBe(857);
      expect([4, 5]).toContain(monthOf(q.plantedDay!));
    }
    expect(runs.whole.constructions.some((c) => c.kind === 'vineyard')).toBe(false);
    // čtverec ke slunci dá dvojnásob – 12 hl/ha, jinde 6 hl/ha
    const day = at(857, 9, 1);
    const sun = old!.squares.find((q) => q.sunny)!;
    const plain = old!.squares.find((q) => !q.sunny)!;
    expect(squareWineL(sun, day)).toBeCloseTo((2 * VINEYARD.fullYieldLPerHa * sun.areaM2) / HA);
    expect(squareWineL(plain, day)).toBeCloseTo((VINEYARD.fullYieldLPerHa * plain.areaM2) / HA);
  });

  it('péče 1. 3.–31. 8. je hotová, vinobraní sklidí celou úrodu staré vinice, nová nic', () => {
    const [old] = villageVineyards(runs.start);
    const vintages = runs.whole.chronicle.filter((e) => e.kind === 'vintage');
    expect(vintages.map((e) => yearOf(e.day))).toEqual(VINTAGE_YEARS);
    for (const year of VINTAGE_YEARS) {
      const care = runs.log.find((d) => d.day === at(year, 8, 31))!.work!;
      expect(care.task).toBe('care');
      expect(care.done).toBeCloseTo(care.required, 9);
      const full = old!.squares.reduce((n, q) => n + squareWineL(q, at(year, 9, 1)), 0);
      const vintage = runs.log.find((d) => d.day === at(year, 10, 31))!.work!;
      expect(vintage.task).toBe('vintage');
      expect(vintage.done).toBeCloseTo(vintage.required, 9);
      expect(vintage.yieldL).toBeCloseTo(full, 9);
      const e = vintages.find((x) => yearOf(x.day) === year)!;
      expect(e).toMatchObject({ kind: 'vintage', wineL: Math.round(full) });
      // práce vinice v rozdělení práce: výsadba jen v roce výsadby, péče a vinobraní oba roky
      const md = (activity: string): number =>
        runs.log
          .filter((d) => yearOf(d.day) === year)
          .reduce((n, d) => n + (d.vineMd[activity] ?? 0), 0);
      expect(md('vine-care')).toBeGreaterThan(0);
      expect(md('vintage')).toBeGreaterThan(0);
      expect(md('vine-plant') > 0).toBe(year === 857);
    }
  });

  it('napřed vinobraní, pak setí ozimu – vesnice sbírá hrozny, setí jen s pomocí rodu', () => {
    for (const year of VINTAGE_YEARS) {
      const days = runs.log.filter((d) => yearOf(d.day) === year && monthOf(d.day) >= 9);
      const open = days.filter((d) => d.work?.task === 'vintage' && d.work.done < d.work.required);
      const done = days.find((d) => d.work?.task === 'vintage' && d.work.done >= d.work.required)!;
      expect(monthOf(done.day)).toBe(9);
      for (const d of open) {
        expect(d.vintageMd).toBeGreaterThan(d.tillageMd);
        // na poli zatím jen rod vojvody (pomoc se setím, lord.md)
        if (d.tillageMd > 0) expect(d.lordSowing).toBeGreaterThan(0);
      }
      const lastSow = days.filter((d) => d.tillageMd > 0).at(-1)!;
      expect(lastSow.day).toBeGreaterThan(done.day);
    }
  });

  it('víno přibývá jen lisováním a nekazí se – ubývá jen pitím a přijímáním', () => {
    let pressed = 0;
    let used = 0;
    for (const d of runs.log) {
      expect(d.pressedL).toBeGreaterThanOrEqual(-EPS);
      expect(d.usedL).toBeGreaterThanOrEqual(-EPS);
      if (d.pressedL > 0) expect(monthOf(d.day)).toBeGreaterThanOrEqual(9);
      pressed += d.pressedL;
      used += d.usedL;
    }
    const chronicle = runs.whole.chronicle
      .filter((e) => e.kind === 'vintage')
      .reduce((n, e) => n + (e.kind === 'vintage' ? e.wineL : 0), 0);
    expect(Math.abs(pressed - chronicle)).toBeLessThan(1);
    expect(villageWineL(runs.whole)).toBeCloseTo(villageWineL(runs.start) + pressed - used, 6);
    // panel předpoví zítřejší pití a přijímání přesně (jen kde víno stačí)
    for (let i = 0; i + 1 < runs.log.length; i++) {
      const wine = runs.log[i]!.summary?.wine;
      const next = runs.log[i + 1]!;
      if (!wine || wine.stockL + next.pressedL < wine.drunkL + wine.communionL) continue;
      expect(next.usedL).toBeCloseTo(wine.drunkL + wine.communionL, 9);
    }
  });

  it('přijímání a pití podle postavení; před prvním vinobraním víno chybí, přijímání se nekoná', () => {
    const firstVintage = at(857, 9, 1);
    for (const d of runs.log.filter((x) => x.summary)) {
      const s = d.summary!;
      if (d.day < firstVintage) {
        expect(d.wineL).toBe(0);
        expect(s.wine).toMatchObject({ stockL: 0, drunkL: 0, communionMissing: true });
        expect(s.happinessWine).toBeUndefined();
        continue;
      }
      expect(s.wine!.communionMissing).toBe(false);
      expect(s.wine!.communionL).toBeCloseTo(WINE.communionLPerYear / 365.25, 12);
      // všichni dospělí dostanou celý příděl (šlechta 0,5 l, vesničan 0,1 l, otrok 0,05 l)
      expect(s.wine!.drunkL).toBeCloseTo(s.drinkPerDayL, 9);
      expect(s.happinessWine).toBeGreaterThan(0);
      expect(s.happinessWine).toBeLessThanOrEqual(WINE.happiness);
    }
    // nedostatek v téže vsi: přijímání má přednost, zbytek šlechta, ostatní nic
    const s = structuredClone(runs.whole);
    const day = s.lastDay + 1;
    const communion = communionTodayL(s);
    s.wineL = communion + 0.6;
    const drink = drinkWine(s, day, hungerSplit(s, day));
    expect(drink.communionL).toBeCloseTo(communion, 12);
    expect(drink.byGroup[0]).toBeCloseTo(0.6, 12);
    expect(drink.byGroup.slice(1).every((l) => l === 0)).toBe(true);
  });

  it('přebytek nad roční potřebu jde na trh, víno ves neshání', () => {
    const s = runs.whole;
    const stance = marketStance(s, s.lastDay);
    const spare = Math.floor(villageWineL(s) - wineYearNeedL(s, s.lastDay) + 1e-9);
    expect(spare).toBeGreaterThan(0);
    expect(stance.offer.wine).toBe(spare);
    expect(stance.wants.wine).toBeUndefined();
  });

  it('dopočet po dnech i po náhodných kouscích (i přes 1. 3., 1. 9. a 1. 11.) = vcelku', () => {
    expect(runs.daily).toEqual(runs.whole);
    expect(runs.chunked).toEqual(runs.whole);
  });

  it('nikde NaN ani nekonečno, žádná záporná zásoba', () => {
    for (const s of [...runs.pieces, runs.without, runs.unknowing]) {
      expect(nonFinite(s)).toBeNull();
      expect(negativeStock(s)).toBeNull();
    }
  });

  it('ves bez vinice stejné krajiny – po víně ani stopa, znalost vinice sama nic nemění', () => {
    expect(wineKeys(runs.without)).toEqual([]);
    expect(runs.without.chronicle.some((e) => e.kind === 'vintage')).toBe(false);
    const known = (s: VillageState): VillageState => ({ ...s, discoveries: undefined });
    expect(known(runs.without)).toEqual(known(runs.unknowing));
  });
});
