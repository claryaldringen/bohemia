import { describe, expect, it } from 'vitest';
import { type GridWindow } from '../network-grid';
import { routePaths } from '../route-paths';
import { encodeRoute } from '../routes';
import type { StoredRoute } from '../../types';

const CELL = 3.75;
const WINDOW: GridWindow = { width: 200, height: 200, originX: -375, originZ: -375, cellM: CELL };

/** Trasa po buňkách světa z (x0, z) do (x1, z) – vodorovně. */
function route(x0: number, z: number, x1: number, trips: number, to = 'w'): StoredRoute {
  const at = (x: number): number => (z + 100) * WINDOW.width + (x + 100);
  const cells: number[] = [];
  for (let x = x0; x <= x1; x++) cells.push(at(x));
  return { from: 'd:1', to, purpose: 'water', trips, ...encodeRoute(cells, WINDOW) };
}

describe('routePaths – pěšiny z tras', () => {
  it('čáry vedou po trasách, síla 0 (building-paths.md – Pravidlo 2)', () => {
    // dřív síla vyšlapanost / práh – pěšiny dne nejsou, po cestě se jde rychleji jen po pevné
    const routes = [route(0, 0, 40, 300), route(20, 0, 40, 300, 'v')];
    const lines = routePaths(routes, CELL);
    expect(lines.length).toBeGreaterThan(0);
    const xs = lines.flatMap((l) => l.points.map((p) => p.x));
    expect(Math.min(...xs)).toBeCloseTo(0, 5);
    expect(Math.max(...xs)).toBeCloseTo(40 * CELL, 5);
    for (const line of lines) {
      line.points.forEach((p) => expect(p.z).toBeCloseTo(0, 5));
      expect(line.strength.every((s) => s === 0)).toBe(true);
    }
    // pod 0,6 cesty za den čára není (jako u sítě)
    expect(routePaths([route(0, 0, 40, 40)], CELL)).toEqual([]);
  });
});
