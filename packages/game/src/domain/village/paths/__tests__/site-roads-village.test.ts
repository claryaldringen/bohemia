import { describe, expect, it } from 'vitest';
import { length2, obstaclesOf } from '../../../landscape';
import { advanceVillage } from '../../core/simulate';
import { finishConstructions } from '../../core/simulate-build';
import { cancelConstruction } from '../../buildings/cancel-construction';
import { relocationPlot } from '../../buildings/plots';
import { villageEntrances } from '../building-entrances';
import { emptyRoads, hitAlongRoad, mergeRoadChains, splitRoad } from '../roads-form';
import type { SpotContext } from '../roads-trees';
import { roadFullCondition } from '../road-condition';
import { siteRoadsDay } from '../site-roads';
import { pathVillageOf, settleVillageRoads } from '../village';
import type { Construction, Road, RoadPoint, VillageState } from '../../types';
import { Y1, json, village } from '../../__tests__/abandonment-fixtures';
import { LANDSCAPE, pathTestTerrain } from '../../__tests__/paths-fixtures';

// Cesta ke stavbě se vyšlape během stavby (building-paths.md – Pravidlo 1; Martin 5. 12. 2026:
// „když se postaví nová stavba, vyšlape se už během stavby k této nové stavbě cesta“).

const LAYER = obstaclesOf(LANDSCAPE);
const START = Y1 - 30;

/** Vyšlapaná cesta po bodech. */
function road(id: number, points: RoadPoint[], to?: string): Road {
  return {
    id,
    points,
    bornDay: START - 365,
    grade: 'trodden',
    traffic: [0],
    spots: [],
    ...(to === undefined ? {} : { to }),
  };
}

/** Rozestavěná stavba se vchodem. */
function site(
  id: number,
  kind: 'dwelling' | 'idol',
  x: number,
  z: number,
  done: number,
  cost = 100,
): Construction {
  return {
    id,
    kind,
    startedDay: START,
    cost,
    done,
    dwellingType: kind === 'dwelling' ? 'zemnice' : null,
    position: { x, z, rotation: 0 },
    dwellingId: null,
    fieldId: null,
  };
}

/** Ves čtyř obydlí s cestou z = 40 (x −80 až 80) a stavbami `sites`. */
function withTrunk(...sites: Construction[]): VillageState {
  const s = village(START);
  s.roads = {
    ...emptyRoads(START),
    roads: [
      road(1, [
        { x: -80, z: 40 },
        { x: 80, z: 40 },
      ]),
    ],
    nextId: 2,
    settledDay: START,
  };
  s.constructions = sites;
  return s;
}

/** Vchod stavby `key` (paths.md – Vchody). */
function entranceOf(s: VillageState, key: string): RoadPoint {
  const e = villageEntrances(pathVillageOf(s, START, LANDSCAPE)).find((x) => x.key === key)!;
  return { x: e.x, z: e.z };
}

const siteRoad = (s: VillageState, id: number): Road | undefined =>
  s.roads!.roads.find((r) => r.siteId === id);

