import { describe, it, expect } from 'vitest';
import { distanceToMask } from '../grid';
import { carveGullies, GULLIES, gullyBlockedCells, type GullyInput } from '../gullies';
import { createRandom, deriveSeed } from '../random';
import { generateTerrain } from '../terrain';
import { CELL_SIZE_M, LANDSCAPE_SIZE } from '../types';

const SEEDS = Array.from({ length: 12 }, (_, i) => i * 7919 + 3);

/** Terén bez strží (verze 1) jako vstup kroku strží. */
function inputOf(seed: number): GullyInput {
  const { heights, water, size, villageSite } = generateTerrain(seed, 1);
  return { heights, water, size, villageSite };
}

const runs = SEEDS.map((seed) => {
  const input = inputOf(seed);
  const before = input.heights.slice();
  const result = carveGullies(input, createRandom(deriveSeed(seed, 'gullies')));
  return { seed, input, before, result };
});

describe('carveGullies – rokle a strže', () => {
  it('2–6 strží na mapu, méně jen výjimečně (mapa bez vhodných svahů)', () => {
    for (const { result } of runs) expect(result.gullies.length).toBeLessThanOrEqual(6);
    const enough = runs.filter(({ result }) => result.gullies.length >= GULLIES.count[0]);
    expect(enough.length).toBeGreaterThanOrEqual(runs.length - 1);
  });

  it('hloubka 3–8 m a délka 100–350 m', () => {
    for (const { result } of runs) {
      for (const gully of result.gullies) {
        const depth = Math.max(...gully.depths);
        expect(depth).toBeGreaterThanOrEqual(GULLIES.depthM[0]);
        expect(depth).toBeLessThanOrEqual(GULLIES.depthM[1]);
        const lengthM = (gully.axis.length - 1) * CELL_SIZE_M;
        expect(lengthM).toBeGreaterThanOrEqual(100);
        expect(lengthM).toBeLessThanOrEqual(350);
        // hlava i ústí na povrchu, uvnitř zářez
        expect(gully.depths[0]).toBe(0);
        expect(gully.depths.at(-1)).toBe(0);
      }
    }
  });

  it('dno je suché – stále klesá k ústí a voda se nemění', () => {
    for (const { input, result } of runs) {
      const { size } = input;
      for (const gully of result.gullies) {
        // políčka dna (nejblíž ose) cestou k ústí neklesnou do jámy
        const bottom = gully.axis.map(
          (p) => result.heights[Math.round(p.y) * size + Math.round(p.x)]!,
        );
        for (let k = 1; k < bottom.length; k++) {
          expect(bottom[k]!).toBeLessThanOrEqual(bottom[k - 1]! + 0.3);
        }
        expect(bottom.at(-1)!).toBeLessThan(bottom[0]!);
      }
      // dno strže nesahá pod nejnižší místo krajiny (kužel ho smí jen zvednout)
      expect(Math.min(...result.heights)).toBeGreaterThanOrEqual(Math.min(...input.heights));
    }
  });

  it('nejméně 150 m od místa pro vesnici a mimo vodu (brody jsou na vodě)', () => {
    for (const { input, before, result } of runs) {
      const { size, water, villageSite } = input;
      const waterDistance = distanceToMask(water, size);
      let changed = 0;
      for (let i = 0; i < before.length; i++) {
        if (result.heights[i] === before[i]) continue;
        changed++;
        const x = i % size;
        const y = Math.floor(i / size);
        expect(water[i]).toBe(0);
        expect(waterDistance[i]!).toBeGreaterThanOrEqual(GULLIES.waterDistanceCells);
        const siteM = Math.hypot(x - villageSite.x, y - villageSite.y) * CELL_SIZE_M;
        expect(siteM).toBeGreaterThanOrEqual(150);
      }
      expect(changed > 0).toBe(result.gullies.length > 0);
    }
  });

  it('vstup nemění a je deterministický', () => {
    const { seed, input, before, result } = runs[0]!;
    expect(input.heights).toEqual(before);
    const again = carveGullies(inputOf(seed), createRandom(deriveSeed(seed, 'gullies')));
    expect(again.heights).toEqual(result.heights);
    expect(again.gullies).toEqual(result.gullies);
  });

  it('rovina strže nemá a zakázaná políčka obejde', () => {
    const size = LANDSCAPE_SIZE;
    const flat: GullyInput = {
      heights: new Float32Array(size * size),
      water: new Uint8Array(size * size),
      size,
      villageSite: { x: 64, y: 64 },
    };
    expect(carveGullies(flat, createRandom(1)).gullies).toEqual([]);
    const { input } = runs[0]!;
    const blocked = new Uint8Array(size * size).fill(1);
    expect(carveGullies({ ...input, blocked }, createRandom(1)).gullies).toEqual([]);
  });

  it('ostrožna s okrajem je zakázaná', () => {
    const size = LANDSCAPE_SIZE;
    expect(gullyBlockedCells(size, undefined)).toBeNull();
    const outline = [
      { x: 20, y: 20 },
      { x: 24, y: 20 },
      { x: 22, y: 25 },
    ];
    const blocked = gullyBlockedCells(size, [{ outline }])!;
    expect(blocked[22 * size + 22]).toBe(1); // ostrožna
    expect(blocked[17 * size + 18]).toBe(1); // okraj ostrožny
    expect(blocked[30 * size + 30]).toBe(0);
  });
});

describe('generateTerrain – strže', () => {
  it('terén 2 má strže, terén 1 bit po bitu bez nich', () => {
    for (const seed of SEEDS.slice(0, 4)) {
      expect(generateTerrain(seed, 1).gullies).toBeUndefined();
      expect(generateTerrain(seed, 2).gullies!.length).toBeGreaterThan(0);
    }
  });
});
