import { describe, expect, it } from 'vitest';
import { length2 } from '../../det-math';
import {
  generateAcceptedLandscape,
  generateLandscape,
  generateLandscapeAttempt,
} from '../../generate';
import { MOUNTAIN_PASS, PASS_STREAM } from '../../premium/relief';
import { RIVER } from '../../premium/river';
import { createRandom } from '../../random';
import { terrainStart } from '../../terrain';
import {
  CURRENT_LAYER_VERSIONS,
  LANDSCAPE_SIZE,
  type Landscape,
  type LayerVersions,
  type StreamPoint,
} from '../../types';
import { portTile } from '../ports-map';
import { planRiverCourses } from '../river-course';
import { mountainWallZones, WALL_NONE } from '../mountain-wall';
import { mountainPassEntries } from '../pass-entry';
import { MOUNTAIN_WALL } from '../rules-map';
import { generateSkeletonTerrain, type SkeletonTerrainOptions } from '../terrain';
import type { MapSide, SkeletonRiverPort, SkeletonSlice } from '../types';

const SIZE = LANDSCAPE_SIZE;
const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };

const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });

const slice = (...rivers: SkeletonRiverPort[]): SkeletonSlice => ({ world: 1, rivers, trails: [] });

const RIVER_CASES: Record<string, SkeletonSlice> = {
  rovně: slice(port('N', 60, 35, 'in'), port('S', 70, 35, 'out')),
  ohyb: slice(port('S', 90, 30, 'out'), port('W', 40, 30, 'in')),
  soutok: slice(port('N', 50, 40, 'in'), port('E', 64, 25, 'in'), port('S', 80, 45, 'out')),
  pramen: slice(port('S', 64, 25, 'out')),
};

const TRAIL: SkeletonSlice = {
  world: 1,
  rivers: [],
  trails: [
    { side: 'E', at: 40 },
    { side: 'W', at: 90 },
  ],
};

const edgeDistance = (p: { x: number; y: number }): number =>
  Math.min(p.x, p.y, SIZE - 1 - p.x, SIZE - 1 - p.y);

/** Vzdálenost bodu od vody řek (osa minus polovina šířky v nejbližším bodě, políčka). */
function riverGap(
  rivers: readonly (readonly StreamPoint[])[],
  p: { x: number; y: number },
): number {
  let best = Infinity;
  for (const course of rivers) {
    for (const q of course) {
      const half = Math.max(q.halfWidthLeft, q.halfWidthRight);
      best = Math.min(best, length2(q.x - p.x, q.y - p.y) - half);
    }
  }
  return best;
}

