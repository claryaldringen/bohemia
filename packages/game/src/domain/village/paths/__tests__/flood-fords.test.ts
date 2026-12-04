import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { generateLandscape, length2, tileCenterWorld, watercourses } from '../../../landscape';
import { foundVillage } from '../../core/actions';
import { bridgeSpanAt } from '../../placement/placement-bridge';
import { FLOOD, FLOODED_FORDS, FLOOD_WATER } from '../../rules/rules-disasters';
import type { FieldPart, RegionFlood, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import type { PathBridge } from '../bridge-terrain';
import { villageTerrain, type Grid } from '../network-grid';
import { pathNetworkKey, type PathPoint, type PathVillage } from '../network';
import { passableAreas } from '../network-search';
import { cartGridKey } from '../cart-memo';
import {
  PATH_FORD,
  landscapeFordSpots,
  pathTerrainOf,
  pathWindowFor,
  withFordsClosed,
  type PathTerrain,
} from '../terrain';
import {
  groundWalkLength,
  roadPieceCost,
  walkGroundOf,
  withBridgeWalk,
  withClosedFordsWalk,
  withFloodedRoads,
} from '../walking';
import { refreshWalkDistances, walkDistancesTo, withFloodedFords } from '../village';

// Za povodně zavřené brody ve vsi (plán mostů – Rozhodnutí plánu 18, Úloha 12; Martin 2. 12. 2026:
// „v průběhu jakýchkoliv povodní jsou brody na mapě neprůchodzí“, 4. 12. 2026 – lávka a hať pod
// vodou, převede jen most): cíl za brodem v dny stojící vody nedosažitelný, den po opadnutí zase
// ano; most drží.

const L = generateLandscape(1);
const site = tileCenterWorld(L, L.villageSite.x, L.villageSite.y);
/** Brod nejblíž místu vsi a příčný přechod přes něj (konce mostu by tu ležely). */
const ford = [...landscapeFordSpots(L)].sort(
  (a, b) => length2(a.x - site.x, a.z - site.z) - length2(b.x - site.x, b.z - site.z),
)[0]!;
const across = bridgeSpanAt(L, ford.x, ford.z, 0)!;
const [ea, eb] = across.ends;
const ux = (eb[0] - ea[0]) / across.lengthM;
const uz = (eb[1] - ea[1]) / across.lengthM;
/** Body 30 m za břehy u brodu. */
const A: PathPoint = { x: ea[0] - ux * 30, z: ea[1] - uz * 30 };
const B: PathPoint = { x: eb[0] + ux * 30, z: eb[1] + uz * 30 };
/** Most přes potok 60–150 m od brodu. */
const bridge: PathBridge = (() => {
  for (const c of watercourses(L))
    for (const p of c.line.points) {
      const d = length2(p.x - ford.x, p.z - ford.z);
      if (d < 60 || d > 150) continue;
      const span = bridgeSpanAt(L, p.x, p.z, 0);
      if (span) return { ends: span.ends };
    }
  throw new Error('most u brodu nenalezen');
})();
const terrain = pathTerrainOf(
  L,
  pathWindowFor(L, {
    minX: ford.x - 220,
    minZ: ford.z - 220,
    maxX: ford.x + 220,
    maxZ: ford.z + 220,
  }),
);
const cell = (t: PathTerrain, p: PathPoint): number =>
  Math.round((p.z - t.originZ) / t.cellM) * t.width + Math.round((p.x - t.originX) / t.cellM);
const areasOf = (t: PathTerrain): Int32Array =>
  passableAreas({ width: t.width, height: t.height, base: t.cost } as unknown as Grid);
const empty = (extra: Partial<PathVillage> = {}): PathVillage => ({
  dwellings: [],
  fields: [],
  ...extra,
});

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const FLOOD_DAY = at(510, 7, 10);

function village(bridges = false): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 3, day: at(500, 9, 2), dwellingPosition: { ...A, rotation: 0 } }),
  );
  s.weatherSeed = 4242;
  const date = dateOfDayIndex(FLOOD_DAY);
  const flood: RegionFlood = {
    level: 'twenty',
    heightM: FLOOD_WATER.levels.find((l) => l.level === 'twenty')!.heightM,
    season: 'summer',
    month: date.month,
    day: date.day,
  };
  s.disasters = { override: { weather: { [date.year]: { flood } } } };
  if (bridges) {
    const [a, b] = bridge.ends;
    s.bridges = [{ id: 1, kind: 'wood', ends: [a, b], builtDay: at(505, 1, 1) }];
  }
  return s;
}

