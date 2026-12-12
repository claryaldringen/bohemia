import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  obstaclesOf,
  watercourses,
  type LayerVersions,
  type SkeletonRiverPort,
  type SkeletonSlice,
} from '../../../landscape';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { applyBuildIntent, type BuildIntent } from '../../buildings/build-intent';
import { cancelConstruction } from '../../buildings/cancel-construction';
import { NOTHING_TO_DISMANTLE, demolishStructure } from '../../buildings/demolition';
import { burnCost, burnStructure } from '../../buildings/burn';
import { abandonStructure } from '../../buildings/structure-use';
import { foundVillage } from '../../core/actions';
import { NOT_YET_KNOWN } from '../../core/discoveries';
import { advanceVillage } from '../../core/simulate';
import { villageDigest } from '../../core/digest';
import { finishConstructions } from '../../core/simulate-build';
import { bridgeSpanAt, checkBridgePlacement } from '../../placement/placement-bridge';
import { WOODEN_BRIDGE, bridgeCost } from '../../rules/rules-bridges';
import { DEMOLITION } from '../../rules/rules-buildings';
import { trailFordsBridged } from '../../trade/trail-crossing';
import type { VillageState } from '../../types';
import { bridgeFootprint } from '../bridge-footprint';
import { standingBridges, villageBridges } from '../bridge';
import { STONE_BRIDGE_NO_LODGE } from '../stone-bridge';

// Stavba a stržení dřevěného mostu (bridges.md; plán Mosty, mýto a karavany – Úloha 10) jako stavba
// mola: novinka předem, klády předem, rozestavěný most zabírá půdorys, dostavěný je v `bridges`.

const DAY = dayIndexOf({ year: 803, month: 4, day: 12 });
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

/** Klik na střed řeky tam, kde je most přijatelný. */
function click(): { x: number; z: number } {
  const points = watercourses(landscape)[0]!.line.points;
  for (let k = 3; k <= 7; k++) {
    const p = points[Math.floor((k / 10) * (points.length - 1))]!;
    const span = bridgeSpanAt(landscape, p.x, p.z, 0);
    const village = { dwellings: [], constructions: [], parts: [] };
    if (span && checkBridgePlacement(landscape, village, span).ok) return { x: p.x, z: p.z };
  }
  throw new Error('na řece se nenašlo místo pro most');
}

/** Ves, která zná dřevěný most (od roku 800), se 60 kládami. */
function settled(known = true): VillageState {
  const state = withBuiltFirstDwelling(
    foundVillage({ seed: 4242, day: DAY, dwellingPosition: { x: -50, z: -50, rotation: 0 } }),
  );
  state.woodLogs = 60;
  if (known) state.discoveries = { woodenBridge: 800 };
  return state;
}

function intent(): BuildIntent {
  return { kind: 'bridge', bridge: 'wood', ...click(), turnDeg: 0 };
}

function apply(state: VillageState, i: BuildIntent): ReturnType<typeof applyBuildIntent> {
  const before = structuredClone(state);
  const result = applyBuildIntent(state, state.lastDay, landscape, obstaclesOf(landscape), i);
  expect(state).toEqual(before);
  return result;
}

