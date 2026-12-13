import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { packObstacles, tileCenterWorld } from '../../../landscape';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { foundVillage } from '../../core/actions';
import { NOT_YET_KNOWN } from '../../core/discoveries';
import { nearestQuarry } from '../../fortification/state/quarry';
import { villageManor, villageManorId } from '../../people/manor';
import { MASON_CRAFTS } from '../../rules';
import type { Dwelling, Person, VillageState } from '../../types';
import { DISCOVERIES, DISCOVERY_YEARS } from '../../../world/rules-discoveries';
import { applyBuildIntent } from '../build-intent';
import { CHURCH_NO_QUARRY, masonryStagesTotal } from '../church-build';
import {
  MANOR_IS_STONE,
  MANOR_MISSING,
  MANOR_NO_YARD,
  MANOR_REBUILDING,
  STONE_MANOR_NO_LODGE,
  startStoneManor,
  stoneManorBlocked,
  stoneManorCost,
  stoneManorParts,
  stoneManorStartProblem,
} from '../stone-manor';

// Kamenný dvorec – cena a zahájení (manor.md – Druhy dvorce, Kamenný dvorec): cena jako kostel
// (loď 7 × 11 m, zeď 4 m, bez výzdoby), staveniště huti na místě dvorce.

const YEAR = 365;
const landscape = makeLandscape();
const EMPTY = packObstacles([], 16, 15);

/** Ves s dvorcem na pozemku se dvorem, hutí se stavbyvedoucím a lomem; roku `year`. */
function withLodgeAndQuarry(year: number): VillageState {
  const day = dayIndexOf({ year, month: 3, day: 1 });
  const base = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day, dwellingPosition: { x: -90, z: -90, rotation: 0 } }),
  );
  const home = base.dwellings[0]!.id;
  let id = base.nextId;
  const masters: Person[] = MASON_CRAFTS.map((mason) => ({
    id: id++,
    bornDay: day - 30 * YEAR,
    dwellingId: home,
    sex: 'male',
    faith: 'christian',
    mason,
  }));
  const dwellings: Dwelling[] = base.dwellings.map((d, i) =>
    i === 0
      ? {
          ...d,
          type: 'dvorec-srub',
          plot: { cell: { x: 4, y: 4 }, variant: 'center', yard: { x: 5, y: 4 } },
        }
      : d,
  );
  return {
    ...base,
    dwellings,
    nextId: id,
    people: [...base.people, ...masters],
    storesKg: base.storesKg + 200000,
    meatKg: 20000,
    legumesKg: 20000,
    woodLogs: 400,
    discoveries: { logHouse: 800, stoneManor: 950 },
    faith: { rodBaptizedDay: day - 90 },
    lodge: { circle: 'carolingian', invitedDay: day - 60 },
    quarries: [{ outcropId: 7, x: 300, z: 0, rotation: 0, builtDay: day - 10 }],
  };
}

const manorOf = (s: VillageState): Dwelling => villageManor(s)!;
const withoutTheManor = (s: VillageState): VillageState => ({ ...s, manorId: null });
function withManorPatch(s: VillageState, patch: Partial<Dwelling>): VillageState {
  const id = villageManorId(s);
  return { ...s, dwellings: s.dwellings.map((d) => (d.id === id ? { ...d, ...patch } : d)) };
}
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

describe('kamenný dvorec', () => {
  it('novinky: oba na konci DISCOVERIES (rychta poslední), roky 950 a 1200', () => {
    expect(DISCOVERY_YEARS.stoneManor).toBe(950);
    expect(DISCOVERY_YEARS.rychta).toBe(1200);
    expect(DISCOVERIES.indexOf('stoneManor')).toBe(DISCOVERIES.length - 2);
    expect(DISCOVERIES.at(-1)).toBe('rychta');
  });

  it('cena jako kostel: loď 7 × 11 m, zeď 4 m, bez výzdoby', () => {
    const c = stoneManorCost();
    expect(c.masonryM3).toBeCloseTo(119.23, 1);
    expect(c.work.walls).toBeCloseTo(429.2, 0);
    expect(c.work.foundation).toBeCloseTo(119.2, 0);
    expect(c.work.roof).toBeCloseTo(91.3, 0);
    expect(c.work.decor).toBe(0);
    expect(stoneManorParts()).toEqual([
      expect.objectContaining({
        kind: 'nave',
        height: 4,
        roof: 'gable',
        shape: expect.objectContaining({
          kind: 'rect',
          length: expect.closeTo(9.56, 1),
          width: expect.closeTo(5.56, 1),
        }),
      }),
    ]);
  });

  it('důvody v pořadí: novinka, dvorec, kamenný, přestavba, dvůr, huť, lom', () => {
    const early = withLodgeAndQuarry(900);
    expect(stoneManorBlocked(early, early.lastDay)).toBe(NOT_YET_KNOWN);
    const s = withLodgeAndQuarry(1000);
    expect(stoneManorBlocked(s, s.lastDay)).toBeNull();
    expect(stoneManorStartProblem(withoutTheManor(s))).toBe(MANOR_MISSING);
    expect(stoneManorStartProblem(withManorPatch(s, { stone: true }))).toBe(MANOR_IS_STONE);
    expect(
      stoneManorStartProblem(withManorPatch(s, { plot: { ...manorOf(s).plot!, yard: undefined } })),
    ).toBe(MANOR_NO_YARD);
    expect(stoneManorStartProblem({ ...s, lodge: undefined })).toBe(STONE_MANOR_NO_LODGE);
    expect(stoneManorStartProblem({ ...s, quarries: [] })).toBe(CHURCH_NO_QUARRY);
  });

  it('zahájení: staveniště stone-manor na místě dvorce, pec ve dvoře, nejbližší lom, bez ceny předem', () => {
    const s = withLodgeAndQuarry(1000);
    const r = startStoneManor(s, s.lastDay, landscape, EMPTY);
    if (!r.ok) throw new Error(r.reason);
    const site = r.state.constructions.find((c) => c.kind === 'stone-manor')!;
    expect(site.dwellingId).toBe(villageManorId(s));
    expect(site.position).toEqual(manorOf(s).position);
    const yard = manorOf(s).plot!.yard!;
    expect(site.stoneManor?.kiln).toEqual(tileCenterWorld(landscape, yard.x, yard.y));
    expect(site.stoneManor?.quarryId).toBe(nearestQuarry(s, manorOf(s).position)!.quarry.outcropId);
    // práce staveniště jako u kostela a mostu: čd po druzích i s lámáním a nošením z lomu
    expect(site.cost).toBeCloseTo(
      site.stoneManor!.prepManDays +
        masonryStagesTotal({ site: site.stoneManor!, cost: stoneManorCost() }),
      6,
    );
    expect(site.cost).toBeGreaterThan(sum(Object.values(stoneManorCost().work)));
    expect(stoneManorStartProblem(r.state)).toBe(MANOR_REBUILDING);
  });

  it('záměr stone-manor jde přes applyBuildIntent a hlídá novinku', () => {
    const s = withLodgeAndQuarry(1000);
    const viaIntent = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'stone-manor' });
    if (!viaIntent.ok) throw new Error(viaIntent.reason);
    expect(viaIntent.state.constructions.filter((c) => c.kind === 'stone-manor')).toHaveLength(1);
    const early = withLodgeAndQuarry(900);
    expect(
      applyBuildIntent(early, early.lastDay, landscape, EMPTY, { kind: 'stone-manor' }),
    ).toEqual({ ok: false, reason: NOT_YET_KNOWN });
  });
});
