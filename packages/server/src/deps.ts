import { randomInt, randomUUID } from 'node:crypto';
import {
  createLockPool,
  createPlayerLock,
  createActivityRepository,
  createDomainFoodRepository,
  createRefugeRepository,
  createShipmentRepository,
  createDialogRepository,
  createDisputeRepository,
  createPrisonerRepository,
  createPassageRepository,
  createLoanRepository,
  createStewardshipRepository,
  createEscheatRepository,
  createWarRepository,
  createJourneyRepository,
  createPatrolRepository,
  createCaravanRepository,
  createTravelRepository,
  createKnowledgeRepository,
  createWorldReportRepository,
  createSuccessionCreditRepository,
  createNegotiationRepository,
  createVassalageRepository,
  createAccountLanguages,
  createHouseRepository,
  createHandOverRepository,
  createInviteRepository,
  createNoticeRepository,
  createWorldDirectory,
  createSettlementRepository,
  createTimeOffsetRepository,
  createVillageRepository,
  createVillageYearLog,
  createWorldQueue,
  type Database,
  type PlayerLockOptions,
} from '@bohemia/db';
import {
  adoptionJourneyStart,
  cedeVillages,
  checkCede,
  houseAtWarOn,
  journeysBindingPassages,
  type CedeHooks,
  type GridCell,
  type LanguageGroup,
  type FightDeliveryDeps,
  type MessengerDeps,
  type WarDeps,
  type WorldClock,
} from '@bohemia/game';
import type {
  ActivityRepository,
  DomainFoodRepository,
  RefugeRepository,
  ShipmentRepository,
  DialogRepository,
  DisputeRepository,
  PrisonerRepository,
  PassageRepository,
  LoanRepository,
  StewardshipRepository,
  EscheatRepository,
  WarRepository,
  JourneyRepository,
  PatrolRepository,
  CaravanRepository,
  TravelRepository,
  KnowledgeRepository,
  WorldReportRepository,
  DynastyDeps,
  SuccessionCreditRepository,
  NegotiationRepository,
  VassalageRepository,
  LandscapeSource,
  Pause,
  PlayerLock,
  HouseRepository,
  HouseHandOverRepository,
  InviteRepository,
  NoticeRepository,
  RandomSource,
  WorldDirectory,
  SettlementRepository,
  VillageRepository,
  VillageYearLog,
  WorldQueue,
} from '@bohemia/game';
import { cachedVillages } from './village-cache';
import { createCampaignCells } from './campaign-cells';
import { ownerTodayOf } from './owner-today';
import { currentWorld, worldSeed } from './world';

/**
 * Kolik krajin sídel držet v paměti webu. Krajina sama má ≈ 0,1 MB, s vrstvou překážek 1,8–2,0 MB
 * (změřeno 16. 12. 2026, `scripts/measure-landscape-disk.ts`); k tomu odvozené mezipaměti vsí
 * podle objektu krajiny (cesty, chůze, správce), které s krajinou žijí. Krajina, která z paměti
 * vypadne, se načte z disku (`landscape-disk.ts`) za 3–10 ms místo 0,5–1,5 s generování.
 */
export const LANDSCAPE_CACHE_SIZE = 32;
/** Horní mez paměti krajin webu podle bajtů typovaných polí krajiny a vrstvy překážek (MB). */
export const LANDSCAPE_CACHE_MB = 64;

/** Kryptografická náhoda z [0, 1) pro pozvánkové kódy (26 náhodných bitů na znak stačí na 31 znaků abecedy). */
export function cryptoRandom(): RandomSource {
  return { random: () => randomInt(0, 2 ** 26) / 2 ** 26 };
}

/** Kryptografické seedy pro nová sídla a vsi. */
export function seeds(): { nextSeed: () => number } {
  return { nextSeed: () => randomInt(0, 2 ** 31) };
}

/**
 * Spojení v poolu zámků hráčů (plán workeru – Souběh web × worker): web drží zámek po dobu dotazu
 * nebo akce hráče (jeden na hráče – fronta v procesu), worker jednu dávku jedné vsi.
 */
export const WEB_LOCK_POOL_SIZE = 20;
export const WORKER_LOCK_POOL_SIZE = 2;
/**
 * Nejdéle čeká web na zámek hráče v DB (ms) – drží ho nejvýš jedna dávka workeru; zaseknutý nebo
 * pozastavený worker tak požadavek hráče nezablokuje natrvalo (chyba „zkus znovu“).
 */