function started(): VillageState {
  const result = apply(settled(), intent());
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

describe('applyBuildIntent – dřevěný most', () => {
  it('ves bez novinky `woodenBridge` most nepostaví – Zatím neznámé', () => {
    const state = settled(false);
    state.discoveries = { woodenBridge: 900 };
    expect(apply(state, intent())).toEqual({ ok: false, reason: NOT_YET_KNOWN });
  });

  it('se znalostí zahájí stavbu: konce ze serveru, cena podle délky, rozestavěný je jen stavba', () => {
    const state = started();
    const c = state.constructions.at(-1)!;
    const span = bridgeSpanAt(landscape, click().x, click().z, 0)!;
    expect(c).toMatchObject({
      kind: 'bridge',
      done: 0,
      bridge: { kind: 'wood', ends: span.ends, over: span.over },
    });
    expect(c.cost).toBeGreaterThan(0);
    // práce nejvýš cena mostu (8 čd na metr) a překážky pod pásem
    expect(c.cost).toBeLessThanOrEqual(bridgeCost('wood', span.lengthM).laborManDays + 400);
    // klády z hromady (60 klád stačí na most přes řeku)
    expect(c.wood?.trees).toBe(bridgeCost('wood', span.lengthM).logs);
    expect(villageBridges(state)).toEqual([]);
  });

  it('klik mimo vodu odmítne', () => {
    const result = apply(settled(), { kind: 'bridge', bridge: 'wood', x: -50, z: 90, turnDeg: 0 });
    expect(result.ok).toBe(false);
  });

  it('druhý most přes týž tok na stejném místě odmítne (překryv)', () => {
    const second = apply(started(), intent());
    expect(second).toEqual({ ok: false, reason: 'Překrývá se s mostem.' });
  });

  it('kamenný most bez stavební huti nejde postavit (stone-bridge.test.ts)', () => {
    const state = settled();
    state.discoveries = { woodenBridge: 800, stoneBridge: 1130 };
    state.lastDay = dayIndexOf({ year: 1131, month: 1, day: 1 });
    const result = apply(state, { kind: 'bridge', bridge: 'stone', ...click(), turnDeg: 0 });
    expect(result).toEqual({ ok: false, reason: STONE_BRIDGE_NO_LODGE });
  });

  it('po práci stavby je most hotový v `bridges`; rozestavěný nic nepřevede', () => {
    const state = started();
    const c = state.constructions.at(-1)!;
    expect(standingBridges(state)).toEqual([]);
    c.done = c.cost;
    finishConstructions(state, DAY + 5, landscape);
    expect(state.constructions.some((x) => x.kind === 'bridge')).toBe(false);
    expect(c.bridge!.over).toBe('stream');
    expect(standingBridges(state)).toEqual([
      {
        id: c.id,
        kind: 'wood',
        ends: c.bridge!.ends,
        over: 'stream',
        builtDay: DAY + 5,
        wear: { condition: 1, abandonedDay: DAY + 5 },
      },
    ]);
    expect(state.chronicle.at(-1)).toMatchObject({
      kind: 'construction-finished',
      constructionKind: 'bridge',
    });
    // souhrn vsi: most přes potok výpravám mezi mapami brod řeky nenahradí, stojící most přes
    // řeku ano (plán mostů, Úloha 18)
    expect(villageDigest(state).riverBridge).toBeUndefined();
    state.bridges![0]!.over = 'river';
    expect(villageDigest(state).riverBridge).toBe(true);
    state.bridges![0]!.goneDay = DAY + 6;
    expect(villageDigest(state).riverBridge).toBeUndefined();
  });

  it('stavba po kouscích dní = vcelku (dostaví se ve vsi sama)', () => {
    const state = started();
    const a = advanceVillage(state, state.lastDay + 120, obstaclesOf(landscape), landscape);
    const b = advanceVillage(
      advanceVillage(state, state.lastDay + 60, obstaclesOf(landscape), landscape),
      state.lastDay + 120,
      obstaclesOf(landscape),
      landscape,
    );
    expect(b).toEqual(a);
  });

  it('zrušení rozestavěného mostu vrátí nespotřebované klády a stavba zmizí', () => {
    const state = started();
    const c = state.constructions.at(-1)!;
    const logsBefore = state.woodLogs ?? 0;
    const cancelled = cancelConstruction(state, state.lastDay, c.id);
    expect(cancelled.constructions.some((x) => x.kind === 'bridge')).toBe(false);
    expect(cancelled.woodLogs ?? 0).toBeGreaterThan(logsBefore);
  });
});

describe('stržení mostu', () => {
  function built(): VillageState {
    const state = started();
    const c = state.constructions.at(-1)!;
    c.done = c.cost;
    finishConstructions(state, DAY + 5, landscape);
    return state;
  }

  it('Zapálit most přesekne za práci útoku, klády nevrací, most zůstane gone cut; Rozebrat ne', () => {
    const state = built();
    const bridge = standingBridges(state)[0]!;
    const ref = { structure: 'bridge' as const, id: bridge.id };
    expect(burnCost(state, ref, state.lastDay)).toEqual({
      fire: false,
      laborManDays: WOODEN_BRIDGE.cutManHours / DEMOLITION.hoursPerManDay,
    });
    expect(demolishStructure(state, state.lastDay, ref)).toEqual({
      ok: false,
      reason: NOTHING_TO_DISMANTLE,
    });
    const result = burnStructure(state, state.lastDay, ref);
    if (!result.ok) throw new Error(result.reason);
    const job = result.state.constructions.at(-1)!;
    expect(job).toMatchObject({ kind: 'demolition', demolition: { ...ref, destroy: true } });
    // do dokončení stojí most dál
    expect(standingBridges(result.state)).toHaveLength(1);
    const logs = result.state.woodLogs ?? 0;
    job.done = job.cost;
    finishConstructions(result.state, state.lastDay + 3, landscape);
    expect(standingBridges(result.state)).toEqual([]);
    expect(villageBridges(result.state)[0]).toMatchObject({ id: bridge.id, gone: 'cut' });
    expect(villageBridges(result.state)[0]!.goneDay).toBe(state.lastDay + 3);
    expect(result.state.woodLogs ?? 0).toBe(logs);
  });

  it('most nejde opustit a stržený se znovu strhnout nedá', () => {
    const state = built();
    const ref = { structure: 'bridge' as const, id: standingBridges(state)[0]!.id };
    expect(abandonStructure(state, state.lastDay, ref)).toMatchObject({ ok: false });
    const result = burnStructure(state, state.lastDay, ref);
    if (!result.ok) throw new Error(result.reason);
    expect(burnStructure(result.state, state.lastDay, ref)).toMatchObject({ ok: false });
  });
});

describe('trailFordsBridged', () => {
  const ends: [[number, number], [number, number]] = [
    [0, -10],
    [0, 10],
  ];
  /** Osa stezky podél x = 0 s brodem uprostřed (z = 0), nebo mimo most (x = 30). */
  function fixture(x: number, bridges: boolean): Parameters<typeof trailFordsBridged>[0] {
    const road = {
      id: 1,
      points: [
        { x, z: -20 },
        { x, z: 20 },
      ],
      ground: { wet: [], fords: [20] },
    };
    return {
      trails: [{ builtDay: 1, pieces: [{ roadId: 1 }] }],
      roads: { roads: [road] },
      ...(bridges ? { bridges: [{ id: 9, kind: 'wood', ends, builtDay: 2 }] } : {}),
    } as unknown as Parameters<typeof trailFordsBridged>[0];
  }

  it('brod uvnitř půdorysu stojícího mostu je pod mostem, jinak ne', () => {
    expect(bridgeFootprint(ends)).toHaveLength(4);
    expect(trailFordsBridged(fixture(0, true))).toBe(true);
    expect(trailFordsBridged(fixture(30, true))).toBe(false);
    expect(trailFordsBridged(fixture(0, false))).toBe(false);
  });

  it('zaniklý most brod nekryje', () => {
    const state = fixture(0, true);
    state.bridges![0]!.goneDay = 3;
    expect(trailFordsBridged(state)).toBe(false);
  });
});
