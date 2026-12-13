// Kamenný dvorec – cena a zahájení (manor.md – Druhy dvorce, Kamenný dvorec): zdivo na obrysu
// srubového dvorce (7 × 11 m), cena jako kostel (`partsCost`) – jedna loď, zeď 4 m, sedlová střecha,
// bez výzdoby. Staveniště huti jako kamenný most (`startStoneBridge`): bez ceny předem, napřed
// kácení dřeva, pak lámání, vápno, písek, základy, zdi a střecha. Rodina bydlí ve starém dvorci
// celou stavbu (dvorec zůstává obydlím s rolí). Čisté funkce bez I/O.

import { tileCenterWorld, type Landscape, type ObstacleLayer } from '../../landscape';
import { validateActionDay } from '../core/actions';
import { cloneState } from '../core/clone';
import { NOT_YET_KNOWN, knowsDiscovery } from '../core/discoveries';
import { nearestWater } from '../disasters/firefighting';
import { nearestQuarry, quarryRockM, villageQuarries } from '../fortification/state/quarry';
import { stoneOnHand, takeStone } from '../fortification/state/stone';
import {
  planWoodFrom,
  takeWood,
  woodFellingCost,
  woodLogs,
  claimedObstacles,
} from '../forest/wood';
import { obstacleChangesAt } from '../core/obstacles';
import { villageManor } from '../people/manor';
import { CHURCH, STONE_MANOR } from '../rules';
import { wallThickness, partsCost, type ChurchPart } from './church-geometry';
import { CHURCH_NO_QUARRY, masonryStagesTotal, mastersPresent } from './church-build';
import type { ChurchCost, MasonrySite, VillageState } from '../types';

const EPS = 1e-9;

/** Ves nemá dvorec. */
export const MANOR_MISSING = 'Ves nemá dvorec.';
/** Dvorec už je kamenný. */
export const MANOR_IS_STONE = 'Dvorec už je kamenný.';
/** Dvorec se právě přestavuje (na nový srub nebo na kámen). */
export const MANOR_REBUILDING = 'Dvorec se právě přestavuje.';
/** Dvorec bez dvora (jen technická pojistka – každý dvorec ho má od založení). */
export const MANOR_NO_YARD = 'Dvorec nemá dvůr – kamenný stojí na pozemku se dvorem.';
/** Kamenný dvorec bez stavbyvedoucího huti (jako kostel – `CHURCH_NO_LODGE`). */
export const STONE_MANOR_NO_LODGE = 'Bez stavbyvedoucího huti se kamenný dvorec stavět nedá.';

/**
 * Části kamenného dvorce: jedna loď o vnějších mírách srubového dvorce (vstup v −x, osa hřebene
 * po x), zeď `STONE_MANOR.wallHeightM`, sedlová střecha. Míry částí jsou vnitřní (zdi jsou vně).
 */
export function stoneManorParts(): ChurchPart[] {
  const height = STONE_MANOR.wallHeightM;
  const t = wallThickness(height);
  return [
    {
      kind: 'nave',
      shape: {
        kind: 'rect',
        cx: 0,
        cz: 0,
        length: STONE_MANOR.footprint.depth - 2 * t,
        width: STONE_MANOR.footprint.width - 2 * t,
      },
      height,
      roof: 'gable',
    },
  ];
}

/** Cena kamenného dvorce – jako kostel, bez výzdoby (dvorec není kostel). */
export function stoneManorCost(): ChurchCost {
  return partsCost(stoneManorParts(), { decor: false });
}

/**
 * Proč kamenný dvorec nejde začít (bez novinky), v pořadí: ves bez dvorce, už kamenný, přestavba
 * běží, dvorec bez dvora, ves bez stavbyvedoucího huti, bez lomu. Jinak null.
 */
