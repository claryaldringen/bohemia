// Typy stavu vsi – Stav vsi, cesta vsi, sousedé a stezka.
// Rozcestník je `types.ts`; tento soubor jen drží část typů.

import type {
  ChronicleEvent,
  LaborDay,
  LastingNotice,
  LastingNoticeState,
} from './types-chronicle';
import type { Boat, BoatDemandState, Pier } from './types-boats';
import type { Bridge } from './types-bridges';
import type { CraftRaw } from './types-capture';
import type { Discovery } from '../../world/rules-discoveries';
import type { Tiding, TidingFact } from '../../world/tidings';
import type { StewardState } from './types-steward';
import type { WaresState } from './types-wares';
import type { Church, Lodge } from './types-masonry';
import type { Construction, FarmSeason } from './types-construction';
import type { Fortification, ThreatSignal } from '../fortification/types';
import type {
  CampRemnant,
  Cart,
  CharcoalUse,
  CraftStocks,
  DraftState,
  KilnRemnant,
  OrePit,
} from './types-crafts';
import type {
  Cemetery,
  Field,
  FieldPart,
  GrainPit,
  GrainPitWork,
  Grove,
  ObstacleChange,
  Orchard,
  OrchardWork,
  SacredBuilding,
  SacredOak,
  SacredRuin,
  Sheaves,
  ThreshingFloor,
  VillageWood,
  WildTree,
} from './types-land';
import type { Vineyard, VineyardWork } from './types-wine';
import type {
  DietDay,
  FieldFoodYear,
  HappinessState,
  HayState,
  HerdSpecies,
  Horse,
  LivestockState,
  Ox,
  Pen,
} from './types-livestock';
import type {
  Ancestor,
  Dwelling,
  DwellingRuin,
  Emigrant,
  Guest,
  Prisoner,
  NeighborDirection,
  Person,
} from './types-people';
import type { CartDrive, RoadGrade, VillageRoads, VillagePlace } from './types-roads';
import type { VillageRoutes } from './types-routes';
import type {
  CaravanLedgerEntry,
  MerchantStop,
  PlacedOrder,
  VillageMail,
  VillageMarket,
  VillageNearby,
  VillageNews,
  VillageToll,
} from './types-market';
import type {
  ArcheryGood,
  ArcheryStock,
  ArmsGood,
  CraftPurchase,
  VillageTrade,
} from './types-trade';
import type { WildlifeState } from './types-wildlife';
import type { DisasterState } from './types-disasters';
import type {
  CattlePlagueState,
  ContagionMap,
  LocustState,
  PlagueNews,
  PlagueState,
  StewardGuards,
  VillageClosed,
} from './types-contagion';

/**
 * Ryby a zvěřina (drobná zvěř z ok, lov, hlídky polí) v zásobě masa (kg) – původ pro rozpis
 * nasycení (diet.md – Co hráč vidí); zbytek zásoby je maso z porážky a ostatní.
 */
export interface MeatOrigin {
  fishKg: number;
  gameKg: number;
}

/**
 * Hromada klád (forest.md – Mýcení a hromada klád): klády z mýcení složené u cesty nejblíž místu
 * kácení, bez cesty v dosahu u místa kácení (`logPilePlace`); padlé kmeny po smršti leží, kde
 * stromy stály. Podmnožina `woodLogs` – zbytek bez hromady má jen ves před převodem
 * (`withRoadLogPiles`) a scéna ho kreslí u obydlí jako dřív.
 */
export interface LogStack {
  id: number; // z nextId
  /**
   * Vlastník na sdílené mapě (docs/code/village-core.md – Dvě vsi na jedné mapě): id vsi, která věc
   * vlastní. Chybí = ves, která drží mapu (host), u jediné vsi vždy.
   */
  villageId?: string;
  /** Pole, z jehož klučení klády jsou (další klády téhož klučení přibývají sem); 0 = jiné mýcení. */
  fieldId: number;
  /**
   * Místo hromady (m, svět) – určí se při vzniku a nemění se: vedle cesty (`road`), bez cesty
   * v dosahu místo kácení (u klučení pole střed čtverce prvního dospělého stromu).
   */
  x: number;
  z: number;
  /** Bod osy cesty, u které hromada leží (klády čely k ní); chybí = hromada u místa kácení. */
  road?: { x: number; z: number };
  /**
   * Bývalá hromada u vsi (převod `withRoadLogPiles`): leží u tohoto obydlí na dnešním místě, po
   * jeho zániku u `x`, `z` (poloha obydlí). Chybí = ne.
   */
  dwellingId?: number;
  /** Hnije, proto neceločíselné. */
  logs: number;
}

/**
 * Hromada kamene (fortifications.md – Hradby a obrana, Kámen): kámen odklizený z polí, staveb
 * a ze skal složený u cesty jako klády (`stone.ts`). Podmnožina `stoneM3`.
 */
export interface StoneStack {
  /** Z `nextStoneStackId` – ne z `nextId`, aby se neposunula id ostatních věcí vsi. */
  id: number;
  /**
   * Vlastník na sdílené mapě (docs/code/village-core.md – Dvě vsi na jedné mapě): id vsi, která věc
   * vlastní. Chybí = ves, která drží mapu (host), u jediné vsi vždy.
   */
  villageId?: string;
  /** Místo hromady (m, svět) – určí se při vzniku a nemění se. */
  x: number;
  z: number;
  /** Kámen na hromadě (m³), i neceločíselně (kámen z pole po desetinách). */
  m3: number;
  /** Bod osy cesty, u které hromada leží; chybí = hromada u místa sběru. */
  road?: { x: number; z: number };
}

/**
 * Lom (fortifications.md – Hradby a obrana, Kámen; Martin 8. 11. 2026) – dostavěný; kámen se
 * v něm láme na zakázku (`quarry.ts`). Lom je rovná plocha u skal (Lom jako plocha u skal; Martin
 * 14. 11. 2026): bloky se lámou u nejbližšího výchozu a nosí na plochu. U výchozu nejvýš jeden lom.
 */
export interface Quarry {
  /** Id nejbližšího skalního výchozu ve vrstvě překážek (tam se láme) – zároveň id lomu. */
  outcropId: number;
  /**
   * Střed plochy lomu (m, svět) a její natočení (rad); starší lom stál na středu výchozu – převod
   * `quarry-area` ho přesunul na plochu u skal (`quarry-move.ts`), bez rovné plochy tam zůstal.
   */
  x: number;
  z: number;
  rotation: number;
  builtDay: number;
  /**
   * Kde se láme – bod na okraji výchozu nejblíž ploše (m, svět); odtud se bloky nosí na plochu.
   * Starší lom, který převod `quarry-area` nechal na výchozu, ho nemá – výchoz je pod ním a bloky
   * se nenosí.
   */
  rock?: { x: number; z: number };
}

/**
 * Volba útěku (war.md – Varování, poslové a útěk do hradiště): „Ukrýt v lese“, „Do hradiště – jen
 * lidé“, „Do hradiště – se vším“.
 */
export type FlightMode = 'forest' | 'people' | 'all';

/** Uprchlík ve skupině (tažení – `AlarmFlight`, událost `refuge-arrive`): id osoby domovské vsi. */
export interface RefugeePerson {
  id: number;
  bornDay: number;
  man: boolean;
  /** Muž rodu. */
  line: boolean;
}

/**
 * Ves na útěku (`VillageState.refuge` – domov): lidé odešli skupinou `refId` tažení `campaignId`
 * do hradiště `hostVillageId`, nebo (bez něj) do lesa; `hidden` = co ukryli v lese (jedí z toho).
 */
