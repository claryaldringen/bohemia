// Schránka vsi – jediná cesta, jak cizí věc (jiný hráč, svět) změní ves (docs/code/village-core.md
// – Schránka vsi). Událost má herní den a tělo; dopočet ji použije na začátku jejího dne, před
// simulací dne (`advanceVillageSteps`). Výsledek tak nezávisí na tom, po jakých kouscích se ves
// dopočítá – události dne patří k tomu dni, ne k dopočtu.

import { settleAppointee, type AppointeeParty } from '../people/appoint-lord';
import { baptizeVillage, type RodBaptism } from '../people/baptism';
import { cutBridge } from '../bridges/bridge';
import { igniteDwelling } from '../disasters/fire';
import { applyChurchPlunder, igniteChurch, type ChurchPlunder } from '../disasters/church-fire';
import { deriveSeed } from '../../landscape/random';
import { destroyStructure, mergeStructureDestroyed } from '../disasters/structure-fire';
import type { HouseStock } from './house-stores';
import type { ChurchStock } from './church-stores';
import { cloneState } from './clone';
import { applyPlagueNews } from '../disasters/plague-news';
import { bringPlagueHome, journeyBringsPlague } from '../disasters/plague-carriers';
import { isVillageClosed, patrolClosure, quarantineReturn } from '../disasters/village-closed';
import { settleNoble } from '../../vassalage/ennoble';
import { dismissGuests, endAway, hostGuests, sendAway } from '../../vassalage/guests';
import { receiveShipment } from '../../vassalage/shipment';
import { grainForTravelKg } from '../../vassalage/spare';
import { applyJourneyHorse } from '../livestock/horses-out';
import { answerSmithAsk } from '../livestock/smith-visit';
import { answerKinAsk } from '../people/kin-match';
import { applyJourneyCasualty } from '../wildlife/beast-casualty';
import { applyHuntResult, endHuntAway } from '../wildlife/hunt';
import { stewardGates } from '../fortification/gate-state';
import { pruneThreats } from '../fortification/threat';
import {
  applyArmyCasualty,
  applyCampaignReturn,
  applyFortificationBreach,
  applyGuardLosses,
  applyLineManFell,
  applyRaidResult,
  type CampaignReturn,
  type GuardLosses,
  type RaidResult,
} from '../../war/raid-apply';
import {
  applyCaptiveHoused,
  applyCaptiveReconciled,
  applyCaptiveReturns,
  applyCaptiveSettled,
  applyCaptiveSold,
  applyCaptivesTaken,
  releasePrisoner,
  type CaptiveHoused,
  type CaptiveReconciled,
  type CaptiveReturns,
  type CaptiveSettled,
  type CaptiveSold,
  type CaptivesTaken,
} from '../../war/captives';
import { applyBuildingTaken, mergeBuildingTaken, type BuildingTaken } from './building-taken';
import { applyHousePlunder, mergeHousePlunders, type HousePlunder } from '../../war/plunder-apply';
import { personHasBow } from '../../war/fight-strength';
import { WAR } from '../../war/rules-war';
import {
  applyMessengerBack,
  applyMessengerCaught,
  applyMessengerOut,
  applyRefugeArrive,
  applyRefugeBack,
  applyRefugeCaught,
  applyRefugeDepart,
  applyRefugeHidden,
  applyRefugeJoined,
  herdIn,
  unitsHome,
  takeGrain,
} from '../fortification/state/refugees';
import { markOrderReady } from '../trade/craft-orders';
import { joinMarket } from '../trade/market';
import { applyGroupTrade, earnGroupTrade, payGroupTrade } from '../trade/group-trade-apply';
import { caravanMerchantsArrive, caravanTurned, tollPaid, tollSpent } from '../trade/merchants';
import { receiveStranded } from '../trade/market-people';
import { applyMarketResult } from '../trade/market-trip';
import { applyNearby } from '../trade/nearby';
import type { TidingFact } from '../../world/tidings';
import { hearTidings } from './tidings';
import { noteRaidTraces } from './raid-traces';
import { addCart } from '../crafts/carts';
import { applyMoveOut, moveHouseholdInto, settleHousehold } from '../people/household-move';
import { admitsGuests, guestsBringPlague, receiveGuestsPlague } from '../disasters/plague-trips';
import type {
  AwayKind,
  CartKind,
  CaravanHandout,
  ChronicleEvent,
  FlightMode,
  Guest,
  HerdSpecies,
  HuntResult,
  MarketMailBody,
  Person,
  PersonRef,
  RefugeePerson,
  RaidLoot,
  ShipmentBody,
  AttackedStructureRef,
  BuildingGoods,
  ThreatSignal,
  TollPlace,
  TradeGoods,
  VillageNearby,
  VillageState,
} from '../types';

/**
 * Tělo události schránky – diskriminovaná unie podle `kind`. Další druhy přidají pozdější
 * mechaniky (vazalství, zásilky, válka); `applyEvent` je musí obsloužit (kontrola vyčerpání).
 */
