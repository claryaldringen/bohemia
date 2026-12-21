// Uzávěra opevnění opřeného o terén (fortifications.md – Návrh hradby přes šíji): poloostrov
// v ohybu řeky s šíjí, hradba přes šíji, mezera u konce, brod, most a dvě šíje.
import { describe, expect, it } from 'vitest';
import {
  enclosedSide,
  enclosureAreaM2,
  enclosureContains,
  fortEnclosed,
  leakPath,
  terrainEnclosure,
  type EnclosureLine,
} from '../fort-enclosure';
import { BASE_FORD, BASE_STEEP, BASE_WATER } from '../march-terrain';

const W = 80;
const CELL = 2.5;
const ORIGIN = -(W * CELL) / 2 + CELL / 2;
/** Střed buňky (i, j) v metrech. */
const at = (i: number, j: number): { x: number; z: number } => ({
  x: ORIGIN + i * CELL,
  z: ORIGIN + j * CELL,
});

/**
 * Poloostrov: řeka (3 buňky) po třech stranách čtverce 20–60, čtvrtá strana (j = 60) je sráz
 * s šíjí v buňkách i = 36–43 (20 m). `second` = druhá šíje v řece na západě (j = 36–43).
 */
function terrain(opts: { ford?: boolean; second?: boolean } = {}): {
  width: number;
  height: number;
  originX: number;
  originZ: number;
  cellM: number;
  base: Uint8Array;
} {
  const base = new Uint8Array(W * W);
  for (let k = 20; k <= 60; k++) {
    for (let d = 0; d < 3; d++) {
      base[(20 - d) * W + k] = BASE_WATER; // jih
      base[k * W + (20 - d)] = BASE_WATER; // západ
      base[k * W + (60 + d)] = BASE_WATER; // východ
    }
    if (k < 36 || k > 43) base[60 * W + k] = BASE_STEEP; // sever se šíjí
  }
  for (let d = 0; d < 3; d++) {
    for (let e = 0; e < 3; e++) {
      base[(20 - d) * W + (20 - e)] = BASE_WATER;
      base[(20 - d) * W + (60 + e)] = BASE_WATER;
    }
  }
  if (opts.ford) for (let d = 0; d < 3; d++) base[(20 - d) * W + 40] = BASE_FORD;
  if (opts.second)
    for (let j = 36; j <= 43; j++) for (let d = 0; d < 3; d++) base[j * W + (20 - d)] = 0;
  return { width: W, height: W, originX: ORIGIN, originZ: ORIGIN, cellM: CELL, base };
}

/** Hradba přes severní šíji – od srázu k srázu, vnitřek (jih) vpravo ve směru bodů: ze západu na východ. */
const neckWall = (from = 35, to = 44): EnclosureLine => ({
  open: true,
  line: [at(from, 60), at(to, 60)],
});
const CENTER = at(40, 40);

