import { describe, it, expect } from 'vitest';
import { generateLandscape } from '../generate';
import { length2 } from '../det-math';
import { createRandom, deriveSeed } from '../random';
import { generateTerrain, WATER_DEPTH_M } from '../terrain';
import { CELL_SIZE_M, CURRENT_LAYER_VERSIONS, SURFACE_CODES } from '../types';
import {
  placeWetlands,
  pondMaskOf,
  springsOf,
  wetlandsOf,
  WETLANDS,
  type WetlandCell,
  type WetlandInput,
} from '../wetlands';

const SEEDS = Array.from({ length: 16 }, (_, i) => i * 7919 + 3);

/** Terén bez strží a mokřadů (verze 1) jako vstup kroku mokřadů. */
function inputOf(seed: number): WetlandInput {
  const { heights, water, size, villageSite, stream } = generateTerrain(seed, 1);
  let floorM = Infinity;
  for (const h of heights) floorM = Math.min(floorM, h);
  return {
    heights,
    water,
    size,
    villageSite,
    waterDepthM: WATER_DEPTH_M,
    floorM,
    fords: stream.filter((p) => p.shallow),
  };
}

const runs = SEEDS.map((seed) => {
  const input = inputOf(seed);
  const before = { heights: input.heights.slice(), water: input.water.slice() };
  const result = placeWetlands(input, createRandom(deriveSeed(seed, 'wetlands')));
  return { seed, input, before, result };
});

const index = (size: number, c: WetlandCell): number => c.y * size + c.x;
const siteDistance = (input: WetlandInput, c: WetlandCell): number =>
  length2(c.x - input.villageSite.x, c.y - input.villageSite.y);

/** Spád v políčku (m/m, středové diference) – jako `wetlands.ts`. */
function gradeAt(heights: Float32Array, size: number, c: WetlandCell): number {
  const h = (x: number, y: number): number => heights[y * size + x]!;
  const gx = h(c.x + 1, c.y) - h(c.x - 1, c.y);
  const gy = h(c.x, c.y + 1) - h(c.x, c.y - 1);
  return length2(gx, gy) / (2 * CELL_SIZE_M);
}