export type VillageEventBody =
  /** Zápis do kroniky vsi – den zápisu je den použití události. */
  | { kind: 'chronicle'; event: ChronicleEvent }
  /**
   * Dosazený vojvoda z jiné vsi rodu dorazil s rodinou a jídlem (seniorate.md – dosazení vojvody;
   * `settleAppointee`). Ves, která mezitím vojvodu má, družinu přijme jako ostatní muže rodu.
   */
  | {
      kind: 'lord-arrives';
      party: AppointeeParty;
      fromVillageId: string;
      /** Epocha držitele cílové vsi při odeslání (`holderStamp`; chybí – 0). */
      holderEpoch?: number;
      /**
       * Zprávy vsi `fromVillageId` v den odchodu (news.md – Pravidla 2: stěhování; `movingTidings`)
       * – ves je slyší v den příjezdu (zdroj `movers`). Chybí – žádné (ves mimo zprávy, příjezd
       * z doby před změnou).
       */
      tidings?: TidingFact[];
    }
  /**
   * Povýšený vesničan z jiné vsi rodu dorazil s rodinou do vsi bez vojvody (vassalage.md –
   * Povýšení vesničana; `settleNoble`) – ves řídí NPC rod `houseId`.
   */
  | {
      kind: 'noble-arrives';
      party: AppointeeParty;
      houseId: string;
      fromVillageId: string;
      /** Epocha držitele cílové vsi při odeslání (`holderStamp`; chybí – 0). */
      holderEpoch?: number;
      /** Zprávy vsi `fromVillageId` v den odchodu – jako `lord-arrives`. Chybí – žádné. */
      tidings?: TidingFact[];
    }
  /**
   * Zásilka od jiného hráče dorazila (vassalage.md – Doprava a cílová ves; `receiveShipment`) –
   * zboží, dobytek a lidé z jiné vsi, v cílové dostanou nová místní id.
   */
  | { kind: 'shipment'; shipment: ShipmentBody }
  /**
   * Signál hrozby (fortifications.md – Hrozba; zapisuje ho válka): nájezd, cizí vojsko, válka.
   * Ves ho zapíše do `VillageState.threats` a zapomene po 50 letech; stejný signál dvakrát se
   * nezapisuje. Konec války (`endDay`) doplní signál `war` téže války (shodný `day`).
   */
  | { kind: 'threat-signal'; signal: ThreatSignal }
  /**
   * Hosté z jiné vsi přišli na čas (plán 2026-11-03 – rozhodnutí 11; vassalage.md – Lidé a robota):
   * ves je zapíše do `VillageState.guests` (`hostGuests`) – jedí z jejích zásob a pracují jí, odejdou
   * v pevný den (`returnHome`). Osoby zůstávají ve stavu domovské vsi `fromVillageId`. `plague` –
   * hosté vyrazili z vsi s morem a ještě ho nesou (plán nákaz 2026-12-04 – Úloha 9; `arriveGuests`).
   */
  | {
      kind: 'guests-arrive';
      fromVillageId: string;
      fromName: string;
      guests: Guest[];
      plague?: true;
      /**
       * Zprávy domovské vsi hostů v den odchodu (news.md – Pravidla 2; plán zpráv – Úloha 7) – ves
       * je slyší (zdroj `guests`), i když hosty nepřijme. Chybí – žádné.
       */
      tidings?: TidingFact[];
    }
  /**
   * Ochrana odvolána (vassalage.md – Ochrana vojskem): hosté `guests` druhu `away` ves opustí
   * na začátku dne (`dismissGuests`).
   */
  | { kind: 'guests-leave'; away: AwayKind; guests: PersonRef[] }
  /**
   * Muži pryč do odvolání (ochrana) mají den návratu (`endAway`): lidé s `away.refId` = `refId`
   * bez dne návratu se vrátí na začátku dne `untilDay` (`returnHome`). Výprava (expeditions.md)
   * vrací lidi po hloučcích – `personIds` jsou id lidí hloučku, který došel domů (`endAway`
   * je vrátí, ostatní s týmž `refId` zůstávají pryč); chybí = všichni s `refId` (ochrana, starší
   * události). `deserted` – dezertéři z tažení (war.md – Dezerce; kronika „Z tažení utekl domů…“).
   * `plague` – výjezd nese mor (plán nákaz 2026-12-04 – Úloha 11; `awayEnds`).
   */
  | {
      kind: 'away-ends';
      refId: string;
      untilDay: number;
      personIds?: number[];
      /**
       * Vozy výpravy `refId`, které se vrací s lidmi `personIds` (groups.md – bod 4; Úloha B2); bez
       * `personIds` se vrací všechny vozy výpravy.
       */
      cartIds?: number[];
      deserted?: true;
      plague?: true;
      /**
       * Toulce vracených lidí s lukem, kteří nemají plný (id osoby → šípy; archery.md – Pravidla
       * 6.19; plán luku – Úloha 5a a 5b): ves je zapíše (`bringQuivers`) výpravě i tažení (dezertéři),
       * kdo s lukem v mapě není, má plný.
       */
      quivers?: Record<string, number>;
    }
  /**
   * Šelma napadla muže výjezdu v hustém lese (lord-control.md – Nebezpečí; `applyJourneyCasualty`):
   * zraněný 60 dní nepracuje jako po lovu, zabitý zemře a nástupnictví běží běžnou cestou. `army` –
   * člověk hlídky v boji s vojskem (patrols.md – Vojsko proti hlídce; `applyArmyCasualty`).
   */
  | {
      kind: 'journey-casualty';
      journeyId: string;
      personId: number;
      outcome: 'wounded' | 'dead';
      by: 'bear' | 'wolves' | 'army';
    }
  /**
   * Výjezd vojvody s morem stojí na mapě vsi (plán nákaz 2026-12-04 – Dluhy; `journeyBringsPlague`):
   * nakazí se domácnost ze seedu vsi a dne, zavřená ves nic. `fromName` – domovská ves výjezdu.
   */
  | { kind: 'journey-plague'; journeyId: string; fromName?: string }
  /**
   * Neozbrojený člověk výpravy `journeyId` se nastěhoval do obydlí `dwellingId` této vsi
   * (village-conquest.md – Odzbrojit a nastěhovat se; `moveHouseholdInto`): s ním celá domácnost.
   */
  | {
      kind: 'moved-in';
      journeyId: string;
      personId: number;
      dwellingId: number;
      /** Toulce lidí z výpravy (id osoby → šípy) – nastěhovaný odevzdá skutečný toulec; chybí – jak je ve vsi. */
      quivers?: Record<string, number>;
    }
  /**
   * Neozbrojený člověk výpravy `journeyId` se nastěhoval do obydlí `dwellingId` jiné vsi rodu
   * `toVillageId` (`toName`; `applyMoveOut`): jeho domácnost doma odejde s poměrným dílem zásob a zvířat
   * a ves pošle poštu `household-arrives` na `arrivesDay`. Kůň zůstane v ohradě, `quivers` (id osoby
   * → šípy) jako u `away-ends` vrátí toulec.
   */
  | {
      kind: 'move-out';
      journeyId: string;
      personId: number;
      toVillageId: string;
      toName?: string;
      dwellingId: number;
      arrivesDay: number;
      quivers?: Record<string, number>;
      /** Kořist, kterou nastěhovaný nesl (`takeMembersLoot`) – dorazí s rodinou; chybí – žádná. */
      loot?: RaidLoot;
      /**
       * Epocha držitele cílové vsi, když se nastěhoval (`holderStamp`); převezme-li ves mezitím jiný
       * držitel, muži rodu přijdou jako obyčejní lidé (`isHolderArrival`). Chybí – 0.
       */
      holderEpoch?: number;
    }
  /**
   * Kůň jezdce na výpravě (expeditions.md – Kůň; `applyJourneyHorse`): jezdec s `away` výpravy
   * `journeyId` jede na koni `horseId` z ohrady (kůň je venku – chov a porážka ho přeskočí);
   * `null` = sesedl doma, kůň je zase v ohradě. Idempotentní.
   */
  | { kind: 'journey-horse'; journeyId: string; personId: number; horseId: number | null }
  /**
   * Konec lovu výpravy `journeyId` (hunting.md – Pravidla 7; plán 2026-11-22-hunting – Rozhodnutí
   * 6; `applyHuntResult`): úlovek, výcvik, rány lovců a padlí koně. Výprava ho vydá jednou při
   * zabití nebo útěku zvířete (`ref` `journey:<id>:hunt:<huntId>` – druhé doručení zahodí schránka).
   */
  | { kind: 'hunt-result'; journeyId: string; huntId: number; result: HuntResult }
  /**
   * Útočníci lovu `huntId` výpravy `journeyId` dostali rozkaz ven – jsou zase běžná výprava a ves
   * je počítá jako pryč (`endHuntAway`; plán 2026-11-22-hunting – Rozhodnutí 3). Idempotentní.
   */
  | { kind: 'hunt-leave'; journeyId: string; huntId: number; personIds: number[] }
  /**
   * Den nájezdu (war.md – Ves během nájezdu nepracuje; plán 2026-11-03 – Úloha 6.7): cizí vojsko je
   * dnes na mapě vsi – lidé se skrývají a ves dnes nepracuje (`VillageState.raidDay`). Tažení ho
   * pošle na každý den, kdy na mapě stojí; den po odchodu vojska ves pracuje.
   */
  | { kind: 'raid-day'; campaignId: string }
  /**
   * Skupina výpravy `journeyId` přesekala pilíře dřevěného mostu `bridgeId` vsi (bridges.md –
   * Zničení ve válce; `journey-bridge.ts`): most se zřítil (`cutBridge`). Idempotentní.
   */
  | { kind: 'bridge-cut'; journeyId: string; bridgeId: number }
  /**
   * Skupina výpravy `journeyId` zapálila obydlí `dwellingId` vsi (groups.md – Rozhodnutí Martina
   * 31–35; `journey-burn.ts`): ten den požár jako náhodný (`igniteDwelling` → `fireDay`). Starší
   * událost (do 9. 12. 2026) může nést slámu a seno nanesené ke srubu – nepoužije se, stoh zůstane.
   * `left` – dům napřed vyplenili (groups.md – řádky 59 a 64; plán 2026-12-09-house-plunder – Úloha
   * 5): shoří s tím, co v něm zůstalo (kg, víno l), ne s podílem podle obyvatel; chybí – se zásobami
   * domu podle obyvatel. Idempotentní.
   */
  | {
      kind: 'building-fire';
      journeyId: string;
      dwellingId: number;
      left?: HouseStock;
      /**
       * Zapálení Útokem s Ctrl (plán Dobývání budov – Úloha 3): vybavení kromě jídla, které shoří
       * s budovou – výrobky a suroviny dílny, mince a zbroj dvorce (bez už vzatého); ves o ně
       * přijde stejně jako při `building-taken`. Chybí – shoří jen jídlo (`left`).
       */
      burned?: BuildingGoods;
    }
  /**
   * Skupina výpravy `journeyId` odnesla z domu `dwellingId` zásoby `food` (groups.md – řádky 59, 61
   * a 64; `applyHousePlunder`): ves o ně přijde hned, kronika „Nepřítel vyplenil dům.“ (za den
   * a dům jeden zápis).
   */
  | ({ kind: 'house-plunder' } & HousePlunder)
  /**
   * Skupina výpravy `journeyId` odvezla nebo snědla zásoby z budovy (plán Dobývání budov – Úloha 1;
   * `applyBuildingTaken`): ves o ně přijde hned, kronika „Nepřítel odvezl zásoby z …“ (za den
   * a budovu jeden zápis).
   */
  | ({ kind: 'building-taken' } & BuildingTaken)
  /**
   * Skupina výpravy `journeyId` odnesla z kostela `churchId` svíčky a víno (groups.md – řádky
   * 55–56; plán 2026-12-10-church-attack – Rozhodnutí plánu 2; `applyChurchPlunder`): ves o ně
   * přijde hned, kronika „Nepřítel vyplenil kostel.“.
   */
  | ({ kind: 'church-plunder' } & ChurchPlunder)
  /**
   * Skupina výpravy `journeyId` zapálila střechu kostela `churchId` (groups.md – řádky 34 a 55; plán
   * 2026-12-10-church-attack – Rozhodnutí plánu 9; `igniteChurch`): střecha se zřítí, svíčky a víno
   * kostela shoří (s `left` – kostel napřed vyplenili – jen to, co v něm zůstalo), oheň přeskočí na
   * domy. Idempotentní.
   */
  | { kind: 'church-fire'; journeyId: string; churchId: number; left?: ChurchStock }
  /**
   * Skupina výpravy `journeyId` zničila stavbu `ref` (plán 2026-12-10-wooden-fire – Úloha 2;
   * `destroyStructure`): ohrada zmizí a oheň přeskočí na domy, modla a svatyně se podetnou
   * (zbytek, štěstí pryč), u úseku a brány jen kronika – průlomy zapíše `fortification-breach`. `burned` = vypálená. Idempotentní.
   */
  | { kind: 'structure-destroyed'; journeyId: string; ref: AttackedStructureRef; burned?: true }
  /**
   * Posel z jiné vsi rodu, kterou cizí vojsko tažení `campaignId` prošlo (war.md – Obránci, Kdy):
   * ves se podle postoje zachová dřív, než vojsko spatří (`VillageState.armySeen`). Signál hrozby
   * pro správce jde zvlášť (`threat-signal` druhu `army-seen`).
   */
  | { kind: 'army-seen'; campaignId: string; fromVillageId: string }
  /**
   * Výsledek nájezdu v napadené vsi (war.md – Ztráty, Kořist; `applyRaidResult`): padlí, ranění,
   * odvedení a kořist ze zásob a stád.
   */
  | { kind: 'raid-result'; result: RaidResult }
  /** Tažení se vrátilo do vsi útočníka (`applyCampaignReturn`): muži, kořist, odvedení. */
  | { kind: 'campaign-return'; result: CampaignReturn }
  /**
   * Konec zajetí (propuštění nebo výkupné; `applyCaptiveReturns`): zajatec jde domů, věznitelova ves
   * ho přestane živit. Událost jde do obou vsí, každá použije svou stranu.
   */
  | ({ kind: 'captive-returns' } & CaptiveReturns)
  /**
   * Lidé vsi se vzdali lidem výpravy a jsou zajatci jednotky věznitele (`applyCaptivesTaken` – plán
   * 2026-12-08-captives-forest-herds, Úloha 4): osoba je pryč v zajetí, dokud nepřijde domů
   * (`captive-returns`) nebo nezemře.
   */
  | ({ kind: 'captives-taken' } & CaptivesTaken)
  /**
   * Zajatec jednotky výpravy vešel do domu vsi věznitele (`applyCaptiveHoused` – plán
   * 2026-12-08-captives-forest-herds, Úloha 7): bydlí v něm, jí ze zásob, jeho práce se připočte.
   */
  | ({ kind: 'captive-housed' } & CaptiveHoused)
  /** Zajatec vyšel z domu vsi věznitele (rozkaz, zánik domu, útěk) – ves ho přestane vést a živit. */
  | { kind: 'captive-left'; prisonerId: string }
  /**
   * Zajatec se po roce v domě věznitele smířil (`applyCaptiveReconciled` – Úloha 8 plánu
   * 2026-12-08-captives-forest-herds): jeho ves ho ztratí jako prodaného.
   */
  | ({ kind: 'captive-reconciled' } & CaptiveReconciled)
  /** Smířený zajatec se usadí ve vsi věznitele (`applyCaptiveSettled` – pohan otrok, křesťan svobodný). */
  | ({ kind: 'captive-settled' } & CaptiveSettled)
  /**
   * Věznitel prodal pohana kupcům (`applyCaptiveSold` – Úloha 9 plánu 2026-12-08-captives-forest-herds):
   * ves ho přestane vést a dostane mince za otroka.
   */
  | ({ kind: 'captive-sold' } & CaptiveSold)
  /** Muž rodu padl na tažení (war.md – Ztráty; `applyLineManFell`): smrt a nástupnictví. */
  | { kind: 'line-man-fell'; personId: number; campaignId: string }
  /**
   * Ztráty mužů vsi, kteří bránili jinou ves jako hosté z ochrany pánem (`applyGuardLosses`):
   * padlí (muž rodu – nástupnictví), ranění a zajatí.
   */
  | ({ kind: 'guard-losses' } & GuardLosses)
  /**
   * Průlom opevnění (fortifications.md – Prolomení; `applyFortificationBreach`): úseky se stavem 0,
   * obyvatelé je přestaví přednostně. `burned` – díly prolomené ohněm (scéna – ohořelý průlom),
   * `gatesBurned` – díly s vypálenou branou (věž nad ní shoří; Přechod hradby – Oheň); chybí = žádné.
   */
  | {
      kind: 'fortification-breach';
      fortificationId: number;
      segments: number[];
      burned?: number[];
      gatesBurned?: number[];
    }
  /*
   * Varování, poslové a útěk do hradiště (war.md; plán 2026-11-09 – Úloha 1 tvar, Úloha 7 aplikace
   * v `refugees.ts`).
   * `refId` = posel nebo skupina uprchlíků v tažení `campaignId` (`AlarmMessenger`, `AlarmFlight`).
   */
  /**
   * Posel vyběhl z vsi do hradiště `toVillageId` (na koni vsi, je-li `mounted`): osoba `personId`
   * je pryč (`away` druhu `messenger`).
   */
  | {
      kind: 'messenger-out';
      campaignId: string;
      refId: string;
      personId: number;
      toVillageId: string;
      mounted: boolean;
    }
  /** Posel se po doručení vrátil domů. */
  | { kind: 'messenger-back'; campaignId: string; refId: string; personId: number }
  /**
   * Vojsko posla chytilo: `killed` – padl, `led` – odveden (z vsi zmizí), `captured` – muž rodu
   * nebo šlechtic zajat do vsi `captorVillageId` (war.md – Vzdaní, zajetí a výkupné).
   */
  | {
      kind: 'messenger-caught';
      campaignId: string;
      refId: string;
      personId: number;
      fate: 'killed' | 'led' | 'captured';
      captorVillageId?: string;
      /**
       * Klíč zajetí (`guardPrisonerKey` – `<tažení>:<ves>:<osoba>`); chybí ve starších událostech –
       * pak `prisonerKey` (`<tažení>:<osoba>`).
       */
      prisonerId?: string;
    }
  /**
   * Lidé `people` odešli skupinou do hradiště `hostVillageId`, nebo (null) do lesa, s `carriedKg`
   * zásob a stádem `herd` – ves je odečte a zapíše `VillageState.refuge`.
   */
  | {
      kind: 'refuge-depart';
      campaignId: string;
      refId: string;
      mode: FlightMode;
      hostVillageId: string | null;
      people: number[];
      carriedKg: number;
      herd: Record<HerdSpecies, number>;
      /** Jméno hradiště do kroniky (Úloha 7); chybí – kronika bez jména. */
      hostName?: string;
      /**
       * Do lesa jako jednotky hráče vsi (plán 2026-12-08-captives-forest-herds – Úloha 12): stádo
       * je hned ukryté (`VillageRefuge.hidden`), lidé převezme výprava hráče (`refuge-joined`).
       */
      units?: true;
    }
  /**
   * Výprava `journeyId` hráče vsi převzala lidi útěku `refId` do lesa (Úloha 12 plánu
   * 2026-12-08-captives-forest-herds): kdo z `personIds` je pryč na útěku `refId`, je pryč s výpravou
   * (jí, co nese – `fed`) a vrátí se s ní (`away-ends`).
   */
  | { kind: 'refuge-joined'; refId: string; journeyId: string; personIds: number[] }
  /**
   * Výprava `journeyId` hráče vsi převzala obránce mostu, které poslal správce (plán
   * 2026-12-10-bridge-defence – Úloha 4): kdo z `personIds` je doma, je pryč s výpravou (jí doma –
   * bez `fed`) a vrátí se s ní (`away-ends`); kdo je pryč jinde, zůstane. Podruhé nic.
   */
  | { kind: 'defence-joined'; journeyId: string; personIds: number[] }
  /** Skupina došla do lesa a ukryla se se zásobami a stádem (`VillageRefuge.hidden`). */
  | {
      kind: 'refuge-hidden';
      campaignId: string;
      refId: string;
      foodKg: number;
      herd: Record<HerdSpecies, number>;
    }
  /**
   * Vojsko skupinu dostihlo a vzala se: `killed` padli, `led` odvedeni, `captured` – muži rodu
   * a šlechtici zajati do vsi `captorVillageId` pod klíčem zajetí `prisonerId` (Úloha 8 – jako
   * posel); ostatní jdou dál.
   */
  | {
      kind: 'refuge-caught';
      campaignId: string;
      refId: string;
      killed: number[];
      led: number[];
      captured?: { personId: number; prisonerId: string }[];
      captorVillageId?: string;
    }
  /**
   * Uprchlíci z vsi `fromVillageId` došli do hradiště (hostitel): hosté druhu `refuge` a pobyt
   * `RefugeStay` s jejich zásobami a stádem.
   */
  | {
      kind: 'refuge-arrive';
      campaignId: string;
      refId: string;
      fromVillageId: string;
      fromName: string;
      people: RefugeePerson[];
      foodKg: number;
      herd: Record<HerdSpecies, number>;
    }
  /**
   * Kusy dobytka výpravy `refId` došly do vsi (groups.md, řádek 47 – po návratu domů se sečtou; plán
   * 2026-12-08-captives-forest-herds, Úloha 13): přibudou do stád jako dospělé (`herdIn`), i cizí.
   */
  | { kind: 'herd-in'; refId: string; livestock: Partial<Record<HerdSpecies, number>> }
  /**
   * Cizí výprava odvedla vozy `cartIds` výpravy `refId`, které stály bez vozky (groups.md – Doplnění
   * 10. 12. 2026, vozy u hustého lesa; `takeCarts`): vozy ves ztratila (i se spřežením a nákladem).
   * Druhé doručení nic nezmění.
   */
  | { kind: 'cart-lost'; refId: string; cartIds: number[] }
  /**
   * Výprava přivedla domů cizí vozy (kořist – `cart-lost` jiné vsi; návrh Clauda 10. 12. 2026): ves
   * dostane vozy druhů `kinds` (`addCart`) se stářím `builtDays` (den dostavění – vůz se odvedením
   * neomladí; chybí-li, jako nový ke dni události).
   */
  | { kind: 'cart-won'; kinds: CartKind[]; builtDays?: number[] }
  /**
   * Uprchlíci se vrátili domů (domov) se zbylými zásobami a stádem z hradiště (`leaveRefuge`);
   * z lesa jen s tím, co ukryli (`refuge.hidden`).
   */
  | {
      kind: 'refuge-back';
      refId: string;
      foodKg: number;
      herd: Record<HerdSpecies, number>;
      /** Vrátil je správce (nebo NPC rod) – kronika „Správce vrátil lidi domů.“ (Úloha 10). */
      steward?: true;
    }
  /**
   * Rod `houseId` se pokřtil (christianity.md – Křest rodu; `sendRodBaptized`): ves zapíše den křtu
   * a ve vsi vojvody ho pokřtí a propustí vedlejší manželky (`baptizeVillage`); idempotentní.
   */
  | ({ kind: 'rod-baptized' } & RodBaptism)
  /**
   * Okolí vsi (markets.md – Rozhodnutí plánu 3, bod 1): snímek vsí na 8 sousedních mapách
   * v pevné dny obnovy (`application/nearby.ts`) – `applyNearby` ho zapíše do
   * `VillageState.nearby`.
   */
  | { kind: 'nearby'; nearby: VillageNearby }
  /**
   * Dálková karavana kupců vjela na mapu vsi (markets.md – Mýto a cesty karavan; plán mostů –
   * Rozhodnutí plánu 1, 8; zapisuje svět karavan `stepCaravans`): tržní den kupců s klíčem `key`
   * (`caravan:<rok vjezdu>:<i>`) a `foodDays` dní cesty do další vsi na její trase – na tolik chtějí
   * obilí (`caravanMerchantsArrive`; ves před převodem `merchantsFromInbox` zápis přeskočí – kupce
   * má z jízdního řádu). `plague` – karavana nese mor (plán nákaz 2026-12-04, Rozhodnutí plánu 9):
   * tržní den nakazí domácnost, která kupce hostila. `trade` – díl měšce karavany pro tuto zastávku
   * (plán kupecké ekonomiky 2026-12-06, Rozhodnutí plánu 5); chybí = kupec s měšcem bez dna.
   * `tidings` – zprávy, které kupci nesou (plán zpráv 2026-12-08 – Úloha 2): ves je slyší v den
   * tržního dne (`hearTidings`, zdroj `merchants`); chybí = žádné.
   */
  | {
      kind: 'merchants-arrive';
      key: string;
      foodDays: number;
      plague?: true;
      trade?: CaravanHandout;
      tidings?: TidingFact[];
    }
  /**
   * Karavana `key` se kvůli mýtu `coins` otočila a jede jinudy (Rozhodnutí plánu 5) – jen pro panel
   * mýta a kroniku (`caravanTurned`).
   */
  | { kind: 'caravan-turned'; key: string; coins: number; at?: TollPlace }
  /**
   * Úplné uzavření vsi hlídkami se změnilo (patrols.md – Rozhodnutí plánu 10; plán
   * 2026-12-05-patrols – Úloha 6; zapisuje kolo výjezdů `stepJourneys` s `ref`
   * `patrol-closure:<id vsi>:<takt>`): na mapě vsi stojí její hlídka s úplným uzavřením (`closed`),
   * nebo už žádná; `by` správce, poslal-li všechny takové hlídky správce (`patrolClosure`).
   */
  | { kind: 'patrol-closure'; closed: boolean; by: 'lord' | 'steward' }
  /**
   * Správce zavřel brány vsi při varování (`closed`), nebo je den po odchodu nepřítele otevřel
   * (fortifications.md – Kdo zavírá bránu; plán 2026-12-12-gate-control – Úloha 4; zapisuje krok
   * výpravy útočníka – `alarm-gates.ts`): zavře použitelné otevřené brány (`closed: 'steward'`),
   * otevře jen zavřené správcem (`stewardGates`). Idempotentní.
   */
  | { kind: 'steward-gates'; closed: boolean }
  /**
   * Výprava vsi pěšky zaplatila mýto hlídce `key` (`patrolKey`; patrols.md – Rozhodnutí plánu 8;
   * plán 2026-12-05-patrols – Úloha 11; zapisuje krok výpravy `patrolStep` s `ref`
   * `journey:<id>:<takt>:spent:<hlouček>:<klíč hlídky>`): `coins` mincí ubude, nejvýš na 0
   * (`tollSpent`). Mince přibudou vsi hlídky zápisem `toll-paid`: s `to` ho ves pošle sama
   * (odchozí schránka, `ref` z `to`) jen s mincemi, které jí skutečně ubyly – dvě výpravy téže vsi
   * tak týž den nezaplatí víc, než ves má (CR 16. 12. 2026); bez `to` (zápis z doby před změnou)
   * ho poslal krok výpravy.
   */
  | {
      kind: 'toll-spent';
      key: string;
      coins: number;
      to?: { villageId: string; ref: string; key: string; at?: TollPlace };
    }
  /**
   * Jídlo skupiny výpravy `journeyId` (groups.md – body 21–23; plán 2026-12-06-groups – Úloha B1;
   * zapisuje krok výpravy s `ref` `journey:<id>:<takt>:<n>`): kladné `kg` – lidé si doma doplnili
   * jídlo na cestu, ves dá nejvýš volné obilí (`takeGrain` – osivo a zapečetěné jámy zůstanou);
   * záporné – lidé, kteří došli domů, přinesli zbytek jídla zpět do zásob. `spare` – skupina si
   * doplnila jídlo ve vsi vlastního rodu, pána nebo vazala (bod 22; Úloha B1b): ves dá nejvýš obilí
   * nad pojistku (`grainForTravelKg`) – dvě výpravy v jednom dni tak dohromady nevezmou víc.
   */
  | { kind: 'journey-food'; journeyId: string; kg: number; spare?: true }
  /**
   * Obchod skupiny výpravy `journeyId` s touto vsí (groups.md – Obchod skupiny ve vsi; plán
   * 2026-12-11-group-trade – Úlohy 3 a 4; zapisuje krok výpravy s `ref` `journey:<id>:<takt>:<n>`):
   * ves dostane `give` (co skupina dala), odevzdá nejvýš, co má, z `take` (co skupina dostala)
   * a `coins` mincí – kladné přibudou, záporné ubudou nejvýš na 0.
   */
  | { kind: 'group-trade'; journeyId: string; give: TradeGoods; take: TradeGoods; coins: number }
  /** Ves rodu skupiny zaplatila `coins` mincí za obchod skupiny (ubudou nejvýš na 0; Úloha 4). */
  | { kind: 'group-trade-paid'; journeyId: string; coins: number }
  /** Domovská ves skupiny dostala `coins` mincí za zboží, které skupina prodala (Úloha 4). */
  | { kind: 'group-trade-earned'; journeyId: string; coins: number }
  /**
   * Stopy přepadení karavany na mapě vsi (news.md – Přepadení karavany, bod 2; Martin 8. 12. 2026;
   * zapisuje svět karavan `stepCaravans` s `ref` `raid:<klíč>:<ves>` na den přepadení): zpráva
   * a místo boje na mapě (m). Ves si stopy poznamená (`VillageState.raidTraces`) a zprávu se dozví,
   * až kolem místa projde někdo z jejích lidí (`raidTracesDay`).
   */
  | {
      kind: 'raid-traces';
      fact: Extract<TidingFact, { kind: 'raid' }>;
      at: { x: number; z: number };
    }
  /**
   * Trh (markets.md – Rozhodnutí plánu 2, bod 6) – zprávy z odchozí schránky jiné vsi
   * (`VillageMail`): výprava přijela na trh vsi (`market-arrive` – `joinMarket`), výsledek trhu
   * pro výpravu, která se vrací domů (`market-result` – `applyMarketResult`), hotová zakázka
   * (`order-ready` – `markOrderReady`, Rozhodnutí plánu 3, bod 6), dotaz na kováře (`smith-ask`
   * – `answerSmithAsk`, Rozhodnutí plánu 3, bod 9), dotaz na partnera (`kin-ask` – `answerKinAsk`,
   * Rozhodnutí plánu 3, bod 11) a lidé a mince z výsledku pro zaniklou domovskou ves zpět
   * u hostitele (`stranded-people` – `receiveStranded`, Rozhodnutí plánu 3, bod 13, a plánu 4,
   * bod 9), zpráva o moru v cizí vsi (`plague-news` – `applyPlagueNews`, plán nákaz 2026-12-04,
   * Rozhodnutí plánu 10) a mýto hlídce vsi (`toll-paid` – `tollPaid`; zapíše ho i svět karavan,
   * plán mostů – Rozhodnutí plánu 5 a 7, patrols.md – Rozhodnutí plánu 6 a 7).
   */
  | MarketMailBody;

