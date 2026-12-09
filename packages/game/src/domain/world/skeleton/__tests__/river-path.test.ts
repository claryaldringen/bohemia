import { describe, expect, it } from 'vitest';
import type { GridCell } from '../../../village/people/world-grid';
import {
  createSkeletonCache,
  drainTarget,
  riverPath,
  riverWidthM,
  upstreamSize,
  worldDrainage,
} from '..';

// Cesta člunu mezi mapami po kostře (plán Monoxyly a molo, Úloha 2): po proudu sledem odtoků,
// proti proudu opačně, jinak nic.

const SEED = 7;

function hasRiver(cell: GridCell): boolean {
  return riverWidthM(upstreamSize(SEED, cell)) !== null;
}

/** Políčka okna ± 40 map po řádcích – deterministicky. */
function cells(): GridCell[] {
  const out: GridCell[] = [];
  for (let y = -40; y <= 40; y++) for (let x = -40; x <= 40; x++) out.push({ x, y });
  return out;
}

const riverCell = cells().find(hasRiver)!;
const dryCell = cells().find((c) => !hasRiver(c))!;

/** Sled odtoků z `from` – `steps` kroků. */
function downstream(from: GridCell, steps: number): GridCell[] {
  const chain = [from];
  for (let k = 0; k < steps; k++) chain.push(drainTarget(SEED, chain.at(-1)!)!);
  return chain;
}

describe('riverPath – cesta člunu mezi mapami', () => {
  it('soused po proudu je krok dolů, opačně krok nahoru', () => {
    expect(riverCell).toBeDefined();
    const next = drainTarget(SEED, riverCell)!;
    expect(riverPath(SEED, riverCell, next, 5)).toEqual({ direction: 'down', cells: 1 });
    expect(riverPath(SEED, next, riverCell, 5)).toEqual({ direction: 'up', cells: 1 });
    expect(riverPath(SEED, riverCell, riverCell, 5)).toEqual({ direction: 'down', cells: 0 });
  });

  it('delší cesta po proudu do `maxCells` kroků, dál ne', () => {
    const chain = downstream(riverCell, 6);
    const last = chain.at(-1)!;
    expect(riverPath(SEED, riverCell, last, 6)).toEqual({ direction: 'down', cells: 6 });
    expect(riverPath(SEED, last, riverCell, 6)).toEqual({ direction: 'up', cells: 6 });
    expect(riverPath(SEED, riverCell, last, 5)).toBeNull();
    expect(riverPath(SEED, last, riverCell, 5)).toBeNull();
  });

  it('suchou mapou člun nejede – ani z ní, ani do ní proti proudu', () => {
    expect(dryCell).toBeDefined();
    const next = drainTarget(SEED, dryCell)!;
    expect(riverPath(SEED, dryCell, next, 5)).toBeNull();
    expect(riverPath(SEED, next, dryCell, 5)).toBeNull();
    expect(riverPath(SEED, dryCell, dryCell, 5)).toBeNull();
  });

  it('dvě mapy na různých řekách bez spojení do `maxCells` nespojí', () => {
    const chain = downstream(riverCell, 8);
    // řeka jinde – ani jedna mapa neleží na sledu odtoků té druhé do 8 kroků
    const other = cells().find(
      (c) =>
        hasRiver(c) &&
        !chain.some((d) => d.x === c.x && d.y === c.y) &&
        !downstream(c, 8).some((d) => d.x === riverCell.x && d.y === riverCell.y),
    )!;
    expect(other).toBeDefined();
    expect(riverPath(SEED, riverCell, other, 8)).toBeNull();
    expect(riverPath(SEED, other, riverCell, 8)).toBeNull();
  });

  it('s mezipamětí i bez ní stejně, v jakémkoli pořadí dotazů', () => {
    const chain = downstream(riverCell, 4);
    const cache = createSkeletonCache(SEED);
    const forward = chain.map((c) => riverPath(SEED, riverCell, c, 4, cache));
    const backward = [...chain]
      .reverse()
      .map((c) => riverPath(SEED, c, riverCell, 4))
      .reverse();
    expect(forward).toEqual(chain.map((_, k) => ({ direction: 'down', cells: k })));
    expect(backward).toEqual(
      chain.map((_, k) => ({ direction: k === 0 ? 'down' : 'up', cells: k })),
    );
  });
});

describe('riverPath – za průlomem', () => {
  it('sled odtoků končí venku za průlomem – dál člun nejede', () => {
    const outlet = worldDrainage(SEED).outlets[0]!;
    const beyond = drainTarget(SEED, outlet)!;
    expect(drainTarget(SEED, beyond)).toBeNull();
    expect(riverPath(SEED, outlet, beyond, 5)).toEqual({ direction: 'down', cells: 1 });
    expect(riverPath(SEED, outlet, { x: beyond.x + 1, y: beyond.y }, 50)).toBeNull();
  });
});
