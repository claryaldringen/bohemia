import { describe, expect, it } from 'vitest';
import type { Landscape } from '../../../landscape';
import { type GridWindow } from '../network-grid';
import { type FenceSource, monthRoutes } from '../roads';
import { encodeRoute } from '../routes';
import { pathCellM } from '../terrain';
import type { StoredRoute, VillageRoutes } from '../../types';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';

// Čáry a kotvy tras pro měsíční vznik cest z paměti (`monthRoutes`, docs/code/village-roads.md –
// Čáry tras v paměti): výsledek nezávisí na tom, co se v paměti spočítalo dřív. Převážení přesouvá
// cesty mezi trasami beze změny součtu (otevřená obilná jáma) – dřív paměť podle počtu tras
// a součtů cest a kroků vrátila čáry v pořadí minulých vah a dopočet po kouscích nebo jiná ves
// v téže krajině dal jiné cesty (market-merchants-years – vzdálenosti chůze dílů a obydlí).

const CELL = 3.75;
const WINDOW: GridWindow = { width: 200, height: 200, originX: -375, originZ: -375, cellM: CELL };
const NO_FENCES: FenceSource = { key: () => '[]', outlines: () => [] };

/** Trasa od brány (1, 1) rovně o `length` buněk směrem (dx, dz). */
function route(to: string, trips: number, dx: number, dz: number, length = 12): StoredRoute {
  const cells: number[] = [];
  for (let k = 0; k <= length; k++) {
    cells.push((1 + dz * k + 100) * WINDOW.width + (1 + dx * k + 100));
  }
  return { from: 'd:1', to, purpose: 'work', trips, ...encodeRoute(cells, WINDOW) };
}

/** Tytéž trasy, jen 30 cest denně přešlo z jámy `grain-pit:1` na `grain-pit:2`. */
function routesWith(open: 1 | 2): VillageRoutes {
  return {
    day: 0,
    key: 'mapa',
    list: [
      route('grain-pit:1', open === 1 ? 30 : 0, 1, 0),
      route('grain-pit:2', open === 2 ? 30 : 0, 0, 1),
      route('field:3', 10, 1, 1),
    ],
  };
}

/** Čerstvá krajina pro paměť (paměť je po krajinách) – tatáž data. */
function freshLandscape(): Landscape {
  return { ...LANDSCAPE };
}

describe('monthRoutes – čáry tras z paměti', () => {
  it('přesun cest mezi trasami beze změny součtu: čáry v pořadí nových vah jako bez paměti', () => {
    const cellM = pathCellM(LANDSCAPE);
    const warm = freshLandscape();
    const before = monthRoutes(routesWith(1), warm, cellM, NO_FENCES);
    const after = monthRoutes(routesWith(2), warm, cellM, NO_FENCES);
    const cold = monthRoutes(routesWith(2), freshLandscape(), cellM, NO_FENCES);
    expect(after).toEqual(cold);
    // nejsilnější trasa napřed – po přesunu jáma 2, ne jáma 1 z minula
    expect(after.lines[0]).toEqual(cold.lines[0]);
    expect(after.lines[0]).not.toEqual(before.lines[0]);
  });

  it('tentýž seznam tras se vezme z paměti (týž objekt)', () => {
    const cellM = pathCellM(LANDSCAPE);
    const l = freshLandscape();
    const first = monthRoutes(routesWith(1), l, cellM, NO_FENCES);
    expect(monthRoutes(routesWith(1), l, cellM, NO_FENCES)).toBe(first);
  });
});
