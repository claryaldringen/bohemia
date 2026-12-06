import { describe, expect, it } from 'vitest';
import { CLIMB_SLOPE } from '../../../landscape';
import { pathLandscape, pathTestTerrain } from '../../__tests__/paths-fixtures';
import {
  LEG_NETWORK,
  LEG_UNREACHABLE,
  decodeLegField,
  encodeLegField,
  legCells,
  lastLegMap,
  lastLegOf,
  type LastLegMap,
  type NetworkRoad,
} from '../last-legs';
import type { PathVillage } from '../network';
import { type Grid, roadMask, villageGrid } from '../network-grid';
import { NEIGHBOURS_8 } from '../network-search';

// Mapa posledních kusů (building-paths.md – Chůze po síti, pravidla 6 a 7): jedna Dijkstra po
// mřížce chodců ze všech buněk sítě najednou – každá buňka zná cenu posledního kusu, směr k síti
// a buňku sítě, kam dojde.

/** Mřížka 30 × 30 po metru, cena 1 všude. */
function grid(): Grid {
  const all = 30 * 30;
  return {
    width: 30,
    height: 30,
    originX: 0,
    originZ: 0,
    cellM: 1,
    base: new Float32Array(all).fill(1),
    flags: new Uint8Array(all),
    village: new Uint8Array(all),
    road: null,
    plain: null,
  };
}

const at = (i: number, j: number): number => j * 30 + i;

/** Cesta sítě ve sloupci 5 (id 1). */
const COLUMN_5: NetworkRoad = {
  id: 1,
  points: [
    { x: 5, z: 0 },
    { x: 5, z: 29 },
  ],
  grade: 'trodden',
};

function network(g: Grid, roads: readonly NetworkRoad[]): Uint8Array {
  return roadMask(g, roads) ?? new Uint8Array(g.width * g.height);
}

/** Kroky posledního kusu jsou sousední buňky, úhlopříčně jen kolem průchodných rohů. */
function walkable(map: LastLegMap, cells: readonly number[]): boolean {
  const g = map.grid;
  return cells.every((c, k) => {
    if (g.base[c] === Infinity) return false;
    if (k === 0) return true;
    const p = cells[k - 1]!;
    const di = (c % g.width) - (p % g.width);
    const dj = Math.floor(c / g.width) - Math.floor(p / g.width);
    if (Math.abs(di) > 1 || Math.abs(dj) > 1) return false;
    if (di === 0 || dj === 0) return true;
    return g.base[p + di] !== Infinity && g.base[p + dj * g.width] !== Infinity;
  });
}

