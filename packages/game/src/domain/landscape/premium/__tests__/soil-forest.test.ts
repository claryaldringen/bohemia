// Půda a les prémiových map (premium-landscapes.md – Kalibrace): černozem podle tvaru mapy
// (`chernozemEverywhere`, `chernozemFlat`) a assety honitba a brtě na suché mapě (dřívější typy
// Hojná zvěř a kožešiny, Brtě a lesní včely) – co asset udělá s krajinou proti průměrné krajině
// téhož seedu a jaké prvky vrátí. Hodnoty z plánu (návrh Clauda).
import { describe, expect, it } from 'vitest';
import { obstaclesOf } from '../../obstacles/generate';
import { obstacleKind, obstacleSpecies } from '../../obstacles/query';
import { OBSTACLE_SOURCES } from '../../obstacles/types';
import type { Terrain } from '../../terrain';
import { SURFACE_CODES, type Promontory } from '../../types';
import { tileCenterWorld } from '../../world';
import { CHERNOZEM, chernozemEverywhere, chernozemFlat } from '../soil-forest';
import { insidePolygon, pairs, polygonArea, sitesOf, village } from './site-checks';

const LANDSCAPE_SAMPLE = 16;
/** Vrstva překážek trvá stovky ms – u brtí méně seedů. */
const OBSTACLE_SAMPLE = 8;
const TIMEOUT_MS = 120_000;
const HA = 10_000;

describe('černozem', () => {
  const { water: WATER, meadow: MEADOW } = SURFACE_CODES;

  it('všude (niva): souš +15 se stropem 100, voda beze změny', () => {
    const fertility = Uint8Array.from([0, 40, 85, 90, 100, 0, 60]);
    const surface = Uint8Array.from([MEADOW, MEADOW, MEADOW, MEADOW, MEADOW, WATER, WATER]);
    const out = chernozemEverywhere(fertility, surface);
    expect([...out]).toEqual([15, 55, 100, 100, 100, 0, 60]);
    expect(CHERNOZEM.bonus).toBe(15);
    // Vstup se nemění.
    expect([...fertility]).toEqual([0, 40, 85, 90, 100, 0, 60]);
  });

  it('na plochých místech (meandr, soutok): rovné +15, strmé políčko a plošina ostrožny beze změny', () => {
    // Levá polovina mapy rovná, pravá stoupá 3 m na políčko (sklon 0,2); voda v rohu, plošina
    // ostrožny čtverec 4–8 na rovině.
    const size = 32;
    const heights = new Float32Array(size * size).map((_, i) => Math.max(0, (i % size) - 16) * 3);
    const water = new Uint8Array(size * size);
    const surface = new Uint8Array(size * size).fill(MEADOW);
    for (const i of [size * 30 + 2, size * 30 + 3]) {
      water[i] = 1;
      surface[i] = WATER;
    }
    const spur: Promontory = {
      kind: 'meander-spur',
      outline: [
        { x: 4, y: 4 },
        { x: 8, y: 4 },
        { x: 8, y: 8 },
        { x: 4, y: 8 },
      ],
      neck: [
        { x: 8, y: 5 },
        { x: 8, y: 7 },
      ],
      center: { x: 6, y: 6 },
      heightM: 30,
      areaHa: 0.4,
    };
    const terrain: Terrain = {
      size,
      heights,
      water,
      villageSite: { x: 10, y: 20 },
      stream: [],
      promontories: [spur],
    };
    const fertility = new Uint8Array(size * size).fill(50);
    fertility[size * 20 + 2] = 95;
    const out = chernozemFlat(fertility, terrain, surface);
    const at = (x: number, y: number): number => out[y * size + x]!;
    // Rovina mimo plošinu: +15, strop 100.
    expect(at(12, 20)).toBe(65);
    expect(at(2, 14)).toBe(65);
    expect(at(2, 20)).toBe(100);
    // Plošina ostrožny beze změny.
    expect(at(5, 5)).toBe(50);
    expect(at(6, 6)).toBe(50);
    // Strmý svah beze změny.
    expect(at(24, 10)).toBe(50);
    expect(at(28, 25)).toBe(50);
    // Voda beze změny.
    expect(at(2, 30)).toBe(50);
    expect(at(3, 30)).toBe(50);
  });
});

