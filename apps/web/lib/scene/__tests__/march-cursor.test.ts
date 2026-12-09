import { describe, expect, it } from 'vitest';
import {
  MARCH_BRIDGE,
  MARCH_FORD,
  MARCH_FOREST,
  SURFACE_CODES,
  marchCellAt,
  generateLandscape,
  marchCellCenter,
  obstaclesOf,
  type ClearedForest,
  type Landscape,
  type MarchGrid,
} from '@bohemia/game';
import type { SceneRoad } from '../../village-view';
import {
  browserMarchGrid,
  cursorBlocked,
  cursorRoads,
  cursorWater,
  edgeReachable,
  marchCursor,
  roadsKey,
  waterKey,
} from '../march-cursor';

// Kurzor nad místem, kam skupina nedojde (march-cursor.ts): dosažitelnost z oblastí mřížky pochodu.

/** Mapa 200 × 200 m, buňka 2,5 m; sloupce `walls` jsou hustý les (pace 0). */
function gridWith(walls: readonly number[]): MarchGrid {
  const width = 80;
  const pace = new Float32Array(width * width).fill(1);
  const flags = new Uint16Array(width * width);
  for (let j = 0; j < width; j++) {
    for (const i of walls) {
      pace[j * width + i] = 0;
      flags[j * width + i] = MARCH_FOREST;
    }
  }
  return { width, height: width, originX: -100, originZ: -100, cellM: 2.5, pace, flags };
}

describe('cursorBlocked', () => {
  const grid = gridWith([40, 41]);
  const from = { x: -50, z: 0 };

  it('hustý les a oblast za ním jsou nedosažitelné, louka ve stejné oblasti ne', () => {
    expect(cursorBlocked(grid, from, { x: 0, z: 0 }, 1920)).toBe(true);
    expect(cursorBlocked(grid, from, { x: 50, z: 0 }, 1920)).toBe(true);
    expect(cursorBlocked(grid, from, { x: -20, z: 10 }, 1920)).toBe(false);
  });

  it('okraj mapy: přechod jen k okraji ve stejné oblasti', () => {
    expect(edgeReachable(grid, from, 'W')).toBe(true);
    expect(edgeReachable(grid, from, 'E')).toBe(false);
    expect(cursorBlocked(grid, from, { x: 950, z: 0 }, 1920)).toBe(true);
    expect(cursorBlocked(grid, from, { x: -950, z: 0 }, 1920)).toBe(false);
    // roh mapy: úhlopříčný soused dvěma kolmými kroky – rozhoduje okraj prvního kroku trasy
    // (`firstRouteStep`: NE → N, SE → E), ne rohová buňka za lesem (oprava Úlohy 5)
    expect(edgeReachable(grid, from, 'NE')).toBe(true);
    expect(edgeReachable(grid, from, 'SE')).toBe(false);
  });

  it('skupina stojící v hustém lese unikne a dojde, kam dojde okolí', () => {
    expect(cursorBlocked(grid, { x: 0, z: 0 }, { x: -20, z: 10 }, 1920)).toBe(false);
  });
});

describe('browserMarchGrid', () => {
  it('bez vymýceného lesa i s ním je mřížka krajiny stejně velká a deterministická', () => {
    const l = generateLandscape(42);
    const layer = obstaclesOf(l);
    const a = browserMarchGrid(l, layer, null, []);
    const b = browserMarchGrid(l, layer, null, []);
    expect(Array.from(a.flags.subarray(0, 2000))).toEqual(Array.from(b.flags.subarray(0, 2000)));
    expect(a.width).toBeGreaterThan(100);
  });

  it('paseka vsi otevře hustý les, jinde zůstává neprůchodný', () => {
    const l = generateLandscape(42);
    const layer = obstaclesOf(l);
    const plain = browserMarchGrid(l, layer, null, []);
    const dense = Array.from(plain.flags).findIndex((f) => f === MARCH_FOREST);
    expect(dense).toBeGreaterThanOrEqual(0);
    const at = marchCellCenter(plain, dense);
    const half = (l.size * l.cellSizeM) / 2;
    const tile =
      Math.floor((at.z + half) / l.cellSizeM) * l.size + Math.floor((at.x + half) / l.cellSizeM);
    const clearing: ClearedForest = {
      size: l.size,
      cellSizeM: l.cellSizeM,
      share: new Float32Array(l.size * l.size),
      mask: new Uint8Array(l.size * l.size),
      tiles: [tile],
      areas: [],
    };
    const opened = browserMarchGrid(l, layer, clearing, []);
    expect(plain.pace[dense]).toBe(0);
    expect(opened.pace[dense]).toBe(1);
    expect(opened.flags[dense]).toBe(0);
    const stillDense = Array.from(opened.flags).filter((f) => f === MARCH_FOREST).length;
    expect(stillDense).toBeGreaterThan(0);
  });
});

/** Rovná krajina 1 920 m celá lesem – hustý les až k okrajům. */
function forestEverywhere(): Landscape {
  const size = 128;
  return {
    size,
    cellSizeM: 15,
    heights: new Float32Array(size * size),
    surface: new Uint8Array(size * size).fill(SURFACE_CODES.forest),
    fertility: new Uint8Array(size * size),
    villageSite: { x: 64, y: 64 },
    stream: [],
    obstacleLayer: null,
  };
}