describe('lastLegMap a lastLegOf – poslední kus k síti', () => {
  it('poslední kus obejde plot a vodu bez brodu', () => {
    const g = grid();
    // plot ve sloupci 10 s mezerou až dole (řádky 25–29), pod ním vlevo voda bez brodu
    for (let j = 0; j < 25; j++) g.base[at(10, j)] = Infinity;
    for (let i = 6; i <= 9; i++) for (let j = 26; j < 30; j++) g.base[at(i, j)] = Infinity;
    const map = lastLegMap(g, network(g, [COLUMN_5]));
    const leg = lastLegOf(map, [COLUMN_5], [at(15, 15)])!;
    expect(leg.from).toBe(at(15, 15));
    expect(leg.cells[0]).toBe(at(15, 15));
    expect(map.toward[leg.cells[leg.cells.length - 1]!]).toBe(LEG_NETWORK);
    expect(walkable(map, leg.cells)).toBe(true);
    // mezerou v plotu, ne vodou
    expect(leg.cells).toContain(at(10, 25));
    expect(leg.costM).toBeGreaterThan(10);
    expect(leg.costM).toBe(map.cost[at(15, 15)]);
    expect(leg.attach.roadId).toBe(1);
    expect(leg.attach.x).toBe(5);
    expect(leg.attach.z).toBe(Math.floor(leg.cells[leg.cells.length - 1]! / 30));
  });

  it('svah nad 0,30 je neprůchodný', () => {
    // plošina (svět x ≥ 15) nad pásem svahu `s` (svět x 0–15), dole rovina se sítí
    const village: PathVillage = { dwellings: [], fields: [] };
    const walkGrid = (s: number): Grid =>
      villageGrid(
        {
          village,
          terrain: pathTestTerrain(
            pathLandscape((x) => (x <= 10 ? 0 : x >= 11 ? 15 * s : (x - 10) * 15 * s)),
          ),
        },
        [],
      );
    const road: NetworkRoad = {
      id: 1,
      points: [
        { x: -60, z: -100 },
        { x: -60, z: 60 },
      ],
      grade: 'trodden',
    };
    const cell = (g: Grid, x: number, z: number): number =>
      Math.round((z - g.originZ) / g.cellM) * g.width + Math.round((x - g.originX) / g.cellM);
    const steep = walkGrid(CLIMB_SLOPE + 0.05);
    const blocked = lastLegMap(steep, network(steep, [road]));
    expect(blocked.toward[cell(steep, 60, 0)]).toBe(LEG_UNREACHABLE);
    expect(lastLegOf(blocked, [road], [cell(steep, 60, 0)])).toBeNull();
    // pod mezí se do svahu vyjde
    const gentle = walkGrid(CLIMB_SLOPE - 0.05);
    const open = lastLegMap(gentle, network(gentle, [road]));
    const leg = lastLegOf(open, [road], [cell(gentle, 60, 0)])!;
    expect(leg.attach.x).toBe(-60);
    expect(walkable(open, leg.cells)).toBe(true);
  });

  it('pole jako celek – napojení u nejbližšího okraje, stejné pro všechny buňky pole', () => {
    const g = grid();
    const field: number[] = [];
    for (let j = 10; j <= 14; j++) for (let i = 15; i <= 20; i++) field.push(at(i, j));
    const map = lastLegMap(g, network(g, [COLUMN_5]));
    const leg = lastLegOf(map, [COLUMN_5], field)!;
    // okraj pole u sítě (sloupec 15), z remízy řádků 10–14 nejnižší index
    expect(leg.from).toBe(at(15, 10));
    expect(leg.costM).toBe(10);
    expect(leg.cells).toHaveLength(11);
    expect(leg.attach).toEqual({ roadId: 1, along: 10, x: 5, z: 10 });
    // pořadí buněk cíle nehraje roli
    expect(lastLegOf(map, [COLUMN_5], [...field].reverse())).toEqual(leg);
  });

  it('remíza – nižší index', () => {
    const g = grid();
    const right: NetworkRoad = {
      id: 2,
      points: [
        { x: 25, z: 0 },
        { x: 25, z: 29 },
      ],
      grade: 'trodden',
    };
    const map = lastLegMap(g, network(g, [COLUMN_5, right]));
    // uprostřed mezi cestami: ze stejně drahých předchůdců nižší index – k síti vlevo
    expect(map.toward[at(15, 10)]).toBe(
      NEIGHBOURS_8.findIndex(([di, dj]) => di === -1 && dj === 0),
    );
    expect(map.attach[at(15, 10)]).toBe(at(5, 10));
    // stejně drahé buňky cíle – nižší index
    const leg = lastLegOf(map, [COLUMN_5, right], [at(20, 3), at(10, 3)])!;
    expect(leg.from).toBe(at(10, 3));
    expect(leg.attach.x).toBe(5);
  });

  it('nedosažitelný cíl → null; bez sítě všechno −2', () => {
    const g = grid();
    for (let k = 12; k <= 18; k++) {
      g.base[at(k, 12)] = Infinity;
      g.base[at(k, 18)] = Infinity;
      g.base[at(12, k)] = Infinity;
      g.base[at(18, k)] = Infinity;
    }
    const map = lastLegMap(g, network(g, [COLUMN_5]));
    expect(lastLegOf(map, [COLUMN_5], [at(15, 15)])).toBeNull();
    expect(map.cost[at(15, 15)]).toBe(Infinity);
    expect(map.attach[at(15, 15)]).toBe(-1);
    const none = lastLegMap(g, new Uint8Array(30 * 30));
    expect(none.toward.every((t) => t === LEG_UNREACHABLE)).toBe(true);
    expect(lastLegOf(none, [COLUMN_5], [at(20, 20)])).toBeNull();
  });

  it('výsledek nezávisí na pořadí cest v seznamu', () => {
    const g = grid();
    // dvě cesty se potkávají v (5, 15) – napojení tam je stejně blízko obou, vyhraje nižší id
    const north: NetworkRoad = {
      id: 7,
      points: [
        { x: 5, z: 0 },
        { x: 5, z: 15 },
      ],
      grade: 'trodden',
    };
    const south: NetworkRoad = {
      id: 3,
      points: [
        { x: 5, z: 15 },
        { x: 5, z: 29 },
      ],
      grade: 'improved',
    };
    const legOf = (roads: readonly NetworkRoad[]): ReturnType<typeof lastLegOf> =>
      lastLegOf(lastLegMap(grid(), network(g, roads)), roads, [at(15, 15)]);
    const leg = legOf([north, south])!;
    expect(leg.attach).toEqual({ roadId: 3, along: 0, x: 5, z: 15 });
    expect(legOf([south, north])).toEqual(leg);
    // opuštěná cesta (pod stavbou) do napojení nepatří
    const abandoned: NetworkRoad = { ...south, id: 1, abandoned: true };
    expect(
      lastLegOf(lastLegMap(g, network(g, [north])), [north, abandoned], [at(15, 15)])!.attach,
    ).toEqual({ roadId: 7, along: 15, x: 5, z: 15 });
  });
});

