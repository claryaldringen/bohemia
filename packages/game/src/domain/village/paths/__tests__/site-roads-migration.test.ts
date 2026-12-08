import { describe, expect, it } from 'vitest';
import { length2, obstaclesOf } from '../../../landscape';
import { migrateVillage, type VillageMigrationContext } from '../../core/migrations';
import { villageEntrances } from '../building-entrances';
import { emptyRoads } from '../roads-form';
import { roadsDay, roadsMonth } from '../roads';
import { withoutPointRoads } from '../roads-overgrow';
import { siteRoadsDay, withBuildingPaths, withStructureRoads } from '../site-roads';
import { pathVillageOf, settleVillageRoads } from '../village';
import { ROAD_REBUILD } from '../../rules';
import type {
  Construction,
  LegacyRoadFields,
  Road,
  RoadPoint,
  VillageRoads,
  VillageState,
} from '../../types';
import { Y1, json, village } from '../../__tests__/abandonment-fixtures';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';

// Převod starších vsí na cesty ke stavbám (building-paths.md – Pravidlo 5; Martin 5. 12. 2026:
// „ok“ – „Převod nechá dnešní cesty, zastaví vyšlapávání; cesty, které nevedou k žádné stavbě,
// začnou zarůstat podle druhu. Stavbám bez cesty ji převod nedostaví.“).

const LAYER = obstaclesOf(LANDSCAPE);
const START = Y1 - 30;
const WEAR_DAY = START - 10;
const NODE: RoadPoint = { x: -30, z: -40 };
const DEAD_END: RoadPoint = { x: -60, z: -70 };

/** Vyšlapaná cesta po bodech. */
function road(id: number, points: RoadPoint[], extra: Partial<Road> = {}): Road {
  return {
    id,
    points,
    bornDay: START - 365,
    grade: 'trodden',
    traffic: [0],
    spots: [],
    ...extra,
  };
}

/** Bod na cm (konce cest se sdílejí po cm). */
const cm = (p: RoadPoint): RoadPoint => ({
  x: Math.round(p.x * 100) / 100,
  z: Math.round(p.z * 100) / 100,
});

/** Vchod stavby `key` ve vsi (paths.md – Vchody). */
function entranceOf(s: VillageState, key: string): RoadPoint {
  const e = villageEntrances(pathVillageOf(s, START, LANDSCAPE)).find((x) => x.key === key)!;
  return cm({ x: e.x, z: e.z });
}

/** Rozestavěná modla. */
function idolSite(id: number, x: number, z: number, done: number): Construction {
  return {
    id,
    kind: 'idol',
    startedDay: START - 5,
    cost: 100,
    done,
    dwellingType: null,
    position: { x, z, rotation: 0 },
    dwellingId: null,
    fieldId: null,
  };
}

/**
 * Starší ves čtyř obydlí s vyšlapaností (bez `settledDay`): kmen 1 od brány obydlí 1 k uzlu,
 * odbočka 2 z uzlu k bráně obydlí 4 (vchod na konci osy) a slepá odbočka 3 z uzlu do louky;
 * `more` – další cesty.
 */
/** Cesty vsi i se starými poli. */
const legacy = (s: VillageState): VillageRoads & LegacyRoadFields => s.roads!;

function oldVillage(...more: Road[]): VillageState {
  const s = village(START);
  const roads: VillageRoads & LegacyRoadFields = {
    ...emptyRoads(START - 400),
    roads: [
      road(1, [entranceOf(s, 'dwelling:1'), NODE]),
      road(2, [NODE, { x: -10, z: -30 }, entranceOf(s, 'dwelling:4')]),
      road(3, [NODE, DEAD_END]),
      ...more,
    ],
    nextId: 10,
    wear: { day: WEAR_DAY },
    lostRuns: ['1,2>3,4'],
    tidyKey: 77,
  };
  s.roads = roads;
  return s;
}

const roadOf = (s: VillageState, id: number): Road | undefined =>
  s.roads!.roads.find((r) => r.id === id);

