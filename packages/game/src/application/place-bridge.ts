import { obstaclesOf, type Landscape } from '../domain/landscape';
import { applyBuildIntent, type BridgeKind } from '../domain/village';
import { updateLivingVillage } from './update-village';
import type { VillageRepository, VillageResult } from './villages';

export interface PlaceBridgeInput {
  /** Ves (id), ve které hráč jedná – její sídlo dává krajinu `landscape`. */
  villageId: string;
  landscape: Landscape;
  /** Dnešní herní den (index dne). */
  today: number;
  /** Druh mostu (dřevěný od novinky `woodenBridge`). */
  bridge: BridgeKind;
  /** Bod kliku na vodu (m); osu a konce dopočítá doména. */
  x: number;
  z: number;
  /** Natočení osy od kolmice k toku (stupně, nejvýš ± `BRIDGE_TURN_MAX_DEG`). */
  turnDeg: number;
}

/**
 * Hráč zahájí stavbu mostu přes vodní tok (bridges.md; ves se nejdřív dopočítá do dneška). Ves
 * musí mít klády předem a znát novinku mostu; server osu a konce počítá znovu z kliku
 * (`bridgeSpanAt`) a místo ověří (`checkBridgePlacement`) – klient konce neposílá.
 */
export function placeBridge(
  deps: { villages: VillageRepository },
  input: PlaceBridgeInput,
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) =>
      applyBuildIntent(state, state.lastDay, input.landscape, obstaclesOf(input.landscape), {
        kind: 'bridge',
        bridge: input.bridge,
        x: input.x,
        z: input.z,
        turnDeg: input.turnDeg,
      }),
  );
}
