import { describe, expect, it } from 'vitest';
import {
  checkBand,
  CURRENT_LAYER_VERSIONS,
  generateLandscapeAttempt,
  MAX_ATTEMPTS,
  SKELETON_LAYER_VERSION,
  SURFACE_CODES,
  type Landscape,
  type LayerVersions,
  type SkeletonSlice,
  type StreamPoint,
} from '../..';
import { distanceToMask } from '../../grid';
import { SIDE_ARMS } from '../side-arms';

// Slepá ramena a ostrůvky map s řekou kostry (landscape.md – Slepá ramena a ostrůvky, Martin
// 17. 12. 2026) – na přijatých krajinách ukázkových výřezů.

const VERSIONS: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: SKELETON_LAYER_VERSION };
const STRAIGHT: SkeletonSlice = {
  world: 1,
  rivers: [
    { side: 'N', at: 60, widthM: 35, flow: 'in' },
    { side: 'S', at: 70, widthM: 35, flow: 'out' },
  ],
  trails: [],
};
const JUNCTION: SkeletonSlice = {
  world: 1,
  rivers: [
    { side: 'N', at: 50, widthM: 40, flow: 'in' },
    { side: 'E', at: 64, widthM: 25, flow: 'in' },
    { side: 'S', at: 80, widthM: 45, flow: 'out' },
  ],
  trails: [],
};

function accepted(slice: SkeletonSlice, seed: number): Landscape {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const l = generateLandscapeAttempt(seed * 1_000 + attempt, VERSIONS, undefined, slice);
    if (checkBand(l, VERSIONS).ok) return l;
  }
  throw new Error(`Seed ${seed} nemá přijatou krajinu.`);
}

const MAPS = [STRAIGHT, JUNCTION].flatMap((slice) =>
  Array.from({ length: 8 }, (_, seed) => accepted(slice, seed)),
);

const lengthM = (course: readonly StreamPoint[], cellM: number): number =>
  course.reduce((sum, p, k) => {
    const q = course[Math.max(0, k - 1)]!;
    return sum + Math.hypot(p.x - q.x, p.y - q.y) * cellM;
  }, 0);

/** Políčka vody spojená s políčkem `start` (i rohem). */
function waterBody(l: Landscape, start: number): Set<number> {
  const seen = new Set([start]);
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    const x = i % l.size;
    const y = Math.floor(i / l.size);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= l.size || ny >= l.size) continue;
        const n = ny * l.size + nx;
        if (l.surface[n] !== SURFACE_CODES.water || seen.has(n)) continue;
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen;
}

const tileOf = (l: Landscape, p: { x: number; y: number }): number =>
  Math.round(p.y) * l.size + Math.round(p.x);

/** Ramena druhu `kind` se svou mapou. */
const armsOf = (kind: 'cutoff' | 'island'): { l: Landscape; course: readonly StreamPoint[] }[] =>
  MAPS.flatMap((l) =>
    (l.riverArms ?? [])
      .filter((a) => a.kind === kind)
      .map((a) => ({ l, course: l.rivers![a.river]! })),
  );

describe('slepá ramena a ostrůvky map s řekou', () => {
  it('většina map má slepé rameno a aspoň některé ostrůvek, nikdy víc než dvě a dva', () => {
    const counts = MAPS.map((l) => ({
      cutoff: (l.riverArms ?? []).filter((a) => a.kind === 'cutoff').length,
      island: (l.riverArms ?? []).filter((a) => a.kind === 'island').length,
    }));
    expect(counts.filter((c) => c.cutoff > 0).length).toBeGreaterThanOrEqual(MAPS.length * 0.6);
    expect(counts.filter((c) => c.island > 0).length).toBeGreaterThanOrEqual(MAPS.length * 0.3);
    expect(Math.max(...counts.map((c) => c.cutoff))).toBeLessThanOrEqual(2);
    expect(Math.max(...counts.map((c) => c.island))).toBeLessThanOrEqual(2);
  });

  it('slepé rameno: stojatá voda 130–380 m dlouhá, s řekou nespojená, u ní jen louka', () => {
    for (const { l, course } of armsOf('cutoff')) {
      const m = lengthM(course, l.cellSizeM);
      expect(m).toBeGreaterThan(130);
      expect(m).toBeLessThan(380);
      const levels = course.map((p) => p.level);
      expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(1e-3);
      const body = waterBody(l, tileOf(l, course[course.length >> 1]!));
      for (const other of [l.stream, ...l.rivers!.filter((c) => c !== course)]) {
        for (const p of other) expect(body.has(tileOf(l, p))).toBe(false);
      }
      const mask = new Uint8Array(l.size * l.size);
      for (const i of body) mask[i] = 1;
      const distance = distanceToMask(mask, l.size);
      for (let i = 0; i < mask.length; i++) {
        if (mask[i] || distance[i]! >= 1.9) continue;
        expect(l.surface[i]).toBe(SURFACE_CODES.meadow);
        // rovná niva – břeh nejvýš 1,5 m nad hladinou
        expect(l.heights[i]! - levels[0]!).toBeLessThan(1.5);
      }
    }
  });

  it('ostrůvek: malá souš uzavřená vodou řeky a ramene 0,5–1,5 m nad hladinou', () => {
    for (const { l, course } of armsOf('island')) {
      const body = waterBody(l, tileOf(l, course[course.length >> 1]!));
      expect(body.has(tileOf(l, l.rivers![0]![0]!))).toBe(true);
      expect(course.some((p) => p.shallow)).toBe(true);
      // souš do 3 políček od středu ramene, ze které se po souši nedá odejít
      const middle = course[course.length >> 1]!;
      const land: number[][] = [];
      const seen = new Set<number>();
      for (let y = Math.round(middle.y) - 3; y <= Math.round(middle.y) + 3; y++) {
        for (let x = Math.round(middle.x) - 3; x <= Math.round(middle.x) + 3; x++) {
          const start = y * l.size + x;
          if (l.surface[start] === SURFACE_CODES.water || seen.has(start)) continue;
          const queue = [start];
          seen.add(start);
          for (let q = 0; q < queue.length; q++) {
            const i = queue[q]!;
            const cx = i % l.size;
            const cy = Math.floor(i / l.size);
            if (cx === 0 || cy === 0 || cx === l.size - 1 || cy === l.size - 1) continue;
            for (const n of [i - 1, i + 1, i - l.size, i + l.size]) {
              if (l.surface[n] === SURFACE_CODES.water || seen.has(n)) continue;
              seen.add(n);
              queue.push(n);
            }
          }
          land.push(queue);
        }
      }
      const island = land.find(
        (cells) =>
          cells.length >= SIDE_ARMS.islandCells[0] && cells.length <= SIDE_ARMS.islandCells[1],
      );
      expect(island).toBeDefined();
      // hladina na horním konci ramene
      const level = course[0]!.level;
      for (const i of island!) {
        expect(l.heights[i]! - level).toBeGreaterThan(0.49);
        expect(l.heights[i]! - level).toBeLessThan(1.51);
      }
    }
  });

  it('ramena drží odstup od vsi, brodů řeky a potoka', () => {
    for (const { l, course } of [...armsOf('cutoff'), ...armsOf('island')]) {
      const fords = [l.stream, l.rivers![0]!].flatMap((c) => c.filter((p) => p.shallow));
      for (const p of course) {
        expect(Math.hypot(p.x - l.villageSite.x, p.y - l.villageSite.y)).toBeGreaterThan(10);
        for (const f of fords) expect(Math.hypot(p.x - f.x, p.y - f.y)).toBeGreaterThan(7);
      }
    }
  });
});
