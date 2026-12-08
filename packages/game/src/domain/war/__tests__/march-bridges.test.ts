import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../calendar';
import { SURFACE_CODES, type Landscape, type StreamPoint } from '../../landscape';
import { yearWeather } from '../../village/disasters/weather';
import type { Bridge, Road, VillageState } from '../../village/types';
import { village } from '../../village/__tests__/kin-fixtures';
import {
  MARCH_BRIDGE,
  MARCH_FORD,
  MARCH_GRID_VERSION,
  MARCH_ROAD,
  mapFordsClosed,
  marchBridgesOf,
  marchCellAt,
  marchGrid,
  MarchGridMemo,
  type MarchGrid,
  type Pos,
} from '../march-grid';
import { marchPath, type MarchPath } from '../march';
import { WAR } from '../rules-war';

// Most a zatopené brody v mřížce pochodu (plán mostů – Úloha 17, Rozhodnutí plánu 14, 16, 18):
// vojsko přejde řeku po mostě, zatopeným brodem ne.

const SIZE = 128;

/** Rovná louka bez překážek s potokem `stream`. */
function flat(stream: StreamPoint[]): Landscape {
  const surface = new Uint8Array(SIZE * SIZE).fill(SURFACE_CODES.meadow);
  return {
    size: SIZE,
    cellSizeM: 15,
    heights: new Float32Array(SIZE * SIZE),
    surface,
    fertility: new Uint8Array(SIZE * SIZE),
    villageSite: { x: 64, y: 64 },
    stream,
    obstacleLayer: null,
  };
}

/** Potok od jihu k severu ve sloupci políček 64 (voda x ≈ 3–12 m); brod v řádcích 100–104. */
function northStream(): StreamPoint[] {
  const points: StreamPoint[] = [];
  for (let y = 0; y < SIZE; y++) {
    const shallow = y >= 100 && y <= 104;
    const half = shallow ? 0.12 : 0.3;
    points.push({ x: 64, y, halfWidthLeft: half, halfWidthRight: half, level: 0, shallow });
  }
  return points;
}

const land = flat(northStream());
const A: Pos = { x: -200, z: 0 };
const B: Pos = { x: 200, z: 0 };
/** Most napříč potokem v z = 0. */
const ENDS: [[number, number], [number, number]] = [
  [-6, 0],
  [21, 0],
];

/** Buňky, kterými trasa vede (vzorky po 0,25 m). */
function crossed(g: MarchGrid, p: MarchPath): number[] {
  const cells = new Set<number>();
  for (let k = 1; k < p.points.length; k++) {
    const a = p.points[k - 1]!;
    const b = p.points[k]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
    for (let s = 0; s <= n; s++) {
      cells.add(marchCellAt(g, { x: a.x + ((b.x - a.x) * s) / n, z: a.z + ((b.z - a.z) * s) / n }));
    }
  }
  return [...cells];
}
const flagged = (g: MarchGrid, p: MarchPath, flag: number): number =>
  crossed(g, p).filter((c) => (g.flags[c]! & flag) !== 0).length;

const bridge = (over: Partial<Bridge> = {}): Bridge => ({
  id: 1,
  kind: 'wood',
  ends: ENDS,
  builtDay: 10,
  ...over,
});
const withBridges = (bridges: Bridge[], roads: Road[] = []): VillageState => {
  const v = village([], []);
  v.bridges = bridges;
  if (roads.length > 0) v.roads = { roads } as unknown as VillageState['roads'];
  return v;
};

