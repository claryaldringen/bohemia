import { describe, expect, it } from 'vitest';
import {
  DWELLING_PATH_BOX_M,
  encodeLegField,
  lastLegMap,
  lastLegOf,
  roadMask,
  walkWallsOf,
  type NetworkRoad,
  type PathTerrain,
  type WalkNetField,
} from '@bohemia/game';
import { WALK_PACE_MAX, legWalker } from '../path-router';
import { houseBox } from '../villager-plan';
import { straightRoute } from '../villager-plan-geometry';

// Postavy ve scéně po síti cest a posledním kusem (building-paths.md – pravidlo 7): server pošle
// směry posledních kusů po buňkách okna mřížky chodců, prohlížeč složí trasu – od dveří posledním
// kusem k síti, po grafu os k napojení cíle a posledním kusem obráceně k cíli.

/** Okno 60 × 40 buněk po 5 m (x 0–295, z 0–195). */
const W = 60;
const H = 40;
const CELL = 5;

/** Cesta po ose x ve výšce z = 100 přes celé okno. */
const ROAD_1: NetworkRoad = {
  id: 1,
  points: [
    { x: 0, z: 100 },
    { x: 295, z: 100 },
  ],
  grade: 'trodden',
};

/** Cesta oklikou: od konce cesty 1 (295, 100) na sever k z = 195 a na západ k x = 150. */
const ROAD_3: NetworkRoad = {
  id: 3,
  points: [
    { x: 295, z: 100 },
    { x: 295, z: 195 },
    { x: 150, z: 195 },
  ],
  grade: 'trodden',
};

type LegGrid = Parameters<typeof lastLegMap>[0];

function legGrid(blocked: (i: number, j: number) => boolean): LegGrid {
  const all = W * H;
  const base = new Float32Array(all).fill(1);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) if (blocked(i, j)) base[j * W + i] = Infinity;
  return {
    width: W,
    height: H,
    originX: 0,
    originZ: 0,
    cellM: CELL,
    base,
    flags: new Uint8Array(all),
    village: new Uint8Array(all),
    road: null,
    plain: null,
  };
}

/** Síť chůze pro scénu jako z pohledu vsi (`walkNetFieldOf`). */
function walkNet(
  roads: readonly NetworkRoad[],
  options: {
    blocked?: (i: number, j: number) => boolean;
    units?: Record<string, readonly number[]>;
    places?: WalkNetField['places'];
  } = {},
): WalkNetField {
  const grid = legGrid(options.blocked ?? (() => false));
  const map = lastLegMap(grid, roadMask(grid, roads)!);
  const entries: [string, number][] = [];
  for (const [key, cells] of Object.entries(options.units ?? {})) {
    const leg = lastLegOf(map, roads, cells);
    if (leg) entries.push([key, leg.from]);
  }
  return {
    key: 'w1',
    window: { width: W, height: H, originX: 0, originZ: 0, cellM: CELL },
    field: encodeLegField(map),
    entries,
    ...(options.places ? { places: options.places } : {}),
  };
}

/** Jde lomená čára buňkou, kde `blocked` (vzorky po 0,5 m)? */
function crosses(
  points: readonly (readonly [number, number])[],
  blocked: (x: number, z: number) => boolean,
): boolean {
  return points.slice(1).some(([qx, qz], k) => {
    const [px, pz] = points[k]!;
    const n = Math.max(1, Math.ceil(Math.hypot(qx - px, qz - pz) / 0.5));
    for (let s = 0; s <= n; s++) {
      if (blocked(px + ((qx - px) * s) / n, pz + ((qz - pz) * s) / n)) return true;
    }
    return false;
  });
}

