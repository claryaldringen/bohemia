import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  length2,
  obstaclesOf,
  watercourses,
  type LayerVersions,
  type ObstacleLayer,
  type SkeletonRiverPort,
  type SkeletonSlice,
} from '../../../landscape';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { applyBuildIntent } from '../../buildings/build-intent';
import { cancelConstruction } from '../../buildings/cancel-construction';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import {
  bridgeClickOf,
  bridgeSpanAt,
  checkBridgePlacement,
  type BridgeSpan,
} from '../../placement/placement-bridge';
import type { Point } from '../../placement/polygon';
import { STEWARD } from '../../rules/rules-steward';
import type { Bridge, BridgeKind, BridgeLoss, Construction, VillageState } from '../../types';
import { stewardDay } from '../steward';
import { bridgeRebuildStep } from '../steward-bridge';
import { isStewardBuilt, newSteward } from '../steward-state';

// Správce postaví přeseknutý most znovu (groups.md – Rozhodnutí Martina, řádek 38: „jinak ho nechá
// padnout a postaví znovu“; Rozhodnutí plánu 10; plán 2026-12-10-bridge-defence – Úloha 6).

const onStewardDay = (day: number): number =>
  Math.ceil(day / STEWARD.everyDays) * STEWARD.everyDays;
const DAY = onStewardDay(dayIndexOf({ year: 803, month: 4, day: 12 }));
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
const obstacles = obstaclesOf(landscape);
/** Vrstva bez překážek – dřevo vsi jsou jen klády na hromadě. */
const bare: ObstacleLayer = {
  version: obstacles.version,
  count: 0,
  id: new Uint32Array(0),
  x: new Float32Array(0),
  z: new Float32Array(0),
  kind: new Uint8Array(0),
  look: new Uint8Array(0),
  rotation: new Float32Array(0),
  scale: new Float32Array(0),
  impostor: new Uint8Array(0),
  tileStart: new Uint32Array(obstacles.tileStart.length),
  tileItems: new Uint32Array(0),
  size: obstacles.size,
  cellSizeM: obstacles.cellSizeM,
};
/** Natočení starého mostu od kolmice k toku – stavba znovu ho musí zopakovat. */
const TURN = 12;

/** Most přes řeku natočený o `TURN`, který jde postavit. */
function oldSpan(): BridgeSpan {
  const points = watercourses(landscape)[0]!.line.points;
  for (let k = 3; k <= 7; k++) {
    const p = points[Math.floor((k / 10) * (points.length - 1))]!;
    const span = bridgeSpanAt(landscape, p.x, p.z, TURN);
    const village = { dwellings: [], constructions: [], parts: [] };
    if (span && checkBridgePlacement(landscape, village, span, bare).ok) return span;
  }
  throw new Error('na řece se nenašlo místo pro most');
}
const SPAN = oldSpan();

/**
 * Ves se zapnutým správcem a 60 kládami, která zná dřevěný most; most přes řeku zanikl způsobem
 * `gone` (výchozí – přesekal ho útočník).
 */
function village(gone: BridgeLoss | null = 'cut', kind: BridgeKind = 'wood'): VillageState {
  const founded = foundVillage({
    seed: 4242,
    day: DAY,
    dwellingPosition: { x: -50, z: -50, rotation: 0 },
  });
  const s = withBuiltFirstDwelling({ ...founded, steward: newSteward(DAY, true) });
  s.woodLogs = 60;
  s.discoveries = { woodenBridge: 800 };
  const bridge: Bridge = {
    id: s.nextId++,
    kind,
    ends: SPAN.ends,
    over: SPAN.over,
    builtDay: DAY,
    ...(gone ? { goneDay: DAY, gone } : {}),
  };
  s.bridges = [bridge];
  return s;
}

const ctx = (day: number, layer: ObstacleLayer = bare) => ({
  day,
  landscape,
  obstacles: layer,
});

const bridgeWorks = (s: VillageState): Construction[] =>
  s.constructions.filter((c) => c.kind === 'bridge');

const distance = (a: Point, b: Point): number => length2(a[0] - b[0], a[1] - b[1]);

describe('bridgeClickOf – klik a natočení, které dají tytéž konce', () => {
  it('bridgeSpanAt z kliku dá konce do 1 m od starých', () => {
    const click = bridgeClickOf(landscape, SPAN.ends)!;
    expect(Math.abs(click.turnDeg - TURN)).toBeLessThan(5);
    const span = bridgeSpanAt(landscape, click.x, click.z, click.turnDeg)!;
    expect(distance(span.ends[0], SPAN.ends[0])).toBeLessThan(1);
    expect(distance(span.ends[1], SPAN.ends[1])).toBeLessThan(1);
  });

  it('konce mimo vodu – null', () => {
    expect(
      bridgeClickOf(landscape, [
        [-60, -60],
        [-40, -40],
      ]),
    ).toBeNull();
  });
});