describe('siteRoadsDay – cesta ke stavbě během stavby', () => {
  it('cesta ke stavbě vznikne prvním dnem práce a napojí se křižovatkou', () => {
    const s = withTrunk(site(100, 'dwelling', 50, 0, 0));
    // bez práce nic
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    expect(s.roads!.roads).toHaveLength(1);
    expect(s.constructions[0]!.siteRoadDone).toBeUndefined();
    s.constructions[0]!.done = 5;
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    const made = siteRoad(s, 100)!;
    expect(made).toBeDefined();
    expect(made.grade).toBe('trodden');
    expect(made.to).toBeUndefined();
    const gate = entranceOf(s, 'site:100');
    const first = made.points[0]!;
    expect(length2(first.x - gate.x, first.z - gate.z)).toBeLessThan(0.01);
    // napojení na ose staré cesty – ta se rozdělila v rozcestí
    const last = made.points[made.points.length - 1]!;
    expect(Math.abs(last.z - 40)).toBeLessThan(0.5);
    expect(s.roads!.roads).toHaveLength(3);
    // křižovatka se třemi rameny, jedno je nová cesta
    const junction = s.roads!.junctions!.find((j) => j.arms.includes(made.id))!;
    expect(junction.arms.filter((a) => a !== null)).toHaveLength(3);
    expect(s.constructions[0]!.siteRoadDone).toBe(true);
  });

  it('stavba se zkouší jednou', () => {
    const s = withTrunk(site(100, 'dwelling', 50, 0, 5));
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    const made = siteRoad(s, 100)!;
    // cesta zmizela (třeba zarostla) – stavba ji už znovu nehledá
    s.roads!.roads = s.roads!.roads.filter((r) => r !== made);
    const before = s.roads!.nextId;
    siteRoadsDay(s, START + 1, LANDSCAPE, LAYER);
    expect(s.roads!.nextId).toBe(before);
    expect(siteRoad(s, 100)).toBeUndefined();
  });

  it('vchod u cesty – nic nevznikne', () => {
    const s = withTrunk(site(100, 'dwelling', 50, 0, 5));
    const gate = entranceOf(s, 'site:100');
    s.roads!.roads[0]!.points = [
      { x: -80, z: gate.z + 2 },
      { x: 80, z: gate.z + 2 },
    ];
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    expect(s.roads!.roads).toHaveLength(1);
    expect(s.constructions[0]!.siteRoadDone).toBe(true);
  });

  it('stavba hotová za jediný den má plnou cestu', () => {
    const s = withTrunk(site(101, 'idol', -50, 0, 10, 10));
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    finishConstructions(s, START, LANDSCAPE);
    expect(s.sacredBuildings?.some((b) => b.id === 101)).toBe(true);
    const made = s.roads!.roads.find((r) => r.to === 'idol:101')!;
    expect(made).toBeDefined();
    expect(made.siteId).toBeUndefined();
    expect(made.condition).toBeUndefined();
  });

  it('dostavěné obydlí – cesta vede k novému obydlí', () => {
    const s = withTrunk(site(100, 'dwelling', 50, 0, 5));
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    const made = siteRoad(s, 100)!;
    s.constructions[0]!.done = 100;
    finishConstructions(s, START + 1, LANDSCAPE);
    const dwelling = s.dwellings.find((d) => d.position.x === 50)!;
    expect(made.to).toBe(`dwelling:${dwelling.id}`);
    expect(made.siteId).toBeUndefined();
  });

  it('nedosažitelný vchod – bez cesty a jen jeden pokus', () => {
    // obydlí za potokem (voda z ∈ (75, 90) přes celou krajinu, bez brodu)
    const s = withTrunk(site(100, 'dwelling', 0, 105, 5));
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    expect(s.roads!.roads).toHaveLength(1);
    expect(s.constructions[0]!.siteRoadDone).toBe(true);
  });

  it('ves bez cesty – první stavba vede k vchodu nejbližší stojící stavby', () => {
    const s = withTrunk(site(100, 'dwelling', 50, 0, 5));
    s.roads!.roads = [];
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    const made = siteRoad(s, 100)!;
    const end = made.points[made.points.length - 1]!;
    // obydlí 2 (18, −4) je nejblíž – cesta končí v jeho bráně
    const gate = entranceOf(s, 'dwelling:2');
    expect(length2(end.x - gate.x, end.z - gate.z)).toBeLessThan(0.01);
  });

  it('ves bez cesty – první cestu drží obě stavby, dokud stojí aspoň jedna', () => {
    const s = withTrunk(site(100, 'dwelling', 50, 0, 5));
    s.roads!.roads = [];
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    expect(siteRoad(s, 100)!.from).toBe('dwelling:2');
    const id = siteRoad(s, 100)!.id;
    s.constructions[0]!.done = 100;
    finishConstructions(s, START + 1, LANDSCAPE);
    const built = s.dwellings.find((d) => d.position.x === 50)!.id;
    const first = (): Road => s.roads!.roads.find((r) => r.id === id)!;
    expect(first().to).toBe(`dwelling:${built}`);
    expect(first().from).toBe('dwelling:2');
    // nové obydlí zaniklo – cestu drží obydlí 2, nezarůstá
    s.dwellings = s.dwellings.filter((d) => d.id !== built);
    settleVillageRoads(s, START + 60, LANDSCAPE);
    expect(first().condition).toBeUndefined();
    // zaniklo i obydlí 2 – cesta zarůstá
    s.dwellings = s.dwellings.filter((d) => d.id !== 2);
    settleVillageRoads(s, START + 120, LANDSCAPE);
    expect(first().condition!.every((p) => p.c < roadFullCondition(first()))).toBe(true);
  });

  it('ves bez cesty – první cestu zrušené stavby dál drží sousední stavba', () => {
    // jako po zbořené nové stavbě: cesta končí v bráně stojícího obydlí 2 (návrh Clauda)
    const s = withTrunk(site(100, 'dwelling', 50, 0, 10));
    s.roads!.roads = [];
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    const id = siteRoad(s, 100)!.id;
    const next = cancelConstruction(s, START, 100);
    const stop = next.roads!.roads.find((r) => r.id === id)!;
    expect(stop.siteId).toBeUndefined();
    expect(stop.from).toBe('dwelling:2');
    settleVillageRoads(next, START + 30, LANDSCAPE);
    expect(next.roads!.roads.find((r) => r.id === id)!.condition).toBeUndefined();
  });

  it('přestavba na novém pozemku – cesta vede k bráně nového domu, stará ke zbořenému ztratí to', () => {
    const s = withTrunk();
    // stará cesta od brány obydlí 2 ke kmeni (z = 40)
    const oldGate = entranceOf(s, 'dwelling:2');
    s.roads!.roads.push(road(2, [oldGate, { x: oldGate.x, z: 40 }], 'dwelling:2'));
    s.roads!.nextId = 3;
    const home = s.dwellings.find((d) => d.id === 2)!;
    const plot = relocationPlot(s, LANDSCAPE, LAYER, home, 'polozemnice', START)!;
    expect(plot).not.toBeNull();
    s.constructions = [
      {
        id: 100,
        kind: 'rebuild',
        startedDay: START,
        cost: 100,
        done: 5,
        dwellingType: 'polozemnice',
        position: { ...plot.position },
        plot: plot.plot,
        dwellingId: 2,
        fieldId: null,
      },
    ];
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    const id = siteRoad(s, 100)!.id;
    s.constructions[0]!.done = 100;
    finishConstructions(s, START + 1, LANDSCAPE);
    expect(s.dwellings.find((d) => d.id === 2)!.position.x).toBe(plot.position.x);
    // cesta stavby začíná v bráně domu na novém pozemku a drží ji obydlí 2
    const made = s.roads!.roads.find((r) => r.id === id)!;
    const gate = entranceOf(s, 'dwelling:2');
    expect(length2(made.points[0]!.x - gate.x, made.points[0]!.z - gate.z)).toBeLessThan(0.01);
    expect(length2(oldGate.x - gate.x, oldGate.z - gate.z)).toBeGreaterThan(5);
    expect(made.to).toBe('dwelling:2');
    expect(made.siteId).toBeUndefined();
    // stará cesta ke zbořenému domu klíč ztratila – zarůstá jako cesta ke stržené stavbě
    expect(s.roads!.roads.find((r) => r.id === 2)!.to).toBeUndefined();
  });

  it('zrušená stavba – stopa bez siteId začne zarůstat', () => {
    const s = withTrunk(site(100, 'dwelling', 50, 0, 10));
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    const id = siteRoad(s, 100)!.id;
    const next = cancelConstruction(s, START, 100);
    const stop = next.roads!.roads.find((r) => r.id === id)!;
    expect(stop.siteId).toBeUndefined();
    // stavba v desetině → stopa jako za pětinu plného stavu (nejméně SITE_ROAD.minShare)
    const full = roadFullCondition(stop);
    expect(stop.condition!.every((p) => p.c === Math.round(full * 0.2))).toBe(true);
    settleVillageRoads(next, START + 30, LANDSCAPE);
    const later = next.roads!.roads.find((r) => r.id === id)!;
    expect(later.condition!.every((p) => p.c < Math.round(full * 0.2))).toBe(true);
  });

  it('rozestavěná stavba drží svou stopu při sčtu', () => {
    const s = withTrunk(site(100, 'dwelling', 50, 0, 5));
    siteRoadsDay(s, START, LANDSCAPE, LAYER);
    settleVillageRoads(s, START + 60, LANDSCAPE);
    expect(siteRoad(s, 100)!.condition).toBeUndefined();
  });
});

