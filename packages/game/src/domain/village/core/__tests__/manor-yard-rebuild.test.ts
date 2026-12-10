import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  packObstacles,
  tileCenterWorld,
  type ObstacleLayer,
  type ObstaclePlacement,
} from '../../../landscape';
import { DWELLINGS } from '../../rules';
import { foundedState } from '../../steward/founding';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { advanceVillage } from '../simulate';
import { villageManor } from '../../people/manor';
import type { VillageState } from '../../types';

// trade.md – Plocha se už nemění: zemnice na dvoře se po dožití přestaví na dvorec (od roku 800
// srubový) na místě uvnitř téhož plotu; dokud plot dvora běží, nepřestavuje se.

const landscape = makeLandscape({ size: 48 });
const center = tileCenterWorld(landscape, 24, 24);
const at = { x: center.x, z: center.z, rotation: 0 };

function forestObstacles(count = 60): ObstacleLayer {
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

function founded(year: number): VillageState {
  const today = dayIndexOf({ year, month: 4, day: 12 });
  const r = foundedState(7, { landscape, obstacles, today, dwelling: at });
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** Ves po dostavění zemnice i plotu dvora (bez stavby plotu). */
function withFence(year: number): VillageState {
  let s = founded(year);
  for (let i = 0; i < 400; i++) {
    s = advanceVillage(s, s.lastDay + 1, obstacles, landscape);
    if (s.dwellings.length > 0 && !s.constructions.some((c) => c.kind === 'manor-fence')) return s;
  }
  throw new Error('plot se nedostavěl');
}

function aged(s: VillageState): void {
  const d = s.dwellings[0]!;
  d.builtDay = s.lastDay - (DWELLINGS.zemnice.lifespanYears + 1) * 366;
}

describe('přestavba uvnitř dvora', () => {
  it('dokud plot dvora běží, zemnice se nepřestavuje', () => {
    let s = founded(700);
    while (s.dwellings.length === 0) s = advanceVillage(s, s.lastDay + 1, obstacles, landscape);
    expect(s.constructions.some((c) => c.kind === 'manor-fence')).toBe(true);
    aged(s);
    const next = advanceVillage(s, s.lastDay + 1, obstacles, landscape);
    expect(next.constructions.some((c) => c.kind === 'rebuild')).toBe(false);
  });

  it.each([
    [700, 'dvorec'],
    [900, 'dvorec-srub'],
  ] as const)('v roce %i se zemnice přestaví na %s na místě', (year, type) => {
    const s = withFence(year);
    const before = villageManor(s)!;
    const plot = structuredClone(before.plot);
    const position = { ...before.position };
    expect(plot?.yard).toBeDefined();
    aged(s);
    let later = advanceVillage(s, s.lastDay + 1, obstacles, landscape);
    const rebuild = later.constructions.find((c) => c.kind === 'rebuild')!;
    expect(rebuild.dwellingType).toBe(type);
    // na místě: žádný nový pozemek ani poloha, žádná jáma jinde
    expect(rebuild.plot).toBeUndefined();
    expect(rebuild.position).toBeNull();
    for (let i = 0; i < 400 && later.constructions.some((c) => c.kind === 'rebuild'); i++) {
      later = advanceVillage(later, later.lastDay + 1, obstacles, landscape);
    }
    const manor = villageManor(later)!;
    expect(manor.id).toBe(before.id);
    expect(manor.type).toBe(type);
    expect(manor.plot).toEqual(plot);
    expect(manor.position).toEqual(position);
    expect(later.ruins ?? []).toHaveLength(0);
  });

  it('starší ves bez dvora dostane dvůr až přestavbou a plot dvora nestaví', () => {
    const s = withFence(700);
    const d = s.dwellings[0]!;
    delete d.plot;
    aged(s);
    let later = advanceVillage(s, s.lastDay + 1, obstacles, landscape);
    const rebuild = later.constructions.find((c) => c.kind === 'rebuild')!;
    expect(rebuild.plot?.yard).toBeDefined();
    for (let i = 0; i < 400 && later.constructions.some((c) => c.kind === 'rebuild'); i++) {
      later = advanceVillage(later, later.lastDay + 1, obstacles, landscape);
    }
    expect(villageManor(later)!.plot?.yard).toBeDefined();
    expect(later.constructions.some((c) => c.kind === 'manor-fence')).toBe(false);
  });
});
