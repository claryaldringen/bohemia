import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  packObstacles,
  transferPrecision,
  type Landscape,
  type ObstaclePlacement,
} from '../../../landscape';
import { foundVillage } from '../../core/actions';
import { cancelConstruction } from '../../buildings/cancel-construction';
import { NO_OBSTACLE_CHANGES } from '../../core/obstacles';
import { cartRoadSpeed, cartRoutes, type CartRoute } from '../../paths/cart';
import {
  NO_TERRAIN_EDITS,
  editedHeight,
  groundHeightAt,
  naturalHeightAt,
  terrainEditsFrom,
  terrainEditsOf,
  withTerrainEdits,
} from '../../paths/earthworks';
import { fenceClearance, villageFences } from '../../paths/fences';
import type { PathVillage } from '../../paths/network';
import { absorbParallelRoads, roadLengthM, roadsMonth, updateRoads } from '../../paths/roads';
import { pathTerrainOf, pathWindowFor } from '../../paths/terrain';
import { pathVillageOf } from '../../paths/village';
import { roadPieceCost } from '../../paths/walking';
import { roadWalkSpeed } from '../../paths/walk-speed';
import { balanceEarth, profileEdits, profileHeights, wagonRoadGrid } from '../../paths/wagon-route';
import { CART_SPEED, ROAD_WALK, WAGON_ROAD } from '../../rules';
import { FENCE_CLEARANCE, WAGON_DETOUR } from '../../rules/rules-roads';
import { advanceVillage } from '../../core/simulate';
import type { Road, RoadProfilePoint, VillageRoads, VillageState } from '../../types';
import {
  abandonBypassed,
  WAGON_BLOCKED,
  WAGON_BUILDING,
  WAGON_EXISTS,
  WAGON_LOOP,
  WAGON_SACRED,
  WAGON_FIRST,
  WAGON_STEEP,
  fordArcsOf,
  newFordArcs,
  planWagonRoad,
  startWagonRoad,
  wagonPlanInputOf,
  wagonChainStatus,
  wagonHairpinAt,
  type WagonPlanInput,
  type WagonRoadPlan,
} from '../wagon-road';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Vozová cesta (roads.md – Vozová cesta po staré cestě; Martin 22. 10. 2026, #6: „Vozová cesta:
// vznikne ze staré pěší cesty a vede po ní.“; 20. 10. 2026: „Pokud budou překážet svahy, vyhloubí
// se úvoz nebo udělá násep.“). Krajiny testu: louka 30 × 30 políček (450 m), svah po řádcích
// políček – `hill(sklon, od, do)`.

const DAY = dayIndexOf({ year: 600, month: 5, day: 1 });

function hill(slope: number, from: number, to: number): Landscape {
  return makeLandscape({
    size: 30,
    height: (_x, y) => Math.min(to, Math.max(from, y)) * 15 * slope,
  });
}

const FLAT = hill(0, 0, 0);
const GENTLE = hill(0.04, 0, 30);
const BUMP = hill(0.1, 12, 16);
const MID = hill(0.08, 12, 18);
const STEEP = hill(0.15, 8, 22);
const STEEPER = hill(0.25, 10, 18);

/** Stará cesta – upravená (vozová cesta až po úpravě), konce na jihu a severu (z = ±180). */
function oldRoad(
  points: { x: number; z: number }[] = [
    { x: 0, z: -180 },
    { x: 0, z: 180 },
  ],
): Road {
  return { id: 1, points, bornDay: 0, grade: 'improved', traffic: [], spots: [] };
}

function input(l: Landscape, road: Road = oldRoad()): WagonPlanInput {
  return {
    landscape: l,
    layer: null,
    changes: NO_OBSTACLE_CHANGES,
    village: { dwellings: [], fields: [] },
    roads: [road],
    earthworks: [],
    roadId: road.id,
    home: { x: 0, z: -220 },
  };
}

function plan(l: Landscape, road?: Road): Extract<WagonRoadPlan, { ok: true }> {
  const p = planWagonRoad(input(l, road));
  if (!p.ok) throw new Error(p.reason);
  return p;
}

/** Vzdálenost bodu od lomené čáry (m). */
function distanceToLine(line: readonly { x: number; z: number }[], p: { x: number; z: number }) {
  let best = Infinity;
  for (let k = 1; k < line.length; k++) {
    const a = line[k - 1]!;
    const b = line[k]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(p.x - a.x - dx * u, p.z - a.z - dz * u));
  }
  return best;
}

/** Terén jádra v bodech profilu (bilineárně z políček). */
function naturalOf(l: Landscape, profile: readonly RoadProfilePoint[]): number[] {
  return profile.map((p) => naturalHeightAt(l, p.x, p.z));
}