export const WEB_LOCK_WAIT_MS = 45_000;

/** Zámek hráče v Postgresu s vlastním malým poolem spojení; `close` pool zavře (konec procesu). */
export function createPlayerLocks(
  url: string,
  max: number,
  options: PlayerLockOptions = {},
): { locks: PlayerLock; close: () => Promise<void> } {
  const pool = createLockPool(url, max);
  return { locks: createPlayerLock(pool, options), close: () => pool.end() };
}

/** Závislosti use-casů nad vsemi hráče: sídla, vsi, mezipaměť krajin, přestávky, seedy a zámek. */
export interface GameDeps {
  settlements: SettlementRepository;
  houses: HouseRepository;
  /** Předání rodu NPC účtu při Začít znovu (`docs/code/world.md` – Rod pod NPC). */
  handOver: HouseHandOverRepository;
  /** Upozornění mezi hráči (doručují se dotazováním – `docs/code/world.md`). */
  notices: NoticeRepository;
  /** Pozvánkové kódy (vydání, rezervace při registraci – `docs/code/world.md`). */
  invites: InviteRepository;
  /** Vazalství mezi rody (pozvaný je vazal pozvatele – `docs/code/world.md`). */
  vassalages: VassalageRepository;
  /** Jednání mezi rody, blokování a pauza po odmítnutí (`docs/code/world.md`). */
  negotiations: NegotiationRepository;
  /** Aktivní dny hráčů (datum v Europe/Prague). */
  activity: ActivityRepository;
  /** Kredity nástupnictví bez losu za pozvané. */
  successionCredits: SuccessionCreditRepository;
  /** Zásilky mezi vsemi hráčů na cestě (`docs/code/vassalage.md`). */
  shipments: ShipmentRepository;
  /** Kola jídla domény – rozhodnutí vsí na rok (`docs/code/vassalage.md`). */
  domainFood: DomainFoodRepository;
  /** Vsi na útěku – úloha světa návratu uprchlíků (`docs/code/war.md` – Varování: návrat). */
  refugees: RefugeRepository;
  /** Dialogy hráče – roční Odvody (`docs/code/vassalage.md`). */
  dialogs: DialogRepository;
  /** Půjčky mezi rody – splátky v Odvodech (`docs/code/vassalage.md`). */
  loans: LoanRepository;
  /** Správy cizích vsí (`docs/code/vassalage.md`). */
  stewardships: StewardshipRepository;
  /** Odúmrti vymřelých rodů (`docs/code/vassalage.md` – Odúmrť). */
  escheats: EscheatRepository;
  /** Spory a rozsudky pána (`docs/code/vassalage.md` – Spory a rozsudek). */
  disputes: DisputeRepository;
  /** Rozhodnutí o zajatcích (`docs/code/war.md` – Zajetí a výkupné). */
  prisoners: PrisonerRepository;
  /** Ohlášené průchody (`docs/code/war.md` – Průchod, svolání, ochrana). */
  passages: PassageRepository;
  /** Války mezi rody a ochrana nováčka (`docs/code/war.md`). */
  wars: WarRepository;
  /** Tažení (vyslání z panelu Vojsko – `docs/code/war.md`). */
  /** Výjezdy vojvody (`docs/code/journey.md`). */
  journeys: JourneyRepository;
  /** Registr hlídek výprav (`docs/code/journey.md` – Hlídky). */
  patrols: PatrolRepository;
  /** Svět dálkových karavan kupců (`docs/code/village-trade.md` – Karavany kupců – svět). */
  caravans: CaravanRepository;
  /** Registr cest – nohy cest mezi vsemi pro scénu (`docs/code/world.md` – Tempo cest). */
  travel: TravelRepository;
  /** Znalost rodu – co muži při výjezdech viděli (`docs/code/journey.md` – Znalost rodu). */
  knowledge: KnowledgeRepository;
  /** Zprávy rodu o mapách světa (`docs/code/world.md` – Popis světa). */
  worldReports: WorldReportRepository;
  /**
   * Je rod hráče ve válce s rodem, kterému patří mapa na políčku (`houseAtWarOn`)? Jen pro pohled –
   * výprava smí na mapu rodu ve válce (`docs/code/journey.md` – Útok a boj skupin).
   */
  atWar: (playerId: string, cell: GridCell) => Promise<boolean>;
  /** Konec rodu přes `endHouse` (odúmrť) – dopočet rodu ho použije při konci hry. */
  ending: NonNullable<DynastyDeps['ending']>;
  /** Postoupení vsí v míru (`docs/code/war.md` – Mírové jednání). */
  cede: CedeHooks;
  /** Kryptografická náhoda pro kódy pozvánek. */
  random: RandomSource;
  /** Adresář rodů – veřejný rodokmen cizích rodů (`housesNear`). */
  worldDirectory: WorldDirectory;
  /** Skutečný čas (založení a konec rodu). */
  now: () => Date;
  /** Jazyk účtu hráče – rod ho dostane při založení (`enterGame`). */
  accountLanguage: (playerId: string) => Promise<LanguageGroup>;
  villages: VillageRepository;
  /** Deník vsí – zásoby na konci roků (roční přírůstek v záložce Doména). */
  villageYears: VillageYearLog;
  landscapes: LandscapeSource;
  pause: Pause;
  seeds: { nextSeed: () => number };
  /** Seed světa – krajina každého políčka mřížky se z něj odvozuje. */
  worldSeed: number;
  locks: PlayerLock;
  /** Fronta vsí pozadu – používá worker (`advanceWorldStep`), web ji nepotřebuje. */
  queue: WorldQueue;
  /**
   * Posel pošty jako skutečný člověk na mapě (`deliverVillageMail` – groups.md, bod 27): výprava
   * vsi s poslem. Chybí (ruční skládání v testech) – dotazy jdou po dnech cesty.
   */
  messengers?: MessengerDeps;
}

