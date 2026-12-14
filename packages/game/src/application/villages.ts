import type { VillageHolds } from './village-holds';
import type {
  ContagionMap,
  MerchantStop,
  VillageDigest,
  VillageState,
  VillageYearRow,
} from '../domain/village';
import type { VillageInbox } from './inbox';
import type { NearbyRefresh } from './nearby';
import type { RaidNotices } from './raid-notices';
import type { DiscoveryYears } from '../domain/world/discoveries';
import type { MacroSpare } from '../domain/vassalage/macro';

/** Uložená ves – stav simulace s verzí pro optimistické zamykání. */
export interface VillageRecord {
  /** Id vsi – sídlo (mapa) může mít víc vsí (migration.md – Víc vsí jednoho hráče). */
  id: string;
  /** Sídlo, na jehož krajině ves stojí. */
  settlementId: string;
  name: string;
  state: VillageState;
  /** Roste o 1 s každým uložením. */
  version: number;
}

/** Dvojice vsí na jedné mapě – host (sídlo mapy) a druhá ves (village-conquest.md). */
export interface VillageMapRecords {
  host: VillageRecord;
  guest: VillageRecord;
}

/** Zápis jedné vsi dvojice: nový stav, verze, na které stojí, a řádky deníku za dokončené roky. */
export interface MapWrite {
  state: VillageState;
  expectedVersion: number;
  yearRows?: readonly VillageYearRow[];
}

/**
 * Co se o vsi dá zjistit bez načtení stavu: id, sídlo, jméno, verze a do kterého dne je
 * dopočítaná (`state.lastDay`) a jestli spí – dotazování na ves podle toho pozná, že se nic nezměnilo.
 */
export interface VillageStamp {
  id: string;
  settlementId: string;
  name: string;
  version: number;
  lastDay: number;
  /**
   * Ves spí – vymřela, nebo ji lidé opustili (`extinctDay` / `abandonedDay`): dál se nedopočítává
   * a worker ji přeskakuje. Pravidlo jako `isVillageExtinct` / `isVillageAbandoned`.
   */
  asleep: boolean;
}

/**
 * Ves jen se souhrnem (`VillageDigest`), bez stavu – ostatní vsi hráče pro přepínač vsí a konec
 * hry (`dynastyForVillage`). Souhrn je odvozený ze stavu uložené verze `version`.
 */
export interface VillageDigestRecord {
  id: string;
  settlementId: string;
  name: string;
  version: number;
  digest: VillageDigest;
}

/** Ves v pohledu rodu – celá (se stavem), nebo jen souhrn. */
export type DynastyVillage = VillageRecord | VillageDigestRecord;

/** Ves v pohledu rodu je celá (se stavem). */
export function isFullVillage(village: DynastyVillage): village is VillageRecord {
  return 'state' in village;
}

/**
 * Port: úložiště vsí. Sídlo (mapa) má nejvýš jednu ves – jedna ves, jedna mapa (Martin 1. 11.
 * 2026); ves má vlastní id.
 */