describe('trasa a profil vozové cesty', () => {
  const cases = [
    ['rovina', FLAT],
    ['mírný svah 4 %', GENTLE],
    ['krátký svah 10 %', BUMP],
    ['svah 8 %', MID],
  ] as const;

  for (const [name, l] of cases) {
    it(`${name}: sklon po úpravě nejvýš 6 %, úvoz a násep nejvýš 3 m, konce v terénu`, () => {
      const p = plan(l);
      const natural = naturalOf(l, p.profile);
      for (let k = 1; k < p.profile.length; k++) {
        const a = p.profile[k - 1]!;
        const b = p.profile[k]!;
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        expect(Math.abs(b.y - a.y)).toBeLessThanOrEqual(WAGON_ROAD.maxGrade * d + 1e-9);
      }
      p.profile.forEach((q, k) => {
        expect(q.y - natural[k]!).toBeLessThanOrEqual(WAGON_ROAD.maxFillM + 0.011);
        expect(natural[k]! - q.y).toBeLessThanOrEqual(WAGON_ROAD.maxCutM + 0.011);
      });
      expect(p.maxGrade).toBeLessThanOrEqual(WAGON_ROAD.maxGrade + 1e-9);
      expect(p.maxCutM).toBeLessThanOrEqual(WAGON_ROAD.maxCutM);
      expect(p.maxFillM).toBeLessThanOrEqual(WAGON_ROAD.maxFillM);
      // konce v uzlech staré cesty, pláň tam v terénu
      expect(p.profile[0]).toMatchObject({ x: 0, z: -180 });
      expect(p.profile.at(-1)).toMatchObject({ x: 0, z: 180 });
      expect(Math.abs(p.profile[0]!.y - natural[0]!)).toBeLessThan(0.006);
      expect(Math.abs(p.profile.at(-1)!.y - natural.at(-1)!)).toBeLessThan(0.006);
    });
  }

  it('rovina a mírný svah: rovně jako stará cesta, bez zemních prací – jen zpevnění', () => {
    for (const l of [FLAT, GENTLE]) {
      const p = plan(l);
      expect(p.lengthM).toBeCloseTo(360, 0);
      expect(p.cutM3 + p.fillM3).toBeLessThan(5);
      expect(Math.abs(p.laborManDays - WAGON_ROAD.pavingPerM * 360)).toBeLessThan(2);
      expect(p.pieces.length).toBe(6);
      // vůz jede rychleji než po vyšlapané cestě (upravená → vozová)
      expect(p.minutesAfter).toBeLessThan(p.minutesBefore! * 0.9);
    }
  });

  it('rovná stará cesta: osa vozové cesty je osa staré cesty', () => {
    for (const l of [FLAT, GENTLE, BUMP, MID]) {
      const p = plan(l);
      expect(p.chain).toEqual([1]);
      expect(p.profile.every((q) => q.x === 0)).toBe(true);
      expect(p.lengthM).toBe(p.oldLengthM);
    }
  });

  it('velký svah, který ani úvoz a násep 3 m nesrovnají a serpentina v oknech nevyjde: moc prudká', () => {
    // svah přes celou louku: objížďka by potřebovala víc serpentin, než hledání v okně unese
    // (WAGON_DETOUR.maxLabels) – nic neprojde
    for (const l of [STEEP, STEEPER]) {
      expect(planWagonRoad(input(l))).toEqual({ ok: false, reason: WAGON_STEEP });
    }
  });

  it('co nejpříměji: krátký prudký svah se srovná úvozem a náspem, trasa jde rovně', () => {
    const p = plan(BUMP);
    // rovně jako stará cesta (žádná oklika ani serpentina)
    expect(p.lengthM).toBeLessThan(365);
    const xs = p.profile.map((q) => q.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(5);
    expect(p.maxCutM).toBeGreaterThan(0.8);
    expect(p.maxFillM).toBeGreaterThan(0.8);
    expect(p.maxGrade).toBeLessThanOrEqual(WAGON_ROAD.maxGrade + 1e-9);
  });

  it('klikatá cesta po rovině: vozová vede po ní, nenarovná se (Martin 22. 10. 2026, #6)', () => {
    const bends = [
      { x: 0, z: -180 },
      { x: 60, z: -120 },
      { x: -60, z: -40 },
      { x: 60, z: 40 },
      { x: -60, z: 120 },
      { x: 0, z: 180 },
    ];
    const p = plan(FLAT, oldRoad(bends));
    expect(p.oldLengthM).toBeGreaterThan(600);
    expect(p.lengthM).toBeCloseTo(p.oldLengthM, 0);
    // každý bod profilu leží na staré ose (na cm) a všechny lomy staré osy jsou v profilu
    for (const q of p.profile) expect(distanceToLine(bends, q)).toBeLessThan(0.01);
    for (const b of bends) expect(p.profile).toContainEqual(expect.objectContaining(b));
    expect(p.cutM3 + p.fillM3).toBeLessThan(5);
  });

  it('stará cesta uličkou mezi ohradami: vozová vede uličkou 3 m (plot 1,5 m od okraje)', () => {
    // dvě ohrady vedle sebe (políčka se středy x = ±7,5), hranice x = 0 – po ní stará cesta
    const pen = (id: number, x: number): NonNullable<PathVillage['pens']>[number] => ({
      id,
      built: true,
      cell: { x: Math.round((x + 217.5) / 15), y: 15 },
      x,
      z: 7.5,
      size: 15,
    });
    const pens = [pen(1, -7.5), pen(2, 7.5)];
    const p = planWagonRoad({ ...input(FLAT), village: { dwellings: [], fields: [], pens } });
    expect(p.ok).toBe(true);
    if (p.ok) expect(p.profile.every((q) => q.x === 0)).toBe(true);
    // přes ohradu (osa uvnitř plotu) ne
    const across = oldRoad([
      { x: -7.5, z: -180 },
      { x: -7.5, z: 180 },
    ]);
    expect(
      planWagonRoad({
        ...input(FLAT, across),
        village: { dwellings: [], fields: [], pens },
      }),
    ).toEqual({ ok: false, reason: WAGON_BLOCKED });
  });

  it('humno je stavba jako každá jiná: osa přes humno nejde, vedle něj ano (Martin 31. 10. 2026)', () => {
    const floor = (x: number): NonNullable<PathVillage['threshingFloors']>[number] => ({
      id: 7,
      position: { x, z: 0, rotation: 0 },
      built: true,
    });
    // humno 8 × 10 m přímo na ose staré cesty (x = 0)
    const on = planWagonRoad({
      ...input(FLAT),
      village: { dwellings: [], fields: [], threshingFloors: [floor(0)] },
    });
    expect(on).toEqual({ ok: false, reason: WAGON_BLOCKED });
    // o 20 m vedle osy nepřekáží
    const beside = planWagonRoad({
      ...input(FLAT),
      village: { dwellings: [], fields: [], threshingFloors: [floor(20)] },
    });
    expect(beside.ok).toBe(true);
  });

  describe('odstup od plotu (paths.md – Odstup od plotu, i vozová cesta)', () => {
    // ohrada na políčku x, z ∈ (0, 15) – plot 1,5 m od okraje: x, z ∈ (1,5; 13,5)
    const pens: NonNullable<PathVillage['pens']> = [
      { id: 1, built: true, cell: { x: 15, y: 15 }, x: 7.5, z: 7.5, size: 15 },
    ];
    const village: PathVillage = { dwellings: [], fields: [], pens };
    const outlines = villageFences(village, false).map((f) => f.outline);
    /** Nejmenší odstup osy od plotu (vzorky po 0,25 m) mimo `skipM` od konců. */
    function minClearance(points: readonly { x: number; z: number }[], skipM = 0): number {
      const a0 = points[0]!;
      const a1 = points[points.length - 1]!;
      let min = Infinity;
      for (let k = 1; k < points.length; k++) {
        const a = points[k - 1]!;
        const b = points[k]!;
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
        for (let i = 0; i <= n; i++) {
          const x = a.x + ((b.x - a.x) * i) / n;
          const z = a.z + ((b.z - a.z) * i) / n;
          if (Math.hypot(x - a0.x, z - a0.z) < skipM || Math.hypot(x - a1.x, z - a1.z) < skipM) {
            continue;
          }
          min = Math.min(min, fenceClearance(outlines, x, z, 10));
        }
      }
      return min;
    }
    const along = (road: Road): WagonRoadPlan => planWagonRoad({ ...input(FLAT, road), village });

    it('stará cesta 0,5 m podél plotu: vozová ji objede v odstupu, plot neobjímá', () => {
      const road = oldRoad([
        { x: 1, z: -180 },
        { x: 1, z: 180 },
      ]);
      expect(minClearance(road.points)).toBeLessThan(1);
      const p = along(road);
      expect(p.ok).toBe(true);
      // objížďka plot neobjímá – pruh do `nearM` je dražší a narovnání do něj nevjede
      if (p.ok) expect(minClearance(p.profile)).toBeGreaterThanOrEqual(FENCE_CLEARANCE.nearM);
    });

    it('stará cesta přes roh plotu: vozová roh neusekne', () => {
      // úhlopříčka x + z = 3 vede přes roh plotu (1,5; 1,5)
      const road = oldRoad([
        { x: -150, z: 153 },
        { x: 153, z: -150 },
      ]);
      expect(minClearance(road.points)).toBeLessThan(0.6);
      const p = along(road);
      expect(p.ok).toBe(true);
      if (p.ok) expect(minClearance(p.profile)).toBeGreaterThanOrEqual(1);
    });

    it('k brance ohrady vozová dojede (konec u branky odstup nehlídá)', () => {
      const gate = villageFences(village, false)[0]!.gate!;
      const at = { x: gate.x + gate.outX, z: gate.z + gate.outZ };
      const road = oldRoad([{ x: at.x + gate.outX * 150, z: at.z + gate.outZ * 150 }, at]);
      const p = along(road);
      expect(p.ok).toBe(true);
      if (p.ok) {
        const end = p.profile[p.profile.length - 1]!;
        expect(Math.hypot(end.x - at.x, end.z - at.z)).toBeLessThan(0.05);
        expect(minClearance(p.profile, FENCE_CLEARANCE.gateM)).toBeGreaterThanOrEqual(1);
      }
    });
  });

  it('náhled v prohlížeči = plán serveru (krajina na cm, cesty jen s tím, co má scéna)', () => {
    const bent = oldRoad([
      { x: 0, z: -180 },
      { x: 45, z: 0 },
      { x: 0, z: 190 },
    ]);
    const server = planWagonRoad(input(BUMP, bent));
    const browser = planWagonRoad({
      ...input(transferPrecision(BUMP), bent),
      roads: [{ id: bent.id, points: bent.points, grade: bent.grade }],
    });
    expect(server.ok).toBe(true);
    expect(browser).toEqual(server);
  });

  it('krátký svah: úvoz a násep (nebo kousek šikmo) – hlína z úvozu jde do náspu', () => {
    const p = plan(BUMP);
    expect(p.cutM3 + p.fillM3).toBeGreaterThan(10);
    // z úvozu do náspu jde, co jde – nejvýš menší z obou
    expect(p.movedM3).toBeGreaterThan(0);
    expect(p.movedM3).toBeLessThanOrEqual(Math.min(p.cutM3, p.fillM3) + 1);
    // práce = zemní práce + zpevnění + kácení po úsecích
    const sum = p.pieces.reduce(
      (s, q) => s + q.earthManDays + q.pavingManDays + q.clearingManDays,
      0,
    );
    expect(p.laborManDays).toBeCloseTo(sum, 0);
    expect(p.pieces.reduce((s, q) => s + q.pavingManDays, 0)).toBeCloseTo(
      WAGON_ROAD.pavingPerM * p.lengthM,
      0,
    );
  });

  it('stejný vstup = stejný plán (deterministicky)', () => {
    expect(planWagonRoad(input(STEEP))).toEqual(planWagonRoad(input(STEEP)));
  });

  it('okruh a hotová vozová cesta se nenabízí', () => {
    const loop = oldRoad([
      { x: 0, z: 0 },
      { x: 50, z: 0 },
      { x: 50, z: 50 },
      { x: 0, z: 0 },
    ]);
    expect(planWagonRoad(input(FLAT, loop))).toEqual({ ok: false, reason: WAGON_LOOP });
    const wagon: Road = { ...oldRoad(), grade: 'wagon' };
    expect(wagonChainStatus([wagon], [], 1)).toEqual({ status: 'built', blocked: WAGON_EXISTS });
  });

  it('zemní práce patří jen své cestě – sousední cesta přes rozcestí jde upravit dál', () => {
    const road = (id: number, points: { x: number; z: number }[]): Road => ({
      ...oldRoad(points),
      id,
    });
    // rozcestí (0, 200): tři konce
    const roads = [
      road(1, [
        { x: 0, z: 0 },
        { x: 0, z: 200 },
      ]),
      road(2, [
        { x: 0, z: 200 },
        { x: 200, z: 200 },
      ]),
      road(3, [
        { x: 0, z: 200 },
        { x: -100, z: 300 },
      ]),
    ];
    const profile = [
      { x: 0, z: 0, y: 20 },
      { x: 3, z: 100, y: 21 },
      { x: 0, z: 200, y: 22 },
    ];
    const building = [{ profile, reachedM: 0, building: true }];
    expect(wagonChainStatus(roads, building, 1).blocked).toBe(WAGON_BUILDING);
    expect(wagonChainStatus(roads, building, 2)).toEqual({ status: 'none', blocked: null });
    // hotová – stará cesta je upravená pro vozy, i když vozová cesta je samostatná cesta
    const done = [{ profile, reachedM: 200 }];
    expect(wagonChainStatus(roads, done, 1)).toEqual({ status: 'built', blocked: WAGON_EXISTS });
    expect(wagonChainStatus(roads, done, 3)).toEqual({ status: 'none', blocked: null });
  });
});

describe('zemní práce – objemy, převoz hlíny, cena', () => {
  it('pláň o 1 m nad rovinou: objem náspu = (pláň + svahy 1 : 1) × délka', () => {
    const profile: RoadProfilePoint[] = [];
    for (let z = -60; z <= 60; z += 2) profile.push({ x: 0, z, y: 1 });
    const edits = profileEdits(profile, []);
    // uprostřed pláň, na kraji pláně ještě 1 m, za ní svah 1 : 1
    expect(editedHeight(edits, 0, 0, 0)).toBe(1);
    expect(editedHeight(edits, WAGON_ROAD.flatHalfM, 0, 0)).toBe(1);
    expect(editedHeight(edits, WAGON_ROAD.flatHalfM + 0.5, 0, 0)).toBeCloseTo(0.5, 9);
    expect(editedHeight(edits, WAGON_ROAD.flatHalfM + 2, 0, 0)).toBe(0);
    // úvoz: terén nad plání se odkope, svah 1 : 1
    expect(editedHeight(edits, 0, 0, 3)).toBe(1);
    expect(editedHeight(edits, WAGON_ROAD.flatHalfM + 1.5, 0, 3)).toBeCloseTo(2.5, 9);
    expect(editedHeight(edits, WAGON_ROAD.flatHalfM + 3, 0, 3)).toBe(3);
  });

  it('převoz: výkop do blízkého náspu, vzdálený násep z boku', () => {
    const cut = new Float64Array(100);
    const fill = new Float64Array(100);
    cut[0] = 100;
    fill[2] = 60;
    fill[99] = 60;
    const e = balanceEarth(cut, fill);
    expect(e.cutM3).toBe(100);
    expect(e.fillM3).toBe(120);
    // napřed nejbližší násep (10 m), zbytek 40 m³ do vzdáleného (495 m – dál než se vyplatí? ne)
    expect(e.movedM3).toBe(60);
    expect(e.borrowM3).toBe(60);
    const haul10 = WAGON_ROAD.haulPerM3.base + (WAGON_ROAD.haulPerM3.per100M * 10) / 100;
    const borrow = WAGON_ROAD.digPerM3 + WAGON_ROAD.haulPerM3.base + WAGON_ROAD.placePerM3;
    expect(e.labor[0]).toBeCloseTo(100 * WAGON_ROAD.digPerM3, 9);
    expect(e.labor[2]).toBeCloseTo(60 * (haul10 + WAGON_ROAD.placePerM3), 9);
    expect(e.labor[99]).toBeCloseTo(60 * borrow, 9);
  });
});

describe('rychlosti – vozová cesta', () => {
  it('vůz 2,2 i v mokřině, pěšky 1,7 i v mokřině, brod zůstává brodem', () => {
    expect(cartRoadSpeed('wagon', false, false)).toBe(CART_SPEED.road.wagon);
    expect(cartRoadSpeed('wagon', false, true)).toBe(CART_SPEED.road.wagon);
    expect(cartRoadSpeed('improved', false, true, 0, true)).toBe(CART_SPEED.wet);
    expect(CART_SPEED.road.wagon).toBe(2.2);
    expect(roadWalkSpeed('wagon', false)).toBe(1.7);
    expect(roadWalkSpeed('wagon', true)).toBe(ROAD_WALK.causewayWetSpeed);
    expect(roadWalkSpeed('improved', true, 0, true)).toBe(ROAD_WALK.wetSpeed);
    // stromy u cesty přidají i vozové cestě
    expect(cartRoadSpeed('wagon', false, false, 0.03)).toBeCloseTo(2.23, 9);
    const road = {
      points: [
        { x: 0, z: 0 },
        { x: 100, z: 0 },
      ],
      grade: 'wagon' as const,
      ground: { wet: [[10, 30]] as [number, number][], fords: [50] },
    };
    // lávka pro pěší vedle brodu: brod pěšího nezpomalí
    expect(roadPieceCost(road, 0, 100)).toBeCloseTo(100 / 1.7, 9);
  });

  it('lávka u vozové cesty: každý brod (souvislý běh bodů) jednou, v m od začátku', () => {
    const profile = [0, 10, 20, 30, 40, 50].map((x) => ({ x, z: 0, y: 0 }));
    expect(fordArcsOf(profile, [1, 2, 4])).toEqual([10, 40]);
    expect(fordArcsOf(profile, [])).toEqual([]);
  });
});

describe('výšky terénu jako herní data', () => {
  const profile: RoadProfilePoint[] = [
    { x: -20, z: 0, y: 2 },
    { x: 20, z: 0, y: 2.4 },
  ];

  it('pláň vyjde v navržené výšce pro jakýkoli původní terén (jádro i scéna)', () => {
    const edits = profileEdits(profile, []);
    for (const natural of [0, 1.3, 2.2, 5, -3]) {
      expect(editedHeight(edits, 0, 1, natural)).toBeCloseTo(2.2, 12);
      expect(editedHeight(edits, 10, -2.5, natural)).toBeCloseTo(2.3, 12);
    }
    // daleko od cesty terén beze změny
    expect(editedHeight(edits, 0, 40, 7)).toBe(7);
    expect(groundHeightAt(edits, FLAT, 0, 0)).toBeCloseTo(2.2, 12);
  });

  it('bez zemních prací týž terén (bit po bitu) a ves bez vozové cesty beze změny', () => {
    const terrain = pathTerrainOf(
      GENTLE,
      pathWindowFor(GENTLE, { minX: -50, minZ: -50, maxX: 50, maxZ: 50 }),
    );
    expect(withTerrainEdits(terrain, NO_TERRAIN_EDITS)).toBe(terrain);
    expect(terrainEditsFrom([])).toBe(NO_TERRAIN_EDITS);
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 3, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
    );
    expect(terrainEditsOf(s)).toBe(NO_TERRAIN_EDITS);
    expect('earthworks' in pathVillageOf(s, DAY, GENTLE)).toBe(false);
  });

  it('úvoz sníží terén pěšin a sklon cesty v něm je do 6 %', () => {
    const p = plan(BUMP);
    const edits = profileEdits(p.profile, p.fords);
    const terrain = pathTerrainOf(
      BUMP,
      pathWindowFor(BUMP, { minX: -200, minZ: -200, maxX: 200, maxZ: 200 }),
    );
    const edited = withTerrainEdits(terrain, edits);
    expect(edited).not.toBe(terrain);
    // buňky pod osou: výška pláně, sklon mezi buňkami po ose do 6 % (a kousek – buňky nejsou
    // přesně na ose)
    const cell = (x: number, z: number): number =>
      Math.round((z - edited.originZ) / edited.cellM) * edited.width +
      Math.round((x - edited.originX) / edited.cellM);
    for (const q of p.profile.filter((_, k) => k % 5 === 0)) {
      const c = cell(q.x, q.z);
      const cx = edited.originX + (c % edited.width) * edited.cellM;
      const cz = edited.originZ + Math.floor(c / edited.width) * edited.cellM;
      expect(edited.heights![c]).toBeCloseTo(editedHeight(edits, cx, cz, terrain.heights![c]!), 4);
    }
  });
});

