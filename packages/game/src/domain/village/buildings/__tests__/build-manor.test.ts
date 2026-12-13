import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { packObstacles, tileCenterWorld } from '../../../landscape';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { addLogs } from '../../forest/wood';
import { currentLord } from '../../people/dynasty';
import { keepManor, villageManor, villageManorId } from '../../people/manor';
import { manorPlotAt } from '../../placement/placement-manor';
import { placementVillageOf } from '../../placement/placement-village';
import { plotHousePosition } from '../../placement/placement-geometry';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import type { Dwelling, Position, VillageState } from '../../types';
import { cancelConstruction } from '../cancel-construction';
import { woodLogs } from '../../forest/wood';
import { MANOR_BUILDING, MANOR_STANDS, manorBuildProblem } from '../build-manor';
import { applyBuildIntent } from '../build-intent';
import { manorBuildCost } from '../costs';

// Postavit dvorec ve vsi bez dvorce (manor.md – Ves bez dvorce): záměr `manor`, cena podle doby,
// po dostavění se do dvorce nastěhuje vojvoda.

const DAY = dayIndexOf({ year: 600, month: 10, day: 1 });
const HOME: Position = { x: -100, z: -20, rotation: 0 };
const landscape = makeLandscape();
const EMPTY = packObstacles([], 16, 15);
const POINT = tileCenterWorld(landscape, 4, 4);

function village(day = DAY): VillageState {
  return withBuiltFirstDwelling(foundVillage({ seed: 3, day, dwellingPosition: HOME, lord: {} }));
}

function addDwelling(state: VillageState, builtDay: number, extra: Partial<Dwelling> = {}): number {
  const id = state.nextId++;
  state.dwellings.push({
    id,
    type: 'polozemnice',
    builtDay,
    condition: 1,
    position: { x: 40, z: 40, rotation: 0 },
    ...extra,
  });
  return id;
}

/** Ves s rodem bez dvorce – domácnost vojvody v polozemnici; klády na dvorec i plot dvora. */
function withoutManor(day = DAY): { s: VillageState; house: number } {
  const s = village(day);
  const plot = { cell: { x: 10, y: 10 }, variant: 'center' as const };
  const house = addDwelling(s, day - 10, {
    plot,
    position: { ...plotHousePosition(landscape, plot), rotation: 0 },
  });
  for (const p of s.people) p.dwellingId = house;
  s.dwellings = s.dwellings.filter((d) => d.id !== 1);
  keepManor(s);
  addLogs(s, 100, null);
  return { s, house };
}

function manorSite(s: VillageState): {
  position: Position;
  plot: NonNullable<ReturnType<typeof manorPlotAt>>['plot'];
} {
  const found = manorPlotAt(landscape, placementVillageOf(s, s.lastDay), POINT, EMPTY);
  if (!found) throw new Error('Dvorec sem nepatří.');
  return { position: { x: POINT.x, z: POINT.z, rotation: 0 }, plot: found.plot };
}

describe('postavit dvorec', () => {
  it('cena: dům podle doby a plot dvora (jako při založení)', () => {
    expect(manorBuildCost('dvorec')).toEqual({
      laborManDays: 348,
      perHa: false,
      upfront: { wood: 41 },
    });
    expect(manorBuildCost('dvorec-srub')).toEqual({
      laborManDays: 468,
      perHa: false,
      upfront: { wood: 54 },
    });
  });

  it('jen ve vsi bez dvorce a bez jeho staveniště', () => {
    expect(manorBuildProblem(village())).toBe(MANOR_STANDS);
    const { s } = withoutManor();
    expect(manorBuildProblem(s)).toBeNull();
    const site = manorSite(s);
    const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'manor', ...site });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(manorBuildProblem(r.state)).toBe(MANOR_BUILDING);
    const again = applyBuildIntent(r.state, r.state.lastDay, landscape, EMPTY, {
      kind: 'manor',
      ...site,
    });
    expect(again).toEqual({ ok: false, reason: MANOR_BUILDING });
  });

  it('stavba: obydlí druhu podle doby na pozemku se dvorem, plot vyhrazený; staveniště není dvorec', () => {
    const { s } = withoutManor();
    const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'manor', ...manorSite(s) });
    if (!r.ok) throw new Error(r.reason);
    const site = r.state.constructions.find(
      (c) => c.kind === 'dwelling' && c.dwellingType === 'dvorec',
    )!;
    expect(site.dwellingId).toBeNull();
    expect(site.plot?.yard).toBeDefined();
    expect(site.manorFence).toBeDefined();
    expect(villageManorId(r.state)).toBeNull();
  });

  it('zrušení nového dvorce vrátí dřevo domu i plotu dvora', () => {
    const { s } = withoutManor();
    const before = woodLogs(s);
    const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'manor', ...manorSite(s) });
    if (!r.ok) throw new Error(r.reason);
    const site = r.state.constructions.find((c) => c.dwellingType === 'dvorec')!;
    expect(site.manorFence!.wood.fromPile).toBeGreaterThan(0);
    expect(woodLogs(r.state)).toBeLessThan(before);
    const back = cancelConstruction(r.state, r.state.lastDay, site.id);
    expect(woodLogs(back)).toBe(before);
  });

  it('od novinky roubení srubový dvorec', () => {
    const { s } = withoutManor(dayIndexOf({ year: 850, month: 5, day: 1 }));
    const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'manor', ...manorSite(s) });
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.constructions.some((c) => c.dwellingType === 'dvorec-srub')).toBe(true);
  });

  it('po dostavění: dvorec vsi, vojvoda s domácností se nastěhuje, pak plot dvora', () => {
    const { s, house } = withoutManor();
    const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'manor', ...manorSite(s) });
    if (!r.ok) throw new Error(r.reason);
    const site = r.state.constructions.find((c) => c.dwellingType === 'dvorec')!;
    site.done = site.cost;
    const next = advanceVillage(r.state, r.state.lastDay + 1, EMPTY, landscape);
    const manor = villageManor(next)!;
    expect(manor.type).toBe('dvorec');
    expect(currentLord(next)!.dwellingId).toBe(manor.id);
    expect(manor.id).not.toBe(house);
    expect(
      next.constructions.some((c) => c.kind === 'manor-fence' && c.dwellingId === manor.id),
    ).toBe(true);
  });

  it('ves bez vojvody – dvorec stojí a nechátrá', () => {
    const { s } = withoutManor();
    s.dynasty = { ...s.dynasty!, lordId: null };
    const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'manor', ...manorSite(s) });
    if (!r.ok) throw new Error(r.reason);
    const site = r.state.constructions.find((c) => c.dwellingType === 'dvorec')!;
    site.done = site.cost;
    const next = advanceVillage(r.state, r.state.lastDay + 1, EMPTY, landscape);
    const later = advanceVillage(next, next.lastDay + 365, EMPTY, landscape);
    expect(villageManorId(later)).toBe(villageManorId(next));
    expect(villageManor(later)?.condition).toBe(1);
  });
});