describe('terén za povodně', () => {
  it('brod je neprůchodný a bez příznaku brodu, jinde terén beze změny; bez brodu týž objekt', () => {
    const closed = withFordsClosed(terrain);
    let fords = 0;
    for (let c = 0; c < terrain.cost.length; c++) {
      if (terrain.flags[c]! & PATH_FORD) {
        fords++;
        expect(closed.cost[c]).toBe(Infinity);
        expect(closed.flags[c]! & PATH_FORD).toBe(0);
      } else {
        expect(closed.cost[c]).toBe(terrain.cost[c]);
        expect(closed.flags[c]).toBe(terrain.flags[c]);
      }
    }
    expect(fords).toBeGreaterThan(0);
    expect(withFordsClosed(terrain)).toBe(closed);
    expect(withFordsClosed(closed)).toBe(closed);
  });

  it('síť a vůz: za povodně se na druhý břeh nedojde, s mostem ano; klíče jen s povodní', () => {
    const open = areasOf(villageTerrain(empty(), terrain));
    expect(open[cell(terrain, A)]).toBe(open[cell(terrain, B)]);
    const flooded = areasOf(villageTerrain(empty({ fordsClosed: true }), terrain));
    expect(flooded[cell(terrain, A)]).toBeGreaterThanOrEqual(0);
    expect(flooded[cell(terrain, A)]).not.toBe(flooded[cell(terrain, B)]);
    const bridged = areasOf(
      villageTerrain(empty({ fordsClosed: true, bridges: [bridge] }), terrain),
    );
    expect(bridged[cell(terrain, A)]).toBe(bridged[cell(terrain, B)]);
    // ves bez povodně – týž terén a klíče jako dřív
    expect(villageTerrain(empty(), terrain)).toBe(terrain);
    expect(withFloodedFords(empty(), false)).toEqual(empty());
    expect(pathNetworkKey(withFloodedFords(empty(), true))).not.toBe(pathNetworkKey(empty()));
    const window = terrain.window;
    expect(cartGridKey(withFloodedFords(empty(), true), window, null)).not.toBe(
      cartGridKey(empty(), window, null),
    );
  });

  it('chůze rovně: přes zavřený brod nikam, mostem ano; lávka na ose cesty pod vodou', () => {
    const ground = walkGroundOf(L);
    expect(Number.isFinite(groundWalkLength(ground, A, B))).toBe(true);
    const closed = withClosedFordsWalk(ground, true);
    expect(groundWalkLength(closed, A, B)).toBe(Infinity);
    expect(Number.isFinite(groundWalkLength(withBridgeWalk(closed, [bridge]), A, B))).toBe(true);
    expect(withClosedFordsWalk(ground, false)).toBe(ground);
    const road = {
      points: [A, B],
      grade: 'improved' as const,
      ground: { wet: [] as [number, number][], fords: [length2(B.x - A.x, B.z - A.z) / 2] },
    };
    const [flooded] = withFloodedRoads([road], true);
    expect(Number.isFinite(roadPieceCost(road, 0, 1000))).toBe(true);
    expect(roadPieceCost(flooded!, 0, 1000)).toBe(Infinity);
    expect(flooded!.unbridged).toBe(FLOODED_FORDS.footbridges ? true : undefined);
    expect(withFloodedRoads([road], false)[0]).toBe(road);
  });
});

describe('ves za povodně', () => {
  it('vzdálenost chůze za brod: v dny vody nekonečno, den po opadnutí zase; s mostem vždy', () => {
    const s = village();
    const walk = (day: number): number => walkDistancesTo(s, day, L, null, [B])![0]!;
    const before = walk(FLOOD_DAY - 1);
    expect(Number.isFinite(before)).toBe(true);
    expect(walk(FLOOD_DAY)).toBe(Infinity);
    expect(walk(FLOOD_DAY + FLOOD.standDays - 1)).toBe(Infinity);
    expect(walk(FLOOD_DAY + FLOOD.standDays)).toBe(before);
    const bridged = village(true);
    expect(Number.isFinite(walkDistancesTo(bridged, FLOOD_DAY, L, null, [B])![0]!)).toBe(true);
  }, 30_000);

  it('díl za brodem je v dny vody nedosažitelný (práce jde jinam), po opadnutí zase ne', () => {
    const s = village();
    const half = (L.size * L.cellSizeM) / 2;
    const tile = {
      x: Math.floor((B.x + half) / L.cellSizeM),
      y: Math.floor((B.z + half) / L.cellSizeM),
    };
    const part: FieldPart = {
      id: 1,
      fieldId: 1,
      areaM2: 225,
      distanceM: 60,
      naturalFertility: 50,
      fertilityShare: 1,
      bonusUntilDay: null,
      state: 'sown',
      sownYears: 1,
      fallowSinceDay: null,
      foundingCost: 0,
      foundingDone: 0,
      surface: 'meadow',
      cell: tile,
    };
    s.parts = [part];
    const unreachable = (day: number): boolean | undefined => {
      refreshWalkDistances(s, day, L, null);
      return s.parts[0]!.unreachable;
    };
    expect(unreachable(FLOOD_DAY - 1)).toBeUndefined();
    const open = s.parts[0]!.walkDistanceM;
    expect(open).toBeDefined();
    expect(unreachable(FLOOD_DAY)).toBe(true);
    expect(unreachable(FLOOD_DAY + 1)).toBe(true);
    expect(unreachable(FLOOD_DAY + FLOOD.standDays)).toBeUndefined();
    expect(s.parts[0]!.walkDistanceM).toBe(open);
  }, 30_000);
});