describe('bridgeRebuildStep – správce postaví přeseknutý most znovu', () => {
  it('přeseknutý most znovu: v den správce stavba mostu na témže místě, starý `rebuilt`', () => {
    const s = village();
    stewardDay(s, DAY, landscape, obstacles);
    const works = bridgeWorks(s);
    expect(works).toHaveLength(1);
    const site = works[0]!.bridge!;
    expect(site.kind).toBe('wood');
    expect(distance(site.ends[0], SPAN.ends[0])).toBeLessThan(1);
    expect(distance(site.ends[1], SPAN.ends[1])).toBeLessThan(1);
    expect(isStewardBuilt(s, works[0]!.id)).toBe(true);
    expect(s.bridges![0]!.rebuilt).toBe(true);
  });

  it('jednou: zruší-li hráč stavbu, správce most znovu nestaví', () => {
    let s = village();
    bridgeRebuildStep(s, ctx(DAY));
    const work = bridgeWorks(s)[0]!;
    s = cancelConstruction(s, DAY, work.id);
    expect(bridgeWorks(s)).toEqual([]);
    bridgeRebuildStep(s, ctx(DAY + STEWARD.everyDays));
    expect(bridgeWorks(s)).toEqual([]);
    expect(s.bridges![0]!.rebuilt).toBe(true);
  });

  it('bez klád na cenu předem nic; po doplnění klád postaví', () => {
    const s = village();
    s.woodLogs = 0;
    bridgeRebuildStep(s, ctx(DAY));
    expect(bridgeWorks(s)).toEqual([]);
    expect(s.bridges![0]!.rebuilt).toBeUndefined();
    s.woodLogs = 60;
    bridgeRebuildStep(s, ctx(DAY + STEWARD.everyDays));
    expect(bridgeWorks(s)).toHaveLength(1);
    expect(s.bridges![0]!.rebuilt).toBe(true);
  });

  it('ves na útěku nestaví; po návratu postaví', () => {
    const s = village();
    s.refuge = { refId: 'r1', campaignId: 'c1', mode: 'all', departedDay: DAY };
    bridgeRebuildStep(s, ctx(DAY));
    expect(bridgeWorks(s)).toEqual([]);
    expect(s.bridges![0]!.rebuilt).toBeUndefined();
    delete s.refuge;
    bridgeRebuildStep(s, ctx(DAY + STEWARD.everyDays));
    expect(bridgeWorks(s)).toHaveLength(1);
  });

  it('most stržený povodní, hráčem, kamenný nebo stojící – nic', () => {
    for (const s of [village('flood'), village('torn'), village('cut', 'stone'), village(null)]) {
      const before = structuredClone(s);
      bridgeRebuildStep(s, ctx(DAY));
      expect(s).toEqual(before);
    }
  });

  it('správce vypnutý – nic', () => {
    const s = village();
    s.steward!.on = false;
    stewardDay(s, DAY, landscape, obstacles);
    expect(bridgeWorks(s)).toEqual([]);
    expect(s.bridges![0]!.rebuilt).toBeUndefined();
  });

  it('místo zabrané jiným mostem (stojícím i rozestavěným) – nic, `rebuilt` (není co stavět)', () => {
    const standing = village();
    standing.bridges!.push({
      id: standing.nextId++,
      kind: 'wood',
      ends: SPAN.ends,
      over: SPAN.over,
      builtDay: DAY,
    });
    bridgeRebuildStep(standing, ctx(DAY));
    expect(bridgeWorks(standing)).toEqual([]);
    expect(standing.bridges![0]!.rebuilt).toBe(true);

    const s = village();
    const click = bridgeClickOf(landscape, SPAN.ends)!;
    const player = applyBuildIntent(s, DAY, landscape, bare, {
      kind: 'bridge',
      bridge: 'wood',
      ...click,
    });
    if (!player.ok) throw new Error(player.reason);
    const building = player.state;
    bridgeRebuildStep(building, ctx(DAY));
    expect(bridgeWorks(building)).toHaveLength(1);
    expect(isStewardBuilt(building, bridgeWorks(building)[0]!.id)).toBe(false);
    expect(building.bridges![0]!.rebuilt).toBe(true);
  });

  it('dopočet po kouscích (1, 3 dny) = vcelku', { timeout: 120_000 }, () => {
    const start = village();
    const to = DAY + 2 * STEWARD.everyDays;
    const whole = advanceVillage(start, to, obstacles, landscape);
    expect(whole.bridges![0]!.rebuilt).toBe(true);
    expect(bridgeWorks(whole)).toHaveLength(1);
    const step = (n: number): VillageState => {
      let s = start;
      while (s.lastDay < to)
        s = advanceVillage(s, Math.min(to, s.lastDay + n), obstacles, landscape);
      return s;
    };
    expect(JSON.stringify(step(1))).toBe(JSON.stringify(whole));
    expect(JSON.stringify(step(3))).toBe(JSON.stringify(whole));
  });
});
