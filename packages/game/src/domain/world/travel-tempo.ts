import { OFFICIAL_WORLD, TOTAL_GAME_DAYS } from '../calendar';
import { isMarchWinter } from '../war/season';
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
  /**
   * Indexy úseků, na jejichž mapu cesta vstoupí v zimě (`snowLeg`, `snowLegEndingAt`) – pobyt na mapě
   * i s objížďkou ÷ `TRAVEL.snowPace`. Chybí = bez sněhu.
   */
  readonly snow?: readonly number[];
}

/**
 * Vstoupí cesta v absolutní tisícině dne `milli` na mapu sněhem? Zima jako u vojska (`isMarchWinter`
 * – prosinec až únor; travel.md – Pravidla 1, sníh; Martin 7. 12. 2026: „Ano“).
 */
export function isTravelSnow(milli: number): boolean {
  return isMarchWinter(Math.floor(milli / 1000));
}

/** Pobyt `base` tisícin na mapě, na kterou cesta vstoupila sněhem: ÷ `TRAVEL.snowPace`, celé tisíciny. */
export function snowMilliDays(base: number): number {
  return Math.round(base / TRAVEL.snowPace);
}

/** Pobyt `base` tisícin na mapě, na kterou cesta vstoupí v `enterMilli` – v zimě sněhem (`isTravelSnow`). */
export function mapMilliDaysAt(base: number, enterMilli: number): number {
  return isTravelSnow(enterMilli) ? snowMilliDays(base) : base;
}

/**
 * Vstup na mapu, z níž cesta vyjde v `exitMilli` po pobytu `base` tisícin bez sněhu – opak
 * `mapMilliDaysAt` od konce (jako `snowLegEndingAt`): sněhem, vstoupila-li by bez sněhu v zimě.
 */
export function mapEnterBefore(base: number, exitMilli: number): number {
  return exitMilli - (isTravelSnow(exitMilli - base) ? snowMilliDays(base) : base);
}

/**
 * Tisíciny dne pobytu na mapě úseku `i` bez čekání – úsek a objížďka (+ `TRAVEL_MAP_MILLI_DAYS`),
 * na mapě vstoupené sněhem (`leg.snow`) ÷ `TRAVEL.snowPace`.
 */
export function stageOnMapMilliDays(
  leg: Pick<TravelLeg, 'stages' | 'detours' | 'snow'>,
  i: number,
): number {
  let detours = 0;
  for (const d of leg.detours ?? []) if (d === i) detours++;
  const base = (leg.stages[i] ?? 0) + detours * TRAVEL_MAP_MILLI_DAYS;
  return leg.snow?.includes(i) === true ? snowMilliDays(base) : base;
}

/** Noha bez příznaků sněhu (`snowLeg` je spočítá znovu). */
export function withoutSnow(leg: TravelLeg): TravelLeg {
  return {
    stages: leg.stages,
    ...(leg.waitDays ? { waitDays: leg.waitDays } : {}),
    ...(leg.detours ? { detours: leg.detours } : {}),
  };
}

/**
 * Noha s příznaky sněhu, vyráží-li v absolutní tisícině dne `startMilli` (travel.md – Pravidla 1,
 * sníh): úsek, který na mapu vstoupí v zimě (`isTravelSnow` – po čekání na kraji), trvá
 * ÷ `TRAVEL.snowPace` a posune další mapy. Opakovaný výpočet dá totéž – příznaky se počítají znovu.
 */
export function snowLeg(leg: TravelLeg, startMilli: number): TravelLeg {
  const bare = withoutSnow(leg);
  const snow: number[] = [];
  let at = startMilli;
  for (let i = 0; i < bare.stages.length; i++) {
    const enter = at + 1000 * (bare.waitDays?.[i] ?? 0);
    const base = stageOnMapMilliDays(bare, i);
    const snowy = isTravelSnow(enter);
    if (snowy) snow.push(i);
    at = enter + (snowy ? snowMilliDays(base) : base);
  }
  return snow.length > 0 ? { ...bare, snow } : bare;
}

/**
 * Noha s příznaky sněhu, která skončí v absolutní tisícině dne `endMilli` (noha zpět v registru cest
 * končí na začátku dne návratu – `returnLegPlan`): od konce, úsek je sněhem, vstoupila-li by cesta
 * na jeho mapu bez sněhu v zimě. Návrh Clauda: kde zima během úseku začne nebo skončí, vyjde
 * s `snowLeg` od výsledného začátku totéž; jen na hraně zimy (vstup bez sněhu v zimě, se sněhem
 * ještě na podzim) bere sníh – noha pak začne nejvýš o čtvrtinu úseku dřív.
 */
export function snowLegEndingAt(leg: TravelLeg, endMilli: number): TravelLeg {
  const bare = withoutSnow(leg);
  const snow: number[] = [];
  let at = endMilli;
  for (let i = bare.stages.length - 1; i >= 0; i--) {
    const base = stageOnMapMilliDays(bare, i);
    const snowy = isTravelSnow(at - base);
    if (snowy) snow.unshift(i);
    at -= (snowy ? snowMilliDays(base) : base) + 1000 * (bare.waitDays?.[i] ?? 0);
  }
  return snow.length > 0 ? { ...bare, snow } : bare;
}

/**
 * Tisíciny dne cesty – úseky, objížďky, čekání a sníh: s `startMilli` (absolutní tisícina dne
 * odchodu) příznaky sněhu z kalendáře (`snowLeg`), bez něj podle `leg.snow`.
 */
