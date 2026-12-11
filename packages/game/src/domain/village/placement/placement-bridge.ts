// Umístění mostu (bridges.md; plán Mosty, mýto a karavany – Úloha 9, Rozhodnutí plánu 12 a 14):
// jeden klik na vodu, osa kolmo k toku, konce na prvním suchém bodu obou břehů. Osu a konce počítá
// server (stavba – konce se ukládají do stavu vsi) i prohlížeč (náhled u kurzoru) – jen přesná
// aritmetika (det-math, hlídá ESLint) a z krajiny s přesností prohlížeče (`browserPrecision` – osy
// toků ve Float32, výšky na cm), jinak by server z téhož kliku spočítal jiné konce než náhled.

import { FOREST_CROWN_MARGIN_M } from '../rules';
import { BRIDGE_TURN_MAX_DEG, bridgeLengthM } from '../rules/rules-bridges';
import {
  CLIMB_SLOPE,
  SLOPE_GRID_PER_TILE,
  SURFACE_CODES,
  browserPrecision,
  detAtan2,
  detCos,
  detSin,
  length2,
  pondMaskOf,
  type Landscape,
  type ObstacleLayer,
  type StreamSample,
  obstaclesOf,
  slopeAtWorld,
  tileOfWorldPoint,
  watercourses,
} from '../../landscape';
import { bridgeFootprint } from '../bridges/bridge-footprint';
import { obstacleStatus, outcropUnder, polygonsObstacles } from '../core/obstacles';
import { sacredSitesFor } from '../people/desecration';
import {
  FIELD_LAND,
  checkFootprintFree,
  freeForestClearing,
  groveTilesUnder,
  takenLandUnder,
  takenLandWarning,
} from './placement-land';
import { type PlacementVillage, type SacredPlacementCheck, fail } from './placement-types';
import { freeShape, ownedLand } from './placement-geometry';
import { sacredUnder, unreservedTrees } from './placement-dwellings';
import { withWarning } from './placement-fields';
import type { Point } from './polygon';
import type { BridgeWater } from '../types/types-bridges';

/** Důvod u kurzoru – pod bodem ani pod osou mostu není vodní tok (potok nebo řeka). */
export const BRIDGE_ONLY_OVER_WATER = 'Most jen přes vodní tok.';
/** Důvod u kurzoru – pod osou jsou dva toky (soutok) nebo tok dvakrát. */
export const BRIDGE_TWO_STREAMS = 'Most jen přes jeden tok.';
/** Důvod u kurzoru – konec mostu na neprůchodném svahu nebo v tůni (`CLIMB_SLOPE`). */
export const BRIDGE_STEEP_BANK = 'Na tento břeh se nedá dojít.';

/** Most přes vodní tok: konce na březích (m, na cm), délka (m, nahoru na celé) a druh toku. */
export interface BridgeSpan {
  ends: [Point, Point];
  lengthM: number;
  over: BridgeWater;
}

/** Krok vzorkování osy mostu (m). */
const STEP_M = 0.5;
/** Půlení kroku u břehu – konec mostu na ≈ 1 cm od okraje vody. */
const REFINE_STEPS = 6;

/** Voda v bodě: index toku z `watercourses` (nejbližší okraj vody, při shodě dřívější), nebo −1. */
function courseAt(
  l: Landscape,
  x: number,
  z: number,
): { course: number; sample: StreamSample | null } {
  const courses = watercourses(l);
  let course = -1;
  let best: StreamSample | null = null;
  for (let k = 0; k < courses.length; k++) {
    const sample = courses[k]!.line.nearest(x, z);
    if (sample.bankDistance < 0 && (best === null || sample.bankDistance < best.bankDistance)) {
      best = sample;
      course = k;
    }
  }
  return { course, sample: best };
}

