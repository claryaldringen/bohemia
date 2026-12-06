// Kotvy cest (paths.md – Síť – kotvy, pahýly a úklid; Martin, #6: „Každá cesta vede odněkud
// někam: od vchodu budovy, křižovatky nebo kraje mapy k jinému takovému místu. Pahýly bez cíle
// nevznikají.“). Cesta vede ke stavbě (building-paths.md – Pravidlo 1), proto jsou kotvami vchody
// staveb a místa bez stavění (místo pro vodu, lesní místo, rudiště, hliniště – `villageEntrances`),
// volné konce cest k okraji pole, sadu a vinice (`Road.to`) a kraj mapy. Trasy domácností se
// neukládají (plán cest ke stavbám, Úloha 13 – dřív kotvy dávaly konce uložených tras).
// Deterministická vrstva (jen přesná aritmetika – soubor hlídá ESLint jako síť pěšin).

import {
  nearestWaterPair,
  riverCenterline,
  streamCenterline,
  type Landscape,
} from '../../landscape';
import { ROAD_ANCHORS, TRAIL } from '../rules/rules-roads';
import type { Direction8, RoadPoint, VillageState } from '../types';
import { villageEntrances } from './building-entrances';
import { EDGE_MARGIN_M } from './terrain';
import { pathVillageOf } from './village';

export type RoadAnchorKind = 'entrance' | 'goal' | 'edge';

/** Místo, kde smí cesta končit: bod a dosah (m). */
export interface RoadAnchor {
  x: number;
  z: number;
  kind: RoadAnchorKind;
  reachM: number;
  /**
   * Místo kotvy – klíč stavby (`dwelling:<id>`, `cemetery:<id>`, `pen:<id>`, `field:<id>`…), místa
   * (`water` – u řeky `water:river`, `wood`, `ore`, `clay`) pro panel cesty (konce cesty). Úklid ho
   * nepotřebuje.
   */
  place?: string;
}

/** Kotvy vsi: vchody staveb, místa, konce cest k polím a kraj mapy (polovina strany krajiny, m). */
export interface RoadAnchors {
  points: RoadAnchor[];
  halfM: number;
}

function anchorOf(p: RoadPoint, kind: RoadAnchorKind, place: string): RoadAnchor {
  return {
    x: p.x,
    z: p.z,
    kind,
    reachM: kind === 'entrance' ? ROAD_ANCHORS.entranceM : ROAD_ANCHORS.goalM,
    place,
  };
}

/**
 * Je voda u bodu (x, z) potok, nebo řeka (Martin 14. 11. 2026: „teče tam přece potok“)? Řeka jen
 * tam, kde je nejbližší vodou některá řeka mapy (kostry i prémiová); jinak potok (každá mapa má
 * potok). Klíč kotvy vody je pak `water` (potok) nebo `water:river` (řeka).
 */
export function waterKindAt(landscape: Landscape, x: number, z: number): 'stream' | 'river' {
  const river = riverCenterline(landscape);
  if (!river) return 'stream';
  return nearestWaterPair(streamCenterline(landscape), river, x, z).second ? 'river' : 'stream';
}

/**
 * Místo kotvy z klíče vchodu (`villageEntrances`): místo pro vodu `water` (u řeky `water:river` –
 * `waterKindAt`), lesní místo `wood`, rudiště `ore`, hliniště `clay` – cíle bez vchodu; jinak
 * klíč stavby a vchod.
 */
function placeOf(
  key: string,
  at: RoadPoint,
  landscape: Landscape,
): { place: string; kind: RoadAnchorKind } {
  const prefix = key.split(':')[0]!;
  if (prefix === 'water') {
    const river = waterKindAt(landscape, at.x, at.z) === 'river';
    return { place: river ? 'water:river' : 'water', kind: 'goal' };
  }
  if (prefix === 'forest') return { place: 'wood', kind: 'goal' };
  if (prefix === 'ore' || prefix === 'clay') return { place: prefix, kind: 'goal' };
  return { place: key, kind: 'entrance' };
}

/** Cesty k okraji celku (`Road.to`) – pole, sad, vinice (building-paths.md – Rozhodnutí Martina). */
const UNIT_ROAD = /^(field|orchard|vineyard):/;

/**
 * Kotvy vsi (k poslednímu dni dopočtu): vchody staveb a místa bez stavění (`villageEntrances` –
 * i rozestavěné), volné konce cest k okraji pole, sadu a vinice (konec, který nesdílí bod s jinou
 * živou cestou – `goal` s klíčem celku); stejný bod a druh jednou.
 */
export function roadAnchors(state: VillageState, landscape: Landscape): RoadAnchors {
  const points: RoadAnchor[] = [];
  const seen = new Set<string>();
  const add = (p: RoadPoint, kind: RoadAnchorKind, place: string): void => {
    const key = `${kind}:${p.x},${p.z}`;
    if (seen.has(key)) return;
    seen.add(key);
    points.push(anchorOf(p, kind, place));
  };
  const village = pathVillageOf(state, Math.max(0, state.lastDay), landscape);
  for (const e of villageEntrances(village)) {
    const { place, kind } = placeOf(e.key, e, landscape);
    add({ x: e.x, z: e.z }, kind, place);
  }
  const live = (state.roads?.roads ?? []).filter((r) => !r.abandoned && r.points.length >= 2);
  const shared = new Map<string, number>();
  for (const r of live) {
    for (const p of r.points) shared.set(`${p.x},${p.z}`, (shared.get(`${p.x},${p.z}`) ?? 0) + 1);
  }
  for (const r of live) {
    if (!r.to || !UNIT_ROAD.test(r.to)) continue;
    for (const p of [r.points[0]!, r.points[r.points.length - 1]!]) {
      if (shared.get(`${p.x},${p.z}`) === 1) add(p, 'goal', r.to);
    }
  }
  return { points, halfM: (landscape.size * landscape.cellSizeM) / 2 };
}

/**
 * Smí cesta končit v bodě (x, z)? Do dosahu kotvy, nebo u kraje mapy: terén pěšin končí
 * `EDGE_MARGIN_M` před okrajem a zemská stezka k sousedovi končí do `TRAIL.edgeBandM` od něj
 * (cesta k sousedovi má konec tam), s tolerancí `goalM` na vzorkování.
 */
export function nearAnchor(anchors: RoadAnchors, x: number, z: number): boolean {
  if (edgeDirectionAt(anchors, x, z)) return true;
  return anchors.points.some((a) => {
    const dx = a.x - x;
    const dz = a.z - z;
    return dx * dx + dz * dz <= a.reachM * a.reachM;
  });
}

/**
 * Leží bod (x, z) u kraje mapy (pás jako v `nearAnchor`)? Směr kraje (sever = +z, východ = +x;
 * v rohu šikmo), jinak null.
 */
export function edgeDirectionAt(anchors: RoadAnchors, x: number, z: number): Direction8 | null {
  const edge = anchors.halfM - EDGE_MARGIN_M - TRAIL.edgeBandM - ROAD_ANCHORS.goalM;
  const ns = z >= edge ? 'N' : z <= -edge ? 'S' : '';
  const ew = x >= edge ? 'E' : x <= -edge ? 'W' : '';
  const direction = `${ns}${ew}`;
  return direction === '' ? null : (direction as Direction8);
}