describe('cursorRoads – kusy hotových stezek ke kraji', () => {
  // hotová stezka končí 25 m před západním krajem (pás u kraje, trade.md – Pokračování na sousední
  // mapě); server ji kusem ke kraji otevře (`marchGrid` – `edgePieces`), prohlížeč ze scény vsi
  const road = {
    id: 1,
    points: [
      { x: -600, z: 0 },
      { x: -935, z: 0 },
    ],
    grade: 'improved',
    swath: true,
  } as SceneRoad;
  const from = { x: -700, z: 0 };

  it('stezka hustým lesem do pásu u kraje – okraj dosažitelný', () => {
    const l = forestEverywhere();
    const closed = browserMarchGrid(l, null, null, cursorRoads({ roads: [road] }));
    expect(edgeReachable(closed, from, 'W')).toBe(false);
    const village = {
      roads: [road],
      trailEdgePieces: [
        [
          { x: -935, z: 0 },
          { x: -960, z: 0 },
        ],
      ],
    };
    const open = browserMarchGrid(l, null, null, cursorRoads(village));
    expect(edgeReachable(open, from, 'W')).toBe(true);
    expect(cursorBlocked(open, from, { x: -955, z: 0 }, 1920)).toBe(false);
    // jinam hustým lesem dál ne
    expect(cursorBlocked(open, from, { x: -700, z: 100 }, 1920)).toBe(true);
  });

  it('klíč os z obsahu – nové pole se stejnými body dá týž klíč', () => {
    const a = cursorRoads({ roads: [road] });
    const b = cursorRoads({ roads: [{ ...road, points: road.points.map((p) => ({ ...p })) }] });
    expect(roadsKey(a)).toBe(roadsKey(b));
    expect(roadsKey(a)).not.toBe(roadsKey(cursorRoads(null)));
  });
});

describe('most a povodeň v mřížce kurzoru (plán mostů – Úloha 17)', () => {
  const ends: [[number, number], [number, number]] = [
    [0, 0],
    [20, 0],
  ];
  const bridge = { id: 1, kind: 'wood' as const, ends, built: true, progress: 1 };

  it('stojí jen hotový nebo bouraný most, ne rozestavěný ani zaniklý; povodeň ze scény', () => {
    const water = cursorWater({
      bridges: [
        bridge,
        { ...bridge, id: 2, built: false, progress: 0.4 },
        { ...bridge, id: 3, gone: 'burned' },
        { ...bridge, id: 4, built: false, progress: 0.5, demolition: 0.5 },
      ],
      fordsClosed: true,
    });
    expect(water.bridges).toHaveLength(2);
    expect(water.fordsClosed).toBe(true);
    expect(cursorWater(null)).toEqual({ bridges: [], fordsClosed: false });
    expect(waterKey(water)).not.toBe(waterKey({ ...water, fordsClosed: false }));
    expect(waterKey(water)).not.toBe(waterKey(cursorWater(null)));
  });

  it('zatopený brod je zákaz, most převede', () => {
    const landscape = generateLandscape(1);
    const open = browserMarchGrid(landscape, null, null, []);
    const ford = open.flags.findIndex((f) => (f & MARCH_FORD) !== 0);
    expect(ford).toBeGreaterThanOrEqual(0);
    expect(open.pace[ford]).toBeGreaterThan(0);
    const flooded = browserMarchGrid(landscape, null, null, [], {
      bridges: [{ ends }],
      fordsClosed: true,
    });
    expect(flooded.pace[ford]).toBe(0);
    const mid = marchCellAt(flooded, { x: 10, z: 0 });
    expect(flooded.flags[mid]! & MARCH_BRIDGE).toBe(MARCH_BRIDGE);
    expect(flooded.pace[mid]).toBeGreaterThan(0);
  });
});

describe('marchCursor – Vejít do hustého lesa (Úloha 11 plánu 2026-12-08-captives-forest-herds)', () => {
  it('nad hustým lesem s vybranými lidmi Vejít, bez lidí zákaz jako dřív', () => {
    const grid = gridWith([30, 31, 32]);
    const from = { x: 50, z: 0 };
    expect(marchCursor(grid, from, { x: -22, z: 0 }, 200, true)).toBe('enter');
    expect(marchCursor(grid, from, { x: -22, z: 0 }, 200, false)).toBe('blocked');
  });

  it('les, ke kterému nevedou dosažitelné dveře, je zákaz; louka bez zákazu', () => {
    // lesy ve sloupcích 30–32, 50–52 a 70–72; skupina stojí mezi prvními dvěma – ke třetímu
    // (za druhým) nedojde
    const grid = gridWith([30, 31, 32, 50, 51, 52, 70, 71, 72]);
    const from = { x: 0, z: 0 };
    expect(marchCursor(grid, from, { x: -22, z: 0 }, 200, true)).toBe('enter');
    expect(marchCursor(grid, from, { x: 28, z: 0 }, 200, true)).toBe('enter');
    expect(marchCursor(grid, from, { x: 77, z: 0 }, 200, true)).toBe('blocked');
    expect(marchCursor(grid, from, { x: 10, z: 0 }, 200, true)).toBeNull();
    expect(marchCursor(grid, from, { x: 60, z: 0 }, 200, true)).toBe('blocked');
  });
});
