import { describe, expect, it } from 'vitest';
import { freeManorSite, freeVillageSite } from '../village-site';
import { makeLandscape } from '../../__tests__/placement-fixtures';

// Místo první zemnice vsi, kterou si vesničané zakládají sami (příjezd vsi na cestě se správcem).
// Jedna ves, jedna mapa – jiné vsi místo neovlivní, jen krajina.

describe('freeVillageSite', () => {
  it('vybere místo vsi krajiny, deterministicky', () => {
    const landscape = makeLandscape({ size: 48 });
    const free = freeVillageSite(landscape);
    expect(free).toEqual({ x: 7.5, z: 7.5, rotation: 0 });
    expect(freeVillageSite(landscape)).toEqual(free);
  });
});

describe('freeManorSite', () => {
  it('vybere místo dvorce u místa vsi krajiny, deterministicky', () => {
    const landscape = makeLandscape({ size: 48 });
    const free = freeManorSite(landscape);
    expect(free).not.toBeNull();
    expect(free?.variant).toBe('center');
    expect(free?.yard).toBeDefined();
    expect(freeManorSite(landscape)).toEqual(free);
  });

  it('les nevyklučí – dvorec na lesním místě vsi posune na louku', () => {
    const landscape = makeLandscape({
      size: 48,
      surface: (x, y) => (Math.abs(x - 24) <= 1 && Math.abs(y - 24) <= 1 ? 'forest' : 'meadow'),
    });
    const free = freeManorSite(landscape);
    expect(free).not.toBeNull();
    for (const cell of [free?.cell, free?.yard]) {
      const inForest = cell && Math.abs(cell.x - 24) <= 1 && Math.abs(cell.y - 24) <= 1;
      expect(inForest).toBe(false);
    }
  });
});
