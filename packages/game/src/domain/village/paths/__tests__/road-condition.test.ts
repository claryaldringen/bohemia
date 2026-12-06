import { describe, expect, it } from 'vitest';
import { cutDeadRoads, abandonBlockedStretches } from '../roads-overgrow';
import {
  roadFullCondition,
  roadPieces,
  settleRoadCondition,
  withRoadCondition,
  withRoadConditionOf,
} from '../road-condition';
import { routeCells } from '../routes';
import { roadChains } from '../road-chains';
import { trafficAt, trafficField } from '../traffic-field';
import { ROAD_DECAY } from '../../rules';
import type {
  Construction,
  Road,
  RoadApple,
  RoadPoint,
  VillageRoads,
  VillageState,
  StoredRoute,
} from '../../types';

// Stav cest z držení, ne z provozu (building-paths.md – Pravidlo 3, Martin 5. 12. 2026: „ano“ –
// „Cesta zůstává, dokud stojí stavba, ke které vede.“): držená cesta je plná, nedržená zarůstá
// podle druhu (paths.md – Zarůstání).

const YEAR = 365.25;
/** Žádná držená cesta. */
const NONE: ReadonlySet<number> = new Set();

function road(id: number, grade: Road['grade'] = 'trodden', x = 0, lengthM = 100): Road {
  return {
    id,
    points: [
      { x, z: 0 },
      { x, z: lengthM },
    ],
    bornDay: 0,
    grade,
    traffic: [0],
    spots: [],
  };
}

function roadsOf(...list: Road[]): VillageRoads {
  return {
    nextId: 100,
    roads: list,
    trees: [],
    labor: { from: 0, days: 0, shares: [] },
  };
}

/** Kusy podle `c` (stav kusu po kusu v pořadí od začátku osy). */
function withPieces(r: Road, c: (k: number) => number): Road {
  r.condition = roadPieces(r.points).map((p, k) => ({ x: p.x, z: p.z, c: c(k) }));
  return r;
}

/** Živé (neopuštěné) cesty – všechny držené. */
const liveIds = (roads: VillageRoads): Set<number> =>
  new Set(roads.roads.filter((r) => !r.abandoned).map((r) => r.id));

/** Po `days` dnech v krocích po 30 dnech (měsíčně): kolik dnů přežije nedržená cesta `road`. */
function survivesDays(grade: Road['grade']): number {
  const roads = roadsOf(road(1, grade));
  let day = 0;
  for (; day < 40 * YEAR; day += 30) {
    settleRoadCondition(roads, [], undefined, NONE, day, day + 30);
    cutDeadRoads(roads, [], undefined, day + 30);
    if (roads.roads.length === 0) return day + 30;
  }
  return Infinity;
}

