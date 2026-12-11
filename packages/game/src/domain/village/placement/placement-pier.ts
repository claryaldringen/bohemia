// Kontrola umístění mola (boats.md – Molo jen u vsi). Natočení k vodě a místo u řeky počítá server
// (stavba – natočení se ukládá) i prohlížeč (náhled u kurzoru) – z krajiny s přesností prohlížeče
// (`browserPrecision` – osy řek ve Float32, výšky na cm), jinak by server uložil jiné natočení.

import { FOREST_CROWN_MARGIN_M, PIER } from '../rules';
import {
  CLIMB_SLOPE,
  browserPrecision,
  detAtan2,
  length2,
  type Landscape,
  type ObstacleLayer,
  obstaclesOf,
  slopeAtWorld,
  surfaceAt,
  tileOfWorldPoint,
} from '../../landscape';
import { riverNetwork, riverSpotNear, type RiverSpot } from '../boats/river-route';
import { pierFootprint, pierPart } from '../boats/pier';
import { obstacleStatus, outcropUnder, polygonsObstacles } from '../core/obstacles';
import { sacredSitesFor } from '../people/desecration';
import type { Position } from '../types';
import {
  FIELD_LAND,
  checkFootprintFree,
  freeForestClearing,
  groveTilesUnder,
  takenLandUnder,
  takenLandWarning,
} from './placement-land';
import { checkStructureTerrain } from './placement-sacred';
import { type PlacementVillage, type SacredPlacementCheck, fail } from './placement-types';
import { freeShape, ownedLand, rectangleSamples } from './placement-geometry';
import { sacredUnder, unreservedTrees } from './placement-dwellings';
import { withWarning } from './placement-fields';
import { rectangleCorners, type Point } from './polygon';

/** Důvod u kurzoru – mapa bez řeky, potok nebo daleko od vody. */
export const PIER_ONLY_AT_RIVER = 'Molo jen na břehu řeky.';
/** Důvod u kurzoru – bod ve vodě řeky. */
export const PIER_NOT_IN_RIVER = 'Molo nesmí do řeky celé.';
/** Důvod u kurzoru – k bodu u vody se nedá dojít (neprůchodný svah). */
export const PIER_NO_LANDING = 'Ke břehu se tu nedá dojít.';

/** Kontrola umístění mola – stejná data jako u humna; `position` nese natočení k vodě. */
export interface PierPlacementCheck extends SacredPlacementCheck {
  /** Místo u řeky a natočení mola k vodě (jen při přijatém nebo skoro přijatém bodě). */
  position?: Position;
}

/** Smí se na bod světa dojít (sklon pod `CLIMB_SLOPE`)? */
function walkable(landscape: Landscape, x: number, z: number): boolean {
  return slopeAtWorld(landscape, x, z) <= CLIMB_SLOPE;
}

/**
 * Natočení mola z bodu na břehu k nejbližšímu místu řeky sítě (riverNetwork – řeka kostry nebo
 * prémie, ne potok) do `PIER.lengthM` od vody; místo přistání musí být průchozí. Bez řeky null.
 * Vrací i místo na řece (`spot`), podle kterého se pozná bod ve vodě (`bankM` 0). Osy řek a sklon
 * s přesností prohlížeče (`browserPrecision`) – náhled i server spočítají totéž natočení.
 */
export function pierOrientation(
  landscape: Landscape,
  x: number,
  z: number,
): { rotation: number; spot: RiverSpot } | null {
  const precise = browserPrecision(landscape);
  const net = riverNetwork(precise);
  if (!net) return null;
  const spot = riverSpotNear(net, x, z, PIER.lengthM, (bx, bz) => walkable(precise, bx, bz));
  if (!spot) return null;
  const dx = spot.x - x;
  const dz = spot.z - z;
  // bod přesně na ose – natočení je dané osou (nikdy se nepoužije, bod je ve vodě)
  return { rotation: length2(dx, dz) < 1e-9 ? 0 : detAtan2(dx, dz), spot };
}

