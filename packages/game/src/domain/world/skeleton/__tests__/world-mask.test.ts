import { describe, expect, it, vi } from 'vitest';
import type { MapSide } from '../../../landscape/skeleton/types';
import type { GridCell } from '../../../village/people/world-grid';
import { WORLD_BORDER } from '../../rules-world';
import {
  borderRadiusAt,
  circleShape,
  isMountain,
  mountainSides,
  worldBounds,
  worldMask,
  type WorldMask,
  worldShape,
} from '../world-mask';

// Maska světa (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 1–3): vnitřek kotliny,
// pás hor 2–5 map a venku – čistá funkce seedu světa.

const SEEDS = [1, 2, 3, 500_001, 20_270_101] as const;

const STEP: Readonly<Record<MapSide, GridCell>> = {
  N: { x: 0, y: 1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: -1 },
  W: { x: -1, y: 0 },
};
const SIDES = ['N', 'E', 'S', 'W'] as const;

/** Všechna políčka obdélníku `outer` rozšířeného o `pad`. */
function* cellsAround(mask: WorldMask, pad: number): Generator<GridCell> {
  const { minX, maxX, minY, maxY } = mask.outer;
  for (let y = minY - pad; y <= maxY + pad; y++) {
    for (let x = minX - pad; x <= maxX + pad; x++) yield { x, y };
  }
}

/** 4-vzdálenost políčka od vnitřku (BFS) – jen do `limit`, dál `Infinity`. */
function distanceToInside(mask: WorldMask, cell: GridCell, limit: number): number {
  let frontier = [cell];
  const seen = new Set([`${cell.x},${cell.y}`]);
  for (let d = 0; d <= limit; d++) {
    if (frontier.some((c) => mask.inside(c))) return d;
    const next: GridCell[] = [];
    for (const c of frontier) {
      for (const side of SIDES) {
        const n = { x: c.x + STEP[side].x, y: c.y + STEP[side].y };
        const k = `${n.x},${n.y}`;
        if (seen.has(k)) continue;
        seen.add(k);
        next.push(n);
      }
    }
    frontier = next;
  }
  return Infinity;
}

