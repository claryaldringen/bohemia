import { describe, expect, it } from 'vitest';
import { SURFACE_CODES, type Landscape, type StreamPoint } from '../../landscape';
import type { Bridge } from '../../village/types';
import type { GridCell } from '../../village/people/world-grid';
import { bridgeValue, routeCrossesBridge, type BridgeValueInput } from '../bridge-value';
import type { MarchPath } from '../march';
import {
  bridgeCells,
  MARCH_BRIDGE,
  MARCH_FORD,
  MARCH_FOREST,
  MARCH_ROAD,
  MARCH_WATER,
  marchGrid,
  type MarchGrid,
  type Pos,
} from '../march-grid';

// Hodnota mostu (plán 2026-12-10-bridge-defence – Úloha 2; groups.md, řádek 37 – Martin 8. 12. 2026:
// „No v boji má most hodnotu podle toho, jestli se očekává, že po něm přijdou posily nebo je
// důležitý pro útěk“): vede přes most cesta útěku vsi nebo cesta, po které přijdou posily?

const W = 80;
const H = 80;
const CELL = 5;

/** Středy buněk: buňka (i, j) má střed (5 i, 5 j). */
const at = (i: number, j: number): Pos => ({ x: i * CELL, z: j * CELL });

/** Konce mostu přes řeku v řádku `row` – první suchá buňka obou břehů (sloupce 39 a 43). */
const endsAt = (row: number): Bridge['ends'] => [
  [39 * CELL, row * CELL],
  [43 * CELL, row * CELL],
];

interface MapSpec {
  /** Řádek mostu; chybí – most na mapě není. */
  bridgeRow?: number;
  /** Řádky brodu přes řeku. */
  fordRows?: readonly number[];
  /** Neprůchodný hustý les. */
  forest?: (i: number, j: number) => boolean;
  /** Neprůchodná voda navíc mimo řeku. */
  wet?: (i: number, j: number) => boolean;
}

/**
 * Louka 80 × 80 buněk po 5 m: řeka od jihu k severu ve sloupcích 40–42 (x 200–210 m), bez brodu;
 * ves na západním břehu. Most v řádku `bridgeRow` – pás mostovky jako v mřížce pochodu
 * (`bridgeCells`, tempo vozové cesty).
 */
function mapOf(spec: MapSpec = {}): MarchGrid {
  const pace = new Float32Array(W * H).fill(1);
  const flags = new Uint16Array(W * H);
  const fords = new Set(spec.fordRows ?? []);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const c = j * W + i;
      if (i >= 40 && i <= 42) {
        if (fords.has(j)) flags[c] = MARCH_FORD;
        else {
          pace[c] = 0;
          flags[c] = MARCH_WATER;
        }
      } else if (spec.forest?.(i, j) === true) {
        pace[c] = 0;
        flags[c] = MARCH_FOREST;
      } else if (spec.wet?.(i, j) === true) {
        pace[c] = 0;
        flags[c] = MARCH_WATER;
      }
    }
  }
  const grid: MarchGrid = { width: W, height: H, originX: 0, originZ: 0, cellM: CELL, pace, flags };
  if (spec.bridgeRow !== undefined) {
    bridgeCells(grid, endsAt(spec.bridgeRow), (c) => {
      pace[c] = 1.7;
      flags[c] = MARCH_ROAD | MARCH_BRIDGE;
    });
  }
  return grid;
}

/** Les za řekou (východní břeh) a na našem břehu (západní). */
const forestEast = (i: number, j: number): boolean => i >= 60 && i <= 70 && j >= 30 && j <= 50;
const forestWest = (i: number, j: number): boolean => i >= 5 && i <= 10 && j >= 30 && j <= 50;

const CELL_OF_VILLAGE: GridCell = { x: 3, y: -2 };
const EAST: GridCell = { x: 4, y: -2 };
const WEST: GridCell = { x: 2, y: -2 };
const GATE = at(20, 40);

