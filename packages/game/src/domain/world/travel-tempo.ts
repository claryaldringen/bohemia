import { OFFICIAL_WORLD, TOTAL_GAME_DAYS } from '../calendar';
import { TRAVEL } from './rules-travel';

// Tempo cest mezi vsemi (travel.md – Pravidla 1; Martin 5. 12. 2026: „zpomal je na tempo výprav“):
// čas přes mapu = délka cesty po mapě ÷ (tempo pochodu výpravy × násobek cesty), v tisícinách
// herního dne ostrého světa. Jedno místo pro karavany, obchodní výpravy, zásilky a stěhování.

/** Skutečné sekundy herního dne ostrého světa (≈ 86,3 s – rok světa ÷ dny tisíciletí). */
export const SECONDS_PER_GAME_DAY =
  (OFFICIAL_WORLD.endMs - OFFICIAL_WORLD.startMs) / 1000 / TOTAL_GAME_DAYS;

/**
 * Tisíciny herního dne na cestu dlouhou `lengthM` metrů tempem pochodu výpravy
 * (`TRAVEL.marchMetersPerSecond`) × `pace` – násobek tempa cesty (`TRAVEL.roadPace` podle druhu
 * cesty, mimo cestu 1). Celé tisíciny, nejméně 1.
 */
export function travelMilliDays(lengthM: number, pace: number): number {
  const metersPerDay = TRAVEL.marchMetersPerSecond * pace * SECONDS_PER_GAME_DAY;
  return Math.max(1, Math.round((1000 * lengthM) / metersPerDay));
}

/**
 * Tisíciny dne přes mapu po vyšlapané stezce typické délky (`TRAVEL.mapCrossM` × `roadPace.trodden`)
 * – ≈ 5,2 dne; mapa, o jejíž cestě se nic neví.
 */
export const TRAVEL_MAP_MILLI_DAYS = travelMilliDays(TRAVEL.mapCrossM, TRAVEL.roadPace.trodden);
