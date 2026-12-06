// Provozní pole tras (paths.md – Zarůstání, Provoz po cestě): kolik cest za den tras vede po
// políčkách 3,75 m (buňka mřížky pěšin) v souřadnicích světa, celá čísla v setinách cesty. Z něj
// roční kontrola cest čte provoz kusu (`fieldTraffic` – `Road.traffic`). Spočítá se jednou pro
// sadu tras (`routes.key`) a drží v paměti, ne ve stavu. (Dřív i vyšlapanost – do 5. 12. 2026.)

import { ROAD_TRAFFIC } from '../rules/rules-roads';
import type { StoredRoute, VillageRoutes } from '../types';
import { type RouteCode, routeCells } from './routes';

/** Posun a rozpětí indexu políčka v klíči – ± 32 768 políček (± 245 km) stačí každé krajině. */
const KEY_OFFSET = 32_768;
const KEY_SPAN = 65_536;

/**
 * Klíč políčka (i, j) – políčko i je buňka mřížky pěšin i (`routeCells`): pokrývá světa x do půl
 * buňky od i × 3,75 m (paths.md – Stálé trasy, pravidlo 4).
 */
function cellKey(i: number, j: number): number {
  if (!(Math.abs(i + 0.5) < KEY_OFFSET && Math.abs(j + 0.5) < KEY_OFFSET)) {
    throw new RangeError(`Políčko provozu mimo rozsah klíče: ${i}, ${j}`);
  }
  return (i + KEY_OFFSET) * KEY_SPAN + (j + KEY_OFFSET);
}

/** Index nejbližší buňky (střed buňky i leží v i × `ROAD_TRAFFIC.cellM`). */
function cellIndex(world: number): number {
  return Math.floor(world / ROAD_TRAFFIC.cellM + 0.5);
}

/**
 * Políčka, kterými trasa vede, i sousední ± 1 (pás pro provoz cest – osa cesty je vyhlazená čára
 * trasy), každé jednou. `cellM` – strana buňky mřížky pěšin (buňka světa × `cellM` = střed).
 */
function bandCellsOf(route: RouteCode, cellM: number): number[] {
  const cells = new Set<number>();
  let lastI = Number.NaN;
  let lastJ = Number.NaN;
  for (const [x, z] of routeCells(route)) {
    const i = cellIndex(x * cellM);
    const j = cellIndex(z * cellM);
    if (i === lastI && j === lastJ) continue;
    lastI = i;
    lastJ = j;
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) cells.add(cellKey(i + di, j + dj));
    }
  }
  return [...cells];
}

/** Provozní pole sady tras. */
export interface TrafficField {
  /**
   * Celý provoz všech tras (`trips`, i za prací) v pásu ± 1 políčka, každá trasa jednou – provoz
   * cest (`trafficAt`, `fieldTraffic`).
   */
  walk: ReadonlyMap<number, number>;
}

interface CachedField {
  check: string;
  field: TrafficField;
}

/** Pole posledních sad tras podle `routes.key` – dopočet jich střídá jen málo. */
const FIELDS = new Map<string, CachedField>();
const FIELDS_KEPT = 8;

/**
 * Otisk seznamu tras pro mezipaměť pole (FNV-1a přes buňky, cesty a stálou část) – trasy se mění
 * i beze změny otisku mapy (převážení, trasy k práci dne – paths.md, Stálé trasy, pravidlo 5).
 */
export function routesCacheKey(list: readonly StoredRoute[]): string {
  let h = 0x811c9dc5;
  const mix = (text: string): void => {
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  };
  for (const r of list) {
    mix(`${r.purpose}|${r.to}|${r.trips}|${r.base ?? 0}|${r.start[0]},${r.start[1]}|${r.steps};`);
  }
  return `${list.length}/${(h >>> 0).toString(16)}`;
}

function buildField(list: readonly StoredRoute[], cellM: number): TrafficField {
  const walk = new Map<number, number>();
  for (const route of list) {
    for (const c of bandCellsOf(route, cellM)) walk.set(c, (walk.get(c) ?? 0) + route.trips);
  }
  return { walk };
}

/**
 * Provozní pole tras: políčka 3,75 m se součtem cest za den tras, které vedou jimi nebo vedle
 * (pás ± 1 políčka). Spočítá se jednou pro `routes.key` a drží v paměti (pár posledních sad tras).
 */
export function trafficField(
  routes: Pick<VillageRoutes, 'key' | 'list'>,
  cellM: number,
): TrafficField {
  const key = `${routes.key}|${cellM}`;
  const check = routesCacheKey(routes.list);
  const cached = FIELDS.get(key);
  if (cached && cached.check === check) return cached.field;
  const field = buildField(routes.list, cellM);
  FIELDS.delete(key);
  FIELDS.set(key, { check, field });
  if (FIELDS.size > FIELDS_KEPT) FIELDS.delete(FIELDS.keys().next().value!);
  return field;
}

/** Celý provoz tras (i k cílům práce) v pásu ± 1 políčka u bodu světa (x, z) – setiny cest za den. */
export function trafficAt(field: TrafficField, x: number, z: number): number {
  return field.walk.get(cellKey(cellIndex(x), cellIndex(z))) ?? 0;
}
