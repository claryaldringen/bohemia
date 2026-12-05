import { createCaravanLandscapes, type GameDeps } from '@bohemia/server';
import {
  describeWorldFor,
  type CellLandscapeLookup,
  NOT_PLAYER_VILLAGE,
  type WorldDescriptionDeps,
  type WorldClock,
} from '@bohemia/game';
import {
  WORLD_ISOLATED,
  worldDescriptionText,
  type WorldTextSection,
} from './world-description-text';

/**
 * Popis světa z mapy vsi `villageId` pro panel Svět (world-description.md; plán 2026-12-04,
 * Úloha 10): `describeWorldFor` s dnešním dnem hráče (zapíše okolí a složí popis podle znalosti
 * rodu) a věty po úsecích (`worldDescriptionText`). Cizí ves (i spravovaná) se odmítne; chyba česky.
 */
export async function worldDescriptionForPlayer(
  deps: WorldDescriptionDeps,
  world: WorldClock,
  input: { playerId: string; villageId: string; today: number },
): Promise<WorldTextSection[] | { error: string }> {
  const result = await describeWorldFor(deps, { ...input, actorId: input.playerId });
  if (!result.ok)
    return { error: result.reason === 'isolated' ? WORLD_ISOLATED : NOT_PLAYER_VILLAGE };
  return worldDescriptionText(result.description, world);
}

let landscapes: { deps: GameDeps; lookup: CellLandscapeLookup } | null = null;

/**
 * Krajina mapy pro ráz krajiny okolí (Úloha 12) – jedna na proces (kostra světa s vlastní
 * mezipamětí); krajina se zjišťuje jen okolí bez rázu, výsledek zůstane ve zprávě rodu.
 */
export function worldLandscapes(game: GameDeps): CellLandscapeLookup {
  if (landscapes?.deps !== game) {
    landscapes = {
      deps: game,
      lookup: createCaravanLandscapes({
        settlements: game.settlements,
        landscapes: game.landscapes,
        worldSeed: game.worldSeed,
      }),
    };
  }
  return landscapes.lookup;
}