export function travelLegMilliDays(leg: TravelLeg, startMilli?: number): number {
  const l = startMilli === undefined ? leg : snowLeg(leg, startMilli);
  let total = 0;
  for (let i = 0; i < l.stages.length; i++) {
    total += 1000 * (l.waitDays?.[i] ?? 0) + stageOnMapMilliDays(l, i);
  }
  return total;
}

/**
 * Dny cesty (Návrh Clauda 3): tisíciny nahoru na celé dny, nejméně 1; s `startMilli` se sněhem
 * z kalendáře (`travelLegMilliDays`).
 */
export function travelLegDays(leg: TravelLeg, startMilli?: number): number {
  return Math.max(1, Math.ceil(travelLegMilliDays(leg, startMilli) / 1000 - 1e-9));
}

/**
 * Dny cesty posla – dotaz na kováře a na partnera, zpráva o hotové zakázce (travel.md – Pravidla 1;
 * Martin 6. 12. 2026: „předpokládejme, že posel běží“): tytéž úseky jako výprava, tisíciny cesty
 * ÷ `TRAVEL.messengerSpeedup` nahoru na celé dny (jako `travelLegDays` – ne dny výpravy ÷ 2),
 * nejméně 1. Posel nečeká u brodu ani neobchází mýto – jde jen po úsecích. S `startMilli` (odchod
 * posla) úsek, na jehož mapu posel vstoupí v zimě, ÷ `TRAVEL.snowPace` (sníh – `isTravelSnow`).
 */
export function messengerLegDays(leg: Pick<TravelLeg, 'stages'>, startMilli?: number): number {
  let milli = 0;
  for (const stage of leg.stages) {
    const run = stage / TRAVEL.messengerSpeedup;
    const snowy = startMilli !== undefined && isTravelSnow(startMilli + milli);
    milli += snowy ? run / TRAVEL.snowPace : run;
  }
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
 * čekání před úsekem posune vstup (`waitFrom` – od kdy čeká), objížďka a sníh (`leg.snow` – `snowLeg`)
 * prodlouží pobyt na mapě. Konec posledního okna = `startMilli + travelLegMilliDays(leg)`.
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
      ...(leg.detours?.includes(i) === true ? { detour: true as const } : {}),
    });
    at = exit;
  }
  return out;
}

/**
 * Okna nohy tam otočené v `atMilli` (tlačítko Domů – trade.md, Návrat výpravy): jen mapy, na které
 * cesta do `atMilli` vstoupila nebo na jejichž kraji čekala, vstup i odchod nejvýš `atMilli`.
 */
export function cutWindowsAt<T extends TravelWindow>(windows: readonly T[], atMilli: number): T[] {
  return windows
    .filter((w) => (w.waitFrom ?? w.enter) < atMilli)
    .map((w) => ({ ...w, enter: Math.min(w.enter, atMilli), exit: Math.min(w.exit, atMilli) }));
}

/**
 * Okna cesty zpět nohy otočené v `atMilli` (`cut` – okna nohy tam po otočení, `cutWindowsAt`):
 * stejnou cestou pozpátku od `atMilli`, každá mapa tolik, kolik na ní cesta tam ušla (čekání na
 * kraji se jde jako cesta), objížďky zůstanou. Sníh podle dne, kdy cesta zpět na mapu vstoupí
 * (`isTravelSnow`; travel.md – Pravidla 1, sníh; Martin 7. 12. 2026): ušlý kus mapy, na kterou tam
 * vstoupila bez sněhu, se zpět v zimě jde ÷ `TRAVEL.snowPace`, kus ušlý tam sněhem zpět bez sněhu
 * × `TRAVEL.snowPace`; tam i zpět stejně – stejně dlouho (zrcadlo – konec v `2 × atMilli − začátek
 * nohy tam`, i když se otočila až po konci nohy tam).
 */
export function turnedBackWindows(cut: readonly TravelWindow[], atMilli: number): TravelWindow[] {
  const back: TravelWindow[] = [];
  // otočená až po konci nohy tam (výprava stála u cíle) – i tenhle čas se zrcadlí
  let at = 2 * atMilli - Math.min(atMilli, cut.at(-1)?.exit ?? atMilli);
  for (let i = cut.length - 1; i >= 0; i--) {
    const w = cut[i]!;
    const walked = w.exit - w.enter;
    const wait = w.enter - (w.waitFrom ?? w.enter);
    const snowThere = walked > 0 && isTravelSnow(w.enter);
    const snowBack = isTravelSnow(at);
    const onMap =
      snowThere === snowBack
        ? walked
        : snowBack
          ? snowMilliDays(walked)
          : Math.round(walked * TRAVEL.snowPace);
    const exit = at + onMap + wait;
    back.push({ enter: at, exit, ...(w.detour ? { detour: true as const } : {}) });
    at = exit;
  }
  return back;
}

/**
 * Tisíciny dne cesty zpět nohy `leg`, která vyrazila v `startMilli` a v `atMilli` se otočila domů
 * (`turnedBackWindows` – sníh tam podle `snowLeg`, zpět podle dnů cesty zpět). Noha, která
 * v `atMilli` ještě nevyrazila, 0.
 */
export function turnedBackMilliDays(leg: TravelLeg, startMilli: number, atMilli: number): number {
  const there = travelWindows(startMilli, snowLeg(leg, startMilli));
  const back = turnedBackWindows(cutWindowsAt(there, atMilli), atMilli);
  return (back.at(-1)?.exit ?? atMilli) - atMilli;
}
