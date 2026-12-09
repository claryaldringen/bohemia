import { describe, expect, it, vi } from 'vitest';
import type { GridCell } from '../../../village/people/world-grid';
import { WORLD_BORDER } from '../../rules-world';
import {
  createSkeletonCache,
  drainTarget,
  riverWidthM,
  upstreamSize,
  worldDrainage,
  type WorldDrainage,
  worldMask,
  type WorldMask,
} from '..';

// Odvodnění nad maskou světa (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 4).

const SEEDS = [1, 2, 500_001];
const STEPS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

/** Políčka oblasti D (vnitřek ∪ hory) seedu – po řádcích obdélníku `outer`. */
function cellsOfD(mask: WorldMask): GridCell[] {
  const cells: GridCell[] = [];
  const { minX, maxX, minY, maxY } = mask.outer;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const cell = { x, y };
      if (mask.inside(cell) || mask.mountain(cell)) cells.push(cell);
    }
  }
  return cells;
}

const inD = (mask: WorldMask, c: GridCell): boolean => mask.inside(c) || mask.mountain(c);
const key = (c: GridCell): string => `${c.x},${c.y}`;
const isOutlet = (d: WorldDrainage, c: GridCell): boolean =>
  d.outlets.some((o) => o.x === c.x && o.y === c.y);