describe('stavba vozové cesty ve vsi', () => {
  function village(l: Landscape, road: Road = oldRoad()): VillageState {
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 11, day: DAY, dwellingPosition: { x: 20, z: -190, rotation: 0 } }),
    );
    s.lastDay = DAY;
    s.roads = {
      nextId: 2,
      roads: [road],
      trees: [],
      labor: { from: DAY, days: 0, shares: [] },
    };
    void l;
    return s;
  }

  it('staví se po úsecích od vsi ven po staré ose, hotový úsek nahradí starou cestu', () => {
    // stará cesta oklikou – vozová vede po ní (Martin 22. 10. 2026, #6), souběžná nevznikne;
    // severní konec leží v pásu kraje mapy (kotva) – stará cesta tam nekončí jako pahýl
    const bent = oldRoad([
      { x: 0, z: -180 },
      { x: 45, z: 0 },
      { x: 0, z: 190 },
    ]);
    const s = startWagonRoad(village(BUMP, bent), DAY, 1, BUMP, null);
    const c = s.constructions.find((x) => x.earthwork !== undefined)!;
    expect(c.kind).toBe('road');
    const earthwork = s.roads!.earthworks![0]!;
    expect(earthwork.constructionId).toBe(c.id);
    expect(earthwork.pieces.reduce((sum, p) => sum + p.manDays, 0)).toBeCloseTo(c.cost, 1);
    // konec u vsi první
    expect(earthwork.profile[0]).toMatchObject({ x: 0, z: -180 });
    let later = s;
    const built: number[] = [];
    for (let i = 0; i < 400 && later.roads!.earthworks![0]!.constructionId !== undefined; i++) {
      later = advanceVillage(later, later.lastDay + 5, null, BUMP);
      built.push(later.roads!.earthworks![0]!.pieces.filter((p) => p.builtDay !== null).length);
      const wagon = later.roads!.roads.filter((r) => r.grade === 'wagon');
      // hotové úseky jsou cestou od vsi ven
      if (wagon.length > 0 && later.roads!.earthworks![0]!.constructionId !== undefined) {
        const reached = built.at(-1)!;
        const length = wagon.reduce((sum, r) => sum + roadLengthM(r), 0);
        expect(length).toBeCloseTo(earthwork.pieces[reached - 1]!.toM, -1);
      }
    }
    const done = later.roads!.earthworks![0]!;
    expect(done.constructionId).toBeUndefined();
    expect(done.pieces.every((p) => p.builtDay !== null)).toBe(true);
    // úseky přibývaly postupně
    expect(new Set(built).size).toBeGreaterThan(2);
    const wagon = later.roads!.roads.filter((r) => r.grade === 'wagon');
    expect(wagon.length).toBeGreaterThan(0);
    // po dokončení vede vozová cesta souvisle mezi konci staré cesty po její ose (i přes oklik)
    const ends = wagon.flatMap((r) => [r.points[0]!, r.points.at(-1)!]);
    expect(ends).toContainEqual({ x: 0, z: -180 });
    expect(ends).toContainEqual({ x: 0, z: 190 });
    expect(wagon.reduce((sum, r) => sum + roadLengthM(r), 0)).toBeCloseTo(roadLengthM(bent), -1);
    for (const r of wagon) {
      for (const q of r.points) expect(distanceToLine(bent.points, q)).toBeLessThan(0.05);
    }
    // stará cesta pod vozovou zmizela – žádná souběžná cesta
    expect(later.roads!.roads.filter((r) => r.grade !== 'wagon')).toEqual([]);
    // znovu nejde – cesta je upravená pro vozy
    expect(() => startWagonRoad(later, later.lastDay, wagon[0]!.id, BUMP, null)).toThrow(
      WAGON_EXISTS,
    );
    expect(later.chronicle.some((e) => e.kind === 'construction-finished')).toBe(true);
  });

  it('souběžná vyšlapaná cesta se k vozové sloučí, vozová cesta se nikdy nevyřízne', () => {
    const wagon: Road = {
      id: 1,
      points: [
        { x: 0, z: 0 },
        { x: 0, z: 200 },
      ],
      bornDay: 100,
      grade: 'wagon',
      traffic: [0],
      spots: [],
    };
    // copánek: vyšlapaná kratší cesta mezi stejnými konci, kousek vedle
    const trodden: Road = {
      id: 2,
      points: [
        { x: 0, z: 0 },
        { x: 6, z: 100 },
        { x: 0, z: 200 },
      ],
      bornDay: 0,
      grade: 'trodden',
      traffic: [9],
      spots: [],
    };
    // po dostavění vozové (`absorbParallelRoads`; měsíční úklid copánků do 5. 12. 2026)
    const roads: VillageRoads = {
      nextId: 3,
      roads: [trodden, wagon],
      trees: [],
      labor: { from: 0, days: 0, shares: [] },
    };
    absorbParallelRoads(roads, []);
    const out = roads.roads;
    expect(out.some((r) => r.grade === 'wagon' && roadLengthM(r) > 199)).toBe(true);
    expect(out.some((r) => r.grade === 'trodden')).toBe(false);
  });
});

