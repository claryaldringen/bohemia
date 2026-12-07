// Cesta ke stavbě se vyšlape během stavby (building-paths.md – Pravidlo 1; Martin 5. 12. 2026:
// „když se postaví nová stavba, vyšlape se už během stavby k této nové stavbě cesta“ a „ano, od
// nejbližší cesty“). Prvním dnem práce na stavbě se vchodem se od vchodu staveniště najde
// nejrychlejší chůze k nejbližší živé cestě sítě (Dijkstra na mřížce chodců – tytéž ceny kroku
// jako hledání tras) a z ní vznikne vyšlapaná cesta s odbočkou a křižovatkou. Cesta nese id stavby
// (`Road.siteId`), s dokončením klíč stavby (`Road.to`). Deterministická vrstva (jen přesná
// aritmetika – soubor hlídá ESLint jako síť pěšin).

import { length2, type Landscape, type ObstacleLayer } from '../../landscape';
import { obstacleChangesAt } from '../core/obstacles';
import { ROAD_ACCESS, ROAD_ANCHORS, ROAD_REBUILD, SITE_ROAD } from '../rules';
import type {
  Construction,
  ConstructionKind,
  LegacyRoadFields,
  Road,
  RoadPoint,
  VillageRoads,
  VillageState,
} from '../types';
import {
  type BuildingEntrance,
  villageEntrances,
  villageStructurePoints,
} from './building-entrances';
import {
  type Grid,
  builtDwellingBuilding,
  cellX,
  cellZ,
  cellsIn,
  gateOf,
  passableNear,
  roadMask,
} from './network-grid';
import { NEIGHBOURS_8, PathHeap, stepCostBetween } from './network-search';
import { ENTRANCE_REACH_M, type PathVillage } from './network-types';
import { constructionPlanned, plannedBlockedAt } from './planned-blocked';
import { overgrownRoadNote } from './road-chronicle';
import { roadFullCondition, roadPieces } from './road-condition';
import { roadEndsNetwork, type RoadEndsNetwork } from './road-ends';
import { refreshJunctions } from './roads';
import { emptyRoads, endKey, formRoad, splitRoadWork, splitTrailPieces } from './roads-form';
import {
  BLOCK_MIN_RUN_M,
  abandonBlockedStretches,
  blockedRun,
  type OvergrownNote,
} from './roads-overgrow';
import { ATTACH_M, axisDistance } from './roads-geometry';
import { dropLegacyRoadFields } from './roads-v2';
import { plantingBlocker, type SpotContext } from './roads-trees';
import { trailTerrain } from './terrain';
import { pathVillageOf, villageWalkGrid } from './village';

/**
 * Kostel, molo, lom a most (building-paths.md – Rozhodnutí Martina, 5. 12. 2026 podle doporučení:
 * „cestu dostanou i kostel, molo a lom, most se napojí bližším koncem, milíř a obilné jámy ne“) –
 * stavby s cestou od 6. 12. 2026 (převod `withStructureRoads`).
 */
export const STRUCTURE_ROAD_KINDS: ReadonlySet<ConstructionKind> = new Set<ConstructionKind>([
  'church',
  'pier',
  'quarry',
  'bridge',
]);

/**
 * Stavby, ke kterým se vyšlape cesta (building-paths.md – Pravidlo 1: „Ke každé stavbě, kam se
 * chodí (dnešní vchody staveb – paths.md, Vchody), vede cesta.“): obydlí (i dílna a dvorec)
 * a jeho přestavba, hřbitov, ohrada, humno, modla a svatyně; navíc kostel, molo, lom a most
 * (`STRUCTURE_ROAD_KINDS`).
 */
export const SITE_ROAD_KINDS: ReadonlySet<ConstructionKind> = new Set<ConstructionKind>([
  'dwelling',
  'rebuild',
  'cemetery',
  'pen',
  'threshing-floor',
  'idol',
  'shrine',
  ...STRUCTURE_ROAD_KINDS,
]);