describe('withBuildingPaths – převod na cesty ke stavbám', () => {
  it('převod smaže vyšlapanost a dá cestám u vchodu klíč stavby', () => {
    const s = oldVillage(
      // opuštěný kus u vchodu klíč nedostane
      road(4, [entranceOf(s0(), 'dwelling:2'), { x: 18, z: 30 }], { abandoned: true }),
      // cesta s klíčem a stopa rozestavěné stavby zůstanou, jak jsou
      road(5, [entranceOf(s0(), 'dwelling:3'), NODE], { to: 'dwelling:9' }),
      road(6, [entranceOf(s0(), 'dwelling:2'), NODE], { siteId: 100 }),
    );
    const before = JSON.stringify(s);
    const next = withBuildingPaths(s, LANDSCAPE);
    expect(JSON.stringify(s)).toBe(before);
    const roads = legacy(next);
    expect(roads.wear).toBeUndefined();
    expect(roads.lostRuns).toBeUndefined();
    expect(roads.tidyKey).toBeUndefined();
    // sčet cest pokračuje ode dne vyšlapanosti – převod interval nezmění
    expect(roads.settledDay).toBe(WEAR_DAY);
    // vchod na začátku osy – `to`; na konci osy – `from` (rozdělení cesty ho nechá kusu s koncem)
    expect(roadOf(next, 1)).toMatchObject({ to: 'dwelling:1' });
    expect(roadOf(next, 1)!.from).toBeUndefined();
    expect(roadOf(next, 2)).toMatchObject({ from: 'dwelling:4' });
    expect(roadOf(next, 2)!.to).toBeUndefined();
    for (const id of [3, 4, 6]) {
      expect(roadOf(next, id)!.to).toBeUndefined();
      expect(roadOf(next, id)!.from).toBeUndefined();
    }
    expect(roadOf(next, 5)!.to).toBe('dwelling:9');
    expect(roadOf(next, 5)!.from).toBeUndefined();
  });

  it('cesta mezi dvěma stavbami – klíč nejbližšího vchodu na každém konci', () => {
    const s = s0();
    const gate = entranceOf(s, 'dwelling:2');
    const old = oldVillage(
      road(4, [gate, { x: gate.x + 1, z: gate.z }, entranceOf(s, 'dwelling:3')]),
    );
    const next = withBuildingPaths(old, LANDSCAPE);
    expect(roadOf(next, 4)).toMatchObject({ to: 'dwelling:2', from: 'dwelling:3' });
  });

  it('ves bez vyšlapanosti – sčet cest od dalšího dne', () => {
    const s = oldVillage();
    delete legacy(s).wear;
    expect(withBuildingPaths(s, LANDSCAPE).roads!.settledDay).toBe(s.lastDay + 1);
    // ves se sčtem cest (uložená po zavedení držení) ho nechá
    const settled = oldVillage();
    settled.roads!.settledDay = START - 3;
    expect(withBuildingPaths(settled, LANDSCAPE).roads!.settledDay).toBe(START - 3);
  });

  it('starší ves bez příznaků dřívějších převodů sítě je dostane, stará pole zmizí', () => {
    const s = oldVillage();
    const old = legacy(s);
    delete old.v2;
    delete old.rebuilt;
    delete old.repaired;
    old.candidates = [[NODE, DEAD_END]];
    old.endsChecked = true;
    const roads = legacy(withBuildingPaths(s, LANDSCAPE));
    expect(roads).toMatchObject({ v2: true, rebuilt: ROAD_REBUILD.version, repaired: 1 });
    expect(roads.candidates).toBeUndefined();
    expect(roads.endsChecked).toBeUndefined();
    // příznaky, které ves už má, zůstanou
    const kept = oldVillage();
    legacy(kept).rebuilt = 1;
    expect(withBuildingPaths(kept, LANDSCAPE).roads!.rebuilt).toBe(1);
  });

  it('převod je idempotentní (týž objekt)', () => {
    const once = withBuildingPaths(oldVillage(), LANDSCAPE);
    expect(withBuildingPaths(once, LANDSCAPE)).toBe(once);
    const bare = village(START);
    expect(bare.roads).toBeUndefined();
    expect(withBuildingPaths(bare, LANDSCAPE)).toBe(bare);
  });

  it('načtení převedené vsi podruhé nic nezmění', () => {
    const ctx: VillageMigrationContext = {
      obstacles: LAYER,
      landscape: LANDSCAPE,
      load: { today: START + 1, weatherSeed: null, landscape: LANDSCAPE, obstacles: LAYER },
    };
    const once = migrateVillage(oldVillage(), ctx);
    expect(legacy(once).wear).toBeUndefined();
    expect(migrateVillage(once, ctx)).toBe(once);
    // ani den simulace
    const next = json(once);
    roadsDay(next, START + 1, LANDSCAPE, LAYER);
    expect(legacy(next).wear).toBeUndefined();
  });

  it('slepá cesta bez stavby po převodu za 5 let zaroste', () => {
    const s = withBuildingPaths(oldVillage(), LANDSCAPE);
    const at = (s: VillageState, p: RoadPoint): boolean =>
      s.roads!.roads.some(
        (r) => !r.abandoned && r.points.some((q) => length2(q.x - p.x, q.z - p.z) < 1),
      );
    let day = START;
    const run = (to: number): void => {
      for (; day <= to; day++) roadsMonth(s, day, LANDSCAPE);
    };
    run(START + 4 * 365);
    expect(at(s, DEAD_END)).toBe(true);
    run(WEAR_DAY + Math.ceil(5 * 365.25) + 62);
    expect(at(s, DEAD_END)).toBe(false);
    // cesty ke stojícím obydlím zůstanou
    expect(s.roads!.roads.filter((r) => r.to === 'dwelling:1')).toHaveLength(1);
    expect(s.roads!.roads.filter((r) => r.from === 'dwelling:4')).toHaveLength(1);
  });

  it('upravená slepá cesta staré sítě zaroste za 15 let, cesty ke stavbám zůstanou', () => {
    // oprava 8. 12. 2026: stará síť (upravená, bez klíče) zarůstá podle druhu jako vyšlapaná
    const old = oldVillage();
    for (const r of old.roads!.roads) r.grade = 'improved';
    const s = withBuildingPaths(old, LANDSCAPE);
    const at = (p: RoadPoint): boolean =>
      s.roads!.roads.some(
        (r) => !r.abandoned && r.points.some((q) => length2(q.x - p.x, q.z - p.z) < 1),
      );
    let day = START;
    const run = (to: number): void => {
      for (; day <= to; day++) roadsMonth(s, day, LANDSCAPE);
    };
    run(WEAR_DAY + 14 * 365);
    expect(at(DEAD_END)).toBe(true);
    run(WEAR_DAY + Math.ceil(15 * 365.25) + 62);
    expect(at(DEAD_END)).toBe(false);
    expect(s.roads!.roads.filter((r) => r.to === 'dwelling:1')).toHaveLength(1);
    expect(s.roads!.roads.filter((r) => r.from === 'dwelling:4')).toHaveLength(1);
    expect(at(NODE)).toBe(true);
  });

  it('rozestavěná stavba po převodu cestu nedostane', () => {
    const old = oldVillage();
    old.constructions = [idolSite(100, 40, 20, 10), idolSite(101, -40, 20, 0)];
    const next = withBuildingPaths(old, LANDSCAPE);
    expect(next.constructions[0]!.siteRoadDone).toBe(true);
    // stavba bez prvního dne práce cestu dostane podle nových pravidel – převod ji nechá
    expect(next.constructions[1]!.siteRoadDone).toBeUndefined();
    expect(old.constructions[0]!.siteRoadDone).toBeUndefined();
    const ids = next.roads!.roads.map((r) => r.id);
    siteRoadsDay(next, START + 1, LANDSCAPE, LAYER);
    expect(next.roads!.roads.some((r) => r.siteId === 100)).toBe(false);
    expect(next.roads!.roads.map((r) => r.id)).toEqual(ids);
  });
});