export interface VillageRefuge {
  refId: string;
  campaignId: string;
  mode: FlightMode;
  hostVillageId?: string;
  departedDay: number;
  hidden?: { foodKg: number; herd: Record<HerdSpecies, number> };
  /**
   * Útěk do lesa jako jednotky hráče vsi (groups.md, řádky 44 a 53; plán
   * 2026-12-08-captives-forest-herds – Úloha 12): lidé `people` jdou do lesa jako skupina výpravy
   * hráče – ukryté je jen stádo (`hidden`), lidé jedí, co nesou. Ves je vrátí, až jsou všichni doma
   * (`away-ends`). `journeyId` – výprava, která je převzala (`refuge-joined`). Chybí – skupina
   * uprchlíků tažení (lidé `away` druhu `refuge`).
   */
  units?: { people: number[]; journeyId?: string };
}

/**
 * Pobyt uprchlíků v hradišti (`VillageState.refugeStays` – hostitel): jejich zásoby (jedí napřed
 * z nich) a stádo (pase se u hradiště); lidé jsou hosté druhu `refuge`.
 */
export interface RefugeStay {
  refId: string;
  fromVillageId: string;
  fromName: string;
  /** Id uprchlíků (osoby domovské vsi) – hosté pobytu; podle nich jídlo a odchod (`leaveRefuge`). */
  people: number[];
  foodKg: number;
  herd: Record<HerdSpecies, number>;
  arrivedDay: number;
}

/**
 * Uprchlíci, kteří z hradiště odešli domů (`VillageState.refugeLeaving` – hostitel; use-case
 * návratu – plán 2026-11-09, Úloha 10): co nesou, dokud událost `refuge-back` nestojí ve schránce
 * domova. Po pádu mezi uložením hradiště a zápisem události ji opakování dopíše odsud; po zápisu
 * záznam zmizí. Simulace ho nečte.
 */
export interface RefugeLeaving {
  refId: string;
  /** Domov uprchlíků. */
  toVillageId: string;
  foodKg: number;
  herd: Record<HerdSpecies, number>;
  /** Den příchodu domů (den události `refuge-back`). */
  arrivesDay: number;
}

/** Zpráva posla o cizím vojsku (`VillageState.armySeen`): den příchodu, tažení a odkud posel šel. */
export interface ArmySeen {
  day: number;
  campaignId: string;
  fromVillageId: string;
}

/**
 * Hromada osiva okna setí (fields.md – Osivo bez cíle osevu; Martin 9. 11. 2026): ozim v září–říjnu,
 * jař v březnu–dubnu (po dlouhé zimě do 14. 5.). Ideální denní díl je `totalKg` / `days`. Od
 * listopadu do konce února zimní osivo (`beforeWindow`; fields.md – Zimní osivo, Martin 9. 11. 2026).
 */
export interface SowingSeed {
  /** Obilí okna – ozim (podzim), nebo jař (jaro; i zimní osivo). */
  crop: 'winter' | 'spring';
  /** Osivo na všechny díly na řadě v první den okna (kg obilí; v zimě dnes). */
  totalKg: number;
  /** Dny setí okna od jeho prvního dne (bez dní, kdy dlouhá zima setí drží; v zimě 0). */
  days: number;
  /** Odložené osivo dnes (kg obilí ve `storesKg`, bez `reservedSeedKg`). */
  kg: number;
  /**
   * Zimní osivo – osivo na jarní díly na řadě, které ves drží od konce podzimního okna do začátku
   * jarního (listopad – únor); 1. 3. ho převezme hromada jarního okna. Chybí = hromada okna.
   */
  beforeWindow?: true;
}

/** Víra vsi (christianity.md) – u vsí uložených před křesťanstvím chybí (= pohané). */
export interface VillageFaith {
  /**
   * Herní den křtu rodu hráče, kterému ves patří; chybí = pokřtěný není. Ve vsi, kterou řídí NPC
   * rod (`nobles`), platí místo něj `nobles` – po konci NPC rodu znovu tento (`rodBaptized`).
   */
  rodBaptizedDay?: number;
  /** Den křtu NPC rodu `houseId`, který ves řídí (`VillageState.nobles`; christianity.md). */
  nobles?: { houseId: string; baptizedDay: number };
  /** Zničená posvátná místa (christianity.md – Víra vesničanů, Štěstí). */
  desecrated?: { oaksOrGroves: number; cemeteries: number };
}