/**
 * Klíč vchodu staveniště ve `villageEntrances`: nové obydlí `site:<id stavby>`, přestavba
 * `dwelling:<id obydlí>`, hřbitov a ohrada (i rozšíření) klíčem své stavby, humno, modla,
 * svatyně, kostel, molo a most `<druh>:<id stavby>` (kostel, molo i most mají id stavby), lom
 * `quarry:<id výchozu>`; jiná stavba (nebo bez id) null.
 */
export function siteKeyOf(c: Construction): string | null {
  switch (c.kind) {
    case 'dwelling':
      return `site:${c.id}`;
    case 'rebuild':
      return c.dwellingId === null ? null : `dwelling:${c.dwellingId}`;
    case 'cemetery':
      return c.cemeteryId === null || c.cemeteryId === undefined
        ? null
        : `cemetery:${c.cemeteryId}`;
    case 'pen':
      return c.penId === null || c.penId === undefined ? null : `pen:${c.penId}`;
    case 'threshing-floor':
    case 'idol':
    case 'shrine':
    case 'church':
    case 'pier':
    case 'bridge':
      return `${c.kind}:${c.id}`;
    case 'quarry':
      return c.quarryOutcrop === undefined ? null : `quarry:${c.quarryOutcrop}`;
    default:
      return null;
  }
}

/**
 * Klíč dostavěné stavby, ke které cesta stavby vede (`Road.to`): nové obydlí `dwelling:<id nového
 * obydlí>` (`dwellingId`), jinak jako vchod staveniště (`siteKeyOf`); stavba bez cesty null.
 */
export function builtSiteKey(c: Construction, dwellingId: number | null): string | null {
  if (c.kind === 'dwelling') return dwellingId === null ? null : `dwelling:${dwellingId}`;
  return siteKeyOf(c);
}

/**
 * Nejrychlejší chůze od vchodu k cíli (building-paths.md – Pravidlo 1): Dijkstra z buněk `from`
 * (cena 0) po 8-okolí s cenou kroku jako hledání tras (`stepCostBetween` z ceny buněk `grid.base` –
 * skutečný čas chůze; úhlopříčně jen kolem průchodných rohů) k nejbližší buňce s `goal[c] = 1`.
 * Remízy: ze stejně drahých předchůdců i cílů vyhraje nižší index buňky. Vrátí středy buněk od
 * vchodu k cíli, nedosažitelný cíl null. Nic nemění.
 */
export function siteRoadAxis(
  grid: Grid,
  from: readonly number[],
  goal: Uint8Array,
): RoadPoint[] | null {
  const w = grid.width;
  const h = grid.height;
  const all = w * h;
  const cost = grid.base;
  const open = (c: number): boolean => cost[c]! !== Infinity;
  const dist = new Float64Array(all).fill(Infinity);
  const parent = new Int32Array(all).fill(-1);
  const heap = new PathHeap();
  for (const c of from) {
    if (c < 0 || c >= all || !open(c) || dist[c] === 0) continue;
    dist[c] = 0;
    heap.push(c, 0);
  }
  let found = -1;
  let foundAt = Infinity;
  while (heap.size > 0) {
    const c = heap.pop();
    const d = heap.topKey;
    if (d > dist[c]!) continue;
    // stejně daleké cíle se dobírají – vyhraje nižší index
    if (d > foundAt) break;
    if (goal[c] === 1) {
      if (found < 0 || c < found) {
        found = c;
        foundAt = d;
      }
      continue;
    }
    const i = c % w;
    const j = (c - i) / w;
    for (const [di, dj] of NEIGHBOURS_8) {
      const ii = i + di;
      const jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
      const n = jj * w + ii;
      if (!open(n)) continue;
      if (di !== 0 && dj !== 0 && (!open(j * w + ii) || !open(jj * w + i))) continue;
      const nd = d + stepCostBetween(grid, cost, c, n);
      if (nd < dist[n]!) {
        dist[n] = nd;
        parent[n] = c;
        heap.push(n, nd);
      } else if (nd === dist[n]! && c < parent[n]!) {
        // remíza – stejně drazí předchůdci se rozbalí dřív než buňka, pravidlo nezávisí na haldě
        parent[n] = c;
      }
    }
  }
  if (found < 0) return null;
  const cells: number[] = [];
  for (let c = found; c >= 0; c = parent[c]!) cells.push(c);
  cells.reverse();
  return cells.map((c) => ({ x: cellX(grid, c), z: cellZ(grid, c) }));
}