describe('stará cesta zůstane – nepoužívaná zaroste', () => {
  const NOV1 = (year: number): number => dayIndexOf({ year, month: 11, day: 1 });

  /** Ves čtyř obydlí kolem počátku (jako roads.test.ts) – k potoku z ∈ (75, 90) se chodí silně. */
  function village(): VillageState {
    const day = NOV1(600) - 30;
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 11, day: day - 400, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
    );
    const at = (id: number, x: number, z: number): VillageState['dwellings'][number] => ({
      id,
      type: 'zemnice',
      builtDay: day - 30 * 365,
      condition: 1,
      position: { x, z, rotation: 0 },
    });
    s.dwellings = [at(1, 0, 0), at(2, 18, -4), at(3, -18, -4), at(4, 0, -22)];
    s.people = [1, 2, 3, 4].flatMap((d) =>
      [30, 28, 22, 20].map((years, k) => ({
        id: d * 10 + k,
        bornDay: day - Math.ceil(years * 365.25),
        dwellingId: d,
      })),
    );
    s.nextId = 100;
    s.constructions = [];
    s.storesKg = 20_000;
    s.lastDay = day;
    return s;
  }

  it('nedržená klikatá stará cesta po pěti letech zaroste, vozová stojí dál', () => {
    const s = village();
    updateRoads(s, NOV1(600), LANDSCAPE, null);
    // stará cesta odbočí z vozové a končí volně – nevede ke stavbě, nikdo ji nedrží
    // (building-paths.md – Pravidlo 3; okruh s vozovou by držel – nemá volný konec)
    const meander: Road = {
      id: 500,
      points: [
        { x: 0, z: 10 },
        { x: 40, z: 30 },
        { x: -40, z: 50 },
        { x: -20, z: 70 },
      ],
      bornDay: NOV1(580),
      grade: 'trodden',
      traffic: [],
      spots: [],
    };
    const wagon: Road = {
      id: 501,
      points: [
        { x: 0, z: 10 },
        { x: 0, z: 70 },
      ],
      bornDay: NOV1(599),
      grade: 'wagon',
      traffic: [],
      spots: [],
      swath: true,
    };
    s.roads!.roads.push(meander, wagon);
    s.roads!.settledDay ??= NOV1(600);
    // měsíčně bez držení (paths.md – Zarůstání): vyšlapaná cesta zaroste za pět let (± měsíc)
    const first = (m: number): number =>
      dayIndexOf({ year: 600 + Math.floor((10 + m) / 12), month: 1 + ((10 + m) % 12), day: 1 });
    for (let m = 1; m <= 58; m++) roadsMonth(s, first(m), LANDSCAPE);
    expect(s.roads!.roads.some((r) => r.id === 500)).toBe(true);
    for (let m = 59; m <= 64; m++) roadsMonth(s, first(m), LANDSCAPE);
    expect(s.chronicle).toContainEqual(expect.objectContaining({ kind: 'road-overgrown' }));
    expect(s.roads!.roads.some((r) => r.id === 500 && r.points.some((p) => p.x > 30))).toBe(false);
    // vozová cesta stojí dál (nezarůstá)
    expect(s.roads!.roads.find((r) => r.id === 501)?.grade).toBe('wagon');
  }, 60_000);
});

