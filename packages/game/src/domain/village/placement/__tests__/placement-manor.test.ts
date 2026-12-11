import { describe, expect, it } from 'vitest';
import { tileCenterWorld } from '../../../landscape';
import { YARD_SIDES } from '../../buildings/plots';
import { checkDwellingPlacement, plotHousePosition } from '../placement';
import { checkManorPlacement, manorPlotAt } from '../placement-manor';
import { formatExcess, type PlacementVillage } from '../placement-types';
import type { DwellingPlot } from '../../types';
import { makeLandscape } from '../../__tests__/placement-fixtures';

// trade.md – Dvůr od prvního dne: dvorec s dvorem se umisťuje při založení, zemnice stojí na
// políčku domu a plocha se už nemění.

const EMPTY: PlacementVillage = { dwellings: [], constructions: [], parts: [] };
const plotAt = (x: number, y: number, yx: number, yy: number): DwellingPlot => ({
  cell: { x, y },
  variant: 'center',
  yard: { x: yx, y: yy },
});

describe('checkManorPlacement', () => {
  it('pozemek se dvorem na rovné louce projde a dům stojí na políčku domu', () => {
    const landscape = makeLandscape();
    const plot = plotAt(7, 7, 7, 6);
    const check = checkManorPlacement(landscape, EMPTY, plot);
    expect(check.ok).toBe(true);
    expect(check.position).toEqual(plotHousePosition(landscape, plot));
  });

  it('dvůr, který nesousedí, neprojde s důvodem', () => {
    const check = checkManorPlacement(makeLandscape(), EMPTY, plotAt(7, 7, 9, 7));
    expect(check.ok).toBe(false);
    expect(check.reason).toBe('Dvůr musí sousedit s políčkem domu.');
  });

  it('pozemek bez dvora neprojde', () => {
    const check = checkManorPlacement(makeLandscape(), EMPTY, {
      cell: { x: 7, y: 7 },
      variant: 'center',
    });
    expect(check.ok).toBe(false);
  });

  it('voda na dvoře pozemek zruší', () => {
    const landscape = makeLandscape({
      surface: (x, y) => (x === 7 && y === 6 ? 'water' : 'meadow'),
    });
    expect(checkManorPlacement(landscape, EMPTY, plotAt(7, 7, 7, 6)).ok).toBe(false);
  });

  it('obsazené políčko dvora (cizí obydlí) pozemek zruší', () => {
    const center = tileCenterWorld(makeLandscape(), 7, 6);
    const village: PlacementVillage = {
      dwellings: [
        { id: 1, type: 'zemnice', position: { x: center.x, z: center.z, rotation: 0 } },
      ] as unknown as PlacementVillage['dwellings'],
      constructions: [],
      parts: [],
    };
    expect(checkManorPlacement(makeLandscape(), village, plotAt(7, 7, 7, 6)).ok).toBe(false);
  });

  it('plocha se nemění: svah, na který se vejde zemnice, ale ne dvorec, neprojde', () => {
    // svah ≈ 0,08 m na metr: pod zemnicí 4 m rozdíl ≈ 0,3 m, pod dvorcem 9,6 m víc než 0,5 m
    const landscape = makeLandscape({ height: (_x, y) => y * 1.2 });
    const center = tileCenterWorld(landscape, 7, 7);
    const zemnice = checkDwellingPlacement(landscape, null, 'zemnice', {
      x: center.x,
      z: center.z,
      rotation: 0,
    });
    expect(zemnice.ok).toBe(true);
    expect(checkManorPlacement(landscape, EMPTY, plotAt(7, 7, 7, 6)).ok).toBe(false);
  });
});

describe('manorPlotAt', () => {
  it('bez zvolené strany vezme první volnou v pořadí YARD_SIDES', () => {
    const landscape = makeLandscape();
    const center = tileCenterWorld(landscape, 7, 7);
    const found = manorPlotAt(landscape, EMPTY, center);
    const [dx, dy] = YARD_SIDES[0] ?? [0, 0];
    expect(found?.plot).toEqual(plotAt(7, 7, 7 + dx, 7 + dy));
  });

  it('přeskočí stranu, která neprojde', () => {
    const landscape = makeLandscape({
      surface: (x, y) => (x === 7 && y === 6 ? 'water' : 'meadow'),
    });
    const center = tileCenterWorld(landscape, 7, 7);
    const found = manorPlotAt(landscape, EMPTY, center);
    const [dx, dy] = YARD_SIDES[1] ?? [0, 0];
    expect(found?.plot.yard).toEqual({ x: 7 + dx, y: 7 + dy });
  });

  it('zvolená strana se respektuje, i když jiná projde', () => {
    const landscape = makeLandscape();
    const center = tileCenterWorld(landscape, 7, 7);
    const found = manorPlotAt(landscape, EMPTY, center, undefined, { yard: { x: 7, y: 8 } });
    expect(found?.plot.yard).toEqual({ x: 7, y: 8 });
  });

  it('bod mimo mapu nebo bez volné strany dá null', () => {
    const landscape = makeLandscape({ surface: () => 'water' });
    expect(manorPlotAt(landscape, EMPTY, tileCenterWorld(landscape, 7, 7))).toBeNull();
    expect(manorPlotAt(makeLandscape(), EMPTY, { x: -1000, z: -1000 })).toBeNull();
  });
});

describe('formatExcess', () => {
  it('rozdíl těsně nad mezí se zaokrouhlí nahoru, ne na mez', () => {
    expect(formatExcess(0.5004, 1)).toBe('0,6');
    expect(formatExcess(0.5, 1)).toBe('0,5');
    expect(formatExcess(0.73, 1)).toBe('0,8');
    expect(formatExcess(1.2, 1)).toBe('1,2');
  });
});