export interface VillageState {
  seed: number;
  foundedDay: number;
  lastDay: number; // poslední už odsimulovaný den
  nextId: number;
  people: Person[];
  dwellings: Dwelling[];
  fields: Field[];
  parts: FieldPart[];
  constructions: Construction[];
  season: FarmSeason | null;
  threshingSeason: FarmSeason | null;
  storesKg: number;
  /**
   * Osivo ve `storesKg`, které ves má jen na setí a nesní ho (fields.md – Osivo ze zásob, Osivo pro
   * ves bez zásob): přinesené osadníky dceřiné vsi a zakladateli (dřív i koupené u sousedů – nákup
   * zrušen, markets.md – Pravidla 1). Do země smí i pod přežívací zásobou (setí ho bere až po
   * běžném zrnu nad ní); co do 1. 6. nezaseje, je obyčejné zrno. Chybí = žádné.
   */
  reservedSeedKg?: number;
  /**
   * Osivo zakladatelů první vsi (fields.md – Zásoby a nasycení, Start; FOUNDERS_STORES): před tímto
   * dnem se `reservedSeedKg` neuvolní 1. 6. ani 1. 12. a výhled zásob ho nepočítá za jídlo – slouží
   * na víc osevů. Ve skutečném hladu ves rezervu sní i dřív. Chybí = rezerva bez ochrany.
   */
  reservedSeedUntilDay?: number;
  /**
   * Hromada osiva okna setí (fields.md – Osivo bez cíle osevu; Martin 9. 11. 2026): obilí ve
   * `storesKg` odložené na setí v okně, které dnes běží, v zimě na jarní okno (zimní osivo). Ves
   * ho nejí; od konce jarního okna do září chybí.
   */
  sowingSeed?: SowingSeed;
  /**
   * Den, kdy do vsi naposledy přišlo jídlo domény (zásilka s `domain`; hillfort.md – Hradiště
   * staví hráč). Chybí = nikdy.
   */
  domainFoodDay?: number;
  hungry: boolean;
  /**
   * Příděl energie do sklizně podle výhledu z jídla posledního dne (0–1) – jen když ves šetří
   * (`hungry`); jinak chybí (population.md – Co hráč vidí: šetří jídlem / hladoví).
   */
  ration?: number;
  /**
   * Ves šetří jen kvůli osivu, které nejí (`uneatenSeedKg` – hromada osiva okna setí, zimní
   * osivo, osivo jen na setí): se snědeným osivem by jedla plně (absence.md – Upozornění vsi do
   * kroniky; Martin 9. 11. 2026: „to není hladovění, ale spíš půst“). Jen spolu s `ration`;
   * jinak chybí – starší vsi ho dostanou s jídlem dalšího dne.
   */
  seedRation?: true;
  /**
   * Nahromaděný hlad ve „dnech bez jídla“ (population.md – Hlad a vymření). U vsí uložených
   * před zavedením hladovění chybí (= 0).
   */
  starvationDays?: number;
  /**
   * Nahromaděný hlad skupin přednosti v hladu 0–2 – rod vojvody, domácnosti mistrů huti, řemeslníci
   * (population.md – Přednost v hladu; `hunger-groups.ts`); `starvationDays` je hlad zbytku vsi.
   * Chybí – všechny skupiny mají hlad vsi (`starvationDays`), i ve vsích uložených dřív.
   */
  starvationGroups?: [number, number, number];
  /**
   * Trvalé stavy vsi z upozornění, které právě běží (absence.md – Upozornění vsi do kroniky;
   * `lasting-notices.ts`) – začátek a konec jdou do kroniky. Bez údaje (ves uložená dřív nebo bez
   * stavu) žádný neběží – sledují se od prvního dopočítaného dne.
   */
  noticeStates?: Partial<Record<LastingNotice, LastingNoticeState>>;
  /**
   * Den, kdy zemřel poslední člověk – ves vymřela a simulace se zastavila (lidé, pole i stavby
   * stojí). Žijící ves ho nemá.
   */
  extinctDay?: number;
  commonLaborHistory: number[]; // společná práce posledních 30 dní (pro „má na to“)
  /**
   * Roční průměr denní společné práce (člověkodny za den) – klouzavý exponenciální průměr
   * s časovou konstantou COMMON_LABOR_YEAR_DAYS; podle něj se obyvatelé rozhodují o přestavbě na
   * lepší obydlí. U vsí uložených před ním chybí – začne průměrem `commonLaborHistory`.
   */
  commonLaborYearly?: number;
  chronicle: ChronicleEvent[];
  /** Víra vsi a křest rodu (christianity.md) – chybí = pohané bez křesťanství. */
  faith?: VillageFaith;
  /** Pohřebiště – u vsí uložených před zavedením pohřebišť chybí (= žádné). */
  cemeteries?: Cemetery[];
  /**
   * Překážky krajiny odstraněné natrvalo i s pařezy (pole, obydlí, hřbitovy, sady). Chybí u vsí
   * založených před vrstvou překážek – doplní je `withObstacleClearing`.
   */
  clearedObstacles?: ObstacleChange[];
  /** Pokácené stromy – zbyl po nich pařez a z náletu znovu dorostou (TREE_REGROWTH_YEARS). */
  felledTrees?: ObstacleChange[];
  /** Jabloňové sady – u vsí uložených před zavedením sadů chybí (= žádné). */
  orchards?: Orchard[];
  /** Zásoby jablek (kg) – jí se před obilím, 1. 3. shnijí. Chybí = žádná. */
  applesKg?: number;
  /** Vinice vsi (wine.md) – chybí, dokud ji nikdo nezaložil (ves bez vinice simuluje jako dřív). */
  vineyards?: Vineyard[];
  /** Rozběhnutá sezónní práce ve vinicích (péče, vinobraní); chybí nebo null = žádná. */
  vineyardWork?: VineyardWork | null;
  /** Zásoba vína (litry = kg) – nekazí se, pije se, jde na trh a pánovi (wine.md). Chybí = žádné. */
  wineL?: number;
  /**
   * Voli bez ohrady (migration.md – Vůz při odchodu, Co si vezmou): přišli s osadníky do vsi, která
   * ještě nemá ohradu volů – hotové ohrady volů s místem je přijmou (`looseOxenDay`: do všech podle
   * id, kolik se vejde; kdo doslouží, jde na maso). Seno žerou jako voli v ohradě (`hayFedOxen`;
   * opraveno 26. 11. 2026) a 1. 3. při nedostatku sena uhynou nebo zeslábnou stejně. Chybí = žádní.
   */
  looseOxen?: Ox[];
  /**
   * Koně bez ohrady (lord.md – Dělení vsi, Kůň syna): jezdecký kůň syna vojvody, který odvedl
   * díl vsi – čeká bez ohrady jako voli z vozu, ale seno žere (bez obilí), nejezdí se na něm a výcvik
   * stojí; s první hotovou ohradou koní s volným místem do ní přejde (`looseHorsesDay`). Chybí =
   * žádní.
   */
  looseHorses?: Horse[];
  /** Rozběhnutá sezónní práce v sadech (sklizeň, péče); chybí nebo null = žádná. */
  orchardWork?: OrchardWork | null;
  /**
   * Klády vsi celkem (forest.md – Mýcení a hromada klád) – z mýcení přibývají, stavby je berou,
   * hnijí (proto i neceločíselné). U vsí uložených před dřevem chybí (= 0).
   */
  woodLogs?: number;
  /**
   * Hromady klád u cest a u míst kácení – podmnožina `woodLogs` (klády bez hromady = woodLogs − Σ
   * logs má jen ves před převodem `withRoadLogPiles`). Chybí = žádné.
   */
  logStacks?: LogStack[];
  /**
   * Kámen vsi celkem v m³ (fortifications.md – Hradby a obrana, Kámen) – stavby hradeb ho berou
   * (`takeStone`). U vsí bez kamene chybí (= 0).
   */
  stoneM3?: number;
  /** Hromady kamene u cest – podmnožina `stoneM3` (`stone.ts`). Chybí = žádné. */
  stoneStacks?: StoneStack[];
  /** Id další hromady kamene (`StoneStack.id`); chybí = 1. */
  nextStoneStackId?: number;
  /** Dostavěné lomy vsi (`quarry.ts`). Chybí = žádný. */
  quarries?: Quarry[];
  /**
   * Převod `quarry-area` proběhl (`quarry-move.ts`; fortifications.md – Lom jako plocha u skal):
   * starší lomy (i rozestavěné) stojí na ploše u skal, nebo zůstaly na výchozu, když se rovná plocha
   * do 50 m nenašla – převod se nezopakuje. Ves bez staršího lomu ho nemá.
   */
  oldQuarriesMoved?: true;
  /**
   * Rozdělení práce posledního odsimulovaného dne (labor-report.ts) – pro zobrazení; simulace ho
   * čte jen přes síť pěšin (kam se chodí – vzdálenost chůze dílů, paths.md). U vsí uložených
   * před jeho zavedením chybí do prvního dopočítaného dne.
   */
  labor?: LaborDay;
  /** Štěstí obyvatel (happiness.md) – u vsí uložených před jeho zavedením chybí (= výchozí 50). */
  happiness?: HappinessState;
  /** Posvátné duby, které vesničané při mýcení ušetřili (happiness.md); chybí = žádné. */
  sacredOaks?: SacredOak[];
  /** Dubové háje, které vesničané při mýcení ušetřili – stavby po čtvercích; chybí = žádné. */
  groves?: Grove[];
  /** Hotové modly a svatyně (happiness.md); chybí = žádné. */
  sacredBuildings?: SacredBuilding[];
  /**
   * Humna (production-chains.md – Humno) – hotová i rozestavěná (`builtDay` null). U vsí
   * uložených dřív chybí (= žádné).
   */
  threshingFloors?: ThreshingFloor[];
  /**
   * Nevymlácené snopy (production-chains.md – Humno, Výmlat hned po žni): sklizeň jde do snopů,
   * výmlat je převádí do zásob obilí a luštěnin. U vsí uložených dřív chybí – převod
   * (`withThreshingGrace`) je doplní s ročním odkladem; nová ves začíná prázdnými.
   */
  sheaves?: Sheaves;
  /**
   * Den, kdy končí rok odkladu starší vsi (production-chains.md – Starší vsi): do něj (bez něj)
   * mlátí ves bez humna nouzově na udusané zemi; od něj platí podmínka humna. Nová ves ho nemá.
   */
  threshingGraceUntil?: number;
  /**
   * Ruce pro výmlat (člověkodny za den – production-chains.md, Humno, Výhled jídla): práce vsi
   * ve žních (`harvestLaborPerDay` – tatáž jako výhled práce `sowingCapacity`), spočítaná na
   * začátku dne simulace; podle ní výhled výmlatu do konce okna (`sheavesOutlook`). Chybí (ves
   * před prvním dopočítaným dnem) = výhled bez omezení rukou – výmlat dne.
   */
  threshHands?: number;
  /**
   * Obilné jámy (production-chains.md – Obilné jámy) – zapečetěné, otevřená a prázdné. Zásoba
   * obilí `storesKg` zůstává celá (zrno v jamách i mimo ně – na humně a doma); jámy jen říkají, kde
   * zrno leží a jak rychle ubývá. U vsí uložených dřív chybí – převod (`withGrainPits`) uloží
   * zásoby do jam; nová ves začíná bez jam (`[]`).
   */
  grainPits?: GrainPit[];
  /** Ukládání vymláceného obilí do jam (production-chains.md – Obilné jámy); chybí = nic nečeká. */
  grainPitWork?: GrainPitWork;
  /**
   * Dobytek (diet.md – Dobytek): stáda ovcí, koz, prasat a krav. U vsí uložených před dobytkem
   * chybí – výchozí stádo z domácností doplní `withLivestock` (nebo první dopočítaný den).
   */
  livestock?: LivestockState;
  /**
   * Divoká zvěř vsi (wildlife.md): stavy, strop z krajiny. U vsí uložených před zvěří chybí –
   * zvěř na stropu doplní `withWildlife`.
   */
  wildlife?: WildlifeState;
  /** zboží vsi – kůže, kožešiny, med a vosk (hides-honey.md); vzniká líně, chybí = 0 */
  wares?: WaresState;
  /** Mince vsi – celé kusy (markets.md – Rozhodnutí plánu 4, bod 1); chybí = žádné. */
  coins?: number;
  /** Zlato vsi (g, i zlomky z rýžování; gold.md – Pravidla 2); chybí = žádné. */
  gold?: number;
  /** Šperkařovo zpracované zlato (g) – kapacita výhody, ne zboží (gold.md – Pravidla 4); chybí = 0. */
  jewelleryG?: number;
  /** Vyrýžováno z náplavů (g; index = pořadí `goldPlacers`); chybí = nic. */
  goldPanned?: number[];
  /** Zbroj vsi po kusech (bod 7, jen zboží – účinek v boji až vlastní mechanikou, war.md – Výzbroj); chybí = žádná. */
  arms?: Partial<Record<ArmsGood | ArcheryStock, number>>;
  /**
   * Kopie seedu počasí kraje – mapy (disasters.md – Kraj a ochrana nové vsi): všechny vsi mapy
   * počítají z něj totéž počasí samy (`yearWeather`). Dá ho server při načtení (`withWeatherSeed`);
   * ves bez něj (testy, kalibrace) má všechny roky normální. Klientovi se nikdy neposílá.
   */
  weatherSeed?: number;
  /** Přírodní pohromy vsi (disasters.md); chybí = žádné. */
  disasters?: DisasterState;
  /**
   * Kopie seedu nákaz světa a políčka mapy vsi (disasters.md – Nákazy a sarančata; plán
   * 2026-12-04-plagues.md – Rozhodnutí plánu, bod 2): ves z něj spočítá vlny na své mapě sama. Dá
   * ho server při načtení (`withContagion`); ves bez něj (testy, kalibrace, odříznutý nováček)
   * nákazy nemá. Klientovi se nikdy neposílá.
   */
  contagion?: ContagionMap;
  /** Dobytčí mor na mapě vsi (Rozhodnutí plánu, bod 5); chybí – žádný. */
  cattlePlague?: CattlePlagueState;
  /** Mor ve vsi (Rozhodnutí plánu, bod 7); chybí – žádný. */
  plague?: PlagueState;
  /**
   * Zprávy o moru z doby pošty do 3 map (Rozhodnutí plánu, bod 10) – jen ve vsi uložené před
   * 9. 12. 2026; převod `plague-news-tidings` je přesune do `tidings` (news.md – Mor). Chybí – žádné.
   */
  plagueNews?: PlagueNews[];
  /** Zavřená ves (Rozhodnutí plánu, bod 11); chybí – otevřená. */
  closed?: VillageClosed;
  /** Hlídky správce při moru (plán 2026-12-05-patrols – Úloha 7); chybí – žádné. */
  stewardGuards?: StewardGuards;
  /** Sarančata na mapě vsi (Rozhodnutí plánu, body 13 a 14); chybí – žádná. */
  locusts?: LocustState;
  /** Převod na zvěř selhal (zpráva chyby) – ves dostala výchozí krajinu; aplikace chybu zapíše do logu. */
  wildlifeFailed?: string;
  /** Zásoba masa (kg) – uzené a sušené (diet.md), celá i se zásobou z porážky 1. 11. Chybí = žádná. */
  meatKg?: number;
  /**
   * Z toho zásoba z porážky 1. 11. (kg, část `meatKg`, nejvýš celá – diet.md, Pořadí jídla,
   * Uzené z porážky 1. 11. rovným dílem; Martin 18. 11. 2026: „Uzené rozlož“): jí se rovným dílem
   * do konce masa; ostatní uzené (zbytky čerstvého, lov, hlídky, koně, voli, nouzová porážka) se
   * jí hned.
   * Chybí = 0 – jen ves před převodem `smoked-meat-stocks`, potom vždy číslo (i 0).
   */
  slaughterMeatKg?: number;
  /**
   * Čerstvé maso dne (kg) ze zimní porážky (diet.md – Porážka v zimě): porážka ho dá ráno, jídlo
   * dne ho sní napřed, co zbude, se udí. Mezi dny chybí.
   */
  freshMeatKg?: number;
  /**
   * Z ostatního uzeného ryby a zvěřina (kg – část `meatKg` mimo `slaughterMeatKg`; diet.md – Co
   * hráč vidí, Martin 6. 12. 2026): jen evidence původu pro rozpis nasycení, jídlo ji nečte –
   * snědené i ubrané se dělí poměrně (`mealMeatOrigin`, `takeVillageMeatKg`). Chybí = žádné.
   */
  meatOrigin?: MeatOrigin;
  /** Z čerstvého masa dne ryby a zvěřina (kg – část `freshMeatKg`); mezi dny chybí. */
  freshMeatOrigin?: MeatOrigin;
  /** Zásoba sýra (kg) – z mléka, které se nevypije čerstvé (diet.md). Chybí = žádná. */
  cheeseKg?: number;
  /** Zásoba luštěnin (kg suchého semene – diet.md, Luštěniny). Chybí = žádná. */
  legumesKg?: number;
  /**
   * Na jaký podíl oděvu má ves len (0–1) – zapsaný při posledním trhání lnu, platí do dalšího
   * (fields.md – Len, diet.md – Oděv). Len není zásoba: v rámci roku se zpracuje v domácí práci.
   * Chybí = dost (vsi uložené dřív a nové vsi do prvního trhání po začátku hospodářského roku 1. 9.).
   */
  linen?: number;
  /** Seno (oxen.md – Seno): zásoba, sečení a zima. Chybí = žádné. */
  hay?: HayState;
  /** Ohrady s přístřeškem (oxen.md); chybí = žádné. */
  pens?: Pen[];
  /**
   * Opevnění vsi (fortifications.md) – hotová i rozestavěná (úseky s `builtDay` null). U vsí
   * uložených dřív chybí (= žádné), nic se nepřevádí.
   */
  fortifications?: Fortification[];
  /**
   * Signály hrozby (fortifications.md – Hrozba): nájezdy, spatřená vojska, válka – zapisuje je
   * schránka (`threat-signal`), čte správce (`villageThreat`). Ves si pamatuje 50 let; chybí = žádné.
   */
  threats?: ThreatSignal[];
  /**
   * Hosté z jiných vsí na čas (plán 2026-11-03 – rozhodnutí 11): robota, později služba, zajetí,
   * ochrana. Zapisuje je schránka (`guests-arrive`), odcházejí v pevný den (`returnHome`). Chybí
   * = žádní.
   */
  guests?: Guest[];
  /**
   * Zajatci ve vsi (war.md – Vzdaní, zajetí a výkupné): muži rodu a šlechtici, které tažení odvedlo
   * (`campaign-return`). Jedí z jejích zásob (jako hosté druhu `captive`), nepracují a necvičí.
   * Chybí – nikdo.
   */
  prisoners?: Prisoner[];
  /**
   * Hotová rádla vsi (oxen.md – Voli po kusech): pár vycvičených volů orá, jen když má rádlo; ves
   * staví rádlo s výcvikem nového páru k orbě. Chybí = žádné – u vsí uložených dřív jedno na každé
   * vycvičené spřežení (`withOxen`).
   */
  ards?: number;
  /** Kolik volů a vozů ves chce (oxen.md – Kolik volů ves chce, wagons.md); chybí = nic. */
  draft?: DraftState;
  /**
   * Zbytky padlých model a svatyní (abandonment.md – Následky) – zarůstají a zmizí. Chybí =
   * žádné (i u vsí uložených před chátráním staveb).
   */
  sacredRuins?: SacredRuin[];
  /** Jídlo posledního odsimulovaného dne – energie, pestrost a podíly (jen pro zobrazení). */
  diet?: DietDay;
  /**
   * Kolik jídla ves potřebuje z pole (fields.md – Výhled zásob k sklizni, Osev podle stravy): součty
   * běžícího hospodářského roku a podíl uplynulého – podle něj ves oseje obilí a luštěniny. Chybí
   * u vsí uložených dřív a do prvního 1. 9. po založení (ves pak plánuje, jako by jedla jen obilí).
   */
  fieldFood?: FieldFoodYear;
  /** Zásoby výrobků řemeslníků (crafts.md) – u vsí uložených před řemesly chybí (= 0). */
  crafts?: CraftStocks;
  /**
   * Suroviny dílny odvezené domů (hlína, ruda, klády), když ves dílnu toho řemesla nemá (plán
   * Dobývání budov – Předletové rozhodnutí F1; návrh Clauda – ztrátu bez důvodu nenabízet): počkají
   * na dílnu, nově postavená dílna řemesla si je vezme. Chybí = nic.
   */
  rawStore?: Partial<CraftRaw>;
  /**
   * Nástroje ve vybavení domácností (kg – production-chains.md, Nástroje jako vybavení
   * domácností): nejsou zásoba vsi, opotřebují se v užívání a kovář je doplňuje z hřiven; nákup
   * u sousedů uložený na cestě je s návratem přidá sem. Pokrytí potřeby nástroji = vybavení ÷ potřeba (`craftCoverage`). Ves
   * uložená před hřivnami ho dostane ze zásoby nástrojů (`withToolEquipment`); chybí = 0.
   */
  toolEquipmentKg?: number;
  /**
   * Starší polozemnice už dostaly pozemky (`withPlots`, Martin 18. 10. 2026). Chybí u vsí
   * uložených před převodem – při načtení se jednou převedou.
   */
  /**
   * Zemřelí a odešlí rodiče žijících (kinship.md – Příbuzenství) – jen pro poznání blízkých
   * příbuzných. U vsí uložených před příbuzenstvím chybí (= žádní).
   */
  ancestors?: Ancestor[];
  /** Dcery, které se vdaly pryč – záznam se směrem jejich nové vsi (kinship.md); chybí = žádné. */
  emigrants?: Emigrant[];
  plotsMigrated?: true;
  /**
   * Ves prošla převodem na osevní postup po dílech (`withSowingRotation`, fields.md – Osevní
   * postup po dílech, bod 7) – i ves bez ročního plánu; chybí = ještě ne.
   */
  sowingRotation?: true;
  /**
   * Převod na osevní postup selhal (zpráva chyby) – ves zůstala beze změny, jen se značkou
   * `sowingRotation`; aplikace chybu zapíše do logu (`updateVillage`).
   */
  sowingRotationFailed?: string;
  /** Převod starších ohrad koní na koně zdarma selhal (`withHorsePenStock`) – text chyby, do logu. */
  horsePenStockFailed?: string;
  /** Převod rozestavěných dílů v lese na fáze klučení selhal (`withForestClearing`) – text chyby, do logu. */
  forestClearingFailed?: string;
  /**
   * Stavby uložené před variantami rozměrů (population.md – Varianty rozměrů) prošly kontrolou,
   * jestli se do své varianty vejdou (`withDwellingShapes`) – nové vsi ho mají od založení.
   */
  shapesChecked?: true;
  /**
   * Otisk mapy chůze (`walkKeyOf` – mapa tras `routeMapKey`: stavby od postavení po zánik, pole,
   * cesty, opevnění, mosty; místa bez stavění – paths.md, Stálé trasy, pravidlo 5;
   * building-paths.md, Chůze po síti), pro který se naposledy spočítaly stálé trasy i vzdálenosti
   * chůze po síti cest – jiný otisk je přepočítá týž den (Otázka 9 plánu cest ke stavbám).
   * Obsazenost ani obilné jámy v něm nejsou – obsazenost jen převáží (`VillageRoutes.placesKey`).
   * Chybí, dokud se nespočítaly (starší vsi, simulace bez krajiny); otisk starší verze
   * (`WALK_VERSION`) se jednou přepočítá. (Dřívější otisk stadií `walkStages`
   * se při načtení smaže – `withoutWalkStages`.)
   */
  walkLayoutKey?: string;
  /**
   * Místo pro vodu a lesní místo (building-paths.md – Rozhodnutí Martina, 5. 12. 2026) – založí
   * je `placesDay`, jakmile ves má stojící stavbu; starší ves dostane převodem `village-places`.
   * Chybí, dokud se nezakládala.
   */
  places?: VillagePlace[];
  /**
   * Otisk posledního posouzení míst (`placesDay` – otisk mapy `walkLayoutKey` a klíče rudišť
   * a hlinišť): se stejným otiskem se místa ani cesty k nim nehledají. Chybí, dokud se
   * neposuzovalo.
   */
  placesKey?: string;
  /**
   * Otisk a den přepočtu chůze a návštěvy staveb (building-paths.md – pravidlo 7) pro otisk
   * `walkLayoutKey` – trasy domácností se neukládají (převod `walk-network` je zahodí). Chybí
   * ve vsích simulovaných bez krajiny, dokud se chůze nepřepočítala.
   */
  routes?: VillageRoutes;
  /**
   * Jízda vozu pro vodu (wagons.md – Co vozy vozí): břeh nejblíž ohradě se spřežením, kam vůz
   * sjede (null = nesjede nikam – voda se nosí), spočítaný pro rozložení vsi `key` (klíč chůze
   * a ohrada – přepočítá se, když se změní). Chybí, dokud vůz pro vodu nejel.
   */
  waterCart?: { key: string; drive: CartDrive | null };
  /** Totéž pro čtyřkolák – širší oblouk, na zoraný díl ne (wagons.md – Co se vozí a na čem). */
  waterCart4?: { key: string; drive: CartDrive | null };
  /**
   * Pevné cesty, stromy u nich a roční součty práce (roads.md). Chybí u vsí uložených před nimi
   * a ve vsích simulovaných bez krajiny (kalibrace, testy) – začnou při prvním dopočtu s krajinou.
   */
  roads?: VillageRoads;
  /**
   * Otisk pevných cest a čtverců polí, pro který naposledy platí plocha dílů pod cestami
   * (`roadFieldsDay` – roads.md a fields.md, Cesta přes pole); chybí = ještě se nepočítala.
   */
  roadLandKey?: number;
  /**
   * Zbytky jam po zaniklých obydlích (population.md – Chátrání a přestavba, Po zániku) – zarůstají
   * RUIN_YEARS let, pak zmizí (ruins.ts). Chybí = žádné (i u vsí uložených před nimi).
   */
  ruins?: DwellingRuin[];
  /**
   * Jámy po kopání rudy kovářů a hlíny hrnčířů (crafts.md – Uhlí a ruda kováře, Hlína hrnčíře) –
   * zarůstají SMITH_SUPPLY.pitYears let, pak zmizí. Chybí = žádné (i u vsí uložených před rudou).
   */
  orePits?: OrePit[];
  /**
   * Milířiště po rozebraných milířích uhlířů (crafts.md – Milíř u skácených buků): černá kruhová
   * plocha uhlíkaté zeminy – zarůstá CHARCOAL_BALANCE.remnantYears let, pak zmizí. Jen vzhled.
   * Chybí = žádná.
   */
  kilnRemnants?: KilnRemnant[];
  /**
   * Opuštěné zemnice uhlířů u milířů (workshops.md – Uhlíř – zemnice u milíře) – nahrazené novou
   * zemnicí nebo po zániku dílny uhlíře: chátrají BURNER_CAMP.abandonedYears let, pak zmizí. Do té
   * doby brání stavbám a pěšina je obchází. Chybí = žádné.
   */
  campRemnants?: CampRemnant[];
  /**
   * Spotřeba uhlí kovářů (crafts.md – Rovnováha uhlíř – kovář) – klouzavě za posledních
   * CHARCOAL_BALANCE.windowDays dní; podle ní uhlíř začne další milíř a kovář si drží zásobu.
   * Měří se jen ve vsi s uhlířem; chybí = ještě se neměřila.
   */
  charcoalUse?: CharcoalUse;
  /**
   * Les vsi – čtverce polí, které zarostly lesem a z pole vypadly (fields.md – Zarůstání). Chybí
   * = žádný (i u vsí uložených před zarůstáním).
   */
  woods?: VillageWood[];
  /**
   * Náletové stromy opuštěných sadů (orchard.md – Zdivočelý sad). Chybí = žádné (i u vsí bez
   * opuštěného sadu).
   */
  wildTrees?: WildTree[];
  /**
   * Dvorec vojvody (trade.md – Dvorec vojvody): id obydlí (= domácnosti), které je dvorcem vsi –
   * v nové vsi první zemnice zakladatelů, ve starší vsi nejstarší obydlí (`withManor`). Odtud jdou
   * vylepšení vsi. `null` = ves bez dvorce (dvorec zanikl, role nepřeskakuje – manor.md – Jeden dvorec,
   * pevná budova). Chybí u vsí uložených dřív – doplní ho `withManor` nebo první dopočítaný den.
   */
  manorId?: number | null;
  /**
   * Dočasně ubytované domácnosti (demolition.md – Obydlí s obyvateli): obyvatelé opuštěného nebo
   * zbouraného obydlí bydlí v cizích obydlích (`Person.dwellingId` = hostitel). Záznam drží, kdo
   * patří k jaké domácnosti a kam se má nastěhovat první – do nového obydlí. Chybí = nikdo.
   */
  displaced?: DisplacedHousehold[];
  /**
   * Stavební huť (stone-masonry.md – Stavební huť): okruh, mistři a kněží na cestě. Chybí = ves
   * huť nepozvala (i starší vsi, převod netřeba).
   */
  lodge?: Lodge;
  /** Dostavěné kostely vsi (churches.md); chybí = žádný. */
  churches?: readonly Church[];
  /**
   * Režim vojvodovy rodiny (lord.md – Zakládání vsi, Kdy jde rodina na pole): chybí = rodina
   * pracuje jako ostatní (ves má málo dospělých mimo rodinu, i starší ves před výcvikem).
   */
  lord?: LordState;
  /**
   * Pokrytí péče o koně dnes 0–1 (horses.md – Péče): kolik z hodiny na koně dala práce vsi – bez
   * péče výcvik koně stojí. Chybí = ves bez koní.
   */
  horsesCaredToday?: number;
  /**
   * Dostali jezdečtí koně dnes obilí (horses.md – Krmení)? Lidé napřed – když ves šetří, nebo obilí
   * do sklizně nevystačí lidem i koním, koně ho nedostanou (seno 7 kg, výcvik polovičním tempem).
   * Chybí = ves bez koní.
   */
  horsesFed?: boolean;
  /**
   * Kování jezdeckých koní (horses.md – Kování): den posledního kování celé vsi; další termín
   * `lastDay + HORSE_SHOEING.everyDays`. Vznikne první den, kdy ves má jezdecké koně (termín se
   * počítá od něj – i u starších vsí), a zanikne, když je ves nemá. Chybí = ves bez jezdeckých koní.
   * `asked` – dotaz na kováře souseda, který čeká (markets.md – Rozhodnutí plánu 3, bod 9): klíč
   * dotazu, ves a do kdy čeká (`untilDay` – den, kdy by kovář dorazil, + pobyt na trhu), den okolí
   * dotazu (`nearbyDay`) a vsi, které se ve stejném okolí ptaly dřív a kováře neposlaly (`tried`);
   * kování ho smaže. Chybí = žádný dotaz.
   */
  shoeing?: {
    lastDay: number;
    asked?: {
      key: string;
      villageId: string;
      name: string;
      untilDay: number;
      nearbyDay?: number;
      tried?: string[];
    };
  };
  /** Zemské stezky k sousedům (trade.md – Zemská stezka); chybí = žádné. */
  trails?: Trail[];
  /** Obchod se sousedy – zásoby a poptávka sousedů a výpravy (trade.md – Obchod); chybí = nic. */
  trade?: VillageTrade;
  /**
   * Trh vsi (markets.md – Pravidla 3, Rozhodnutí plánu 2) – ceny, výpravy na trhu a paměť příjezdů
   * obchodníků. Vznikne s první výpravou nebo s prvními kupci, kteří přijedou; chybí = nic.
   */
  market?: VillageMarket;
  /**
   * Zastávky dálkových stezek ve vsi (markets.md – Rozhodnutí plánu 4, bod 5) – z nich se počítá, kdy
   * přijedou cizí kupci (`merchantVisits`). Chybí = ještě nezjištěno, [] = mapa bez stezky. Nese seed
   * stezky, klientovi se nikdy neposílá.
   */
  merchantStops?: MerchantStop[];
  /**
   * Den, od kterého kupci přijíždějí jen s dálkovými karavanami (plán mostů – Rozhodnutí plánu 11
   * a 23; Martin 4. 12. 2026: „budou se zastavovat v každé vsi na trase“) – ze schránky
   * (`merchants-arrive`); dny před ním podle jízdního řádu zastávek (`merchantVisits`). Převod
   * načtení `merchant-caravans`. Chybí = vždy jízdní řád (ves bez světa karavan – testy, kalibrace).
   */
  merchantsFromInbox?: number;
  /**
   * Vyúčtování kupců karavan, kteří z trhu vsi odjeli (plán kupecké ekonomiky 2026-12-06 –
   * Rozhodnutí plánu 12; `departVisitors`): ves je drží `CARAVANS.ledgerDays` dní od odjezdu,
   * starší smaže s dalším odjezdem; souhrn vsi je nese světu karavan. Chybí = žádné.
   */
  caravanLedger?: CaravanLedgerEntry[];
  /**
   * Obilí, které ves sní místo masa, sýra a luštěnin prodaných kupcům karavany (`trade/trip-food-owed.ts`
   * – Martin 7. 12. 2026, Otázka 1 plánu kupecké ekonomiky; návrh Clauda): `grainKg` ke dni `day`,
   * ubývá rovnoměrně do konce masa. Není nazbyt (`grainSpareKg`). Chybí = nic.
   */
  tripFoodOwed?: { day: number; grainKg: number };
  /**
   * Mýto vsi za herní rok `year` (markets.md – Mýto a cesty karavan; plán mostů – Rozhodnutí plánu
   * 5 a 7): vybráno `coins` mincí, `paid` karavan zaplatilo, `turned` se otočilo. Nový rok začne
   * od nuly; chybí = letos ani dřív žádná karavana u mýta.
   */
  toll?: VillageToll;
  /**
   * Rok, od kterého ves novinku zná (discoveries.md – Kdo novinku zná) – z políčka mapy ve světě
   * (`VillageRepository.discoveriesOf`); jednou známou novinku ves neztratí. Chybí (celé nebo
   * novinka) = prostřední rok vzniku `DISCOVERY_YEARS` (testy, kalibrace, ves ještě nenačtená).
   */
  discoveries?: Partial<Record<Discovery, number>>;
  /**
   * Zprávy, které ves zná (news.md – Co je zpráva; plán zpráv 2026-12-08 – Úloha 1): novinky,
   * přepadení karavan a mor v cizích vsích, každá ode dne, kdy ji ves poznala – jen událostí
   * schránky `tidings` (`hearTidings`). Seřazené podle klíče (`tidingKey`). Novinku ze zprávy ves
   * zná od `since`, i když rok mapy v `discoveries` je pozdější (`discoveryDayOf`). Chybí = žádné.
   */
  tidings?: Tiding[];
  /**
   * Stopy přepadení karavan na mapě vsi, o kterých ves ještě neví (news.md – Přepadení karavany,
   * bod 2; Martin 8. 12. 2026: „ves se to dozví až když kolem místa přepadení někdo projde“):
   * zpráva (`fact`) a místo boje na mapě (m). Přibudou událostí schránky `raid-traces`; ves se
   * zprávu dozví první den, kdy je někdo z jejích lidí do `TIDINGS.traceReachM` od místa
   * (`raidTracesDay`), stopy starší než `TIDINGS.raidDays` zmizí. Chybí = žádné.
   */
  raidTraces?: { fact: Extract<TidingFact, { kind: 'raid' }>; x: number; z: number }[];
  /** Kolik zbroje má ves ještě koupit od cizích kupců (Rozhodnutí plánu 4, bod 15) – celé kusy; chybí = nic. */
  armsOrder?: Partial<Record<ArmsGood | ArcheryGood, number>>;
  /** Kolik otroků ves nabízí na svém trhu (markets.md – Rozhodnutí plánu 5, bod 8) – celé; chybí = žádní. */
  slavesForSale?: number;
  /**
   * Odchozí schránka vsi (markets.md – Pravidla 3, Rozhodnutí plánu 2, bod 6): zprávy pro jiné
   * vsi – příjezd výpravy na cizí trh a výsledek trhu pro výpravu, která odjela. Vsi se dopočítávají
   * zvlášť, proto zprávu zapíše do schránky cílové vsi až server po uložení vsi a doručené smaže.
   * Chybí = prázdná.
   */
  outbox?: VillageMail[];
  /**
   * Zprávy na pivo o jiných vsích (markets.md – Pravidla 8): jedna na ves, novější vyhrává – od
   * obchodníků, kteří přijeli k nám, a od vlastních výprav s cenami trhu. Chybí = žádné.
   */
  news?: VillageNews[];
  /**
   * Okolí vsi (markets.md – Rozhodnutí plánu 3, bod 1): snímek vsí na 8 sousedních mapách z události
   * schránky `nearby` – další snímek ho celý nahradí. Chybí = ves okolí nezná.
   */
  nearby?: VillageNearby;
  /**
   * Zakázky vsi u řemeslníků jiných vsí (markets.md – Rozhodnutí plánu 3, bod 6) – jedna na ves
   * hostitele a zboží, z výsledků výprav a ohlášení `order-ready`. Chybí = žádné.
   */
  orders?: PlacedOrder[];
  /** Vozy vsi (wagons.md – Vůz) – vyrábí je tesař; chybí = žádné. */
  carts?: Cart[];
  /** Monoxyly vsi (boats.md) – vyrábí je tesař; chybí = žádný. */
  boats?: Boat[];
  /** Dostavěná mola (boats.md – Molo jen u vsi); chybí = žádné. */
  piers?: Pier[];
  /** Mosty přes vodní toky (bridges.md); zaniklé mají `goneDay`; chybí = žádné. */
  bridges?: Bridge[];
  /**
   * Kolik člunů ves chce (boats.md – Zbytek podle vozů, Kolik člunů) – rok provozu člunů, který
   * běží, a loňský; chybí = ves molo dosud neměla.
   */
  boatDemand?: BoatDemandState;
  /**
   * Nejnižší id, které smí dostat příští vůz (markets.md – Rozhodnutí plánu 3, bod 4): vůz prodaný
   * na trhu své id nepustí zpět. Vzniká prodejem vozu; chybí = největší id + 1.
   */
  nextCartId?: number;
  /**
   * Nákupy výrobků řemeslníků u sousedů na cestě (crafts.md – Nákup u sousedů); chybí = žádný.
   */
  purchases?: CraftPurchase[];
  /**
   * Ves je opuštěná (migration.md – Odchod do nové vsi): odešli z ní všichni lidé. Dál se
   * nesimuluje, obydlí se rozpadají podle dne odchodu (`abandonedVillageAt`). Žijící ves ho nemá.
   */
  abandonedDay?: number;
  /**
   * Lidé jsou na cestě na novou mapu (migration.md – fáze 4): ves ještě nestojí, nesimuluje se;
   * po příjezdu hráč umístí první zemnici (`settleJourney`). Založená ves ho nemá.
   */
  journey?: VillageJourney;
  /**
   * Rod vojvody (lord.md – Rod vojvody, fáze 1): dnešní vojvoda a vojvodové po sobě. Chybí – ves
   * uložená před rodem (`withDynasty` ji převede); `lords` prázdné – ves bez rodu (chová se jako
   * před rodem, končí jen vymřením).
   */
  dynasty?: DynastyState;
  /** Dovednosti nad stropem lovu (70) už jednou stažené na 70 (war.md – Síla; `withArmsCaps`). */
  armsCapped?: true;
  /** Luky mužů rodu už jednou zapsané (`withArcheryBows` – archery.md – Pravidla 9); chybí – ves před lukem. */
  archeryBows?: true;
  /**
   * Ves zůstala bez muže rodu a čeká na vojvodu z jiné vsi rodu (seniorate.md – Ves bez muže rodu –
   * dosazení vojvody): `sinceDay` = den, od kterého je bez vojvody; `appointee` = muž, který už
   * vyrazil (ves, kde žil, jeho číslo tam a den příjezdu). Chybí – ves nic nečeká (i starší vsi,
   * `withAwaitingLord` je převede jednou).
   */
  awaitingLord?: AwaitingLord;
  /**
   * Muži rodu, kteří do vsi přišli z jiné vsi rodu a dostali nové místní id (dosazení vojvody,
   * postoupení vsi) – podle toho hráčův rod najde svého muže (`followLineMoves`). Nejnovější
   * poslední, zachovává se `LINE_MOVES_KEPT` záznamů.
   */
  lineMoves?: LineMove[];
  /**
   * Kolikrát ves přešla na nového držitele (převzetí převodu – `forNewHolder`; vzdání, postoupení,
   * odúmrť). Příchod mužů rodu (`lord-arrives`, `noble-arrives`) nese epochu cílové vsi z doby
   * odeslání – jiná epocha = muž patří k rodu, který ves už nedrží, a přijde jako obyčejný člověk
   * (`isHolderArrival`). Chybí – 0 (ves držitele nezměnila).
   */
  holderEpoch?: number;
  /**
   * Ves řídí povýšený vesničan (vassalage.md – Povýšení vesničana): NPC rod `houseId` a číslo jeho
   * hlavy ve vsi. Ves dál patří hráči, rod hráče v ní nemá své muže (senior ani dosazení vojvody ji
   * nepočítá). Chybí – ves řídí rod hráče.
   */
  nobles?: { houseId: string; headId: number };
  /**
   * Správce vsi (steward.md – Stav správce): zapnutý, značka „postavil správce“, plán. Chybí –
   * správce vypnutý (`withSteward` ji převede).
   */
  steward?: StewardState;
  /**
   * Den nájezdu (war.md – Ves během nájezdu nepracuje): poslední den, kdy bylo na mapě vsi cizí
   * vojsko – lidé se ten den skrývají a ves nepracuje (`raidHiding`). Zapisuje ho schránka
   * (`raid-day`) na začátku dne; chybí – ves nájezd nezažila.
   */
  raidDay?: number;
  /**
   * Posel z jiné vsi rodu, kterou prošlo cizí vojsko (war.md – Obránci, Kdy): ves se podle postoje
   * zachová dřív, než vojsko spatří (`planDefense` – `warned`), u tažení `campaignId`. Zapisuje
   * schránka (`army-seen`); chybí – žádný posel.
   */
  armySeen?: ArmySeen;
  /**
   * Ves na útěku (war.md – Varování, poslové a útěk do hradiště): lidé odešli do hradiště nebo do
   * lesa a ještě se nevrátili. Zapisuje schránka (`refuge-depart`), maže návrat (`refuge-back`);
   * chybí – nikdo neutekl.
   */
  refuge?: VillageRefuge;
  /**
   * Uprchlíci z jiných vsí v útočišti této vsi (hradiště – tamtéž): jejich zásoby a stádo podle
   * skupiny. Zapisuje schránka (`refuge-arrive`); chybí – žádní.
   */
  refugeStays?: RefugeStay[];
  /**
   * Uprchlíci na cestě z hradiště domů, jejichž událost návratu se ještě nezapsala (`RefugeLeaving`);
   * chybí – nikdo.
   */
  refugeLeaving?: RefugeLeaving[];
  /**
   * Klíč založení vsi ze schránky odchodu syna (`settleStewardDepartures` – mateřská ves a id
   * záznamu): podle něj úložiště ves nezaloží dvakrát. Simulace ho nečte. Chybí – ves vznikla jinak.
   */
  origin?: string;
  /**
   * Ves založili osadníci z jiné vsi rodu (family-tree.md – Příbuzní v jiné vsi rodu): mateřská ves
   * a první id číslování této vsi – osadníci si nesou id z mateřské vsi, takže id menší než
   * `firstId` (i otec a matka) patří číslování mateřské vsi. Zapisuje odchod (`travellingVillage`),
   * simulace ho nečte. Chybí – ves vznikla jinak (i vsi založené před rodokmenem).
   */
  foundedFrom?: FoundedFrom;
  /**
   * Ves sdílí mapu s druhou vsí (docs/code/village-core.md – Dvě vsi na jedné mapě). Chybí = jediná
   * ves na mapě (každá dnešní ves).
   */
  mapShare?: MapShare;
}

