import { describe, expect, it } from 'vitest';
import { FOREST_PLACE } from '../../rules';
import { lastLegMap, type NetworkRoad } from '../last-legs';
import { type Grid, roadMask } from '../network-grid';
import { PATH_FOREST_EDGE, PATH_WATER_SPOT } from '../terrain';
import { movedForestSpot, placeSpot } from '../village-places';

// Místo pro vodu a lesní místo (building-paths.md – Rozhodnutí Martina, 5. 12. 2026): neviditelné
// stavby s cestou – místo pro vodu u vody nejbližší vsi (jedno, nehýbe se), lesní místo u okraje
// lesa nejblíž vsi, posouvá se s okrajem lesa.

const N = 40;
const CELL = 5;

/** Mřížka 40 × 40 buněk po 5 m (200 × 200 m), cena 1 všude. */
function grid(): Grid {
  const all = N * N;
  return {
    width: N,
    height: N,
    originX: 0,
    originZ: 0,
    cellM: CELL,
    base: new Float32Array(all).fill(1),
    flags: new Uint8Array(all),
    village: new Uint8Array(all),
    road: null,
    plain: null,
  };
}

const at = (i: number, j: number): number => j * N + i;

/** Cesta sítě ve sloupci 5 (x = 25 m, id 1). */
const COLUMN_5: NetworkRoad = {
  id: 1,
  points: [
    { x: 25, z: 0 },
    { x: 25, z: (N - 1) * CELL },
  ],
  grade: 'trodden',
};

function mapOf(g: Grid): ReturnType<typeof lastLegMap> {
  return lastLegMap(g, roadMask(g, [COLUMN_5]) ?? new Uint8Array(N * N));
}

/** Okraj lesa ve sloupci `i` (celý sloupec). */
function edgeColumn(g: Grid, i: number): void {
  for (let j = 0; j < N; j++) g.flags[at(i, j)] = g.flags[at(i, j)]! | PATH_FOREST_EDGE;
}

describe('placeSpot – místo s nejkratším posledním kusem od sítě', () => {
  it('břeh nejblíž síti chůzí, ne vzdušnou čarou', () => {
    const g = grid();
    // blízký břeh (sloupec 9) za plotem bez mezery, vzdálenější (sloupec 14) volně
    g.flags[at(9, 20)] = PATH_WATER_SPOT;
    for (let j = 10; j <= 30; j++) g.base[at(8, j)] = Infinity;
    for (let i = 8; i <= 12; i++) {
      g.base[at(i, 10)] = Infinity;
      g.base[at(i, 30)] = Infinity;
    }
    for (let j = 10; j <= 30; j++) g.base[at(12, j)] = Infinity;
    g.flags[at(14, 2)] = PATH_WATER_SPOT;
    const spot = placeSpot(mapOf(g), PATH_WATER_SPOT)!;
    expect(spot.cell).toBe(at(14, 2));
    expect(spot.x).toBe(70);
    expect(spot.z).toBe(10);
    // buňky od místa k síti – první místo, poslední buňka sítě
    expect(spot.cells[0]).toBe(at(14, 2));
    expect(spot.cells.at(-1)! % N).toBe(5);
    expect(spot.costM).toBeGreaterThan(0);
  });

  it('remíza – nižší index; stavby vsi a nedosažitelné se nepočítají', () => {
    const g = grid();
    // dva břehy stejně daleko od sítě – vyhraje nižší index
    g.flags[at(10, 30)] = PATH_WATER_SPOT;
    g.flags[at(10, 20)] = PATH_WATER_SPOT;
    // bližší břeh na poli vsi a nedosažitelný ostrůvek
    g.flags[at(7, 5)] = PATH_WATER_SPOT;
    g.village[at(7, 5)] = 1;
    g.flags[at(30, 30)] = PATH_WATER_SPOT;
    for (const [di, dj] of [
      [-1, -1],
      [0, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1],
    ] as const) {
      g.base[at(30 + di, 30 + dj)] = Infinity;
    }
    expect(placeSpot(mapOf(g), PATH_WATER_SPOT)!.cell).toBe(at(10, 20));
    expect(placeSpot(mapOf(grid()), PATH_WATER_SPOT)).toBeNull();
  });
});

describe('placeSpot – s chůzí od dveří (místo nejblíž vsi)', () => {
  it('nejkratší chůze od dveří, ne nejkratší kus od kterékoli buňky sítě', () => {
    const g = grid();
    // dva břehy stejně daleko od sítě (sloupec 10): daleko od dveří (řádek 2) a u dveří (řádek 35)
    g.flags[at(10, 2)] = PATH_WATER_SPOT;
    g.flags[at(10, 35)] = PATH_WATER_SPOT;
    const map = mapOf(g);
    // dveře u sítě v řádku 36 – po ose k řádku buňky a posledním kusem
    const walk = (c: number): number => Math.abs(Math.floor(c / N) - 36) * CELL + map.cost[c]!;
    expect(placeSpot(map, PATH_WATER_SPOT)!.cell).toBe(at(10, 2));
    expect(placeSpot(map, PATH_WATER_SPOT, walk)!.cell).toBe(at(10, 35));
  });
});

describe('movedForestSpot – lesní místo se posune jen s velkým ustoupením lesa', () => {
  it('lesní místo – malé ustoupení lesa místo neposune', () => {
    const g = grid();
    // les ustoupil o 30 m: místo stálo ve sloupci 15, nejbližší okraj je teď ve sloupci 21
    edgeColumn(g, 21);
    const place = { x: 15 * CELL, z: 20 * CELL };
    expect(30).toBeLessThan(FOREST_PLACE.moveM);
    expect(movedForestSpot(mapOf(g), place)).toBeNull();
  });

  it('les ustoupil o 80 m – nové místo u nového okraje', () => {
    const g = grid();
    edgeColumn(g, 31);
    const place = { x: 15 * CELL, z: 20 * CELL };
    const moved = movedForestSpot(mapOf(g), place)!;
    expect(moved.cell % N).toBe(31);
  });

  it('místo mezi stejně blízkými okraji zůstane (nehoupe se)', () => {
    const g = grid();
    // okraj ve sloupcích 10 a 20 po celé výšce – stejně daleko je celý sloupec 10; místo na jeho
    // konci daleko od buňky s nejnižším indexem
    edgeColumn(g, 10);
    const place = { x: 10 * CELL, z: 39 * CELL };
    expect(movedForestSpot(mapOf(g), place)).toBeNull();
  });

  it('bez okraje lesa v dosahu místo zůstane', () => {
    expect(movedForestSpot(mapOf(grid()), { x: 50, z: 50 })).toBeNull();
  });
});
