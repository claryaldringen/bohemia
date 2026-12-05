// Most v terénu pěšin, vozů a vozové cesty (bridges.md; plán Mosty, mýto a karavany – Úloha 11,
// Rozhodnutí plánu 14): pás mostu je průchozí jako vozová cesta, voda pod ním jen po ose mostu.
// Počítá server i prohlížeč (síť pěšin, vozová síť, náhled vozové cesty) – jen přesná aritmetika
// (det-math, hlídá ESLint).

import { length2, type Landscape } from '../../landscape';
import type { Point } from '../placement/polygon';
import { WOODEN_BRIDGE } from '../rules/rules-bridges';
import { ROAD_WALK } from '../rules/rules-roads';
import {
  PATH_BRIDGE,
  PATH_WATER,
  landAreasOfTerrain,
  fullPathTerrainOf,
  type LandAreas,
  type PathTerrain,
} from './terrain';

/** Stojící most pro síť cest – konce na březích (m; `Bridge.ends`). */
export interface PathBridge {
  ends: readonly [Point, Point];
}

/** Cena chůze buňkou mostu proti louce (jako vozová cesta – Rozhodnutí plánu 14). */
export const BRIDGE_WALK_COST = 1 / ROAD_WALK.speed.wagon;

/**
 * Terén s mosty (vzor `withTerrainEdits`): buňky pásu mostu jsou průchozí jako vozová cesta
 * (`BRIDGE_WALK_COST`, příznak jen `PATH_BRIDGE`) a výška mostovky jde rovně mezi opěrami. Pás:
 *
 * - středy buněk do půl šířky od osy – nejméně `WOODEN_BRIDGE.widthM / 2`, u šikmé osy tolik, aby
 *   pás byl souvislý ve 4-okolí (půl kroku mřížky × (|cos| + |sin|)); voda vedle pásu zůstává
 *   neprůchodná – po vodě pod mostem se jde jen po ose mostu;
 * - od konce ke konci celý (mostovka), za konci ještě krok mřížky (opěra – placement-bridge.ts,
 *   `reachableEnd`) jen buňky vody nebo neprůchodné (sráz u břehu) – průchodný břeh zůstává;
 * - výška: rovně od bodu opěry za prvním koncem (konec − krok osy) k bodu opěry za druhým (výška
 *   nejbližší buňky okna).
 *
 * Bez mostů týž objekt (ves bez mostu bit po bitu jako dřív).
 */
export function withBridges(
  terrain: PathTerrain,
  bridges: readonly PathBridge[] | undefined,
): PathTerrain {
  if (!bridges || bridges.length === 0) return terrain;
  const cost = new Float32Array(terrain.cost);
  const flags = new Uint8Array(terrain.flags);
  const heights = terrain.heights ? new Float32Array(terrain.heights) : undefined;
  for (const bridge of bridges) layBridge(terrain, bridge, cost, flags, heights);
  return { ...terrain, cost, flags, ...(heights ? { heights } : {}) };
}

/** Index buňky okna nejblíž bodu (mimo okno nejbližší buňka okraje). */
function nearestCell(t: PathTerrain, x: number, z: number): number {
  const i = Math.min(t.width - 1, Math.max(0, Math.round((x - t.originX) / t.cellM)));
  const j = Math.min(t.height - 1, Math.max(0, Math.round((z - t.originZ) / t.cellM)));
  return j * t.width + i;
}

function layBridge(
  t: PathTerrain,
  bridge: PathBridge,
  cost: Float32Array,
  flags: Uint8Array,
  heights: Float32Array | undefined,
): void {
  const [[ax, az], [bx, bz]] = bridge.ends;
  const length = length2(bx - ax, bz - az);
  if (!(length > 0)) return;
  const ux = (bx - ax) / length;
  const uz = (bz - az) / length;
  const reach = t.cellM;
  const half = Math.max(WOODEN_BRIDGE.widthM / 2, (t.cellM * (Math.abs(ux) + Math.abs(uz))) / 2);
  // výšky opěr – terén za konci mostu (krok mřížky)
  const from = heights ? t.heights![nearestCell(t, ax - ux * reach, az - uz * reach)]! : 0;
  const to = heights ? t.heights![nearestCell(t, bx + ux * reach, bz + uz * reach)]! : 0;
  const span = length + 2 * reach;
  const xs = [ax - ux * reach, bx + ux * reach];
  const zs = [az - uz * reach, bz + uz * reach];
  const i0 = Math.max(0, Math.ceil((Math.min(...xs) - half - t.originX) / t.cellM));
  const i1 = Math.min(t.width - 1, Math.floor((Math.max(...xs) + half - t.originX) / t.cellM));
  const j0 = Math.max(0, Math.ceil((Math.min(...zs) - half - t.originZ) / t.cellM));
  const j1 = Math.min(t.height - 1, Math.floor((Math.max(...zs) + half - t.originZ) / t.cellM));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const dx = t.originX + i * t.cellM - ax;
      const dz = t.originZ + j * t.cellM - az;
      const along = dx * ux + dz * uz;
      if (along < -reach || along > length + reach) continue;
      if (Math.abs(dz * ux - dx * uz) > half) continue;
      const c = j * t.width + i;
      // opěra za koncem mostu – jen voda a neprůchodný břeh, průchodný břeh zůstává
      const deck = along >= 0 && along <= length;
      if (!deck && Number.isFinite(t.cost[c]!) && !(t.flags[c]! & PATH_WATER)) continue;
      cost[c] = BRIDGE_WALK_COST;
      flags[c] = PATH_BRIDGE;
      if (heights) heights[c] = from + ((to - from) * (along + reach)) / span;
    }
  }
}

const bridgedAreas = new WeakMap<Landscape, { key: string; areas: LandAreas }>();

/**
 * Oblasti souše celé krajiny, kam se dojde přes brod i po stojícím mostě (`landscapeLandAreas`
 * s `crossFords` + `withBridges`) – území správce. Mezipaměť podle krajiny a konců mostů (poslední
 * sada); bez mostů volající bere `landscapeLandAreas`.
 */
export function landscapeLandAreasWithBridges(
  l: Landscape,
  bridges: readonly PathBridge[],
): LandAreas {
  const key = bridges.map((b) => b.ends.map((p) => `${p[0]},${p[1]}`).join('>')).join(';');
  const cached = bridgedAreas.get(l);
  if (cached?.key === key) return cached.areas;
  const areas = landAreasOfTerrain(l, withBridges(fullPathTerrainOf(l), bridges), true);
  bridgedAreas.set(l, { key, areas });
  return areas;
}