/** Podíl vsi na sdílené mapě (`VillageState.mapShare`). */
export interface MapShare {
  /** Id této vsi (village.id). */
  villageId: string;
  /** true = ves drží mapu (sídlo bez odkazu) a pouští kroky mapy. */
  host: boolean;
}

/** Odkud ves vzešla (`VillageState.foundedFrom`). */
export interface FoundedFrom {
  villageId: string;
  firstId: number;
}

/** Rod vojvody ve vsi (lord.md – Rod vojvody). */
export interface DynastyState {
  /** Id dnešního vojvody (muž rodu); null – vojvoda není. */
  lordId: number | null;
  /** Vojvodové po sobě – pro kroniku rodu (kronika vsi se ořezává). */
  lords: LordRecord[];
  /** Den, kdy rod vymřel po meči (lord.md – Konec rodu); chybí – rod žije. */
  endedDay?: number;
  /**
   * Pojmenovaní muži rodu, kteří odešli (zemřeli) – jméno a otec; z nich se bere jméno po dědovi
   * či strýci (absence.md – Jména synů). Nejvýš `DECEASED_NAMES_MAX` nejnovějších; chybí – žádný.
   */
  deceased?: DeceasedLineMan[];
}

/** Zemřelý pojmenovaný muž rodu v `DynastyState.deceased`. */
export interface DeceasedLineMan {
  id: number;
  name: string;
  fatherId?: number;
}

