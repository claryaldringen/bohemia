import type { Landscape } from '../domain/landscape';
import type { CaravanLedgerEntry, TradeGoods } from '../domain/village';
import type { GridCell } from '../domain/village/people/world-grid';
import type { CaravanPlan, CaravanPoint, Tiding } from '../domain/world';
import type { CaravanRaidTrace } from './caravan-raids';

// Svět dálkových karavan kupců (markets.md – Mýto a cesty karavan, Dálkové karavany; plán mostů
// 2026-12-04 – Úloha 5): karavany na cestě, paměť kupců o mýtech a fakta map se sídly. Krok světa
// (`stepCaravans`) je čte a ukládá přes port `CaravanRepository`.

/** Karavana na cestě světem (`merchant_caravan`). */
export interface MerchantCaravan {
  /** `caravan:<rok vjezdu>:<i>` (Rozhodnutí plánu 1) – klíč návštěvníka trhu, i po Novém roce. */
  key: string;
  /** Vstupní brána – index `borderGates`. */
  fromGate: number;
  /** Výstupní brána – index `borderGates`. */
  toGate: number;
  /** Plán cesty od posledního rozhodnutí (vjezd, otočení, objížďka brodu). */
  plan: CaravanPlan;
  /** Úsek plánu, na kterém je `at`. */
  leg: number;
  /**
   * Kam karavana vjíždí: mapa spojení (`trail`), nebo brána, od které jede za hranicí (`gate` –
   * úsek `outside` plánu).
   */
  at: CaravanPoint;
  /** Kdy na `at` vjede – herní den × 1000 + tisíciny dne. */
  milliDay: number;
  /** Den, kdy opadne voda u brodu, na který karavana čeká (Rozhodnutí plánu 6). */
  waitUntil?: number;
  /**
   * Právě se otočila a vjíždí zpět na mapu, kterou před chvílí projela – mýto, brod ani zastávku
   * na ní znovu neřeší (návrh Clauda).
   */
  reentry?: boolean;
  /**
   * Karavana nese mor do tohoto dne (bez něj – plán nákaz 2026-12-04, Rozhodnutí plánu 3 a 9):
   * nakažená při vjezdu v roce vlny moru (`isPlagueCaravan`), nebo od vsi s morem, kde udělala tržní
   * den – vždy na `PLAGUE.carryDays` dní. Chybí – nikdy mor nenesla.
   */
  plagueUntil?: number;
  /**
   * Mince v ruce karavany (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 4–7; markets.md –
   * Kupecká karavana, body 3 a 4): při vjezdu `caravanPurse()`, ubývá díly zastávek (zavázané
   * v `handed`) a mýtem, přibývá vyúčtováním (`settleHanded`). Měšec = ruka + zavázané díly
   * (`wholePurse`) – mýto z něj platí i mincemi u kupců, pak je ruka záporná (dluh, který splatí
   * vyúčtování; oprava 7. 12. 2026). Chybí – karavana vjela před měšcem, první krok ji doplní
   * (`withPurse`).
   */
  purse?: number;
  /**
   * Náklad karavany v ruce – zboží seznamu, které kupci ve vsích naložili, a vrácený náklad
   * (z vyúčtování); na mapě s tržním dnem ho karavana předá vsím k prodeji (`splitCargo`). Chybí =
   * prázdný.
   */
  cargo?: TradeGoods;
  /**
   * Nákupní ceny nákladu v mincích za kg či kus (Úloha 3b – průměr dosavadní ceny a zaplaceného
   * za naložené, `settleHanded`); kupec ve vsi nabídne jen dráž. Chybí = žádné (cena 0).
   */
  costs?: TradeGoods;
  /**
   * Díly předané vsím, které ještě nevyúčtovaly – mez útraty kupců ve vsi; mince jsou dál v měšci
   * karavany (zavázané – díly dalších zastávek z nich nejsou, mýto z nich zaplatit smí).
   */
  handed?: CaravanHanded[];
  /**
   * Den posledního použitého vyúčtování podle vsi (návrh Clauda – Review Focus 1): zápis téhož nebo
   * staršího dne už díl nepokryje, ani když ves nový díl zpracuje pozdě. Chybí = žádné.
   */
  settled?: Record<string, number>;
  /**
   * Zdržení bojem, která krok světa už započetl (`CaravanHold.id` – přepadení karavany skupinou
   * výpravy, plán 2026-12-06-groups – Úloha B14): vjezd na další mapu se posunul o dobu boje.
   * Chybí = žádné.
   */
  holds?: string[];
  /**
   * Zprávy, které kupci nesou (news.md – Pravidla, Objevy z ciziny; plán zpráv 2026-12-08 – Úloha 2):
   * při vjezdu novinky ciziny roku vjezdu (`abroadTidings`), na zastávkách přibývají zprávy vsí
   * (`caravanAtStop`). Chybí – karavana vjela před zprávami, první krok ji doplní
   * (`withCaravanTidings`).
   */
  tidings?: Tiding[];
}