describe('terén mapy z kostry', () => {
  it('bez výřezu (null) bit po bitu jako dřív', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const dry = generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS);
      expect(generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS, undefined, null)).toEqual(dry);
      expect('skeleton' in dry).toBe(false);
      expect('rivers' in dry).toBe(false);
    }
  });

  it('výřez jen se stezkou – terén suché mapy, krajina nese výřez', () => {
    for (const seed of [1, 2, 3]) {
      const dry = generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS);
      const trail = generateLandscapeAttempt(seed, SKELETON, undefined, TRAIL);
      expect(trail.heights).toEqual(dry.heights);
      expect(trail.surface).toEqual(dry.surface);
      expect(trail.fertility).toEqual(dry.fertility);
      expect(trail.skeleton).toEqual(TRAIL);
      expect('rivers' in trail).toBe(false);
    }
  });

  it('verze skeleton bez výřezu i výřez bez verze → RangeError', () => {
    const river = RIVER_CASES.rovně!;
    expect(() => generateLandscapeAttempt(1, SKELETON)).toThrow(RangeError);
    expect(() => generateLandscapeAttempt(1, SKELETON, undefined, null)).toThrow(RangeError);
    expect(() => generateLandscapeAttempt(1, CURRENT_LAYER_VERSIONS, undefined, river)).toThrow(
      RangeError,
    );
    expect(() => generateLandscape(1, CURRENT_LAYER_VERSIONS, undefined, TRAIL)).toThrow(
      RangeError,
    );
    expect(() => generateLandscape(1, SKELETON)).toThrow(RangeError);
    // Prázdný výřez = suchá mapa (bez verze projde, s verzí ne).
    const empty: SkeletonSlice = { world: 1, rivers: [], trails: [] };
    expect(generateLandscapeAttempt(1, CURRENT_LAYER_VERSIONS, undefined, empty)).toEqual(
      generateLandscapeAttempt(1, CURRENT_LAYER_VERSIONS),
    );
    expect(() => generateLandscapeAttempt(1, SKELETON, undefined, empty)).toThrow(RangeError);
  });

  it('prémiový typ na mapě z kostry s průchodem 1 (bez premium: 2) → RangeError', () => {
    expect(() => generateLandscape(1, SKELETON, 'confluence', RIVER_CASES.rovně!)).toThrow(
      RangeError,
    );
  });

  describe.each(Object.keys(RIVER_CASES))('výřez s řekou – %s', (name) => {
    const s = RIVER_CASES[name]!;
    const landscapes: Landscape[] = [1, 2, 3].map((seed) =>
      generateLandscape(seed, SKELETON, undefined, s),
    );

    it('krajina nese výřez a řeky kostry (hlavní tok a přítok za každý další vtok)', () => {
      const inflows = s.rivers.filter((p) => p.flow === 'in').length;
      for (const l of landscapes) {
        expect(l.skeleton).toEqual(s);
        expect(l.rivers!.length - (l.riverArms?.length ?? 0)).toBe(Math.max(1, inflows));
        expect('river' in l).toBe(false);
      }
    });

    it('potok začíná na okraji a končí u vody řeky (u pramene u počátku řeky)', () => {
      for (const l of landscapes) {
        const first = l.stream[0]!;
        const last = l.stream.at(-1)!;
        expect(edgeDistance(first)).toBeLessThan(0.5);
        // Jen začátek leží na okraji – dál od něj potok podél okraje nevede.
        for (const p of l.stream.slice(6)) expect(edgeDistance(p)).toBeGreaterThanOrEqual(0.5);
        expect(edgeDistance(last)).toBeGreaterThanOrEqual(2);
        const rivers = l.rivers!;
        if (s.rivers.some((p) => p.flow === 'in')) {
          expect(riverGap(rivers, last)).toBeLessThanOrEqual(2);
        } else {
          const source = rivers[0]![0]!;
          expect(length2(source.x - last.x, source.y - last.y)).toBeLessThanOrEqual(2 + 1.5);
        }
      }
    });

    it('ústí potoka aspoň 20 políček od bodů řeky na okraji', () => {
      for (const l of landscapes) {
        const first = l.stream[0]!;
        for (const p of s.rivers) {
          const tile = portTile(p.side, p.at, SIZE);
          expect(length2(tile.x - first.x, tile.y - first.y)).toBeGreaterThanOrEqual(19.5);
        }
      }
    });

    it(`ves leží aspoň ${RIVER.villageMinCells} políček od každého bodu os řek`, () => {
      for (const l of landscapes) {
        for (const course of l.rivers!) {
          for (const p of course) {
            const d = length2(p.x - l.villageSite.x, p.y - l.villageSite.y);
            expect(d).toBeGreaterThanOrEqual(RIVER.villageMinCells);
          }
        }
      }
    });

    it('řeka má spád – hladina po proudu neroste a na výtoku je níž než na začátku', () => {
      for (const l of landscapes) {
        for (const course of l.rivers!) {
          for (let k = 1; k < course.length; k++) {
            expect(course[k]!.level).toBeLessThanOrEqual(course[k - 1]!.level + 1e-6);
          }
        }
        const main = l.rivers![0]!;
        expect(main[0]!.level - main.at(-1)!.level).toBeGreaterThan(1);
      }
    });

    it('hladina potoka v ústí není pod hladinou řeky', () => {
      for (const l of landscapes) {
        const last = l.stream.at(-1)!;
        let nearest = l.rivers![0]![0]!;
        for (const course of l.rivers!) {
          for (const q of course) {
            if (
              length2(q.x - last.x, q.y - last.y) < length2(nearest.x - last.x, nearest.y - last.y)
            )
              nearest = q;
          }
        }
        expect(last.level).toBeGreaterThanOrEqual(nearest.level - 1e-3);
      }
    });
  });
});

describe('soutok u rohu mapy', () => {
  it('hlavní tok W 24 → S 24 s přítokem z východu – trasa vede u každého seedu', () => {
    const corner = slice(
      port('W', 24, 40, 'in'),
      port('S', 24, 45, 'out'),
      port('E', 64, 25, 'in'),
    );
    for (let seed = 1; seed <= 10; seed++) {
      const { heights } = terrainStart(seed, SIZE);
      const plans = planRiverCourses(heights, SIZE, corner, createRandom(seed));
      expect(plans, `seed ${seed}`).not.toBeNull();
      expect(plans).toHaveLength(2);
    }
  });
});

