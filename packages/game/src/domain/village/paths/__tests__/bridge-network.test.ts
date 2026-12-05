import { describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  watercourses,
  type LayerVersions,
  type SkeletonRiverPort,
  type SkeletonSlice,
} from '../../../landscape';
import { bridgeSpanAt } from '../../placement/placement-bridge';
import {
  PATH_BRIDGE,
  PATH_FORD,
  PATH_WATER,
  pathTerrainOf,
  pathWindowFor,
  type PathTerrain,
} from '../terrain';
import { BRIDGE_WALK_COST, withBridges, type PathBridge } from '../bridge-terrain';
import { villageGrid, villageTerrain } from '../network-grid';
import { passableAreas } from '../network-search';
import { cartRoutes } from '../cart';
import { cartGridKey } from '../cart-memo';
import { findWagonRoute, wagonProfile, wagonRoadGrid } from '../wagon-route';
import { groundWalkLength, walkGroundOf, withBridgeWalk } from '../walking';
import { computePathNetwork, pathNetworkKey, type PathPoint, type PathVillage } from '../network';
import { villagePathBridges } from '../village';
import { annualTerrain } from '../roads-form';
import { foundVillage } from '../../core/actions';
import { dayIndexOf } from '../../../calendar';
import { house, pathTestTerrain } from '../../__tests__/paths-fixtures';

// Most v síti pěšin, vozů a vozové cesty (bridges.md; plán Mosty, mýto a karavany – Úloha 11,
// Rozhodnutí plánu 14): pás mostu průchozí jako vozová cesta, voda pod ním jen po ose mostu.

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });
const slice = (...rivers: SkeletonRiverPort[]): SkeletonSlice => ({ world: 1, rivers, trails: [] });
/** Rovná řeka kostry 35 m ze severu na jih – v okně bez brodu. */
const river = generateLandscape(
  1,
  SKELETON,
  undefined,
  slice(port('N', 60, 35, 'in'), port('S', 70, 35, 'out')),
);

const points = watercourses(river).find((c) => c.kind === 'river')!.line.points;
const mid = points[Math.floor(points.length / 2)]!;
const span = bridgeSpanAt(river, mid.x, mid.z, 0)!;
const bridge: PathBridge = { ends: span.ends };
const [ea, eb] = span.ends;
const ux = (eb[0] - ea[0]) / span.lengthM;
const uz = (eb[1] - ea[1]) / span.lengthM;
/** Body 40 m za konci mostu na obou březích. */
const A: PathPoint = { x: ea[0] - ux * 40, z: ea[1] - uz * 40 };
const B: PathPoint = { x: eb[0] + ux * 40, z: eb[1] + uz * 40 };
const terrain = pathTerrainOf(
  river,
  pathWindowFor(river, {
    minX: mid.x - 150,
    minZ: mid.z - 150,
    maxX: mid.x + 150,
    maxZ: mid.z + 150,
  }),
);
const NO_CHANGES = { removed: [], stumps: [], saplings: [] };

const cell = (t: PathTerrain, p: PathPoint): number =>
  Math.round((p.z - t.originZ) / t.cellM) * t.width + Math.round((p.x - t.originX) / t.cellM);
const empty = (bridges?: PathBridge[]): PathVillage => ({
  dwellings: [],
  fields: [],
  ...(bridges ? { bridges } : {}),
});

describe('most přes řeku bez brodu', () => {
  it('řeka v okně nemá brod a most leží přes ni', () => {
    expect(span.over).toBe('river');
    expect(terrain.flags.some((f) => (f & PATH_FORD) !== 0)).toBe(false);
  });

  it('pás mostu: voda pod osou průchozí jako vozová cesta, voda vedle zůstává', () => {
    const bridged = withBridges(terrain, [bridge]);
    let deck = 0;
    for (let c = 0; c < bridged.flags.length; c++) {
      if (!(bridged.flags[c]! & PATH_BRIDGE)) continue;
      deck++;
      expect(bridged.flags[c]).toBe(PATH_BRIDGE);
      expect(bridged.cost[c]).toBeCloseTo(BRIDGE_WALK_COST, 6);
    }
    // pás je úzký – ne celá řeka
    expect(deck).toBeGreaterThan(span.lengthM / terrain.cellM);
    expect(deck).toBeLessThan((4 * (span.lengthM + 2 * terrain.cellM)) / terrain.cellM);
    // voda 15 m vedle osy mostu zůstává neprůchodná
    const beside = cell(terrain, { x: mid.x - uz * 15, z: mid.z + ux * 15 });
    expect(terrain.flags[beside]! & PATH_WATER).toBe(PATH_WATER);
    expect(bridged.cost[beside]).toBe(Infinity);
  });

  it('chůze (síť pěšin): bez mostu jiná souvislá oblast, s mostem stejná', () => {
    const without = passableAreas(villageGrid({ village: empty(), terrain }, []));
    expect(without[cell(terrain, A)]).toBeGreaterThanOrEqual(0);
    expect(without[cell(terrain, A)]).not.toBe(without[cell(terrain, B)]);
    const withBridge = passableAreas(villageGrid({ village: empty([bridge]), terrain }, []));
    expect(withBridge[cell(terrain, A)]).toBe(withBridge[cell(terrain, B)]);
  });

  it('chůze rovně: přes most, ne objížďkou přes brod potoka', () => {
    const ground = walkGroundOf(river);
    const around = groundWalkLength(ground, A, B);
    const over = groundWalkLength(withBridgeWalk(ground, [bridge]), A, B);
    expect(over).toBeLessThan(around);
    expect(over).toBeLessThan(1.2 * (span.lengthM + 80));
  });

  it('vůz: bez mostu nedojede, s mostem ano', () => {
    const route = (village: PathVillage): { reached: boolean } =>
      cartRoutes({
        village,
        terrain,
        kind: 'four-wheel',
        depots: [A],
        targets: [{ ...B, reachM: 5 }],
      }).routes[0]!;
    expect(route(empty()).reached).toBe(false);
    expect(route(empty([bridge])).reached).toBe(true);
  });

  it('vozová cesta: bez mostu trasa není, s mostem ano a profil projde', () => {
    const gridOf = (t: PathTerrain): ReturnType<typeof wagonRoadGrid> =>
      wagonRoadGrid({ village: empty(), terrain: t, layer: null, changes: NO_CHANGES });
    expect(findWagonRoute(gridOf(terrain), A, B, 1)).toBeNull();
    const grid = gridOf(withBridges(terrain, [bridge]));
    const route = findWagonRoute(grid, A, B, 1);
    expect(route).not.toBeNull();
    const profile = wagonProfile(grid, route!.points);
    expect(profile).not.toBeNull();
    // na mostě se terén neupravuje – body mostu jsou jako brod
    expect(profile!.fords.length).toBeGreaterThan(0);
  });
});