/**
 * Událost ve schránce vsi `villageId`. `day` = herní den, na jehož začátku se použije (nikdy ne
 * už spočítaný den – schránka ho při zápisu posune na `lastDay + 1`); `seq` = pořadí zápisu
 * (v rámci dne se události použijí podle něj).
 */
export interface VillageEvent {
  id: string;
  villageId: string;
  day: number;
  seq: number;
  body: VillageEventBody;
}

/** Nová událost pro zápis do schránky; `ref` je jedinečný – druhý zápis téhož `ref` se zahodí. */
export type NewVillageEvent = Omit<VillageEvent, 'id' | 'seq'> & { ref: string };

/**
 * Použije události dne `day` (ostatní dny přeskočí) v pořadí `seq` – mutuje stav jako kroky dne
 * simulace. Vrací zápisy do kroniky (volající je přidá do `state.chronicle`). Vstupní události
 * nemění.
 */
/** `building-fire` – požár obydlí; vybavení kromě jídla (`burned`) si ves zapíše a ubude při požáru. */
function igniteWithEquipment(
  state: VillageState,
  day: number,
  body: Extract<VillageEventBody, { kind: 'building-fire' }>,
): ChronicleEvent[] {
  const events = igniteDwelling(state, day, body.dwellingId, body.left);
  // vybavení neubývá hned – ubude jednou při požáru, podle poškození (`burnDown`)
  const arson = state.disasters?.arson;
  if (body.burned && arson && !arson.equipment?.some((x) => x.dwellingId === body.dwellingId)) {
    (arson.equipment ??= []).push({
      dwellingId: body.dwellingId,
      journeyId: body.journeyId,
      goods: structuredClone(body.burned),
    });
  }
  return events;
}