/**
 * Úložiště vsí s mezipamětí dotazů a `ownerTodayOf` (den dvojice vsí na mapě = nejmenší z dnů obou
 * pánů, plán dobytí vsi, rozhodnutí 7). Společné pro `createGameDeps` (worker) i akce nad vsí na
 * webu – jinak by akce hráče napřed posunula dvojici za den druhého pána.
 */
export function createOwnerAwareVillages(
  db: Database,
  settlements: Pick<SettlementRepository, 'find'> = createSettlementRepository(db),
): VillageRepository {
  return cachedVillages({
    ...createVillageRepository(db, worldSeed()),
    ownerTodayOf: ownerTodayOf({
      settlements,
      offsets: createTimeOffsetRepository(db),
      now: () => new Date(),
      world: currentWorld,
    }),
  });
}

/**
 * Skládání závislostí pro oba vstupní body (web, worker): Drizzle repozitáře, paměť vsí na
 * jeden požadavek (`cachedVillages`), sdílená mezipaměť krajin, přestávky dlouhého dopočtu
 * (`pause` – každý vstupní bod má své) a zámek hráče (`createPlayerLocks` – jeden na proces).
 */
export function createGameDeps(
  db: Database,
  options: { landscapes: LandscapeSource; pause: Pause; locks: PlayerLock },
): GameDeps {
  const houses = createHouseRepository(db);
  const accounts = createAccountLanguages(db);
  const vassalages = createVassalageRepository(db);
  const negotiations = createNegotiationRepository(db);
  const dialogs = createDialogRepository(db);
  const loans = createLoanRepository(db);
  const stewardships = createStewardshipRepository(db);
  const escheats = createEscheatRepository(db);
  const wars = createWarRepository(db);
  const now = (): Date => new Date();
  const seed = worldSeed();
  const settlements = createSettlementRepository(db);
  // den dvojice vsí na mapě = nejmenší z dnů obou pánů (`ownerTodayOf` – posun času držitele sídla)
  const villages = createOwnerAwareVillages(db, settlements);
  const caravans = createCaravanRepository(db);
  // muži rodu postoupené vsi nesou stopy přepadení z map cesty (news.md – Přepadení karavany, bod 2)
  const cedeDeps = { houses, settlements, villages, locks: options.locks, caravans };
  // nová výprava převezme čekající ohlášení průchodu svého rodu (docs/code/war.md – Průchod)
  const passages = createPassageRepository(db);
  const journeys = journeysBindingPassages(createJourneyRepository(db), passages);
  const seedSource = seeds();
  return {
    settlements,
    houses,
    handOver: createHandOverRepository(db),
    notices: createNoticeRepository(db),
    invites: createInviteRepository(db),
    vassalages,
    negotiations,
    activity: createActivityRepository(db),
    successionCredits: createSuccessionCreditRepository(db),
    shipments: createShipmentRepository(db),
    domainFood: createDomainFoodRepository(db),
    refugees: createRefugeRepository(db),
    dialogs,
    loans,
    stewardships,
    escheats,
    wars,
    prisoners: createPrisonerRepository(db),
    passages,
    disputes: createDisputeRepository(db),
    journeys,
    patrols: createPatrolRepository(db),
    caravans,
    travel: createTravelRepository(db),
    knowledge: createKnowledgeRepository(db),
    worldReports: createWorldReportRepository(db),
    atWar: (playerId, cell) => houseAtWarOn({ houses, settlements, wars }, playerId, cell),
    ending: {
      houses,
      vassalages,
      negotiations,
      dialogs,
      loans,
      stewardships,
      escheats,
      wars,
      now,
    },
    cede: {
      check: (parties, villageIds) => checkCede(cedeDeps, parties, villageIds),
      apply: (input) => cedeVillages(cedeDeps, input),
    },
    random: cryptoRandom(),
    worldDirectory: createWorldDirectory(db),
    now,
    accountLanguage: (playerId) => accounts.languageOf(playerId),
    villages,
    villageYears: createVillageYearLog(db),
    landscapes: options.landscapes,
    pause: options.pause,
    seeds: seedSource,
    worldSeed: seed,
    locks: options.locks,
    queue: createWorldQueue(db),
    // posel pošty (groups.md, bod 27) – mapy jen pro dvorec vsi (`journeyHome`), stezky netřeba
    messengers: {
      villages,
      settlements,
      houses,
      journeys,
      cells: createCampaignCells({
        settlements,
        villages,
        landscapes: options.landscapes,
        worldSeed: seed,
      }),
      // hodiny světa při každém použití (`currentWorld` – „volat při každém požadavku“)
      get world(): WorldClock {
        return currentWorld();
      },
      seeds: seedSource,
      newId: randomUUID,
    },
  };
}