// Stěna hor na okrajové mapě (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 9): masiv
// podél strany k horám, v mezeře u bodu stezky a řeky údolí do úrovně okolí; ves i potok mimo stěnu.
describe('stěna hor na okrajové mapě', () => {
  const WALL_TRAIL: SkeletonSlice = {
    world: 1,
    rivers: [],
    trails: [
      { side: 'N', at: 64 },
      { side: 'S', at: 60 },
    ],
    mountains: ['N'],
  };
  const heightAt = (heights: Float32Array, x: number, y: number): number => heights[y * SIZE + x]!;
  /** Hloubka políčka od strany mapy (sever = poslední řádek, východ = poslední sloupec). */
  const depthFrom = (side: MapSide, p: { x: number; y: number }): number =>
    side === 'N' ? SIZE - 1 - p.y : side === 'S' ? p.y : side === 'E' ? SIZE - 1 - p.x : p.x;

  it('strana N k horám: výška u okraje mimo mezeru o ≥ 60 m nad úpatím, v mezeře u stezky ne', () => {
    const foot = SIZE - 1 - MOUNTAIN_WALL.footprintCells;
    for (const seed of [1, 2, 3]) {
      const { heights } = generateSkeletonTerrain(seed, 2, WALL_TRAIL);
      for (const x of [12, 30, 100, 116]) {
        const rise = heightAt(heights, x, SIZE - 1) - heightAt(heights, x, foot);
        expect(rise, `seed ${seed}, x ${x}`).toBeGreaterThanOrEqual(60);
      }
      // Mezera u bodu stezky N64: dno údolí do úrovně okolí.
      const gap = heightAt(heights, 64, SIZE - 1) - heightAt(heights, 64, foot);
      expect(gap, `seed ${seed}, mezera`).toBeLessThan(30);
    }
  });

  it('ves aspoň villageEdgeCells od strany k horám, potok nezačíná ani nekončí na ní', () => {
    const cases: SkeletonSlice[] = [
      { world: 1, rivers: [], trails: [], mountains: ['N'] },
      { world: 1, rivers: [], trails: [], mountains: ['N', 'E'] },
      { world: 1, rivers: [], trails: [], mountains: ['W'] },
      { ...slice(port('N', 60, 35, 'in'), port('S', 70, 35, 'out')), mountains: ['S'] },
    ];
    for (const s of cases) {
      for (const seed of [1, 2]) {
        const { landscape: l } = generateAcceptedLandscape(seed, SKELETON, undefined, s);
        const label = `${s.mountains!.join('')}, seed ${seed}`;
        const first = l.stream[0]!;
        const last = l.stream.at(-1)!;
        for (const side of s.mountains!) {
          expect(depthFrom(side, l.villageSite), label).toBeGreaterThanOrEqual(
            MOUNTAIN_WALL.villageEdgeCells,
          );
          expect(depthFrom(side, first), label).toBeGreaterThan(1);
          expect(depthFrom(side, last), label).toBeGreaterThan(1);
        }
      }
    }
  });

  it('výřez bez mountains – terén bit po bitu jako dřív', () => {
    const cases: SkeletonSlice[] = [TRAIL, RIVER_CASES.rovně!, RIVER_CASES.pramen!];
    for (const s of cases) {
      for (const seed of [1, 2]) {
        const before = generateSkeletonTerrain(seed, 2, s);
        const empty = generateSkeletonTerrain(seed, 2, { ...s, mountains: [] });
        expect(empty.heights).toEqual(before.heights);
        expect(empty.water).toEqual(before.water);
        expect(empty.villageSite).toEqual(before.villageSite);
      }
    }
    // Suchá mapa bez hor = terén průměrné krajiny.
    const dry = generateLandscapeAttempt(4, CURRENT_LAYER_VERSIONS);
    const trail = generateLandscapeAttempt(4, SKELETON, undefined, { ...TRAIL, mountains: [] });
    expect(trail.heights).toEqual(dry.heights);
  });
});

