// Místa bez stavění – stavby s cestou (building-paths.md – Rozhodnutí Martina, 5. 12. 2026:
// „rudiště u vody je považováno také za stavbu. Místo u vody, kde se nabírá voda na pití také
// můžeme považovat za stavbu i když není vidět“; „ano, jedno místo“; lesní místo „ano“ (návrh
// Clauda); hliniště „ano“). Místo pro vodu je jedno pro ves – u vody nejbližší vsi, nehýbe se;
// lesní místo stojí u okraje lesa nejblíž vsi a posune se, když les ustoupí (`FOREST_PLACE`);
// rudiště kováře a hliniště hrnčíře jsou místa, kde dílna kope. K místu vede vyšlapaná cesta
// s klíčem místa (`Road.to`) – nic se nestaví, cesta je plná od prvního dne; se zánikem místa
// (posunuté lesní místo, vyčerpané ložisko) zarůstá jako cesta ke stržené stavbě (Pravidlo 3).
// Deterministická vrstva (jen přesná aritmetika – soubor hlídá ESLint jako síť pěšin).

import { length2, type Landscape, type ObstacleLayer } from '../../landscape';
import { FOREST_PLACE, ROAD_ACCESS, ROAD_ANCHORS } from '../rules';
import type { Road, RoadPoint, VillagePlace, VillageRoads, VillageState } from '../types';
import {
  type BuildingEntrance,
  type PlacePoint,
  standingBuildingKeys,
  villageEntrances,
  villagePlacePoints,
} from './building-entrances';
import { LEG_UNREACHABLE, lastLegMap, type LastLegMap } from './last-legs';
import { type Grid, cellX, cellZ, cellsIn, roadMask } from './network-grid';
import { NEIGHBOURS_8 } from './network-search';
import { refreshJunctions } from './roads';
import { emptyRoads, formRoad } from './roads-form';
import { ATTACH_M, axisDistance } from './roads-geometry';
import { cellsAround, entranceMask, nearestEntrance, siteRoadContext } from './site-roads';
import { PATH_FOREST_EDGE, PATH_WATER_SPOT } from './terrain';
import { pathVillageOf, villageWalkNet } from './village';
import { doorWalkOf } from './walk-net';

/**
 * Poslední kus od místa k síti: buňka místa `cell` a její střed (`x`, `z` – m), buňky od ní k síti
 * (`cells` – první `cell`, poslední buňka sítě) a cena chůze `costM` (m).
 */
export interface PlaceLeg {
  cell: number;
  x: number;
  z: number;
  costM: number;
  cells: number[];
}

/**
 * Poslední kus z buněk `cells` (cíl z víc buněk): buňka s nejmenší cenou mapy (remíza nižší
 * index) a buňky po `toward` až k síti. Nedosažitelný null.
 */
export function legOf(map: LastLegMap, cells: Iterable<number>): PlaceLeg | null {
  const { grid, cost, toward } = map;
  let from = -1;
  for (const c of cells) {
    if (cost[c]! === Infinity) continue;
    if (from < 0 || cost[c]! < cost[from]! || (cost[c]! === cost[from]! && c < from)) from = c;
  }
  if (from < 0) return null;
  const path = [from];
  let c = from;
  while (toward[c]! >= 0) {
    const [di, dj] = NEIGHBOURS_8[toward[c]!]!;
    c += dj * grid.width + di;
    path.push(c);
  }
  return {
    cell: from,
    x: cellX(grid, from),
    z: cellZ(grid, from),
    costM: cost[from]!,
    cells: path,
  };
}

/** Buňka místa s příznakem `flag`: průchodná, mimo stavby vsi (pole, sad, dům – `Grid.village`). */
function spotCell(grid: Grid, c: number, flag: number): boolean {
  return (grid.flags[c]! & flag) !== 0 && grid.village[c] === 0 && grid.base[c]! !== Infinity;
}

/**
 * Chůze k buňce pro výběr místa – od dveří po síti a posledním kusem (`doorWalkOf`); bez ní
 * poslední kus od sítě (cena mapy).
 */
export type SpotWalk = (cell: number) => number;

/**
 * Buňka `c` (chůze `w`) je lepší místo než `best` (chůze `bestW`): kratší chůze od dveří, pak
 * kratší poslední kus od sítě, pak nižší index.
 */
