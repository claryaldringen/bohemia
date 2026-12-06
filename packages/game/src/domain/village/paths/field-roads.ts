// Cesta k okraji vzdáleného pole, sadu a vinice (building-paths.md – Rozhodnutí Martina, 5. 12.
// 2026: „Pokud bude pole, sad či vinice dál od vsi, ať vede cesta k nejbližšímu okraji takového
// pole“; „ano, 50 m“). Pole, sad a vinice jsou „dál od vsi“, když je poslední kus chůze od sítě
// cest k jejich nejbližšímu okraji delší než `FIELD_ROAD.minM`; cesta po tom kusu se vyšlape prvním
// dnem zakládání pole (sad a vinice prvním dnem výsadby) – rovnou plná s klíčem celku (`Road.to`
// – `field:<id>`, `orchard:<id>`, `vineyard:<id>`). Celek se posoudí jednou (`roadDone`); se
// zrušením pole, sadu či vinice klíč zmizí a cesta zarůstá jako ke stržené stavbě (Pravidlo 3).
// Deterministická vrstva (jen přesná aritmetika – soubor hlídá ESLint jako síť pěšin).

import { length2, type Landscape, type ObstacleLayer } from '../../landscape';
import { FIELD_ROAD, ROAD_ANCHORS } from '../rules';
import type { Construction, Road, RoadPoint, VillageState } from '../types';
import { villageEntrances } from './building-entrances';
import { lastLegMap } from './last-legs';
import { type Grid, cellsIn, squareCellsOf } from './network-grid';
import type { PathSquare, PathVillage } from './network-types';
import { refreshJunctions } from './roads';
import { pathVillageOf, villageWalkGrid } from './village';
import { isPlaceKey, legOf, legRoad, liveRoads, networkOf } from './village-places';

/** Druh celku s cestou k okraji. */
type FieldUnitKind = 'field' | 'orchard' | 'vineyard';

/** Celek – pole, sad nebo vinice: druh, id a objekt stavu s příznakem `roadDone`. */
interface FieldUnit {
  kind: FieldUnitKind;
  id: number;
  target: { roadDone?: true };
}

/** Klíč celku (`field:<id>`, `orchard:<id>`, `vineyard:<id>` – `fieldRoadKeys`). */
function unitKey(u: FieldUnit): string {
  return `${u.kind}:${u.id}`;
}

/** Celky vsi v pořadí pole, sady, vinice (pořadí ve stavu). */
function fieldUnits(state: VillageState): FieldUnit[] {
  return [
    ...state.fields.map((f) => ({ kind: 'field' as const, id: f.id, target: f })),
    ...(state.orchards ?? []).map((o) => ({ kind: 'orchard' as const, id: o.id, target: o })),
    ...(state.vineyards ?? []).map((v) => ({ kind: 'vineyard' as const, id: v.id, target: v })),
  ];
}

/** Celek, který zakládá (vysazuje) stavba `c`; jiná stavba null. */
function constructionUnit(c: Construction): { kind: FieldUnitKind; id: number } | null {
  if (c.kind === 'field' && c.fieldId !== null) return { kind: 'field', id: c.fieldId };
  if (c.kind === 'orchard' && c.orchardId != null) return { kind: 'orchard', id: c.orchardId };
  if (c.kind === 'vineyard' && c.vineyardId != null) return { kind: 'vineyard', id: c.vineyardId };
  return null;
}

/** Čtverce celku v pěšinové vsi (díly pole, čtverce sadu a vinice); chybí-li, prázdné. */
function unitSquares(village: PathVillage, u: FieldUnit): readonly PathSquare[] {
  if (u.kind === 'field') return village.fields.find((f) => f.id === u.id)?.parts ?? [];
  const list = u.kind === 'orchard' ? village.orchards : village.vineyards;
  return list?.find((o) => o.id === u.id)?.squares ?? [];
}

/** Buňky celku v mřížce – uvnitř i na vnější hraně (`squareCellsOf`). */
function unitCells(grid: Grid, squares: readonly PathSquare[]): number[] {
  const { inside, edge } = squareCellsOf(grid, squares);
  return [...inside, ...edge];
}