describe('jen stojící most', () => {
  const built = { id: 1, kind: 'wood' as const, ends: span.ends, builtDay: 10 };
  it('rozestavěný most (jen staveniště) ani stržený nepřevede', () => {
    expect(villagePathBridges({})).toEqual([]);
    expect(villagePathBridges({ bridges: [] })).toEqual([]);
    expect(villagePathBridges({ bridges: [{ ...built, goneDay: 20, gone: 'torn' }] })).toEqual([]);
    expect(villagePathBridges({ bridges: [built] })).toEqual([{ ends: span.ends }]);
  });
});

describe('ves bez mostu beze změny', () => {
  it('terén, klíče sítě i mřížky vozu bez údaje o mostech', () => {
    expect(withBridges(terrain, undefined)).toBe(terrain);
    expect(withBridges(terrain, [])).toBe(terrain);
    expect(villageTerrain(empty(), terrain)).toBe(terrain);
    const window = terrain.window;
    expect(cartGridKey(empty(), window, null)).not.toBe(cartGridKey(empty([bridge]), window, null));
    expect(pathNetworkKey(empty())).not.toBe(pathNetworkKey(empty([bridge])));
  });

  it('most, který nic neušetří, trasy sítě pěšin nezmění', () => {
    // louka s potokem z ∈ (75, 90) bez brodu (paths-fixtures) – most stranou od domů
    const base = pathTestTerrain();
    const village: PathVillage = {
      dwellings: [house(1, 0, 0), house(2, 14, 4), house(3, -13, 5)],
      fields: [],
      labor: { day: 4000, month: 6, people: { children: 4, adults: 8, elders: 2 }, shares: [] },
    };
    const before = computePathNetwork({ village, terrain: base });
    const after = computePathNetwork({
      village: {
        ...village,
        bridges: [
          {
            ends: [
              [120, 72],
              [120, 93],
            ],
          },
        ],
      },
      terrain: base,
    });
    expect(after.lines).toEqual(before.lines);
  });
});

describe('terén roční kontroly cest – most (vyšlapaná cesta přes most)', () => {
  const day = dayIndexOf({ year: 503, month: 4, day: 12 });
  const village = foundVillage({
    seed: 1,
    day,
    dwellingPosition: { x: A.x, z: A.z, rotation: 0 },
  });
  const middle = { x: (ea[0] + eb[0]) / 2, z: (ea[1] + eb[1]) / 2 };

  it('stojící most je v terénu suchý a průchozí; bez mostu řeka zůstane vodou', () => {
    const plain = annualTerrain(village, day, river, null)!;
    expect(plain.flags[cell(plain, middle)]! & PATH_WATER).toBeTruthy();
    const bridged = annualTerrain(
      { ...village, bridges: [{ id: 1, kind: 'wood', ends: span.ends, builtDay: day }] },
      day,
      river,
      null,
    )!;
    const c = cell(bridged, middle);
    expect(bridged.flags[c]! & PATH_BRIDGE).toBeTruthy();
    expect(bridged.flags[c]! & PATH_WATER).toBe(0);
    // stržený most terén nemění
    const gone = annualTerrain(
      {
        ...village,
        bridges: [
          { id: 1, kind: 'wood', ends: span.ends, builtDay: day, goneDay: day, gone: 'torn' },
        ],
      },
      day,
      river,
      null,
    )!;
    expect(gone.flags[cell(gone, middle)]! & PATH_WATER).toBeTruthy();
  });
});