/**
 * Přesun muže rodu do vsi: odkud (ves a číslo osoby) a pod jakým číslem tu žije; otec a matka
 * muže ve vsi `fromVillageId` (family-tree.md – Příbuzní v jiné vsi rodu – rodiče se při přesunu
 * zapomenou). Rodiče chybí – muž je neměl, nebo přesun z doby před rodokmenem.
 */
export interface LineMove {
  fromVillageId: string;
  fromPersonId: number;
  personId: number;
  day: number;
  fatherId?: number;
  motherId?: number;
}

/** Čekání vsi bez muže rodu na vojvodu z jiné vsi (`VillageState.awaitingLord`). */
export interface AwaitingLord {
  sinceDay: number;
  appointee?: {
    fromVillageId: string;
    personId: number;
    arrivesDay: number;
    /**
     * Vyslanec je povýšený vesničan NPC rodu `houseId` (vassalage.md – Povýšení vesničana): přerušené
     * povýšení dokončí dosazení jako příchod povýšeného (`noble-arrives`), ne vojvody rodu. Chybí –
     * muž rodu.
     */
    houseId?: string;
  };
}

/** Vojvoda v kronice rodu – od kterého dne do kterého vládl (`toDay` chybí – vládne). */
export interface LordRecord {
  id: number;
  name?: string;
  fromDay: number;
  toDay?: number;
}

