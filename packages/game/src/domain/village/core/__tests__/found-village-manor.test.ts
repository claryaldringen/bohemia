import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  packObstacles,
  tileCenterWorld,
  type ObstacleLayer,
  type ObstaclePlacement,
} from '../../../landscape';
import { manorFenceCost } from '../../buildings/costs';
import { checkManorPlacement } from '../../placement/placement-manor';
import { foundedState } from '../../steward/founding';
import { woodFellingCost } from '../../forest/wood';
import { makeLandscape } from '../../__tests__/placement-fixtures';

// trade.md – Dvůr od prvního dne: nová ves zakládá dvorec – zemnice na políčku domu a plot dvora
// vyhrazený předem (dřevo i práce), aby se plocha dvora už nezměnila.

const TODAY = dayIndexOf({ year: 900, month: 4, day: 12 });
const landscape = makeLandscape({ size: 48 });
const center = tileCenterWorld(landscape, 24, 24);
const at = { x: center.x, z: center.z, rotation: 0 };

/** Vrstva překážek s dospělými stromy na louce kousek od místa vsi (mimo obě políčka dvorce). */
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

describe('foundedState – dvorec s dvorem', () => {
  it('první zemnice stojí na políčku domu dvorce a nese plot dvora s vyhrazeným dřevem', () => {
    const obstacles = forestObstacles();
    const r = foundedState(7, { landscape, obstacles, today: TODAY, dwelling: at });
    expect(r.ok ? 'ok' : r.reason).toBe('ok');
    if (!r.ok) return;
    const site = r.state.constructions[0]!;
    expect(site.kind).toBe('dwelling');
    expect(site.dwellingType).toBe('zemnice');
    expect(site.plot?.yard).toBeDefined();
    expect(site.plot?.cell).toEqual({ x: 24, y: 24 });
    expect(site.wood?.trees).toBe(7);
    expect(site.manorFence?.wood.trees).toBe(manorFenceCost().trees);
    expect(site.manorFence?.cost).toBe(
      manorFenceCost().laborManDays + woodFellingCost(site.manorFence?.wood),
    );
    expect(checkManorPlacement(landscape, null, site.plot!, obstacles).ok).toBe(true);
  });

  it('stejné vstupy dají týž stav', () => {
    const obstacles = forestObstacles();
    const a = foundedState(7, { landscape, obstacles, today: TODAY, dwelling: at });
    const b = foundedState(7, { landscape, obstacles, today: TODAY, dwelling: at });
    expect(a).toEqual(b);
  });

  it('zvolená strana dvora platí', () => {
    const obstacles = forestObstacles();
    const r = foundedState(7, {
      landscape,
      obstacles,
      today: TODAY,
      dwelling: at,
      yard: { x: 25, y: 24 },
    });
    expect(r.ok && r.state.constructions[0]!.plot?.yard).toEqual({ x: 25, y: 24 });
  });

  it('nestačí-li stromy, plot vezme, co je (založení dřevo neblokuje jako dřív)', () => {
    const few = forestObstacles(10);
    const r = foundedState(7, { landscape, obstacles: few, today: TODAY, dwelling: at });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const site = r.state.constructions[0]!;
    expect(site.wood!.trees + site.manorFence!.wood.trees).toBe(10);
  });

  it('pole na dvoře dvorce neprojde', () => {
    const obstacles = forestObstacles();
    const r = foundedState(7, {
      landscape,
      obstacles,
      today: TODAY,
      dwelling: at,
      yard: { x: 25, y: 24 },
      fieldCells: [{ x: 25, y: 24 }],
    });
    expect(r.ok).toBe(false);
  });

  it('místo, kam dvorec nepatří, se odmítne s důvodem', () => {
    const wet = makeLandscape({ size: 48, surface: () => 'water' });
    const r = foundedState(7, { landscape: wet, today: TODAY, dwelling: at });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason.length).toBeGreaterThan(0);
  });
});