function input(grid: MarchGrid, over: Partial<BridgeValueInput> = {}): BridgeValueInput {
  return {
    grid,
    ends: endsAt(40),
    cell: CELL_OF_VILLAGE,
    gate: GATE,
    hillfortToward: null,
    ownRefuge: false,
    reinforcements: [],
    ...over,
  };
}

const path = (...points: Pos[]): MarchPath => ({ points, cells: [], meadowM: [], lengthM: 0 });

describe('routeCrossesBridge', () => {
  const grid = mapOf({ bridgeRow: 40 });
  const ends = endsAt(40);

  it('trasa po mostovce přes řeku vede přes most', () => {
    expect(routeCrossesBridge(grid, path(at(20, 40), at(60, 40)), ends)).toBe(true);
    // i když přijde k mostu šikmo a odejde šikmo
    expect(
      routeCrossesBridge(grid, path(at(30, 30), at(39, 40), at(43, 40), at(55, 52)), ends),
    ).toBe(true);
  });

  it('trasa podél břehu přes most nevede – ani když jde kolem konce mostu', () => {
    expect(routeCrossesBridge(grid, path(at(38, 10), at(38, 70)), ends)).toBe(false);
    // konec mostu leží na suchém břehu a patří k pásu mostovky – cesta kolem něj řeku nepřekročí
    expect(routeCrossesBridge(grid, path(at(39, 10), at(39, 70)), ends)).toBe(false);
  });

  it('trasa šikmo přesně rohem buňky uprostřed mostu – obě buňky u rohu (supercover)', () => {
    // střed mostu je buňka (41, 40); úsečka (40, 41) → (41, 42) prochází přesně rohem buňky (41, 41)
    expect(
      routeCrossesBridge(grid, path({ x: 197.5, z: 202.5 }, { x: 207.5, z: 212.5 }), [
        [195, 205],
        [215, 205],
      ]),
    ).toBe(true);
  });
});

describe('bridgeValue – útěk', () => {
  it('jediný hustý les je za řekou a brod není → most má hodnotu útěku', () => {
    const value = bridgeValue(input(mapOf({ bridgeRow: 40, forest: forestEast })));
    expect(value).toEqual({ escape: true, reinforcements: false });
  });

  it('hustý les na našem břehu je blíž → útěk přes most nevede', () => {
    const grid = mapOf({ bridgeRow: 40, forest: (i, j) => forestEast(i, j) || forestWest(i, j) });
    expect(bridgeValue(input(grid)).escape).toBe(false);
  });

  it('brod je na cestě k lesu, most daleko → útěk vede brodem, ne přes most', () => {
    const grid = mapOf({ bridgeRow: 10, fordRows: [39, 40, 41], forest: forestEast });
    expect(bridgeValue(input(grid, { ends: endsAt(10) })).escape).toBe(false);
    // tentýž most bez brodu – jediná cesta k lesu vede přes něj
    const only = mapOf({ bridgeRow: 10, forest: forestEast });
    expect(bridgeValue(input(only, { ends: endsAt(10) })).escape).toBe(true);
  });

  it('hradiště za řekou → hodnota útěku; hradiště na našem břehu ne', () => {
    const grid = mapOf({ bridgeRow: 40 });
    expect(bridgeValue(input(grid, { hillfortToward: EAST })).escape).toBe(true);
    expect(bridgeValue(input(grid, { hillfortToward: WEST })).escape).toBe(false);
    // úhlopříčně za řekou – do rohu mapy přes most
    expect(bridgeValue(input(grid, { hillfortToward: { x: 4, y: -1 } })).escape).toBe(true);
  });

  it('ves s vlastním útočištěm neutíká – most hodnotu útěku nemá', () => {
    const grid = mapOf({ bridgeRow: 40, forest: forestEast });
    const value = bridgeValue(input(grid, { hillfortToward: EAST, ownRefuge: true }));
    expect(value.escape).toBe(false);
  });

  it('nedosažitelný cíl – hradiště za neprůchodnou vodou, les žádný → bez hodnoty', () => {
    const grid = mapOf({ bridgeRow: 40, wet: (i) => i >= 70 });
    expect(bridgeValue(input(grid, { hillfortToward: EAST })).escape).toBe(false);
  });
});