function betterSpot(map: LastLegMap, c: number, w: number, best: number, bestW: number): boolean {
  if (best < 0 || w < bestW) return true;
  if (w > bestW) return false;
  const { cost } = map;
  return cost[c]! < cost[best]! || (cost[c]! === cost[best]! && c < best);
}

/** Nejlepší buňka místa s příznakem `flag` (`betterSpot`) a chůze k ní; žádná dosažitelná null. */
function bestSpot(
  map: LastLegMap,
  flag: number,
  walk: SpotWalk,
): { cell: number; walk: number } | null {
  const { grid, toward } = map;
  let best = -1;
  let bestW = Infinity;
  for (let c = 0; c < toward.length; c++) {
    if (toward[c] === LEG_UNREACHABLE || !spotCell(grid, c, flag)) continue;
    const w = walk(c);
    if (betterSpot(map, c, w, best, bestW)) {
      best = c;
      bestW = w;
    }
  }
  return best < 0 ? null : { cell: best, walk: bestW };
}

/**
 * Místo s příznakem `flag` (`PATH_WATER_SPOT` – suchý břeh, `PATH_FOREST_EDGE` – okraj lesa)
 * nejblíž vsi (building-paths.md – Rozhodnutí Martina: lesní místo u okraje lesa nejblíž vsi;
 * Otázka 6 plánu – místo pro vodu u vody nejbližší vsi): buňky s příznakem mimo stavby vsi
 * dosažitelné od sítě, nejkratší chůze `walk` od dveří po síti a posledním kusem (`doorWalkOf` –
 * ne nejkratší kus od kterékoli buňky sítě, třeba od dlouhé zemské stezky), při shodě kratší
 * poslední kus od sítě, pak nižší index. Bez `walk` jen podle posledního kusu. Žádná dosažitelná
 * null.
 */
export function placeSpot(
  map: LastLegMap,
  flag: number,
  walk: SpotWalk = (c) => map.cost[c]!,
): PlaceLeg | null {
  const best = bestSpot(map, flag, walk);
  return best ? legOf(map, [best.cell]) : null;
}

/**
 * Posun lesního místa (building-paths.md – Rozhodnutí Martina: „když les ustoupí a nejbližší okraj
 * se posune, posune se lesní místo“): nejbližší okraj lesa (`placeSpot` – chůze `walk` od dveří)
 * dál než `FOREST_PLACE.moveM` od místa – nové místo; jinak (i když je do `moveM` od místa jiný
 * stejně blízký okraj – místo se mezi rovnocennými okraji nehoupe) a bez dosažitelného okraje null.
 */
export function movedForestSpot(
  map: LastLegMap,
  place: RoadPoint,
  walk: SpotWalk = (c) => map.cost[c]!,
): PlaceLeg | null {
  const best = bestSpot(map, PATH_FOREST_EDGE, walk);
  if (!best) return null;
  const spot = legOf(map, [best.cell])!;
  const r = FOREST_PLACE.moveM;
  if (length2(spot.x - place.x, spot.z - place.z) <= r) return null;
  const { grid, cost } = map;
  let near = false;
  cellsIn(grid, place.x - r, place.z - r, place.x + r, place.z + r, (c, x, z) => {
    if (near || cost[c]! !== spot.costM || !spotCell(grid, c, PATH_FOREST_EDGE)) return;
    if (walk(c) !== best.walk) return;
    if (length2(x - place.x, z - place.z) <= r) near = true;
  });
  return near ? null : spot;
}

/** Další id místa – nejvyšší + 1. */
function nextPlaceId(places: readonly VillagePlace[]): number {
  return places.reduce((m, p) => Math.max(m, p.id), 0) + 1;
}

/** Klíč posouzení míst: otisk mapy a klíče rudišť a hlinišť (`VillageState.placesKey`). */
function placesKeyOf(state: VillageState): string {
  const dug = villagePlacePoints({ dwellings: state.dwellings }).map((p) => p.key);
  return `${state.walkLayoutKey ?? ''}|${dug.join(',')}`;
}

/** Ves má stojící stavbu (místa bez stavění, pole, sady a vinice se nepočítají). */
function hasStandingBuilding(state: VillageState): boolean {
  const without = { ...state, places: [], fields: [], orchards: [], vineyards: [] };
  return standingBuildingKeys(without).size > 0;
}

