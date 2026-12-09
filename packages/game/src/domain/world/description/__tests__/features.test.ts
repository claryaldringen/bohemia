import { describe, expect, it } from 'vitest';
import type { GridCell } from '../../../village/people/world-grid';
import {
  borderGates,
  createSkeletonCache,
  drainTarget,
  riverCrossings,
  riverNameAt,
  riverNames,
  worldMask,
  riverWidthM,
  seatSlot,
  skeletonSlice,
  trailNode,
  trailSides,
  upstreamSize,
} from '../../skeleton';
import { cellFeatures } from '../features';

// Rysy kostry políčka pro popis světa (world-description.md – Rozhodnutí plánu 9): jen čtou
// výřez, odvodnění a brány kostry (world-skeleton.md).

const SEEDS = [20270101, 1];
/** Okno 40 × 40 políček kolem (0, 0) – i záporné souřadnice. */
const HALF = 20;

function windowCells(): GridCell[] {
  const cells: GridCell[] = [];
  for (let x = -HALF; x < HALF; x++) for (let y = -HALF; y < HALF; y++) cells.push({ x, y });
  return cells;
}

/** Soutoky uvnitř hranice nalezené skenem světa (řídké – v okně žádný není). */
const CONFLUENCES: Readonly<Record<number, GridCell>> = {
  20270101: { x: -18, y: -1 },
  1: { x: -5, y: -24 },
};

describe('cellFeatures', () => {
  it.each(SEEDS)('stezka, řeka, brod, rozcestí a soutok podle kostry (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    let fords = 0;
    let rivers = 0;
    for (const cell of windowCells()) {
      const features = cellFeatures(seed, cell, cache);
      const slice = skeletonSlice(seed, cell, cache);
      const inflows = slice?.rivers.filter((p) => p.flow === 'in').length ?? 0;
      const widthM = riverWidthM(upstreamSize(seed, cell, cache));
      expect(features.inside).toBe(true);
      expect(features.trailSides).toEqual(trailSides(seed, cell));
      expect(features.junction).toBe(features.trailSides.length >= 3);
      expect(features.river).toEqual(
        widthM === null
          ? null
          : { widthM, downstream: drainTarget(seed, cell), name: riverNameAt(seed, cell) },
      );
      expect(features.tributaries).toEqual(riverNames(seed).endingAt(cell));
      expect(features.ford).toBe(slice !== null && riverCrossings(slice) >= 1);
      expect(features.confluence).toBe(inflows >= 2);
      expect(features.gate).toBe(false);
      if (seatSlot(slice) === 'ford') {
        expect(features.ford).toBe(true);
        fords++;
      }
      if (features.river !== null) rivers++;
    }
    expect(fords).toBeGreaterThan(0);
    expect(rivers).toBeGreaterThan(0);
  });

  it.each(SEEDS)('uzel bloku se třemi a víc spojeními je rozcestí (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    let junctions = 0;
    for (let bx = -3; bx <= 3; bx++) {
      for (let by = -3; by <= 3; by++) {
        const node = trailNode(seed, { x: bx, y: by });
        const sides = trailSides(seed, node);
        expect(cellFeatures(seed, node, cache).junction).toBe(sides.length >= 3);
        if (sides.length >= 3) junctions++;
      }
    }
    expect(junctions).toBeGreaterThan(0);
  });

  it.each(SEEDS)('soutok – do mapy přitékají dvě řeky (seed %i)', (seed) => {
    const cell = CONFLUENCES[seed]!;
    const slice = skeletonSlice(seed, cell);
    expect(slice?.rivers.filter((p) => p.flow === 'in').length).toBeGreaterThanOrEqual(2);
    const features = cellFeatures(seed, cell, createSkeletonCache(seed));
    expect(features.confluence).toBe(true);
    // přítok, který tu končí, má jiné jméno než řeka, která mapou teče dál
    expect(features.tributaries.length).toBeGreaterThan(0);
    expect(features.tributaries).not.toContain(features.river?.name);
  });

  it.each(SEEDS)('brána světa je průsmyk uvnitř hranice (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const gates = borderGates(seed);
    expect(gates.length).toBeGreaterThan(0);
    for (const gate of gates) {
      const features = cellFeatures(seed, gate.cell, cache);
      expect(features.gate).toBe(true);
      expect(features.inside).toBe(true);
      expect(features.trailSides.length).toBeGreaterThanOrEqual(1);
    }
    expect(cellFeatures(seed, gates[0]!.inner, cache).gate).toBe(false);
  });

  it.each(SEEDS)(
    'za hranicí inside: false, řeka odtékající za hranici bez cíle (seed %i)',
    (seed) => {
      const cache = createSkeletonCache(seed);
      // první hora východně od středu a mapa venku za pásem hor
      const mask = worldMask(seed);
      let x = 0;
      while (mask.inside({ x: x + 1, y: 0 })) x++;
      for (const cell of [
        { x: x + 1, y: 0 },
        { x: mask.outer.maxX + 1, y: 0 },
      ]) {
        const outside = cellFeatures(seed, cell, cache);
        expect(outside.inside).toBe(false);
        expect(outside.gate).toBe(false);
      }
      // řeky tečou kotlinou k průlomům – u každého průlomu řeka z vnitřku odtéká do hor
      let leaving = 0;
      for (let x = mask.bounds.minX; x <= mask.bounds.maxX; x++) {
        for (let y = mask.bounds.minY; y <= mask.bounds.maxY; y++) {
          const cell = { x, y };
          if (!mask.inside(cell)) continue;
          const river = cellFeatures(seed, cell, cache).river;
          if (river === null) continue;
          const target = drainTarget(seed, cell)!;
          expect(river.downstream).toEqual(mask.inside(target) ? target : null);
          if (!mask.inside(target)) {
            expect(mask.mountain(target)).toBe(true);
            leaving++;
          }
        }
      }
      expect(leaving).toBeGreaterThan(0);
    },
  );

  it('nezávisí na mezipaměti – nová i použitá dá totéž, cizí seed odmítne', () => {
    const [seed] = SEEDS as [number];
    const used = createSkeletonCache(seed);
    for (const cell of windowCells().reverse()) cellFeatures(seed, cell, used);
    for (const cell of windowCells().slice(0, 200)) {
      const fresh = cellFeatures(seed, cell, createSkeletonCache(seed));
      expect(cellFeatures(seed, cell, used)).toEqual(fresh);
      expect(Object.isFrozen(fresh)).toBe(true);
    }
    expect(() => cellFeatures(seed, { x: 0, y: 0 }, createSkeletonCache(seed + 1))).toThrow(
      RangeError,
    );
  });
});