describe('withoutPointRoads – úseky z jediného bodu pryč (oprava 8. 12. 2026)', () => {
  // starší vsi (Soutok, Cestice) nesou stovky úseků z jediného bodu – žádná cesta to není, sčet
  // stavu cest i zarůstání je přeskakují, takže by ve stavu zůstaly navždy
  const withPoints = (): VillageState => {
    const s = withBuildingPaths(oldVillage(), LANDSCAPE);
    s.roads!.roads.push(
      road(7, [cm(NODE)], { grade: 'improved' }),
      road(8, [cm(NODE)], { grade: 'improved' }),
      road(9, [], { grade: 'trodden' }),
    );
    return s;
  };

  it('úseky s méně než dvěma body zmizí, ostatní cesty zůstanou', () => {
    const s = withPoints();
    const before = JSON.stringify(s);
    const next = withoutPointRoads(s);
    expect(next.roads!.roads.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(next.roads!.nextId).toBe(s.roads!.nextId);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('převod je idempotentní (týž objekt), ves bez cest beze změny', () => {
    const once = withoutPointRoads(withPoints());
    expect(withoutPointRoads(once)).toBe(once);
    const bare = village(START);
    expect(withoutPointRoads(bare)).toBe(bare);
  });

  it('načtení i dopočet je pustí – v seznamu převodů', () => {
    const ctx: VillageMigrationContext = { obstacles: LAYER, landscape: LANDSCAPE };
    const next = migrateVillage(withPoints(), ctx);
    expect(next.roads!.roads.every((r) => r.points.length >= 2)).toBe(true);
    expect(migrateVillage(next, ctx)).toBe(next);
  });
});

/** Převedená ves (sčet cest bez vyšlapanosti) s molem, mostem a cestami `more`. */
function structuresVillage(...more: Road[]): VillageState {
  const s = village(START);
  s.manorId = 1;
  s.piers = [
    { id: 50, position: { x: 30, z: 70, rotation: 0 }, builtDay: START - 200 },
    { id: 51, position: { x: 60, z: 70, rotation: 0 }, builtDay: START - 200 },
  ];
  s.bridges = [
    {
      id: 9,
      kind: 'wood',
      ends: [
        [-20, 73],
        [-20, 92],
      ],
      builtDay: START - 300,
    },
  ];
  s.roads = { ...emptyRoads(START - 400), roads: more, nextId: 10, settledDay: START - 1 };
  return s;
}

/** Rozestavěný lom (kind `quarry`) – plocha u (x, z). */
function quarrySite(id: number, x: number, z: number, done: number): Construction {
  return {
    ...idolSite(id, x, z, done),
    kind: 'quarry',
    quarryOutcrop: id + 1000,
  };
}

describe('withStructureRoads – převod cest ke kostelu, molu, lomu a mostu', () => {
  it('cesta končící u vchodu dostane klíč stavby, stavba bez cesty cestu nedostane', () => {
    const base = structuresVillage();
    const pier = entranceOf(base, 'pier:50');
    const bridge = entranceOf(base, 'bridge:9');
    const s = structuresVillage(
      // od mola k uzlu – začátek osy u vchodu
      road(1, [pier, NODE]),
      // od obydlí 1 k mostu – klíč obydlí už má, konec u mostu dostane `from`
      road(2, [entranceOf(base, 'dwelling:1'), bridge], { to: 'dwelling:1' }),
      // stopa rozestavěné stavby u mola klíč nedostane
      road(3, [pier, { x: 30, z: 50 }], { siteId: 100 }),
    );
    const before = JSON.stringify(s);
    const next = withStructureRoads(s);
    expect(JSON.stringify(s)).toBe(before);
    expect(roadOf(next, 1)).toMatchObject({ to: 'pier:50' });
    expect(roadOf(next, 1)!.from).toBeUndefined();
    expect(roadOf(next, 2)).toMatchObject({ to: 'dwelling:1', from: 'bridge:9' });
    expect(roadOf(next, 3)!.to).toBeUndefined();
    // molo 51 bez cesty cestu nedostane (Pravidlo 5)
    expect(next.roads!.roads).toHaveLength(3);
    // obydlí 1 zaniklo – cestu k mostu drží most
    next.dwellings = next.dwellings.filter((d) => d.id !== 1);
    settleVillageRoads(next, START + 60, LANDSCAPE);
    expect(roadOf(next, 2)!.condition).toBeUndefined();
  });

  it('rozestavěná stavba s prací cestu nedostane, bez práce ano', () => {
    const s = structuresVillage();
    s.constructions = [quarrySite(100, -60, 0, 10), quarrySite(101, 60, -60, 0)];
    const next = withStructureRoads(s);
    expect(next.constructions[0]!.siteRoadDone).toBe(true);
    expect(next.constructions[1]!.siteRoadDone).toBeUndefined();
    expect(s.constructions[0]!.siteRoadDone).toBeUndefined();
    siteRoadsDay(next, START + 1, LANDSCAPE, LAYER);
    expect(next.roads!.roads.some((r) => r.siteId === 100)).toBe(false);
  });

  it('převod je idempotentní (týž objekt), ves bez těchto staveb beze změny', () => {
    const base = structuresVillage();
    const s = structuresVillage(road(1, [entranceOf(base, 'pier:50'), NODE]));
    s.constructions = [quarrySite(100, -60, 0, 10)];
    const next = withStructureRoads(s);
    expect(next).not.toBe(s);
    expect(withStructureRoads(next)).toBe(next);
    const plain = oldVillage();
    expect(withStructureRoads(plain)).toBe(plain);
  });

  it('načtení vsi převod pustí jednou', () => {
    const base = structuresVillage();
    const s = structuresVillage(road(1, [entranceOf(base, 'pier:50'), NODE]));
    // místa ves už má (převod `village-places` by dal místo pro vodu na konec cesty u mola)
    s.places = [];
    const ctx: VillageMigrationContext = {
      obstacles: LAYER,
      landscape: LANDSCAPE,
      load: { today: START + 1, weatherSeed: null, landscape: LANDSCAPE, obstacles: LAYER },
    };
    const once = migrateVillage(s, ctx);
    expect(roadOf(once, 1)!.to).toBe('pier:50');
    expect(migrateVillage(once, ctx)).toBe(once);
  });
});

/** Ves bez cest – jen pro vchody obydlí. */
function s0(): VillageState {
  return village(START);
}