/** Cesta lidí na novou mapu – směr, den odchodu a příjezdu (migration.md – fáze 4). */
export interface VillageJourney {
  direction: Direction8;
  departedDay: number;
  /** Den příjezdu – od něj hráč umisťuje první zemnici. */
  arrivalDay: number;
  /**
   * Vůdce odchodu (lord.md – Dělení vsi: syn vojvody, nebo vojvoda s celou vsí) – po založení vsi
   * je jejím vojvodou (`Settlers.lordId`). Chybí = nejstarší muž rodu mezi osadníky.
   */
  lordId?: number;
  /** Ves založí syn (`Settlers.stewarded`) – správce od založení; chybí = vypnutý. */
  stewarded?: true;
  /**
   * Odešla celá ves (`Settlers.whole` – migration.md, Co si vezmou): nese s sebou úplně vše – zásoby
   * a vybavení, všechny vozy a koně. Chybí = jen část lidí (i vsi na cestě z doby před 25. 11. 2026).
   */
  whole?: true;
  /**
   * Osadníci odešli z vsi s morem a nesou ho (disasters.md – Mor; plán nákaz 2026-12-04 – Úloha 11):
   * první den bez moru. Založí-li ves dřív, nakazí se všechny domácnosti (`settlersBringPlague`).
   * Chybí – nenesou.
   */
  plagueUntil?: number;
}