/**
 * Buňky vchodu: průchodné se středem do `ENTRANCE_REACH_M` od bodu vchodu (vzestupně); žádná –
 * nejbližší průchodná do dvou buněk (`passableNear`, jako brána domácnosti v hledání tras).
 */
export function cellsAround(grid: Grid, at: RoadPoint): number[] {
  const out: number[] = [];
  const r = ENTRANCE_REACH_M;
  cellsIn(grid, at.x - r, at.z - r, at.x + r, at.z + r, (c, x, z) => {
    if (grid.base[c]! !== Infinity && length2(x - at.x, z - at.z) <= r) out.push(c);
  });
  if (out.length > 0) return out;
  const near = passableNear(grid, at.x, at.z, 2);
  return near < 0 ? [] : [near];
}

/**
 * Brána přestavby na novém pozemku (`rebuild` s `plot` a `position` – polozemnice bez pozemku se
 * přestaví jinde): dům tam ještě nestojí ani jako staveniště sítě, brána z obdélníku budoucího
 * obydlí (`builtDwellingBuilding`, `gateOf`). Jiná stavba null.
 */
function movedRebuildGate(landscape: Landscape, c: Construction): RoadPoint | null {
  if (c.kind !== 'rebuild' || !c.plot || !c.position || c.dwellingType === null) return null;
  return gateOf(
    builtDwellingBuilding(landscape, {
      type: c.dwellingType,
      position: c.position,
      plot: c.plot,
      ...(c.plainShape ? { plainShape: true } : {}),
    }),
  );
}

/** Maska buněk kolem vchodů `targets` (`cellsAround`). */
export function entranceMask(grid: Grid, targets: readonly RoadPoint[]): Uint8Array {
  const mask = new Uint8Array(grid.width * grid.height);
  for (const t of targets) for (const c of cellsAround(grid, t)) mask[c] = 1;
  return mask;
}

