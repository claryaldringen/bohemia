import { describe, expect, it, vi } from 'vitest';
import type { GridCell } from '../../../village/people/world-grid';
import {
  borderGates,
  createSkeletonCache,
  insideWorld,
  isMountain,
  keptTrailPath,
  sideTowards,
  SKELETON,
  skeletonSlice,
  type TrailConnection,
  trailConnectionKind,
  trailEdgeExists,
  trailEdgeRaw,
  trailPath,
  trailPathRaw,
  trailSides,
  trailStops,
  worldMask,
} from '..';

// Tříděná síť stezek (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 6; Martin
// 9. 12. 2026: „Platí to“ na „přes hory se ani nechodí – svět se opouští jen branami“): spojení
// je vnitřní, brána, nebo zrušené; hra vidí jen vnitřní spojení a kus brány po první horu.

const SEEDS = [1, 500_001] as const;
/** Seedy s vnitřním spojením, jehož ohyb vede horami (měření 9. 12. 2026 – po jednom). */
const BENT_SEEDS = [1, 3] as const;

const key = (c: TrailConnection): string => `${c.block.x},${c.block.y},${c.dir}`;
const cellKey = (c: GridCell): string => `${c.x},${c.y}`;
const same = (a: GridCell, b: GridCell): boolean => a.x === b.x && a.y === b.y;

const STEP = { N: [0, 1], E: [1, 0], S: [0, -1], W: [-1, 0] } as const;
const OPPOSITE = { N: 'S', E: 'W', S: 'N', W: 'E' } as const;

/** Spojení syrové sítě, která mohou mít uzel ve vnitřku i v horách (i o blok dál). */
function rawConnectionsAround(worldSeed: number): TrailConnection[] {
  const { minX, maxX, minY, maxY } = worldMask(worldSeed).outer;
  const block = SKELETON.trail.block;
  const out: TrailConnection[] = [];
  for (let x = Math.floor(minX / block) - 2; x <= Math.floor(maxX / block) + 2; x++) {
    for (let y = Math.floor(minY / block) - 2; y <= Math.floor(maxY / block) + 2; y++) {
      for (const dir of ['E', 'N'] as const) {
        if (trailEdgeRaw(worldSeed, { x, y }, dir)) out.push({ block: { x, y }, dir });
      }
    }
  }
  return out;
}

/** Políčka obdélníku vnitřku i hor. */
function outerCells(worldSeed: number): GridCell[] {
  const { minX, maxX, minY, maxY } = worldMask(worldSeed).outer;
  const cells: GridCell[] = [];
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) cells.push({ x, y });
  return cells;
}

