import {
  createSkeletonCache,
  CURRENT_LAYER_VERSIONS,
  emptyCellTerrain,
  settlementLandscape,
  type CellLandscapeLookup,
  type LandscapeSource,
  type SettlementRepository,
} from '@bohemia/game';

/**
 * Krajina mapy pro brody stezky přes potok ve světě karavan (plán mostů – Úloha 5; markets.md –
 * Mýto a cesty karavan): sídlo – krajina z uloženého seedu, typu a výřezu (sdílená mezipaměť krajin
 * `cachedLandscapes`), prázdná mapa – krajina políčka světa bez vrstvy překážek (`emptyCellTerrain`,
 * kostra s vlastní mezipamětí). Svět karavan se ptá jen v den stojící vody (výsledek si pamatuje –
 * `StepCaravansDeps.streamFords`) a na mapu s hlídkou, kam karavana vjíždí (osa stezky, jednou za
 * krok – plán 2026-12-05-patrols, Úloha 4), proto se krajina prázdné mapy nedrží. Sídlo, které
 * mezitím zmizelo (archiv), null.
 */
export function createCaravanLandscapes(deps: {
  settlements: Pick<SettlementRepository, 'find'>;
  landscapes: LandscapeSource;
  worldSeed: number;
}): CellLandscapeLookup {
  const skeleton = createSkeletonCache(deps.worldSeed);
  return async (cell, settlementId) => {
    if (settlementId !== null) {
      const settlement = await deps.settlements.find(settlementId);
      return settlement ? settlementLandscape(settlement, deps.landscapes) : null;
    }
    return emptyCellTerrain(deps.worldSeed, cell, CURRENT_LAYER_VERSIONS, skeleton).landscape;
  };
}
