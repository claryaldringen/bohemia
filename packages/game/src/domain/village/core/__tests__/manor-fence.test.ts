import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  packObstacles,
  tileCenterWorld,
  type ObstacleLayer,
  type ObstaclePlacement,
} from '../../../landscape';
import { manorFenceCost } from '../../buildings/costs';
import { villageFences } from '../../paths/fences';
import { pathVillageOf } from '../../paths/village';
import { foundedState } from '../../steward/founding';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { advanceVillage } from '../simulate';
import type { VillageState } from '../../types';

// trade.md – Dvůr od prvního dne: po dostavění zemnice se zakladatelé nastěhují a v týž den
// vznikne stavba plotu dvora s dřevem vyhrazeným při založení.

const TODAY = dayIndexOf({ year: 900, month: 4, day: 12 });
const landscape = makeLandscape({ size: 48 });
const center = tileCenterWorld(landscape, 24, 24);
const at = { x: center.x, z: center.z, rotation: 0 };

function forestObstacles(count = 40): ObstacleLayer {
  const trees: ObstaclePlacement[] = [];
  for (let i = 0; i < count; i++) {
    trees.push({
      id: i + 1,
      kind: 'tree',
      look: 'spruce-1',
      x: center.x + 80 + (i % 10) * 6,
      z: center.z + 80 + Math.floor(i / 10) * 6,
      rotation: 0,
      scale: 1,
    });
  }
  return packObstacles(trees, landscape.size, landscape.cellSizeM);
}

const obstacles = forestObstacles();

function founded(): VillageState {
  const r = foundedState(7, { landscape, obstacles, today: TODAY, dwelling: at });
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** Dny, než je zemnice dostavěná (první den, kdy je ve vsi obydlí). */
function firstDwellingDay(state: VillageState): number {
  for (let d = state.lastDay + 1; d < state.lastDay + 120; d++) {
    const s = advanceVillage(state, d, obstacles, landscape);
    if (s.dwellings.length > 0) return d;
  }
  throw new Error('zemnice se nedostavěla');
}

describe('plot dvora po zemnici', () => {
  it('po dostavění zemnice vznikne stavba plotu s vyhrazeným dřevem', () => {
    const start = founded();
    const reserved = start.constructions[0]!.manorFence!;
    const day = firstDwellingDay(start);
    const s = advanceVillage(start, day, obstacles, landscape);
    const dwelling = s.dwellings[0]!;
    expect(dwelling.type).toBe('zemnice');
    expect(dwelling.plot?.yard).toBeDefined();
    const fence = s.constructions.find((c) => c.kind === 'manor-fence');
    expect(fence).toBeDefined();
    expect(fence!.dwellingId).toBe(dwelling.id);
    expect(fence!.position).toBeNull();
    expect(fence!.cost).toBe(reserved.cost);
    expect(fence!.wood?.trees).toBe(manorFenceCost().trees);
    expect(s.constructions.some((c) => c.kind === 'dwelling')).toBe(false);
    // zakladatelé bydlí v zemnici hned
    expect(s.people.every((p) => p.dwellingId === dwelling.id)).toBe(true);
  });

  it('stavba plotu se dostaví a nezůstane po ní nic', () => {
    const start = founded();
    const day = firstDwellingDay(start);
    let s = advanceVillage(start, day, obstacles, landscape);
    expect(s.constructions.some((c) => c.kind === 'manor-fence')).toBe(true);
    for (let d = day + 1; d < day + 200; d++) {
      s = advanceVillage(s, d, obstacles, landscape);
      if (!s.constructions.some((c) => c.kind === 'manor-fence')) break;
    }
    expect(s.constructions.some((c) => c.kind === 'manor-fence')).toBe(false);
  });

  it('ves dopočtená po dnech = vcelku', () => {
    const start = founded();
    const day = firstDwellingDay(start) + 30;
    const whole = advanceVillage(start, day, obstacles, landscape);
    let steps = start;
    for (let d = start.lastDay + 1; d <= day; d++) {
      steps = advanceVillage(steps, d, obstacles, landscape);
    }
    expect(steps).toEqual(whole);
  });

  it('dvorec, který zmizí, stavbu plotu zruší', () => {
    const start = founded();
    const day = firstDwellingDay(start);
    const s = advanceVillage(start, day, obstacles, landscape);
    s.dwellings = [];
    s.people = [];
    const next = advanceVillage(s, day + 1, obstacles, landscape);
    expect(next.constructions.some((c) => c.kind === 'manor-fence')).toBe(false);
  });

  it('pozemek dvorce drží pěšiny od dostavění zemnice', () => {
    const start = founded();
    const day = firstDwellingDay(start);
    const s = advanceVillage(start, day, obstacles, landscape);
    const fences = villageFences(pathVillageOf(s, day, landscape), true);
    expect(fences.length).toBe(1);
  });
});