export function applyInboxDay(
  state: VillageState,
  day: number,
  events: readonly VillageEvent[],
): ChronicleEvent[] {
  const chronicle: ChronicleEvent[] = [];
  const today = events.filter((e) => e.day === day).sort((a, b) => a.seq - b.seq);
  for (const event of today) chronicle.push(...applyEvent(state, day, event.body));
  // vyplenění téhož domu po taktech – v kronice jeden zápis za den a dům
  return mergeStructureDestroyed(mergeBuildingTaken(mergeHousePlunders(chronicle)));
}

/** Nepřítomnosti, které končí událostí `away-ends` a k zavřené vsi čekají za vsí už v ní. */
const QUARANTINE_AT_AWAY_END: ReadonlySet<string> = new Set(['journey', 'campaign']);

/**
 * Konec nepřítomnosti s odkazem `refId` (`endAway` – návrat na začátku dne `untilDay`). Plán nákaz
 * 2026-12-04 – Úloha 11: k zavřené vsi výjezd a dezertéři z tažení čekají za vsí do otevření
 * (`quarantineReturn` – kronika až po karanténě; robotu, službu, ochranu a koně jiné vsi řeší
 * `returnHome`). Jinak výjezd s morem (`plague`) nakazí domácnosti lidí, kteří se vracejí – onemocní
 * zítra, kdy jsou doma.
 */