/**
 * Cesty k okraji vzdálených polí, sadů a vinic v den `day` (building-paths.md – Rozhodnutí Martina,
 * 5. 12. 2026; mutuje – volá simulace večer dne před dokončením staveb, takže cestu má i pole
 * založené za jediný den). Celek bez `roadDone`, jehož stavba (založení pole, výsadba sadu
 * a vinice) má první den práce (`done > 0`), dostane `roadDone` a posoudí se jednou: poslední kus
 * od sítě k jeho nejbližšímu okraji (`legOf` nad buňkami celku – mapa posledních kusů ze živých
 * cest; ves bez cesty – od vchodů stojících staveb, jako místa) delší než `FIELD_ROAD.minM` →
 * vyšlapaná cesta po tom kusu od okraje k síti (`legRoad` – napojená do `ATTACH_M`, rovnou plná
 * s klíčem celku). Bližší celek ani nedosažitelný cestu nedostane; ves bez cesty i stojící stavby
 * taky ne. Nakonec křižovatky. Mřížka chodců jen, když je co posoudit. Bez krajiny nic.
 */
export function fieldRoadsDay(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
): void {
  if (!landscape) return;
  const started = new Set<string>();
  for (const c of state.constructions) {
    const u = c.done > 0 ? constructionUnit(c) : null;
    if (u) started.add(`${u.kind}:${u.id}`);
  }
  if (started.size === 0) return;
  const due = fieldUnits(state).filter((u) => !u.target.roadDone && started.has(unitKey(u)));
  if (due.length === 0) return;
  for (const u of due) u.target.roadDone = true;
  const village = pathVillageOf(state, day, landscape);
  const buildings = villageEntrances(village).filter((e) => e.built && !isPlaceKey(e.key));
  let live = liveRoads(state);
  if (live.length === 0 && buildings.length === 0) return;
  const walk = villageWalkGrid(state, day, landscape, obstacles, village);
  if (!walk) return;
  const { grid } = walk;
  let map = lastLegMap(grid, networkOf(grid, live, buildings));
  let formed = false;
  for (const u of due) {
    const leg = legOf(map, unitCells(grid, unitSquares(village, u)));
    if (!leg || leg.costM <= FIELD_ROAD.minM) continue;
    const to = unitKey(u);
    const road = legRoad(
      state,
      day,
      landscape,
      obstacles,
      grid,
      null,
      leg,
      buildings,
      live.length > 0,
      to,
    );
    if (!road) continue;
    formed = true;
    // další celek se napojí i na novou cestu
    live = liveRoads(state);
    map = lastLegMap(grid, networkOf(grid, live, buildings));
  }
  if (formed) refreshJunctions(state, day, landscape);
}

/** Na celku se už pracovalo – založený nebo zakládaný díl, vysazený nebo sázený čtverec. */
function unitWorked(state: VillageState, u: FieldUnit): boolean {
  if (u.kind === 'field') {
    return state.parts.some(
      (p) => p.fieldId === u.id && (p.state !== 'founding' || p.foundingDone > 0),
    );
  }
  const list = u.kind === 'orchard' ? state.orchards : state.vineyards;
  const squares = list?.find((o) => o.id === u.id)?.squares ?? [];
  return squares.some((s) => s.plantedDay !== null || s.plantingDone > 0);
}

/** Konec osy cesty – začátek (`start`, klíč `to`) nebo konec (klíč `from`). */
function roadEnd(road: Road, start: boolean): RoadPoint {
  return start ? road.points[0]! : road.points[road.points.length - 1]!;
}

/** Vzdálenost bodu `p` k nejbližší buňce z `cells` do `r` m; dál Infinity. */
function nearCellDistance(grid: Grid, cells: ReadonlySet<number>, p: RoadPoint, r: number): number {
  let best = Infinity;
  cellsIn(grid, p.x - r, p.z - r, p.x + r, p.z + r, (c, x, z) => {
    if (!cells.has(c)) return;
    const d = length2(x - p.x, z - p.z);
    if (d <= r && d < best) best = d;
  });
  return best;
}