describe('placeWetlands – mokřady v nivě a prameniště', () => {
  it('1–2 mokřady a 1–3 prameniště na mapu, bez nich jen výjimečně', () => {
    for (const { result } of runs) {
      expect(result.wetlands.length).toBeLessThanOrEqual(WETLANDS.wetlandCount[1]);
      expect(result.springs.length).toBeLessThanOrEqual(WETLANDS.springCount[1]);
    }
    const withWetland = runs.filter(({ result }) => result.wetlands.length > 0).length;
    const withSpring = runs.filter(({ result }) => result.springs.length > 0).length;
    expect(withWetland).toBeGreaterThanOrEqual(Math.ceil(runs.length * 0.6));
    expect(withSpring).toBeGreaterThanOrEqual(runs.length - 1);
  });

  it('mokrá louka 0,2–1 ha s 1–3 tůňkami po 1 políčku, tůňky nesousedí', () => {
    for (const { result } of runs) {
      for (const w of result.wetlands) {
        const cells = w.meadow.length + w.pools.length;
        expect(cells).toBeGreaterThanOrEqual(WETLANDS.meadowCells[0]);
        expect(cells).toBeLessThanOrEqual(WETLANDS.meadowCells[1]);
        expect(w.pools.length).toBeGreaterThanOrEqual(1);
        expect(w.pools.length).toBeLessThanOrEqual(3);
        for (const a of w.pools) {
          for (const b of w.pools) {
            if (a === b) continue;
            expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual(2);
          }
        }
      }
    }
  });

  it('tůňky jsou voda s dnem pod okolím, mokrá louka a stružka vodou nejsou', () => {
    for (const { input, before, result } of runs) {
      const { size } = input;
      const pools = [
        ...result.wetlands.flatMap((w) => w.pools),
        ...result.springs.map((s) => s.pool),
      ];
      for (const p of pools) {
        const i = index(size, p);
        expect(before.water[i]).toBe(0);
        expect(result.water[i]).toBe(1);
        expect(result.heights[i]!).toBeLessThan(before.heights[i]!);
        expect(result.heights[i]!).toBeGreaterThanOrEqual(input.floorM);
      }
      for (const w of result.wetlands)
        for (const c of w.meadow) expect(result.water[index(size, c)]).toBe(0);
      for (const s of result.springs) {
        for (const c of s.rivulet.slice(1, -1)) expect(result.water[index(size, c)]).toBe(0);
        // stružka končí ve vodě toku (ne v tůňce)
        const end = index(size, s.rivulet.at(-1)!);
        expect(before.water[end]).toBe(1);
      }
      // jinde se výšky ani voda nezměnily
      const changed = new Set(pools.map((p) => index(size, p)));
      for (let i = 0; i < before.heights.length; i++) {
        if (changed.has(i)) continue;
        expect(result.heights[i]).toBe(before.heights[i]);
        expect(result.water[i]).toBe(before.water[i]);
      }
    }
  });

  it('mokřad na rovném dně nivy kousek nad vodou, 150–600 m od vsi', () => {
    for (const { input, before, result } of runs) {
      const { size } = input;
      for (const w of result.wetlands) {
        for (const c of [...w.meadow, ...w.pools]) {
          const d = siteDistance(input, c);
          expect(d).toBeGreaterThanOrEqual(WETLANDS.siteDistanceCells);
          expect(d).toBeLessThanOrEqual(WETLANDS.wetlandSiteCells[1]);
          expect(gradeAt(before.heights, size, c)).toBeLessThanOrEqual(WETLANDS.floorGrade + 1e-6);
          // nejbližší voda v okně – mokrá louka nejvýš `floorAboveWaterM` nad její hladinou
          let level = Infinity;
          let best = Infinity;
          for (let dy = -12; dy <= 12; dy++) {
            for (let dx = -12; dx <= 12; dx++) {
              const x = c.x + dx;
              const y = c.y + dy;
              if (x < 0 || y < 0 || x >= size || y >= size || !before.water[y * size + x]) continue;
              const d2 = dx * dx + dy * dy;
              if (d2 < best) {
                best = d2;
                level = before.heights[y * size + x]! + WATER_DEPTH_M;
              }
            }
          }
          expect(best).toBeLessThanOrEqual(WETLANDS.floorWaterCells ** 2);
          expect(before.heights[index(size, c)]! - level).toBeLessThanOrEqual(
            WETLANDS.floorAboveWaterM + 1, // test bere vodu nejbližší vzdušnou čarou, krok sousedy po 8
          );
        }
      }
    }
  });

  it('prameniště na úpatí svahu nad dnem údolí, stružka i tůňka 150 m od vsi', () => {
    for (const { input, before, result } of runs) {
      const { size } = input;
      for (const s of result.springs) {
        expect(gradeAt(before.heights, size, s.pool)).toBeLessThanOrEqual(
          WETLANDS.footGrade + 1e-6,
        );
        // nad pramenem stoupá svah
        let rise = 0;
        const k = WETLANDS.footProbeCells;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ] as const) {
          const x = Math.min(size - 1, Math.max(0, s.pool.x + dx * k));
          const y = Math.min(size - 1, Math.max(0, s.pool.y + dy * k));
          const h = before.heights[y * size + x]! - before.heights[index(size, s.pool)]!;
          rise = Math.max(rise, h / (k * length2(dx, dy) * CELL_SIZE_M));
        }
        expect(rise).toBeGreaterThanOrEqual(WETLANDS.footSlopeGrade);
        // stružka stále klesá k vodě
        for (let n = 1; n < s.rivulet.length; n++) {
          expect(before.heights[index(size, s.rivulet[n]!)]!).toBeLessThan(
            before.heights[index(size, s.rivulet[n - 1]!)]!,
          );
        }
        expect(s.rivulet.length - 1).toBeLessThanOrEqual(WETLANDS.rivuletMaxCells);
        for (const c of s.rivulet.slice(0, -1)) {
          expect(siteDistance(input, c)).toBeGreaterThanOrEqual(WETLANDS.siteDistanceCells);
        }
      }
    }
  });

  it('deterministické a vstup se nemění', () => {
    for (const { seed, input, before, result } of runs.slice(0, 4)) {
      expect(input.heights).toEqual(before.heights);
      expect(input.water).toEqual(before.water);
      const again = placeWetlands(inputOf(seed), createRandom(deriveSeed(seed, 'wetlands')));
      expect(again.wetlands).toEqual(result.wetlands);
      expect(again.springs).toEqual(result.springs);
      expect(again.heights).toEqual(result.heights);
    }
  });

  it('v krajině: tůňky jsou povrch voda, mokrá louka je louka', () => {
    for (const seed of [1, 9, 42]) {
      const l = generateLandscape(seed, CURRENT_LAYER_VERSIONS);
      const ponds = pondMaskOf(l);
      for (const w of wetlandsOf(l)) {
        for (const p of w.pools) expect(l.surface[index(l.size, p)]).toBe(SURFACE_CODES.water);
        for (const c of w.meadow) expect(l.surface[index(l.size, c)]).toBe(SURFACE_CODES.meadow);
      }
      for (const s of springsOf(l)) {
        expect(l.surface[index(l.size, s.pool)]).toBe(SURFACE_CODES.water);
        expect(ponds[index(l.size, s.pool)]).toBe(1);
      }
    }
  });
});