describe('průsmyk brány u hor', () => {
  /** Volby terénu průsmyku na kostře (`premium/mountain-pass.ts` – `skeletonTerrainOptions`). */
  const PASS: SkeletonTerrainOptions = {
    passStream: {
      stream: PASS_STREAM,
      trailGapCells: MOUNTAIN_PASS.trailGapCells,
      cornerGapCells: MOUNTAIN_PASS.cornerGapCells,
    },
  };
  // Stezka zevnitř (N58) k horám (S70) – jako `brána-hory` v pásmu.
  const GATE: SkeletonSlice = {
    world: 1,
    rivers: [],
    trails: [
      { side: 'N', at: 58 },
      { side: 'S', at: 70 },
    ],
    mountains: ['S'],
  };
  // Bod stezky k horám u rohu (S20 < cornerGapCells) – průsmyk jen u W64.
  const CORNER: SkeletonSlice = {
    world: 1,
    rivers: [],
    trails: [
      { side: 'S', at: 20 },
      { side: 'W', at: 64 },
    ],
    mountains: ['S'],
  };
  const heightAt = (heights: Float32Array, x: number, y: number): number => heights[y * SIZE + x]!;
  /** Převýšení okraje S nad úpatím stěny (y = footprintCells) ve sloupci x. */
  const southRise = (heights: Float32Array, x: number): number =>
    heightAt(heights, x, 0) - heightAt(heights, x, MOUNTAIN_WALL.footprintCells);
  /** FNV otisk výšek, vody a místa vsi. */
  const terrainHash = (t: ReturnType<typeof generateSkeletonTerrain>): string => {
    let h = 0x811c9dc5;
    for (const a of [t.heights, t.water, [t.villageSite.x, t.villageSite.y]]) {
      const bytes = new Uint8Array(Float64Array.from(a).buffer);
      for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i]!, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  };

  it('body průlomu na straně hor – jen samotný bod stezky na straně z mountains, dost daleko od rohu', () => {
    expect(mountainPassEntries(GATE, SIZE, MOUNTAIN_PASS.cornerGapCells)).toEqual([
      { side: 'S', at: 70 },
    ]);
    expect(mountainPassEntries(CORNER, SIZE, MOUNTAIN_PASS.cornerGapCells)).toEqual([]);
    expect(
      mountainPassEntries(
        { world: 1, rivers: [], trails: GATE.trails },
        SIZE,
        MOUNTAIN_PASS.cornerGapCells,
      ),
    ).toEqual([]);
  });

  it('brána s horami na S: průlom průsmyku na straně S u bodu stezky S, stěna tam nestojí', () => {
    for (const seed of [1, 2, 3, 4]) {
      const t = generateSkeletonTerrain(seed, 2, GATE, PASS);
      // Pramen `trailGapCells` od bodu stezky S70 ke středu strany.
      const source = t.stream[0]!;
      expect(Math.round(source.y), `seed ${seed}`).toBe(0);
      expect(Math.round(source.x), `seed ${seed}`).toBe(70 - MOUNTAIN_PASS.trailGapCells);
      // Jeden masiv – průsmyku (staví ho typ na hotový terén); stěna hor na straně průlomu
      // nevyroste, okraj S jen s náběhem terénu k průlomu.
      for (const x of [12, 30, 110]) {
        expect(southRise(t.heights, x), `seed ${seed}, x ${x}`).toBeLessThan(
          PASS_STREAM.riseM[1] + 20,
        );
      }
    }
  });

  it('bod stezky k horám u rohu: průsmyk losem jinde, mezera u stezky k horám zůstane', () => {
    const zones = mountainWallZones(CORNER, SIZE);
    for (const x of [10, 20, 30]) expect(zones[x]).toBe(WALL_NONE);
    for (const seed of [1, 2, 3]) {
      const t = generateSkeletonTerrain(seed, 2, CORNER, PASS);
      // Průlom u W64 – pramen na okraji W.
      expect(Math.round(t.stream[0]!.x), `seed ${seed}`).toBe(0);
      // Stěna na straně S stojí, v mezeře u bodu stezky S20 údolí.
      for (const x of [60, 100]) {
        expect(southRise(t.heights, x), `seed ${seed}, x ${x}`).toBeGreaterThanOrEqual(60);
      }
      expect(southRise(t.heights, 20), `seed ${seed}, mezera`).toBeLessThan(30);
    }
  });

  it('výřez bez mountains – volba průlomu a terén průsmyku bit po bitu jako dřív', () => {
    const severJih: SkeletonSlice = {
      world: 1,
      rivers: [],
      trails: [
        { side: 'N', at: 80 },
        { side: 'S', at: 50 },
      ],
    };
    // Otisky spočítané před Úlohou 11 (9. 12. 2026).
    const cases: [SkeletonSlice, number, string][] = [
      [severJih, 1, '0e887159'],
      [severJih, 2, '74684192'],
      [TRAIL, 1, '114b7b52'],
      [TRAIL, 2, '55d98728'],
    ];
    for (const [s, seed, hash] of cases) {
      expect(terrainHash(generateSkeletonTerrain(seed, 2, s, PASS))).toBe(hash);
      expect(terrainHash(generateSkeletonTerrain(seed, 2, { ...s, mountains: [] }, PASS))).toBe(
        hash,
      );
    }
  });
});