/**
 * Díl zastávky předaný vsi zápisem `merchants-arrive` (`CaravanHandout` – plán kupecké ekonomiky
 * 2026-12-06, Rozhodnutí plánu 5 a 10): ves, den zápisu, mince, náklad a díl nosnosti (Úloha 3b) –
 * náklad i díl nosnosti nosnost karavany drží, dokud ves nevyúčtuje (`freeLoadKg`).
 */
export interface CaravanHanded {
  villageId: string;
  day: number;
  coins: number;
  cargo?: TradeGoods;
  /** Díl nosnosti v kg; chybí – díl z doby před nosností. */
  capacityKg?: number;
}

/** Ves sídla pro karavany – živá či spící a fakta stezky ze souhrnu. */
export interface CaravanMapVillage {
  readonly id: string;
  /** Ves spí – vymřela, nebo ji lidé opustili (`VillageStamp.asleep`). */
  readonly asleep: boolean;
  /**
   * `VillageDigest.caravanFacts` souhrnu uložené verze; ves bez stezky kostry nebo se souhrnem
   * uloženým dřív (bez pole, starší verze) null. `trailM` chybí u souhrnu uloženého před 5. 12. 2026.
   */
  readonly caravanFacts: {
    readonly milliDays: number;
    readonly fordBridges: boolean;
    readonly trailM?: number;
  } | null;
  /**
   * Ve vsi je mor (`VillageDigest.plague` souhrnu uložené verze – plán nákaz, Rozhodnutí plánu 9).
   * Chybí – bez moru.
   */
  readonly plague?: boolean;
  /**
   * Vyúčtování kupců karavan, kteří z trhu vsi odjeli (`VillageDigest.caravanLedger` souhrnu uložené
   * verze – plán kupecké ekonomiky 2026-12-06, Rozhodnutí plánu 12). Chybí – žádné.
   */
  readonly ledger?: readonly CaravanLedgerEntry[];
  /**
   * Zprávy, které ves zná (`VillageDigest.tidings` souhrnu uložené verze – plán zpráv 2026-12-08,
   * Úloha 2); karavana na zastávce vezme ty se dnem poznání do dne zastávky. Chybí – žádné.
   */
  readonly tidings?: readonly Tiding[];
}

/** Aktivní sídlo na mapě světa – co svět karavan ví o mapě se sídlem. */
export interface CaravanMapRow {
  readonly cell: GridCell;
  readonly settlementId: string;
  /** Seed počasí kraje mapy (`settlement.weather_seed`); null – sídlo bez počasí (povodeň není). */
  readonly weatherSeed: number | null;
  /** Vsi sídla v pořadí založení – nejstarší první. */
  readonly villages: readonly CaravanMapVillage[];
}

/** Stav světa karavan (`caravan_world`). */
export interface CaravanWorldRow {
  /** Den, do kterého je svět karavan spočtený (včetně). */
  readonly day: number;
  /** Den prvního kroku – od něj dostávají vsi kupce ze schránky (Rozhodnutí plánu 11). */
  readonly startedDay: number;
}

