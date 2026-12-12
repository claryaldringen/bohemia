import type { PersonRef } from '../domain/village';
import type { LanguageGroup } from '../domain/world';

/** Odkaz na osobu ve vsi: ves a číslo osoby v jejím stavu (tvar z domény – i hosté vsí). */
export type { PersonRef };

/**
 * Rod – záznam hráčova (`player`) nebo NPC (`npc`) rodu. Hráč má nejvýš jeden živý rod;
 * začít znovu = rod skončí (`endedAt`, `endedDay`) a vznikne nový. `lord` = hlava rodu.
 */
export interface House {
  id: string;
  playerId: string | null;
  kind: 'player' | 'npc';
  createdAt: Date;
  endedAt: Date | null;
  endedDay: number | null;
  lord: PersonRef | null;
  /** Naposledy zapsaný senior rodu (seniorate.md – Seniorát); null před prvním zápisem. */
  senior: PersonRef | null;
  /** Den smrti hráčova muže, pro který už bylo nástupnictví rozhodnuto; null – dosud žádné. */
  successionDay: number | null;
  /** Odchod vylosovaného mladšího syna, na jehož volbu hráč čeká; null – nic nečeká. */
  pendingDeparture: PendingDeparture | null;
  /** Herní rok posledního povýšení vesničana (vassalage.md – Povýšení vesničana); null – dosud žádné. */
  lastEnnobleYear: number | null;
  /** Jazyková skupina rodu – z účtu při založení, nemění se (newcomers.md – Jazyková skupina). */
  language: LanguageGroup;
  /**
   * Kdy rod dostal místo na mapě světa (newcomers.md – Odříznutá krajina); null – odříznutý
   * nováček čeká na pána, nikdo ho nevidí. Ochrana nováčka běží od umístění.
   */
  placedAt: Date | null;
  /** Kdy odříznutý nováček poprvé požádal o pána (začátek týdne na odpověď); null – dosud ne. */
  newcomerSince: Date | null;
  /** Herní rok, kdy rod objevil křesťanství (christianity.md – Objev); null – dosud ne, nezmizí. */
  christianityKnownYear: number | null;
  /** Herní den křtu rodu (christianity.md – Křest rodu); null – rod je pohanský. */
  baptizedDay: number | null;
}

/**
 * Drží rod vsi? Rod hráče ano, rod pod NPC (`kind 'npc'` s NPC účtem – hand-over.ts) také;
 * povýšený vesničan (NPC rod bez účtu, `playerId` null) ne. Rod pod NPC = `kind 'npc'`
 * a `holdsVillages`.
 */
export function holdsVillages<T extends Pick<House, 'playerId'>>(
  house: T,
): house is T & { playerId: string } {
  return house.playerId !== null;
}

/**
 * Odchod mladšího syna po pohřbu (seniorate.md – Nástupnictví hráče, bod 4): syn `sonId` ve vsi
 * `villageId`, po smrti otce ve dni `deathDay`; hráč má na volbu směru do dne `deadlineDay`, pak
 * výprava vyrazí sama.
 */
export interface PendingDeparture {
  villageId: string;
  sonId: number;
  deathDay: number;
  deadlineDay: number;
}

/**
 * Jedna vláda hlavy rodu (family-tree.md – Historie hlav rodu): od dne `fromDay` (smrt předchozí
 * hlavy) do dne `toDay` (vlastní smrt; null – vládne dnes). `name` – jméno zemřelé hlavy; null –
 * bez jména, nebo dnešní hlava (jméno se čte živě ze stavu vsi). `lord` – kdo vládl: ves a číslo
 * osoby v den nástupu (stěhování ho nemění – totožnost napříč vsemi dá rodokmen).
 */
export interface HouseLordRecord {
  fromDay: number;
  toDay: number | null;
  name: string | null;
  lord: PersonRef;
}