describe('hunting-ground – honitba (asset na suché mapě)', () => {
  it(
    "prvek 'hunting-ground' má obrys aspoň 60 ha",
    () => {
      for (const { premium } of pairs('hunting-ground', LANDSCAPE_SAMPLE)) {
        const [ground, ...rest] = sitesOf(premium, 'hunting-ground');
        expect(rest).toEqual([]);
        expect(polygonArea(ground!.outline!)).toBeGreaterThanOrEqual(60 * HA);
      }
    },
    TIMEOUT_MS,
  );

  it(
    'honitba je souvislý les za dosahem polí, u potoka s mokřadem',
    () => {
      for (const { premium } of pairs('hunting-ground', LANDSCAPE_SAMPLE)) {
        const [ground] = sitesOf(premium, 'hunting-ground');
        const c = village(premium);
        for (const [x, z] of ground!.outline!) {
          expect(Math.hypot(x - c.x, z - c.z)).toBeGreaterThanOrEqual(600 - 7.5 * Math.SQRT2);
        }
        // Les uvnitř obrysu: aspoň 60 ha políček lesa.
        let forest = 0;
        for (let i = 0; i < premium.surface.length; i++) {
          if (premium.surface[i] !== SURFACE_CODES.forest) continue;
          const t = tileCenterWorld(premium, i % premium.size, Math.floor(i / premium.size));
          if (insidePolygon(ground!.outline!, t.x, t.z)) forest++;
        }
        expect(forest * 225).toBeGreaterThanOrEqual(60 * HA);
        // Mokřad: úsek osy potoka podél honitby, aspoň 200 m.
        const line = ground!.line!;
        let length = 0;
        for (let i = 1; i < line.length; i++) {
          length += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]);
        }
        expect(length).toBeGreaterThanOrEqual(200);
        const half = (premium.size * premium.cellSizeM) / 2;
        const axis = premium.stream.map((p) => [
          -half + (p.x + 0.5) * premium.cellSizeM,
          -half + (p.y + 0.5) * premium.cellSizeM,
        ]);
        // Osa potoka s přesností prohlížeče (Float32) – na milimetry stejná.
        for (const [x, z] of line) {
          expect(axis.some(([ax, az]) => Math.hypot(ax! - x, az! - z) < 0.01)).toBe(true);
        }
      }
    },
    TIMEOUT_MS,
  );
});

describe('bee-trees – brtě (asset na suché mapě)', () => {
  it(
    "aspoň 12 brtí ('bee-trees') do 900 m od vsi",
    () => {
      for (const { premium } of pairs('bee-trees', OBSTACLE_SAMPLE)) {
        const bees = sitesOf(premium, 'bee-trees');
        expect(bees.length).toBeGreaterThanOrEqual(12);
        const c = village(premium);
        for (const bee of bees) {
          expect(Math.hypot(bee.x - c.x, bee.z - c.z)).toBeLessThanOrEqual(900);
        }
      }
    },
    TIMEOUT_MS,
  );

  it(
    'každá brť je starý dub ve vrstvě překážek a kolem ní je volno',
    () => {
      for (const { premium, average } of pairs('bee-trees', OBSTACLE_SAMPLE)) {
        expect(premium.surface).toEqual(average.surface);
        expect(premium.fertility).toEqual(average.fertility);
        const layer = obstaclesOf(premium);
        for (const bee of sitesOf(premium, 'bee-trees')) {
          const near: number[] = [];
          for (let i = 0; i < layer.count; i++) {
            if (Math.hypot(layer.x[i]! - bee.x, layer.z[i]! - bee.z) < 6) near.push(i);
          }
          expect(near.length).toBe(1);
          const i = near[0]!;
          expect(layer.x[i]).toBe(Math.fround(bee.x));
          expect(layer.z[i]).toBe(Math.fround(bee.z));
          expect(obstacleKind(layer, i)).toBe('tree');
          expect(obstacleSpecies(layer, i)).toBe('oak');
          expect(layer.scale[i]!).toBeGreaterThanOrEqual(1.2);
          expect(Math.floor(layer.id[i]! / 4_194_304)).toBe(OBSTACLE_SOURCES.beeTree);
        }
        const plain = obstaclesOf(average);
        for (let i = 0; i < plain.count; i++) {
          expect(Math.floor(plain.id[i]! / 4_194_304)).not.toBe(OBSTACLE_SOURCES.beeTree);
        }
      }
    },
    TIMEOUT_MS,
  );
});
