import { detAtan2 } from '../../landscape';
import { BUILD_COSTS, type BuildCost, type BuildKind } from '../buildings/costs';
import { obstacleChangesAt } from '../core/obstacles';
import {
  claimedObstacles,
  planWoodFrom,
  woodLogs,
  type WoodPlan,
  type WoodPlanOptions,
  type WoodSource,
} from '../forest/wood';
import type { Point } from '../placement/polygon';
import { FELLING_MAN_DAYS_PER_TREE } from '../rules/rules-buildings';
import { bridgeCost, bridgeLengthM } from '../rules/rules-bridges';
import type { BridgeSite, Bridge, Construction, Position, VillageState } from '../types';

// Most (bridges.md – Cena; plán Mosty, mýto a karavany – Úloha 10): stavba ze společné práce vsi
// se dřevem předem jako molo. Rozestavěný most je jen `Construction.bridge` (nepřevede nikoho,
// zabírá půdorys); hotový dostane záznam v `VillageState.bridges` – zaniklý v něm zůstane se
// `goneDay`.

/** Mosty vsi – stojící i zaniklé (vsi bez mostu prázdné). */
export function villageBridges(state: Pick<VillageState, 'bridges'>): Bridge[] {
  return state.bridges ?? [];
}

/** Stojící mosty – bez `goneDay` (zaniklý jen v kronice a účtu povodní). */
export function standingBridges(state: Pick<VillageState, 'bridges'>): Bridge[] {
  return villageBridges(state).filter((b) => b.goneDay === undefined);
}

/** Střed mostu a natočení osy (m, rad) – místo práce stavby a klád; jen přesná aritmetika. */
export function bridgePosition(ends: readonly [Point, Point]): Position {
  const [a, b] = ends;
  return {
    x: (a[0] + b[0]) / 2,
    z: (a[1] + b[1]) / 2,
    rotation: detAtan2(b[0] - a[0], b[1] - a[1]),
  };
}

/**
 * Tabulka cen staveb s cenou mostu `site` podle délky a druhu (`bridgeCost`) – pro
 * `buildAffordability` a `payUpfront`: dřevo předem, práce zahrnuje kácení klád (jako molo).
 */
export function bridgeCosts(site: BridgeSite): Record<BuildKind, BuildCost> {
  const cost = bridgeCost(site.kind, bridgeLengthM(site.ends));
  return {
    ...BUILD_COSTS,
    bridge: { laborManDays: cost.laborManDays, perHa: false, upfront: { wood: cost.logs } },
  };
}

/** Práce na mostu bez kácení klád – cena v sobě má kácení stromů (jako molo). */
export function bridgeBuildLabor(site: BridgeSite): number {
  const cost = bridgeCost(site.kind, bridgeLengthM(site.ends));
  return cost.laborManDays - cost.logs * FELLING_MAN_DAYS_PER_TREE;
}

/**
 * Práce na mostu (člověkodny) při zahájení stavby: práce bez dřeva, překážky a les pod pásem
 * mostu (`obstacleCost`) a kácení stromů z plánu dřeva – klády z hromady práci nestojí.
 */
export function bridgeLaborManDays(
  site: BridgeSite,
  obstacleCost: number,
  wood: Pick<WoodPlan, 'fell'>,
): number {
  return bridgeBuildLabor(site) + obstacleCost + wood.fell.reduce((sum, t) => sum + t.cost, 0);
}

/** Plán dřeva mostu `site` v den `day`; stav nemění. */
export function planBridgeWood(
  state: VillageState,
  site: BridgeSite,
  day: number,
  options: Omit<WoodPlanOptions, 'trees'> = {},
): WoodPlan {
  return planBridgeWoodFrom(
    site,
    {
      logs: woodLogs(state),
      changes: () => obstacleChangesAt(state, day),
      claimed: () => claimedObstacles(state),
    },
    options,
  );
}

/** Plán dřeva mostu podle `source` místo stavu vsi – cena u kurzoru v prohlížeči. */
export function planBridgeWoodFrom(
  site: BridgeSite,
  source: WoodSource,
  options: Omit<WoodPlanOptions, 'trees'> = {},
): WoodPlan {
  const need = bridgeCost(site.kind, bridgeLengthM(site.ends)).logs;
  return planWoodFrom(need, bridgePosition(site.ends), source, options);
}

/** Dostavěný most (mutuje): vznikne záznam v `bridges` a od dne dostavění po něm jde chodit. */
export function finishBridge(state: VillageState, c: Construction, day: number): void {
  if (!c.bridge) return;
  (state.bridges ??= []).push({
    id: c.id,
    kind: c.bridge.kind,
    ends: [
      [c.bridge.ends[0][0], c.bridge.ends[0][1]],
      [c.bridge.ends[1][0], c.bridge.ends[1][1]],
    ],
    builtDay: day,
  });
}
