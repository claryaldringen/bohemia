// Souběžné cesty (roads.md – Úseky a rozcestí): dostavěná vozová cesta vyřízne kusy slabších cest
// souběžné s ní (`absorbParallelRoads`); konce tras pro konce cesty v kronice (`anchorTermini`).
// (Měsíční úklid sítě – copánky, díry, pahýly, cesty k vchodům – do 5. 12. 2026.)

import { length2 } from '../../landscape';
import { ROAD_TREES, WAGON_MERGE } from '../rules';
import {
  type Construction,
  type Road,
  type RoadGrade,
  type RoadPoint,
  type Trail,
  type VillageRoads,
} from '../types';
import {
  MIN_ROAD_M,
  PARALLEL_MIN_M,
  PARALLEL_STEP_M,
  alongsideRoad,
  axisDistance,
  axisSlice,
  groundPart,
  lengthsAlong,
  resample,
  roadLengthM,
} from './roads-geometry';
import { retrailPieces } from './roads-overgrow';
import { dropGoneTrailPieces, mergeRoadChains, roadsInWork } from './roads-form';
import { type RoadAnchors, nearAnchor } from './road-anchors';

/** Síla stupně cesty – vozová cesta (roads.md – Vozová cesta) je nejsilnější. */
const GRADE_RANK: Readonly<Record<RoadGrade, number>> = {
  trodden: 0,
  improved: 1,
  wagon: 3,
};

/** Pořadí síly cest: vyšší stupeň, starší, víc provozu loni, menší id – silnější dřív. */
function strongerRoad(a: Road, b: Road): number {
  const grade = (r: Road): number => GRADE_RANK[r.grade];
  return (
    grade(b) - grade(a) ||
    // vozová cesta před pěší (wagons.md – Vyjeté cesty)
    (b.cart ? 1 : 0) - (a.cart ? 1 : 0) ||
    a.bornDay - b.bornDay ||
    (b.traffic[b.traffic.length - 1] ?? 0) - (a.traffic[a.traffic.length - 1] ?? 0) ||
    a.id - b.id
  );
}

/** Nejdelší souběžný kus osy `road` se silnějšími cestami `stronger` (od–do v m); jinak null. */
function parallelRun(
  road: Road,
  stronger: readonly Road[],
): { from: number; to: number; partner: Road } | null {
  if (stronger.length === 0) return null;
  const samples = resample(road.points, null, PARALLEL_STEP_M).points;
  const at = lengthsAlong(samples);
  let best: { from: number; to: number; partner: Road } | null = null;
  let start = -1;
  let partner: Road | null = null;
  const close = (end: number): void => {
    if (start < 0 || !partner) return;
    const from = at[start]!;
    const to = at[end]!;
    if (to - from >= PARALLEL_MIN_M && (!best || to - from > best.to - best.from)) {
      best = { from, to, partner };
    }
  };
  samples.forEach((p, k) => {
    const before = samples[Math.max(0, k - 1)]!;
    const after = samples[Math.min(samples.length - 1, k + 1)]!;
    const along = stronger.filter((r) => alongsideRoad([r], p, before, after));
    if (along.length > 0) {
      if (start < 0) {
        start = k;
        partner = along[0]!;
      }
      return;
    }
    close(k - 1);
    start = -1;
    partner = null;
  });
  close(samples.length - 1);
  return best;
}

/**
 * Po dostavění úseku vozové cesty (roads.md – Vozová cesta; mutuje): kusy slabších cest souběžné
 * s ní se vyříznou hned (`mergeParallelRoads`) a navazující úseky se
 * spojí – kde vozová cesta vede po ose staré cesty, nahradí ji bez dočasného rozcestí.
 */
export function absorbParallelRoads(
  roads: VillageRoads,
  constructions: Construction[],
  trails?: readonly Trail[],
): void {
  if (mergeParallelRoads(roads, constructions, trails)) {
    mergeRoadChains(roads, constructions, trails);
    dropGoneTrailPieces(roads, trails);
  }
}

/**
 * Souběžné pevné cesty se sloučí (mutuje): z mladší / slabší cesty se vyřízne kus, který vede
 * souběžně se silnější (`parallelRun`) – zbytky kratší než MIN_ROAD_M zmizí, delší zůstanou jako
 * úseky (první s id cesty, další s novým). Místa na stromy ve vyříznutém kusu: se stromem do ROAD_TREES.offsetM.to + 1 m
 * od silnější cesty přejdou k ní, ostatní stromy stojí dál bez cesty (jako u zarostlé). Jabloně
 * vyříznutého kusu patří silnější cestě. Cesty ve stavbě (vylepšení, výsadba) se nemění. Vozová
 * cesta se vyřízne jen souběžnou silnější vozovou a jen bez ztráty konce (`wagonCutKeepsEnds` –
 * paths.md, Zdvojená vozová cesta). Vrátí, jestli něco sloučil.
 */
export function mergeParallelRoads(
  roads: VillageRoads,
  constructions: readonly Construction[],
  /** Zemské stezky – po vyříznutí prostředního kusu vedou po obou zbytcích. */
  trails?: readonly Trail[],
): boolean {
  const building = roadsInWork(constructions);
  let merged = false;
  for (let guard = roads.roads.length * 2; guard > 0; guard--) {
    const order = roads.roads.filter((r) => !r.abandoned).sort(strongerRoad);
    let cut: { road: Road; from: number; to: number; partner: Road } | null = null;
    // od nejslabší – se silnějšími než ona
    for (let i = order.length - 1; i > 0 && !cut; i--) {
      const road = order[i]!;
      if (building.has(road.id) || road.points.length < 2) continue;
      // vozová cesta (roads.md – Vozová cesta) se pěší cestou nevyřízne – jen souběžnou silnější
      // vozovou (paths.md – Zdvojená vozová cesta); silnější než vozová jsou jen vozové, a to jen
      // hotové – rozestavěná ještě nejezdí, hotová se kvůli ní nevyřízne
      const stronger =
        road.grade === 'wagon'
          ? order.slice(0, i).filter((r) => !building.has(r.id))
          : order.slice(0, i);
      const run = parallelRun(road, stronger);
      if (run && (road.grade !== 'wagon' || wagonCutKeepsEnds(road, run, stronger))) {
        cut = { road, ...run };
      }
    }
    if (!cut) break;
    cutRoad(roads, cut.road, cut.from, cut.to, cut.partner, trails);
    merged = true;
  }
  return merged;
}

