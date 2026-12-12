import { obstaclesOf, type Landscape } from '../domain/landscape';
import {
  applyBuildIntent,
  playerChurchStartProblem,
  type ChurchDims,
  type ChurchType,
  type Position,
} from '../domain/village';
import { burnChurch } from '../domain/village/disasters/church-fire';
import { updateLivingVillage } from './update-village';
import type { VillageRepository, VillageResult } from './villages';

// Stavba kostela (churches.md – Stavba). Právo (`build`) ověřuje vstupní bod (`ACTION_RIGHTS`).

export interface PlaceChurchInput {
  /** Ves (id), ve které hráč jedná – její sídlo dává krajinu `landscape`. */
  villageId: string;
  landscape: Landscape;
  /** Dnešní herní den (index dne). */
  today: number;
  /** Typ kostela – musí patřit okruhu huti vsi. */
  type: ChurchType;
  /** Rozměry lodi (ořežou se na meze `CHURCH.limits`). */
  dims: ChurchDims;
  /** Střed hlavní lodi; natočení = osa vstup → kněžiště (0 = na východ, po 15°). */
  position: Position;
}

/**
 * Hráč zahájí stavbu kostela (ves se nejdřív dopočítá do dneška) – bez ceny předem; server ověří
 * křest, huť, typ, lom i místo znovu (`applyBuildIntent` → `checkChurchPlacement`, `startChurch`).
 */
export function placeChurchForVillage(
  deps: { villages: VillageRepository },
  input: PlaceChurchInput,
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) => {
      // křest rodu vyžadujeme jen od hráče – NPC správce staví přes `applyBuildIntent` přímo
      const problem = playerChurchStartProblem(state, input.type);
      if (problem) return { ok: false, reason: problem };
      return applyBuildIntent(state, state.lastDay, input.landscape, obstaclesOf(input.landscape), {
        kind: 'church',
        type: input.type,
        dims: input.dims,
        position: input.position,
      });
    },
  );
}

export interface RoofChurchInput {
  /** Ves (id), ve které hráč jedná – její sídlo dává krajinu `landscape`. */
  villageId: string;
  landscape: Landscape;
  /** Dnešní herní den (index dne). */
  today: number;
  /** Vyhořelý kostel (id) – dostane novou střechu. */
  churchId: number;
}

/**
 * Hráč dá postavit novou střechu vyhořelého kostela (ves se nejdřív dopočítá do dneška; plán
 * 2026-12-10-church-attack, Otázka 5 – návrh Clauda 10. 12. 2026): za práci a dřevo střechy jako
 * při stavbě kostela, bez ceny předem; server ověří kostel a huť (`churchRoofProblem`).
 */
export function roofChurchForVillage(
  deps: { villages: VillageRepository },
  input: RoofChurchInput,
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) =>
      applyBuildIntent(state, state.lastDay, input.landscape, obstaclesOf(input.landscape), {
        kind: 'church-roof',
        churchId: input.churchId,
      }),
  );
}

/**
 * Hráč zapálí střechu kostela (demolition.md – Rozebrat a Zapálit; plán 2026-12-12-dismantle-burn –
 * Úloha 4): ves se nejdřív dopočítá do dneška, střecha shoří hned (`burnChurch`), domy, na které
 * oheň přeskočí, hoří následující den. Vstup jako Postavit střechu.
 */
export function burnChurchForVillage(
  deps: { villages: VillageRepository },
  input: RoofChurchInput,
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) => burnChurch(state, state.lastDay, input.churchId),
  );
}