/**
 * Vznik války útokem mimo web (`WarDeps` – `startWarByAttack`): rody, války, kronika, rozsudky pána
 * a průchody.
 */
export function warDepsOf(deps: GameDeps): WarDeps {
  return {
    houses: deps.houses,
    wars: deps.wars,
    notices: deps.notices,
    villages: deps.villages,
    disputes: deps.disputes,
    vassalages: deps.vassalages,
    passages: deps.passages,
  };
}

/**
 * Doručení konce boje ze schránky bodu (`deliverFightOutbox` – tažení s hlídkou i boj skupin
 * výprav; docs/code/journey.md – Útok a boj skupin): záměry cílovým výpravám a válka prvním útokem.
 */
export function fightDeliveryDeps(deps: GameDeps): FightDeliveryDeps {
  const messengers = deps.messengers;
  return {
    journeys: deps.journeys,
    war: warDepsOf(deps),
    // slib míru mezi vazaly téhož pána (docs/code/vassalage.md – Slib míru)
    pledge: {
      houses: deps.houses,
      vassalages: deps.vassalages,
      notices: deps.notices,
      villages: deps.villages,
      dialogs: deps.dialogs,
      stewardships: deps.stewardships,
      wars: deps.wars,
      passages: deps.passages,
      // muži pána z ochrany se s porušeným slibem (konec dohody) vrátí domů
      guards: deps,
    },
    // odtržení vojvody vsi rodu (docs/code/vassalage.md – Odtržení)
    breakAway: {
      houses: deps.houses,
      villages: deps.villages,
      stewardships: deps.stewardships,
      vassalages: deps.vassalages,
      notices: deps.notices,
    },
    // předání jednotek výpravě jiného hráče – nová výprava od dvorce jeho vsi (docs/code/journey.md
    // – Předání jednotek jinému hráči)
    ...(messengers
      ? {
          adoption: {
            journeys: deps.journeys,
            get world(): WorldClock {
              return messengers.world;
            },
            journeyStart: adoptionJourneyStart(messengers),
          },
        }
      : {}),
  };
}