describe('maska světa', () => {
  it('uvnitř 29 000–33 000 map, (0, 0) uvnitř', () => {
    for (const seed of SEEDS) {
      const m = worldMask(seed);
      expect(m.inside({ x: 0, y: 0 })).toBe(true);
      expect(m.insideCount).toBeGreaterThanOrEqual(29_000);
      expect(m.insideCount).toBeLessThanOrEqual(33_000);
    }
  });

  it('poloměr 85–115: políčko ve vzdálenosti ≤ 84 uvnitř, ≥ 116 ne', () => {
    for (const seed of SEEDS) {
      const m = worldMask(seed);
      let count = 0;
      for (const c of cellsAround(m, 2)) {
        const d2 = c.x * c.x + c.y * c.y;
        if (d2 <= 84 * 84) expect(m.inside(c)).toBe(true);
        if (d2 >= 116 * 116) expect(m.inside(c)).toBe(false);
        if (m.inside(c)) count++;
      }
      expect(count).toBe(m.insideCount);
      for (let i = 0; i < 360; i++) {
        const r = borderRadiusAt(seed, (i / 360) * 2 * Math.PI);
        expect(r).toBeGreaterThanOrEqual(WORLD_BORDER.radius.minMaps);
        expect(r).toBeLessThanOrEqual(WORLD_BORDER.radius.maxMaps);
      }
    }
  });

  it('vnitřek 4-souvislý a bez děr', () => {
    for (const seed of SEEDS) {
      const m = worldMask(seed);
      // BFS uvnitř z (0, 0) pokryje celý vnitřek.
      const seenIn = new Set(['0,0']);
      const queue: GridCell[] = [{ x: 0, y: 0 }];
      while (queue.length > 0) {
        const c = queue.pop() as GridCell;
        for (const side of SIDES) {
          const n = { x: c.x + STEP[side].x, y: c.y + STEP[side].y };
          const k = `${n.x},${n.y}`;
          if (seenIn.has(k) || !m.inside(n)) continue;
          seenIn.add(k);
          queue.push(n);
        }
      }
      expect(seenIn.size).toBe(m.insideCount);
      // BFS venku od rámu `outer + 1` pokryje vše mimo vnitřek.
      const { minX, maxX, minY, maxY } = m.outer;
      const inFrame = (c: GridCell): boolean =>
        c.x >= minX - 1 && c.x <= maxX + 1 && c.y >= minY - 1 && c.y <= maxY + 1;
      const seenOut = new Set<string>();
      const out: GridCell[] = [];
      for (const c of cellsAround(m, 1)) {
        if (c.x === minX - 1 || c.x === maxX + 1 || c.y === minY - 1 || c.y === maxY + 1) {
          seenOut.add(`${c.x},${c.y}`);
          out.push(c);
        }
      }
      while (out.length > 0) {
        const c = out.pop() as GridCell;
        for (const side of SIDES) {
          const n = { x: c.x + STEP[side].x, y: c.y + STEP[side].y };
          const k = `${n.x},${n.y}`;
          if (seenOut.has(k) || !inFrame(n) || m.inside(n)) continue;
          seenOut.add(k);
          out.push(n);
        }
      }
      const frameCells = (maxX - minX + 3) * (maxY - minY + 3);
      expect(seenOut.size + m.insideCount).toBe(frameCells);
    }
  });

  it('žádná mapa uvnitř nemá hory naproti sobě', () => {
    for (const seed of SEEDS) {
      const m = worldMask(seed);
      let border = 0;
      for (const c of cellsAround(m, 0)) {
        const sides = mountainSides(seed, c);
        if (!m.inside(c)) {
          expect(sides).toEqual([]);
          continue;
        }
        if (sides.length > 0) border++;
        expect(sides.includes('N') && sides.includes('S')).toBe(false);
        expect(sides.includes('E') && sides.includes('W')).toBe(false);
      }
      expect(border).toBeGreaterThan(400);
    }
  });

  it('každý soused vnitřku mimo vnitřek je hora; hora je 1–5 map od vnitřku', () => {
    const [minW, maxW] = WORLD_BORDER.mountainMaps;
    for (const seed of SEEDS) {
      const m = worldMask(seed);
      for (const c of cellsAround(m, 1)) {
        if (m.inside(c)) {
          expect(m.mountain(c)).toBe(false);
          for (const side of SIDES) {
            const n = { x: c.x + STEP[side].x, y: c.y + STEP[side].y };
            if (!m.inside(n)) expect(m.mountain(n)).toBe(true);
          }
          continue;
        }
        if (!m.mountain(c)) {
          // Venku: dál než nejmenší šířka pásu.
          expect(distanceToInside(m, c, minW)).toBeGreaterThan(minW);
          continue;
        }
        expect(isMountain(seed, c)).toBe(true);
        const d = distanceToInside(m, c, maxW);
        expect(d).toBeGreaterThanOrEqual(1);
        expect(d).toBeLessThanOrEqual(maxW);
      }
    }
  });

  it('pás hor široký 2–5: z každé hraniční mapy ven aspoň 2 horská políčka po sobě', () => {
    const [minW] = WORLD_BORDER.mountainMaps;
    for (const seed of SEEDS) {
      const m = worldMask(seed);
      let widths = new Set<number>();
      for (const c of cellsAround(m, 0)) {
        for (const side of mountainSides(seed, c)) {
          let run = 0;
          let at = c;
          for (;;) {
            at = { x: at.x + STEP[side].x, y: at.y + STEP[side].y };
            if (!m.mountain(at)) break;
            run++;
          }
          expect(run).toBeGreaterThanOrEqual(minW);
          widths = widths.add(run);
        }
      }
      // Šířka se podél hranice mění.
      expect(widths.size).toBeGreaterThan(1);
    }
  });

  it('obdélníky: vnitřek uvnitř obdélníku hor, oba obsahují (0, 0)', () => {
    for (const seed of SEEDS) {
      const m = worldMask(seed);
      expect(worldShape(seed)).toBe(m);
      expect(worldBounds(seed)).toBe(m.bounds);
      expect(m.outer.minX).toBeLessThan(m.bounds.minX);
      expect(m.outer.maxX).toBeGreaterThan(m.bounds.maxX);
      expect(m.outer.minY).toBeLessThan(m.bounds.minY);
      expect(m.outer.maxY).toBeGreaterThan(m.bounds.maxY);
      expect(m.bounds.minX).toBeGreaterThanOrEqual(-WORLD_BORDER.radius.maxMaps);
      expect(m.bounds.maxX).toBeLessThanOrEqual(WORLD_BORDER.radius.maxMaps);
    }
  });

  it('výsledek nezávisí na pořadí dotazů (čerstvý modul, jiné pořadí seedů)', async () => {
    const snapshot = (m: WorldMask): string => {
      const parts: string[] = [];
      for (const c of cellsAround(m, 1)) {
        parts.push(m.inside(c) ? '2' : m.mountain(c) ? '1' : '0');
      }
      return `${JSON.stringify(m.outer)}${parts.join('')}`;
    };
    const first = new Map(SEEDS.map((s) => [s, snapshot(worldMask(s))]));
    vi.resetModules();
    const fresh = await import('../world-mask');
    for (const seed of [...SEEDS].reverse()) {
      expect(snapshot(fresh.worldMask(seed))).toBe(first.get(seed));
    }
  });

  it('kruh malého světa', () => {
    const shape = circleShape(3);
    expect(shape.bounds).toEqual({ minX: -3, maxX: 3, minY: -3, maxY: 3 });
    expect(shape.inside({ x: 3, y: 0 })).toBe(true);
    expect(shape.inside({ x: 2, y: 2 })).toBe(true);
    expect(shape.inside({ x: 3, y: 1 })).toBe(false);
  });
});