describe('worldDrainage', () => {
  it('každé políčko D odtéká do souseda v D, jen průlom ven (soused venku)', () => {
    for (const seed of SEEDS) {
      const mask = worldMask(seed);
      const d = worldDrainage(seed);
      const fails: string[] = [];
      for (const c of cellsOfD(mask)) {
        const t = d.drain(c);
        if (t === null || Math.abs(t.x - c.x) + Math.abs(t.y - c.y) !== 1) {
          fails.push(`${key(c)} neodtéká k sousedovi`);
        } else if (inD(mask, t) === isOutlet(d, c)) {
          fails.push(`${key(c)} → ${key(t)}: ven jen průlom`);
        }
      }
      expect(fails.slice(0, 5)).toEqual([]);
    }
  });

  it('bez kruhu: z každého políčka D se po odtoku dojde k průlomu do |D| kroků', () => {
    for (const seed of SEEDS) {
      const mask = worldMask(seed);
      const d = worldDrainage(seed);
      const cells = cellsOfD(mask);
      // políčka, ze kterých se k průlomu už došlo – sled z dalších políček se na nich zastaví
      const reaches = new Set<string>(d.outlets.map(key));
      const fails: string[] = [];
      for (const start of cells) {
        const path: string[] = [];
        let cell: GridCell | null = start;
        while (cell !== null && !reaches.has(key(cell)) && path.length <= cells.length) {
          path.push(key(cell));
          cell = d.drain(cell);
          if (cell !== null && !inD(mask, cell)) cell = null;
        }
        if (cell === null || path.length > cells.length)
          fails.push(`${key(start)} k průlomu nedošel`);
        for (const k of path) reaches.add(k);
      }
      expect(fails.slice(0, 5)).toEqual([]);
      expect(reaches.size).toBe(cells.length);
    }
  });

  it('povodí = velikost podstromu', () => {
    for (const seed of SEEDS) {
      const mask = worldMask(seed);
      const d = worldDrainage(seed);
      const cells = cellsOfD(mask);
      // 300 políček rovnoměrně po D a všechny průlomy (největší podstromy)
      const probes = [...d.outlets];
      for (let i = 0; i < 300; i++) probes.push(cells[Math.floor((i * cells.length) / 300)]!);
      for (const probe of probes) {
        let size = 0;
        const stack: GridCell[] = [probe];
        while (stack.length > 0) {
          const c = stack.pop()!;
          size++;
          for (const [dx, dy] of STEPS) {
            const n = { x: c.x + dx, y: c.y + dy };
            const t = d.drain(n);
            if (t !== null && t.x === c.x && t.y === c.y) stack.push(n);
          }
        }
        expect(d.upstream(probe)).toBe(size);
      }
      // průlomy dohromady odvodní celé D
      const total = d.outlets.reduce((sum, o) => sum + d.upstream(o), 0);
      expect(total).toBe(cells.length);
    }
  });

  it('1–3 průlomy na 20 seedech, každý na vnějším kraji hor', () => {
    const counts = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      const mask = worldMask(seed);
      const d = worldDrainage(seed);
      expect(d.outlets.length).toBeGreaterThanOrEqual(1);
      expect(d.outlets.length).toBeLessThanOrEqual(3);
      counts.add(d.outlets.length);
      for (const o of d.outlets) {
        expect(mask.mountain(o)).toBe(true);
        const outside = STEPS.some(([dx, dy]) => !inD(mask, { x: o.x + dx, y: o.y + dy }));
        expect(outside).toBe(true);
        expect(d.height(o)).toBe(0);
      }
    }
    expect([...counts].sort()).toEqual([1, 2, 3]);
  });

  it('mimo D žádný odtok ani povodí, do D nic nepřitéká zvenku', () => {
    for (const seed of SEEDS) {
      const mask = worldMask(seed);
      const d = worldDrainage(seed);
      const { minX, maxX, minY, maxY } = mask.outer;
      for (let y = minY - 2; y <= maxY + 2; y++) {
        for (let x = minX - 2; x <= maxX + 2; x++) {
          const c = { x, y };
          if (inD(mask, c)) continue;
          expect(d.drain(c)).toBeNull();
          expect(d.upstream(c)).toBe(0);
          expect(d.height(c)).toBe(-1);
        }
      }
      expect(drainTarget(seed, { x: 10_000, y: -10_000 })).toBeNull();
      expect(upstreamSize(seed, { x: 10_000, y: -10_000 })).toBe(0);
    }
  });

  it('hory odtékají dovnitř: horské políčko mimo okolí průlomu odtéká k vnitřku nebo k hoře blíž vnitřku', () => {
    // okolí průlomu: hřebenem k průlomu je levněji než přes kotlinu, dokud je průlom blíž než
    // dvojí šířka pásu (cesta dovnitř a zpět ven) – 2 · 5 + 2 mapy
    const near = 2 * WORLD_BORDER.mountainMaps[1] + 2;
    for (const seed of SEEDS) {
      const mask = worldMask(seed);
      const d = worldDrainage(seed);
      // 4-vzdálenost horských políček od vnitřku
      const depth = new Map<string, number>();
      let ring = cellsOfD(mask).filter((c) => mask.inside(c));
      for (const c of ring) depth.set(key(c), 0);
      for (let k = 1; ring.length > 0; k++) {
        const next: GridCell[] = [];
        for (const c of ring) {
          for (const [dx, dy] of STEPS) {
            const n = { x: c.x + dx, y: c.y + dy };
            if (!mask.mountain(n) || depth.has(key(n))) continue;
            depth.set(key(n), k);
            next.push(n);
          }
        }
        ring = next;
      }
      const fails: string[] = [];
      let checked = 0;
      for (const c of cellsOfD(mask)) {
        if (!mask.mountain(c)) continue;
        if (d.outlets.some((o) => Math.abs(o.x - c.x) + Math.abs(o.y - c.y) <= near)) continue;
        checked++;
        const t = d.drain(c)!;
        if (!mask.inside(t) && depth.get(key(t))! >= depth.get(key(c))!) {
          fails.push(`${key(c)} → ${key(t)}`);
        }
      }
      expect(checked).toBeGreaterThan(1000);
      expect(fails.slice(0, 5)).toEqual([]);
    }
  });

  it('výška po proudu klesá, řeka po proudu jen sílí', () => {
    for (const seed of SEEDS) {
      const mask = worldMask(seed);
      const d = worldDrainage(seed);
      for (const c of cellsOfD(mask)) {
        const t = d.drain(c)!;
        if (!inD(mask, t)) continue;
        expect(d.height(t)).toBeLessThan(d.height(c));
        expect(d.upstream(t)).toBeGreaterThan(d.upstream(c));
      }
    }
  });

  it('výsledek nezávisí na pořadí dotazů (čerstvý modul)', async () => {
    const snapshot = (mask: WorldMask, d: WorldDrainage): string => {
      let hash = 0;
      for (const c of cellsOfD(mask)) {
        const t = d.drain(c)!;
        hash = (Math.imul(hash, 31) + d.upstream(c) * 4 + (t.x - c.x + 1) * 2 + (t.y - c.y)) | 0;
      }
      return `${d.outlets.map(key).join(';')}#${hash}`;
    };
    const first = new Map(SEEDS.map((s) => [s, snapshot(worldMask(s), worldDrainage(s))]));
    vi.resetModules();
    const fresh = await import('..');
    for (const seed of [...SEEDS].reverse()) {
      // dotaz na výřez dřív než na odvodnění – mezipaměť se naplní jinou cestou
      fresh.skeletonSlice(seed, { x: 3, y: -4 }, fresh.createSkeletonCache(seed));
      expect(snapshot(fresh.worldMask(seed), fresh.worldDrainage(seed))).toBe(first.get(seed));
    }
  });

  it('upstreamSize se sdílenou mezipamětí i bez ní dá totéž', () => {
    const cache = createSkeletonCache(1);
    for (const c of [
      { x: 0, y: 0 },
      { x: 40, y: -30 },
      { x: -70, y: 12 },
    ]) {
      expect(upstreamSize(1, c, cache)).toBe(upstreamSize(1, c));
    }
  });
});

describe('riverWidthM', () => {
  it('pod minUpstream null, pak 25–45 m podle prahů', () => {
    expect(riverWidthM(0)).toBeNull();
    expect(riverWidthM(59)).toBeNull();
    expect(riverWidthM(60)).toBe(25);
    expect(riverWidthM(84)).toBe(25);
    expect(riverWidthM(85)).toBe(30);
    expect(riverWidthM(120)).toBe(35);
    expect(riverWidthM(209)).toBe(35);
    expect(riverWidthM(210)).toBe(40);
    expect(riverWidthM(499)).toBe(40);
    expect(riverWidthM(500)).toBe(45);
    expect(riverWidthM(30_000)).toBe(45);
  });
});
