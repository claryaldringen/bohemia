import {
  firstRouteStep,
  forestDoorFor,
  forestRegionAt,
  GRID_STEPS,
  MARCH_FOREST,
  forestInterior,
  marchAreaOf,
  marchAreas,
  marchCellAt,
  marchGrid,
  marchReachable,
  nearestPassable,
  withoutClearings,
  type ClearedForest,
  type Direction8,
  type Landscape,
  type MarchGrid,
  type ObstacleLayer,
  type MarchGridOptions,
  type Pos,
} from '@bohemia/game';
import type { SceneVillage } from '../village-view';
import { edgeDirection } from './journey-orders';
import { roadsWithContinuations } from './swath-bands';

// Kurzor nad místem, kam vybraná skupina nedojde (plán 2026-11-16-dense-forest – Otázka na Martina,
// Martin 16. 11. 2026: „Ideální by bylo, kdyby kurzor na místech, kam se nedá dojít, podle toho
// vypadal“): hustý les, voda bez brodu, místo bez spojení s polohou skupiny, okraj mapy bez
// průchodu. Prohlížeč pozná dosažitelnost z téže jemné mřížky a jejích souvislých oblastí
// (`marchAreas`, jen deterministická matematika) – jen vizuální nápověda, rozkaz ověří server.
// Prohlížeč nemá stav vsi, proto mřížka nese krajinu, vrstvu překážek, vymýcený les vsi,
// průseky cest (i kusy hotových stezek ke kraji ze scény vsi), stojící mosty a povodeň (zatopený
// brod – zákaz; plán mostů, Úloha 17 – `cursorWater`); stavby a opevnění v ní nejsou
// (server cíl ve stavbě přesouvá k nejbližší volné buňce, takže stavba nápovědu nemění). Čistý
// modul bez Babylonu.

/** Tvar kurzoru nad místem, kam se nedá dojít (CSS) – ikona zákazu jako v 0 A.D. */
export const FORBIDDEN_CURSOR = 'not-allowed';

/**
 * Osy cest mřížky kurzoru ze scény vsi: pevné cesty vsi, pokračování stezek sousedů a kusy
 * hotových stezek ke kraji (`trailEdgePieces` – jako mřížka pochodu na serveru). Bez vsi žádné.
 */
export function cursorRoads(
  village: Pick<SceneVillage, 'roads' | 'trailContinuations' | 'trailEdgePieces'> | null,
): Pos[][] {
  if (!village) return [];
  return [
    ...roadsWithContinuations(village).map((r) => r.points),
    ...(village.trailEdgePieces ?? []),
  ];
}

/** Voda mřížky kurzoru: stojící mosty (konce) a zavřené brody. */
export interface CursorWater {
  bridges: NonNullable<MarchGridOptions['bridges']>;
  fordsClosed: boolean;
}

/**
 * Voda mřížky kurzoru ze scény vsi: stojící mosty – hotové i bourané (stojí, dokud se nestrhnou),
 * ne rozestavěné ani zaniklé – a povodeň (`SceneVillage.fordsClosed`). Bez vsi nic.
 */
export function cursorWater(
  village: Pick<SceneVillage, 'bridges' | 'fordsClosed'> | null,
): CursorWater {
  const bridges = (village?.bridges ?? [])
    .filter((b) => !b.gone && (b.built || b.demolition !== undefined))
    .map((b) => ({ ends: b.ends }));
  return { bridges, fordsClosed: village?.fordsClosed === true };
}

/** Klíč vody kurzoru – mřížka se staví znovu jen při změně mostů nebo povodně. */
export function waterKey(water: CursorWater): string {
  return (
    water.bridges.map((b) => b.ends.flat().join(',')).join('|') + (water.fordsClosed ? '!' : '')
  );
}

/** Klíč obsahu os (body na decimetry) – mřížka kurzoru se staví znovu jen při jeho změně. */
export function roadsKey(roads: readonly (readonly Pos[])[]): string {
  return roads
    .map((r) => r.map((p) => `${Math.round(p.x * 10)},${Math.round(p.z * 10)}`).join(' '))
    .join('|');
}