describe('mergeRoadChains – cesty k různým stavbám', () => {
  it('spojení v uzlu nespojí různé stavby', () => {
    const node = { x: 0, z: 10 };
    const roads = {
      ...emptyRoads(START),
      roads: [
        road(1, [{ x: -20, z: 10 }, node], 'dwelling:1'),
        road(2, [node, { x: 20, z: 10 }], 'dwelling:2'),
      ],
      nextId: 3,
    };
    expect(mergeRoadChains(roads, [])).toBe(false);
    expect(roads.roads).toHaveLength(2);
    // stopa stavby a cizí kus také ne
    roads.roads[0]!.to = undefined as never;
    delete roads.roads[0]!.to;
    roads.roads[1]!.siteId = 7;
    delete roads.roads[1]!.to;
    expect(mergeRoadChains(roads, [])).toBe(false);
    // první cesta vsi (`from`) s cizím kusem také ne
    delete roads.roads[1]!.siteId;
    roads.roads[1]!.from = 'dwelling:2';
    expect(mergeRoadChains(roads, [])).toBe(false);
    // stejné cesty bez stavby se spojí jako dřív
    delete roads.roads[1]!.from;
    expect(mergeRoadChains(roads, [])).toBe(true);
    expect(roads.roads).toHaveLength(1);
  });

  it('rozdělená první cesta – to zůstane u nové stavby, from přejde na kus u sousední', () => {
    const context: SpotContext = {
      terrain: pathTestTerrain(),
      blocked: () => false,
      layer: null,
      changes: { removed: [], stumps: [], saplings: [] },
      seed: 0,
      split: () => undefined,
    };
    // první cesta vsi: od brány nové stavby (začátek) k bráně obydlí 2 (konec)
    const first = road(
      1,
      [
        { x: 50, z: 10 },
        { x: -30, z: 10 },
      ],
      'dwelling:9',
    );
    first.from = 'dwelling:2';
    const roads = { ...emptyRoads(START), roads: [first], nextId: 2 };
    splitRoad(roads, hitAlongRoad(roads, first, 40), context);
    const [head, rest] = roads.roads;
    expect(head!.to).toBe('dwelling:9');
    expect(head!.from).toBeUndefined();
    expect(rest!.to).toBeUndefined();
    expect(rest!.from).toBe('dwelling:2');
  });
});

describe('cesta ke stavbě v simulaci', () => {
  it('cesta ke stavbě vcelku i po kouscích', () => {
    const start = withTrunk(site(100, 'dwelling', 50, 0, 0, 40));
    const end = START + 60;
    const whole = advanceVillage(json(start), end, LAYER, LANDSCAPE);
    // stavba se rozběhla – cesta vznikla a vede k ní (ke stavbě, nebo k dostavěnému obydlí)
    const made = whole.roads!.roads.find(
      (r) => r.siteId === 100 || (r.to?.startsWith('dwelling:') ?? false),
    );
    expect(made).toBeDefined();
    let chunked = json(start);
    while (chunked.lastDay < end) {
      chunked = json(advanceVillage(chunked, Math.min(end, chunked.lastDay + 7), LAYER, LANDSCAPE));
    }
    expect(chunked.roads).toEqual(json(whole).roads);
  }, 120_000);
});