/** Půdorys pevné části mola od břehu – obdélník PIER.widthM × (vzdálenost k vodě + půl šířky). */
function landPart(position: Position, bankM: number): { center: Position; length: number } {
  const length = Math.min(PIER.lengthM, bankM + PIER.widthM / 2);
  return { center: pierPart(position, length), length };
}

/**
 * Smí molo stát na místě? Bod `position` (x, z) je pevný konec na břehu řeky kostry nebo prémie
 * (ne potoka) do PIER.lengthM od vody, natočení dopočítá doména (k vodě). Pevná část paluby
 * stojí v krajině, ne ve vodě, k místu u vody se dá dojít (ne neprůchodný svah); celý půdorys
 * nepřekrývá jiné stavby (jako humno) a na pevné části nestojí skalní výchoz, čtverec háje ani
 * posvátný dub. Překážky a díly polí na pevné části se řeší jako u humna (úklid, zmenšení pole).
 */
export function checkPierPlacement(
  landscape: Landscape,
  village: PlacementVillage | null,
  position: Position,
  obstacles: ObstacleLayer = obstaclesOf(landscape),
): PierPlacementCheck {
  const none = {
    obstacleCost: 0,
    obstacleIds: [],
    clearedTrees: 0,
    obstacleCounts: {},
    takenLand: [],
  };
  if (![position.x, position.z].every(Number.isFinite)) {
    return { ...fail('Neplatná poloha – molo.'), ...none };
  }
  // síť řek s přesností prohlížeče – jako `pierOrientation`
  const net = riverNetwork(browserPrecision(landscape));
  if (!net || !riverSpotNear(net, position.x, position.z, PIER.lengthM)) {
    return { ...fail(PIER_ONLY_AT_RIVER), ...none };
  }
  const aim = pierOrientation(landscape, position.x, position.z);
  // řeka je blízko, ale místo u vody je za neprůchodným svahem
  if (!aim) return { ...fail(PIER_NO_LANDING), ...none };
  if (aim.spot.bankM <= 0) return { ...fail(PIER_NOT_IN_RIVER), ...none };
  const placed: Position = { x: position.x, z: position.z, rotation: aim.rotation };
  const tile = tileOfWorldPoint(landscape, placed.x, placed.z);
  if (!tile) return { ...fail('Molo musí stát uvnitř krajiny sídla.'), ...none };
  if (surfaceAt(landscape, tile.x, tile.y) === 'water') {
    return { ...fail('Molo nemůže začínat ve vodě.'), ...none, position: placed };
  }
  const part = landPart(placed, aim.spot.bankM);
  const terrain = checkStructureTerrain(
    landscape,
    'Molo',
    null,
    rectangleSamples(PIER.widthM, part.length, part.center),
  );
  if (!terrain.ok) return { ...terrain, ...none, position: placed };
  const footprint = pierFootprint(placed);
  const free = checkFootprintFree(landscape, village, [freeShape(footprint)], FIELD_LAND);
  if (!free.ok) return { ...free, ...none, position: placed };
  const land: Point[] = rectangleCorners(
    part.center.x,
    part.center.z,
    PIER.widthM,
    part.length,
    placed.rotation,
  );
  const status = obstacleStatus(village?.obstacleChanges);
  if (outcropUnder(obstacles, status, land)) {
    return {
      ...fail('Stojí tu skalní výchoz – ten osadníci neodstraní.'),
      ...none,
      position: placed,
    };
  }
  const sites = sacredSitesFor(village, obstacles);
  const sacredProblem = sacredUnder(landscape, obstacles, sites, [land]);
  if (sacredProblem) return { ...fail(sacredProblem), ...none, position: placed };
  const margin = 2 * FOREST_CROWN_MARGIN_M;
  const crowned = rectangleCorners(
    part.center.x,
    part.center.z,
    PIER.widthM + margin,
    part.length + margin,
    placed.rotation,
  );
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
    position: placed,
  };
}