/**
 * Vozy výpravy se vrátí (mutuje): vozy `cartIds` s `journeyId === refId`, bez `personIds` všechny vozy
 * výpravy (konec výpravy – groups.md, bod 4). Druhé doručení nic nezmění.
 */
function returnCarts(
  state: VillageState,
  body: Extract<VillageEventBody, { kind: 'away-ends' }>,
): void {
  const only = body.personIds === undefined ? null : new Set(body.cartIds ?? []);
  for (const cart of state.carts ?? []) {
    if (cart.journeyId === body.refId && (only === null || only.has(cart.id))) {
      delete cart.journeyId;
    }
  }
}

/**
 * Toulce lidí `coming`, kteří se vracejí z výpravy či z tažení (`away.kind` `journey`, `campaign`;
 * archery.md – Pravidla 6.19; mutuje): kdo má luk, dostane šípy z `quivers` (id osoby → šípy), kdo
 * v ní není, plný toulec (`Person.quiver` zmizí). Na výpravě i tažení drží toulec člověk pryč – ves
 * ho po dobu pryč neměnila. Jiné nepřítomnosti (útočiště, posel) toulec nemění.
 */
function bringQuivers(
  coming: readonly Person[],
  quivers: Readonly<Record<string, number>> | undefined,
): void {
  for (const p of coming) {
    if ((p.away?.kind !== 'journey' && p.away?.kind !== 'campaign') || !personHasBow(p)) continue;
    const q = quivers?.[String(p.id)];
    if (q === undefined || q >= WAR.archery.quiver) delete p.quiver;
    else p.quiver = Math.max(0, q);
  }
}

