import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  length2,
  obstaclesOf,
  type LayerVersions,
  type SkeletonRiverPort,
  type SkeletonSlice,
} from '../../../landscape';
import { foundVillage } from '../../core/actions';
import { finishConstructions } from '../../core/simulate-build';
import { riverNetwork } from '../../boats/river-route';
import { builtPiers, villagePiers } from '../../boats/pier';
import { checkPierPlacement } from '../../placement/placement-pier';
import { PIER } from '../../rules/rules-boats';
import type { Position, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { applyBuildIntent, type BuildIntent } from '../build-intent';
import { cancelConstruction } from '../cancel-construction';
import { demolishStructure } from '../demolition';
import { abandonStructure, restoreStructure } from '../structure-use';

// Stavba mola (boats.md – Molo; plán Monoxyly a molo, Úloha 3) jako stavba humna: cena předem,
// kontrola místa u řeky, rozestavěné molo zabírá půdorys, zrušení, opuštění a zbourání.

const DAY = dayIndexOf({ year: 503, month: 4, day: 12 });
const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });
const slice = (...rivers: SkeletonRiverPort[]): SkeletonSlice => ({ world: 1, rivers, trails: [] });
const landscape = generateLandscape(
  1,
  SKELETON,
  undefined,
  slice(port('N', 60, 35, 'in'), port('S', 70, 35, 'out')),
);

/** Přijatý bod na břehu řeky mapy. */
function bank(): Position {
  const axis = riverNetwork(landscape)!.axes[0]!;
  for (let k = 1; k <= 19; k++) {
    const i = Math.floor((k / 20) * (axis.length - 2));
    const a = axis[i]!;
    const b = axis[i + 1]!;
    const len = length2(b.x - a.x, b.z - a.z);
    for (const side of [1, -1]) {
      const half = side > 0 ? a.halfLeft : a.halfRight;
      const position = {
        x: a.x + (side * -(b.z - a.z) * (half + 3)) / len,
        z: a.z + (side * (b.x - a.x) * (half + 3)) / len,
        rotation: 0,
      };
      if (checkPierPlacement(landscape, null, position).ok) return position;
    }
  }
  throw new Error('na břehu se nenašlo místo');
}

/** Ves daleko od řeky (zemnice zakladatelů) se 40 kládami. */
function settled(): VillageState {
  const state = withBuiltFirstDwelling(
    foundVillage({ seed: 4242, day: DAY, dwellingPosition: { x: -50, z: -50, rotation: 0 } }),
  );
  state.woodLogs = 40;
  return state;
}

function apply(state: VillageState, intent: BuildIntent): ReturnType<typeof applyBuildIntent> {
  const before = structuredClone(state);
  const result = applyBuildIntent(state, state.lastDay, landscape, obstaclesOf(landscape), intent);
  expect(state).toEqual(before);
  return result;
}

function started(): VillageState {
  const result = apply(settled(), { kind: 'pier', position: bank() });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe('applyBuildIntent – molo', () => {
  it('zahájí stavbu mola: rozestavěné molo zabírá půdorys, natočení k vodě dopočítá doména', () => {
    const state = started();
    const c = state.constructions.at(-1)!;
    expect(c).toMatchObject({ kind: 'pier', done: 0 });
    expect(c.cost).toBeGreaterThan(0);
    expect(villagePiers(state)).toEqual([{ id: c.id, position: c.position, builtDay: null }]);
    expect(builtPiers(state)).toEqual([]);
    const placed = checkPierPlacement(landscape, null, bank()).position!;
    expect(c.position).toEqual(placed);
  });

  it('bez klád na hromadě vyhradí PIER.trees nejbližších stromů ke kácení', () => {
    const s = settled();
    s.woodLogs = 0;
    const result = apply(s, { kind: 'pier', position: bank() });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const c = result.state.constructions.at(-1)!;
    expect(c.wood).toMatchObject({ trees: PIER.trees, fromPile: 0 });
    expect(c.wood?.fell).toHaveLength(PIER.trees);
  });

  it('mimo břeh řeky odmítne s důvodem z kontroly místa', () => {
    const result = apply(settled(), { kind: 'pier', position: { x: -50, z: 90, rotation: 0 } });
    expect(result).toEqual({ ok: false, reason: 'Molo jen na břehu řeky.' });
  });

  it('druhé molo na tom samém místě odmítne', () => {
    const second = apply(started(), { kind: 'pier', position: bank() });
    expect(second).toEqual({ ok: false, reason: 'Překrývá se s molem.' });
  });

  it('po práci stavby je molo hotové a v provozu', () => {
    const state = started();
    const c = state.constructions.at(-1)!;
    expect(c.cost).toBeGreaterThan(0);
    expect(c.cost).toBeLessThanOrEqual(PIER.laborManDays + 200);
    c.done = c.cost;
    finishConstructions(state, DAY + 5, landscape);
    expect(state.constructions.some((x) => x.kind === 'pier')).toBe(false);
    expect(villagePiers(state)[0]!.builtDay).toBe(DAY + 5);
    expect(builtPiers(state)).toHaveLength(1);
    expect(state.chronicle.at(-1)).toMatchObject({
      kind: 'construction-finished',
      constructionKind: 'pier',
    });
  });

  it('zrušení rozestavěného mola: zmizí stavba i molo', () => {
    const state = started();
    const c = state.constructions.at(-1)!;
    const cancelled = cancelConstruction(state, state.lastDay, c.id);
    expect(cancelled.piers ?? []).toEqual([]);
    expect(cancelled.constructions.some((x) => x.kind === 'pier')).toBe(false);
  });

  it('hotové molo jde opustit, vrátit a zbourat; rozestavěné jen zrušit', () => {
    const state = started();
    const id = villagePiers(state)[0]!.id;
    const ref = { structure: 'pier' as const, id };
    expect(abandonStructure(state, state.lastDay, ref)).toMatchObject({ ok: false });
    state.constructions = [];
    state.piers![0]!.builtDay = DAY;
    const abandoned = abandonStructure(state, state.lastDay, ref);
    expect(abandoned.ok).toBe(true);
    if (!abandoned.ok) return;
    expect(builtPiers(abandoned.state)).toEqual([]);
    expect(villagePiers(abandoned.state)[0]!.disusedDay).toBe(state.lastDay);
    const restored = restoreStructure(abandoned.state, state.lastDay, ref);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(builtPiers(restored.state)).toHaveLength(1);
    const demolition = demolishStructure(state, state.lastDay, ref);
    expect(demolition.ok).toBe(true);
    if (!demolition.ok) return;
    const job = demolition.state.constructions.find((x) => x.kind === 'demolition')!;
    job.done = job.cost;
    finishConstructions(demolition.state, state.lastDay + 3, landscape);
    expect(demolition.state.piers ?? []).toEqual([]);
  });
});
