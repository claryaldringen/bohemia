import { detCos, detSin } from '../../landscape';
import { obstacleChangesAt } from '../core/obstacles';
import { rectangleCorners, type Point } from '../placement/polygon';
import { FELLING_MAN_DAYS_PER_TREE, PIER } from '../rules';
import type { Construction, Pier, Position, VillageState } from '../types';
import {
  claimedObstacles,
  planWoodFrom,
  woodLogs,
  type WoodPlan,
  type WoodPlanOptions,
  type WoodSource,
} from '../forest/wood';

// Molo (boats.md – Molo jen u vsi): dřevěná paluba od břehu do vody, kotviště člunů vsi. Stavba ze
// společné práce se dřevem předem jako humno – molo vznikne hned při zahájení (`builtDay` null)
// a zabírá půdorys, po dostavění dostane den. `position` je pevný konec na břehu, `rotation`
// míří k vodě (místní osa +z, jako u ostatních staveb).

/** Mola vsi – hotová i rozestavěná (vsi bez mola prázdné). */
export function villagePiers(state: Pick<VillageState, 'piers'>): Pier[] {
  return state.piers ?? [];
}

/** Hotová mola v provozu – u nich kotví čluny (opuštěné ani bourané ne). */
export function builtPiers(state: Pick<VillageState, 'piers'>): Pier[] {
  return villagePiers(state).filter((p) => p.builtDay !== null && p.disusedDay === undefined);
}

/** Střed obdélníku od pevného konce `position` ve směru natočení dlouhého `length` m. */
function centerAlong(position: Position, length: number): { x: number; z: number } {
  return {
    x: position.x + (detSin(position.rotation) * length) / 2,
    z: position.z + (detCos(position.rotation) * length) / 2,
  };
}

/** Půdorys celého mola ve světě – PIER.lengthM × PIER.widthM od pevného konce k vodě. */
export function pierFootprint(position: Position): Point[] {
  const c = centerAlong(position, PIER.lengthM);
  return rectangleCorners(c.x, c.z, PIER.widthM, PIER.lengthM, position.rotation);
}

/** Střed a natočení pevné části mola o délce `length` m od pevného konce (souš pod palubou). */
export function pierPart(position: Position, length: number): Position {
  const c = centerAlong(position, length);
  return { x: c.x, z: c.z, rotation: position.rotation };
}

/** Konec paluby ve vodě (m) – tam kotví člun. */
export function pierMooring(position: Position): { x: number; z: number } {
  return {
    x: position.x + detSin(position.rotation) * PIER.lengthM,
    z: position.z + detCos(position.rotation) * PIER.lengthM,
  };
}

/** Práce na molu bez dřeva – cena mola v sobě má kácení stromů (jako humno). */
export function pierBuildLabor(): number {
  return PIER.laborManDays - PIER.trees * FELLING_MAN_DAYS_PER_TREE;
}

/**
 * Práce na molu (člověkodny) při zahájení stavby: stavba bez dřeva, překážky a les pod pevnou
 * částí (`obstacleCost`) a kácení stromů z plánu dřeva – klády z hromady práci nestojí.
 */
export function pierLaborManDays(obstacleCost: number, wood: Pick<WoodPlan, 'fell'>): number {
  return pierBuildLabor() + obstacleCost + wood.fell.reduce((sum, t) => sum + t.cost, 0);
}

/** Plán dřeva mola u `position` v den `day`; stav nemění. */
export function planPierWood(
  state: VillageState,
  position: { x: number; z: number },
  day: number,
  options: Omit<WoodPlanOptions, 'trees'> = {},
): WoodPlan {
  return planPierWoodFrom(
    position,
    {
      logs: woodLogs(state),
      changes: () => obstacleChangesAt(state, day),
      claimed: () => claimedObstacles(state),
    },
    options,
  );
}

/** Plán dřeva mola podle `source` místo stavu vsi – cena u kurzoru v prohlížeči. */
export function planPierWoodFrom(
  position: { x: number; z: number },
  source: WoodSource,
  options: Omit<WoodPlanOptions, 'trees'> = {},
): WoodPlan {
  return planWoodFrom(PIER.trees, position, source, options);
}

/** Dostavěné molo (mutuje): dostane den dostavění – od něj u něj kotví čluny. */
export function finishPier(state: VillageState, c: Construction, day: number): void {
  const pier = villagePiers(state).find((p) => p.id === c.id);
  if (pier) pier.builtDay = day;
}