function awayEnds(
  state: VillageState,
  day: number,
  body: Extract<VillageEventBody, { kind: 'away-ends' }>,
): ChronicleEvent[] {
  returnCarts(state, body);
  const only = body.personIds === undefined ? undefined : new Set(body.personIds);
  const coming = state.people.filter(
    (p) => p.away?.refId === body.refId && (only === undefined || only.has(p.id)),
  );
  bringQuivers(coming, body.quivers);
  if (isVillageClosed(state)) {
    const waiting = coming.filter(
      (p) => p.away!.untilDay === undefined && QUARANTINE_AT_AWAY_END.has(p.away!.kind),
    );
    for (const p of waiting) delete p.away;
    quarantineReturn(
      state,
      day,
      waiting.map((p) => p.id),
    );
  }
  // den události = den propuštění ochrany – od něj jí cestou domů z domova (Otázka 3 plánu cest)
  endAway(state, body.refId, Math.max(day, body.untilDay), body.personIds, body.deserted, day);
  // útěk do lesa jako jednotky – stádo se vrátí, až jsou lidé doma (Úloha 12 plánu 2026-12-08)
  if (state.refuge?.units?.journeyId === body.refId) unitsHome(state);
  if (!body.plague) return [];
  return bringPlagueHome(
    state,
    day,
    coming.map((p) => p.id),
    'journey',
  );
}

