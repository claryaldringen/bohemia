// Kamenný most (bridges.md – Cena: „kamenný most se staví jako kostel (stavební huť, kámen, vápno)“;
// stone-masonry.md; plán Mosty, mýto a karavany – Úloha 14). Staveniště huti jako u kostela
// (`MasonrySite` v `Construction.stoneBridge`, práce dne a pec v `church-build.ts`): bez ceny předem,
// napřed příprava (kácení dřeva skruže a pálení vápna, překážky pod pásem, tesařská skruž klenby),
// pak lámání kamene a vápence, písek, pec a vápno, základy (pilíře a opěry) a zdi (klenby
// a mostovka). Dostavěný most nechátrá; padne jen povodní (`BRIDGE_FLOOD.stone`).

import type { Landscape, ObstacleLayer } from '../../landscape';
import { bridgeYearReason } from '../buildings/bridge-year';
import { CHURCH_NO_QUARRY, masonryStagesTotal, mastersPresent } from '../buildings/church-build';
import { giveWayToBuilding } from '../buildings/land-taken';
import { validateActionDay, type BridgeSiteOptions } from '../core/actions';
import { cloneState } from '../core/clone';
import type { KnownDiscoveries } from '../core/discoveries';
import { obstacleChangesAt, recordClearedObstacles } from '../core/obstacles';
import { nearestWater } from '../disasters/firefighting';
import { nearestQuarry, quarryRockM, villageQuarries } from '../fortification/state/quarry';
import { stoneOnHand, takeStone } from '../fortification/state/stone';
import {
  claimedObstacles,
  planWoodFrom,
  takeWood,
  woodFellingCost,
  woodLogs,
} from '../forest/wood';
import { CHURCH, bridgeLengthM, stoneBridgeCenteringManDays, stoneBridgeCost } from '../rules';
import type { BridgeSite, MasonrySite, VillageState } from '../types';
import { bridgePosition } from './bridge';

const EPS = 1e-9;

/** Kamenný most bez stavbyvedoucího huti (jako kostel – `CHURCH_NO_LODGE`). */
export const STONE_BRIDGE_NO_LODGE = 'Bez stavbyvedoucího huti se kamenný most stavět nedá.';

/**
 * Proč kamenný most nejde začít: ves bez stavbyvedoucího huti (`STONE_BRIDGE_NO_LODGE`) nebo bez
 * dostavěného lomu (`CHURCH_NO_QUARRY`); jinak null. Novinku hlídá `bridgeYearReason`.
 */
export function stoneBridgeStartProblem(
  state: Pick<VillageState, 'people' | 'lodge' | 'quarries'>,
): string | null {
  if (!state.lodge || !mastersPresent(state).has('builder')) return STONE_BRIDGE_NO_LODGE;
  if (villageQuarries(state).length === 0) return CHURCH_NO_QUARRY;
  return null;
}

/**
 * Důvod zašednutí kamenného mostu v nabídce staveb: novinka `stoneBridge` („Zatím neznámé.“), pak
 * huť a lom (`stoneBridgeStartProblem`); jinak null.
 */
export function stoneBridgeBlocked(
  state: Pick<VillageState, 'people' | 'lodge' | 'quarries'> & KnownDiscoveries,
  day: number,
): string | null {
  return bridgeYearReason('stone', day, state) ?? stoneBridgeStartProblem(state);
}

/**
 * Zahájí stavbu kamenného mostu (vstupní stav nemění) jako kostel – `startChurch`: bez platby
 * předem; dřevo na skruž a pálení vápna (`woodKg` ÷ `CHURCH.woodKgPerLog` klád) z hromady, zbytek
 * se vyhradí ke kácení (chybějící stromy stavbu nezastaví); kámen z hromad vsi, zbytek a vápenec
 * z nejbližšího lomu; pec na prvním břehu (konec mostu), písník u nejbližší vody. Příprava
 * staveniště = kácení, překážky pod pásem a skruž (`stoneBridgeCenteringManDays`). Místo musí projít
 * `checkBridgePlacement` (volající).
 */
export function startStoneBridge(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
  site: BridgeSite,
  options: BridgeSiteOptions = {},
): { ok: true; state: VillageState } | { ok: false; reason: string } {
  validateActionDay(state, day);
  const problem = stoneBridgeStartProblem(state);
  if (problem) return { ok: false, reason: problem };
  const ends: BridgeSite['ends'] = [
    [site.ends[0][0], site.ends[0][1]],
    [site.ends[1][0], site.ends[1][1]],
  ];
  if (!ends.flat().every(Number.isFinite)) return { ok: false, reason: 'Neplatná poloha – most.' };
  const lengthM = bridgeLengthM(ends);
  const cost = stoneBridgeCost(lengthM);
  const position = bridgePosition(ends);
  const quarry = nearestQuarry(state, position);
  if (!quarry) return { ok: false, reason: CHURCH_NO_QUARRY };
  const rockM = quarryRockM(quarry.quarry);
  const obstacleIds = options.obstacleIds ?? [];
  const plan = planWoodFrom(
    Math.ceil(cost.woodKg / CHURCH.woodKgPerLog - EPS),
    position,
    {
      logs: woodLogs(state),
      changes: () => obstacleChangesAt(state, day),
      claimed: () => claimedObstacles(state),
    },
    {
      obstacles,
      clearedTrees: options.clearedTrees ?? 0,
      clearedIds: obstacleIds,
      ...(options.walk ? { walk: options.walk } : {}),
    },
  );
  const next = cloneState(state);
  recordClearedObstacles(next, [...obstacleIds], day);
  const wood = takeWood(next, plan, position);
  const fromPile = Math.min(stoneOnHand(next), cost.stoneM3);
  if (fromPile > 0) takeStone(next, fromPile, position);
  const water = landscape ? nearestWater(landscape, position.x, position.z) : null;
  const masonry: MasonrySite = {
    done: {},
    limeT: 0,
    kilnDone: 0,
    kiln: { x: ends[0][0], z: ends[0][1] },
    sandPit: water ? { x: water.x, z: water.z } : { x: position.x, z: position.z },
    quarryId: quarry.quarry.outcropId,
    quarryDistanceM: quarry.distanceM,
    ...(rockM !== undefined ? { quarryRockM: rockM } : {}),
    stoneFromPileM3: fromPile,
    prepManDays:
      woodFellingCost(wood) + (options.obstacleCost ?? 0) + stoneBridgeCenteringManDays(lengthM),
  };
  next.constructions.push({
    id: next.nextId++,
    kind: 'bridge',
    startedDay: day,
    cost: masonry.prepManDays + masonryStagesTotal({ site: masonry, cost }),
    done: 0,
    dwellingType: null,
    position,
    dwellingId: null,
    fieldId: null,
    ...(wood.trees > 0 ? { wood } : {}),
    bridge: { kind: 'stone', ends, ...(site.over ? { over: site.over } : {}) },
    stoneBridge: masonry,
  });
  giveWayToBuilding(next, day, options.takenLand ?? [], 'bridge');
  return { ok: true, state: next };
}
