import { describe, expect, it } from 'vitest';
import type { MarchGrid } from '../../domain/war';
import { orderAim } from '../journey-order';

// Rozkaz přejít na mapu za hranicí světa je nedosažitelný (plán mostů, Rozhodnutí 24).

const NO_GRID = (): MarchGrid => {
  throw new Error('mřížka se u přechodu nečte');
};

describe('orderAim – hranice světa', () => {
  it('přechod na mapu za hranicí: unreachable', () => {
    expect(
      orderAim(
        { kind: 'cross', cell: { x: 101, y: 0 } },
        { x: 100, y: 0 },
        { x: 0, z: 0 },
        NO_GRID,
      ),
    ).toBe('unreachable');
  });

  it('přechod uvnitř hranice beze změny', () => {
    expect(
      orderAim({ kind: 'cross', cell: { x: 99, y: 0 } }, { x: 100, y: 0 }, { x: 0, z: 0 }, NO_GRID),
    ).toEqual({
      x: 99,
      y: 0,
    });
  });

  it('nesousední políčko je dál invalid', () => {
    expect(
      orderAim(
        { kind: 'cross', cell: { x: 150, y: 0 } },
        { x: 100, y: 0 },
        { x: 0, z: 0 },
        NO_GRID,
      ),
    ).toBe('invalid');
  });
});