/**
 * Návrat lidí událostí (`apply`) k zavřené vsi (plán nákaz – Úloha 11; útočiště a posel): kdo se
 * vrátil (`away` zmizelo), čeká za vsí (`quarantineReturn`) a kronika návratu (`people-back`) přijde
 * až po karanténě. Otevřená ves – `apply` beze změny.
 */
function outsideIfClosed(
  state: VillageState,
  day: number,
  apply: () => ChronicleEvent[],
): ChronicleEvent[] {
  if (!isVillageClosed(state)) return apply();
  const away = new Set(state.people.filter((p) => p.away !== undefined).map((p) => p.id));
  const events = apply();
  const back = state.people.filter((p) => away.has(p.id) && p.away === undefined).map((p) => p.id);
  if (back.length === 0) return events;
  quarantineReturn(state, day, back);
  return events.filter((e) => e.kind !== 'people-back');
}

/** Jedna událost – každý druh těla má svou větev (nový druh bez větve = chyba překladu). */
function applyEvent(state: VillageState, day: number, body: VillageEventBody): ChronicleEvent[] {
  switch (body.kind) {
    case 'chronicle':
      return [{ ...structuredClone(body.event), day }];
    case 'lord-arrives':
      return withMoverTidings(
        state,
        day,
        body.tidings,
        settleAppointee(
          state,
          day,
          structuredClone(body.party),
          body.fromVillageId,
          body.holderEpoch,
        ),
      );
    case 'noble-arrives':
      return withMoverTidings(
        state,
        day,
        body.tidings,
        settleNoble(state, day, structuredClone(body.party), body.houseId, body.holderEpoch),
      );
    case 'shipment':
      return receiveShipment(state, day, structuredClone(body.shipment));
    case 'threat-signal':
      recordThreat(state, day, body.signal);
      return [];
    case 'guests-arrive':
      return arriveGuests(state, day, body);
    case 'guests-leave':
      dismissGuests(state, body.away, body.guests, day);
      return [];
    case 'away-ends':
      return awayEnds(state, day, body);
    case 'journey-casualty':
      return body.by === 'army'
        ? applyArmyCasualty(state, day, body)
        : applyJourneyCasualty(state, day, { ...body, by: body.by });
    case 'journey-horse':
      return applyJourneyHorse(state, day, body);
    case 'moved-in':
      bringQuivers(
        state.people.filter((p) => p.id === body.personId && p.away?.refId === body.journeyId),
        body.quivers,
      );
      return moveHouseholdInto(state, day, body.personId, body.dwellingId);
    case 'move-out':
      bringQuivers(
        state.people.filter((p) => p.id === body.personId && p.away?.refId === body.journeyId),
        body.quivers,
      );
      return applyMoveOut(state, day, body);
    case 'household-arrives':
      return withMoverTidings(state, day, body.tidings, settleHousehold(state, day, body));
    case 'journey-plague':
      return journeyBringsPlague(state, day, body.fromName);
    case 'hunt-result':
      return applyHuntResult(state, day, structuredClone(body.result));
    case 'hunt-leave':
      endHuntAway(state, body.journeyId, body.huntId, body.personIds);
      return [];
    case 'raid-day':
      state.raidDay = day;
      return [];
    case 'bridge-cut':
      return cutBridge(state, day, body.bridgeId);
    case 'building-fire':
      return igniteWithEquipment(state, day, body);
    case 'house-plunder':
      return applyHousePlunder(state, day, body);
    case 'building-taken':
      return applyBuildingTaken(state, day, body);
    case 'church-plunder':
      return applyChurchPlunder(state, day, body);
    case 'church-fire':
      return igniteChurch(state, day, body.churchId, body.left);
    case 'structure-destroyed':
      return destroyStructure(
        state,
        day,
        body.ref,
        body.burned === true,
        deriveSeed(state.seed, 'structure-fire'),
      );
    case 'army-seen':
      state.armySeen = { day, campaignId: body.campaignId, fromVillageId: body.fromVillageId };
      return [];
    case 'raid-result':
      return applyRaidResult(state, day, structuredClone(body.result));
    case 'campaign-return':
      return applyCampaignReturn(state, day, structuredClone(body.result));
    case 'captive-returns':
      return applyCaptiveReturns(state, day, body);
    case 'captives-taken':
      applyCaptivesTaken(state, day, body);
      return [];
    case 'captive-housed':
      applyCaptiveHoused(state, day, body);
      return [];
    case 'captive-left':
    case 'captive-died':
      releasePrisoner(state, body.prisonerId);
      return [];
    case 'captive-reconciled':
      applyCaptiveReconciled(state, day, body);
      return [];
    case 'captive-settled':
      return applyCaptiveSettled(state, day, structuredClone(body));
    case 'captive-sold':
      applyCaptiveSold(state, day, body);
      return [];
    case 'line-man-fell':
      return applyLineManFell(state, day, body);
    case 'guard-losses':
      return applyGuardLosses(state, day, body);
    case 'fortification-breach':
      applyFortificationBreach(state, day, body);
      return [];
    case 'messenger-out':
      return applyMessengerOut(state, day, body);
    case 'messenger-back':
      return outsideIfClosed(state, day, () => applyMessengerBack(state, day, body));
    case 'messenger-caught':
      return applyMessengerCaught(state, day, body);
    case 'refuge-depart':
      return applyRefugeDepart(state, day, body);
    case 'refuge-hidden':
      return applyRefugeHidden(state, day, body);
    case 'refuge-joined':
      return applyRefugeJoined(state, body);
    case 'defence-joined':
      // obránci mostu jsou na své mapě – ves je živí doma (plán 2026-12-10-bridge-defence, bod 7)
      sendAway(state, day, body.personIds, { kind: 'journey', refId: body.journeyId });
      return [];
    case 'refuge-caught':
      return applyRefugeCaught(state, day, body);
    case 'refuge-arrive':
      return applyRefugeArrive(state, day, body);
    case 'herd-in':
      herdIn(state, body.livestock);
      return [];
    case 'cart-lost':
      state.carts = (state.carts ?? []).filter(
        (c) => !(c.journeyId === body.refId && body.cartIds.includes(c.id)),
      );
      if (state.carts.length === 0) delete state.carts;
      return [];
    case 'cart-won':
      body.kinds.forEach((kind, i) => addCart(state, kind, body.builtDays?.[i] ?? day));
      return [];
    case 'refuge-back':
      return outsideIfClosed(state, day, () => applyRefugeBack(state, day, body));
    case 'rod-baptized':
      return baptizeVillage(state, day, body);
    case 'market-arrive':
      return joinMarket(state, day, body.arrival);
    case 'market-result':
      return applyMarketResult(state, day, body.result);
    case 'order-ready':
      return markOrderReady(state, day, body.ready);
    case 'smith-ask':
      return answerSmithAsk(state, day, body.ask);
    case 'kin-ask':
      return answerKinAsk(state, day, body.ask);
    case 'stranded-people':
      return receiveStranded(state, day, body);
    case 'plague-news':
      return applyPlagueNews(state, day, body.news, body.ended === true);
    case 'guests-plague':
      return receiveGuestsPlague(state, day, body.personIds, body.until);
    case 'nearby':
      return applyNearby(state, day, body.nearby);
    case 'merchants-arrive':
      return caravanMerchantsArrive(
        state,
        day,
        body.key,
        body.foodDays,
        body.plague === true,
        body.trade,
        body.tidings,
      );
    case 'toll-paid':
      return tollPaid(state, day, body.coins, body.at);
    case 'trip-turned':
      // kovář nebo partner, o kterého ves žádala, se na rozkaz otočil domů (trade.md – Návrat
      // výpravy) – jen zpráva do kroniky; dotaz na kováře vyprší jako dosud
      return [
        {
          day,
          kind: 'trip-turned',
          by: body.by,
          ...(body.groom ? { groom: true as const } : {}),
          villageName: body.fromName,
          villageId: body.fromVillageId,
        },
      ];
    case 'travel-leg':
    case 'market-turn':
    case 'summons':
    case 'help':
      // nohy cesty jdou do registru cest, otočení výpravy vyřídí pošta (`deliverVillageMail`)
      // a svolání krok výpravy (`summonsArrived`) – do schránky je nezapíší
      return [];
    case 'toll-spent':
      return tollSpent(state, body.coins, day, body.to);
    case 'journey-food':
      if (body.kg > 0) {
        takeGrain(state, body.spare ? Math.min(body.kg, grainForTravelKg(state, day)) : body.kg);
      } else state.storesKg += -body.kg;
      return [];
    case 'group-trade':
      return applyGroupTrade(state, day, body);
    case 'group-trade-paid':
      return payGroupTrade(state, day, body.coins);
    case 'group-trade-earned':
      return earnGroupTrade(state, day, body.coins);
    case 'caravan-turned':
      return caravanTurned(state, day, body.coins, body.at);
    case 'patrol-closure':
      return patrolClosure(state, day, body.closed, body.by);
    case 'steward-gates':
      stewardGates(state, body.closed);
      return [];
    case 'tidings':
      // zápisy do kroniky přidá `hearTidings` sám
      hearTidings(state, body.tidings, day, body.source);
      return [];
    case 'raid-traces':
      noteRaidTraces(state, body.fact, body.at);
      return [];
    default:
      return unknownBody(body);
  }
}