describe('legWalker – postavy po síti cest a posledním kusem', () => {
  it('legWalker: dveře → síť → poslední kus', () => {
    // plot mezi cílem a cestou (buňky i 35–45, j 26) – poslední kus ho obejde
    const fence = (i: number, j: number): boolean => j === 26 && i >= 35 && i <= 45;
    const roads = [ROAD_1];
    const walker = legWalker(walkNet(roads, { blocked: fence }), roads, null);
    const door = { x: 20, z: 112 };
    const goal = { x: 200, z: 160 };
    const r = walker.route(door, goal)!;
    expect(r.points[0]).toEqual([20, 112]);
    expect(r.points[r.points.length - 1]).toEqual([200, 160]);
    // po cestě (z = 100) od napojení dveří k napojení cíle
    const onRoad = r.points.filter(([, z]) => Math.abs(z - 100) < 1e-9);
    expect(onRoad[0]![0]).toBeCloseTo(20, 6);
    expect(onRoad[onRoad.length - 1]![0]).toBeGreaterThan(165);
    expect(onRoad[onRoad.length - 1]![0]).toBeLessThan(235);
    // poslední kus plot obejde (střed buňky ± půl buňky)
    expect(crosses(r.points, (x, z) => fence(Math.round(x / CELL), Math.round(z / CELL)))).toBe(
      false,
    );
    // tempo: kusy mimo cestu 1, po cestě nejvýš WALK_PACE_MAX
    expect(r.pace).toHaveLength(r.points.length - 1);
    expect(r.pace[0]).toBe(1);
    expect(r.pace[r.pace.length - 1]).toBe(1);
    expect(Math.max(...r.pace)).toBe(WALK_PACE_MAX);
    // délka chůze pro rozvrh z téže trasy
    const span = r.points
      .slice(1)
      .reduce(
        (sum, [x, z], k) => sum + Math.hypot(x - r.points[k]![0], z - r.points[k]![1]) / r.pace[k]!,
        0,
      );
    expect(walker.walkLength!(door, goal)).toBeCloseTo(span, 6);
    // zpět obráceně po téže síti
    const back = walker.route(goal, door)!;
    expect(back.points[0]).toEqual([200, 160]);
    expect(back.points[back.points.length - 1]).toEqual([20, 112]);
  });

  it('cíl na poli přes vstupní buňku pole a dál přes pole', () => {
    // pole x 150–250, z 105–190 hned u cesty 1; za ním oklikou cesta 3 (napojená až na konci)
    const inField = (x: number, z: number): boolean => x >= 150 && x <= 250 && z >= 105 && z <= 190;
    const cells: number[] = [];
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) if (inField(i * CELL, j * CELL)) cells.push(j * W + i);
    }
    const roads = [ROAD_1, ROAD_3];
    const net = walkNet(roads, { units: { 'field:7': cells } });
    const entry = net.entries[0]![1];
    const entryAt: [number, number] = [(entry % W) * CELL, Math.floor(entry / W) * CELL];
    const door = { x: 20, z: 100 };
    const goal = { x: 240, z: 188 };
    // vlastní poslední kus dílu vede k cestě 3 (oklika po síti) – přes vstupní buňku pole kratší
    const unitAt = (p: { x: number; z: number }): string | null =>
      inField(p.x, p.z) ? 'field:7' : null;
    const viaEntry = legWalker(net, roads, null, unitAt).route(door, goal)!;
    expect(viaEntry.points).toContainEqual(entryAt);
    expect(viaEntry.points.every(([, z]) => z < 192)).toBe(true);
    expect(viaEntry.points[viaEntry.points.length - 1]).toEqual([240, 188]);
    // bez celku jen vlastním kusem – po okliku cestou 3
    const own = legWalker(net, roads, null).route(door, goal)!;
    expect(own.points.some(([, z]) => z === 195)).toBe(true);
  });

  it('bod mimo okno – po cestách a rovně', () => {
    const roads = [ROAD_1];
    const walker = legWalker(walkNet(roads), roads, null);
    const r = walker.route({ x: 20, z: 112 }, { x: 400, z: 110 })!;
    expect(r.points[r.points.length - 1]).toEqual([400, 110]);
    expect(r.points).toContainEqual([295, 100]);
    // bez sítě chůze (ves bez cesty, data ještě nedošla) taky po cestách a rovně
    expect(
      legWalker(null, roads, null).route({ x: 20, z: 112 }, { x: 400, z: 110 }),
    ).not.toBeNull();
    expect(legWalker(null, [], null).route({ x: 0, z: 0 }, { x: 50, z: 0 })).toBeNull();
  });

  it('krátký pohyb rovně; pochůzka k místu pro vodu a lesnímu místu', () => {
    const roads = [ROAD_1];
    const walker = legWalker(
      walkNet(roads, { places: { water: { x: 10, z: 30 }, forest: { x: 280, z: 190 } } }),
      roads,
      null,
    );
    // dva body daleko od cesty kousek od sebe – rovně, ne k cestě a zpět
    expect(walker.route({ x: 100, z: 170 }, { x: 120, z: 175 })).toBeNull();
    expect(walker.walkLength!({ x: 100, z: 170 }, { x: 120, z: 175 })).toBeCloseTo(
      Math.hypot(20, 5),
      6,
    );
    expect(walker.errand(1, 'water')).toEqual({ x: 10, z: 30 });
    expect(walker.errand(2, 'wood')).toEqual({ x: 280, z: 190 });
    expect(legWalker(null, roads, null).errand(1, 'water')).toBeNull();
  });
});