export interface VillageRepository {
  find(villageId: string): Promise<VillageRecord | null>;
  /** Ves sídla – nejvýš jedna (prázdný seznam = sídlo bez vsi). */
  listBySettlement(settlementId: string): Promise<VillageRecord[]>;
  /**
   * Atomicky založí ves sídla (verze 1); když už sídlo ves má, vrátí null a nic nezmění (jedna
   * ves, jedna mapa – i souběžná založení první zemnice).
   */
  create(settlementId: string, name: string, state: VillageState): Promise<VillageRecord | null>;
  /**
   * Ves s klíčem založení `origin` (`VillageState.origin` – schránka odchodu syna) v kterémkoli
   * sídle; žádná – null.
   */
  findByOrigin(origin: string): Promise<VillageRecord | null>;
  /**
   * Atomicky založí ves sídla se stavem nesoucím klíč `state.origin` (povinný): když ves s tímto
   * klíčem už existuje, vrátí ji a nic nezaloží (opakované i souběžné vybavení schránky se seřadí
   * na zámku řádku sídla). Neznámé sídlo, nebo sídlo, které už jinou ves má – null.
   */
  addOnce(settlementId: string, name: string, state: VillageState): Promise<VillageRecord | null>;
  /**
   * Uloží nový stav, jen když je uložená verze `expectedVersion` (jinak ji mezitím změnil
   * jiný požadavek) – pak vrátí null a nic nezmění. Vrácený záznam nese předaný stav (ne kopii
   * z úložiště) s novou verzí. `yearRows` = řádky deníku vsí za roky dokončené při dopočtu –
   * zapíšou se v témže uložení (jedna ves a rok = jeden řádek, opakovaný zápis ho přepíše).
   * Stav se sdílenou mapou (`state.mapShare`) odmítne výjimkou – ukládá se jen přes `saveMap`.
   */
  save(
    villageId: string,
    state: VillageState,
    expectedVersion: number,
    yearRows?: readonly VillageYearRow[],
  ): Promise<VillageRecord | null>;
  /**
   * Dvojice vsí na jedné mapě z kterékoli z nich; null = ves nemá druhou ves na mapě (nebo druhé
   * sídlo ještě ves nemá).
   */
  findMap(villageId: string): Promise<VillageMapRecords | null>;
  /**
   * Zapíše obě vsi dvojice v jedné transakci s kontrolou verze každé (jako `save`); verze jedné
   * nesedí → null a nic se nezapíše. Jediný způsob, jak uložit ves se sdílenou mapou (`save` ji
   * odmítne výjimkou).
   */
  saveMap(
    host: MapWrite & { id: string },
    guest: MapWrite & { id: string },
  ): Promise<VillageMapRecords | null>;
  /**
   * Herní den držitele sídla `settlementId` (den dvojice = nejmenší z dnů obou pánů). Chybí (testy
   * jádra, kalibrace) – platí den volajícího.
   */
  readonly ownerTodayOf?: (settlementId: string) => Promise<number>;
  /**
   * Držitel druhého aktivního sídla na téže mapě pro každé ze sídel `settlementIds` (sídlo bez
   * druhého sídla v mapě chybí). Worker podle něj dopočte dvojici pod zámky obou pánů; chybí port
   * (testy jádra, kalibrace) – nikdo druhý se nezamyká. Mimo `stampsOf`, aby jeho levný dotaz
   * (kontrola verze v paměti vsí) zůstal jeden.
   */
  readonly mapPartnerOwnersOf?: (
    settlementIds: readonly string[],
  ) => Promise<ReadonlyMap<string, string>>;
  /** Přejmenuje ves (stav ani verzi nemění); false = ves neexistuje. */
  rename(villageId: string, name: string): Promise<boolean>;
  /** Otisky všech vsí sídel `settlementIds` v pořadí založení – bez načtení stavu (levný dotaz). */
  stampsOf(settlementIds: readonly string[]): Promise<VillageStamp[]>;
  /**
   * Otisky vsí `villageIds` – bez načtení stavu (levný dotaz). Neznámá ves ve výsledku chybí,
   * pořadí výsledku nehraje roli. Smyčka tažení podle verze pozná, že ves v paměti je aktuální.
   */
  stampsOfVillages(villageIds: readonly string[]): Promise<VillageStamp[]>;
  /**
   * Ty z vsí `villageIds`, jejichž sídlo je v archivu (Začít znovu – `restartGame`): záznam vsi
   * zůstal, ale dál se nedopočítá. Výjezd bere takovou domovskou ves jako zaniklou.
   */
  archivedOf(villageIds: readonly string[]): Promise<string[]>;
  /**
   * Souhrny vsí `villageIds` bez stavu (levný dotaz – souhrn ukládá každé uložení vsi). Ves, která
   * souhrn současné verze nemá (uložená před ním, `isCurrentDigest`), ve výsledku chybí – volající
   * ji načte celou. Pořadí výsledku nehraje roli.
   */
  digestsOf(villageIds: readonly string[]): Promise<VillageDigestRecord[]>;
  /**
   * Seed počasí kraje – mapy (sídla), na které ves stojí (disasters.md – Kraj a ochrana nové vsi);
   * neznámé sídlo nebo úložiště bez počasí (testy, kalibrace) → null. Klientovi se nikdy neposílá.
   */
  weatherSeedOf(settlementId: string): Promise<number | null>;
  /**
   * Zastávky dálkových stezek mapy (sídla), na které ves stojí (markets.md – Rozhodnutí plánu 4,
   * bod 5): `settlementMerchantStops` z uloženého výřezu sídla, mapa bez stezky → []; neznámé sídlo →
   * null. Ptá se jen ves, která je ještě nemá (`updateVillage`). Chybí (testy jádra, kalibrace) –
   * zastávky se nezjišťují. Nesou seed stezky, klientovi se nikdy neposílají.
   */
  readonly merchantStopsOf?: (settlementId: string) => Promise<readonly MerchantStop[] | null>;
  /**
   * Co sídlo ví o novinkách (news.md – Objevy z ciziny; plán zpráv – Úloha 3): sídlo s políčkem
   * světa → `'in-world'` (ves zná novinky jen ze zpráv – přinesou je lidé), odříznutý nováček
   * (sídlo bez políčka) roky ciziny (`discoveryYearsAt` bez políčka); neznámé sídlo → null. Ptá se
   * ves ještě nepřevedená na zprávy (`updateVillage`) a založení vsi. Chybí (testy jádra,
   * kalibrace) – ves zná novinky od prostředního roku (`DISCOVERY_YEARS`).
   */
  readonly discoveriesOf?: (settlementId: string) => Promise<DiscoveryYears | 'in-world' | null>;
  /**
   * Den prvního kroku světa dálkových karavan (`caravan_world.started_day` – plán mostů, Rozhodnutí
   * plánu 11); svět karavan ještě nejede → null. Ptá se ves se zastávkami stezky, která kupce ještě
   * nemá ze schránky (`updateVillage` – převod `merchant-caravans`). Chybí (testy jádra, kalibrace) –
   * kupci dál podle jízdního řádu.
   */
  readonly caravanStartDay?: () => Promise<number | null>;
  /**
   * Seed nákaz světa a políčko mapy (sídla), na které ves stojí (plán 2026-12-04-plagues.md –
   * Rozhodnutí plánu, bod 2): `contagionMapAt` ze seedu světa a políčka sídla; odříznutý nováček
   * (sídlo bez políčka) a neznámé sídlo → null. Ptá se každé načtení vsi jednou (`updateVillage` –
   * převod `contagion`, ves se řídí mapou) a založení vsi. Chybí (testy jádra, kalibrace) – ves
   * nákazy nemá. Nese seed nákaz, klientovi se nikdy neposílá.
   */
  readonly contagionOf?: (settlementId: string) => Promise<ContagionMap | null>;
  /**
   * Schránka vsí (inbox.ts) – patří k úložišti vsí, protože zápis do ní zvedá verzi vsi a dopočet
   * (`updateVillage`) z ní musí číst vždy; každý dopočet přes úložiště ji tak má.
   */
  readonly inbox: VillageInbox;
  /**
   * Bariéra ves × tažení (village-holds.ts) – dopočet (`updateVillage`) se ptá, do kterého dne smí
   * ves počítat, když u ní stojí tažení. Chybí (testy, kalibrace) – žádná tažení, žádná mez.
   */
  readonly holds?: VillageHolds;
  /**
   * Okolí vsi v pevné dny (nearby.ts) – dopočet (`updateVillage`) před dopočtem přes den obnovy
   * zapíše do schránky snímek vsí na sousedních mapách. Chybí (testy jádra, kalibrace) – okolí se
   * nezapisuje.
   */
  readonly nearby?: NearbyRefresh;
  /**
   * Upozornění o přepadení karavany (raid-notices.ts – news.md, Co hráč vidí) – dopočet
   * (`updateVillage`) zapíše držiteli vsi trvalé upozornění, když ves poprvé uslyší o přepadení.
   * Chybí (testy jádra, kalibrace) – upozornění se nepíší.
   */
  readonly raidNotices?: RaidNotices;
}