/**
 * Mřížka pochodu mapy pro kurzor: `marchGrid` bez vsi s `roads` (pevné cesty vsi a pokračování
 * stezek – průseky), mosty a povodní `water` a hustý les bez vymýceného lesa vsi `clearing`
 * (paseky, pole, pás opevnění).
 */
export function browserMarchGrid(
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  clearing: ClearedForest | null,
  roads: readonly (readonly Pos[])[],
  water: CursorWater = { bridges: [], fordsClosed: false },
): MarchGrid {
  const grid = marchGrid(landscape, obstacles, null, {
    trailContinuations: roads,
    ...(water.bridges.length > 0 ? { bridges: water.bridges } : {}),
    ...(water.fordsClosed ? { fordsClosed: true } : {}),
  });
  if (!obstacles || !clearing) return grid;
  const dense = withoutClearings(forestInterior(landscape, grid), grid, clearing);
  for (let c = 0; c < grid.flags.length; c++) {
    // jen čistý hustý les (voda, sráz a skála zůstávají) a ne průsek – paseka ho otevře
    if (grid.flags[c] === MARCH_FOREST && dense[c] === 0) {
      grid.pace[c] = 1;
      grid.flags[c] = 0;
    }
  }
  return grid;
}

/**
 * Dojde skupina z `from` k okraji mapy ve směru `direction`? Stejné jako `marchPathToEdge` bez
 * hledání: stojí na okraji, nebo je kus okraje ve směru v téže souvislé oblasti jako buňka, odkud
 * vyrazí. Úhlopříčný soused (roh mapy) se dosáhne dvěma kolmými kroky – rozhoduje okraj prvního
 * kroku trasy (`firstRouteStep`). Sousední mapu prohlížeč nezná – chybí-li průchod až na druhé
 * straně, ověří to server.
 */
export function edgeReachable(grid: MarchGrid, from: Pos, direction: Direction8): boolean {
  const step = GRID_STEPS[firstRouteStep(direction)];
  const w = grid.width;
  const h = grid.height;
  const gi = step.x > 0 ? w - 1 : 0;
  const gj = step.y > 0 ? h - 1 : 0;
  const at = marchCellAt(grid, from);
  const i = at % w;
  const j = (at - i) / w;
  if ((step.x === 0 || i === gi) && (step.y === 0 || j === gj)) return true;
  const start = nearestPassable(grid, at, Infinity);
  if (start < 0) return false;
  const areas = marchAreas(grid);
  const area = marchAreaOf(areas, w, start);
  const corner = step.x !== 0 && step.y !== 0;
  const along = corner ? 1 : step.x !== 0 ? h : w;
  for (let k = 0; k < along; k++) {
    const c = corner ? gj * w + gi : step.x !== 0 ? k * w + gi : gj * w + k;
    if (marchAreaOf(areas, w, c) === area) return true;
  }
  return false;
}

/**
 * Nedojde skupina z `from` na místo pod kurzorem `point`? V okrajovém pásu jde o přechod na
 * sousední mapu (`edgeReachable`), jinde o bod mapy (`marchReachable`).
 */
export function cursorBlocked(grid: MarchGrid, from: Pos, point: Pos, mapSizeM: number): boolean {
  const direction = edgeDirection(point, mapSizeM);
  return direction === null
    ? !marchReachable(grid, from, point)
    : !edgeReachable(grid, from, direction);
}

/**
 * Kurzor vybraných lidí nad místem `point` (groups.md, řádky 44–46; Úloha 11 plánu
 * 2026-12-08-captives-forest-herds): hustý les mimo okrajový pás s vybranými lidmi (`people`) je
 * Vejít (`enter`), vedou-li k němu dveře dosažitelné z `from` (`forestDoorFor`), jinak zákaz;
 * bez lidí a jinde zákaz, kam nedojdou (`cursorBlocked` – `blocked`), jinak null.
 */
export function marchCursor(
  grid: MarchGrid,
  from: Pos,
  point: Pos,
  mapSizeM: number,
  people: boolean,
): 'enter' | 'blocked' | null {
  const forest = edgeDirection(point, mapSizeM) === null ? forestRegionAt(grid, point) : null;
  if (people && forest !== null) {
    return forestDoorFor(grid, forest, from, point) === null ? 'blocked' : 'enter';
  }
  return cursorBlocked(grid, from, point, mapSizeM) ? 'blocked' : null;
}