/** Živé cesty sítě (ne opuštěné, aspoň dva body). */
export function liveRoads(state: VillageState): Road[] {
  return (state.roads?.roads ?? []).filter((r) => !r.abandoned && r.points.length >= 2);
}

/**
 * Síť pro poslední kusy: buňky živých cest; ves bez cesty – buňky kolem vchodů stojících staveb
 * (Otázka 2 plánu – „dokud žádná není, na vchod nejbližší stojící stavby“; místa se nepočítají).
 */
export function networkOf(
  grid: Grid,
  live: readonly Road[],
  buildings: readonly BuildingEntrance[],
): Uint8Array {
  if (live.length > 0) return roadMask(grid, live) ?? new Uint8Array(grid.width * grid.height);
  return entranceMask(grid, buildings);
}

/**
 * Cesta k místu `place` (mutuje): poslední kus od buněk kolem bodu místa (`cellsAround`) k síti
 * – vyšlapaná cesta od bodu místa napojená do `ATTACH_M` (rozdělí cestu sítě) s klíčem místa
 * `to`; ves bez cesty – k vchodu nejbližší stojící stavby, která cestu drží taky (`from`, jako
 * první cesta vsi u stavby). Nedosažitelné nebo kratší než `ROAD_ACCESS.minM` – null.
 */
function placeRoad(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  map: LastLegMap,
  place: PlacePoint,
  buildings: readonly BuildingEntrance[],
  live: boolean,
): Road | null {
  const grid = map.grid;
  const leg = legOf(map, cellsAround(grid, place));
  if (!leg) return null;
  const at = { x: place.x, z: place.z };
  return legRoad(state, day, landscape, obstacles, grid, at, leg, buildings, live, place.key);
}

/**
 * Vyšlapaná cesta po posledním kusu `leg` (mutuje): od bodu `start` (bez něj od první buňky kusu)
 * po středech buněk kusu k síti, napojená do `ATTACH_M` (rozdělí cestu sítě), rovnou s klíčem
 * `to` – nic se nestaví, cesta je plná od prvního dne. `live` false – ves bez cesty: kus končí
 * u vchodů stojících staveb (`buildings`) a cesta vede k vchodu nejbližší z nich, která ji drží
 * taky (`from`). Kratší než `ROAD_ACCESS.minM` – null.
 */
export function legRoad(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  grid: Grid,
  start: RoadPoint | null,
  leg: PlaceLeg,
  buildings: readonly BuildingEntrance[],
  live: boolean,
  to: string,
): Road | null {
  const points: RoadPoint[] = start ? [start] : [];
  for (const c of leg.cells) {
    const p = { x: cellX(grid, c), z: cellZ(grid, c) };
    const last = points[points.length - 1];
    if (!last || p.x !== last.x || p.z !== last.z) points.push(p);
  }
  const end = live ? null : nearestEntrance(buildings, points[points.length - 1]!);
  if (end) points.push({ x: end.x, z: end.z });
  const roads: VillageRoads = (state.roads ??= emptyRoads(day));
  const road = formRoad(
    roads,
    points,
    false,
    live ? ATTACH_M : false,
    day,
    () => 0,
    siteRoadContext(state, day, landscape, obstacles),
    ROAD_ACCESS.minM,
  );
  if (!road) return null;
  road.to = to;
  if (end) road.from = end.key;
  return road;
}

/**
 * Místa a cesty k nim v den `day` (building-paths.md – Rozhodnutí Martina, 5. 12. 2026; mutuje –
 * volá simulace večer dne po dokončení staveb). Posoudí se, jakmile ves má stojící stavbu, a pak
 * jen s jiným otiskem (`placesKey` – otisk mapy `walkLayoutKey` a klíče rudišť a hlinišť – nové
 * rudiště tak dostane cestu prvním dnem kopání). Chybí-li místo pro vodu nebo lesní místo, založí
 * se u vody a okraje lesa s nejkratším posledním kusem od sítě (`placeSpot`; ves bez cesty – od
 * vchodů stojících staveb); místo pro vodu se pak nehýbe (Otázka 6 plánu – „ano, jedno místo“),
 * lesní místo se posune (`movedForestSpot` – nové id, starý záznam pryč, jeho odbočka zarůstá).
 * K místu, rudišti a hliništi bez živé cesty do `ROAD_ANCHORS.entranceM` vznikne cesta
 * (`placeRoad`) – rovnou plná s klíčem místa; nakonec křižovatky. Nedosažitelné místo – bez cesty,
 * zkusí se znovu až s jiným otiskem. Bez krajiny nic.
 */
