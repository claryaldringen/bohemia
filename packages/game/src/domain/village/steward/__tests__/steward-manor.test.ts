import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { packObstacles } from '../../../landscape';
import { foundVillage } from '../../core/actions';
import { addLogs } from '../../forest/wood';
import { keepManor } from '../../people/manor';
import { plotHousePosition } from '../../placement/placement-geometry';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import type { VillageState } from '../../types';
import { isStewardBuilt } from '../steward-state';
import { manorStep } from '../steward-manor';

// Správce založí dvorec ve vsi bez dvorce (manor.md – Ves bez dvorce; Otázka 2): jako ostatní obydlí
// za nepřítomného hráče, přestavbu na kámen nikdy.

const DAY = dayIndexOf({ year: 600, month: 10, day: 1 });
const landscape = makeLandscape();
const obstacles = packObstacles([], 16, 15);
const ctx = { day: DAY, landscape, obstacles };

function withoutManor(): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({
      seed: 3,
      day: DAY,
      dwellingPosition: { x: -100, z: -20, rotation: 0 },
      lord: {},
    }),
  );
  const plot = { cell: { x: 10, y: 10 }, variant: 'center' as const };
  const id = s.nextId++;
  s.dwellings.push({
    id,
    type: 'polozemnice',
    builtDay: DAY - 10,
    condition: 1,
    plot,
    position: { ...plotHousePosition(landscape, plot), rotation: 0 },
  });
  for (const p of s.people) p.dwellingId = id;
  s.dwellings = s.dwellings.filter((d) => d.id !== 1);
  keepManor(s);
  addLogs(s, 100, null);
  return s;
}

describe('správce a dvorec', () => {
  it('správce ve vsi bez dvorce založí dvorec, kámen ne', () => {
    const s = withoutManor();
    expect(manorStep(s, ctx)).toBe(true);
    const site = s.constructions.find((c) => c.kind === 'dwelling' && c.dwellingType === 'dvorec');
    expect(site).toBeDefined();
    expect(site!.dwellingId).toBeNull();
    expect(isStewardBuilt(s, site!.id)).toBe(true);
    // druhý dvorec ani přestavba na kámen se nezačne
    expect(manorStep(s, ctx)).toBe(false);
    expect(s.constructions.filter((c) => (c.kind as string) === 'stone-manor')).toHaveLength(0);
  });

  it('vyhořelý kamenný dvorec: správce postaví novou střechu (ne nový dvorec)', () => {
    const s = withoutManor();
    const manor = s.dwellings[0]!;
    s.manorId = manor.id;
    Object.assign(manor, { type: 'dvorec-srub', stone: true, roofBurnedDay: DAY - 3 });
    expect(manorStep(s, ctx)).toBe(true);
    const site = s.constructions.find((c) => c.kind === 'stone-manor');
    expect(site?.stoneManor?.roofOnly).toBe(true);
    expect(site?.dwellingId).toBe(manor.id);
    expect(isStewardBuilt(s, site!.id)).toBe(true);
    expect(s.constructions.some((c) => c.dwellingType === 'dvorec')).toBe(false);
    // běžící střecha se nezačíná podruhé
    expect(manorStep(s, ctx)).toBe(false);
  });

  it('ves se dvorcem nic nestaví', () => {
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 3, day: DAY, dwellingPosition: { x: -100, z: -20, rotation: 0 } }),
    );
    expect(manorStep(s, ctx)).toBe(false);
  });

  it('vymřelá, opuštěná ves a ves po příjezdu bez obydlí dvorec nezakládá', () => {
    const extinct = withoutManor();
    extinct.extinctDay = DAY;
    expect(manorStep(extinct, ctx)).toBe(false);
    const abandoned = withoutManor();
    abandoned.abandonedDay = DAY;
    expect(manorStep(abandoned, ctx)).toBe(false);
    const arrived = withoutManor();
    arrived.dwellings = [];
    expect(manorStep(arrived, ctx)).toBe(false);
  });

  it('bez dřeva správce nezkouší další místa a nic nezačne', () => {
    const s = withoutManor();
    s.woodLogs = 0;
    s.logStacks = [];
    expect(manorStep(s, ctx)).toBe(false);
    expect(s.constructions.some((c) => c.dwellingType === 'dvorec')).toBe(false);
  });
});
