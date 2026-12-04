// Vinice pro scénu vsi (wine.md – Co hráč vidí): čtverce s průběhem výsadby a vzhledem keřů
// (mladé / dospělé / s hrozny). Server počítá, scéna jen kreslí.
import {
  dateOfDayIndex,
  squareCenter,
  villageVineyards,
  vineyardYear,
  vineyardYieldShare,
  type Landscape,
  type VillageState,
  type VineyardSquare,
} from '@bohemia/game';
import type { SceneVillage } from './village-view-scene-types';
import { vineStage } from './vineyard-look';

type SceneVineyards = NonNullable<SceneVillage['vineyards']>;

/**
 * Je vinobraní letošního roku hotové? Napojení na práci vinobraní (`vineyardWork`, úloha 7):
 * hotové, když práce `vintage` doběhla; bez rozběhnuté práce se hrozny drží do konce října.
 */
function vintageDone(state: Pick<VillageState, 'vineyardWork'>): boolean {
  const work = state.vineyardWork;
  return work?.task === 'vintage' && work.done >= work.required;
}

/** Čtverec vinice pro scénu v den `day`. */
export function sceneVineyardSquare(
  landscape: Landscape,
  square: VineyardSquare,
  day: number,
  done: boolean,
  grid?: Parameters<typeof squareCenter>[1],
): SceneVineyards[number]['squares'][number] {
  const center = squareCenter(landscape, grid, square.cell);
  const planted = square.plantedDay;
  const planting =
    planted !== null ? 1 : square.plantingCost > 0 ? square.plantingDone / square.plantingCost : 0;
  const year = planted === null ? 0 : vineyardYear(planted, day);
  return {
    cell: { x: square.cell.x, y: square.cell.y },
    x: center.x,
    z: center.z,
    size: landscape.cellSizeM,
    ...(grid ? { rotation: grid.rotation } : {}),
    planting,
    stage:
      planted === null
        ? 'young'
        : vineStage({
            year,
            month: dateOfDayIndex(day).month,
            bearing: vineyardYieldShare(year) > 0,
            vintageDone: done,
          }),
    ...(square.sunny ? { sunny: true as const } : {}),
  };
}

/** Vinice vsi pro scénu; bez vinic prázdné pole. */
export function sceneVineyards(
  state: VillageState,
  landscape: Landscape,
  day: number,
): SceneVineyards {
  const done = vintageDone(state);
  return villageVineyards(state).map((v) => ({
    id: v.id,
    ...(v.grid ? { grid: v.grid } : {}),
    // opuštěná vinice se neošetřuje – keře zůstanou, hrozny na nich nejsou
    ...(v.disusedDay !== undefined ? { disused: true as const } : {}),
    squares: v.squares.map((s) => {
      const square = sceneVineyardSquare(landscape, s, day, done, v.grid);
      return v.disusedDay !== undefined && square.stage === 'grapes'
        ? { ...square, stage: 'adult' as const }
        : square;
    }),
  }));
}