export function placesDay(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
): void {
  if (!landscape) return;
  const key = placesKeyOf(state);
  if (state.placesKey === key || !hasStandingBuilding(state)) return;
  state.placesKey = key;
  const places = (state.places ??= []);
  const village = pathVillageOf(state, day, landscape);
  const net = villageWalkNet(state, day, landscape, obstacles, false, village);
  if (!net) return;
  const { grid } = net;
  const buildings = villageEntrances(village).filter((e) => e.built && !isPlaceKey(e.key));
  let live = liveRoads(state);
  let map = lastLegMap(grid, networkOf(grid, live, buildings));
  // místo nejblíž vsi – chůze od dveří po síti a posledním kusem
  const walk = doorWalkOf(net);
  const add = (kind: VillagePlace['kind'], spot: PlaceLeg): void => {
    places.push({ id: nextPlaceId(places), kind, x: spot.x, z: spot.z, day });
  };
  if (!places.some((p) => p.kind === 'water')) {
    const spot = placeSpot(map, PATH_WATER_SPOT, walk);
    if (spot) add('water', spot);
  }
  const forest = places.findIndex((p) => p.kind === 'forest');
  if (forest < 0) {
    const spot = placeSpot(map, PATH_FOREST_EDGE, walk);
    if (spot) add('forest', spot);
  } else {
    const spot = movedForestSpot(map, places[forest]!, walk);
    if (spot) {
      const id = nextPlaceId(places);
      places.splice(forest, 1);
      places.push({ id, kind: 'forest', x: spot.x, z: spot.z, day });
    }
  }
  let formed = false;
  for (const place of villagePlacePoints(state)) {
    if (live.length > 0) {
      const near = axisDistance(live.map((r) => r.points));
      if (near(place.x, place.z) <= ROAD_ANCHORS.entranceM) continue;
    } else if (buildings.length === 0) {
      continue;
    }
    const road = placeRoad(
      state,
      day,
      landscape,
      obstacles,
      map,
      place,
      buildings,
      live.length > 0,
    );
    if (!road) continue;
    formed = true;
    // další místo se napojí i na novou cestu
    live = liveRoads(state);
    map = lastLegMap(grid, networkOf(grid, live, buildings));
  }
  if (formed) refreshJunctions(state, day, landscape);
}

/** Klíč místa bez stavění (`water:`, `forest:`, `ore:`, `clay:`). */
export function isPlaceKey(key: string): boolean {
  return /^(water|forest|ore|clay):/.test(key);
}

/**
 * Buňka s příznakem `flag` nejbližší bodu `p` vzdušnou čarou do `r` m (remíza nižší index),
 * dosažitelná od sítě; žádná −1.
 */
function nearestSpotCell(map: LastLegMap, p: RoadPoint, r: number, flag: number): number {
  const { grid, cost } = map;
  let best = -1;
  let bestD = Infinity;
  cellsIn(grid, p.x - r, p.z - r, p.x + r, p.z + r, (c, x, z) => {
    if (cost[c]! === Infinity || !spotCell(grid, c, flag)) return;
    const d = length2(x - p.x, z - p.z);
    if (d > r) return;
    if (d < bestD || (d === bestD && c < best)) {
      best = c;
      bestD = d;
    }
  });
  return best;
}

/** Konec osy cesty – začátek (`start`, klíč `to`) nebo konec (klíč `from`). */
function roadEnd(road: Road, start: boolean): RoadPoint {
  return start ? road.points[0]! : road.points[road.points.length - 1]!;
}

