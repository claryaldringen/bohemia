import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  obstaclesOf,
  watercourses,
  type LayerVersions,
  type SkeletonRiverPort,
} from '../../../landscape';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { applyBuildIntent } from '../../buildings/build-intent';
import { cancelConstruction } from '../../buildings/cancel-construction';
import { CHURCH_NO_QUARRY, masonryJobOf, masonryMaterials } from '../../buildings/church-build';
import { demolishStructure, demolitionBlock } from '../../buildings/demolition';
import { STONE_BRIDGE_STAYS } from '../../buildings/structure-use';
import { foundVillage } from '../../core/actions';
import { NOT_YET_KNOWN } from '../../core/discoveries';
import { advanceVillage } from '../../core/simulate';
import { stoneOnHand } from '../../fortification/state/stone';
import { bridgeSpanAt, checkBridgePlacement } from '../../placement/placement-bridge';
import {
  LIME,
  MASON_CRAFTS,
  MORTAR,
  STONE_BRIDGE,
  WOODEN_BRIDGE,
  bridgeCost,
  stoneBridgeCenteringManDays,
  stoneBridgeCost,
  stoneBridgeManDaysPerM,
} from '../../rules';
import type { BridgeSite, Construction, MasonCraft, Person, VillageState } from '../../types';
import { standingBridges, wornBridge } from '../bridge';
import {
  STONE_BRIDGE_NO_LODGE,
  startStoneBridge,
  stoneBridgeBlocked,
  stoneBridgeStartProblem,
} from '../stone-bridge';

// Kamenný most (bridges.md – Cena: „kamenný most se staví jako kostel“; plán Mosty, mýto a karavany –
// Úloha 14): staveniště huti jako kostel – lámání, vápno, písek, základy a zdi, skruž v přípravě.

const DAY = dayIndexOf({ year: 1131, month: 3, day: 1 });
const YEAR = 365;
/** Potok a řeka kostry (bridges.md – Cena: řeka kostry 25–45 m, přes potok pár metrů). */
const BROOK: BridgeSite = {
  kind: 'stone',
  ends: [
    [0, 0],
    [0, 6],
  ],
};
const RIVER: BridgeSite = {
  kind: 'stone',
  ends: [
    [0, 0],
    [0, 30],
  ],
};

/** Ves s karolinskou hutí (mistři `crafts`), lomem 300 m od mostu a dospělými muži navíc. */
function masonVillage(crafts: readonly MasonCraft[] = MASON_CRAFTS, men = 0): VillageState {
  const base = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: -90, z: -90, rotation: 0 } }),
  );
  const home = base.dwellings[0]!.id;
  let id = base.nextId;
  const person = (extra: Partial<Person>): Person => ({
    id: id++,
    bornDay: DAY - 30 * YEAR,
    dwellingId: home,
    sex: 'male',
    faith: 'christian',
    ...extra,
  });
  const masters = crafts.map((mason) => person({ mason }));
  const helpers = Array.from({ length: men }, () => person({}));
  return {
    ...base,
    nextId: id,
    people: [...base.people, ...masters, ...helpers],
    // maso a luštěniny – mistři by s čistě obilnou stravou odešli (lodge-life.ts)
    storesKg: base.storesKg + 200000,
    meatKg: 20000,
    legumesKg: 20000,
    woodLogs: 200,
    discoveries: { woodenBridge: 800, stoneBridge: 1130 },
    faith: { rodBaptizedDay: DAY - 90 },
    lodge: { circle: 'carolingian', invitedDay: DAY - 60 },
    quarries: [{ outcropId: 7, x: 300, z: 0, rotation: 0, builtDay: DAY - 10 }],
  };
}