/** Port repozitáře rodů. */
export interface HouseRepository {
  /** Živý rod hráče, nebo rod pod NPC, který drží NPC účet `playerId` (hand-over.ts); jinak null. */
  activeOf(playerId: string): Promise<House | null>;
  byId(id: string): Promise<House | null>;
  /**
   * Založí rod. Hráč, který už živý rod má, dostane ten existující (souběžná volání dají
   * jediný rod).
   */
  create(input: {
    playerId: string | null;
    kind: House['kind'];
    createdAt: Date;
    /** Jazyk rodu; bez něj čeština. */
    language?: LanguageGroup;
    /** Umístění na mapu světa; bez něj `createdAt`, null – odříznutý nováček (newcomers.md). */
    placedAt?: Date | null;
  }): Promise<House>;
  /** Ukončí rod; true jen když rod byl živý (z více souběžných volání uspěje jedno). */
  end(houseId: string, at: Date, day: number): Promise<boolean>;
  /** Zapíše, nebo (null) vymaže hlavu rodu. Historii hlav nemění (stěhování téže osoby). */
  setLord(houseId: string, lord: PersonRef | null): Promise<void>;
  /** Změní jazyk rodu (jen při volbě před založením vsi – languages.ts). */
  setLanguage(houseId: string, language: LanguageGroup): Promise<void>;
  /** Zapíše, nebo (null) vymaže naposledy hlášeného seniora rodu. */
  setSenior(houseId: string, senior: PersonRef | null): Promise<void>;
  /**
   * Podmíněný zápis nástupnictví hráče po smrti muže `dead` ve dni `deathDay` – jediný příkaz: jen
   * když `successionDay` je null nebo menší než `deathDay`, nebo rovný `deathDay` a hlavou rodu je
   * stále `dead` (otec i syn zemřeli týž den), nastaví `successionDay`, hlavu rodu `lord`
   * a `pendingDeparture` (null – žádný). Když zapíše, téhož okamžiku uzavře v historii hlav
   * otevřenou vládu (`toDay` = `deathDay`, chybějící jméno doplní `deadName`) a otevře novou
   * od `deathDay` s osobou `lord`. Vrací, zda zapsal (ze souběžných volání uspěje jedno, historie se zapíše jednou).
   */
  commitSuccession(
    houseId: string,
    input: {
      deathDay: number;
      /** Zemřelá hlava rodu, o jejímž nástupci se rozhoduje (`House.lord` při čtení). */
      dead: PersonRef;
      lord: PersonRef;
      pendingDeparture: PendingDeparture | null;
      /** Jméno zemřelé hlavy; null – bez jména. */
      deadName: string | null;
    },
  ): Promise<boolean>;
  /** Historie hlav rodu od nejstarší vlády (family-tree.md – Historie hlav rodu). */
  lordHistory(houseId: string): Promise<HouseLordRecord[]>;
  /**
   * Převod historie rodu, který hraje bez ní: zapíše `records`, jen když rod nemá žádný záznam;
   * true jen když zapsal (ze souběžných volání uspěje jedno).
   */
  fillLordHistory(houseId: string, records: readonly HouseLordRecord[]): Promise<boolean>;
  /**
   * Smaže čekající odchod syna `sonId` (podmíněně – jen když je to ten odchod); true jen když
   * smazal (ze souběžných volání uspěje jedno).
   */
  clearPendingDeparture(houseId: string, sonId: number): Promise<boolean>;
  /**
   * Zapíše povýšení ve herním roce `year` (nejvýš jedno za rok): podmíněně – jen když rod letos
   * ještě nepovýšil; true jen když zapsal (ze souběžných volání uspěje jedno).
   */
  claimEnnoble(houseId: string, year: number): Promise<boolean>;
  /**
   * Zapíše objev křesťanství v herním roce `year` (christianity.md – Objev): podmíněně – jen když
   * rod dosud nic neobjevil; true jen když zapsal (ze souběžných volání uspěje jedno).
   */
  markChristianityKnown(houseId: string, year: number): Promise<boolean>;
  /**
   * Zapíše křest rodu v herním dni `day` (christianity.md – Křest rodu): podmíněně – jen když rod
   * křesťanství zná a ještě není pokřtěný; true jen když zapsal.
   */
  markBaptized(houseId: string, day: number): Promise<boolean>;
  /**
   * Živé hráčovy rody umístěné na mapu světa po `since` (ochrana nováčka běží od umístění –
   * upozornění na konec); odříznuté rody ne.
   */
  playerHousesSince(since: Date): Promise<House[]>;
  /**
   * Zapíše první žádost nováčka o pána (podmíněně – jen když ještě žádná nebyla a rod není
   * umístěný); vrací platný začátek týdne (zapsaný, nebo dřívější), null – rod je umístěný.
   */
  markNewcomerSince(houseId: string, at: Date): Promise<Date | null>;
  /**
   * Živé odříznuté rody hráčů – čekající na pána (`newcomerSince`) i ty, které cestu ještě nezvolily
   * (pojistka losu po týdnu od založení – newcomers.md).
   */
  waitingNewcomers(): Promise<House[]>;
  /** Živé rody pod NPC – `kind 'npc'` s NPC účtem (`holdsVillages`, hand-over.ts). */
  npcHoldingHouses(): Promise<House[]>;
}