/**
 * Převod starší vsi na místa bez stavění (building-paths.md – Rozhodnutí Martina, 5. 12. 2026
 * a Pravidlo 5: „Převod nechá dnešní cesty … Stavbám bez cesty ji převod nedostaví.“). Na kopii,
 * jednou: místo pro vodu a lesní místo na konci živé cesty (ne stopy stavby), který leží do
 * `ROAD_ANCHORS.goalM` od suchého břehu / okraje lesa – víc takových → nejkratší poslední kus od
 * sítě, remíza nižší id cesty; místo je v bodě konce a cesta dostane klíč místa – začátek osy
 * `to`, konec osy `from` (kus u místa si ho nechá i po rozdělení), jen do volného pole. Bez takové
 * cesty místo podle `placeSpot` bez cesty – cestu dostane až s jiným otiskem mapy (`placesDay`).
 * Napřed (jáma je jen tam, kde se kope) cesta končící do `goalM` od rudiště (hliniště) dostane jeho
 * klíč (nejbližší konec, remíza nižší id). Otisk posouzení podle dnešního stavu (`placesKey`). Ves bez stojící stavby a ves už
 * převedená (`places` existuje) – týž objekt.
 */
export function withVillagePlaces(
  state: VillageState,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
): VillageState {
  if (state.places !== undefined || !hasStandingBuilding(state)) return state;
  const day = state.lastDay;
  const village = pathVillageOf(state, day, landscape);
  const net = villageWalkNet(state, day, landscape, obstacles, false, village);
  if (!net) return { ...state, places: [], placesKey: placesKeyOf(state) };
  const { grid } = net;
  const buildings = villageEntrances(village).filter((e) => e.built && !isPlaceKey(e.key));
  const map = lastLegMap(grid, networkOf(grid, liveRoads(state), buildings));
  const walk = doorWalkOf(net);
  const live = liveRoads(state).filter((r) => r.siteId === undefined);
  // klíče přidané cestám: id cesty → to / from
  const keyed = new Map<number, { to?: string; from?: string }>();
  const free = (road: Road, start: boolean): boolean => {
    const k = keyed.get(road.id);
    return start
      ? road.to === undefined && k?.to === undefined
      : road.from === undefined && k?.from === undefined;
  };
  const assign = (road: Road, start: boolean, key: string): void => {
    const k = keyed.get(road.id) ?? {};
    if (start) k.to = key;
    else k.from = key;
    keyed.set(road.id, k);
  };
  // rudiště a hliniště napřed – místo pro vodu může být kdekoli na břehu, jáma jen tam, kde je
  for (const site of villagePlacePoints({ dwellings: state.dwellings })) {
    let best: { road: Road; start: boolean; d: number } | null = null;
    for (const road of live) {
      for (const start of [true, false]) {
        if (!free(road, start)) continue;
        const end = roadEnd(road, start);
        const d = length2(end.x - site.x, end.z - site.z);
        if (d > ROAD_ANCHORS.goalM) continue;
        if (!best || d < best.d || (d === best.d && road.id < best.road.id)) {
          best = { road, start, d };
        }
      }
    }
    if (best) assign(best.road, best.start, site.key);
  }
  const places: VillagePlace[] = [];
  const kinds = [
    ['water', PATH_WATER_SPOT],
    ['forest', PATH_FOREST_EDGE],
  ] as const;
  for (const [kind, flag] of kinds) {
    let best: { road: Road; start: boolean; walk: number; cost: number } | null = null;
    for (const road of live) {
      for (const start of [true, false]) {
        if (!free(road, start)) continue;
        const cell = nearestSpotCell(map, roadEnd(road, start), ROAD_ANCHORS.goalM, flag);
        if (cell < 0) continue;
        // konec nejblíž vsi – chůze od dveří, pak poslední kus od sítě, pak nižší id cesty
        const w = walk(cell);
        const cost = map.cost[cell]!;
        const better =
          !best ||
          w < best.walk ||
          (w === best.walk && (cost < best.cost || (cost === best.cost && road.id < best.road.id)));
        if (better) best = { road, start, walk: w, cost };
      }
    }
    const id = nextPlaceId(places);
    if (best) {
      const at = roadEnd(best.road, best.start);
      places.push({ id, kind, x: at.x, z: at.z, day });
      assign(best.road, best.start, `${kind}:${id}`);
    } else {
      const spot = placeSpot(map, flag, walk);
      if (spot) places.push({ id, kind, x: spot.x, z: spot.z, day });
    }
  }
  const next: VillageState = { ...state, places };
  if (state.roads && keyed.size > 0) {
    next.roads = {
      ...state.roads,
      roads: state.roads.roads.map((r) => {
        const k = keyed.get(r.id);
        return k ? { ...r, ...k } : r;
      }),
    };
  }
  next.placesKey = placesKeyOf(next);
  return next;
}
