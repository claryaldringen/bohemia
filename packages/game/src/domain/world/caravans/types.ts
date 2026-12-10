import type { GridCell } from '../../village/people/world-grid';

// Dálkové karavany kupců (markets.md – Mýto a cesty karavan, Dálkové karavany; plán mostů
// 2026-12-04 – Rozhodnutí plánu 1–6, 21): karavana vjede do světa hraniční branou, jede po
// spojeních stezek kostry uvnitř hranice nejlevnější cestou k jiné bráně a ven. Typy trasy –
// čistá doména bez stavu; svět karavan (krok, úložiště, schránky vsí) je jinde.

/**
 * Co svět ví o mapě se sídlem (ze souhrnu vsí); prázdná mapa nemá nic (null). Mýto vybírají hlídky
 * (docs/design/patrols.md – Rozhodnutí plánu 6) – trasa ho zná jen z paměti kupců (`knownToll`).
 */
export interface CaravanMapFacts {
  /** Čas přejezdu mapy v tisícinách dne (1000 = den – vyšlapaná cesta; Rozhodnutí plánu 2). */
  readonly milliDays: number;
  /** Mají všechny brody stezky na mapě (řeka i potok) stojící most – karavana za povodně projede? */
  readonly fordBridges: boolean;
}

/** Pohled karavany na svět – fakta map se sídly, paměť kupců o mýtech a cena dne cesty. */
export interface CaravanWorldView {
  readonly worldSeed: number;
  /** Fakta mapy se sídlem; prázdná mapa (a mapa za hranicí) null. */
  facts(cell: GridCell): CaravanMapFacts | null;
  /**
   * Mýto mapy, jak ho kupci znají – naposled zaplacené, nebo to, kvůli kterému se otočili (Martin
   * 4. 12. 2026: „Ano“ na „všichni kupci si ho řeknou; změnu pozná až první karavana na místě“);
   * neznámé 0.
   */
  knownToll(cell: GridCell): number;
  /** Cena dne cesty karavany v mincích – jídlo lidí a krmení zvířat (Rozhodnutí plánu 3). */
  readonly dayCoins: number;
  /**
   * Zisk zastávek na mapě v mincích (markets.md – Zisk karavany; Martin 7. 12. 2026: „karavana by
   * měla počítat svoje náklady a zisky“) – co kupci karavan ve vsích mapy s tržním dnem za návštěvu
   * průměrně proměnili ve zboží do nákladu, podle vyúčtování vsí. Chybí – zisk 0 (cesta jen podle
   * nákladů).
   */
  gain?(cell: GridCell): number;
  /**
   * Mapy přepadení, které kupci znají (news.md – Přepadení karavany, bod 4; Martin 8. 12. 2026) –
   * klíče `x,y`; trasa přes ně nevede, kromě mapy, na které karavana stojí (bod plánu). Chybí –
   * žádné.
   */
  readonly avoidCells?: ReadonlySet<string>;
}

/** Odjezd karavany roku – los ze seedu světa (`caravanDepartures`). */
export interface CaravanDeparture {
  /** `caravan:<rok vjezdu>:<i>` – i pro karavanu, která dojede až v dalším roce. */
  readonly key: string;
  /** Den vjezdu (index herního dne, 0 = 1. 1. 500). */
  readonly day: number;
  /** Vstupní brána – index `borderGates`. */
  readonly fromGate: number;
  /** Výstupní brána – jiná než vstupní. */
  readonly toGate: number;
}

/**
 * Kde karavana je: před branou za hranicí (`gate` – ještě nevjela), nebo na spojení stezky kostry
 * (`trail`) – právě vjíždí na mapu `trailPath(spojení)[index]` a jede po spojení dopředu
 * (`forward` – k vyššímu indexu, tj. k uzlu na východě či severu) nebo zpět. Předchozí mapa
 * (odkud přijela) je `index − 1` (dopředu) či `index + 1` (zpět) na témže spojení.
 */
export type CaravanPoint =
  | { readonly kind: 'gate'; readonly gate: number }
  | {
      readonly kind: 'trail';
      readonly block: GridCell;
      readonly dir: 'E' | 'N';
      readonly index: number;
      readonly forward: boolean;
    };

/**
 * Úsek plánu: kus spojení stezky – mapy `trailPath(spojení)` s indexy za `from` (bez něj) až po
 * `to` (včetně) ve směru od `from` k `to`, tedy |to − from| map; nebo cesta za hranicí podél ní ke
 * sousední bráně (`mapsToNext` map, den na mapu – Rozhodnutí plánu 21), jen na začátku a na konci
 * cesty.
 */
export type CaravanLeg =
  | {
      readonly kind: 'trail';
      readonly block: GridCell;
      readonly dir: 'E' | 'N';
      readonly from: number;
      readonly to: number;
    }
  | { readonly kind: 'outside'; readonly fromGate: number; readonly toGate: number };

/** Plán cesty karavany k výstupní bráně (`planCaravanRoute`). */
export interface CaravanPlan {
  readonly legs: readonly CaravanLeg[];
  /** Čas celé cesty v tisícinách dne (mapy uvnitř podle faktů, za hranicí den na mapu). */
  readonly milliDays: number;
  /** Součet mýt na cestě, jak je kupci znají. */
  readonly tollCoins: number;
  /** Cena cesty v mincích = dny × cena dne + mýta (Rozhodnutí plánu 4). */
  readonly cost: number;
  /**
   * Σ zisk zastávek na cestě (`CaravanWorldView.gain`) v mincích – každá mapa nejvýš jednou (vrátí-li
   * se karavana po stejném spojení, tam už nakoupila); chybí – 0. Cesty se porovnávají čistou cenou
   * `cost − gainCoins` (`caravanPlanNet`).
   */
  readonly gainCoins?: number;
}