export function stoneManorStartProblem(state: VillageState): string | null {
  const manor = villageManor(state);
  if (!manor) return MANOR_MISSING;
  if (manor.stone) return MANOR_IS_STONE;
  if (
    state.constructions.some(
      (c) => (c.kind === 'rebuild' || c.kind === 'stone-manor') && c.dwellingId === manor.id,
    )
  ) {
    return MANOR_REBUILDING;
  }
  if (!manor.plot?.yard) return MANOR_NO_YARD;
  if (!state.lodge || !mastersPresent(state).has('builder')) return STONE_MANOR_NO_LODGE;
  if (villageQuarries(state).length === 0) return CHURCH_NO_QUARRY;
  return null;
}

/**
 * Důvod zašednutí přestavby na kámen: novinka `stoneManor` („Zatím neznámé“ – tlačítko se pak
 * vůbec neukáže), pak `stoneManorStartProblem`; jinak null.
 */
export function stoneManorBlocked(state: VillageState, day: number): string | null {
  return knowsDiscovery(state, 'stoneManor', day) ? stoneManorStartProblem(state) : NOT_YET_KNOWN;
}

/**
 * Zahájí přestavbu dvorce na kámen (vstupní stav nemění) jako kamenný most – bez platby předem;
 * dřevo na krov a pálení vápna z hromady, zbytek se vyhradí ke kácení; kámen z hromad vsi, zbytek
 * a vápenec z nejbližšího lomu; pec ve dvoře (střed políčka dvora), písník u nejbližší vody.
 * Příprava staveniště = kácení (pozemek patří dvorci, překážky nejsou). Novinku hlídá volající
 * (`stoneManorBlocked`).
 */
export function startStoneManor(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
): { ok: true; state: VillageState } | { ok: false; reason: string } {
  validateActionDay(state, day);
  const problem = stoneManorStartProblem(state);
  if (problem) return { ok: false, reason: problem };
  const manor = villageManor(state)!;
  const yard = manor.plot!.yard!;
  const position = { ...manor.position };
  const cost = stoneManorCost();
  const quarry = nearestQuarry(state, position);
  if (!quarry) return { ok: false, reason: CHURCH_NO_QUARRY };
  const rockM = quarryRockM(quarry.quarry);
  const plan = planWoodFrom(
    Math.ceil(cost.woodKg / CHURCH.woodKgPerLog - EPS),
    position,
    {
      logs: woodLogs(state),
      changes: () => obstacleChangesAt(state, day),
      claimed: () => claimedObstacles(state),
    },
    { obstacles, clearedTrees: 0, clearedIds: [] },
  );
  const next = cloneState(state);
  const wood = takeWood(next, plan, position);
  const fromPile = Math.min(stoneOnHand(next), cost.stoneM3);
  if (fromPile > 0) takeStone(next, fromPile, position);
  const kiln = landscape ? tileCenterWorld(landscape, yard.x, yard.y) : position;
  const water = landscape ? nearestWater(landscape, position.x, position.z) : null;
  const masonry: MasonrySite = {
    done: {},
    limeT: 0,
    kilnDone: 0,
    kiln: { x: kiln.x, z: kiln.z },
    sandPit: water ? { x: water.x, z: water.z } : { x: position.x, z: position.z },
    quarryId: quarry.quarry.outcropId,
    quarryDistanceM: quarry.distanceM,
    ...(rockM !== undefined ? { quarryRockM: rockM } : {}),
    stoneFromPileM3: fromPile,
    prepManDays: woodFellingCost(wood),
  };
  next.constructions.push({
    id: next.nextId++,
    kind: 'stone-manor',
    startedDay: day,
    cost: masonry.prepManDays + masonryStagesTotal({ site: masonry, cost }),
    done: 0,
    dwellingType: null,
    position,
    dwellingId: manor.id,
    fieldId: null,
    ...(wood.trees > 0 ? { wood } : {}),
    stoneManor: masonry,
  });
  return { ok: true, state: next };
}