/**
 * Port: přestávka v dlouhém dopočtu vsi. Use-case se po každém odsimulovaném dni zeptá (`day` =
 * index toho dne; u přestávek mimo dny, např. při přestavbě sítě cest, chybí) – slib = počkat
 * (server mezi tím obslouží jiné požadavky, běží v jednom vlákně), null = hned dál. Výsledek
 * dopočtu na přestávkách nezávisí.
 */
export type Pause = (day?: number) => Promise<void> | null;

/** Průběh dopočtu vsí rodu – dopočítané dny všech vsí dohromady z dnů, které jim chyběly. */
export interface ComputeProgress {
  doneDays: number;
  totalDays: number;
}

/**
 * Port: hlášení průběhu dlouhého dopočtu vsí (přeskok času – accounts.md, Vývojový režim). Jen
 * čte – výsledek dopočtu na hlášení nezávisí.
 */
export type ProgressReport = (progress: ComputeProgress) => void;

/** Výsledek herní akce nad vsí – ves po akci, nebo důvod odmítnutí česky pro hráče. */
export type VillageResult = { ok: true; village: VillageRecord } | { ok: false; reason: string };

/** Zásoby vsi na konci roku z deníku vsí (`VillageYearRow.stock`). */
export interface VillageYearStock {
  villageId: string;
  year: number;
  stock: MacroSpare;
}

/**
 * Port: čtení deníku vsí (tabulka `village_year`, zapisuje ho `VillageRepository.save`) – zásoby
 * vsí na konci roků pro roční přírůstek v záložce Doména (vassalage.md – Přehled domény).
 */
export interface VillageYearLog {
  /**
   * Zásoby vsí `villageIds` na konci roků `fromYear` až `toYear` (včetně). Rok bez řádku nebo
   * řádek zapsaný před ukládáním zásob ve výsledku chybí; pořadí není dané.
   */
  stocksOf(
    villageIds: readonly string[],
    fromYear: number,
    toYear: number,
  ): Promise<VillageYearStock[]>;
}