describe('obdélník domu pro pěšiny sedí s postavami ve scéně', () => {
  it('DWELLING_PATH_BOX_M = houseBox (dům se šíjí)', () => {
    for (const type of ['zemnice', 'polozemnice'] as const) {
      const scene = houseBox(type);
      const box = DWELLING_PATH_BOX_M[type];
      expect(box.minX).toBeCloseTo(scene.minX, 9);
      expect(box.maxX).toBeCloseTo(scene.maxX, 9);
      expect(box.minZ).toBeCloseTo(scene.minZ, 9);
      expect(box.maxZ).toBeCloseTo(scene.maxZ, 9);
    }
  });
});

describe('legWalker – stěnou opevnění jen branou (fortifications.md – Brány)', () => {
  it('rovně přes stěnu objížďkou přes bránu (gates, straightRoute)', () => {
    // stěna x ∈ [49; 51] přes z ∈ [−30; 30] s otvorem brány z ∈ [8; 12]
    const walls = walkWallsOf([
      {
        walls: [
          [
            [49, -30],
            [51, -30],
            [51, 8],
            [49, 8],
          ],
          [
            [49, 12],
            [51, 12],
            [51, 30],
            [49, 30],
          ],
        ],
        gates: [
          [
            [49, 8],
            [51, 8],
            [51, 12],
            [49, 12],
          ],
        ],
      },
    ])!;
    const paths = legWalker(null, [], () => ({ terrain: {} as PathTerrain, walls }));
    const a = { x: 30, z: -10 };
    const b = { x: 70, z: -10 };
    /** Jde lomená čára stěnou (vzorky po 5 cm v pásu x ∈ (49; 51) mimo otvor z ∈ [8; 12])? */
    const hitsWall = (pts: readonly (readonly [number, number])[]): boolean =>
      pts.slice(1).some(([qx, qz], i) => {
        const [px, pz] = pts[i]!;
        const n = Math.ceil(Math.hypot(qx - px, qz - pz) / 0.05);
        for (let k = 0; k <= n; k++) {
          const x = px + ((qx - px) * k) / n;
          const z = pz + ((qz - pz) * k) / n;
          if (x > 49.01 && x < 50.99 && z > -30 && z < 30 && (z < 7.99 || z > 12.01)) return true;
        }
        return false;
      });
    const via = paths.gates!(a, b);
    expect(via.length).toBeGreaterThan(0);
    expect(hitsWall([[a.x, a.z], ...via.map((p) => [p.x, p.z] as const), [b.x, b.z]])).toBe(false);
    expect(paths.gates!(a, { x: 40, z: 20 })).toEqual([]);
    const ctx = {
      houses: [],
      graves: [],
      ground: { walkable: () => true, tree: () => null, treesIn: () => [] },
      paths,
    };
    const r = straightRoute(ctx, a, b)!;
    expect(r.points[0]).toEqual([30, -10]);
    expect(r.points[r.points.length - 1]).toEqual([70, -10]);
    expect(r.points.length).toBeGreaterThan(2);
    expect(hitsWall(r.points)).toBe(false);
    expect(
      hitsWall([
        [30, -10],
        [70, -10],
      ]),
    ).toBe(true);
  });
});
