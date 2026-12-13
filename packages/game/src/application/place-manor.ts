import { obstaclesOf, type Landscape } from '../domain/landscape';
import { applyBuildIntent, type DwellingPlot, type Position } from '../domain/village';
import { updateLivingVillage } from './update-village';
import type { VillageRepository, VillageResult } from './villages';

// Postavit dvorec ve vsi bez dvorce (manor.md – Ves bez dvorce). Právo (`build`) ověřuje vstupní
// bod (`ACTION_RIGHTS`).

export interface PlaceManorInput {
  /** Ves (id), ve které hráč jedná – její sídlo dává krajinu `landscape`. */
  villageId: string;
  /** Dnešní herní den (index dne). */
  today: number;
  landscape: Landscape;
  /** Poloha domu na pozemku. */
  position: Position;
  /** Pozemek dvou políček – dům a dvůr (`yard`). */
  plot: DwellingPlot;
}

/**
 * Hráč zahájí stavbu dvorce (ves se nejdřív dopočítá do dneška): cena předem (dřevo na dům a plot
 * dvora) i kontrola místa jsou v `applyBuildIntent`; ves se stojícím nebo rozestavěným dvorcem
 * dostane důvod (`MANOR_STANDS`, `MANOR_BUILDING`).
 */
export function placeManorForVillage(
  deps: { villages: VillageRepository },
  input: PlaceManorInput,
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) =>
      applyBuildIntent(state, state.lastDay, input.landscape, obstaclesOf(input.landscape), {
        kind: 'manor',
        position: input.position,
        plot: input.plot,
      }),
  );
}

export interface StoneManorInput {
  villageId: string;
  /** Dnešní herní den (index dne). */
  today: number;
  landscape: Landscape;
}

/**
 * Hráč zahájí přestavbu dvorce na kámen (ves se nejdřív dopočítá do dneška): novinka, huť, lom
 * i stav dvorce hlídá `applyBuildIntent`; bez splnění vrátí důvod. Bez platby předem.
 */
export function stoneManorForVillage(
  deps: { villages: VillageRepository },
  input: StoneManorInput,
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) =>
      applyBuildIntent(state, state.lastDay, input.landscape, obstaclesOf(input.landscape), {
        kind: 'stone-manor',
      }),
  );
}

/**
 * Hráč zahájí novou střechu vyhořelého kamenného dvorce (manor.md – Druhy dvorce, Požár; ves se
 * nejdřív dopočítá do dneška): zdi stojí, bez platby předem; stav dvorce hlídá `applyBuildIntent`.
 */
export function stoneManorRoofForVillage(
  deps: { villages: VillageRepository },
  input: StoneManorInput,
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) =>
      applyBuildIntent(state, state.lastDay, input.landscape, obstaclesOf(input.landscape), {
        kind: 'stone-manor-roof',
      }),
  );
}