describe('bridgeValue – posily', () => {
  const grid = mapOf({ bridgeRow: 40 });

  it('posily ze sousedního políčka za řekou přijdou po mostě; z našeho břehu ne', () => {
    expect(bridgeValue(input(grid, { reinforcements: [{ cell: EAST }] }))).toEqual({
      escape: false,
      reinforcements: true,
    });
    expect(bridgeValue(input(grid, { reinforcements: [{ cell: WEST }] })).reinforcements).toBe(
      false,
    );
    expect(bridgeValue(input(grid)).reinforcements).toBe(false);
    // stačí jedny posily, které přijdou po mostě – i z políčka dál na východ (trasa po světě
    // vede napřed na východ)
    const both = [{ cell: WEST }, { cell: { x: 9, y: -2 } }];
    expect(bridgeValue(input(grid, { reinforcements: both })).reinforcements).toBe(true);
  });

  it('skupina posil už na mapě vsi – trasa od jejího místa k brance', () => {
    const beyond = [{ cell: CELL_OF_VILLAGE, pos: at(65, 45) }];
    expect(bridgeValue(input(grid, { reinforcements: beyond })).reinforcements).toBe(true);
    const near = [{ cell: CELL_OF_VILLAGE, pos: at(25, 70) }];
    expect(bridgeValue(input(grid, { reinforcements: near })).reinforcements).toBe(false);
    // políčko vsi bez místa – odkud by přišli, nevíme
    expect(
      bridgeValue(input(grid, { reinforcements: [{ cell: CELL_OF_VILLAGE }] })).reinforcements,
    ).toBe(false);
  });
});

describe('bridgeValue – ves bez dvorce', () => {
  it('bez branky dvorce most hodnotu nemá', () => {
    const grid = mapOf({ bridgeRow: 40, forest: forestEast });
    const value = bridgeValue(
      input(grid, { gate: null, hillfortToward: EAST, reinforcements: [{ cell: EAST }] }),
    );
    expect(value).toEqual({ escape: false, reinforcements: false });
  });
});

// Mřížka pochodu z krajiny (jako `march-bridges.test.ts`): potok bez brodu, most v z = 0.
describe('bridgeValue v mřížce pochodu krajiny', () => {
  const SIZE = 128;
  const stream: StreamPoint[] = [];
  for (let y = 0; y < SIZE; y++) {
    stream.push({ x: 64, y, halfWidthLeft: 0.3, halfWidthRight: 0.3, level: 0, shallow: false });
  }
  const land: Landscape = {
    size: SIZE,
    cellSizeM: 15,
    heights: new Float32Array(SIZE * SIZE),
    surface: new Uint8Array(SIZE * SIZE).fill(SURFACE_CODES.meadow),
    fertility: new Uint8Array(SIZE * SIZE),
    villageSite: { x: 64, y: 64 },
    stream,
    obstacleLayer: null,
  };
  const ends: Bridge['ends'] = [
    [-6, 0],
    [21, 0],
  ];

  it('hradiště za potokem – útěk vede přes most; před potokem ne', () => {
    const grid = marchGrid(land, null, null, { bridges: [{ ends }] });
    const base = { grid, ends, gate: { x: -200, z: 0 } };
    expect(bridgeValue(input(grid, { ...base, hillfortToward: EAST })).escape).toBe(true);
    expect(bridgeValue(input(grid, { ...base, hillfortToward: WEST })).escape).toBe(false);
    // trasa podél západního břehu na sever – 1 m od konce mostu, pásem mostovky na břehu
    const north = { x: 3, y: -1 };
    const bank = { ...base, gate: { x: -7, z: -150 } };
    expect(bridgeValue(input(grid, { ...bank, hillfortToward: north })).escape).toBe(false);
  });
});
