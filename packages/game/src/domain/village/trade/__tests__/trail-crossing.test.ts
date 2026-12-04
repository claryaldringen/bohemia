import { describe, expect, it } from 'vitest';
import { trailCrossingMilliDays } from '../trail-crossing';
import type { Road, RoadGrade, Trail, VillageState } from '../../types';

// Čas přejezdu stezky kostry přes mapu (plán mostů, mýta a karavan – Úloha 4, Rozhodnutí plánu 2).

function road(id: number, grade: RoadGrade, extra: Partial<Road> = {}): Road {
  return {
    id,
    points: [
      { x: 0, z: id * 1000 },
      { x: 100, z: id * 1000 },
    ],
    bornDay: 0,
    grade,
    traffic: [],
    spots: [],
    ...extra,
  };
}

function view(roads: Road[]): Pick<VillageState, 'trails' | 'roads'> {
  const trail: Trail = {
    id: 1,
    direction: 'E',
    pieces: roads.map((r) => ({ roadId: r.id, grade: 'improved', manDays: 0 })),
    lengthM: 100 * roads.length,
    startedDay: 0,
    builtDay: 0,
  };
  return { trails: [trail], roads: { roads } } as unknown as Pick<VillageState, 'trails' | 'roads'>;
}

describe('trailCrossingMilliDays', () => {
  it('vyšlapaná stezka je 1000 pro vozy i pěší', () => {
    const s = view([road(1, 'trodden'), road(2, 'trodden')]);
    expect(trailCrossingMilliDays(s, 'cart')).toBe(1000);
    expect(trailCrossingMilliDays(s, 'walk')).toBe(1000);
  });

  it('celá vozová cesta: vozy 591, pěší 882', () => {
    const s = view([road(1, 'wagon'), road(2, 'wagon')]);
    expect(trailCrossingMilliDays(s, 'cart')).toBe(591);
    expect(trailCrossingMilliDays(s, 'walk')).toBe(882);
  });

  it('půlka vozová: mezi vyšlapanou a vozovou', () => {
    const s = view([road(1, 'wagon'), road(2, 'trodden')]);
    const milli = trailCrossingMilliDays(s, 'cart')!;
    expect(milli).toBeGreaterThan(591);
    expect(milli).toBeLessThan(1000);
  });

  it('upravená stezka ze založení: vozy 722', () => {
    expect(trailCrossingMilliDays(view([road(1, 'improved')]), 'cart')).toBe(722);
  });

  it('mokřina na ose: vozová cesta je rychlejší než upravená (hať drží rychlost, vozová víc)', () => {
    const ground = { wet: [[20, 80]] as [number, number][], fords: [] };
    const improved = trailCrossingMilliDays(view([road(1, 'improved', { ground })]), 'cart')!;
    const wagon = trailCrossingMilliDays(view([road(1, 'wagon', { ground })]), 'cart')!;
    expect(wagon).toBeLessThan(improved);
    // upravená bez hatě je v mokřině jako vyšlapaná mokřina
    const bare = trailCrossingMilliDays(
      view([road(1, 'improved', { ground, unbridged: true })]),
      'cart',
    )!;
    expect(bare).toBeGreaterThan(improved);
  });

  it('brod: vůz jím jede vždy brodem, pěšky se lávka vyplatí', () => {
    const ground = { wet: [], fords: [50] };
    const cartWagon = trailCrossingMilliDays(view([road(1, 'wagon', { ground })]), 'cart')!;
    expect(cartWagon).toBeGreaterThan(591);
    const walkWagon = trailCrossingMilliDays(view([road(1, 'wagon', { ground })]), 'walk')!;
    expect(walkWagon).toBeLessThan(882);
  });

  it('nedostavěná stezka a ves bez stezky: null', () => {
    const s = view([road(1, 'trodden')]);
    s.trails![0]!.builtDay = null;
    expect(trailCrossingMilliDays(s, 'cart')).toBeNull();
    expect(trailCrossingMilliDays({ trails: undefined, roads: undefined }, 'cart')).toBeNull();
  });
});