/**
 * Hosté přišli: zapíše je a do kroniky, kolik jich přišlo (po druzích; nikdo nový – nic). Hosté
 * s morem (`plague` – plán nákaz 2026-12-04, Úloha 9) nakazí domácnost, která je hostí
 * (`guestsBringPlague`); zavřená ves hosty nepřijme (`admitsGuests`).
 */
/**
 * Přistěhovalí (vojvoda nebo povýšený s rodinou z jiné vsi rodu) přinesli zprávy své vsi (news.md –
 * Pravidla 2: stěhování) – ves je slyší v den příjezdu se zdrojem `movers` (mutuje stav), i když
 * přijdou jako obyčejní lidé. Bez zpráv nic. Vrací zápisy příjezdu beze změny.
 */
function withMoverTidings(
  state: VillageState,
  day: number,
  tidings: readonly TidingFact[] | undefined,
  events: ChronicleEvent[],
): ChronicleEvent[] {
  if (tidings !== undefined) hearTidings(state, tidings, day, 'movers');
  return events;
}

function arriveGuests(
  state: VillageState,
  day: number,
  body: Extract<VillageEventBody, { kind: 'guests-arrive' }>,
): ChronicleEvent[] {
  const before = state.guests?.length ?? 0;
  if (admitsGuests(state)) hostGuests(state, day, body.guests);
  const added = (state.guests ?? []).slice(before);
  const kinds = [...new Set(added.map((g) => g.kind))];
  const events: ChronicleEvent[] = kinds.map((kind) => ({
    day,
    kind: 'guests-came' as const,
    away: kind,
    people: added.filter((g) => g.kind === kind).length,
    villageName: body.fromName,
  }));
  if (body.plague && added.length > 0) events.push(...guestsBringPlague(state, day, body.fromName));
  // zprávy domova hostů – i zavřená ves je slyší u brány (jako výpravu na trh – plán zpráv, Úloha 5)
  if (body.tidings !== undefined) hearTidings(state, body.tidings, day, 'guests');
  return events;
}

/** Zapíše signál hrozby (mutuje stav): válka téhož `day` se doplní o konec, ostatní se přidají. */
function recordThreat(state: VillageState, day: number, signal: ThreatSignal): void {
  const threats = pruneThreats(state.threats ?? [], day);
  const same = threats.find((t) => t.kind === signal.kind && t.day === signal.day);
  if (same) {
    if (signal.kind === 'war' && signal.endDay !== undefined) same.endDay = signal.endDay;
  } else {
    threats.push({ ...signal });
  }
  state.threats = threats;
}

function unknownBody(body: never): never {
  throw new Error(`Neznámý druh události schránky vsi: ${JSON.stringify(body)}`);
}

/**
 * Ves na cestě (migration.md) se nesimuluje a schránku nepoužívá – jen křest rodu ji zastihne
 * i na cestě (christianity.md – Křest rodu), ať ves založená po příjezdu nezůstane pohanská: den
 * křtu z událostí dnů `lastDay < den ≤ toDay` (dny cesty; vojvoda se na cestě nekřtí – bez `lord`).
 * Vrací nový stav, bez událostí týž.
 */
export function withJourneyInbox(
  state: VillageState,
  toDay: number,
  byDay: ReadonlyMap<number, readonly VillageEvent[]>,
): VillageState {
  const days = [...byDay.keys()].filter(
    (d) =>
      d > state.lastDay && d <= toDay && byDay.get(d)?.some((e) => e.body.kind === 'rod-baptized'),
  );
  if (days.length === 0) return state;
  const next = cloneState(state);
  for (const day of days.sort((a, b) => a - b)) {
    const events = [...(byDay.get(day) ?? [])].sort((a, b) => a.seq - b.seq);
    for (const { body } of events) {
      if (body.kind !== 'rod-baptized') continue;
      baptizeVillage(next, day, { houseId: body.houseId, ...(body.npc ? { npc: true } : {}) });
    }
  }
  return next;
}

/** Události podle dne – dopočet je hledá den po dni. */
export function inboxByDay(events: readonly VillageEvent[]): Map<number, VillageEvent[]> {
  const byDay = new Map<number, VillageEvent[]>();
  for (const event of events) {
    const list = byDay.get(event.day);
    if (list) list.push(event);
    else byDay.set(event.day, [event]);
  }
  return byDay;
}