describe('tříděná síť stezek', () => {
  it('vnitřní spojení s ohybem přes hory je cut – žádná mapa uvnitř z něj nemá stezku', () => {
    let bent = 0;
    for (const seed of BENT_SEEDS) {
      const inside = (c: GridCell): boolean => insideWorld(seed, c);
      for (const connection of rawConnectionsAround(seed)) {
        const path = trailPathRaw(seed, connection)!;
        if (!inside(path[0]!) || !inside(path[path.length - 1]!) || path.every(inside)) continue;
        bent++;
        expect(trailConnectionKind(seed, connection)).toBe('cut');
        expect(keptTrailPath(seed, connection)).toEqual([]);
        expect(trailPath(seed, connection)).toBeNull();
        expect(trailEdgeExists(seed, connection.block, connection.dir)).toBe(false);
        // spojení se potkají jen v uzlech – mapy mezi uzly stezku nemají vůbec
        for (const c of path.slice(1, -1)) {
          expect(trailSides(seed, c)).toEqual([]);
          expect(trailStops(seed, c).map((s) => s.key)).not.toContain(key(connection));
        }
      }
    }
    expect(bent).toBeGreaterThan(0);
  });

  it.each(SEEDS)(
    'u brány vede stezka od vnitřního uzlu přes přechod do první hory a dál ne (seed %i)',
    (seed) => {
      const cache = createSkeletonCache(seed);
      for (const gate of borderGates(seed)) {
        const { connection } = gate;
        expect(trailConnectionKind(seed, connection)).toBe('gate');
        expect(trailEdgeExists(seed, connection.block, connection.dir)).toBe(true);
        const raw = trailPathRaw(seed, connection)!;
        expect(trailPath(seed, connection)).toEqual(raw);
        const fromInner = same(raw[0]!, gate.inner) ? raw : [...raw].reverse();
        const exit = fromInner.findIndex((c) => !insideWorld(seed, c));
        const kept = keptTrailPath(seed, connection);
        // pořadí jako syrová cesta
        const keptFromInner = same(raw[0]!, gate.inner) ? kept : [...kept].reverse();
        expect(keptFromInner).toEqual(fromInner.slice(0, exit + 1));
        const mountain = fromInner[exit]!;
        expect(isMountain(seed, mountain)).toBe(true);
        expect(same(fromInner[exit - 1]!, gate.crossing)).toBe(true);
        expect(trailSides(seed, gate.crossing)).toContain(sideTowards(gate.crossing, mountain));
        expect(trailSides(seed, mountain)).toContain(sideTowards(mountain, gate.crossing));
        const port = skeletonSlice(seed, gate.crossing, cache)!.trails.find(
          (p) => p.side === sideTowards(gate.crossing, mountain),
        );
        expect(port).toBeDefined();
        // dál za první horou spojení stezku nemá – ani na mapě uvnitř, kam se cesta vrátí
        for (const c of fromInner.slice(exit + 1)) {
          expect(trailStops(seed, c).map((s) => s.key)).not.toContain(key(connection));
          if (insideWorld(seed, c) && !same(c, fromInner[fromInner.length - 1]!)) {
            expect(trailSides(seed, c)).toEqual([]);
          }
        }
        const next = fromInner[exit + 1];
        if (next !== undefined) {
          expect(trailSides(seed, mountain)).not.toContain(sideTowards(mountain, next));
        }
      }
    },
  );

  it.each(SEEDS)('stezka uvnitř nevede k horám jinde než u brány (seed %i)', (seed) => {
    const crossings = new Set(borderGates(seed).map((g) => cellKey(g.crossing)));
    const found = new Set<string>();
    for (const cell of outerCells(seed)) {
      if (!insideWorld(seed, cell)) continue;
      for (const side of trailSides(seed, cell)) {
        const [dx, dy] = STEP[side];
        const near = { x: cell.x + dx, y: cell.y + dy };
        if (insideWorld(seed, near)) continue;
        expect(isMountain(seed, near)).toBe(true);
        expect(crossings.has(cellKey(cell))).toBe(true);
        found.add(`${cellKey(cell)}|${side}`);
      }
    }
    // každá brána má stranu k hoře (dvě brány na jednom přechodu k téže hoře ji sdílejí)
    const expected = new Set(
      borderGates(seed).map((g) => {
        const path = trailPathRaw(seed, g.connection)!;
        const i = path.findIndex((c) => same(c, g.crossing));
        const mountain = [path[i - 1], path[i + 1]].find((c) => c && isMountain(seed, c))!;
        return `${cellKey(g.crossing)}|${sideTowards(g.crossing, mountain)}`;
      }),
    );
    expect(found).toEqual(expected);
  });

  it.each(SEEDS)('sousedé mají na společné hraně stejnou stezku (seed %i)', (seed) => {
    for (const cell of outerCells(seed)) {
      for (const side of trailSides(seed, cell)) {
        const [dx, dy] = STEP[side];
        expect(trailSides(seed, { x: cell.x + dx, y: cell.y + dy })).toContain(OPPOSITE[side]);
      }
    }
  });

  it('za horami (venku) stezka není', () => {
    for (const seed of SEEDS) {
      const { outer } = worldMask(seed);
      for (let x = outer.minX - 30; x <= outer.maxX + 30; x += 3) {
        for (const y of [outer.minY - 5, outer.maxY + 5]) {
          expect(trailSides(seed, { x, y })).toEqual([]);
          expect(trailStops(seed, { x, y })).toEqual([]);
        }
      }
    }
  });

  it('výsledek nezávisí na pořadí dotazů (čerstvý modul, jiné pořadí seedů)', async () => {
    const all = [...BENT_SEEDS, ...SEEDS];
    const snapshot = (
      kind: typeof trailConnectionKind,
      kept: typeof keptTrailPath,
      sides: typeof trailSides,
    ): string =>
      JSON.stringify(
        all.map((seed) =>
          rawConnectionsAround(seed).map((c) => [
            key(c),
            kind(seed, c),
            kept(seed, c).length,
            sides(seed, trailPathRaw(seed, c)![1]!),
          ]),
        ),
      );
    const expected = snapshot(trailConnectionKind, keptTrailPath, trailSides);
    vi.resetModules();
    const fresh = await import('../trail-mask');
    for (const seed of [...all].reverse()) {
      fresh.trailSides(seed, borderGates(seed)[0]!.crossing);
    }
    expect(snapshot(fresh.trailConnectionKind, fresh.keptTrailPath, fresh.trailSides)).toBe(
      expected,
    );
  });
});
