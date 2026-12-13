import type { Landscape, ObstacleLayer } from '../../landscape';
import { cloneState } from '../core/clone';
import { recordClearedObstacles } from '../core/obstacles';
import { giveWayToBuilding } from '../buildings/land-taken';
import { copyPlot } from './plots';
import { forestEdgeDistanceM } from '../placement/placement-squares';
import { checkManorPlacement } from '../placement/placement-manor';
import { canonicalPlot } from '../placement/placement-geometry';
import type { PlacementVillage } from '../placement/placement-types';
import { villageNetWalk } from '../paths/village';
import { villageManorId } from '../people/manor';
import { recordSpared } from '../people/sacred';
import { dwellingBuildLabor } from '../rules';
import type { Construction, DwellingPlot, Position, VillageState } from '../types';
import { planDwellingWood, takeWood, woodFellingCost } from '../forest/wood';
import { NO_WOOD } from './build-intent';
import { manorFenceCost } from './costs';
import { manorTypeOn } from './log-house';

// Nový dvorec ve vsi bez dvorce (manor.md – Ves bez dvorce): stavba obydlí druhu dvorce na pozemku
// dvou políček (dům a dvůr), plot dvora vyhrazený předem jako při založení vsi. Po dostavění se
// stane dvorcem vsi (`finishConstructions`). Čisté funkce bez I/O.

/** Dvorec už stojí – ves má jediný (manor.md – Jeden dvorec). */
export const MANOR_STANDS = 'Dvorec už stojí.';
/** Dvorec se už staví. */
export const MANOR_BUILDING = 'Dvorec se už staví.';
/** Neplatný pozemek dvorce (natočený nebo bez dvora). */
export const MANOR_BAD_PLOT = 'Dvorec potřebuje pozemek se dvorem.';

/** Záměr stavby dvorce: poloha domu a pozemek dvou políček (dům, dvůr). */
export interface ManorIntent {
  kind: 'manor';
  position: Position;
  plot: DwellingPlot;
}

/**
 * Proč ves nový dvorec postavit nesmí: dvorec už stojí (`MANOR_STANDS`), nebo se už staví
 * obydlí druhu dvorce (`MANOR_BUILDING`). Jinak null.
 */
export function manorBuildProblem(
  state: Pick<VillageState, 'manorId' | 'dwellings' | 'constructions'>,
): string | null {
  if (villageManorId(state) !== null) return MANOR_STANDS;
  // vyhořelý kamenný dvorec drží roli dál (zdi stojí) – druhý dvorec se nestaví
  if (state.dwellings.some((d) => d.id === state.manorId && d.roofBurnedDay !== undefined)) {
    return MANOR_STANDS;
  }
  const building = state.constructions.some(
    (c) =>
      c.kind === 'dwelling' &&
      c.dwellingId === null &&
      (c.dwellingType === 'dvorec' || c.dwellingType === 'dvorec-srub'),
  );
  return building ? MANOR_BUILDING : null;
}

/**
 * Zahájí stavbu dvorce podle záměru (cena `manorBuildCost`): kontrola vsi, pozemku a dřeva,
 * pak staveniště druhu `manorTypeOn(day, state)` na pozemku se dvorem a plotem dvora vyhrazeným
 * předem (`Construction.manorFence`). Vstupní stav nemění.
 */
export function buildManor(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: ManorIntent,
  place: () => PlacementVillage,
): { ok: true; state: VillageState } | { ok: false; reason: string } {
  const problem = manorBuildProblem(state);
  if (problem !== null) return { ok: false, reason: problem };
  const plot = canonicalPlot(landscape, intent.plot);
  if (plot === null || !plot.yard || plot.square) return { ok: false, reason: MANOR_BAD_PLOT };
  const check = checkManorPlacement(landscape, place(), plot, obstacles);
  if (!check.ok || !check.position) {
    return { ok: false, reason: check.reason ?? 'Sem dvorec nepatří.' };
  }
  const type = manorTypeOn(day, state);
  const position = { ...check.position };
  const walk = villageNetWalk(state, day, landscape, obstacles);
  const next = cloneState(state);
  const plan = planDwellingWood(next, type, position, day, {
    obstacles,
    clearedTrees: check.obstacleCounts.tree ?? 0,
    clearedIds: check.obstacleIds,
    walk,
  });
  if (plan.missing > 0) return { ok: false, reason: NO_WOOD };
  recordClearedObstacles(next, check.obstacleIds, day);
  const wood = takeWood(next, plan, position);
  const site: Construction = {
    id: next.nextId++,
    kind: 'dwelling',
    startedDay: day,
    cost:
      dwellingBuildLabor(type) + check.obstacleCost + plan.fell.reduce((sum, t) => sum + t.cost, 0),
    done: 0,
    dwellingType: type,
    position,
    plot: copyPlot(plot),
    dwellingId: null,
    fieldId: null,
    wood,
    forestDistanceM: forestEdgeDistanceM(landscape, position.x, position.z),
  };
  next.constructions.push(site);
  // plot dvora z klád, které po domě zbyly, a nejbližších dalších stromů, které nepatří domu
  // (jako při založení vsi) – až po zápisu stavby, ať stromy domu zůstanou vyhrazené jemu
  const fence = manorFenceCost();
  const fencePlan = planDwellingWood(next, type, position, day, {
    obstacles,
    trees: fence.trees,
    clearedIds: check.obstacleIds,
    walk,
  });
  if (fencePlan.missing > 0) return { ok: false, reason: NO_WOOD };
  const fenceWood = takeWood(next, fencePlan, position);
  site.manorFence = { cost: fence.laborManDays + woodFellingCost(fenceWood), wood: fenceWood };
  recordSpared(next, check.spared, day);
  giveWayToBuilding(next, day, check.takenLand);
  return { ok: true, state: next };
}