/**
 * Smí se ze slabší vozové cesty `road` vyříznout souběžný kus `run` (paths.md – Zdvojená vozová
 * cesta)? Partner musí být vozová cesta a konec úseku, který by vyříznutím zmizel (kus začíná na
 * začátku nebo končí na konci osy), musí ležet do `WAGON_MERGE.endM` od osy silnější vozové cesty –
 * jinak by vozová síť přišla o spojení (konec u humna, dvorce, pole). Vnitřní konce zbytků leží
 * u silnější vozové do 12 m.
 */
function wagonCutKeepsEnds(
  road: Road,
  run: { from: number; to: number; partner: Road },
  stronger: readonly Road[],
): boolean {
  if (run.partner.grade !== 'wagon') return false;
  const wagons = axisDistance(stronger.filter((r) => r.grade === 'wagon').map((r) => r.points));
  const length = roadLengthM(road);
  const first = road.points[0]!;
  const last = road.points[road.points.length - 1]!;
  // zbytek kratší než MIN_ROAD_M zmizí s vyříznutým kusem – jeho konec taky
  if (run.from < MIN_ROAD_M && wagons(first.x, first.z) > WAGON_MERGE.endM) return false;
  if (length - run.to < MIN_ROAD_M && wagons(last.x, last.z) > WAGON_MERGE.endM) return false;
  return true;
}

/** Vyřízne z úseku `road` kus od `from` do `to` m (souběžný s `partner`) – mutuje. */
function cutRoad(
  roads: VillageRoads,
  road: Road,
  from: number,
  to: number,
  partner: Road,
  trails?: readonly Trail[],
): void {
  const length = roadLengthM(road);
  const pieces = [
    { a: 0, b: from },
    { a: to, b: length },
  ].filter(({ a, b }) => b - a >= MIN_ROAD_M);
  const made: Road[] = pieces.map(({ a, b }, k) => {
    const points = axisSlice(road.points, a, b);
    return {
      id: k === 0 ? road.id : roads.nextId++,
      points,
      bornDay: road.bornDay,
      grade: road.grade,
      traffic: [...road.traffic],
      spots: [],
      ...(road.ground ? { ground: groundPart(road.ground, a, b) } : {}),
      ...(road.cart ? { cart: true as const } : {}),
      ...(road.unbridged ? { unbridged: true as const } : {}),
      ...(road.swath ? { swath: true as const } : {}),
      ...(road.cartTraffic ? { cartTraffic: [...road.cartTraffic] } : {}),
    };
  });
  // místa na stromy a jabloně k nejbližšímu kusu, ve vyříznutém kusu k silnější cestě
  const partnerAxis = axisDistance([partner.points]);
  const axes = made.map((r) => axisDistance([r.points]));
  const occupied = new Set(roads.trees.map((t) => t.spot));
  const nearPiece = (x: number, z: number): Road | null => {
    let best: Road | null = null;
    let bestD = ROAD_TREES.offsetM.to + 1;
    made.forEach((r, k) => {
      const d = axes[k]!(x, z);
      if (d <= bestD) {
        best = r;
        bestD = d;
      }
    });
    return best;
  };
  for (const spot of road.spots) {
    const piece = nearPiece(spot.x, spot.z);
    if (piece) piece.spots.push(spot);
    else if (occupied.has(spot.id) && partnerAxis(spot.x, spot.z) <= ROAD_TREES.offsetM.to + 1) {
      partner.spots.push(spot);
    }
  }
  for (const apple of roads.apples ?? []) {
    if (apple.roadId !== road.id) continue;
    apple.roadId = (nearPiece(apple.x, apple.z) ?? partner).id;
  }
  // stav kusů k nejbližšímu zbytku (paths.md – Zarůstání)
  for (const q of road.condition ?? []) {
    const piece = nearPiece(q.x, q.z);
    if (piece) (piece.condition ??= []).push(q);
  }
  const index = roads.roads.indexOf(road);
  retrailPieces(trails, roads, road.id, road.points, made);
  roads.roads.splice(index, 1, ...made);
}

// --- konce tras ---------------------------------------------------------------------------------

/**
 * Konec úseku je skutečný volný konec (brána domu, cíl – pole, voda, les –, slepý konec), když
 * do tolika metrů (m) leží kotva nebo konec trasy – trasa tam nepokračuje. Jinde pokračuje (díra).
 */
export const TERMINUS_M = 6;

function isTerminus(p: RoadPoint, termini: readonly RoadPoint[]): boolean {
  return termini.some((t) => length2(t.x - p.x, t.z - p.z) <= TERMINUS_M);
}

/**
 * Konce tras (paths.md – Síť – kotvy): konec úseku je skutečný konec, když leží u kotvy – v jejím
 * dosahu nebo u kraje mapy (`nearAnchor`), nebo do TERMINUS_M od ní. Jinde je to díra.
 */
export function anchorTermini(anchors: RoadAnchors): (p: RoadPoint) => boolean {
  return (p) => nearAnchor(anchors, p.x, p.z) || isTerminus(p, anchors.points);
}