// --- dvorec, zemská stezka a obchod (trade.md) ----------------------------------------------

/**
 * Osm směrů od vsi ke kraji mapy – sever je +z, východ +x (trade.md – Zemská stezka); stejné
 * směry jako původ nevěst z okolí (`NeighborDirection` – kinship.md).
 */
export type Direction8 = NeighborDirection;

/**
 * Úsek zemské stezky – pevná cesta (`Road`), po které stezka vede, na jaký stupeň se při stavbě
 * vylepší (upravená, nebo hať a lávka přes mokřinu a brod) a práce na něm (člověkodny i s kácením
 * dřeva hatě).
 */
export interface TrailPiece {
  roadId: number;
  grade: Exclude<RoadGrade, 'trodden'>;
  manDays: number;
}

/**
 * Zemská stezka (trade.md – Zemská stezka): od dvorce ke kraji mapy ve směru `direction`. Osa je
 * uložená jako pevné cesty `pieces` (od vsi ven); stavba je vylepšení cesty (`Construction.trail`)
 * po úsecích od vsi ven. Hotová stezka (`builtDay`) otevře obchod se sousedem v tom směru.
 */
export interface Trail {
  id: number;
  direction: Direction8;
  pieces: TrailPiece[];
  /** Délka osy od dvorce ke kraji mapy (m). */
  lengthM: number;
  /** Den zadání stavby. */
  startedDay: number;
  /** Den dostavění; dokud se staví, null. */
  builtDay: number | null;
}

/** Režim vojvodovy rodiny (lord.md) – uložený kvůli hysterezi, ať rodina nekmitá den po dni. */
export interface LordState {
  /** Rodina cvičí místo práce (`familyTrains` s hysterezí); chybí = pracuje jako ostatní. */
  trains?: true;
}

/** Vystěhovaná domácnost (`VillageState.displaced`). */
export interface DisplacedHousehold {
  /** Původní domácnost = id obydlí, ze kterého se lidé vystěhovali. */
  household: number;
  /** Den vystěhování – nejstarší záznam se nastěhuje první. */
  day: number;
  /** Lidé a obydlí, kde teď bydlí (hostitel). */
  people: { id: number; host: number }[];
}