/**
 * Převod starší vsi na cesty k polím (building-paths.md – Pravidlo 5: „Převod nechá dnešní cesty
 * … Stavbám bez cesty ji převod nedostaví.“). Na kopii, jednou: pole, sad a vinice, na kterých se
 * už pracovalo (`unitWorked`), dostanou `roadDone` – cestu jim převod nedostaví; celek bez práce
 * ji dostane prvním dnem zakládání. Živá cesta (ne stopa stavby) končící do `ROAD_ANCHORS.goalM`
 * od buňky takového celku dostane jeho klíč – nejbližší konec (remíza nižší id), začátek osy `to`,
 * konec osy `from` (jako místa), jen do volného pole – když je celek i bez té cesty dál než
 * `FIELD_ROAD.minM` od sítě (návrh Clauda: k poli za humny nová pravidla cestu nevedou, stará
 * cesta k němu zarůstá). Ves bez takového celku (i už převedená) – týž objekt.
 */
export function withFieldRoads(
  state: VillageState,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
): VillageState {
  const due = fieldUnits(state).filter((u) => !u.target.roadDone && unitWorked(state, u));
  if (due.length === 0) return state;
  const marked = new Set(due.map(unitKey));
  const mark = <T extends { id: number }>(kind: FieldUnitKind, list: T[]): T[] =>
    list.map((o) => (marked.has(`${kind}:${o.id}`) ? { ...o, roadDone: true as const } : o));
  const next: VillageState = { ...state, fields: mark('field', state.fields) };
  if (state.orchards) next.orchards = mark('orchard', state.orchards);
  if (state.vineyards) next.vineyards = mark('vineyard', state.vineyards);
  if (!state.roads) return next;
  const day = state.lastDay;
  const village = pathVillageOf(state, day, landscape);
  const walk = villageWalkGrid(state, day, landscape, obstacles, village);
  if (!walk) return next;
  const { grid } = walk;
  const buildings = villageEntrances(village).filter((e) => e.built && !isPlaceKey(e.key));
  const all = liveRoads(state);
  const live = all.filter((r) => r.siteId === undefined);
  // klíče přidané cestám: id cesty → to / from
  const keyed = new Map<number, { to?: string; from?: string }>();
  const free = (road: Road, start: boolean): boolean => {
    const k = keyed.get(road.id);
    return start
      ? road.to === undefined && k?.to === undefined
      : road.from === undefined && k?.from === undefined;
  };
  for (const u of due) {
    const list = unitCells(grid, unitSquares(village, u));
    const cells = new Set(list);
    let best: { road: Road; start: boolean; d: number } | null = null;
    for (const road of live) {
      for (const start of [true, false]) {
        if (!free(road, start)) continue;
        const d = nearCellDistance(grid, cells, roadEnd(road, start), ROAD_ANCHORS.goalM);
        if (d === Infinity) continue;
        if (!best || d < best.d || (d === best.d && road.id < best.road.id)) {
          best = { road, start, d };
        }
      }
    }
    if (!best) continue;
    const { road, start } = best;
    // celek bez té cesty – je dál než FIELD_ROAD.minM od sítě?
    const others = all.filter((r) => r !== road);
    if (others.length === 0 && buildings.length === 0) continue;
    const leg = legOf(lastLegMap(grid, networkOf(grid, others, buildings)), list);
    if (!leg || leg.costM <= FIELD_ROAD.minM) continue;
    const k = keyed.get(road.id) ?? {};
    if (start) k.to = unitKey(u);
    else k.from = unitKey(u);
    keyed.set(road.id, k);
  }
  if (keyed.size > 0) {
    next.roads = {
      ...state.roads,
      roads: state.roads.roads.map((r) => {
        const k = keyed.get(r.id);
        return k ? { ...r, ...k } : r;
      }),
    };
  }
  return next;
}