/** Vchod z `targets` nejbližší bodu `p` (při shodě první). */
export function nearestEntrance(
  targets: readonly BuildingEntrance[],
  p: RoadPoint,
): BuildingEntrance {
  let best = targets[0]!;
  let bestD = Infinity;
  for (const t of targets) {
    const d = length2(t.x - p.x, t.z - p.z);
    if (d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

/**
 * Okolí nové cesty ke stavbě (`formRoad`): terén pěšin s překážkami, místa na stromy mimo stavby
 * vsi, překážky dne `day` a rozdělení prací a stezek s rozdělením úseku.
 */
export function siteRoadContext(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
): SpotContext {
  return {
    terrain: trailTerrain(landscape, obstacles),
    blocked: plantingBlocker(state, landscape),
    layer: obstacles,
    changes: obstacleChangesAt(state, day),
    seed: state.seed,
    split: (from, to) => {
      splitRoadWork(state.constructions, from, to);
      splitTrailPieces(state.trails, from, to);
    },
  };
}

/**
 * Cesty ke stavbám dne `day` (building-paths.md – Pravidlo 1; mutuje – volá simulace večer dne
 * před dokončením staveb, takže cestu má i stavba hotová za jediný den): každá stavba se vchodem
 * (`SITE_ROAD_KINDS`) s prvním dnem práce (`done > 0`) se zkusí jednou (`siteRoadDone`). Vede-li
 * do `ROAD_ANCHORS.entranceM` od vchodu staveniště živá cesta, nic. Jinak nejrychlejší chůze
 * (`siteRoadAxis`) od vchodu k nejbližší živé cestě (maska `roadMask`, bez opuštěných) – z ní
 * vyšlapaná cesta napojená do `ATTACH_M` (rozdělí cestu sítě) se `siteId`. Ves bez cesty: cíl je
 * vchod nejbližší stojící stavby (Otázka 2 plánu – první stavba vsi cestu nemá). Nedosažitelný
 * vchod (za vodou bez brodu, v ohradě) nebo osa kratší než `ROAD_ACCESS.minM` – žádná cesta.
 * První cesta vsi nese klíč sousední stavby (`Road.from`) – drží ji obě stavby (návrh Clauda).
 * Stavba přes cestu napřed dostane objížďku (`detourAround` – Otázka 4 plánu). Nakonec křižovatky
 * (`refreshJunctions`). Mřížka chodců jen, když je co hledat. Bez krajiny nic.
 */
export function siteRoadsDay(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
): void {
  if (!landscape) return;
  const due = state.constructions.filter(
    (c) => c.siteRoadDone !== true && c.done > 0 && SITE_ROAD_KINDS.has(c.kind),
  );
  if (due.length === 0) return;
  for (const c of due) c.siteRoadDone = true;
  let village: PathVillage | null = null;
  let walk: ReturnType<typeof villageWalkGrid> | undefined;
  let context: SpotContext | null = null;
  let formed = false;
  for (const c of due) {
    // stavba přes cestu – kus pod ní se opustí a vyšlape se objížďka (Otázka 4 plánu); síť se
    // změnila, ves pro pěšiny a mřížka chodců se spočtou znovu
    if (detourAround(state, day, landscape, obstacles, c.id).changed) {
      village = null;
      walk = undefined;
      formed = true;
    }
    const key = siteKeyOf(c);
    if (key === null) continue;
    village ??= pathVillageOf(state, day, landscape);
    const entrances = villageEntrances(village);
    const at = movedRebuildGate(landscape, c) ?? entrances.find((e) => e.key === key);
    if (!at) continue;
    const live = (state.roads?.roads ?? []).filter((r) => !r.abandoned && r.points.length >= 2);
    if (live.length > 0) {
      const near = axisDistance(live.map((r) => r.points));
      if (near(at.x, at.z) <= ROAD_ANCHORS.entranceM) continue;
    }
    // dokud ves cestu nemá, vede cesta k vchodu nejbližší stojící stavby (Otázka 2 plánu)
    const targets = live.length > 0 ? [] : entrances.filter((e) => e.built && e.key !== key);
    if (live.length === 0 && targets.length === 0) continue;
    if (walk === undefined) walk = villageWalkGrid(state, day, landscape, obstacles, village);
    if (!walk) break;
    const { grid } = walk;
    const goal =
      live.length > 0
        ? (roadMask(grid, live) ?? new Uint8Array(grid.width * grid.height))
        : entranceMask(grid, targets);
    const axis = siteRoadAxis(grid, cellsAround(grid, at), goal);
    if (!axis) continue;
    const points: RoadPoint[] = [{ x: at.x, z: at.z }, ...axis];
    const end = live.length === 0 ? nearestEntrance(targets, axis[axis.length - 1]!) : null;
    if (end) points.push({ x: end.x, z: end.z });
    const roads = (state.roads ??= emptyRoads(day));
    context ??= siteRoadContext(state, day, landscape, obstacles);
    const road = formRoad(
      roads,
      points,
      false,
      live.length > 0 ? ATTACH_M : false,
      day,
      () => 0,
      context,
      ROAD_ACCESS.minM,
    );
    if (!road) continue;
    road.siteId = c.id;
    // první cestu vsi drží i stavba, od jejíhož vchodu vede (návrh Clauda) – jinak by se zánikem
    // nové stavby zarostla a sousední stavba by o cestu přišla
    if (end) road.from = end.key;
    formed = true;
  }
  if (formed) refreshJunctions(state, day, landscape);
}

/** Výsledek objížďky stavby přes cestu (`detourAround`). */
export interface SiteDetour {
  /** Síť se změnila – kus pod plochou stavby se opustil nebo vznikla objížďka. */
  changed: boolean;
  /** Nové cesty objížďky (stopa stavby – `Road.siteId`). */
  roads: Road[];
}

/**
 * Objížďka stavby přes cestu (building-paths.md – Rozhodnutí Martina: „objížďka stavby přes cestu se
 * vyšlape během stavby“; plán – Otázka 4: „od jednoho konce přerušené cesty k druhému; bez ní
 * zůstane cesta přerušená“; mutuje). Volá `siteRoadsDay` prvním dnem práce na stavbě. Plocha stavby
 * (`constructionPlanned` → `plannedBlockedAt` – táž jako v náhledu u kurzoru a v měsíční kontrole)
 * přeruší živé cesty: kus pod ní se opustí hned (`abandonBlockedStretches` – jinak až 1. den
 * v měsíci; kus mohla opustit už měsíční kontrola před prvním dnem práce). Konce přerušení
 * (`breakEnds`) se spojí po řadě: od druhého (a dalšího) konce nejrychlejší chůze (`siteRoadAxis`,
 * plocha stavby neprůchodná) k buňkám konců, které už objížďka spojila, nebo k její ose → vyšlapaná
 * cesta se `siteId` stavby – stopa tmavne s postupem stavby a s dokončením dostane klíč stavby
 * (`finishSiteRoad`), takže ji drží stojící stavba. Méně než dva konce (cesta v ploše končí) nebo
 * nedosažitelný konec – cesta zůstane přerušená. Druh objížďky – vyšlapaná (návrh Clauda).
 */
export function detourAround(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  constructionId: number,
): SiteDetour {
  const roads = state.roads;
  const c = state.constructions.find((x) => x.id === constructionId);
  if (!roads || !c || !roads.roads.some((r) => !r.abandoned)) return { changed: false, roads: [] };
  const planned = constructionPlanned(state, c, landscape);
  const own = planned ? plannedBlockedAt(landscape, planned) : null;
  if (!own) return { changed: false, roads: [] };
  // konce cesty hráče pro kroniku opuštěného kusu (D67) – síť konců jen, když se řeže
  let net: RoadEndsNetwork | null = null;
  const noteOf = (roadId: number): OvergrownNote =>
    overgrownRoadNote(state, (net ??= roadEndsNetwork(state, landscape)), roadId);
  const cut = abandonBlockedStretches(roads, state.constructions, state.trails, own, noteOf);
  const ends = breakEnds(roads.roads, own);
  if (ends.length < 2) return { changed: cut, roads: [] };
  const walk = villageWalkGrid(state, day, landscape, obstacles);
  if (!walk) return { changed: cut, roads: [] };
  const grid = withBlocked(walk.grid, own);
  const context = siteRoadContext(state, day, landscape, obstacles);
  const made: Road[] = [];
  const linked: RoadPoint[] = [ends[0]!];
  for (const from of ends.slice(1)) {
    const atEnd = entranceMask(grid, linked);
    const goal = atEnd.slice();
    const onDetour = roadMask(grid, made);
    if (onDetour) for (let i = 0; i < goal.length; i++) if (onDetour[i] === 1) goal[i] = 1;
    const axis = siteRoadAxis(grid, cellsAround(grid, from), goal);
    if (!axis) continue;
    // osa došla ke konci (přesně do něj) nebo k ose objížďky (napojení do ATTACH_M)
    const last = axis[axis.length - 1]!;
    const lastCell =
      Math.round((last.z - grid.originZ) / grid.cellM) * grid.width +
      Math.round((last.x - grid.originX) / grid.cellM);
    const to = atEnd[lastCell] === 1 ? nearestPoint(linked, last) : null;
    const points: RoadPoint[] = [{ x: from.x, z: from.z }, ...axis];
    if (to) points.push({ x: to.x, z: to.z });
    const road = formRoad(
      roads,
      points,
      false,
      to ? false : ATTACH_M,
      day,
      () => 0,
      context,
      ROAD_ACCESS.minM,
    );
    if (!road) continue;
    road.siteId = c.id;
    made.push(road);
    linked.push(from);
  }
  return { changed: cut || made.length > 0, roads: made };
}

/**
 * Konce přerušení cest plochou `blocked` (`detourAround`): konce opuštěných kusů pod plochou
 * (souvislý běh aspoň `BLOCK_MIN_RUN_M`), ve kterých končí živá cesta – bez opakování, v pořadí
 * cest ve stavu (začátek osy před koncem). Nic nemění.
 */
export function breakEnds(
  roads: readonly Road[],
  blocked: (x: number, z: number) => boolean,
): RoadPoint[] {
  const live = new Set<string>();
  for (const r of roads) {
    if (r.abandoned || r.points.length < 2) continue;
    live.add(endKey(r.points[0]!));
    live.add(endKey(r.points[r.points.length - 1]!));
  }
  const out: RoadPoint[] = [];
  const seen = new Set<string>();
  for (const r of roads) {
    if (!r.abandoned || r.points.length < 2) continue;
    if (blockedRun(r.points, blocked) < BLOCK_MIN_RUN_M) continue;
    for (const p of [r.points[0]!, r.points[r.points.length - 1]!]) {
      const key = endKey(p);
      if (!live.has(key) || seen.has(key)) continue;
      seen.add(key);
      out.push({ x: p.x, z: p.z });
    }
  }
  return out;
}

/** Mřížka chodců `grid`, ve které je navíc neprůchodná plocha `blocked` (středy buněk). */
function withBlocked(grid: Grid, blocked: (x: number, z: number) => boolean): Grid {
  const base = grid.base.slice();
  for (let c = 0; c < base.length; c++) {
    if (base[c]! !== Infinity && blocked(cellX(grid, c), cellZ(grid, c))) base[c] = Infinity;
  }
  return { ...grid, base };
}

/** Bod z `points` nejbližší bodu `p` (při shodě první). */
function nearestPoint(points: readonly RoadPoint[], p: RoadPoint): RoadPoint {
  let best = points[0]!;
  let bestD = Infinity;
  for (const q of points) {
    const d = length2(q.x - p.x, q.z - p.z);
    if (d < bestD) {
      best = q;
      bestD = d;
    }
  }
  return best;
}

/**
 * Dostavěná stavba (building-paths.md – Pravidla 1 a 3; mutuje): cesta stavby `constructionId`
 * dostane klíč stavby `to` a přestane být stopou (`siteId` zmizí) – drží ji stojící stavba.
 * `moved` – obydlí se přestavbou přestěhovalo na nový pozemek a starý dům se zbořil: dřívější
 * cesty k němu klíč ztratí (i první cesta vsi, kterou držel – `from`) a zarůstají jako cesta ke
 * stržené stavbě.
 */
export function finishSiteRoad(
  roads: VillageRoads | undefined,
  constructionId: number,
  to: string,
  moved = false,
): void {
  if (moved) {
    for (const road of roads?.roads ?? []) {
      if (road.to === to) delete road.to;
      if (road.from === to) delete road.from;
    }
  }
  for (const road of roads?.roads ?? []) {
    if (road.siteId !== constructionId) continue;
    road.to = to;
    delete road.siteId;
  }
}

/**
 * Zrušená stavba (building-paths.md – Pravidlo 3, Otázka 3 plánu podle doporučení; mutuje): stopa
 * stavby `constructionId` přestane být držená (`siteId` zmizí) a zaroste za tolik, kolik jí stavba
 * dala – všechny kusy mají stav plný × postup stavby `progress` (0–1), nejméně
 * `SITE_ROAD.minShare`; dál bledne jako každá nedržená cesta.
 */
export function releaseSiteRoad(
  roads: VillageRoads | undefined,
  constructionId: number,
  progress: number,
): void {
  for (const road of roads?.roads ?? []) {
    if (road.siteId !== constructionId) continue;
    delete road.siteId;
    if (road.points.length < 2) continue;
    const full = roadFullCondition(road);
    const share = Math.min(1, Math.max(SITE_ROAD.minShare, progress));
    const c = Math.round(full * share);
    if (c >= full) continue;
    road.condition = roadPieces(road.points).map((p) => ({ x: p.x, z: p.z, c }));
  }
}

/**
 * Klíč vchodu hotové stavby do `ROAD_ANCHORS.entranceM` od bodu `p` (paths.md – Vchody): víc
 * vchodů – nejbližší, při shodě menší klíč; žádný null.
 */
function entranceKeyAt(entrances: readonly BuildingEntrance[], p: RoadPoint): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const e of entrances) {
    const d = length2(e.x - p.x, e.z - p.z);
    if (d > ROAD_ANCHORS.entranceM) continue;
    if (d < bestD || (d === bestD && best !== null && e.key < best)) {
      best = e.key;
      bestD = d;
    }
  }
  return best;
}

/**
 * Převod starší vsi na cesty ke stavbám (building-paths.md – Pravidlo 5; Martin 5. 12. 2026: „ok“ –
 * „Převod nechá dnešní cesty, zastaví vyšlapávání; cesty, které nevedou k žádné stavbě, začnou
 * zarůstat podle druhu. Stavbám bez cesty ji převod nedostaví.“). Na kopii, jednou: vyšlapanost,
 * smazané kusy a otisk sítě zmizí (`wear`, `lostRuns`, `tidyKey` – křižovatky se příští měsíc
 * srovnají); sčet cest pokračuje, kde skončil (`settledDay`, chybí-li – den vyšlapanosti, bez ní
 * další den). Živá cesta bez klíče, která začíná u vchodu hotové stavby, dostane `to`, a končí-li
 * u vchodu jiné hotové stavby, `from` (kus s koncem osy – rozdělení cesty ho nechá kusu u stavby;
 * návrh Clauda) – drží ji stavba, i když se branka později posune. Stopa rozestavěné stavby
 * (`siteId`) klíč dostane s dokončením. Stavba z `SITE_ROAD_KINDS` s prvním dnem práce už za
 * dřívějších pravidel dostane `siteRoadDone` – cestu jí převod nedostaví; stavba bez práce ji
 * dostane prvním dnem práce. Chybí-li příznaky dřívějších převodů sítě (`v2`, `rebuilt`,
 * `repaired`), dostane je – stará pole cest zmizí (`dropLegacyRoadFields`). Ves bez cest a ves už
 * převedená (sčet cest bez vyšlapanosti) – týž objekt.
 */
export function withBuildingPaths(state: VillageState, landscape: Landscape): VillageState {
  const roads: (VillageRoads & LegacyRoadFields) | undefined = state.roads;
  if (!roads || (roads.settledDay !== undefined && !roads.wear)) return state;
  const entrances = villageEntrances(pathVillageOf(state, state.lastDay, landscape)).filter(
    (e) => e.built,
  );
  const next: VillageRoads & LegacyRoadFields = {
    ...roads,
    settledDay: roads.settledDay ?? roads.wear?.day ?? state.lastDay + 1,
    roads: roads.roads.map((road) => {
      if (road.abandoned || road.points.length < 2) return road;
      if (road.siteId !== undefined || road.to !== undefined) return road;
      const to = entranceKeyAt(entrances, road.points[0]!);
      const end = entranceKeyAt(entrances, road.points[road.points.length - 1]!);
      const from = road.from ?? (end !== to ? end : null);
      if (to === null && from === (road.from ?? null)) return road;
      return { ...road, ...(to !== null ? { to } : {}), ...(from !== null ? { from } : {}) };
    }),
  };
  delete next.wear;
  delete next.lostRuns;
  delete next.tidyKey;
  // dřívější jednorázové převody sítě (nový formát, přestavba a oprava – do 5. 12. 2026) už
  // neběží: ves dostane jejich příznaky jako nová ves (`emptyRoads`)
  if (!next.v2) dropLegacyRoadFields(next);
  next.rebuilt ??= ROAD_REBUILD.version;
  next.repaired ??= 1;
  const constructions = state.constructions.map((c) =>
    SITE_ROAD_KINDS.has(c.kind) && c.done > 0 && !c.siteRoadDone
      ? { ...c, siteRoadDone: true as const }
      : c,
  );
  return { ...state, roads: next, constructions };
}

/**
 * Převod starší vsi na cesty ke kostelu, molu, lomu a mostu (building-paths.md – Rozhodnutí
 * Martina, 5. 12. 2026 podle doporučení, a Pravidlo 5: „Stavbám bez cesty ji převod nedostaví.“).
 * Na kopii: živá cesta (ne stopa stavby) s koncem do `ROAD_ANCHORS.entranceM` od vchodu stojící
 * stavby těchto druhů, ke které ještě žádná cesta s jejím klíčem nevede, dostane klíč do volného
 * pole – začátek osy `to`, konec osy `from` (jako `withBuildingPaths`) – drží ji stavba, i když
 * cesta vede i k jiné stavbě, která zanikne. Stavba těchto druhů s prvním dnem práce za dřívějších
 * pravidel dostane `siteRoadDone` – cestu jí převod nedostaví; bez práce ji dostane prvním dnem
 * práce. Idempotentní bez příznaku: stavba s klíčovanou cestou se znovu nepřevádí, stavba s prací
 * má po převodu i po každém dni `siteRoadDone`. Nic k převodu – týž objekt.
 */
export function withStructureRoads(state: VillageState): VillageState {
  let flagged = false;
  const constructions = state.constructions.map((c) => {
    if (!STRUCTURE_ROAD_KINDS.has(c.kind) || c.done <= 0 || c.siteRoadDone) return c;
    flagged = true;
    return { ...c, siteRoadDone: true as const };
  });
  const roads = state.roads;
  const keyed = new Map<number, { to?: string; from?: string }>();
  const live = (roads?.roads ?? []).filter(
    (r) => !r.abandoned && r.points.length >= 2 && r.siteId === undefined,
  );
  if (roads && live.length > 0) {
    const reached = new Set<string>();
    for (const r of live) {
      if (r.to !== undefined) reached.add(r.to);
      if (r.from !== undefined) reached.add(r.from);
    }
    for (const e of villageStructurePoints(state)) {
      if (!e.built || reached.has(e.key)) continue;
      const near = (p: RoadPoint): boolean =>
        length2(p.x - e.x, p.z - e.z) <= ROAD_ANCHORS.entranceM;
      for (const road of live) {
        const k = keyed.get(road.id) ?? {};
        if (road.to === undefined && k.to === undefined && near(road.points[0]!)) k.to = e.key;
        else if (
          road.from === undefined &&
          k.from === undefined &&
          near(road.points[road.points.length - 1]!)
        ) {
          k.from = e.key;
        } else continue;
        keyed.set(road.id, k);
      }
    }
  }
  if (!flagged && keyed.size === 0) return state;
  return {
    ...state,
    ...(flagged ? { constructions } : {}),
    ...(roads && keyed.size > 0
      ? {
          roads: {
            ...roads,
            roads: roads.roads.map((r) => {
              const k = keyed.get(r.id);
              return k ? { ...r, ...k } : r;
            }),
          },
        }
      : {}),
  };
}