describe('zarůstání podle druhů (paths.md – Zarůstání)', () => {
  it('bez držení zmizí vyšlapaná za 5 let, upravená za 15, vozová za 30 (± měsíc)', () => {
    for (const [grade, kind] of [
      ['trodden', ROAD_DECAY.trodden],
      ['improved', ROAD_DECAY.improved],
      ['wagon', ROAD_DECAY.wagon],
    ] as const) {
      const days = survivesDays(grade);
      expect(Math.abs(days - kind.years * YEAR)).toBeLessThanOrEqual(30);
    }
  });

  it.each([
    ['trodden', 5],
    ['improved', 15],
    ['wagon', 30],
  ] as const)('nedržená %s zmizí za %i let', (grade, years) => {
    const before = roadsOf(road(1, grade));
    settleRoadCondition(before, [], undefined, NONE, 0, Math.floor(years * YEAR) - 1);
    expect(before.roads[0]!.condition!.every((p) => p.c > 0)).toBe(true);
    const after = roadsOf(road(1, grade));
    settleRoadCondition(after, [], undefined, NONE, 0, Math.ceil(years * YEAR));
    expect(after.roads[0]!.condition!.every((p) => p.c === 0)).toBe(true);
  });

  it('držená cesta zůstane plná i bez provozu', () => {
    const r = roadsOf(road(1));
    const held = r.roads[0]!;
    settleRoadCondition(r, [], undefined, new Set([held.id]), 0, 3000);
    expect(held.condition).toBeUndefined();
  });

  it('zarůstající cesta, kterou znovu drží stavba, je plná', () => {
    const r = roadsOf(road(1));
    settleRoadCondition(r, [], undefined, NONE, 0, 365);
    expect(r.roads[0]!.condition![0]!.c).toBeLessThan(roadFullCondition(r.roads[0]!));
    settleRoadCondition(r, [], undefined, new Set([1]), 365, 366);
    expect(r.roads[0]!.condition).toBeUndefined();
  });

  it('zemská stezka a cesta ve vylepšení se nemění, držená je plná, nedržená zarůstá', () => {
    const roads = roadsOf(
      road(1),
      withPieces(road(2, 'trodden', 10), () => 500),
      road(3, 'trodden', 20),
      road(4, 'trodden', 30),
    );
    const trails = [{ pieces: [{ roadId: 1 }] }] as unknown as VillageState['trails'];
    const works = [{ roadIds: [2] }] as unknown as Construction[];
    // cesta 3 je držená (vede ke stavbě), cesta 4 nikam
    settleRoadCondition(roads, works, trails, new Set([3]), 0, 3 * YEAR);
    const state = (id: number): Road => roads.roads.find((r) => r.id === id)!;
    expect(state(1).condition).toBeUndefined();
    // úsek ve vylepšení se nemění ani k plnému stavu
    expect(state(2).condition!.every((p) => p.c === 500)).toBe(true);
    expect(state(3).condition).toBeUndefined();
    expect(state(4).condition).toBeDefined();
  });

  it('po kusech: zarostlý konec se oddělí a zbytek žije se starým id', () => {
    const r = road(1, 'trodden', 0, 200);
    const full = roadFullCondition(r);
    // vzdálená půlka (kusy od z = 100) zbývá na měsíc
    const roads = roadsOf(withPieces(r, (k) => (k < 4 ? full : 30 * ROAD_DECAY.trodden.keep)));
    roads.roads[0]!.spots = [{ id: 1, x: 3, z: 20 }];
    for (let day = 0; day < YEAR; day += 30) {
      settleRoadCondition(roads, [], undefined, NONE, day, day + 30);
      cutDeadRoads(roads, [], undefined, day + 30);
    }
    expect(roads.roads).toHaveLength(1);
    const kept = roads.roads[0]!;
    expect(kept.id).toBe(1);
    expect(kept.points[0]!.z).toBe(0);
    expect(kept.points[kept.points.length - 1]!.z).toBeLessThan(120);
    expect(kept.spots).toEqual([{ id: 1, x: 3, z: 20 }]);
    expect(roads.cutEnds).toBeDefined();
  });

  it('kronika: opuštěný kus pod stavbou si nese konce cesty z řezu (D67)', () => {
    const ends = [
      { kind: 'dwelling', type: 'dvorec' },
      { kind: 'place', place: 'water' },
    ] as const;
    const noteOf = (roadId: number) => ({ chain: [roadId], ends: [...ends] as [never, never] });
    const roads = roadsOf(road(1, 'trodden', 0, 100));
    const blocked = (_x: number, z: number): boolean => z >= 40 && z <= 60;
    expect(abandonBlockedStretches(roads, [], undefined, blocked, noteOf)).toBe(true);
    const abandoned = roads.roads.filter((r) => r.abandoned);
    expect(abandoned).toHaveLength(1);
    expect(abandoned[0]!.formerEnds).toEqual([...ends]);
    expect(roads.roads.filter((r) => !r.abandoned && r.formerEnds)).toHaveLength(0);
  });

  it('kronika: konce cesty před zánikem, část cesty jen u rozříznutí (D67)', () => {
    const ends = [
      { kind: 'dwelling', type: 'dvorec' },
      { kind: 'place', place: 'water' },
    ] as const;
    const noteOf = (roadId: number) => ({ chain: [roadId], ends: [...ends] as [never, never] });
    const whole = roadsOf(road(1, 'trodden', 0, 100));
    const long = road(1, 'trodden', 0, 200);
    const full = roadFullCondition(long);
    const cut = roadsOf(withPieces(long, (k) => (k < 4 ? full : 30 * ROAD_DECAY.trodden.keep)));
    const events: unknown[] = [];
    const cutEvents: unknown[] = [];
    for (let day = 0; day < 6 * YEAR; day += 30) {
      settleRoadCondition(whole, [], undefined, NONE, day, day + 30);
      events.push(...cutDeadRoads(whole, [], undefined, day + 30, noteOf));
    }
    for (let day = 0; day < YEAR; day += 30) {
      settleRoadCondition(cut, [], undefined, NONE, day, day + 30);
      cutEvents.push(...cutDeadRoads(cut, [], undefined, day + 30, noteOf));
    }
    expect(events).toEqual([
      expect.objectContaining({ kind: 'road-overgrown', roadId: 1, ends: [...ends] }),
    ]);
    expect(events[0]).not.toHaveProperty('part');
    expect(cutEvents).toEqual([
      expect.objectContaining({ kind: 'road-overgrown', ends: [...ends], part: true }),
    ]);
  });

  it('dopočet po 1, 7 a 30 dnech dá totéž co najednou (bit po bitu)', () => {
    const run = (step: number): VillageRoads => {
      const long = road(1, 'trodden', 0, 150);
      const roads = roadsOf(
        withPieces(long, (k) => (k % 2 === 0 ? roadFullCondition(long) : 20_000 - 3_000 * k)),
        withPieces(road(2, 'trodden', 20, 60), () => 4_000),
      );
      for (let d = 0; d < 360; d += step) {
        settleRoadCondition(roads, [], undefined, new Set([2]), d, Math.min(360, d + step));
      }
      return JSON.parse(JSON.stringify(roads)) as VillageRoads;
    };
    expect(run(7)).toEqual(run(360));
    expect(run(1)).toEqual(run(360));
    expect(run(30)).toEqual(run(360));
  });
});