/** Zápis kroku světa karavan (`CaravanRepository.saveDay`). */
export interface CaravanDaySave {
  /**
   * Den světa karavan při načtení (`world().day`; první krok null). V úložišti jiný = krok mezitím
   * uložil někdo jiný (souběh) – nic se nezapíše.
   */
  readonly fromDay: number | null;
  /** Nový den světa – spočtený včetně. */
  readonly day: number;
  readonly startedDay: number;
  /** Karavany, které jsou dál na cestě (celé – nahradí uložené). */
  readonly caravans: readonly MerchantCaravan[];
  /** Klíče karavan, které svět opustily (smazat). */
  readonly gone: readonly string[];
  /** Změněná mýta, jak je kupci znají – klíč `x,y`; 0 = zapomenout (mapa zdarma). */
  readonly tolls: ReadonlyMap<string, number>;
  /**
   * Změněná paměť kupců o moru ve vsích – id vsi → den, kdy ho karavana ve vsi poznala; null =
   * zapomenout (karavana tam mor už nenašla).
   */
  readonly plague: ReadonlyMap<string, number | null>;
  /**
   * Nové a změněné stopy přepadení (news.md – Přepadení karavany; plán zpráv – Úloha 4) – nahradí
   * uložené podle klíče; stopy starší než `TIDINGS.raidDays` od dne kroku úložiště smaže. Chybí –
   * žádné.
   */
  readonly raids?: readonly CaravanRaidTrace[];
}

/**
 * Port: úložiště světa karavan (`merchant_caravan`, `caravan_world`, `caravan_toll`,
 * `caravan_plague`, `caravan_raid`) a fakta map
 * se sídly (`settlement` ⋈ `village`).
 */
export interface CaravanRepository {
  /** Stav světa karavan; před prvním krokem null. */
  world(): Promise<CaravanWorldRow | null>;
  /** Karavany na cestě, seřazené podle klíče. */
  active(): Promise<MerchantCaravan[]>;
  /**
   * Mýta, jak je kupci znají (Martin 4. 12. 2026: „Ano“ na „všichni kupci si ho řeknou“) – klíč
   * `x,y` → mince; mapa bez záznamu 0.
   */
  knownTolls(): Promise<Map<string, number>>;
  /**
   * Vsi, o jejichž moru kupci vědí (plán nákaz, Rozhodnutí plánu 9 – vzor paměti mýt): id vsi → den,
   * kdy ho karavana poznala. Ves bez záznamu – o moru nevědí.
   */
  knownPlague(): Promise<Map<string, number>>;
  /** Aktivní sídla na mapě světa (s políčkem) a jejich vsi v pořadí založení. */
  maps(): Promise<CaravanMapRow[]>;
  /**
   * Řádky jako `maps()`, jen aktivní sídla na mapách `cells` – fakta map cesty výpravy
   * (`routeCrossings`; travel.md – Pravidla 1). Bez map prázdné.
   */
  mapsOn(cells: readonly GridCell[]): Promise<CaravanMapRow[]>;
  /**
   * Uloží krok v jedné transakci – den světa, karavany, odjeté, mýta a paměť moru; řádek `caravan_world` je po
   * dobu zápisu zamčený. false = den v úložišti není `fromDay` (krok uložil souběžně někdo jiný)
   * a nic se nezapsalo.
   */
  saveDay(save: CaravanDaySave): Promise<boolean>;
  /**
   * Stopy přepadení ze dne `fromDay` a pozdějších (news.md – Přepadení karavany, body 1 a 2),
   * seřazené podle klíče.
   */
  raids(fromDay: number): Promise<CaravanRaidTrace[]>;
}

/**
 * Krajina mapy pro brody stezky přes potok (Martin 4. 12. 2026 – za povodně zavřené všechny brody
 * karavany; plán mostů – Martin 22.): sídlo (`settlementId`) – krajina z uloženého seedu a výřezu,
 * prázdná mapa – krajina políčka světa (`emptyCellTerrain`). Svět karavan se ptá jen na mapu na
 * trase v den stojící vody a výsledek si pamatuje. null – mapa nejde zjistit (brod přes potok není).
 */
export type CellLandscapeLookup = (
  cell: GridCell,
  settlementId: string | null,
) => Promise<Landscape | null>;