describe('uzávěra hradby opřené o terén', () => {
  it('bez hradby se z poloostrova dá ujít šíjí', () => {
    const enc = terrainEnclosure(terrain(), []);
    const path = leakPath(enc, CENTER)!;
    expect(path.length).toBeGreaterThan(10);
    // cesta vede šíjí (i = 36–43 v řadě j = 60)
    const neck = path.find((p) => Math.abs(p.z - at(0, 60).z) < 1e-9)!;
    expect(neck.x).toBeGreaterThanOrEqual(at(36, 0).x);
    expect(neck.x).toBeLessThanOrEqual(at(43, 0).x);
  });

  it('hradba přes šíji poloostrov uzavře – plocha, strana, bod uvnitř a venku', () => {
    const wall = neckWall();
    const enc = terrainEnclosure(terrain(), [wall]);
    expect(fortEnclosed(enc, 0)).toBe(true);
    expect(leakPath(enc, CENTER)).toBeNull();
    expect(enclosureContains(enc, 0, CENTER)).toBe(true);
    expect(enclosureContains(enc, 0, at(40, 70))).toBe(false);
    // vnitřek 39 × 39 buněk mezi řekou a srázem
    expect(enclosureAreaM2(enc, 0)).toBe(39 * 39 * CELL * CELL);
    expect(enclosedSide(enc, wall.line)).toBe('right');
    expect(enclosedSide(enc, [...wall.line].reverse())).toBe('left');
  });

  it('hradba, která ke srázu nedosáhne, neuzavírá a cesta ven vede mezerou', () => {
    const enc = terrainEnclosure(terrain(), [neckWall(40, 44)]);
    expect(fortEnclosed(enc, 0)).toBe(false);
    expect(enclosedSide(enc, neckWall(40, 44).line)).toBeNull();
    const path = leakPath(enc, CENTER)!;
    const gap = path.find((p) => Math.abs(p.z - at(0, 60).z) < 1e-9)!;
    expect(gap.x).toBeLessThanOrEqual(at(39, 0).x);
    expect(gap.x).toBeGreaterThanOrEqual(at(36, 0).x);
  });

  it('konec se opře o sráz do 7,5 m – tři buňky ano, čtyři ne', () => {
    // čára končí 3 buňky (7,5 m) před srázem na obou stranách
    expect(fortEnclosed(terrainEnclosure(terrain(), [neckWall(38, 41)]), 0)).toBe(true);
    expect(fortEnclosed(terrainEnclosure(terrain(), [neckWall(39, 41)]), 0)).toBe(false);
  });

  it('brod pouští – poloostrov s brodem uzavře až hradba před ním', () => {
    const t = terrain({ ford: true });
    expect(fortEnclosed(terrainEnclosure(t, [neckWall()]), 0)).toBe(false);
    const fordWall: EnclosureLine = { open: true, line: [at(36, 21), at(44, 21)] };
    const enc = terrainEnclosure(t, [neckWall(), fordWall]);
    expect(fortEnclosed(enc, 0)).toBe(true);
    expect(fortEnclosed(enc, 1)).toBe(true);
    // společná plocha se počítá jednou – první hradbě
    expect(enclosureAreaM2(enc, 0)).toBeGreaterThan(0);
    expect(enclosureAreaM2(enc, 1)).toBe(0);
  });

  it('most a cesta přes vodu pouštějí', () => {
    const t = terrain();
    const bridge = {
      ends: [
        [at(40, 22).x, at(40, 22).z],
        [at(40, 16).x, at(40, 16).z],
      ] as [[number, number], [number, number]],
    };
    expect(
      fortEnclosed(terrainEnclosure(t, [neckWall()], { bridges: [bridge], roads: [] }), 0),
    ).toBe(false);
    expect(
      fortEnclosed(
        terrainEnclosure(t, [neckWall()], { bridges: [], roads: [[at(40, 30), at(40, 10)]] }),
        0,
      ),
    ).toBe(false);
    // cesta bránou hradbu neotevírá
    expect(
      fortEnclosed(
        terrainEnclosure(t, [neckWall()], { bridges: [], roads: [[at(40, 50), at(40, 70)]] }),
        0,
      ),
    ).toBe(true);
  });

  it('dvě šíje – uzavřou až obě hradby', () => {
    const t = terrain({ second: true });
    const west: EnclosureLine = { open: true, line: [at(19, 35), at(19, 44)] };
    expect(fortEnclosed(terrainEnclosure(t, [neckWall()]), 0)).toBe(false);
    const enc = terrainEnclosure(t, [neckWall(), west]);
    expect(fortEnclosed(enc, 0)).toBe(true);
    expect(fortEnclosed(enc, 1)).toBe(true);
    expect(enclosureContains(enc, 1, CENTER)).toBe(true);
  });

  it('uzavřený obvod plochu otevřené hradbě nebere ani nedává', () => {
    const ring: EnclosureLine = {
      open: false,
      line: [at(30, 30), at(30, 50), at(50, 50), at(50, 30), at(30, 30)],
    };
    const enc = terrainEnclosure(terrain(), [ring, neckWall()]);
    expect(enc.fortRegions[0]).toEqual([]);
    expect(fortEnclosed(enc, 1)).toBe(true);
    expect(enclosureContains(enc, 1, at(25, 25))).toBe(true);
    // vnitřek obvodu je vlastní oblast – otevřené hradbě nepatří
    expect(enclosureContains(enc, 1, CENTER)).toBe(false);
  });
});