describe('vozová síť a pěšiny s novými výškami', () => {
  it('šikmá vozová cesta přes osetý díl: vůz jede po ní (pás cesty, ne zoubky buněk)', () => {
    const diagonal = oldRoad([
      { x: -60, z: -60 },
      { x: 60, z: 60 },
    ]);
    const p = plan(FLAT, diagonal);
    const terrain = pathTerrainOf(
      FLAT,
      pathWindowFor(FLAT, { minX: -120, minZ: -120, maxX: 120, maxZ: 120 }),
    );
    // osetý blok 4 × 4 políčka kolem počátku – vůz po něm jen pomalu (CART_SPEED.sown)
    const centres = [-22.5, -7.5, 7.5, 22.5];
    const parts = centres.flatMap((x) =>
      centres.map((z) => ({
        cell: { x: Math.round((x + 217.5) / 15), y: Math.round((z + 217.5) / 15) },
        x,
        z,
        size: 15,
        stage: 'sown' as const,
      })),
    );
    const road = {
      id: 7,
      points: p.profile.map((q) => ({ x: q.x, z: q.z })),
      grade: 'wagon' as const,
    };
    const route = cartRoutes({
      village: { dwellings: [], fields: [{ id: 3, parts }], roads: [road] },
      terrain,
      kind: 'two-wheel',
      depots: [{ x: -60, z: -60 }],
      targets: [{ x: 60, z: 60, reachM: 5 }],
    }).routes[0]!;
    expect(route.reached).toBe(true);
    expect(route.points.filter((q) => distanceToLine(diagonal.points, q) > 3).length).toBe(0);
  });

  it('po úvozu vůz jede rovně po vozové cestě – bez úprav terénu je svah pro vůz moc strmý', () => {
    const l = hill(0.15, 12, 15);
    const p = plan(l);
    const terrain = pathTerrainOf(
      l,
      pathWindowFor(l, { minX: -220, minZ: -220, maxX: 220, maxZ: 220 }),
    );
    const road = {
      id: 7,
      points: p.profile.map((q) => ({ x: q.x, z: q.z })),
      grade: 'wagon' as const,
    };
    const earthworks = [{ profile: p.profile, fords: p.fords, reachedM: Infinity }];
    const route = (withEarthworks: boolean): CartRoute =>
      cartRoutes({
        village: {
          dwellings: [],
          fields: [],
          roads: [road],
          ...(withEarthworks ? { earthworks } : {}),
        },
        terrain,
        kind: 'two-wheel',
        depots: [{ x: 0, z: -180 }],
        targets: [{ x: 0, z: 180, reachM: 5 }],
      }).routes[0]!;
    const smooth = route(true);
    const rough = route(false);
    expect(smooth.reached).toBe(true);
    // po cestě s upraveným terénem – trasa jde po ose vozové cesty
    const axis = terrainEditsFrom(earthworks);
    const off = smooth.points.filter((q) => {
      const d = { arc: 0, d: 0 };
      editedHeight(axis, q.x, q.z, 0, d);
      return d.d > 4;
    });
    expect(off.length).toBeLessThan(3);
    // bez úprav terénu je svah 15 % nad mezí vozu – oklika, nebo nedojede
    if (rough.reached) expect(rough.cost).toBeGreaterThan(smooth.cost * 1.2);
  });
});

describe('narovnání kličky do svahu (Martin 22. 10. 2026, #6)', () => {
  // klička: cesta v údolí (x = 0) se na svahu 8 % vyhne do boku (45 m) a vrátí se
  const ZIGZAG = [
    { x: 0, z: -180 },
    { x: 0, z: -30 },
    { x: 45, z: 0 },
    { x: 0, z: 30 },
    { x: 0, z: 190 },
  ];
  /** Svah 8 % po řádcích 14–17 (převýšení 3,6 m – konce tětivy leží v rovině); dno údolí široké 3 políčka, strmé boky (klička po nich nejde). */
  const VALLEY = makeLandscape({
    size: 30,
    height: (x, y) =>
      Math.min(17, Math.max(14, y)) * 15 * 0.08 + Math.max(0, Math.abs(x - 15) - 1.5) * 15 * 0.8,
  });
  const SLOPE = hill(0.08, 14, 17);

  it('kde stará osa po bocích údolí nejde, klička se narovná tětivou a profil vyjde', () => {
    const p = plan(VALLEY, oldRoad(ZIGZAG));
    expect(p.bypassed).toHaveLength(1);
    expect(p.bypassed[0]!.some((q) => q.x > 40)).toBe(true);
    // osa už nekličkuje – celý profil leží v údolí
    for (const q of p.profile) expect(Math.abs(q.x)).toBeLessThan(5);
    expect(p.lengthM).toBeLessThan(p.oldLengthM);
    expect(p.maxCutM).toBeLessThanOrEqual(WAGON_ROAD.maxCutM);
    expect(p.maxFillM).toBeLessThanOrEqual(WAGON_ROAD.maxFillM);
  });

  it('kde je klička levnější než tětiva, zůstane osa po staré cestě (úvoz a násep)', () => {
    const p = plan(SLOPE, oldRoad(ZIGZAG));
    expect(p.bypassed).toEqual([]);
    expect(p.profile.some((q) => q.x > 40)).toBe(true);
  });

  it('klička po rovině se nenarovná (převýšení pod 3 m)', () => {
    const p = plan(FLAT, oldRoad(ZIGZAG));
    expect(p.bypassed).toEqual([]);
    expect(p.profile.some((q) => q.x > 40)).toBe(true);
  });

  it('náhled v prohlížeči = plán serveru i s narovnáním', () => {
    const road = oldRoad(ZIGZAG);
    const server = planWagonRoad(input(VALLEY, road));
    const browser = planWagonRoad({
      ...input(transferPrecision(VALLEY), road),
      roads: [{ id: road.id, points: road.points, grade: road.grade }],
    });
    expect(server.ok && server.bypassed.length).toBe(1);
    expect(browser).toEqual(server);
  });

  it('tětiva nevede přes posvátné duby: osa zůstane stará, plán nespadne na WAGON_SACRED', () => {
    const oaks: ObstaclePlacement[] = [];
    let id = 1;
    for (let x = -2; x <= 2; x += 2) {
      for (let z = -30; z <= 30; z += 5) {
        oaks.push({ id: id++, kind: 'tree', look: 'oak-1', x, z, rotation: 0, scale: 1 });
      }
    }
    const road = oldRoad(ZIGZAG);
    expect(plan(VALLEY, road).bypassed).toHaveLength(1);
    const through = planWagonRoad({ ...input(VALLEY, road), layer: packObstacles(oaks, 20, 15) });
    expect(through).not.toEqual({ ok: false, reason: WAGON_SACRED });
    if (through.ok) expect(through.bypassed).toEqual([]);
  });

  it('obejitý kus staré cesty po dostavění zaroste (opuštěný), vozová vede tětivou', () => {
    const state = withBuiltFirstDwelling(
      foundVillage({ seed: 11, day: DAY, dwellingPosition: { x: 20, z: -190, rotation: 0 } }),
    );
    state.lastDay = DAY;
    state.roads = {
      nextId: 2,
      roads: [oldRoad(ZIGZAG)],
      trees: [],
      labor: { from: DAY, days: 0, shares: [] },
    };
    let later = startWagonRoad(state, DAY, 1, VALLEY, null);
    expect(later.roads!.earthworks![0]!.bypassed).toHaveLength(1);
    for (let i = 0; i < 400 && later.roads!.earthworks![0]!.constructionId !== undefined; i++) {
      later = advanceVillage(later, later.lastDay + 5, null, VALLEY);
    }
    const roads = later.roads!.roads;
    const wagon = roads.filter((r) => r.grade === 'wagon');
    expect(wagon.length).toBeGreaterThan(0);
    for (const r of wagon) for (const q of r.points) expect(Math.abs(q.x)).toBeLessThan(5);
    // obejitý kus je opuštěný, nic jiného nezůstalo živé; opuštěný kus není ramenem křižovatky
    const rest = roads.filter((r) => r.grade !== 'wagon');
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.every((r) => r.abandoned === true)).toBe(true);
  });
});

