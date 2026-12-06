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

// Čas cesty po mapách (travel.md – Pravidla 1; plán 2026-12-05-travel-tempo – Návrh Clauda 1–3):
// přejezd mapy z faktů jejího souhrnu, cesta = úseky map (domov a cíl polovinou – dvorec je
// uprostřed, mapy mezi nimi celé), dny nahoru na celé a okna map v tisícinách dne.

/** Fakta mapy pro čas cesty – tvar `VillageDigest.caravanFacts` bez `fordBridges`. */
export interface MapTravelFacts {
  /** Čas stezky kostry přes mapu pěšky k vyšlapané v tisícinách (1000 = vyšlapaná). */
  readonly milliDays: number;
  /** Délka stezky kostry přes mapu (m); chybí – typická `TRAVEL.mapCrossM`. */
  readonly trailM?: number;
}

/**
 * Tisíciny dne přejezdu mapy (travel.md – Pravidla 1): stezka `trailM` (bez ní typická
 * `TRAVEL.mapCrossM`) tempem výprav po vyšlapané cestě krát poměr času stezky vsi k vyšlapané
 * (`milliDays`) – týž výpočet jako karavana (`caravanCrossingMilliDays` volá tuto funkci). Bez faktů
 * (mapa bez sídla, ves bez stezky kostry) vyšlapaná stezka typické délky – `TRAVEL_MAP_MILLI_DAYS`.
 */
export function villageCrossingMilliDays(facts: MapTravelFacts | null | undefined): number {
  if (!facts) return TRAVEL_MAP_MILLI_DAYS;
  return travelMilliDays(
    facts.trailM ?? TRAVEL.mapCrossM,
    (TRAVEL.roadPace.trodden * 1000) / facts.milliDays,
  );
}

/**
 * Úseky cesty v tisícinách dne z přejezdů map `crossings` v pořadí cesty (Návrh Clauda 1): první
 * (domovská) a poslední (cílová) mapa polovinou přejezdu – od dvorce ke kraji –, mapy mezi nimi
 * celé; cesta uvnitř jedné mapy jednou polovinou. Každý úsek nejméně tisícina.
 */
export function travelStages(crossings: readonly number[]): number[] {
  const last = crossings.length - 1;
  return crossings.map((c, i) => Math.max(1, i === 0 || i === last ? Math.round(c / 2) : c));
}

/** Jedna cesta (noha tam, nebo zpět) po úsecích map. */
export interface TravelLeg {
  /** Úseky map v pořadí cesty (tisíciny dne – `travelStages`). */
  readonly stages: readonly number[];
  /** Dny čekání na kraji mapy před úsekem `i` (zatopený brod – `legFloodWaits`). */
  readonly waitDays?: readonly number[];
  /** Indexy úseků v pořadí cesty, které výprava objede (mýto hlídky) – každý + `TRAVEL_MAP_MILLI_DAYS`. */
  readonly detours?: readonly number[];
}

/** Tisíciny dne pobytu na mapě úseku `i` bez čekání – úsek a objížďka (+ `TRAVEL_MAP_MILLI_DAYS`). */
export function stageOnMapMilliDays(leg: Pick<TravelLeg, 'stages' | 'detours'>, i: number): number {
  let detours = 0;
  for (const d of leg.detours ?? []) if (d === i) detours++;
  return (leg.stages[i] ?? 0) + detours * TRAVEL_MAP_MILLI_DAYS;
}

/** Tisíciny dne cesty – úseky, objížďky a čekání. */
export function travelLegMilliDays(leg: TravelLeg): number {
  let total = 0;
  for (let i = 0; i < leg.stages.length; i++) {
    total += 1000 * (leg.waitDays?.[i] ?? 0) + stageOnMapMilliDays(leg, i);
  }
  return total;
}

/** Dny cesty (Návrh Clauda 3): tisíciny nahoru na celé dny, nejméně 1. */
export function travelLegDays(leg: TravelLeg): number {
  return Math.max(1, Math.ceil(travelLegMilliDays(leg) / 1000 - 1e-9));
}

/**
 * Dny cesty posla – dotaz na kováře a na partnera, zpráva o hotové zakázce (travel.md – Pravidla 1;
 * Martin 6. 12. 2026: „předpokládejme, že posel běží“): tytéž úseky jako výprava, tisíciny cesty
 * ÷ `TRAVEL.messengerSpeedup` nahoru na celé dny (jako `travelLegDays` – ne dny výpravy ÷ 2),
 * nejméně 1. Posel nečeká u brodu ani neobchází mýto – jde jen po úsecích.
 */
export function messengerLegDays(leg: Pick<TravelLeg, 'stages'>): number {
  const milli = travelLegMilliDays({ stages: leg.stages }) / TRAVEL.messengerSpeedup;
  return Math.max(1, Math.ceil(milli / 1000 - 1e-9));
}

/**
 * Dny cesty přes `maps` typických map (popis světa – world-description.md; plán travel-tempo,
 * Úloha 11): domov a cíl polovinou přejezdu, mapy mezi nimi celé, tedy `maps` × `TRAVEL_MAP_MILLI_DAYS`
 * nahoru na celé dny. Pro 0 map 0 – mapa vsi sama se do dní nepočítá.
 */
export function typicalTravelDays(maps: number): number {
  if (maps <= 0) return 0;
  return travelLegDays({
    stages: travelStages(Array<number>(maps + 1).fill(TRAVEL_MAP_MILLI_DAYS)),
  });
}

/** Kdy je cesta na mapě úseku – absolutní tisíciny dne. */
export interface TravelWindow {
  /** Vstup na mapu (po čekání). */
  readonly enter: number;
  /** Odchod z mapy (s objížďkou). */
  readonly exit: number;
  /** Začátek čekání na kraji mapy – jen když výprava čeká. */
  readonly waitFrom?: number;
  /** Výprava mapu objíždí. */
  readonly detour?: true;
}

/**
 * Okna map cesty od `startMilli` (absolutní tisíciny dne): každý úsek začíná, kde skončil předchozí;
 * čekání před úsekem posune vstup (`waitFrom` – od kdy čeká), objížďka prodlouží pobyt na mapě. Konec
 * posledního okna = `startMilli + travelLegMilliDays(leg)`.
 */
export function travelWindows(startMilli: number, leg: TravelLeg): TravelWindow[] {
  const out: TravelWindow[] = [];
  let at = startMilli;
  for (let i = 0; i < leg.stages.length; i++) {
    const wait = leg.waitDays?.[i] ?? 0;
    const enter = at + 1000 * wait;
    const onMap = stageOnMapMilliDays(leg, i);
    const exit = enter + onMap;
    out.push({
      ...(wait > 0 ? { waitFrom: at } : {}),
      enter,
      exit,
      ...(onMap > leg.stages[i]! ? { detour: true as const } : {}),
    });
    at = exit;
  }
  return out;
}
