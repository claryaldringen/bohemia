import type { CampaignMap } from './war-types';

// Dvě vsi na jedné mapě (plán Dobytí vsi, fáze 2 – Úloha 14): `CampaignMap.villageIds` má hostitele
// (ves sídla mapy) první, druhou ves za ním. Mapa (mřížka, cesty, terén, zvěř) je v obou stejná a
// patří hostu; budova patří vsi, kterou nese její značka.

/** Ves, která drží mapu (první z `villageIds`); undefined = mapa bez vsi. */
export function mapHostId(map: Pick<CampaignMap, 'villageIds'>): string | undefined {
  return map.villageIds[0];
}

/**
 * Ves, které patří budova na mapě: `villageId` obydlí (značka druhé vsi), jinak host. Zatím bez
 * volajícího mimo testy – použije ji fáze 3 (druhá ves jako obchodník a zdroj jídla).
 */
export function buildingVillageId(
  map: Pick<CampaignMap, 'villageIds'>,
  dwelling: { villageId?: string },
): string | undefined {
  return dwelling.villageId ?? mapHostId(map);
}