function started(state: VillageState, site: BridgeSite = BROOK): VillageState {
  const r = startStoneBridge(state, state.lastDay, null, null, site);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

const siteOf = (s: VillageState): Construction | undefined =>
  s.constructions.find((c) => c.kind === 'bridge');

describe('cena kamenného mostu (jako kostel)', () => {
  it('potok 6 m a řeka 30 m: zdivo, kámen, vápno, vápenec, písek a skruž', () => {
    for (const lengthM of [6, 30]) {
      const cost = stoneBridgeCost(lengthM);
      const masonry = STONE_BRIDGE.masonryM3PerM * lengthM;
      expect(cost.masonryM3).toBe(masonry);
      expect(cost.stoneM3).toBe(masonry);
      expect(cost.limeT).toBeCloseTo(masonry * MORTAR.limeTPerMasonryM3);
      expect(cost.limestoneT).toBeCloseTo(cost.limeT * LIME.limestonePerLimeT);
      expect(cost.sandM3).toBeCloseTo(masonry * MORTAR.m3PerMasonryM3 * MORTAR.sandShare);
      expect(cost.work.roof).toBe(0);
      expect(cost.work.decor).toBe(0);
      expect(bridgeCost('stone', lengthM).logs).toBe(lengthM * STONE_BRIDGE.centeringLogsPerM);
    }
    // řeka 30 m: 300 m³ zdiva, 19,5 t vápna
    expect(stoneBridgeCost(30).limeT).toBeCloseTo(19.5);
  });

  it('práce staveniště (s pecí, skruží a nošením z lomu 300 m) je 8–12× dřevěného', () => {
    const ratio = stoneBridgeManDaysPerM() / WOODEN_BRIDGE.manDaysPerM;
    expect(ratio).toBeGreaterThanOrEqual(8);
    expect(ratio).toBeLessThanOrEqual(12);
    for (const site of [BROOK, RIVER]) {
      const c = siteOf(started(masonVillage(), site))!;
      const lengthM = site === BROOK ? 6 : 30;
      // klády z hromady – kácení nic nestojí, příprava je jen skruž
      expect(c.stoneBridge!.prepManDays).toBe(stoneBridgeCenteringManDays(lengthM));
      const wood = bridgeCost('wood', lengthM).laborManDays;
      expect(c.cost / wood).toBeGreaterThanOrEqual(8);
      expect(c.cost / wood).toBeLessThanOrEqual(12);
    }
  });
});

describe('zahájení', () => {
  it('bez stavbyvedoucího huti nebo bez lomu odmítne; jinak bez ceny předem', () => {
    const noBuilder = masonVillage(['mason', 'stonemason']);
    expect(stoneBridgeStartProblem(noBuilder)).toBe(STONE_BRIDGE_NO_LODGE);
    expect(startStoneBridge(noBuilder, DAY, null, null, BROOK)).toEqual({
      ok: false,
      reason: STONE_BRIDGE_NO_LODGE,
    });
    const noLodge: VillageState = { ...masonVillage(), lodge: undefined };
    expect(stoneBridgeStartProblem(noLodge)).toBe(STONE_BRIDGE_NO_LODGE);
    const noQuarry = { ...masonVillage(), quarries: [] };
    expect(startStoneBridge(noQuarry, DAY, null, null, BROOK)).toEqual({
      ok: false,
      reason: CHURCH_NO_QUARRY,
    });
    const state = masonVillage();
    const next = started(state);
    const c = siteOf(next)!;
    expect(c).toMatchObject({ kind: 'bridge', done: 0, bridge: BROOK });
    expect(c.stoneBridge).toMatchObject({ quarryId: 7, limeT: 0 });
    // lom 300 m od středu mostu (0, 3)
    expect(c.stoneBridge!.quarryDistanceM).toBeCloseTo(Math.hypot(300, 3));
    // dřevo skruže a pálení vápna z hromady (10 m³ … 3,9 t vápna × 750 kg + 6 klád po 100 kg)
    expect(c.wood?.fromPile).toBe(Math.ceil((6 * 100 + 3.9 * 750) / 100));
    expect(next.coins).toBe(state.coins);
  });

  it('zašedlé: bez novinky „Zatím neznámé.“, pak huť a lom', () => {
    const state = masonVillage();
    expect(stoneBridgeBlocked(state, DAY)).toBeNull();
    expect(stoneBridgeBlocked(state, dayIndexOf({ year: 1129, month: 1, day: 1 }))).toBe(
      NOT_YET_KNOWN,
    );
    expect(stoneBridgeBlocked({ ...state, quarries: [] }, DAY)).toBe(CHURCH_NO_QUARRY);
  });
});

describe('stavba v simulaci', () => {
  // muž navíc – stavby staví jen muži (population.md – Práce)
  const state = started(masonVillage(MASON_CRAFTS, 1));

  it('most přes potok postaví huť jako kostel; hotový nechátrá, pomocníci se učí', () => {
    let s = state;
    for (let d = 0; d < 3 * YEAR && siteOf(s); d += 10) {
      s = advanceVillage(s, s.lastDay + 10, null, null);
    }
    expect(siteOf(s)).toBeUndefined();
    const bridge = standingBridges(s)[0]!;
    expect(bridge).toMatchObject({ kind: 'stone', ends: BROOK.ends });
    expect(bridge.wear).toBeUndefined();
    expect(wornBridge(s, bridge.id)).toBeUndefined();
    // zdí se jen v sezóně – most není hotový dřív než v dubnu
    expect(bridge.builtDay).toBeGreaterThan(dayIndexOf({ year: 1131, month: 4, day: 1 }));
    const helpers = s.people.filter((p) => !p.mason && (p.masonryXp?.mason ?? 0) > 0);
    expect(helpers.length).toBeGreaterThan(0);
    // kamenný most strhnout nejde (bridges.md – Kdo smí most zničit)
    const ref = { structure: 'bridge' as const, id: bridge.id };
    expect(demolitionBlock(s, ref)).toBe(STONE_BRIDGE_STAYS);
    expect(demolishStructure(s, s.lastDay, ref)).toEqual({ ok: false, reason: STONE_BRIDGE_STAYS });
  });

  it('vcelku = po kouscích přes 1. 11. a 1. 4.', () => {
    const to = dayIndexOf({ year: 1132, month: 5, day: 15 });
    const whole = advanceVillage(state, to, null, null);
    let chunked = state;
    for (const end of [
      dayIndexOf({ year: 1131, month: 10, day: 31 }),
      dayIndexOf({ year: 1131, month: 11, day: 1 }),
      dayIndexOf({ year: 1132, month: 3, day: 31 }),
      dayIndexOf({ year: 1132, month: 4, day: 1 }),
      to,
    ]) {
      chunked = advanceVillage(chunked, end, null, null);
    }
    expect(chunked).toEqual(whole);
  });

  it('zrušení vrátí nalámaný a nezazděný kámen na hromadu', () => {
    const s = advanceVillage(state, dayIndexOf({ year: 1131, month: 5, day: 1 }), null, null);
    const c = siteOf(s)!;
    const m = masonryMaterials(masonryJobOf(c)!);
    expect(m.stoneM3).toBeGreaterThan(m.builtM3);
    const cancelled = cancelConstruction(s, s.lastDay, c.id);
    expect(siteOf(cancelled)).toBeUndefined();
    expect(stoneOnHand(cancelled) - stoneOnHand(s)).toBeCloseTo(m.stoneM3 - m.builtM3);
  });
});

describe('applyBuildIntent – kamenný most přes řeku', () => {
  const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
  const port = (
    side: SkeletonRiverPort['side'],
    at: number,
    flow: 'in' | 'out',
  ): SkeletonRiverPort => ({
    side,
    at,
    widthM: 35,
    flow,
  });
  const landscape = generateLandscape(1, SKELETON, undefined, {
    world: 1,
    rivers: [port('N', 60, 'in'), port('S', 70, 'out')],
    trails: [],
  });
  const click = (): { x: number; z: number } => {
    const points = watercourses(landscape)[0]!.line.points;
    for (let k = 3; k <= 7; k++) {
      const p = points[Math.floor((k / 10) * (points.length - 1))]!;
      const span = bridgeSpanAt(landscape, p.x, p.z, 0);
      const village = { dwellings: [], constructions: [], parts: [] };
      if (span && checkBridgePlacement(landscape, village, span).ok) return { x: p.x, z: p.z };
    }
    throw new Error('na řece se nenašlo místo pro most');
  };
  const apply = (state: VillageState): ReturnType<typeof applyBuildIntent> =>
    applyBuildIntent(state, state.lastDay, landscape, obstaclesOf(landscape), {
      kind: 'bridge',
      bridge: 'stone',
      ...click(),
      turnDeg: 0,
    });

  it('bez novinky „Zatím neznámé.“, bez huti odmítne, s hutí a lomem zahájí stavbu huti', () => {
    const unknown = masonVillage();
    unknown.discoveries = { woodenBridge: 800, stoneBridge: 1200 };
    expect(apply(unknown)).toEqual({ ok: false, reason: NOT_YET_KNOWN });
    const noLodge: VillageState = { ...masonVillage(), lodge: undefined };
    expect(apply(noLodge)).toEqual({ ok: false, reason: STONE_BRIDGE_NO_LODGE });
    const result = apply(masonVillage());
    if (!result.ok) throw new Error(result.reason);
    const c = siteOf(result.state)!;
    expect(c.bridge?.kind).toBe('stone');
    expect(c.stoneBridge?.quarryId).toBe(7);
    // písník u vody pod mostem
    expect(c.stoneBridge!.sandPit).not.toEqual(c.stoneBridge!.kiln);
  });
});
