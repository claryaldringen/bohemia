// Nákazy a sarančata (disasters.md – Nákazy a sarančata) – vlny přes svět. Rozcestník typů je
// `types/index.ts`.

/**
 * Seed nákaz světa a políčko mapy vsi (Rozhodnutí plánu, bod 2): kopie ve vsi, aby ves spočítala
 * vlny na své mapě sama. Seed nákaz je jen na serveru – klientovi se nikdy neposílá.
 */
export interface ContagionMap {
  seed: number;
  x: number;
  y: number;
}

/**
 * Vlna dobytčího moru (Rozhodnutí plánu, bod 4): vjede do světa v den `start` na políčku `entry`
 * u hranice a šíří se mapu za den do vzdálenosti `radius` map (celé číslo).
 */
export interface CattlePlagueWave {
  start: number;
  entry: { x: number; y: number };
  radius: number;
}

/** Strana hranice, ze které sarančata přiletí. */
export type LocustSide = 'N' | 'E' | 'S' | 'W';

/**
 * Nálet sarančat roku (Rozhodnutí plánu, bod 13): roj přiletí ze strany `side` a čelo vjede do
 * světa v den `start`.
 */
export interface LocustSwarm {
  year: number;
  side: LocustSide;
  start: number;
}

/**
 * Dobytčí mor ve vsi (Rozhodnutí plánu, bod 5): vlna na mapě vsi od `from` do `until` (první den
 * bez zamoření). Chybí – ves vlnu nemá (konec zamoření klíč smaže).
 */
export interface CattlePlagueState {
  /** Den příchodu vlny na mapu (klíč vlny). */
  from: number;
  until: number;
  /** Ohrada → den nákazy (los při příchodu); chybí = ohrada se nenakazí z pastvy. */
  infectDay: Record<number, number>;
  /**
   * Nakažené ohrady: den nákazy a kusy na začátku (krávy podílem, voli po kusech – které uhynou,
   * rozhodne los v den úhynu). Krávy se mění se stádem, když ze stáda ubude nebo přibude jinak než
   * morem (`herd`). Skot bez ohrady má vlastní id (`LOOSE_OXEN_PEN`, `HOMESTEAD_COWS_PEN`).
   */
  sick: { penId: number; since: number; cows: number; oxen: number }[];
  /** Uhynulo za vlnu – pro kroniku. */
  dead: { cows: number; oxen: number };
  /**
   * Krávy stáda vsi po včerejším kroku moru – jiná změna stáda do dalšího kroku změní nakažené
   * krávy ohrad stejným podílem (chybí = ještě nebyl krok).
   */
  herd?: number;
}

/**
 * Odkud mor do vsi přišel (Rozhodnutí plánu, body 7 a 9–11): karavana kupců, výprava na trh (ves
 * hostitele trhu je `market` taky), kovář souseda, hosté, vojsko, výjezd, osadníci, zajatci, nebo
 * vynucený v dev módu.
 */
export type PlagueSource =
  | 'caravan'
  | 'market'
  | 'smith'
  | 'guests'
  | 'army'
  | 'journey'
  | 'settlers'
  | 'captives'
  | 'forced';

/**
 * Mor ve vsi (Rozhodnutí plánu, bod 7): od dne `since`, odkud (`source`, `fromName` – jméno vsi
 * nebo trhu). Chybí – ves mor nemá (konec moru klíč smaže).
 */
export interface PlagueState {
  since: number;
  source: PlagueSource;
  fromName?: string;
  /** Obydlí → den konce nemoci; zdravé obydlí, které už mor prodělalo, je v `done`. */
  sick: Record<number, number>;
  done: number[];
  /** Zemřelo na mor – pro kroniku (`plague-ended`). */
  dead: number;
}

/**
 * Zpráva o moru v cizí vsi do `newsMaps` map (Rozhodnutí plánu, bod 10): ves `villageId` jménem
 * `name`, `cells` map daleko, mor tam od `since`. Vesničané tam nejezdí, správce podle ní zavírá.
 */
export interface PlagueNews {
  villageId: string;
  name: string;
  cells: number;
  since: number;
}

/**
 * Zavřená ves (Rozhodnutí plánu, bod 11): od dne `since`, zavřel ji vojvoda, nebo správce. Zavírají ji
 * hlídky (patrols.md – Rozhodnutí plánu 10; plán 2026-12-05-patrols – Úloha 6): stojí-li na mapě vsi
 * její hlídka s úplným uzavřením, `by` správce, poslal-li hlídku správce.
 */
export interface VillageClosed {
  since: number;
  by: 'lord' | 'steward';
  /**
   * Zavřely ji hlídky (zápis schránky `patrol-closure`) – otevře ji jen jejich odchod. Chybí – zavřel
   * ji správce bez hlídek (`plagueGateStep` před Úlohou 7 – odpočet převezme `stewardGuards`), nebo
   * tlačítko dvorce (převod `withoutButtonClosure` ji otevře).
   */
  patrol?: true;
  /**
   * Zavřel-li ji správce bez hlídek (před Úlohou 7): první den bez hrozby; `plagueGateStep` ho
   * převezme do `StewardGuards.clearSince`.
   */
  clearSince?: number;
}

/**
 * Hlídky správce při moru (patrols.md – Pravidla 10, Rozhodnutí plánu 11; plán 2026-12-05-patrols –
 * Úloha 7): správce je chce (`wanted` – hrozí mor), nebo odvolává (po `PLAGUE.reopenDays` bez
 * hrozby) – ode dne `since`. Hlídky posílá a odvolává úloha světa (`stepStewardGuards`), ves zavře
 * teprve hlídka (`patrol-closure`). Chybí – správce žádné hlídky nemá ani neodvolává.
 */
export interface StewardGuards {
  wanted: boolean;
  since: number;
  /** Chce-li je: první den bez hrozby (zpráva o moru do `newsMaps` map, mor ve vsi). */
  clearSince?: number;
}

/**
 * Sarančata na mapě vsi (Rozhodnutí plánu, body 13 a 14). Chybí – ves sarančata nemá (konec po
 * `maxYears`, vybitím nebo deštivým létem klíč smaže).
 */
export interface LocustState {
  /** Rok prvního náletu na mapě; konec po `maxYears`. */
  firstYear: number;
  /** Den, kdy roj letos sedl (škoda za `eatDays`), nebo null. */
  landedDay: number | null;
  /** Podíl roje (1 – nálet světa, méně – co zbylo z líhní). */
  share: number;
  /**
   * Líhně jara roku `year` (od 1. 5.): potřeba a hotová práce vybíjení (člověkodny) a po konci
   * okna (1. 7.) podíl roje, který zbyl nevybitý (`left` – škoda a sednutí v červenci × `left`).
   */
  hatch?: { year: number; need: number; done: number; left?: number };
}