describe('obejitý kus – mezistav a zrušení stavby', () => {
  const ZIG = [
    { x: 0, z: -180 },
    { x: 0, z: -30 },
    { x: 45, z: 0 },
    { x: 0, z: 30 },
    { x: 0, z: 190 },
  ];
  const VALLEY = makeLandscape({
    size: 30,
    height: (x, y) =>
      Math.min(17, Math.max(14, y)) * 15 * 0.08 + Math.max(0, Math.abs(x - 15) - 1.5) * 15 * 0.8,
  });
  function started(): VillageState {
    const state = withBuiltFirstDwelling(
      foundVillage({ seed: 11, day: DAY, dwellingPosition: { x: 20, z: -190, rotation: 0 } }),
    );
    state.lastDay = DAY;
    state.roads = {
      nextId: 2,
      roads: [oldRoad(ZIG)],
      trees: [],
      labor: { from: DAY, days: 0, shares: [] },
    };
    return startWagonRoad(state, DAY, 1, VALLEY, null);
  }
  /** Postup stavby: dnů po 2, až je hotový první úsek, ale ještě ne celá cesta. */
  function midway(): VillageState {
    let s = started();
    for (let i = 0; i < 600; i++) {
      const pieces = s.roads!.earthworks![0]!.pieces;
      if (pieces.some((p) => p.builtDay !== null) && pieces.some((p) => p.builtDay === null)) {
        const reached = pieces.filter((p) => p.builtDay !== null).at(-1)!.toM;
        if (reached < 120) return s;
        break;
      }
      s = advanceVillage(s, s.lastDay + 2, null, VALLEY);
    }
    return s;
  }

  it('rozestavěná cesta stará zig-zag cestu neopustí, dokud ji nová trasa nepřekoná', () => {
    const s = midway();
    const pieces = s.roads!.earthworks![0]!.pieces;
    expect(pieces.some((p) => p.builtDay !== null)).toBe(true);
    expect(pieces.some((p) => p.builtDay === null)).toBe(true);
    expect(s.roads!.roads.some((r) => r.abandoned === true)).toBe(false);
  });

  it('zrušení stavby před obejitým kusem: stará cesta žije dál, bypassed se zahodí', () => {
    const s = midway();
    const c = s.constructions.find((x) => x.earthwork !== undefined)!;
    const next = cancelConstruction(s, s.lastDay, c.id);
    expect(next.roads!.earthworks![0]!.bypassed).toBeUndefined();
    expect(next.roads!.roads.some((r) => r.abandoned === true)).toBe(false);
  });
});

describe('abandonBypassed – souběžný zbytek zanikne, odbočka ne', () => {
  const built = [
    { x: 0, z: 0 },
    { x: 0, z: 20 },
    { x: 20, z: 20 },
    { x: 20, z: 0 },
  ];
  const bypassed = [
    [
      { x: 0, z: 30 },
      { x: 0, z: 60 },
    ],
  ];
  const road = (id: number, points: { x: number; z: number }[]): Road => ({
    ...oldRoad(points),
    id,
  });
  const run = (points: { x: number; z: number }[]): boolean => {
    const r = road(5, points);
    abandonBypassed([r], bypassed, built);
    return r.abandoned === true;
  };

  it('zbytek souběžný s hotovou částí zanikne', () => {
    expect(
      run([
        { x: 0.5, z: 2 },
        { x: 0.5, z: 18 },
      ]),
    ).toBe(true);
  });

  it('zbytek souběžný s obejitým kusem zanikne', () => {
    expect(
      run([
        { x: 1, z: 35 },
        { x: 1, z: 55 },
      ]),
    ).toBe(true);
  });

  it('krátký pahýl do 4 m, který jen začíná u hotové části a vede jinam, zůstane', () => {
    expect(
      run([
        { x: 0, z: 10 },
        { x: -4, z: 10 },
      ]),
    ).toBe(false);
  });

  it('odbočka s krajními body u hotové části, uprostřed jinde, zůstane', () => {
    expect(
      run([
        { x: 0, z: 0 },
        { x: 20, z: 0 },
      ]),
    ).toBe(false);
  });
});

describe('vozová cesta – výjimky z recenze 11a', () => {
  /** Louka 450 m s mělkým potokem z ∈ (75, 90) – brod. */
  const FORD_LAND: Landscape = {
    ...makeLandscape({ size: 30, surface: (_x, y) => (y === 20 ? 'water' : 'meadow') }),
    stream: [0, 8, 15, 22, 30].map((x) => ({
      x,
      y: 20.5,
      halfWidthLeft: 0.08,
      halfWidthRight: 0.08,
      level: 0,
      shallow: true,
    })),
  };
  const oak = (id: number, x: number, z: number): ObstaclePlacement => ({
    id,
    kind: 'tree',
    look: 'oak-1',
    x,
    z,
    rotation: 0,
    scale: 1,
  });

  function villageAt(home: { x: number; z: number }, road: Road): VillageState {
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 11, day: DAY, dwellingPosition: { ...home, rotation: 0 } }),
    );
    s.lastDay = DAY;
    s.roads = {
      nextId: 2,
      roads: [road],
      trees: [],
      labor: { from: DAY, days: 0, shares: [] },
    };
    return s;
  }

  it('stavba těsně u konce osy (do 9 m, vchod) cestu neblokuje, uprostřed ano', () => {
    const at = (home: { x: number; z: number }): WagonRoadPlan =>
      planWagonRoad(wagonPlanInputOf(villageAt(home, oldRoad()), DAY, 1, FLAT, null));
    expect(at({ x: 6, z: -176 })).toMatchObject({ ok: true });
    expect(at({ x: 4, z: 0 })).toEqual({ ok: false, reason: WAGON_BLOCKED });
  });

  it('posvátný dub v cestě vozové cestě zabrání (kácet se nesmí)', () => {
    const placements: ObstaclePlacement[] = [];
    let id = 1;
    for (let x = -140; x <= -120; x += 5) {
      for (let z = 40; z <= 60; z += 5) placements.push(oak(id++, x, z));
    }
    const layer = packObstacles(placements, 20, 15);
    const through = oldRoad([
      { x: -30, z: 50 },
      { x: -150, z: 50 },
    ]);
    const base = { ...input(LANDSCAPE, through), layer, home: { x: -30, z: 50 } };
    expect(planWagonRoad(base)).toEqual({ ok: false, reason: WAGON_SACRED });
    // bez háje stejná cesta projde
    expect(planWagonRoad({ ...base, layer: null })).toMatchObject({ ok: true });
  });

  it('lávka už stojí na upravené cestě – vozová cesta ji znovu neúčtuje (Martin 24. 10. 2026)', () => {
    const ford = oldRoad([
      { x: 0, z: 30 },
      { x: 0, z: 140 },
    ]);
    const s = villageAt({ x: 20, z: 20 }, ford);
    const p = planWagonRoad(wagonPlanInputOf(s, DAY, 1, FORD_LAND, null));
    if (!p.ok) throw new Error(p.reason);
    expect(p.footbridgeTrees).toBe(0);
    expect(p.missingWood).toBe(0);
    const started = startWagonRoad(s, DAY, 1, FORD_LAND, null);
    const c = started.constructions.find((x) => x.earthwork !== undefined)!;
    expect(c.wood).toBeUndefined();
    // zpevnění je doplatek (0,3 − 0,15 čd/m)
    expect(WAGON_ROAD.pavingPerM).toBeCloseTo(0.15, 10);
    expect(p.pieces.reduce((sum, x) => sum + x.pavingManDays, 0)).toBeCloseTo(0.15 * p.lengthM, 0);
  });
});

