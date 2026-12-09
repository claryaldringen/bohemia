import { describe, expect, it } from 'vitest';
import type { GridCell } from '../../domain/village/people/world-grid';
import type { MarchGrid } from '../../domain/war';
import { insideWorld, isMountain, worldMask } from '../../domain/world/skeleton';
import { orderAim } from '../journey-order';

// Rozkaz přejít na mapu za hranicí světa je nedosažitelný (plán mostů, Rozhodnutí 24); hranice je
// maska světa – za hory nikdo nedojde (world-skeleton.md – Hranice po horách, Martin 9. 12. 2026).

const SEED = 1;

const NO_GRID = (): MarchGrid => {
  throw new Error('mřížka se u přechodu nečte');
};

/** Horské políčko a jeho soused uvnitř (od východu – první v obdélníku masky). */
function mountainNextToInside(seed: number): { mountain: GridCell; from: GridCell } {
  const mask = worldMask(seed);
  for (let x = mask.outer.maxX; x >= 0; x--) {
    const from = { x, y: 0 };
    const mountain = { x: x + 1, y: 0 };
    if (insideWorld(seed, from) && isMountain(seed, mountain)) return { mountain, from };
  }
  throw new Error('na východ od středu žádná hora');
}

describe('orderAim – hranice světa', () => {
  it('přejít na horské políčko = unreachable', () => {
    const { mountain, from } = mountainNextToInside(SEED);
    expect(orderAim({ kind: 'cross', cell: mountain }, from, { x: 0, z: 0 }, NO_GRID, SEED)).toBe(
      'unreachable',
    );
  });

  it('přechod uvnitř hranice beze změny', () => {
    const { from } = mountainNextToInside(SEED);
    const back = { x: from.x - 1, y: 0 };
    expect(insideWorld(SEED, back)).toBe(true);
    expect(orderAim({ kind: 'cross', cell: back }, from, { x: 0, z: 0 }, NO_GRID, SEED)).toEqual(
      back,
    );
  });

  it('nesousední políčko je dál invalid', () => {
    expect(
      orderAim(
        { kind: 'cross', cell: { x: 150, y: 0 } },
        { x: 100, y: 0 },
        { x: 0, z: 0 },
        NO_GRID,
        SEED,
      ),
    ).toBe('invalid');
  });
});