/** Na cm – konce mostu se ukládají do stavu vsi. */
function toCm(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Konec mostu od bodu (x, z) ve vodě ve směru (dx, dz): první suchý bod (krok `STEP_M`, u břehu
 * půlením). Mimo krajinu sídla null.
 */
function bankEnd(l: Landscape, x: number, z: number, dx: number, dz: number): Point | null {
  const half = (l.size * l.cellSizeM) / 2;
  const wet = (t: number): boolean => courseAt(l, x + dx * t, z + dz * t).course >= 0;
  let t = STEP_M;
  for (;;) {
    const px = x + dx * t;
    const pz = z + dz * t;
    if (px <= -half || px >= half || pz <= -half || pz >= half) return null;
    if (!wet(t)) break;
    t += STEP_M;
  }
  let lo = t - STEP_M;
  let hi = t;
  for (let k = 0; k < REFINE_STEPS; k++) {
    const mid = (lo + hi) / 2;
    if (wet(mid)) lo = mid;
    else hi = mid;
  }
  return [toCm(x + dx * hi), toCm(z + dz * hi)];
}

/**
 * Most z bodu (x, z) na vodě (Rozhodnutí plánu 12): osa kolmo k toku v místě kliku, natočená
 * o `turnDeg` (nejvýš ± `BRIDGE_TURN_MAX_DEG`, víc se ořízne), konce na prvním suchém bodu obou
 * břehů – první konec na levém břehu (po proudu vlevo). Bod mimo vodní tok (potok, přítok, řeka
 * kostry i prémie; tůňka mokřadu ne) nebo osa, která z krajiny sídla vyjde dřív než na břeh, → null.
 * Druh toku podle vody v místě kliku. Stejný vstup – stejný výsledek na serveru i v prohlížeči.
 */
export function bridgeSpanAt(
  l: Landscape,
  x: number,
  z: number,
  turnDeg: number,
): BridgeSpan | null {
  if (![x, z, turnDeg].every(Number.isFinite)) return null;
  // osy toků s přesností prohlížeče – náhled i server spočítají z kliku tytéž konce
  const w = browserPrecision(l);
  const at = courseAt(w, x, z);
  if (!at.sample) return null;
  const turn =
    (Math.min(BRIDGE_TURN_MAX_DEG, Math.max(-BRIDGE_TURN_MAX_DEG, turnDeg)) * Math.PI) / 180;
  const flow = length2(at.sample.flowX, at.sample.flowZ);
  if (flow === 0) return null;
  // kolmice doleva od proudu (−tz, tx), natočená o `turn`
  const px = -at.sample.flowZ / flow;
  const pz = at.sample.flowX / flow;
  const cos = detCos(turn);
  const sin = detSin(turn);
  const dx = px * cos - pz * sin;
  const dz = px * sin + pz * cos;
  const left = bankEnd(w, x, z, dx, dz);
  const right = bankEnd(w, x, z, -dx, -dz);
  if (!left || !right) return null;
  const ends: [Point, Point] = [left, right];
  return { ends, lengthM: bridgeLengthM(ends), over: watercourses(w)[at.course]!.kind };
}

/**
 * Klik a natočení, ze kterých `bridgeSpanAt` dá konce `ends` znovu (správce staví přeseknutý most
 * na témže místě – `steward-bridge.ts`): bod kliku je střed konců, natočení je úhel osy (od druhého
 * konce k prvnímu – první konec leží vlevo po proudu) od kolmice k toku v tom bodě. Střed mimo
 * vodní tok → null.
 */
export function bridgeClickOf(
  l: Landscape,
  ends: readonly [Point, Point],
): { x: number; z: number; turnDeg: number } | null {
  const [a, b] = ends;
  const x = (a[0] + b[0]) / 2;
  const z = (a[1] + b[1]) / 2;
  const at = courseAt(browserPrecision(l), x, z);
  if (!at.sample) return null;
  const flow = length2(at.sample.flowX, at.sample.flowZ);
  if (flow === 0) return null;
  // kolmice doleva od proudu jako v `bridgeSpanAt`, osa od druhého konce k prvnímu
  const px = -at.sample.flowZ / flow;
  const pz = at.sample.flowX / flow;
  const ux = a[0] - b[0];
  const uz = a[1] - b[1];
  const turn = detAtan2(px * uz - pz * ux, px * ux + pz * uz);
  return { x, z, turnDeg: (turn * 180) / Math.PI };
}

/**
 * Co je pod osou mostu: kolik souvislých úseků vody (vzorky po `STEP_M` od konce ke konci) a kolik
 * různých toků v nich.
 */
function waterUnder(l: Landscape, a: Point, b: Point): { runs: number; courses: number } {
  const length = length2(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(length / STEP_M));
  const courses = new Set<number>();
  let runs = 0;
  let inWater = false;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const { course } = courseAt(l, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
    if (course >= 0) {
      if (!inWater) runs++;
      courses.add(course);
    }
    inWater = course >= 0;
  }
  return { runs, courses: courses.size };
}

/**
 * Dojde se z konce mostu na břeh (bridges.md – pod neprůchodný svah ne)? Opěra mostu sahá do
 * jednoho kroku mřížky svahu (`SLOPE_GRID_PER_TILE`, ≈ 3,75 m) za konec – stačí, když je v ní bod
 * se sklonem do `CLIMB_SLOPE` mimo vodu a tůňky mokřadu (sklon břehu koryta přímo u vody bývá
 * i v rovné nivě nad mezí – návrh Clauda). Skalní stěna nebo sráz nad vodou neprojde.
 */
function reachableEnd(l: Landscape, end: Point, ux: number, uz: number): boolean {
  const reach = l.cellSizeM / SLOPE_GRID_PER_TILE;
  const steps = Math.ceil(reach / STEP_M);
  const ponds = pondMaskOf(l);
  for (let k = 0; k <= steps; k++) {
    const x = end[0] + ux * k * STEP_M;
    const z = end[1] + uz * k * STEP_M;
    const tile = tileOfWorldPoint(l, x, z);
    if (!tile) return false;
    if (slopeAtWorld(l, x, z) > CLIMB_SLOPE || courseAt(l, x, z).course >= 0) continue;
    const index = tile.y * l.size + tile.x;
    if (l.surface[index] === SURFACE_CODES.water && ponds[index] === 1) continue;
    return true;
  }
  return false;
}

/**
 * Smí most stát (Rozhodnutí plánu 12)? `span` z `bridgeSpanAt` (null – klik mimo vodní tok).
 * Odmítnuto: bez vody pod osou, víc toků pod osou (soutok) nebo tok dvakrát, konec mostu na
 * neprůchodném svahu nebo v tůni, pás mostu přes stavbu, molo, opevnění nebo jiný most (stojící
 * i rozestavěný – `checkFootprintFree`). Pás mostu na souši (u konců) se vyklízí jako u mola:
 * stromy a kameny za práci, skalní výchoz a posvátné místo ne; díly polí pod ním se zmenší
 * (varování).
 */
export function checkBridgePlacement(
  landscape: Landscape,
  village: PlacementVillage | null,
  span: BridgeSpan | null,
  obstacles: ObstacleLayer = obstaclesOf(landscape),
): SacredPlacementCheck {
  const none = {
    obstacleCost: 0,
    obstacleIds: [],
    clearedTrees: 0,
    obstacleCounts: {},
    takenLand: [],
  };
  if (!span) return { ...fail(BRIDGE_ONLY_OVER_WATER), ...none };
  const [a, b] = span.ends;
  if (![a[0], a[1], b[0], b[1]].every(Number.isFinite)) {
    return { ...fail('Neplatná poloha – most.'), ...none };
  }
  if (!tileOfWorldPoint(landscape, a[0], a[1]) || !tileOfWorldPoint(landscape, b[0], b[1])) {
    return { ...fail('Most musí stát uvnitř krajiny sídla.'), ...none };
  }
  // voda pod osou a břehy s přesností prohlížeče (`browserPrecision`) – jako `bridgeSpanAt`
  const precise = browserPrecision(landscape);
  const water = waterUnder(precise, a, b);
  if (water.runs === 0) return { ...fail(BRIDGE_ONLY_OVER_WATER), ...none };
  if (water.runs > 1 || water.courses > 1) return { ...fail(BRIDGE_TWO_STREAMS), ...none };
  const length = length2(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / length;
  const uz = (b[1] - a[1]) / length;
  for (const [end, sign] of [
    [a, -1],
    [b, 1],
  ] as const) {
    if (!reachableEnd(precise, end, sign * ux, sign * uz)) {
      return { ...fail(BRIDGE_STEEP_BANK, { points: [{ x: end[0], z: end[1] }] }), ...none };
    }
  }
  const land = bridgeFootprint(span.ends);
  const free = checkFootprintFree(landscape, village, [freeShape(land)], FIELD_LAND);
  if (!free.ok) return { ...free, ...none };
  const status = obstacleStatus(village?.obstacleChanges);
  if (outcropUnder(obstacles, status, land)) {
    return { ...fail('Stojí tu skalní výchoz – ten osadníci neodstraní.'), ...none };
  }
  const sites = sacredSitesFor(village, obstacles);
  const sacredProblem = sacredUnder(landscape, obstacles, sites, [land]);
  if (sacredProblem) return { ...fail(sacredProblem), ...none };
  const crowned = widened(span.ends, FOREST_CROWN_MARGIN_M);
  const fields = ownedLand(
    landscape,
    village,
    ['field'],
    groveTilesUnder(landscape, sites, [crowned]),
  );
  const forest = freeForestClearing(landscape, village, [land], [crowned], fields);
  const tally = polygonsObstacles(
    obstacles,
    status,
    forest.polygons,
    fields,
    sites.protectedTrees,
    forest.options,
  );
  const takenLand = takenLandUnder(landscape, village, [land]);
  return {
    ...withWarning(takenLandWarning(landscape, village, takenLand)),
    obstacleCost: tally.cost + forest.cost,
    obstacleIds: tally.ids,
    clearedTrees: unreservedTrees(village, tally.treeIds),
    obstacleCounts: tally.counts,
    takenLand,
  };
}

/** Pás mostu rozšířený o `margin` m na každou stranu i za konce (pruh pod korunami stromů). */
function widened(ends: readonly [Point, Point], margin: number): Point[] {
  const [a, b] = ends;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = length2(dx, dz) || 1;
  const ux = (dx / length) * margin;
  const uz = (dz / length) * margin;
  const shape = bridgeFootprint([
    [a[0] - ux, a[1] - uz],
    [b[0] + ux, b[1] + uz],
  ]);
  const nx = (-dz / length) * margin;
  const nz = (dx / length) * margin;
  return [
    [shape[0]![0] + nx, shape[0]![1] + nz],
    [shape[1]![0] + nx, shape[1]![1] + nz],
    [shape[2]![0] - nx, shape[2]![1] - nz],
    [shape[3]![0] - nx, shape[3]![1] - nz],
  ];
}