describe('lávka u nového brodu (roads.md – Postupná úprava a serpentiny)', () => {
  const FORD_LAND: Landscape = {
    ...makeLandscape({ size: 30, surface: (_x, y) => (y === 20 ? 'water' : 'meadow') }),
    stream: [0, 8, 15, 22, 30].map((x) => ({
      x,
      y: 20.5,
      halfWidthLeft: 0.08,
      halfWidthRight: 0.08,
      level: 0,
      shallow: true,
    })),
  };
  const home = { x: 20, z: 20 };
  function planWith(ground: Road['ground']): Extract<WagonRoadPlan, { ok: true }> {
    const road = oldRoad([
      { x: 0, z: 30 },
      { x: 0, z: 140 },
    ]);
    if (ground) road.ground = ground;
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 11, day: DAY, dwellingPosition: { ...home, rotation: 0 } }),
    );
    s.lastDay = DAY;
    s.roads = { nextId: 2, roads: [road], trees: [], labor: { from: DAY, days: 0, shares: [] } };
    const p = planWagonRoad(wagonPlanInputOf(s, DAY, 1, FORD_LAND, null));
    if (!p.ok) throw new Error(p.reason);
    return p;
  }

  it('brod, který stará osa neměla, se účtuje: 4 stromy a 15 čd', () => {
    const known = planWith({ wet: [], fords: [] });
    const without = planWith(undefined);
    expect(known.fords.length).toBeGreaterThan(0);
    expect(known.footbridgeTrees).toBe(4);
    expect(
      known.pieces.reduce(
        (sum, x) => sum + x.manDays - x.earthManDays - x.pavingManDays - x.clearingManDays,
        0,
      ),
    ).toBeCloseTo(15, 0);
    // úsek bez určené krajiny brod zná z vlastní osy
    expect(without.footbridgeTrees).toBe(0);
  });

  it('brod staré upravené cesty (lávka stojí) se neúčtuje', () => {
    expect(planWith({ wet: [], fords: [52] }).footbridgeTrees).toBe(0);
  });

  it('newFordArcs: vzdálený brod se počítá, blízký starý ne', () => {
    const profile = Array.from({ length: 11 }, (_, k) => ({ x: 0, z: k * 2, y: 0 }));
    expect(newFordArcs(profile, [4, 5], [])).toEqual([8]);
    expect(newFordArcs(profile, [4, 5], [{ x: 3, z: 9 }])).toEqual([]);
    expect(newFordArcs(profile, [4, 5], [{ x: 40, z: 9 }])).toEqual([8]);
  });
});

describe('postupná úprava (roads.md – Postupná úprava, Martin 24. 10. 2026)', () => {
  const ground = (fords: number) =>
    ({ wet: [], fords: fords > 0 ? [{ fromM: 10, toM: 14 }] : [] }) as unknown as Road['ground'];

  function villageAt(road: Road): VillageState {
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 11, day: DAY, dwellingPosition: { x: 20, z: 20, rotation: 0 } }),
    );
    s.lastDay = DAY;
    s.roads = { nextId: 2, roads: [road], trees: [], labor: { from: DAY, days: 0, shares: [] } };
    return s;
  }

  it('vyšlapaná cesta: napřed uprav cestu, plán i stavba ji odmítnou', () => {
    const trodden: Road = { ...oldRoad(), grade: 'trodden' };
    expect(wagonChainStatus([trodden], [], 1)).toEqual({ status: 'none', blocked: WAGON_FIRST });
    expect(planWagonRoad(input(FLAT, trodden))).toEqual({ ok: false, reason: WAGON_FIRST });
    const s = villageAt(trodden);
    expect(() => startWagonRoad(s, DAY, 1, FLAT, null)).toThrow(WAGON_FIRST);
  });

  it('upravená bez lávky přes brod (unbridged) ještě nestačí, s lávkou ano', () => {
    const base: Road = { ...oldRoad(), ground: ground(1) };
    expect(wagonChainStatus([{ ...base, unbridged: true }], [], 1).blocked).toBe(WAGON_FIRST);
    expect(wagonChainStatus([base], [], 1).blocked).toBeNull();
  });

  it('jeden vyšlapaný úsek řetězu blokuje celý řetěz', () => {
    const a: Road = {
      ...oldRoad([
        { x: 0, z: 0 },
        { x: 0, z: 100 },
      ]),
      id: 1,
    };
    const b: Road = {
      ...oldRoad([
        { x: 0, z: 100 },
        { x: 0, z: 200 },
      ]),
      id: 2,
      grade: 'trodden',
    };
    expect(wagonChainStatus([a, b], [], 1).blocked).toBe(WAGON_FIRST);
    expect(wagonChainStatus([a, { ...b, grade: 'improved' }], [], 1).blocked).toBeNull();
  });

  it('hotová nebo rozestavěná vozová cesta se nemění', () => {
    const trodden: Road = { ...oldRoad(), grade: 'trodden' };
    const wagon: Road = { ...oldRoad(), grade: 'wagon' };
    expect(wagonChainStatus([wagon], [], 1).status).toBe('built');
    const profile = [
      { x: 0, z: -180, y: 0 },
      { x: 0, z: 180, y: 0 },
    ];
    const building = [{ profile, reachedM: 0, building: true }];
    expect(wagonChainStatus([trodden], building, 1)).toEqual({
      status: 'building',
      blocked: WAGON_BUILDING,
    });
  });
});

describe('profileHeights – sklon nejvýš 6 % na každém kroku', () => {
  const axisOf = (n: number, step: number) =>
    Array.from({ length: n }, (_, k) => ({ x: 0, z: k * step }));
  const natural = (n: number, step: number, grade: number) =>
    Array.from({ length: n }, (_, k) => k * step * grade);

  for (const step of [0.25, 1.25, 1.75, 1.95]) {
    it(`svah 6,0 % při kroku ${step} m projde a nikde nepřekročí 6 %`, () => {
      const n = Math.round(300 / step) + 1;
      const solved = profileHeights(axisOf(n, step), natural(n, step, 0.06), Array(n).fill(0.3));
      expect(solved).not.toBeNull();
      const h = solved!.heights;
      for (let i = 1; i < n; i++) {
        expect(Math.abs(h[i]! - h[i - 1]!) / step).toBeLessThanOrEqual(0.06 + 1e-9);
      }
    });
  }

  it('rovný svah 6,3 % dlouhý přes mez zemních prací neprojde', () => {
    const n = 151;
    expect(profileHeights(axisOf(n, 1.95), natural(n, 1.95, 0.063), Array(n).fill(0.3))).toBeNull();
  });
});