describe('most a brody v mřížce pochodu', () => {
  it('verze mřížky 3 – uložené úseky tažení se přeplánují', () => {
    expect(MARCH_GRID_VERSION).toBe(3);
  });

  it('bez mostu jde vojsko brodem; za povodně brod zavřený – cíl za potokem nedosažitelný', () => {
    const open = marchGrid(land, null, null);
    const path = marchPath(open, A, B)!;
    expect(flagged(open, path, MARCH_FORD)).toBeGreaterThan(0);
    expect(path.lengthM).toBeGreaterThan(1000);
    const flooded = marchGrid(land, null, null, { fordsClosed: true });
    const ford = marchCellAt(flooded, { x: 7.5, z: (102 - 64 + 0.5) * 15 });
    expect(flooded.flags[ford]! & MARCH_FORD).toBe(MARCH_FORD);
    expect(flooded.pace[ford]).toBe(0);
    expect(marchPath(flooded, A, B)).toBeNull();
  });

  it('po mostě přes potok rovně, i za povodně; tempo jako vozová cesta', () => {
    for (const fordsClosed of [false, true]) {
      const grid = marchGrid(land, null, null, { bridges: [{ ends: ENDS }], fordsClosed });
      const path = marchPath(grid, A, B)!;
      expect(path.lengthM).toBeLessThan(420);
      expect(flagged(grid, path, MARCH_BRIDGE)).toBeGreaterThan(0);
      const mid = marchCellAt(grid, { x: 7.5, z: 0 });
      expect(grid.flags[mid]! & (MARCH_BRIDGE | MARCH_ROAD)).toBe(MARCH_BRIDGE | MARCH_ROAD);
      expect(grid.pace[mid]).toBeCloseTo(1.7);
    }
  });

  it('most vsi platí od dokončení do zániku', () => {
    const v = withBridges([bridge({ goneDay: 50, gone: 'flood' })]);
    expect(marchBridgesOf(v, 9)).toHaveLength(0);
    expect(marchBridgesOf(v, 10)).toHaveLength(1);
    expect(marchBridgesOf(v, 50)).toHaveLength(0);
    const mid = (day: number): number => {
      const g = marchGrid(land, null, v, { day, fordsClosed: true });
      return g.flags[marchCellAt(g, { x: 7.5, z: 0 })]! & MARCH_BRIDGE;
    };
    expect(mid(20)).toBe(MARCH_BRIDGE);
    expect(mid(50)).toBe(0);
  });

  it('pevná cesta podle stupně – vyšlapaná 1,5, upravená a vozová 1,7', () => {
    const road = (id: number, z: number, grade: Road['grade']): Road =>
      ({
        id,
        points: [
          { x: -300, z },
          { x: -100, z },
        ],
        bornDay: 0,
        grade,
        traffic: [],
        spots: [],
      }) as unknown as Road;
    const v = withBridges(
      [],
      [road(1, -300, 'trodden'), road(2, -400, 'improved'), road(3, -500, 'wagon')],
    );
    const g = marchGrid(land, null, v, { day: 1 });
    const pace = (z: number): number => g.pace[marchCellAt(g, { x: -200, z })]!;
    expect(pace(-300)).toBeCloseTo(WAR.pace.road);
    expect(pace(-400)).toBeCloseTo(1.7);
    expect(pace(-500)).toBeCloseTo(1.7);
  });

  it('povodeň mapy – ves podle svého počasí, mapa bez vsi podle seedu mapy', () => {
    const seed = 7;
    let year = 501;
    while (!yearWeather(seed, year).flood) year++;
    const flood = yearWeather(seed, year).flood!;
    const day = dayIndexOf({ year, month: flood.month, day: flood.day });
    expect(mapFordsClosed({ weatherSeed: seed }, null, day)).toBe(true);
    expect(mapFordsClosed({ weatherSeed: seed }, null, day - 1)).toBe(false);
    expect(mapFordsClosed({ weatherSeed: null }, null, day)).toBe(false);
    const v = village([], []);
    expect(mapFordsClosed({ weatherSeed: seed }, v, day)).toBe(false);
    v.weatherSeed = seed;
    expect(mapFordsClosed({}, v, day)).toBe(true);
  });

  it('paměť mřížek drží mapu bez vsi zvlášť za povodně', () => {
    const memo = new MarchGridMemo();
    const dry = memo.gridOf(land, null, null, 5);
    const wet = memo.gridOf(land, null, null, 6, undefined, true);
    expect(wet).not.toBe(dry);
    expect(memo.gridOf(land, null, null, 9)).toBe(dry);
    expect(memo.gridOf(land, null, null, 9, undefined, true)).toBe(wet);
  });
});
