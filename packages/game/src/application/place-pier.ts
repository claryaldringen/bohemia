import { obstaclesOf, type Landscape } from '../domain/landscape';
import { applyBuildIntent, type Position } from '../domain/village';
import { updateLivingVillage } from './update-village';
import type { VillageRepository, VillageResult } from './villages';

export interface PlacePierInput {
  /** Ves (id), ve které hráč jedná – její sídlo dává krajinu `landscape`. */
  villageId: string;
  landscape: Landscape;
  /** Dnešní herní den (index dne). */
  today: number;
  /** Pevný konec mola na břehu řeky; natočení k vodě dopočítá doména. */
  position: Position;
}

/**
 * Hráč zahájí stavbu mola (boats.md – Molo; ves se nejdřív dopočítá do dneška). Ves musí mít
 * dřevo předem; server místo ověří znovu (`checkPierPlacement` – jen na břehu řeky kostry nebo
 * prémie), stavba vyhradí nejbližší dospělé stromy a překážky na pevné části osadníci odstraní.
 */
export function placePier(
  deps: { villages: VillageRepository },
  input: PlacePierInput,
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) =>
      applyBuildIntent(state, state.lastDay, input.landscape, obstaclesOf(input.landscape), {
        kind: 'pier',
        position: input.position,
      }),
  );
}