describe('serpentiny – objížďka prudkého kusu (roads.md – Postupná úprava a serpentiny)', () => {
  /**
   * Stará osa (x = 0) stoupá o 13,5 m v řádcích 13–18 (18 % – ani úvoz a násep 3 m nestačí); od
   * x = 60 m stoupá tentýž svah mírně v řádcích 5–25 (4,5 %) – objížďka tudy projde.
   */
  const RAMP = makeLandscape({
    size: 30,
    height: (x, y) => {
      const t = Math.min(1, Math.max(0, (x - 15) / 4));
      const a = 13 - 8 * t;
      const b = 18 + 7 * t;
      return 13.5 * Math.min(1, Math.max(0, (y - a) / (b - a)));
    },
  });
  /** Posvátný háj 5 × 5 dubů po 5 m – nejbližší řada 2 m od osy (x = 0), z −10 až 10. */
  const GROVE: ObstaclePlacement[] = [];
  for (let i = 0; i < 5; i++) {
    for (let k = 0; k < 5; k++) {
      GROVE.push({
        id: 1 + i * 5 + k,
        kind: 'tree',
        look: 'oak-1',
        x: 2 + i * 5,
        z: -10 + k * 5,
        rotation: 0,
        scale: 1,
      });
    }
  }

  it('prudký kus staré osy obejde serpentinou: sklon do 6 %, obejitý kus zaroste', () => {
    const p = plan(RAMP);
    expect(p.bypassed.length).toBeGreaterThanOrEqual(1);
    expect(p.profile.some((q) => q.x > 20)).toBe(true);
    expect(p.maxGrade).toBeLessThanOrEqual(WAGON_ROAD.maxGrade + 1e-9);
    expect(p.maxCutM).toBeLessThanOrEqual(WAGON_ROAD.maxCutM);
    expect(p.maxFillM).toBeLessThanOrEqual(WAGON_ROAD.maxFillM);
    // začíná a končí na koncích staré cesty
    expect(p.profile[0]).toMatchObject({ x: 0, z: -180 });
    expect(p.profile[p.profile.length - 1]).toMatchObject({ x: 0, z: 180 });
    expect(p.lengthM).toBeGreaterThan(p.oldLengthM);
  });

  it('náhled v prohlížeči = plán serveru i s objížďkou', () => {
    const road = oldRoad();
    const server = planWagonRoad(input(RAMP, road));
    const browser = planWagonRoad({
      ...input(transferPrecision(RAMP), road),
      roads: [{ id: road.id, points: road.points, grade: road.grade }],
    });
    expect(server.ok && server.bypassed.length).toBeGreaterThanOrEqual(1);
    expect(browser).toEqual(server);
  });

  it('posvátný háj u osy na svahu: objížďka kolem háje, žádný dub se nekácí', () => {
    const layer = packObstacles(GROVE, 20, 15);
    const p = planWagonRoad({ ...input(GENTLE), layer });
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.bypassed.length).toBeGreaterThanOrEqual(1);
    const grove = new Set(GROVE.map((o) => o.id));
    expect([...p.felled, ...p.cleared].some((id) => grove.has(id))).toBe(false);
    for (const o of GROVE) {
      expect(distanceToLine(p.profile, o)).toBeGreaterThan(WAGON_ROAD.flatHalfM);
    }
  });

  it('cesta bez problému: bez objížďky, osa staré cesty', () => {
    for (const l of [GENTLE, MID]) {
      const p = plan(l);
      expect(p.bypassed).toEqual([]);
      for (const q of p.profile) expect(q.x).toBe(0);
    }
  });
  it('společný rozpočet štítků: po vyčerpání se objížďka nehledá, plán skončí jako moc prudký', () => {
    const rules = WAGON_DETOUR as { totalLabels: number };
    const saved = rules.totalLabels;
    expect(planWagonRoad(input(RAMP))).toMatchObject({ ok: true });
    rules.totalLabels = 0;
    try {
      expect(planWagonRoad(input(RAMP))).toEqual({ ok: false, reason: WAGON_STEEP });
    } finally {
      rules.totalLabels = saved;
    }
  });

  it('posvátný les přes celou šířku: objížďka nevyjde, důvodem je strom (WAGON_SACRED)', () => {
    const wall: ObstaclePlacement[] = [];
    for (let k = 0; k < 120; k++) {
      wall.push({
        id: 1 + k,
        kind: 'tree',
        look: 'oak-1',
        x: -297.5 + k * 5,
        z: 0,
        rotation: 0,
        scale: 1,
      });
    }
    const layer = packObstacles(wall, 20, 15);
    expect(planWagonRoad({ ...input(GENTLE), layer })).toEqual({
      ok: false,
      reason: WAGON_SACRED,
    });
  });
});

describe('vozová cesta bez vlásenky (paths.md – Vozová cesta bez vlásenky)', () => {
  // stará cesta z jihu na sever, nahoře vlásenka (15 m široká) a zpátky na jih, pak na východ
  const HAIRPIN = [
    { x: 0, z: -180 },
    { x: 0, z: 30 },
    { x: 15, z: 30 },
    { x: 15, z: 0 },
    { x: 180, z: 0 },
  ];
  const gridOf = (l: Landscape): ReturnType<typeof wagonRoadGrid> =>
    wagonRoadGrid({
      village: { dwellings: [], fields: [] },
      terrain: pathTerrainOf(l, pathWindowFor(l, { minX: -60, minZ: -60, maxX: 90, maxZ: 90 })),
      layer: null,
      changes: NO_OBSTACLE_CHANGES,
    });

  it('vlásenka na rovině: plán ji odmítne a vede objížďkou mimo ni', () => {
    expect(wagonHairpinAt(gridOf(FLAT), HAIRPIN)).toBeGreaterThanOrEqual(0);
    const p = plan(FLAT, oldRoad(HAIRPIN));
    expect(p.lengthM).toBeLessThan(p.oldLengthM - 40);
    for (const q of p.profile) expect(q.z).toBeLessThan(15);
    expect(p.bypassed.length).toBeGreaterThan(0);
    expect(wagonHairpinAt(gridOf(FLAT), p.profile)).toBe(-1);
  });

  it('mírný oblouk vlásenkou není – vozová vede po staré cestě', () => {
    const bend = [
      { x: 0, z: -180 },
      { x: 0, z: -60 },
      { x: 30, z: 0 },
      { x: 90, z: 40 },
      { x: 180, z: 60 },
    ];
    expect(wagonHairpinAt(gridOf(FLAT), bend)).toBe(-1);
    const p = plan(FLAT, oldRoad(bend));
    expect(p.lengthM).toBeCloseTo(p.oldLengthM, 0);
    for (const q of p.profile) expect(distanceToLine(bend, q)).toBeLessThan(0.01);
  });

  it('serpentina do svahu vlásenkou není – tětiva je prudší než mez sklonu', () => {
    // ramena po vrstevnici, mezi nimi 15 m do svahu 15 % (2,25 m)
    const turn = [
      { x: 0, z: 0 },
      { x: 30, z: 0 },
      { x: 30, z: 15 },
      { x: 0, z: 15 },
    ];
    expect(wagonHairpinAt(gridOf(hill(0.15, 0, 30)), turn)).toBe(-1);
    expect(wagonHairpinAt(gridOf(FLAT), turn)).toBeGreaterThanOrEqual(0);
  });
  // ohrady po obou stranách a mezi rameny vlásenky (z = -180 až 30): vůz projede jen uličkami po
  // staré ose, tětiva přes ohrady nejde a objížďka mimo ně také ne
  const PENS: NonNullable<PathVillage['pens']>[number][] = [];
  for (let x = -52.5; x < 290; x += 15) {
    for (let z = -172.5; z < 100; z += 15) {
      PENS.push({
        id: PENS.length + 1,
        built: true,
        cell: { x: Math.round((x + 217.5) / 15), y: Math.round((z + 217.5) / 15) },
        x,
        z,
        size: 15,
      });
    }
  }

  it('tětiva přes překážku a bez objížďky: úprava po staré ose projde (návrh Clauda)', () => {
    const p = planWagonRoad({
      ...input(FLAT, oldRoad(HAIRPIN)),
      village: { dwellings: [], fields: [], pens: PENS },
    });
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.bypassed).toEqual([]);
      expect(p.lengthM).toBeCloseTo(p.oldLengthM, 0);
    }
  });

  it('tětiva přes překážku, ale s objížďkou: vlásenka se objede', () => {
    const p = plan(FLAT, oldRoad(HAIRPIN));
    expect(p.bypassed.length).toBeGreaterThan(0);
    expect(wagonHairpinAt(gridOf(FLAT), p.profile)).toBe(-1);
  });
});