describe('encodeLegField a decodeLegField – směry posledních kusů pro scénu', () => {
  it('kódování směrů – dekódování týž výsledek', () => {
    const g = grid();
    // plot s mezerou a voda bez brodu – všechny druhy buněk (směry, síť, nedosažitelné)
    for (let j = 0; j < 25; j++) g.base[at(10, j)] = Infinity;
    for (let i = 20; i < 30; i++) for (let j = 0; j < 30; j++) g.base[at(i, j)] = Infinity;
    const map = lastLegMap(g, network(g, [COLUMN_5]));
    const field = encodeLegField(map);
    expect(field).toMatch(/^[A-Za-z0-9+/]*={0,2}$/);
    const toward = decodeLegField(field, 30 * 30);
    expect(Array.from(toward!)).toEqual(Array.from(map.toward));
    // opakování zkrácená – 900 buněk po 4 bitech by bylo 600 znaků
    expect(field.length).toBeLessThan(300);
    // poškozená nebo jiná délka – nic
    expect(decodeLegField(field, 31 * 30)).toBeNull();
    expect(decodeLegField('***', 900)).toBeNull();
  });

  it('legCells – po směrech z buňky až k síti (jako lastLegOf), nedosažitelná null', () => {
    const g = grid();
    for (let j = 0; j < 25; j++) g.base[at(10, j)] = Infinity;
    for (let i = 20; i < 30; i++) for (let j = 0; j < 30; j++) g.base[at(i, j)] = Infinity;
    const map = lastLegMap(g, network(g, [COLUMN_5]));
    const toward = decodeLegField(encodeLegField(map), 900)!;
    const leg = lastLegOf(map, [COLUMN_5], [at(15, 15)])!;
    expect(legCells(toward, 30, at(15, 15))).toEqual(leg.cells);
    expect(legCells(toward, 30, at(5, 3))).toEqual([at(5, 3)]);
    expect(legCells(toward, 30, at(25, 3))).toBeNull();
    expect(legCells(toward, 30, -1)).toBeNull();
  });
});