describe('opuštěný kus pod stavbou (paths.md – Stavba přes cestu)', () => {
  const under =
    (a: number, b: number) =>
    (_x: number, z: number): boolean =>
      z >= a && z <= b;

  it('kus pod stavbou je opuštěný, zbytky po stranách žijí se starým id a místy na stromy', () => {
    const roads = roadsOf(road(1, 'trodden', 0, 200));
    roads.roads[0]!.spots = [
      { id: 1, x: 3, z: 20 },
      { id: 2, x: 3, z: 90 },
      { id: 3, x: 3, z: 170 },
    ];
    expect(abandonBlockedStretches(roads, [], undefined, under(70, 110))).toBe(true);
    const abandoned = roads.roads.filter((r) => r.abandoned);
    const alive = roads.roads.filter((r) => !r.abandoned);
    expect(abandoned).toHaveLength(1);
    expect(abandoned[0]!.points[0]!.z).toBeGreaterThanOrEqual(68);
    expect(alive.map((r) => r.id)).toContain(1);
    expect(alive).toHaveLength(2);
    expect(alive.flatMap((r) => r.spots.map((s) => s.id)).sort()).toEqual([1, 3]);
    // opuštěný kus není v řetězech a druhé spuštění už nic nemění
    expect(
      roadChains(roads.roads)
        .flat()
        .map((l) => l.road.id),
    ).not.toContain(abandoned[0]!.id);
    const before = JSON.stringify(roads);
    expect(abandonBlockedStretches(roads, [], undefined, under(70, 110))).toBe(false);
    expect(JSON.stringify(roads)).toBe(before);
  });

  it('rozříznutá cesta ke stavbě: `to` a `siteId` dostane zbytek se začátkem osy, `from` s koncem', () => {
    // building-paths.md – Pravidlo 3: zbytek u vchodu drží stavba dál, zbytek u sousední stavby
    // první cesty vsi drží ta (`Road.from`); opuštěný kus pod stavbou klíče nemá
    const r = road(1, 'trodden', 0, 200);
    r.to = 'dwelling:7';
    r.from = 'pen:3';
    r.siteId = 42;
    const roads = roadsOf(r);
    expect(abandonBlockedStretches(roads, [], undefined, under(70, 110))).toBe(true);
    const at = (z: number): Road =>
      roads.roads.find((q) => !q.abandoned && q.points.some((p) => p.z === z))!;
    expect(at(0)).toMatchObject({ id: 1, to: 'dwelling:7', siteId: 42 });
    expect(at(0).from).toBeUndefined();
    expect(at(200)).toMatchObject({ from: 'pen:3' });
    expect(at(200).to).toBeUndefined();
    expect(at(200).siteId).toBeUndefined();
    const abandoned = roads.roads.find((q) => q.abandoned)!;
    expect([abandoned.to, abandoned.from, abandoned.siteId]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('zarostlý začátek cesty: zbytek u konce si nechá jen `from`', () => {
    const r = road(1, 'trodden', 0, 200);
    r.to = 'dwelling:7';
    r.from = 'pen:3';
    const full = roadFullCondition(r);
    const roads = roadsOf(withPieces(r, (k) => (k < 4 ? 0 : full)));
    cutDeadRoads(roads, [], undefined, 30);
    expect(roads.roads).toHaveLength(1);
    expect(roads.roads[0]).toMatchObject({ from: 'pen:3' });
    expect(roads.roads[0]!.to).toBeUndefined();
  });

  it('úsek hotové stezky pod stavbou se opustí, stezka vede po zbytcích ve svém směru; stezka ve stavbě ne', () => {
    // stezka jde od severu (úsek 2, z 100–140) na jih po úseku 1 – proti jeho ose (z 0 → 100)
    const north: Road = {
      ...road(2, 'improved'),
      points: [
        { x: 0, z: 140 },
        { x: 0, z: 100 },
      ],
    };
    const roads = roadsOf(road(1, 'improved'), north);
    const trail = {
      pieces: [
        { roadId: 2, grade: 'improved', manDays: 5 },
        { roadId: 1, grade: 'improved', manDays: 9 },
      ],
    };
    const trails = [trail] as unknown as VillageState['trails'];
    const works = [{ roadIds: [1] }] as unknown as Construction[];
    expect(abandonBlockedStretches(roads, works, trails, under(40, 60))).toBe(false);
    expect(abandonBlockedStretches(roads, [], trails, under(40, 60))).toBe(true);
    const south = roads.roads.find((r) => r.id === 1)!;
    expect(south.points[south.points.length - 1]!.z).toBeLessThan(40);
    const rest = roads.roads.find((r) => !r.abandoned && r.id !== 1 && r.id !== 2)!;
    expect(rest.points[0]!.z).toBeGreaterThan(60);
    expect(trail.pieces).toEqual([
      { roadId: 2, grade: 'improved', manDays: 5 },
      { roadId: rest.id, grade: 'improved', manDays: 9 },
      { roadId: 1, grade: 'improved', manDays: 0 },
    ]);
    // celý úsek pod stavbou ze stezky vypadne
    const whole = roadsOf(road(1, 'improved', 0, 60));
    const only = [{ pieces: [{ roadId: 1, grade: 'improved', manDays: 3 }] }];
    abandonBlockedStretches(whole, [], only as unknown as VillageState['trails'], under(-5, 70));
    expect(only[0]!.pieces).toEqual([]);
  });

  it('stezka ve směru osy: zbytky za sebou v pořadí osy, celý úsek pod stavbou ji o úsek připraví', () => {
    const south: Road = {
      ...road(2, 'improved'),
      points: [
        { x: 0, z: -40 },
        { x: 0, z: 0 },
      ],
    };
    const roads = roadsOf(south, road(1, 'improved'));
    const trail = {
      pieces: [
        { roadId: 2, grade: 'improved', manDays: 1 },
        { roadId: 1, grade: 'improved', manDays: 9 },
      ],
    };
    const trails = [trail] as unknown as VillageState['trails'];
    abandonBlockedStretches(roads, [], trails, under(40, 60));
    const rest = roads.roads.find((r) => !r.abandoned && r.id !== 1 && r.id !== 2)!;
    expect(trail.pieces.map((p) => p.roadId)).toEqual([2, 1, rest.id]);
    // úsek 2 leží celý pod stavbou – stezka o něj přijde
    abandonBlockedStretches(roads, [], trails, under(-50, 5));
    expect(roads.roads.find((r) => r.id === 2)!.abandoned).toBe(true);
    expect(trail.pieces.map((p) => p.roadId)).not.toContain(2);
  });

  it('celá cesta pod stavbou zůstane jedním opuštěným úsekem se starým id', () => {
    const roads = roadsOf(road(1, 'trodden', 0, 60));
    abandonBlockedStretches(roads, [], undefined, under(-5, 70));
    expect(roads.roads).toHaveLength(1);
    expect(roads.roads[0]).toMatchObject({ id: 1, abandoned: true });
  });

  it('opuštěný kus bledne a zmizí podle druhu', () => {
    const roads = roadsOf(road(1, 'trodden', 0, 60));
    abandonBlockedStretches(roads, [], undefined, under(-5, 70));
    let day = 0;
    for (; day < 6 * YEAR && roads.roads.length > 0; day += 30) {
      settleRoadCondition(roads, [], undefined, NONE, day, day + 30);
      cutDeadRoads(roads, [], undefined, day + 30);
    }
    expect(roads.roads).toHaveLength(0);
    expect(day).toBeLessThanOrEqual(5 * YEAR + 60);
  });
});

describe('zánik kusů – zbytky, jabloně, volné konce', () => {
  it('opuštěný úsek s nestejným stavem kusů zůstane opuštěný – zbytky neoživnou', () => {
    const r = withPieces(road(1, 'trodden', 0, 200), (k) => (k === 4 ? 0 : 30));
    r.abandoned = true;
    const roads = roadsOf(r);
    cutDeadRoads(roads, [], undefined, 10);
    expect(roads.roads.length).toBeGreaterThanOrEqual(2);
    expect(roads.roads.every((x) => x.abandoned === true)).toBe(true);
    expect(roadChains(roads.roads)).toHaveLength(0);
  });

  it('zarostlý kus uprostřed: zbytky mají volné konce u řezu, stromy stojí dál u zbytku', () => {
    const r = withPieces(road(1, 'trodden', 0, 200), (k) => (k === 4 ? 0 : 30));
    r.spots = [
      { id: 1, x: 3, z: 10 },
      { id: 2, x: 3, z: 190 },
      { id: 3, x: 3, z: 112 },
    ];
    const roads = roadsOf(r);
    const events = cutDeadRoads(roads, [], undefined, 10);
    expect(events.map((e) => e.kind)).toEqual(['road-overgrown']);
    expect(roads.roads).toHaveLength(2);
    const [first, second] = roads.roads as [Road, Road];
    expect(first.id).toBe(1);
    expect(first.openEnds).toEqual([false, true]);
    expect(second.openEnds).toEqual([true, false]);
    expect(roads.cutEnds).toHaveLength(2);
    // strom na zaniklém kuse zmizel z míst, ostatní zůstaly u svých zbytků
    expect(first.spots.map((s) => s.id)).toEqual([1]);
    expect(second.spots.map((s) => s.id)).toEqual([2]);
  });

  it('jabloně jdou ke zbytku, po zaniklé cestě se přepojí na nejbližší jinou nebo zaniknou', () => {
    const apple = (id: number, roadId: number, x: number, z: number): RoadApple => ({
      id,
      roadId,
      x,
      z,
      distanceM: 50,
      plantedDay: 0,
    });
    // cesta 1 se rozřízne, jabloň u druhého zbytku přejde na jeho nové id
    const cut = withPieces(road(1, 'trodden', 0, 200), (k) => (k === 4 ? 0 : 30));
    const a = roadsOf(cut);
    a.apples = [apple(1, 1, 4, 20), apple(2, 1, 4, 180)];
    cutDeadRoads(a, [], undefined, 10);
    const ids = a.roads.map((x) => x.id);
    expect(a.apples.map((x) => x.roadId)).toEqual([ids[0], ids[1]]);
    // celá cesta zanikne: jabloň u sousední cesty se přepojí, osamělá zanikne
    const dying = withPieces(road(1, 'trodden', 0, 100), () => 0);
    const b = roadsOf(dying, road(2, 'trodden', 20, 100));
    b.apples = [apple(1, 1, 4, 20), apple(2, 1, -500, 20)];
    cutDeadRoads(b, [], undefined, 10);
    expect(b.roads.map((x) => x.id)).toEqual([2]);
    expect(b.apples).toEqual([expect.objectContaining({ id: 1, roadId: 2 })]);
  });

  it('opuštěná cesta se nedrží, ani když je mezi drženými, a zmizí', () => {
    const r = road(1, 'trodden', 0, 60);
    r.abandoned = true;
    const roads = roadsOf(r);
    let day = 0;
    for (; day < 6 * YEAR && roads.roads.length > 0; day += 30) {
      settleRoadCondition(roads, [], undefined, new Set([1]), day, day + 30);
      cutDeadRoads(roads, [], undefined, day + 30);
    }
    expect(roads.roads).toHaveLength(0);
  });
});

describe('stav cest staré vsi (withRoadCondition)', () => {
  const stateOf = (roads: VillageRoads): VillageState => ({ roads }) as unknown as VillageState;

  it('kus s provozem nad prahem je plný, tichý začne zarůstat; jednou a idempotentně, nic nezmizí hned', () => {
    const busy: Road = { ...road(1), traffic: [2, 2, 2, 2, 2] };
    const quiet: Road = { ...road(2, 'trodden', 10), traffic: [2, 0, 0, 0, 0] };
    const lazy: Road = { ...road(3, 'wagon', 20), traffic: [0, 0, 0, 0, 0] };
    const state = stateOf(roadsOf(busy, quiet, lazy));
    const once = withRoadCondition(state);
    expect(once.roads!.conditionSeeded).toBe(true);
    const by = (id: number): Road => once.roads!.roads.find((r) => r.id === id)!;
    expect(by(1).condition).toBeUndefined();
    const q = by(2).condition!;
    expect(q.length).toBeGreaterThan(0);
    expect(q[0]!.c).toBeGreaterThan(0);
    expect(q[0]!.c).toBeLessThan(roadFullCondition(by(2)));
    // vozová: 5 tichých let z 30 – plný × 25/30
    expect(by(3).condition![0]!.c).toBe(Math.round((roadFullCondition(by(3)) * 25) / 30));
    expect(withRoadCondition(once)).toBe(once);
    // vstupní stav se nezměnil
    expect(state.roads!.conditionSeeded).toBeUndefined();
    expect(withRoadConditionOf(roadsOf(busy))).toBe(false);
  });

  it('kusy z roadPieces mají střed na ose', () => {
    const pieces = roadPieces([
      { x: 0, z: 0 },
      { x: 0, z: 100 },
    ] as RoadPoint[]);
    expect(pieces).toHaveLength(4);
    expect(pieces[0]!.z).toBeCloseTo(12.5, 1);
  });
});

describe('provozní pole tras (paths.md – Zarůstání, Provoz po cestě)', () => {
  const CELL_M = 1.25;
  /** Trasa na sever od buňky (i, 0) o `n` buněk – kód kroků 0,1 (směr 2) po dvou. */
  const north = (i: number, n: number, trips: number): StoredRoute => ({
    from: 'a',
    to: 'b',
    purpose: 'water',
    trips,
    start: [i, 0],
    steps: 'S'.repeat(n / 2),
  });
  const at = (key: string, list: StoredRoute[], x: number, z: number): number =>
    trafficAt(trafficField({ key, list }, CELL_M), x, z);

  // 6. 12. 2026 – provoz po cestě z pásu buněk (`trafficOnRoads`) zmizel s vyšlapaností; roční
  // provoz cesty (`Road.traffic`) se čte z provozního pole
  it('trasa nese provoz v pásu ± 1 políčka 3,75 m, dvě trasy se sčítají, každá jednou', () => {
    const along = north(0, 80, 300);
    expect(routeCells(along).slice(0, 3)).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
    ]);
    expect(at('a', [along], 0, 50)).toBe(300);
    // 5 m vedle pás dosáhne, 20 m vedle ne
    expect(at('b', [north(4, 80, 300)], 0, 50)).toBe(300);
    expect(at('c', [north(16, 80, 300)], 0, 50)).toBe(0);
    expect(at('d', [along, north(1, 80, 50)], 0.6, 50)).toBe(350);
  });
});

describe('opuštěné úseky – bez držení', () => {
  it('opuštěný úsek bledne a zmizí podle druhu, i když je mezi drženými', () => {
    const roads = roadsOf({ ...road(1, 'improved'), abandoned: true });
    let day = 0;
    for (; day < 40 * YEAR && roads.roads.length > 0; day += 30) {
      settleRoadCondition(roads, [], undefined, new Set([1]), day, day + 30);
      cutDeadRoads(roads, [], undefined, day + 30);
    }
    expect(Math.abs(day - ROAD_DECAY.improved.years * YEAR)).toBeLessThanOrEqual(30);
  });

  it('opuštěný kus pod hotovou stavbou zmizí do roka, vozová taky', () => {
    for (const grade of ['trodden', 'wagon'] as const) {
      const roads = roadsOf(road(1, grade, 0, 200));
      const blocked = (_x: number, z: number): boolean => z >= 70 && z <= 110;
      let day = 0;
      for (; day < 2 * YEAR; day += 30) {
        abandonBlockedStretches(roads, [], undefined, blocked);
        settleRoadCondition(roads, [], undefined, liveIds(roads), day, day + 30);
        cutDeadRoads(roads, [], undefined, day + 30);
        if (!roads.roads.some((r) => r.abandoned)) break;
      }
      expect(day).toBeLessThan(YEAR);
      // živé zbytky po stranách zůstanou
      expect(roads.roads.length).toBe(2);
    }
  });
});
