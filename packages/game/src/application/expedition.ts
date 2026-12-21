import type { WorldClock } from '../domain/calendar';
import type { Landscape } from '../domain/landscape';
import { churchDoor } from '../domain/village/buildings/church-geometry';
import { churchRoofed } from '../domain/village/buildings/church-roof';
import { villageGate } from '../domain/village/people/departure';
import { villageManorId } from '../domain/village/people/manor';
import { villageSeat } from '../domain/village/people/seat';
import { dwellingResidents, isJourneyAway } from '../domain/village/people/people';
import { homeOf as homeOfVillage, homeVillageIds, memberKey } from '../domain/war/journey-homes';
import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import type {
  AttackedStructureRef,
  CaptureRef,
  CraftRaw,
  HerdSpecies,
  Person,
  PersonRef,
  TradeGoods,
  VillageState,
} from '../domain/village/types';
import { structureStands } from '../domain/village/disasters/structure-fire';
import { villageFortifications } from '../domain/village/fortification/state/fortifications';
import { herdIn, takeHerd } from '../domain/village/fortification/state/refugees';
import { moveHuntAway, reserveBeaters } from '../domain/village/wildlife/hunt';
import { sendAway } from '../domain/vassalage';
import {
  cleanPatrolSettings,
  continuationsOf,
  expeditionRecruit,
  huntRecruit,
  inManorArea,
  inSight,
  INTENT_LEAD_TICKS,
  leavesLocalMap,
  manorArea,
  mapFordsClosed,
  outsidePresences,
  marchGrid,
  newJourney,
  partyLeader,
  quarryOut,
  riderHorse,
  strikeRefusal,
  tickOfMs,
  upgradeJourney,
  herdersOf,
  validPatrolSettings,
  type CampaignMap,
  type CampaignPlace,
  type CampaignVillage,
  type DefendOrder,
  type ExpeditionPersonRefusal,
  type FightRef,
  type FightTarget,
  type JourneyCartLoad,
  type JourneyCommand,
  type JourneyMember,
  type JourneyOrder,
  type JourneyRecruit,
  type JourneyState,
  type MarchGrid,
  type PartyPresence,
  type PatrolSettings,
  type Pos,
  type SurrenderOrder,
} from '../domain/war';
import { villageBattleForts } from '../domain/war/battle';
import { arrowRefusal, type ArrowLack } from '../domain/war/battle-fire';
import { torchBearer } from '../domain/war/journey-set-fire';
import { buildingsAtHandOn } from './building-hand';
import { houseVillageHere, villageHouseId } from './house-here';
import { cleanTake, takeSpot } from './building-take';
import { fightStrength, memberArmed } from '../domain/war/fight-strength';
import { houseGroupsIn } from '../domain/war/journey-inside';
import { dwellingRoom, maySettleIn } from '../domain/war/journey-settle';
import { isDisarmable } from '../domain/war/journey-disarm';
import { dwellingStands } from '../domain/village/people/household-move';
import { villageSeatId } from '../domain/village/people/seat';
import { DWELLINGS } from '../domain/village/rules/rules-people';
import { isArcher, isBowman } from '../domain/war/journey-arrows';
import { memberHasBow } from '../domain/war/journey-quiver';
import { bridgeCutSpot } from '../domain/war/journey-bridge';
import { houseReachable } from '../domain/war/journey-plunder';
import { shutInWalls, structureRefusal, structureSpotOf } from '../domain/war/structure-spots';
import { forestDoorFor, forestRegionAt } from '../domain/war/forest-regions';
import { nearestReachableForest } from '../domain/war/forest-doors';
import { marchBridgesOf } from '../domain/war/march-grid';
import { takeTravelCarts } from '../domain/war/journey-carts';
import { takeTravelFood } from '../domain/war/journey-food';
import { npcLedRefusal, npcLeaderlessRefusal } from '../domain/war/journey-npc';
import { recruitMember } from '../domain/war/journey-parties';
import { mapGrid } from './map-sight';
import { journeyCells, type JourneyCells } from './campaigns';
import { protectionReason } from './declare-war';
import { tradeSpot, validTradeOrder } from './group-trade';
import { villagePlace, villageStandingPlace } from './village-place';
import type { HouseRepository } from './houses';
import { orderAim } from './journey-order';
import type { JourneyRepository } from './journeys';
import {
  editVillage,
  findPlayerVillage,
  type PlayerVillage,
  type PlayerVillagesDeps,
} from './player-villages';
import { partiesOnCell } from './party-presence';
import { caravanPresencesOn, type CaravanPresenceDeps } from './caravan-presence';
import { defendRaid, raidDefenders } from './raid-defense';
import type { SeedSource } from './settlements';
import type { VillageRepository } from './villages';
import type { WarRepository } from './wars';

// Rozkaz vybraným lidem a přidání lidí ze vsi (expeditions.md – Kdo smí jít, Výběr a skupina,
// Koně; plán 2026-11-14 – Rozhodnutí 1, 3 a 11, Úloha 5). Web pošle id vybraných lidí a příkaz;
// use-case výběr rozdělí na lidi, kteří už ve výpravě domovské vsi jsou (členové), a způsobilé lidi
// ze vsi (rekruti), ověří příkaz a zapíše ho jako záměr výpravy – krok výpravy (`applyCommand`)
// podle id lidí skupiny dělí, spojuje a nové lidi přidá. Rozkaz jen členům jde bez zámku vsi
// (`commandParty`), s rekruty přes zámek hráče a úpravu vsi (`musterExpedition`). Jedna běžící
// výprava na domovskou ves hráče (`activeIn`). Útok na vyhnané zvíře (`strike` – hunting.md –
// Pravidla 4; plán 2026-11-22-hunting, Úloha 9) jde touž cestou: lidé ze vsi jdou s `huntRecruit`
// a se značkou lovu a ves zaplatí jeden den jejich práce jako honců. Útok na skupinu jiné výpravy
// (`attack` – groups.md, body 2 a 15; plán 2026-12-06-groups, Úloha A3) také: cíl a válku ověří
// use-case (`verifyAttack`), boj otevře až krok výpravy a válku až doručení jeho schránky.

/**
 * Příkaz hráče vybraným lidem: rozkaz (Jdi sem, Přes okraj, Domů), Osedlat, Sesednout, útok na
 * vyhnané zvíře lovu (`strike`), nastavení hlídání (`patrol` – jen členům výpravy, null smaže;
 * patrols.md, plán 2026-12-05-patrols – Úloha 1) a Útok na skupinu `partyId` jiné výpravy
 * `journeyId` (`attack`; `personId` – klik na jejího člověka; `force` – tlačítko Útok: bez války
 * přepadení, jinak jen na rod ve válce – groups.md, Rozhodnutí plánu 2).
 */
export type ExpeditionCommand =
  | { kind: 'order'; order: JourneyOrder }
  | { kind: 'saddle' }
  | { kind: 'dismount' }
  | { kind: 'strike' }
  | { kind: 'patrol'; settings: PatrolSettings | null }
  | {
      kind: 'attack';
      /** Ves – `personId`: vesničan v boji nájezdu, na kterého útočník ukázal (groups.md, bod 7). */
      target:
        | { journeyId: string; partyId: number; personId?: number }
        | { villageId: string; personId?: number }
        | { caravanKey: string }
        /** Dřevěný most `bridgeId` vsi `villageId` – přeseknout pilíře (bridges.md – Zničení ve válce). */
        | { villageId: string; bridgeId: number }
        /** Obydlí `dwellingId` vsi `villageId` (i dílna a dvorec) – Útok na dům (groups.md – 31–35, 58). */
        | { villageId: string; dwellingId: number; burn?: true }
        /**
         * Kostel `churchId` vsi `villageId` – Útok na kostel (groups.md – 55–56); `burn` – Útok
         * s Ctrl rovnou zapálí, bez něj se skupina probije dveřmi (building-capture.md – Útok =
         * probít se dovnitř; plán Dobývání budov – Úloha 3).
         */
        | { villageId: string; churchId: number; burn?: true }
        /**
         * Dřevěná stavba vsi `villageId` – úsek hradby, brána, ohrada, modla či svatyně (plán
         * 2026-12-10-wooden-fire – Úloha 4; groups.md – Útok na dřevěné stavby).
         */
        | { villageId: string; structure: AttackedStructureRef }
        /**
         * Vlastní zajatec (ves a číslo) – padne bez boje (groups.md, řádek 40; Úloha 6 plánu
         * 2026-12-08-captives-forest-herds – `verifyCaptive`).
         */
        | { captive: PersonRef };
      force: boolean;
    }
  /** Pobít / Odvést / Nechat – co skupiny vybraných udělají po nájezdu se vzdanými (Úloha B4). */
  | { kind: 'surrender'; order: SurrenderOrder }
  /**
   * Vejít do domu `dwellingId` vsi `villageId` (groups.md, řádky 41–45 – jako garrison v 0 A.D.;
   * plán Dobývání budov – Úloha 4): vybraní (členové výpravy, zajatci a lidé ze vsi výpravy) jdou ke
   * dveřím, zajatci vlastní vsi a ozbrojení vejdou (kolik se vejde), ostatní stojí venku; dům musí
   * být ve vsi výpravy, nebo v cizí vsi ve válce bez lidí jiného rodu uvnitř, a stát (`verifyHouse` –
   * jinak `no-house`). Hustý les (`kind: 'forest'` – místo kliknutí
   * `pos` na mapě `cell`; groups.md, řádky 44–46; Úloha 11 plánu 2026-12-08-captives-forest-herds):
   * vybraní i s lidmi ze vsi jdou ke dveřím lesa a vejdou (`verifyForest`). Kostel vlastní vsi
   * (`kind: 'church'`; groups.md, řádek 55; Úloha 6 plánu 2026-12-10-church-attack): vybraní i s lidmi
   * ze vsi jdou ke dveřím a vejdou, kolik se vejde (`verifyChurchEnter`). Neozbrojení (ženy, děti,
   * starci, odzbrojení) do obydlí vsi rodu výpravy se tam nastěhují (plán Dobytí vsi – Úloha 5):
   * jediný požadavek je volné místo, jinak `house-full` (`verifyHouse`).
   */
  | {
      kind: 'enter';
      target: { villageId: string; dwellingId: number } | ForestEnterTarget | ChurchEnterTarget;
    }
  /** Vyjít – vybraní vyjdou z domu (zajatci) či z lesa na dveře (groups.md, řádky 44–45 – ungarrison). */
  | { kind: 'exit' }
  /**
   * Obchod stojící skupiny s vsi `hostId` na její mapě (groups.md – Obchod skupiny ve vsi; plán
   * 2026-12-11-group-trade – Úloha 5): `give` skupina dává, `wants` chce dostat, `maxCoins` nejvíc
   * mincí rodu, které hráč viděl v ceně. Use-case ověří jen místo a tvar (`verifyTrade`), cenu, mince
   * a nosnost rozhodne krok výpravy (`tradeAtVillage`) nad stavem vsí.
   */
  | {
      kind: 'trade';
      hostId: string;
      give: TradeGoods;
      wants: TradeGoods;
      maxCoins: number;
    }
  /**
   * Zapálit tlačítkem (plán Dobývání budov – Úloha 6; building-capture.md – Zapálit): budova
   * `building` cizí vsi `villageId` ve válce, která je k dispozici – bez výběru lidí jde nejbližší
   * schopný muž výpravy na její mapě (`torchBearer`) a v taktu příchodu ji zapálí (`commandSetFire`;
   * rod mimo válku `not-at-war`, budova mimo dosah nebo nikdo schopný `no-target`).
   */
  | { kind: 'set-fire'; villageId: string; building: CaptureRef }
  /**
   * Odzbrojit (plán Dobytí vsi, fáze 1 – Úloha 5; village-conquest.md – Odzbrojit a nastěhovat se):
   * vybraní členové výpravy se zbraní (ozbrojený muž nebo kdokoli s lukem; ne muži rodu ani zajatci)
   * odloží zbraně a do konce výpravy bojují jako neozbrojení. Jde všude, na žádné vsi nezáleží
   * (předletové rozhodnutí N3); lidé ze vsi se neodzbrojují – nemají co (`verifyDisarm`).
   */
  | { kind: 'disarm' }
  /**
   * Odvézt (plán Dobývání budov – Úloha 7; building-capture.md – Vybavení budovy): stojící skupina
   * na mapě vsi `villageId` ve válce si naloží nejvýš `wants` a `raw` z budov k dispozici bez placení.
   * Use-case ověří jen místo a tvar (`verifyTake`), co se vejde, rozhodne krok výpravy (`takeAtVillage`).
   */
  | { kind: 'take-goods'; villageId: string; wants: TradeGoods; raw?: CraftRaw };

/** Vejít do hustého lesa pod místem kliknutí `pos` na mapě `cell` (`ExpeditionCommand` – `enter`). */
export interface ForestEnterTarget {
  kind: 'forest';
  cell: GridCell;
  pos: Pos;
}

/** Vejít do kostela `churchId` vlastní vsi `villageId` (`ExpeditionCommand` – `enter`). */
export interface ChurchEnterTarget {
  kind: 'church';
  villageId: string;
  churchId: number;
}

/** Cíl Vejít je les (jinak dům či kostel). */
const isForest = (
  target: Extract<ExpeditionCommand, { kind: 'enter' }>['target'],
): target is ForestEnterTarget => 'kind' in target && target.kind === 'forest';

/** Cíl Vejít je kostel (jinak dům či les). */
const isChurch = (
  target: Extract<ExpeditionCommand, { kind: 'enter' }>['target'],
): target is ChurchEnterTarget => 'kind' in target && target.kind === 'church';

/** Cíl Vejít je dům (ne les ani kostel) vsi výpravy (`ownHouseVillages`). */
function isOwnHouse(
  target: Extract<ExpeditionCommand, { kind: 'enter' }>['target'],
  villages: readonly string[],
): target is { villageId: string; dwellingId: number } {
  return (
    !isForest(target) &&
    !isChurch(target) &&
    typeof target.villageId === 'string' &&
    villages.includes(target.villageId)
  );
}

/** Vsi výpravy (`homeVillageIds`); bez běžící výpravy ves výběru – lidé ze vsi vyjdou nově. */
function ownHouseVillages(journey: JourneyState | null, ownId: string): readonly string[] {
  return journey ? homeVillageIds(journey) : [ownId];
}

/**
 * Proč příkaz nejde: důvod člověka (`ExpeditionPersonRefusal`; na zvíře i žena – `woman` – nikdo
 * jiný z výběru nemůže), cizí ves (`no-village`), z výběru nemůže nikdo (`nobody`), rekruti
 * z napadené vsi (`village-attacked`), tam nedojdou (`unreachable`), jezdci venku mají koně doma
 * (`horse-home`), zvíře lovu není venku (`no-quarry` – lov neběží, zvíře je v lese, padlé, nebo na
 * útěku), zápis vsi se při souběhu nepovedl ani po opakování (`busy`). Útok (groups.md – Rozhodnutí
 * plánu 2, 9 a 10): cíl na mapě vůdce výběru není nebo ho nikdo z výběru nevidí (`no-target`), bez
 * tlačítka Útok rod mimo válku (`not-at-war`), chráněný rod (`protected` – text ochrany v `text`).
 * Cíl, který už bojuje, odmítnutý není – útok se k jeho boji přidá (groups.md, bod 30). Lidé
 * v cizím boji (napadená skupina či host) dostanou tytéž příkazy jako útočník v boji (Úloha B6):
 * Jdi, Domů, Přes okraj a Útok jako záměr do výpravy boje (`defendInFight`), ostatní přímo; jen
 * útok na zvíře lovu jim neplatí (`engaged` – „V boji.“). Člověk, jehož číslo ve vsi má už člověk
 * jiné vsi ve výpravě hráče (čísla lidí jsou ve výpravě jedinečná – Úloha B9), nejde (`clash`).
 */
export type ExpeditionRefusal =
  | ExpeditionPersonRefusal
  | 'woman'
  | 'no-village'
  | 'nobody'
  | 'village-attacked'
  | 'unreachable'
  | 'horse-home'
  | 'no-quarry'
  | 'busy'
  | 'no-target'
  | 'not-at-war'
  | 'protected'
  | 'engaged'
  | 'npc-led'
  | 'clash'
  /** Obchod: špatná objednávka (cizí zboží, záporné či nekonečné množství, prázdná, bez `maxCoins`). */
  | 'trade-bad'
  /** Obchod: skupina nestojí na mapě vsi `hostId` (v pohybu, jinde, ve vsi, ve výpravě místní mřížky). */
  | 'trade-not-here'
  /** Obchod: ves rodu ve válce s rodem výpravy. */
  | 'at-war'
  /** Vejít: dům není ve vsi výpravy, nebo nestojí (shořel, zbořen). */
  | 'no-house'
  /** Vejít: pod místem kliknutí není hustý les (vykácen, jiná mřížka). */
  | 'no-forest'
  /** Vejít: kostel není ve vsi výpravy, nestojí (staveniště) nebo vyhořel. */
  | 'no-church'
  /** Vejít: jen neozbrojení a v obydlí vsi rodu není volné místo (jako krok výpravy – `dwellingRoom`). */
  | 'house-full';

/** Odmítnutý příkaz; `text` – důvod ochrany rodu (`protectedReason`) u `protected`. */
export interface ExpeditionRefused {
  ok: false;
  reason: ExpeditionRefusal;
  text?: string;
}

export type ExpeditionResult = { ok: true; journeyId: string } | ExpeditionRefused;

export interface ExpeditionInput {
  playerId: string;
  /** Domovská ves vybraných lidí – výběr přes dvě vsi nejde (Rozhodnutí 1). */
  villageId: string;
  /** Id vybraných lidí vsi (celá čísla, bez duplicit, 1–200). */
  people: number[];
  /**
   * Id vybraných vozů vsi (Úloha B2 – vozy s jídlem): jedou se spřežením a obilím s lidmi ze vsi
   * při rozkazu (`order`); jinak se nepoužijí. Chybí – žádné.
   */
  carts?: number[];
  command: ExpeditionCommand;
  /**
   * Vybraní zajatci výpravy vsi `villageId` (ves a číslo – čísla lidí se mezi vsemi opakují; Úloha 6
   * plánu 2026-12-08-captives-forest-herds): poslouchají jen rozkaz (`commandCaptives`), `people` je
   * pak prázdné. Chybí – žádní.
   */
  captives?: PersonRef[];
  /**
   * Vybrané kusy dobytka výpravy (id – `JourneyAnimal`; plán 2026-12-08-captives-forest-herds,
   * Úloha 13): jdou s vybranými při rozkazu a Vejít do lesa, kusy mimo výběr zůstanou stát. Chybí –
   * kusy jdou se svými hloučky.
   */
  animals?: number[];
  /**
   * Kusy dobytka vsi po druzích (Úloha 13): s rozkazem či Vejít do lesa a s lidmi ze vsi je ves vydá
   * (napřed dospělé – `takeHerd`) a jdou s nimi. Chybí – žádné.
   */
  villageAnimals?: Partial<Record<HerdSpecies, number>>;
  now: Date;
}

export interface ExpeditionDeps extends PlayerVillagesDeps {
  houses: Pick<HouseRepository, 'activeOf' | 'byId'>;
  villages: VillageRepository;
  /** Výpravy; `onCell` – skupiny jiných výprav na mapě, cíl Útoku (`partiesOnCell`). */
  /**
   * `activeAlarming` – výpravy s nájezdem na ves hráče (vesničané v boji – `raidDefenders`); bez něj
   * (správce) jdou vesničané jako dřív.
   */
  journeys: Pick<JourneyRepository, 'activeIn' | 'checkpoint' | 'create' | 'addIntent' | 'onCell'> &
    Partial<Pick<JourneyRepository, 'activeAlarming'>>;
  /**
   * Mapy políček – krajina a překážky pro ověření rozkazu a domov výpravy; výprava místní mřížky
   * rodu (lov odříznutého nováčka) z krajiny vsi (`journeyCells`).
   */
  cells: JourneyCells;
  world: WorldClock;
  seeds: SeedSource;
  /** Seed světa – hranice světa (maska) pro rozkaz přejít (`orderAim`): za hory nikdo nedojde. */
  worldSeed: number;
  /** Nové id výpravy (uuid). */
  newId: () => string;
  /** Války a ochrana rodu cíle Útoku (`activeBetween`, `ownAttackAt` – `protectionReason`). */
  wars: Pick<WarRepository, 'activeBetween' | 'ownAttackAt'>;
  /**
   * Svět karavan kupců – cíl Útoku karavana (plán 2026-12-06-groups – Úloha B14). Chybí – karavana
   * cílem není (`no-target`).
   */
  caravanWorld?: Pick<CaravanPresenceDeps, 'caravans' | 'worldSeed'>;
}

const SURRENDER_ORDERS: readonly SurrenderOrder[] = ['kill', 'lead', 'leave'];

/** Nejvíc lidí v jednom výběru – ochrana vstupu (návrh Clauda), ne pravidlo hry. */
const MAX_PEOPLE = 200;

/**
 * Rozkaz lidem, kteří už ve výpravě jsou – záměr na takt teď + `INTENT_LEAD_TICKS` bez zámku
 * a bez zápisu do vsi (Rozhodnutí 11). Je-li ve výběru někdo, kdo by šel ze vsi (rekrut), nebo
 * útočník předchozího lovu, kterému ves změní značku (`rejoining`), nezapíše nic a vrátí `recruits`
 * – volající pak pod zámkem hráče zavolá `musterExpedition`. Výjimka: „Jdi sem“ do dvorce domovské
 * vsi je pro členy Domů a rekruti z výběru vypadnou – zůstanou doma (`homeByManor`). Nezpůsobilí
 * z výběru vypadnou; nemůže-li nikdo, důvod prvního z nich (jinak `nobody`).
 */
export async function commandParty(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
): Promise<ExpeditionResult | { ok: false; reason: 'recruits' }> {
  // Zapálit jde bez výběru lidí – muže vybere krok výpravy (`setFire`)
  if (input.command.kind === 'set-fire') return commandSetFire(deps, input, input.command);
  // jen zajatci – jen rozkaz; s vlastními lidmi jdou v jejich záměru (`select` – `Chosen.captives`)
  if (input.captives !== undefined && input.people.length === 0) {
    return commandCaptives(deps, input);
  }
  // jen kusy dobytka výpravy – rozkaz jim dá pasák (Úloha 15 plánu 2026-12-08-captives-forest-herds)
  if (input.people.length === 0 && input.animals !== undefined) {
    return commandAnimals(deps, input);
  }
  // vesničané v boji nájezdu na ves hráče – rozkaz do výpravy útočníka (`defendRaid`); se zbytkem
  // výběru, který jde ze vsi, až v `musterExpedition` (jinak by šel záměr dvakrát)
  const raid = await raidDefenders(deps, input);
  if (raid === null) return commandMembers(deps, input);
  if (raid.rest.length === 0) return defendRaid(deps, input, raid);
  const result = await commandMembers(deps, { ...input, people: raid.rest });
  if (!result.ok && result.reason === 'recruits') return result;
  const defended = await defendRaid(deps, input, raid);
  return result.ok || !defended.ok ? result : defended;
}

/**
 * Zapálit (`set-fire`; plán Dobývání budov – Úloha 6): běžící výprava hráče stojí na mapě vsi
 * `villageId` (jinak `no-target`), rod vsi je ve válce s rodem výpravy (`not-at-war`), budova
 * `building` je k dispozici (`buildingsAtHandOn`), stojí (obydlí; kostel se střechou) a nejbližší
 * schopný muž k ní dojde (`torchBearer`) – jinak `no-target`, s textem „Nikdo nemůže zapálit.“, když
 * jde o muže. Záměr `set-fire` nese jen ves a budovu, muže vybere krok výpravy.
 */
async function commandSetFire(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  command: Extract<ExpeditionCommand, { kind: 'set-fire' }>,
): Promise<ExpeditionResult> {
  const { villageId, building } = command;
  if (typeof villageId !== 'string' || !validBuilding(building)) return NOBODY;
  const own = await findPlayerVillage(deps, input);
  if (!own) return { ok: false, reason: 'no-village' };
  const id = await deps.journeys.activeIn(input.playerId, own.village.id);
  const point = id === null ? null : await deps.journeys.checkpoint(id);
  if (id === null || !point) return NOBODY;
  const journey = upgradeJourney(point.state);
  if (journey.localGrid || homeVillageIds(journey).includes(villageId)) return refused('no-target');
  let cell: GridCell | null = null;
  for (const g of journey.groups) {
    if ((await deps.cells.mapOf(g.cell)).villageIds.includes(villageId)) {
      cell = g.cell;
      break;
    }
  }
  if (cell === null) return refused('no-target');
  const hand = await buildingsAtHandOn(deps, journey, cell, villageId);
  if (!hand.ok) return refused(hand.reason === 'not-at-war' ? 'not-at-war' : 'no-target');
  if (!hand.refs.some((r) => sameBuilding(r, building))) return refused('no-target');
  const at = await buildingDoorOf(deps, villageId, building);
  if (at === null) return refused('no-target');
  const grid = await mapGrid(deps, cell, own.village.state.lastDay);
  if (torchBearer(journey, cell, at, grid) === null) {
    return { ok: false, reason: 'no-target', text: 'Nikdo nemůže zapálit.' };
  }
  const queued = await queue(deps, input, id, journey.tick, [], [], null);
  return queued ? journeyOk(id) : NOBODY;
}

/** Tvar budovy v příkazu Zapálit – obydlí, nebo kostel s celým číslem. */
function validBuilding(b: unknown): b is CaptureRef {
  if (typeof b !== 'object' || b === null) return false;
  const x = b as { kind?: unknown; dwellingId?: unknown; churchId?: unknown };
  return (
    (x.kind === 'dwelling' && Number.isSafeInteger(x.dwellingId)) ||
    (x.kind === 'church' && Number.isSafeInteger(x.churchId))
  );
}

function sameBuilding(a: CaptureRef, b: CaptureRef): boolean {
  return a.kind === 'church'
    ? b.kind === 'church' && a.churchId === b.churchId
    : b.kind === 'dwelling' && a.dwellingId === b.dwellingId;
}

/** Dveře kostela, nebo střed obydlí `building` vsi `villageId` (kam muž dojde); nestojí – null. */
async function buildingDoorOf(
  deps: ExpeditionDeps,
  villageId: string,
  building: CaptureRef,
): Promise<Pos | null> {
  const state = (await deps.villages.find(villageId))?.state;
  if (building.kind === 'dwelling') {
    const d = state?.dwellings.find((x) => x.id === building.dwellingId);
    return d ? { x: d.position.x, z: d.position.z } : null;
  }
  const church = state?.churches?.find((c) => c.id === building.churchId);
  if (church === undefined || !churchRoofed(church)) return null;
  const door = churchDoor(church.type, church.dims, church.position);
  return { x: door.x, z: door.z };
}

/**
 * Rozkaz jen kusům dobytka výpravy (groups.md, řádek 48 – pasák je člověk, který je u stáda
 * nejblíž; Úloha 15 plánu 2026-12-08-captives-forest-herds): u každého hloučku s vybranými kusy
 * nejbližší vlastní člověk do `HERDS.herderM` (`herdersOf`) – rozkaz dostanou pasáci jedné vsi
 * (čísla lidí jsou jedinečná jen s vsí) s kusy, jako by je hráč vybral s nimi. Kusy ze vsi jdou
 * jen s lidmi ze vsi – bez lidí se nepoužijí. Jen rozkaz a Vejít do lesa; jiný příkaz, kusy bez
 * výpravy či bez pasáka – `nobody`.
 */
async function commandAnimals(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
): Promise<ExpeditionResult | { ok: false; reason: 'recruits' }> {
  const ids = animalsOf(input, null).animals;
  if (ids === undefined || ids.length === 0) return NOBODY;
  const own = await findPlayerVillage(deps, input);
  if (!own) return { ok: false, reason: 'no-village' };
  const id = await deps.journeys.activeIn(input.playerId, own.village.id);
  const point = id === null ? null : await deps.journeys.checkpoint(id);
  if (!point) return NOBODY;
  const herders = herdersOf(upgradeJourney(point.state), ids);
  const village = herders[0]?.ref.villageId;
  if (village === undefined) return NOBODY;
  const people = herders.filter((m) => m.ref.villageId === village).map((m) => m.ref.personId);
  const next: ExpeditionInput = { ...input, villageId: village, people };
  delete next.villageAnimals;
  return commandParty(deps, next);
}

/** `commandParty` bez vesničanů v boji nájezdu. */
async function commandMembers(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
): Promise<ExpeditionResult | { ok: false; reason: 'recruits' }> {
  const selected = await select(deps, input);
  if (!selected.ok) return selected;
  const { asked, picked } = await homeByManor(deps, input, selected);
  if (picked.chosen.recruits.length > 0 || rejoining(picked, asked.command).length > 0) {
    return { ok: false, reason: 'recruits' };
  }
  const defended = await defendInFight(deps, asked, picked);
  const { journeyId, journey } = picked.situation;
  if (picked.chosen.members.length === 0 && !picked.chosen.captives) return defended ?? NOBODY;
  // jen členové (a zajatci) – výprava běží a domov je její
  const plan: Plan = { ...picked, home: journey!.home, houseId: null };
  const verdict = await verify(deps, asked, plan);
  if (!verdict.ok) return defended?.ok === true ? journeyOk(journeyId!) : verdict;
  const people = memberIds(plan.chosen);
  const captives = captiveRefs(plan.chosen);
  const queued = await queue(
    deps,
    asked,
    journeyId!,
    journey!.tick,
    people,
    [],
    verdict.target,
    [],
    undefined,
    captives,
    animalsOf(asked, null),
  );
  return queued || defended?.ok === true ? journeyOk(journeyId!) : NOBODY;
}

/**
 * Rozkaz zajatcům výpravy (groups.md, řádek 39 – zajatec poslouchá, nemůže útočit; Úloha 6 plánu
 * 2026-12-08-captives-forest-herds): jen rozkaz (Jdi sem, Přes okraj, Domů – „Domů“ zajatce vede do
 * vsi věznitele) živým zajatcům výpravy vsi `villageId` (ves a číslo – `memberKey`) mimo cizí boj,
 * ověřený jako rozkaz členům (`verify`; „Jdi sem“ do dvorce je Domů – `homeByManor`). Záměr `order`
 * s `people: []` a `captives`. Jiný příkaz, vlastní lidé ve výběru, špatný vstup a nikdo – `nobody`.
 * Zajatce s vlastními lidmi vede jejich záměr (`select` – `Chosen.captives`).
 */
async function commandCaptives(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
): Promise<ExpeditionResult> {
  const refs = validCaptives(input.captives);
  if (refs === null || input.people.length > 0 || !CAPTIVE_COMMANDS.has(input.command.kind)) {
    return NOBODY;
  }
  const own = await findPlayerVillage(deps, input);
  if (!own) return { ok: false, reason: 'no-village' };
  const id = await deps.journeys.activeIn(input.playerId, own.village.id);
  const point = id === null ? null : await deps.journeys.checkpoint(id);
  if (id === null || point === null) return NOBODY;
  const journey = upgradeJourney(point.state);
  const members = heldCaptives(journey, refs);
  if (members.length === 0) return NOBODY;
  const situation: Situation = { own, day: own.village.state.lastDay, journeyId: id, journey };
  const picked: Picked = {
    ok: true,
    situation,
    chosen: { members, recruits: [] },
    defenders: [],
    maps: new Map(),
  };
  const { asked } = await homeByManor(deps, input, picked);
  const verdict = await verify(deps, asked, { ...picked, home: journey.home, houseId: null });
  if (!verdict.ok) return verdict;
  const captives = captiveRefs({ members: [], recruits: [], captives: members });
  const queued = await queue(deps, asked, id, journey.tick, [], [], null, [], undefined, captives);
  return queued ? journeyOk(id) : NOBODY;
}

/** Příkazy, které poslouchají zajatci: rozkaz, Vejít a Vyjít (groups.md, řádky 39–45). */
const CAPTIVE_COMMANDS: ReadonlySet<ExpeditionCommand['kind']> = new Set([
  'order',
  'enter',
  'exit',
]);

/** Živí zajatci výpravy z `refs` (ves a číslo – `memberKey`) mimo cizí boj (`engaged`). */
function heldCaptives(journey: JourneyState, refs: readonly PersonRef[]): JourneyMember[] {
  const wanted = new Set(refs.map((ref) => memberKey({ ref })));
  const engaged = engagedGroups(journey);
  return journey.members.filter(
    (m) =>
      m.status === 'active' &&
      m.captive !== undefined &&
      wanted.has(memberKey(m)) &&
      !engaged.has(m.group),
  );
}

/** Zajatci výběru pro záměr (ves a číslo); žádní – undefined (záměr je nenese). */
function captiveRefs(chosen: Chosen): PersonRef[] | undefined {
  const held = chosen.captives ?? [];
  if (held.length === 0) return undefined;
  return held.map((m) => ({ villageId: m.ref.villageId, personId: m.ref.personId }));
}

/** Zajatci od klienta: 1–`MAX_PEOPLE` dvojic ves a číslo bez duplicit; jinak null. */
function validCaptives(captives: unknown): PersonRef[] | null {
  if (!Array.isArray(captives) || captives.length === 0 || captives.length > MAX_PEOPLE) {
    return null;
  }
  const out: PersonRef[] = [];
  const keys = new Set<string>();
  for (const c of captives as unknown[]) {
    if (typeof c !== 'object' || c === null) return null;
    const { villageId, personId } = c as Record<string, unknown>;
    if (typeof villageId !== 'string' || !Number.isInteger(personId)) return null;
    const ref = { villageId, personId: personId as number };
    const key = memberKey({ ref });
    if (keys.has(key)) return null;
    keys.add(key);
    out.push(ref);
  }
  return out;
}

/**
 * Vybraní lidé dostanou příkaz a způsobilí lidé ze vsi se k výpravě domovské vsi přidají – volající
 * drží zámek hráče (web `guardedAction`):
 * 1. ves – rekruti odejdou (`away: journey` s id výpravy, bez výpravy nové `newId()`) a vezmou si
 *    jídlo na cestu ze zásob vsi (`takeTravelFood`, `away.fed`; groups.md – body 21–23); s rozkazem
 *    s nimi vyjedou vybrané vozy se spřežením, naložené obilím (`takeTravelCarts` – Úloha B2); ověří se
 *    znovu na čerstvém stavu vsi (souběžný zápis) – kdo mezitím nesmí, příkaz odmítne celý; na
 *    zvíře (`strike`) odejdou se značkou lovu (`away.huntId`), útočníci předchozího lovu dostanou
 *    značku tohoto (`moveHuntAway`) a ves zaplatí den práce každého z nich (`reserveBeaters`);
 * 2. bez výpravy ji založí (`newJourney` s rekruty a rozkazem); Osedlat a Sesednout jdou hned
 *    po založení jako záměr;
 * 3. s výpravou záměr s id členů a rekruty (`addIntent`);
 * 4. výprava mezitím skončila (`addIntent` null) – rekruti se vrátí (`away` zmizí) a vše se jednou
 *    zopakuje od začátku (s novou výpravou); podruhé výběr odmítne (`nobody`);
 * 5. založení selže – rekruti se vrátí a chyba jde dál.
 * Záměr přijatý těsně před koncem výpravy, na který už krok nedojde, kryje poslední `away-ends`
 * výpravy bez `personIds` (vrátí každého s jejím id – `journey.ts`, `finishGroup`).
 */
export async function musterExpedition(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
): Promise<ExpeditionResult> {
  // vesničané v boji nájezdu na ves hráče – rozkaz do výpravy útočníka (`defendRaid`), zbytek dál
  const raid = await raidDefenders(deps, input);
  if (raid === null) return musterPeople(deps, input);
  const defended = await defendRaid(deps, input, raid);
  if (raid.rest.length === 0) return defended;
  const result = await musterPeople(deps, { ...input, people: raid.rest });
  return result.ok || !defended.ok ? result : defended;
}

/** `musterExpedition` bez vesničanů v boji nájezdu. */
async function musterPeople(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
): Promise<ExpeditionResult> {
  let defended: ExpeditionResult | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const selected = await select(deps, input);
    if (!selected.ok) return selected;
    const { asked, picked } = await homeByManor(deps, input, selected);
    // lidé v cizím boji dostanou rozkaz jednou (Úloha B6), zbytek výběru jde dál
    if (attempt === 0) defended = await defendInFight(deps, asked, picked);
    const ok = (refusal: ExpeditionResult): ExpeditionResult =>
      defended?.ok === true && picked.situation.journeyId !== null
        ? journeyOk(picked.situation.journeyId)
        : refusal;
    const { members, recruits, captives } = picked.chosen;
    if (members.length === 0 && recruits.length === 0 && !captives) {
      return ok(defended ?? NOBODY);
    }
    const plan = await homeOf(deps, asked, picked);
    if (!plan.ok) return ok(plan);
    const verdict = await verify(deps, asked, plan);
    if (!verdict.ok) return ok(verdict);
    const done = await carryOut(deps, asked, plan, verdict.target);
    if (done !== 'ended') return done;
  }
  return NOBODY;
}

/**
 * „Jdi sem“ do dvorce domovské vsi (dům, pozemek i dvůr – `manorArea`) je pro lidi výpravy Domů
 * (lord-control.md – Rozkazy; Martin 18. 11. 2026 o knížeti: „když mám knížete označeného a pošlu
 * ho do dvorce, tak je to pro něj ten stejný příkaz jako návrat domů“; pro ostatní lidi výpravy
 * návrh Clauda). Lidé ze vsi ve výběru zůstanou doma – doma už jsou (návrh Clauda); výběr bez
 * lidí výpravy jde do dvorce jako dřív. Bez políčka rozkazu platí mapa vůdce výběru (jako
 * `verifyOrder`). Vrací vstup, se kterým se pokračuje (`asked` – příkaz Domů místo „Jdi sem“),
 * a výběr.
 */
async function homeByManor(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  picked: Picked,
): Promise<{ asked: ExpeditionInput; picked: Picked }> {
  const same = { asked: input, picked };
  const { command } = input;
  const { journey, own } = picked.situation;
  const { members } = picked.chosen;
  // lidé v cizím boji (Úloha B6) – „Jdi sem“ do dvorce je pro ně také Domů; zajatci s vlastními
  // lidmi se měří jako v kroku výpravy (`Chosen.captives`)
  const led = [...members, ...(picked.chosen.captives ?? [])];
  const leader = partyLeader(led.length > 0 ? led : picked.defenders);
  if (command.kind !== 'order' || command.order.kind !== 'go' || !journey || !leader) return same;
  const cell = command.order.cell ?? journey.groups.find((g) => g.id === leader.group)!.cell;
  if (!sameCell(cell, journey.home.cell)) return same;
  const map = await mapOn(deps, picked.maps, cell, journey);
  const area = manorArea(own.village.state, map.landscape);
  if (!area || !inManorArea(area, command.order.pos)) return same;
  return {
    asked: { ...input, command: { kind: 'order', order: { kind: 'home' } } },
    picked: { ...picked, chosen: { ...picked.chosen, recruits: [] } },
  };
}

const NOBODY = { ok: false, reason: 'nobody' } as const;

/** Ověřený příkaz: cíl Útoku z fakt jeho bodu (`attack`), jinak null. */
type Verdict = { ok: true; target: FightTarget | null } | ExpeditionRefused;

const refused = (reason: ExpeditionRefusal): ExpeditionRefused => ({ ok: false, reason });

/** Důvod u kurzoru: Útok bez Ctrl na budovu, ke které vůdce výběru po mapě nedojde. */
export const DOOR_UNREACHABLE = 'Ke dveřím se nedá dojít.';

function journeyOk(journeyId: string): { ok: true; journeyId: string } {
  return { ok: true, journeyId };
}

/** Ves hráče a běžící výprava její domovské vsi (kontrolní bod, starší převede `upgradeJourney`). */
interface Situation {
  own: PlayerVillage;
  /** Den vsi (`lastDay`) – podle něj se ověřují lidé a koně. */
  day: number;
  journeyId: string | null;
  journey: JourneyState | null;
}

/** Komu příkaz platí: členové výpravy a rekruti ze vsi, oba v pořadí výběru. */
interface Chosen {
  members: JourneyMember[];
  recruits: JourneyRecruit[];
  /**
   * Zajatci výpravy vybraní s vlastními lidmi (`ExpeditionInput.captives`; jako v 0 A.D. – jeden
   * výběr): jen s rozkazem (`order`) jdou v témž záměru, aby se skupina nedělila; jiný příkaz platí
   * jen vlastním lidem a zajatci stojí. Chybí – žádní (nikdy prázdné).
   */
  captives?: JourneyMember[];
}

/** Výběr rozdělený podle příkazu (`select`) – bez domova výpravy. */
interface Picked {
  ok: true;
  situation: Situation;
  chosen: Chosen;
  /**
   * Členové v cizím boji (napadená skupina či host – `engaged`), kterým příkaz platí jako rozkaz
   * v boji (`defendInFight` – Úloha B6); v `chosen` nejsou.
   */
  defenders: JourneyMember[];
  /** Mapy načtené během use-case (domov, ověření rozkazu) – podle `x,y`. */
  maps: Map<string, CampaignMap>;
}

interface Plan extends Picked {
  /** Domov výpravy – běžící, nebo nové (dvorec vsi). */
  home: CampaignVillage;
  /** Rod hráče pro novou výpravu; s běžící výpravou null. */
  houseId: string | null;
  /**
   * Domov vsi výběru (dvorec – odtud vyjdou noví lidé), je-li jiná než `home` běžící výpravy hráče
   * (lidé z víc vsí – Úloha B9); chybí – `home`.
   */
  own?: CampaignVillage;
}

/**
 * Výběr hráče rozdělený podle příkazu (bez zápisu a bez dotazu na rod a mapy): špatný výběr
 * (`nobody`), cizí ves (`no-village`), útok bez zvířete venku (`no-quarry` – `quarryOut`), nikdo
 * nemůže (důvod prvního odmítnutého, jinak `nobody`), skupině s NPC velitelem jen část nebo jiný
 * příkaz než Jdi, Útok, Stráž a Domů (`npc-led` – „Vede je {jméno}.“; groups.md, bod 12d).
 */
async function select(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
): Promise<Picked | ExpeditionRefused> {
  if (!validPeople(input.people)) return NOBODY;
  const refs = input.captives === undefined ? null : validCaptives(input.captives);
  if (input.captives !== undefined && refs === null) return NOBODY;
  const own = await findPlayerVillage(deps, input);
  if (!own) return { ok: false, reason: 'no-village' };
  const id = await deps.journeys.activeIn(input.playerId, own.village.id);
  const point = id === null ? null : await deps.journeys.checkpoint(id);
  const journey = point ? upgradeJourney(point.state) : null;
  const situation: Situation = {
    own,
    day: own.village.state.lastDay,
    journeyId: journey ? id : null,
    journey,
  };
  if (input.command.kind === 'strike' && !(journey?.hunt && quarryOut(journey.hunt))) {
    return { ok: false, reason: 'no-quarry' };
  }
  // skupina bez velitele (padl a nemá dědice) hráče neposlouchá (groups.md – Padne-li velitel)
  if (journey && npcLeaderlessRefusal(journey, input.people)) {
    return { ok: false, reason: 'npc-led', text: 'Nemají velitele.' };
  }
  const led = journey ? npcLedRefusal(journey, input.command.kind, input.people) : null;
  if (led !== null) {
    return { ok: false, reason: 'npc-led', text: led ? `Vede je ${led}.` : 'Vede je jiný.' };
  }
  const split = splitPeople(situation, input.people, input.command);
  const chosen = chooseFor(input.command, split, journey, own.village, situation.day);
  // zajatci s vlastními lidmi – jen rozkaz, Vejít a Vyjít, v témž záměru (Jdi sem, Domů)
  const held =
    journey && refs && CAPTIVE_COMMANDS.has(input.command.kind) ? heldCaptives(journey, refs) : [];
  if (held.length > 0) chosen.captives = held;
  const { defenders } = split;
  if (
    chosen.members.length === 0 &&
    chosen.recruits.length === 0 &&
    held.length === 0 &&
    defenders.length === 0
  ) {
    return { ok: false, reason: split.refusal ?? 'nobody' };
  }
  return { ok: true, situation, chosen, defenders, maps: new Map() };
}

/**
 * Domov výpravy: běžící výpravy, jinak nové – rod hráče (`no-village`) s místem na mapě světa
 * (`unreachable`) a dvorec vsi (`journeyHome`). Odříznutý nováček bez běžící výpravy místní
 * mřížky (lovu) nemá odkud vyjet (`unreachable`); během lovu je ves jako každá jiná, hranici mapy
 * vsi drží `verifyOrder` (hunting.md – Lov odříznutého nováčka).
 */
async function homeOf(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  picked: Picked,
): Promise<Plan | { ok: false; reason: ExpeditionRefusal }> {
  const { own, journey } = picked.situation;
  const cell = own.settlement.worldCell;
  if (journey) {
    // výprava hráče z jiné vsi – lidé téhle vsi vyjdou od jejího dvorce (Úloha B9)
    const known = homeOfVillage(journey, own.village.id);
    if (known.villageId === own.village.id) return { ...picked, home: journey.home, houseId: null };
    if (!cell || journey.localGrid) return { ok: false, reason: 'unreachable' };
    const map = await mapOn(deps, picked.maps, cell, null);
    const place: CampaignVillage = {
      villageId: own.village.id,
      name: own.village.name,
      cell: { ...cell },
      pos: journeyHome(own.village.state, cell, map.landscape),
    };
    return { ...picked, home: journey.home, houseId: null, own: place };
  }
  const house = await deps.houses.activeOf(input.playerId);
  if (!house) return { ok: false, reason: 'no-village' };
  if (house.placedAt === null || !cell) return { ok: false, reason: 'unreachable' };
  const map = await mapOn(deps, picked.maps, cell, null);
  const home: CampaignVillage = {
    villageId: own.village.id,
    name: own.village.name,
    cell: { ...cell },
    pos: journeyHome(own.village.state, cell, map.landscape),
  };
  return { ...picked, home, houseId: house.id };
}

/** Celá čísla bez duplicit, 1–`MAX_PEOPLE` (vstup od klienta). */
function validPeople(people: unknown): people is number[] {
  if (!Array.isArray(people) || people.length === 0 || people.length > MAX_PEOPLE) return false;
  const seen = new Set<number>();
  for (const id of people) {
    if (!Number.isInteger(id) || seen.has(id as number)) return false;
    seen.add(id as number);
  }
  return true;
}

/**
 * Rozdělení výběru (Rozhodnutí 3): člen = osoba s `away: journey` běžící výpravy, která je v jejím
 * bodu živá; člen skupiny v cizím boji (`engaged`) dostane příkaz jako útočník v boji (Úloha B6):
 * rozkaz a Útok jako obránce (`defenders` – záměr do výpravy boje), Stráž, Osedlat, Sesednout a Pobít
 * / Odvést / Nechat jako ostatní členové (boj neopouštějí); na zvíře vypadne s důvodem „V boji.“
 * (bod může být starší – pozdější napadení zahodí rozkaz krok); ostatní přes
 * `expeditionRecruit` – nezpůsobilí vypadnou (první důvod se pamatuje). Kdo z hloučku právě došel domů (v bodu už není,
 * ves ho má pryč do `away-ends`), je tak `away`. Id, které ve vsi není, se přeskočí. Na zvíře
 * (`strike`) jde člen jen bez důvodu `strikeRefusal` a člověk ze vsi přes `huntRecruit`.
 */
function splitPeople(
  situation: Situation,
  people: readonly number[],
  command: ExpeditionCommand,
): Chosen & { refusal: ExpeditionRefusal | null; defenders: JourneyMember[] } {
  const { own, day, journey } = situation;
  const state = own.village.state;
  const persons = new Map(state.people.map((p) => [p.id, p]));
  const members = journey ? commandable(journey) : new Map<number, JourneyMember>();
  const engaged = engagedGroups(journey);
  const out: Chosen & { refusal: ExpeditionRefusal | null; defenders: JourneyMember[] } = {
    members: [],
    recruits: [],
    refusal: null,
    defenders: [],
  };
  const commandsFight = command.kind === 'order' || command.kind === 'attack';
  for (const id of people) {
    const person = persons.get(id);
    // člověk jiné vsi ve výpravě hráče – scéna ho posílá s vsí domova výpravy (pohled výpravy;
    // Úloha B9 – čísla jsou ve výpravě jedinečná); z jiné vsi platí číslo jejího člověka
    const other = members.get(id);
    const foreign =
      other !== undefined &&
      other.ref.villageId !== own.village.id &&
      own.village.id === journey?.home.villageId;
    if (!person && !foreign) continue;
    const away = person?.away;
    // i muž tažení převedeného na výpravu (`away: campaign` se stejným id – `isJourneyAway`)
    const member = foreign
      ? other
      : isJourneyAway(away) && away?.refId === journey?.id
        ? members.get(id)
        : undefined;
    if (member) {
      if (engaged.has(member.group) && commandsFight) {
        out.defenders.push(member);
        continue;
      }
      const refusal =
        command.kind !== 'strike'
          ? null
          : engaged.has(member.group)
            ? 'engaged'
            : strikeRefusal(journey!, member);
      if (refusal !== null) out.refusal ??= refusal;
      else out.members.push(member);
      continue;
    }
    if (!person) continue;
    // zajatec z cizí vsi číslo neblokuje – výprava rozlišuje ves a číslo (Úloha 4)
    const taken = journey?.members.some(
      (m) => m.ref.personId === id && m.ref.villageId !== own.village.id && !m.captive,
    );
    const recruit = taken ? 'clash' : recruitFor(command, state, person, day, own.village.id);
    if (typeof recruit === 'string') out.refusal ??= recruit;
    else out.recruits.push(recruit);
  }
  return out;
}

/** Člověk ze vsi pro příkaz: na zvíře `huntRecruit` (žena a mladší 14 let ne), jinak `expeditionRecruit`. */
function recruitFor(
  command: ExpeditionCommand,
  state: VillageState,
  person: Person,
  day: number,
  villageId: string,
): JourneyRecruit | ExpeditionRefusal {
  return command.kind === 'strike'
    ? huntRecruit(state, person, day, villageId)
    : expeditionRecruit(state, person, day, villageId);
}

/**
 * Členové výběru, kteří jdou na zvíře se značkou jiného lovu (přišli ze vsi na předchozí lov
 * výpravy): ves jim značku změní a zaplatí další den práce (`moveHuntAway`; jeden den na každý lov –
 * Martin 22. 11. 2026: „práce těch lidí se odečte pouze za 1 den“, návrh Clauda). Jiný příkaz nikdo.
 */
function rejoining(picked: Picked, command: ExpeditionCommand): number[] {
  const hunt = picked.situation.journey?.hunt;
  if (command.kind !== 'strike' || hunt === undefined) return [];
  return picked.chosen.members
    .filter((m) => m.huntId !== undefined && m.huntId !== hunt.id)
    .map((m) => m.ref.personId);
}

/**
 * Živí vlastní lidé výpravy podle id osoby – zajatce čísla v příkazu neadresují (Úloha 4 plánu
 * 2026-12-08-captives-forest-herds). Padlý vojvoda skupině nevadí (groups.md – Rozhodnutí plánu 12).
 */
function commandable(s: JourneyState): Map<number, JourneyMember> {
  return new Map(
    s.members.filter((m) => m.status === 'active' && !m.captive).map((m) => [m.ref.personId, m]),
  );
}

/**
 * Rozkaz v cizím boji (Úloha B6 – groups.md, bod 7): Jdi, Domů, Přes okraj beze změny; Útok jako
 * útočníkovi – cíl ověří `verifyAttack` z místa obránců (dohled, válka, ochrana; odmítnutí vrátí)
 * a záměr nese ověřený cíl (`assault` – skupina s člověkem či bez, ves). Jiný příkaz – null.
 */
async function defendOrderOf(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  picked: Picked,
): Promise<DefendOrder | ExpeditionRefused | null> {
  const { command } = input;
  if (command.kind === 'order') return cleanOrder(command.order);
  if (command.kind !== 'attack') return null;
  const { journey } = picked.situation;
  const plan: Plan = {
    ...picked,
    chosen: { members: picked.defenders, recruits: [] },
    home: journey!.home,
    houseId: null,
  };
  const verdict = await verifyAttack(deps, input, plan, command);
  if (!verdict.ok) return verdict;
  return verdict.target === null ? null : { kind: 'assault', target: verdict.target };
}

/**
 * Lidé výběru v cizím boji (`Picked.defenders`) dostanou příkaz jako rozkaz v boji (Úloha B6):
 * po bojích (`engaged` jejich skupiny – výprava a boj) záměr `defend` do výpravy, které boj patří,
 * za hráče na takt teď + `INTENT_LEAD_TICKS`, nejdřív za jejím bodem; skončená výprava nic. Vrací
 * null bez obránců, odmítnutí Útoku (`defendOrderOf`), jinak výsledek – zapsalo se, nebo `nobody`.
 */
async function defendInFight(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  picked: Picked,
): Promise<ExpeditionResult | null> {
  const { journey, journeyId } = picked.situation;
  if (picked.defenders.length === 0 || journey === null || journeyId === null) return null;
  const byFight = new Map<string, { ref: FightRef; people: number[] }>();
  const partyOf = new Map(journey.groups.map((g) => [g.id, g.party]));
  for (const m of picked.defenders) {
    const engaged = journey.parties.find((p) => p.id === partyOf.get(m.group))?.engaged;
    if (engaged === undefined) continue;
    const key = `${engaged.journeyId}:${engaged.fightId}`;
    const entry = byFight.get(key) ?? {
      ref: { journeyId: engaged.journeyId, fightId: engaged.fightId },
      people: [],
    };
    entry.people.push(m.ref.personId);
    byFight.set(key, entry);
  }
  const order = await defendOrderOf(deps, input, picked);
  if (order === null) return NOBODY;
  if ('ok' in order) return order;
  let queued = false;
  for (const { ref, people } of byFight.values()) {
    const now = tickOfMs(input.now.getTime(), deps.world);
    // týž rozkaz i vlastní výpravě: skončí-li boj dřív, než ho jeho výprava přijme, lidé by zůstali
    // stát, ač hráč dostal potvrzení (`engaged.then`). Útok jen na jiný cíl než skupinu: klik na
    // nepřítele v boji po jeho konci nic neznamená a pronásledování by hráč nečekal
    const own: JourneyCommand | null =
      order.kind === 'attack' || (order.kind === 'assault' && order.target.kind === 'party')
        ? null
        : order.kind === 'assault'
          ? { kind: 'attack', target: order.target, people, fight: ref }
          : { kind: 'order', order, people, fight: ref };
    if (own !== null) {
      const added = await deps.journeys.addIntent(journeyId, {
        tick: Math.max(now, journey.tick) + INTENT_LEAD_TICKS,
        byPlayer: input.playerId,
        body: own,
      });
      if (added !== null) queued = true;
    }
    const point = await deps.journeys.checkpoint(ref.journeyId);
    if (point === null) continue;
    const since = upgradeJourney(point.state).tick;
    const tick = Math.max(now, since) + INTENT_LEAD_TICKS;
    const body: JourneyCommand = {
      kind: 'defend',
      fightId: ref.fightId,
      journeyId,
      people,
      order,
    };
    const added = await deps.journeys.addIntent(ref.journeyId, {
      tick,
      byPlayer: input.playerId,
      body,
    });
    if (added !== null) queued = true;
  }
  return queued ? journeyOk(journeyId) : NOBODY;
}

/** Hloučky napadených skupin výpravy (`engaged`) – jejich lidé jsou v boji. */
function engagedGroups(s: JourneyState | null): Set<number> {
  const parties = new Set(s?.parties.filter((p) => p.engaged).map((p) => p.id) ?? []);
  return new Set(s?.groups.filter((g) => parties.has(g.party)).map((g) => g.id) ?? []);
}

/**
 * Kdo příkaz dostane: rozkaz, útok na zvíře a hlídání – všichni (hlídání s lidmi ze vsi pak
 * odmítne `verify`); Osedlat – členové skupin, které s koňmi nepracují, a ze vsi jen jezdci (návrh
 * Clauda – ostatní pracují dál, přidá je až rozkaz); Sesednout – jen členové skupin bez práce s koňmi (lidé ze vsi na koni nesedí). Skupina s prací
 * s koňmi Osedlat ani Sesednout nevidí (`journey-parties.ts`).
 */
function chooseFor(
  command: ExpeditionCommand,
  split: Chosen,
  journey: JourneyState | null,
  home: { id: string; state: VillageState },
  day: number,
): Chosen {
  const all = ['order', 'strike', 'patrol', 'attack'] as const;
  if ((all as readonly string[]).includes(command.kind)) {
    return { members: split.members, recruits: split.recruits };
  }
  const busy = new Set(journey?.parties.filter((p) => p.horseWork).map((p) => p.id) ?? []);
  const partyOf = new Map(journey?.groups.map((g) => [g.id, g.party]) ?? []);
  // do lesa a do kostela i lidé ze vsi (Úloha 10 plánu 2026-12-08-captives-forest-herds, Úloha 6
  // plánu 2026-12-10-church-attack)
  if (command.kind === 'enter' && (isForest(command.target) || isChurch(command.target))) {
    return { members: split.members, recruits: split.recruits };
  }
  // Vejít do domu vlastní vsi výpravy – i lidé ze vsi (vejdou ozbrojení; plán Dobývání budov –
  // Úloha 4), bez běžící výpravy do domu vsi výběru; do cizí budovy a Vyjít – jen lidé výpravy
  const target = command.kind === 'enter' ? command.target : null;
  if (target && isOwnHouse(target, ownHouseVillages(journey, home.id))) {
    // lidé ze vsi do domu: ozbrojení (Rozhodnutí plánu 8 – `fightStrength(…).armed`) a neozbrojení
    // do obydlí své vsi, kde se nastěhují (plán Dobytí vsi – Rozhodnutí 8)
    // rodina ze sídla se nenastěhuje (`maySettleIn` jádra) – nevyjde jen stát u dveří
    const goes = split.recruits.filter(
      (r) =>
        recruitArmed(home.state, r, day) ||
        (target.villageId === home.id && recruitMaySettle(home.state, r)),
    );
    // s lidmi výpravy ve výběru zůstanou lidé ze vsi doma (jeden záměr bez zámku vsi); sami ve výběru
    // (bez člověka výpravy) jdou jako nováčci
    return { members: split.members, recruits: split.members.length > 0 ? [] : goes };
  }
  // Odzbrojit – jen lidé výpravy (lidé ze vsi nemají co odložit)
  if (command.kind === 'disarm') return { members: split.members, recruits: [] };
  if (command.kind === 'enter' || command.kind === 'exit') {
    return { members: split.members, recruits: [] };
  }
  const members = split.members.filter((m) => !busy.has(partyOf.get(m.group)!));
  if (command.kind === 'dismount' || command.kind === 'surrender') return { members, recruits: [] };
  // Obchod – jen lidé výpravy, noví lidé ze vsi neobchodují (skupina stojí venku)
  if (command.kind === 'trade' || command.kind === 'take-goods') {
    return { members: split.members, recruits: [] };
  }
  return { members, recruits: split.recruits.filter((r) => r.horseId !== undefined) };
}

/**
 * Ověření příkazu: rozkaz přes `orderAim` z hloučku vůdce výběru (rekruti stojí doma) –
 * `go.cell` musí být políčko někoho z výběru; Osedlat a Sesednout podle koní; útok na zvíře ověřil
 * už výběr (`no-quarry`, důvody lidí); hlídání jen členům výpravy (s lidmi ze vsi – `nobody`; dojde
 * sem jen `musterExpedition`, `commandParty` vrátí napřed `recruits`) a s platným nastavením; Útok
 * `verifyAttack`.
 */
async function verify(deps: ExpeditionDeps, input: ExpeditionInput, plan: Plan): Promise<Verdict> {
  if (input.command.kind === 'attack') return verifyAttack(deps, input, plan, input.command);
  const refusal = await verifyOther(deps, input, plan);
  return refusal === null ? { ok: true, target: null } : refused(refusal);
}

/** Ověření ostatních příkazů (`verify`); null = jde. */
async function verifyOther(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  plan: Plan,
): Promise<ExpeditionRefusal | null> {
  const { chosen } = plan;
  switch (input.command.kind) {
    case 'order':
      return verifyOrder(deps, input, plan, input.command.order);
    case 'saddle':
      return saddleRefusal(plan);
    case 'dismount':
      return chosen.members.some((m) => m.horse === 'ridden') ? null : 'nobody';
    case 'strike':
      return null;
    case 'patrol': {
      const { settings } = input.command;
      const valid = settings === null || validPatrolSettings(settings);
      return chosen.recruits.length === 0 && valid ? null : 'nobody';
    }
    case 'attack':
      return 'nobody';
    case 'surrender':
      return SURRENDER_ORDERS.includes(input.command.order) && chosen.members.length > 0
        ? null
        : 'nobody';
    case 'enter': {
      const { target } = input.command;
      if (isForest(target)) return verifyForest(deps, plan, target);
      return isChurch(target)
        ? verifyChurchEnter(deps, plan, target)
        : verifyHouse(deps, plan, target);
    }
    case 'exit':
      return null;
    case 'disarm':
      return verifyDisarm(plan);
    case 'trade':
      return verifyTrade(deps, plan, input.command);
    case 'take-goods':
      return verifyTake(deps, plan, input.command);
    case 'set-fire':
      // jde bez výběru lidí (`commandSetFire`)
      return 'nobody';
    default:
      // typy druh vyčerpaly, za běhu přijde cokoli od klienta
      input.command satisfies never;
      return 'nobody';
  }
}

/**
 * Odzbrojit (village-conquest.md – Odzbrojit a nastěhovat se): někdo z vybraných má zbraň
 * (`isDisarmable` jádra), stojí venku (ne v domě, lese ani kostele) a nebojuje – jinak `nobody`,
 * v boji `engaged` (krok – `chosenMembers` – lidi uvnitř a v boji vynechá). Ves ani válka se neptá,
 * Odzbrojit jde všude (předletové rozhodnutí N3), proto tu není žádný důvod „rod tu nemá dům“.
 */
function verifyDisarm(plan: Plan): ExpeditionRefusal | null {
  const journey = plan.situation.journey;
  const day = journey?.day ?? plan.situation.day;
  const inside = new Set(journey?.groups.filter((g) => g.inside !== undefined).map((g) => g.id));
  const outside = plan.chosen.members.filter((m) => isDisarmable(m, day) && !inside.has(m.group));
  if (outside.length === 0) return 'nobody';
  const engaged = engagedGroups(journey);
  return outside.some((m) => !engaged.has(m.group)) ? null : 'engaged';
}

/**
 * Obchod skupiny (groups.md – Obchod skupiny ve vsi): tvar objednávky (`validTradeOrder` –
 * `trade-bad`), skupina výpravy stojí na mapě vsi `hostId` a nebojuje (`tradeSpot` – `engaged`,
 * `trade-not-here`) a rod vsi není ve válce s rodem výpravy (`at-war`). Cena, mince rodu a nosnost
 * se rozhodnou až v kroku výpravy nad stavem vsí ke dni.
 */
async function verifyTrade(
  deps: ExpeditionDeps,
  plan: Plan,
  command: Extract<ExpeditionCommand, { kind: 'trade' }>,
): Promise<ExpeditionRefusal | null> {
  const journey = plan.situation.journey;
  if (!journey || plan.chosen.members.length === 0 || typeof command.hostId !== 'string') {
    return 'nobody';
  }
  if (validTradeOrder(command) === null) return 'trade-bad';
  const spot = await tradeSpot(deps, journey, plan.chosen.members, command.hostId);
  return spot.ok ? null : spot.reason;
}

/**
 * Odvézt (plán Dobývání budov – Úloha 7): tvar objednávky (`cleanTake` – `trade-bad`), skupina
 * výpravy stojí na mapě vsi `villageId` (`takeSpot` – `trade-not-here`) a rod vsi je ve válce
 * s rodem výpravy (`not-at-war`). Co a kolik se odveze, rozhodne až krok výpravy nad stavem vsi.
 */
async function verifyTake(
  deps: ExpeditionDeps,
  plan: Plan,
  command: Extract<ExpeditionCommand, { kind: 'take-goods' }>,
): Promise<ExpeditionRefusal | null> {
  const journey = plan.situation.journey;
  if (!journey || plan.chosen.members.length === 0 || typeof command.villageId !== 'string') {
    return 'nobody';
  }
  if (cleanTake(command) === null) return 'trade-bad';
  const spot = await takeSpot(deps, journey, plan.chosen.members, command.villageId);
  return spot.ok ? null : spot.reason;
}

/**
 * Rozkaz (lord-control.md – Rozkazy; Rozhodnutí 3): měří se od místa vůdce výběru (`partyLeader`
 * – jako krok výpravy; rekrut stojí doma), „Jdi sem“ s políčkem od vůdce těch z výběru, kdo na
 * něm stojí (nikdo – `unreachable`). Špatný vstup a místo, kam nedojdou, je `unreachable`; na mapu
 * rodu ve válce smí (groups.md, bod 8). Výprava místní mřížky rodu (`localGrid`): rozkaz z mapy vsi
 * (`leavesLocalMap`) je `unreachable`.
 */
async function verifyOrder(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  plan: Plan,
  order: JourneyOrder,
): Promise<ExpeditionRefusal | null> {
  const journey = plan.situation.journey;
  if (journey && leavesLocalMap(journey, order)) return 'unreachable';
  const places = placesOf(plan);
  const wanted = order.kind === 'go' && order.cell !== undefined ? order.cell : null;
  const candidates = wanted ? places.filter((p) => sameCell(p.at.cell, wanted)) : places;
  const leader = partyLeader(candidates.map((p) => p.who));
  const from = candidates.find((p) => p.who === leader)?.at;
  if (!from) return 'unreachable';
  const grid = order.kind === 'go' ? await gridOn(deps, plan, from.cell) : null;
  const aim = orderAim(order, from.cell, from.pos, () => grid!, deps.worldSeed);
  return aim === 'invalid' || aim === 'unreachable' ? 'unreachable' : null;
}

/**
 * Vejít (groups.md, řádky 41–42; plán Dobývání budov – Úloha 4): dům `dwellingId` je ve vsi výpravy
 * (`homeVillageIds`; bez výpravy – ves výběru) a stojí v jejím stavu (obydlí, dílna i dvorec – jako
 * `houseDoor` jádra); nebo je v cizí vsi na mapě vůdce výběru, rod vsi je ve válce s rodem výpravy
 * a uvnitř nejsou lidé jiného rodu (`buildingAtHandOn` – jako `buildingsAtHand` jádra); jinak
 * `no-house`.
 */
async function verifyHouse(
  deps: ExpeditionDeps,
  plan: Plan,
  target: { villageId: string; dwellingId: number },
): Promise<ExpeditionRefusal | null> {
  const journey = plan.situation.journey;
  if (typeof target.villageId !== 'string') return 'no-house';
  const own = plan.situation.own.village;
  const state =
    own.id === target.villageId ? own.state : (await deps.villages.find(target.villageId))?.state;
  if (!state?.dwellings.some((d) => d.id === target.dwellingId)) return 'no-house';
  if (plan.chosen.members.length + plan.chosen.recruits.length === 0) return 'nobody';
  // jen neozbrojení: nastěhují se, kam je místo (`houseRoomRefusal`); s ozbrojenými vejdou, kolik se vejde
  const settling = settlingOnly(plan);
  if (ownHouseVillages(journey, own.id).includes(target.villageId)) {
    if (!settling) return null;
    if (!(await anySettler(deps, plan))) return 'nobody';
    return houseRoomRefusal(deps, plan, state, target, ownHouseCell(plan, target.villageId));
  }
  if (!journey) return 'no-house';
  // obydlí jiné vsi rodu na mapě skupiny – neozbrojení se nastěhují i tam
  if (settling) {
    const cell = leaderCell(plan);
    if (cell && (await houseVillageHere(deps, journey, cell)) === target.villageId) {
      if (!(await anySettler(deps, plan))) return 'nobody';
      return houseRoomRefusal(deps, plan, state, target, cell);
    }
  }
  const ref: CaptureRef = { kind: 'dwelling', dwellingId: target.dwellingId };
  return (await buildingAtHandOn(deps, plan, journey, target.villageId, ref)) ? null : 'no-house';
}

/** Mapa vůdce výběru (`partyLeader` – jako krok výpravy); nikdo – null. */
function leaderCell(plan: Plan): GridCell | null {
  const places = placesOf(plan);
  const leader = partyLeader(places.map((p) => p.who));
  return places.find((p) => p.who === leader)?.at.cell ?? null;
}

/** Nový člověk ze vsi je ozbrojený (`fightStrength` – jako Rozhodnutí plánu 8 dobývání budov). */
function recruitArmed(state: VillageState, r: JourneyRecruit, day: number): boolean {
  const person = state.people.find((x) => x.id === r.ref.personId);
  return person !== undefined && fightStrength(state, person, day, null).armed === true;
}

/**
 * Výběr Vejít jsou jen neozbrojení (ženy, děti, starci, odzbrojení; ani muž rodu) – a někdo je:
 * v obydlí vsi rodu se nastěhují (plán Dobytí vsi, fáze 1 – Úloha 5). Zajatci se nepočítají (vejdou
 * jako dnes, `captive-housed`).
 */
function settlingOnly(plan: Plan): boolean {
  const { chosen, situation } = plan;
  const day = situation.journey?.day ?? situation.day;
  const state = situation.own.village.state;
  if (chosen.members.length + chosen.recruits.length === 0) return false;
  // samí zajatci nejsou osadníci – vejdou jako dnes a místo v domě se jim nepočítá (pořadí u dveří:
  // zajatci, neozbrojení, ozbrojení; village-conquest.md)
  if (chosen.recruits.length === 0 && chosen.members.every((m) => m.captive !== undefined)) {
    return false;
  }
  return (
    chosen.members.every((m) => !memberArmed(m, day)) &&
    chosen.recruits.every((r) => !recruitArmed(state, r, situation.day))
  );
}

/** Mapa obydlí vlastní (domovské) vsi výpravy `villageId`: vsi výběru, jinak domov výpravy. */
function ownHouseCell(plan: Plan, villageId: string): GridCell {
  const { journey, own } = plan.situation;
  if (villageId === own.village.id || !journey) return (plan.own ?? plan.home).cell;
  return homeOfVillage(journey, villageId).cell;
}

/** Člověk ze vsi se smí nastěhovat do obydlí své vsi (`maySettleIn` jádra): ne muž rodu ani rodina ze sídla. */
function recruitMaySettle(state: VillageState, r: JourneyRecruit): boolean {
  if (r.line === true) return false;
  const person = state.people.find((p) => p.id === r.ref.personId);
  return person !== undefined && person.line !== true && person.dwellingId !== villageSeatId(state);
}

/**
 * Výběr jen neozbrojených má koho nastěhovat – jako krok (`maySettleIn` jádra): člověk výpravy
 * z vsi rodu výpravy (svolaný muž vazala ne), ne uprchlý zajatec, muž rodu ani rodina ze sídla;
 * zajatci vejdou jako dnes (`captive-housed`); lidi ze vsi už prošel `chooseFor`. Nikdo – krok by
 * je nechal stát u dveří (`nobody`).
 */
async function anySettler(deps: ExpeditionDeps, plan: Plan): Promise<boolean> {
  const { chosen, situation } = plan;
  if (chosen.recruits.length > 0 || chosen.members.some((m) => m.captive !== undefined))
    return true;
  const journey = situation.journey;
  if (!journey) return false;
  const own = situation.own.village;
  for (const m of chosen.members) {
    const villageId = m.ref.villageId;
    const home = villageId === own.id ? own.state : (await deps.villages.find(villageId))?.state;
    if (home && maySettleIn(journey, m, home, await villageHouseId(deps, villageId))) return true;
  }
  return false;
}

/**
 * Volné místo pro neozbrojené v obydlí `target` (`house-full`): `dwellingRoom` jádra (kapacita bez
 * obyvatel a bez nastěhovaných, které ves ještě nezapsala) bez lidí výprav uvnitř – vlastních
 * (`GroupInside`) i jiných na mapě (`houseGroupsIn`), tedy tolik, kolik by dal krok (`settleMembers`).
 * Hráč tak vidí tutéž odpověď jako krok; stav vsí a bodů výprav se mezi ověřením a krokem může změnit
 * (krok pak rozhodne sám). Bez výpravy se počítá jen kapacita a obyvatelé.
 */
async function houseRoomRefusal(
  deps: ExpeditionDeps,
  plan: Plan,
  village: VillageState,
  target: { villageId: string; dwellingId: number },
  cell: GridCell,
): Promise<ExpeditionRefusal | null> {
  const { journey } = plan.situation;
  const dwelling = village.dwellings.find((d) => d.id === target.dwellingId);
  // opuštěné obydlí (i vyhořelý dvorec) – jako krok (`dwellingStands`)
  if (!dwelling || !dwellingStands(village, target.dwellingId)) return 'no-house';
  if (!journey) {
    const taken = dwellingResidents(village, target.dwellingId);
    return DWELLINGS[dwelling.type].capacity - taken > 0 ? null : 'house-full';
  }
  const inside = new Set(
    journey.groups
      .filter(
        (g) =>
          g.inside?.kind === 'house' &&
          g.inside.villageId === target.villageId &&
          g.inside.dwellingId === target.dwellingId,
      )
      .map((g) => g.id),
  );
  const mine = journey.members.filter(
    (m) => m.status === 'active' && m.captive === undefined && inside.has(m.group),
  ).length;
  const others = journey.localGrid
    ? []
    : houseGroupsIn(
        await partiesOnCell(deps, cell, journey.id),
        target.villageId,
        target.dwellingId,
      );
  const taken = others.flatMap((p) => p.groups).reduce((n, x) => n + x.members.length, mine);
  return dwellingRoom(journey, target.villageId, village, target.dwellingId) - taken > 0
    ? null
    : 'house-full';
}

/**
 * Obydlí cizí vsi je k dispozici (`verifyHouse`): ves je na mapě vůdce výběru (nejde-li o výpravu
 * místní mřížky), její rod je ve válce s rodem výpravy (`wars.activeBetween`; ves bez hráče a bez
 * rodu válku nemá) a ve faktech mapy (`partiesOnCell`) v něm nejsou hloučky jiného rodu – poražení
 * u dveří se nepočítají (`buildingsAtHand`).
 */
async function buildingAtHandOn(
  deps: ExpeditionDeps,
  plan: Plan,
  journey: JourneyState,
  villageId: string,
  ref: CaptureRef,
): Promise<boolean> {
  if (journey.localGrid) return false;
  const places = placesOf(plan);
  const leader = partyLeader(places.map((p) => p.who));
  const cell = places.find((p) => p.who === leader)?.at.cell;
  if (!cell) return false;
  const hand = await buildingsAtHandOn(deps, journey, cell, villageId);
  return hand.ok && hand.refs.some((r) => sameBuilding(r, ref));
}

/**
 * Vejít do kostela (groups.md, řádek 55; Úloha 6 plánu 2026-12-10-church-attack): kostel `churchId`
 * je ve vsi výpravy (`homeVillageIds`; bez výpravy – ves výběru) a stojí se střechou (`churchRoofed`
 * – jako `churchDoorOf` jádra); cizí, neznámý (staveniště) či vyhořelý kostel a špatný vstup
 * `no-church`.
 */
async function verifyChurchEnter(
  deps: ExpeditionDeps,
  plan: Plan,
  target: ChurchEnterTarget,
): Promise<ExpeditionRefusal | null> {
  if (typeof target.villageId !== 'string' || !Number.isSafeInteger(target.churchId)) {
    return 'no-church';
  }
  const journey = plan.situation.journey;
  const own = plan.situation.own.village;
  const villages = journey ? homeVillageIds(journey) : [own.id];
  const state =
    own.id === target.villageId ? own.state : (await deps.villages.find(target.villageId))?.state;
  const church = state?.churches?.find((c) => c.id === target.churchId);
  if (church === undefined || !churchRoofed(church)) return 'no-church';
  if (villages.includes(target.villageId)) return null;
  // cizí kostel k dispozici (plán Dobývání budov – Úloha 4)
  if (!journey) return 'no-church';
  return (await buildingAtHandOn(deps, plan, journey, target.villageId, {
    kind: 'church',
    churchId: target.churchId,
  }))
    ? null
    : 'no-church';
}

/**
 * Vejít do hustého lesa (groups.md, řádky 44–46; Úloha 11 plánu 2026-12-08-captives-forest-herds):
 * jako „Jdi sem“ s mapou (`verifyOrder`) – někdo z výběru stojí na mapě lesa `cell` (rekruti doma,
 * jinak `unreachable`), výprava místní mřížky ji neopustí; pod kliknutím je hustý les mřížky
 * pochodu (`forestRegionAt` – jinak `no-forest`) a jeho dveře nejblíž kliknutí jsou dosažitelné od
 * vůdce těch, kdo na mapě stojí (`forestDoorFor` – jinak `unreachable`). Dveře spočte znovu krok
 * výpravy (`enterForest`).
 */
async function verifyForest(
  deps: ExpeditionDeps,
  plan: Plan,
  target: ForestEnterTarget,
): Promise<ExpeditionRefusal | null> {
  if (!validForestTarget(target)) return 'no-forest';
  const journey = plan.situation.journey;
  const go: JourneyOrder = { kind: 'go', pos: target.pos, cell: target.cell };
  if (journey && leavesLocalMap(journey, go)) return 'unreachable';
  const places = placesOf(plan).filter((p) => sameCell(p.at.cell, target.cell));
  const leader = partyLeader(places.map((p) => p.who));
  const from = places.find((p) => p.who === leader)?.at;
  if (!from) return 'unreachable';
  const grid = await gridOn(deps, plan, target.cell);
  const forestId = forestRegionAt(grid, target.pos);
  if (forestId === null) return 'no-forest';
  return forestDoorFor(grid, forestId, from.pos, target.pos) === null ? 'unreachable' : null;
}

/** Mapa celá čísla a místo konečná čísla (vstup od klienta). */
function validForestTarget(target: ForestEnterTarget): boolean {
  const { cell, pos } = target;
  return (
    Number.isSafeInteger(cell?.x) &&
    Number.isSafeInteger(cell?.y) &&
    Number.isFinite(pos?.x) &&
    Number.isFinite(pos?.z)
  );
}

/** Kde stojí lidé výběru: členové u svého hloučku, rekruti doma (domov výpravy). */
/**
 * Co výběru chybí k zápalným šípům (archery.md – Rozhodnutí plánu 16): nese-li někdo luk
 * (`isBowman`), ale nikdo nemá šíp – šípy; luky mají jen jezdci (střelci jsou vždy pěší – Martin
 * 10. 12. 2026) – pěšího s lukem, jinak luk.
 */
function arrowLack(plan: Plan): ArrowLack {
  const who = placesOf(plan).map((p) => p.who);
  if (who.some((m) => isBowman(m))) return 'šípy';
  return who.some((m) => memberHasBow(m)) ? 'pěšího s lukem' : 'luk';
}

function placesOf(plan: Plan): { who: JourneyMember; at: CampaignPlace }[] {
  const groups = new Map(plan.situation.journey?.groups.map((g) => [g.id, g]) ?? []);
  return [
    ...[...plan.chosen.members, ...(plan.chosen.captives ?? [])].map((m) => ({
      who: m,
      at: groups.get(m.group)! as CampaignPlace,
    })),
    ...plan.chosen.recruits.map((r) => ({ who: recruitMember(r, -1), at: plan.own ?? plan.home })),
  ];
}

/**
 * Útok (groups.md – body 2 a 15, Rozhodnutí plánu 1, 2, 3 a 10; plán 2026-12-06-groups – Úloha
 * A3): cíl je skupina jiné výpravy na mapě vůdce výběru (`partiesOnCell` – fakta z jejího bodu),
 * kterou vidí někdo z výběru na té mapě (`inSight`; jinak, i na místní mřížce, `no-target`). Bojuje-li
 * už, útok se k boji přidá (groups.md, bod 30 – Martin 6. 12. 2026: „Ano, každý může zaútočit na
 * toho na oho chce. Nevím, proč by měl někdo dostat hlášku už bojují“). Vlastní rod smí jen tlačítkem Útok (Martin 6. 12. 2026: „Ano.
 * Např. války mezi Přemyslovci byly zcela běžné“) – zatím boj bez války (návrh Clauda; nahradí ho
 * Úloha B13 – groups.md, body 16–19). Cizí rod: ve válce vždy; jinak bez tlačítka Útok `not-at-war`, s ním přepadení – zaniklý
 * rod `no-target`, chráněný `protected` s textem ochrany. Válku začne až otevření boje. Klik na
 * člověka (`personId`) platí, je-li v cíli na té mapě.
 */
async function verifyAttack(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  plan: Plan,
  command: Extract<ExpeditionCommand, { kind: 'attack' }>,
): Promise<Verdict> {
  const { journey, journeyId } = plan.situation;
  if (journey?.localGrid) return refused('no-target');
  const places = placesOf(plan);
  const leader = partyLeader(places.map((p) => p.who));
  const at = places.find((p) => p.who === leader)?.at;
  const cell = at?.cell;
  if (!cell) return refused('no-target');
  if ('captive' in command.target) {
    return verifyCaptive(plan, input.playerId, command.target.captive, cell);
  }
  if ('bridgeId' in command.target) {
    const { villageId, bridgeId } = command.target;
    return verifyBridge(deps, input, plan, at!, villageId, bridgeId, command.force);
  }
  if ('dwellingId' in command.target) {
    const { villageId, dwellingId, burn } = command.target;
    return verifyBuilding(
      deps,
      input,
      plan,
      at!,
      villageId,
      dwellingId,
      command.force,
      burn === true,
    );
  }
  if ('structure' in command.target) {
    const { villageId, structure } = command.target;
    return verifyStructure(deps, input, plan, at!, villageId, structure, command.force);
  }
  if ('churchId' in command.target) {
    return verifyChurch(deps, input, plan, at!, command.target, command.force);
  }
  if ('caravanKey' in command.target) {
    return verifyCaravan(deps, input, cell, command.target.caravanKey, command.force, journeyId);
  }
  if ('villageId' in command.target) {
    const verdict = await verifyRaid(
      deps,
      input,
      plan,
      cell,
      command.target.villageId,
      command.force,
    );
    const { personId } = command.target;
    if (!verdict.ok || verdict.target?.kind !== 'village' || personId === undefined) return verdict;
    return { ok: true, target: { ...verdict.target, personId } };
  }
  const wanted = command.target;
  // lidé zavření v kostele nejsou cílem Útoku na skupinu (Úloha 6 plánu 2026-12-10-church-attack)
  const presence = outsidePresences(await partiesOnCell(deps, cell, journeyId ?? '')).find(
    (x) => x.journeyId === wanted.journeyId && x.partyId === wanted.partyId,
  );
  if (!presence || !(await seen(deps, plan, cell, presence, places))) return refused('no-target');
  const ownHouse = journey?.houseId ?? plan.houseId!;
  if (presence.houseId === ownHouse) {
    if (!command.force) return refused('not-at-war');
  } else if ((await deps.wars.activeBetween(ownHouse, presence.houseId)) === null) {
    if (!command.force) return refused('not-at-war');
    const house = await deps.houses.byId(presence.houseId);
    if (!house || house.endedAt !== null) return refused('no-target');
    const text = await protectionReason(deps, house, input.now);
    if (text !== null) return { ok: false, reason: 'protected', text };
  }
  const { personId } = wanted;
  const chosen =
    personId !== undefined && presence.groups.some((g) => g.members.includes(personId));
  const { journeyId: id, partyId, playerId, houseId, villageId } = presence;
  return {
    ok: true,
    target: {
      kind: 'party',
      journeyId: id,
      partyId,
      playerId,
      houseId,
      villageId,
      ...(chosen ? { personId } : {}),
    },
  };
}

/**
 * Útok na vlastního zajatce (groups.md, řádek 40; Úloha 6 plánu 2026-12-08-captives-forest-herds):
 * živý zajatec výpravy výběru (ves a číslo) na mapě vůdce výběru `cell`; cíl je skupina vlastní
 * výpravy s jeho číslem a vsí – krok výpravy ho zabije bez boje (`killCaptive`). Jinak `no-target`.
 */
function verifyCaptive(plan: Plan, playerId: string, ref: PersonRef, cell: GridCell): Verdict {
  const { journey, journeyId } = plan.situation;
  if (!journey || journeyId === null) return refused('no-target');
  const key = memberKey({ ref });
  const m = journey.members.find(
    (x) => x.status === 'active' && x.captive !== undefined && memberKey(x) === key,
  );
  const group = m && journey.groups.find((g) => g.id === m.group);
  if (!m || !group || !sameCell(group.cell, cell)) return refused('no-target');
  return {
    ok: true,
    target: {
      kind: 'party',
      journeyId,
      partyId: group.party,
      playerId,
      houseId: journey.houseId,
      villageId: m.ref.villageId,
      personId: m.ref.personId,
    },
  };
}

/**
 * Útok na ves (groups.md – body 1, 2 a 15; plán 2026-12-06-groups – Úloha B4): ves `villageId` stojí
 * na mapě vůdce výběru `cell` (klik na její stavbu, člověka či dobytek), není to domovská ves
 * výběru a její rod žije (jinak `no-target`). Rod ve válce vždy (pravé tlačítko), jinak jen
 * tlačítkem Útok – přepadení, chráněný rod `protected`; vlastní rod jen tlačítkem Útok (bod 15).
 * Cíl je branka dvorce vsi (`villageStandingPlace` – jako cíl tažení). Válku začne až nájezd.
 */
async function verifyRaid(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  plan: Plan,
  cell: GridCell,
  villageId: string,
  force: boolean,
): Promise<Verdict> {
  const { journey, own } = plan.situation;
  if (villageId === own.village.id) return refused('no-target');
  const map = await mapOn(deps, plan.maps, cell, journey);
  if (!map.villageIds.includes(villageId)) return refused('no-target');
  const record = await deps.villages.find(villageId);
  const settlement = record ? await deps.settlements.find(record.settlementId) : null;
  const house = settlement ? await deps.houses.activeOf(settlement.ownerId) : null;
  if (!record || !house) return refused('no-target');
  const ownHouse = journey?.houseId ?? plan.houseId!;
  if (house.id !== ownHouse && (await deps.wars.activeBetween(ownHouse, house.id)) === null) {
    if (!force) return refused('not-at-war');
    const text = await protectionReason(deps, house, input.now);
    if (text !== null) return { ok: false, reason: 'protected', text };
  } else if (house.id === ownHouse && !force) return refused('not-at-war');
  const place = villageStandingPlace(cell, map.landscape, record.state);
  return {
    ok: true,
    target: {
      kind: 'village',
      villageId,
      name: record.name,
      cell: { ...cell },
      pos: { ...place.pos },
      houseId: house.id,
    },
  };
}

/**
 * Rod vlastníka vsi `villageId`, je-li to rod výpravy (vlastní most – Martin 11. 12. 2026: „Obránce
 * může zadat útok na most kdykoli, stejně jako útočník“; bridges.md – Rozhodnutí 16): ves musí stát
 * na mapě `cell` (jinak `'elsewhere'`). Cizí ves – null (rozhodne `verifyRaid`).
 */
async function ownBridgeHouse(
  deps: ExpeditionDeps,
  plan: Plan,
  cell: GridCell,
  settlementId: string,
  villageId: string,
): Promise<string | 'elsewhere' | null> {
  const { journey } = plan.situation;
  const settlement = await deps.settlements.find(settlementId);
  const house = settlement ? await deps.houses.activeOf(settlement.ownerId) : null;
  if (!house || house.id !== (journey?.houseId ?? plan.houseId!)) return null;
  const map = await mapOn(deps, plan.maps, cell, journey);
  return map.villageIds.includes(villageId) ? house.id : 'elsewhere';
}

/**
 * Útok na most (bridges.md – Zničení ve válce; Martin 8. 12. 2026: „U mostu ať přesekají pilíře“):
 * most `bridgeId` vsi `villageId` stojí (`marchBridgesOf` v den výběru), jinak `no-target`; kamenný
 * `no-target` s textem „Kamenný most zničit nejde.“ (groups.md, řádek 57). Cizí ves a rod podle
 * Útoku na ves (`verifyRaid` – na mapě vůdce výběru, válka / tlačítko Útok). Vlastní most (ves
 * rodu výpravy na mapě vůdce, i domovská) smí přesekat obránce kdykoli, bez tlačítka a války
 * (Martin 11. 12. 2026).
 * Cíl je pilíř u konce mostu bližšího k vůdci (`bridgeCutSpot`). Válku začne až první sekání.
 */
async function verifyBridge(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  plan: Plan,
  from: CampaignPlace,
  villageId: string,
  bridgeId: number,
  force: boolean,
): Promise<Verdict> {
  const record = await deps.villages.find(villageId);
  const bridge = record
    ? marchBridgesOf(record.state, plan.situation.day).find((b) => b.id === bridgeId)
    : undefined;
  if (!bridge) return refused('no-target');
  if (bridge.kind !== 'wood') {
    return { ok: false, reason: 'no-target', text: 'Kamenný most zničit nejde.' };
  }
  let houseId = await ownBridgeHouse(deps, plan, from.cell, record!.settlementId, villageId);
  if (houseId === 'elsewhere') return refused('no-target');
  if (houseId === null) {
    const verdict = await verifyRaid(deps, input, plan, from.cell, villageId, force);
    if (!verdict.ok || verdict.target?.kind !== 'village') return verdict;
    houseId = verdict.target.houseId;
  }
  return {
    ok: true,
    target: {
      kind: 'bridge',
      villageId,
      bridgeId,
      houseId,
      cell: { ...from.cell },
      pos: bridgeCutSpot(bridge.ends, from.pos),
    },
  };
}

/**
 * Útok na dům (groups.md – Rozhodnutí Martina 31–35, řádek 58 – nájezd na ves a útok na dům je
 * totéž): obydlí `dwellingId` vsi `villageId` (i dílna a dvorec) stojí v den výběru, jinak
 * `no-target`. Ves a rod podle Útoku na ves (`verifyRaid`): za války i pravým tlačítkem, v míru
 * tlačítkem Útok (`force` – nájezd začne válku; chráněný rod `protected`). Cíl je střed stavby a jméno
 * vsi (kronika nájezdu); válku začne nájezd na ves domu (`journey-burn.ts` → `openRaidAt`). Dům, ke
 * kterému vůdce výběru po mapě nedojde (za vodou či za hradbou – `houseReachable`), zapálí jen
 * střelci; nemá-li nikdo z výběru luk (`isArcher`), `no-target` s důvodem u kurzoru (`arrowRefusal` –
 * „Dům je za hradbou a nikdo nemá luk.“, jinak „Dům je za vodou a nikdo nemá luk.“; luky bez šípů – „… a nikdo nemá šípy.“).
 */
async function verifyBuilding(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  plan: Plan,
  from: CampaignPlace,
  villageId: string,
  dwellingId: number,
  force: boolean,
  burn: boolean,
): Promise<Verdict> {
  const record = await deps.villages.find(villageId);
  const dwelling = record?.state.dwellings.find((d) => d.id === dwellingId);
  if (!dwelling) return refused('no-target');
  const verdict = await verifyRaid(deps, input, plan, from.cell, villageId, force);
  if (!verdict.ok || verdict.target?.kind !== 'village') return verdict;
  const at = { x: dwelling.position.x, z: dwelling.position.z };
  // dům za vodou zapálí jen střelci (groups.md – řádky 60 a 62; plán 2026-12-09-house-plunder – Úloha 7)
  // – jen Útokem s Ctrl; bez něj se ke dveřím musí dojít (building-capture.md – Útok)
  const reachable = houseReachable(await gridOn(deps, plan, from.cell), from.pos, at);
  if (!reachable && !burn) return { ok: false, reason: 'no-target', text: DOOR_UNREACHABLE };
  if (!reachable && !placesOf(plan).some(({ who }) => isArcher(who))) {
    // za hradbou, nebo za vodou (plán 2026-12-09-house-plunder – Úloha 11)
    const geo = (await deps.cells.mapOf(from.cell)).landscape;
    const forts = record ? villageBattleForts(geo, record.state, plan.situation.day) : [];
    return {
      ok: false,
      reason: 'no-target',
      text: arrowRefusal(forts, from.pos, at, 'Dům', arrowLack(plan)),
    };
  }
  return {
    ok: true,
    target: {
      kind: 'building',
      villageId,
      ...(verdict.target.name === undefined ? {} : { name: verdict.target.name }),
      dwellingId,
      houseId: verdict.target.houseId,
      cell: { ...from.cell },
      pos: at,
      mode: burn ? 'burn' : 'enter',
    },
  };
}

/**
 * Útok na dřevěnou stavbu (plán 2026-12-10-wooden-fire – Úloha 4; groups.md – Útok na dřevěné
 * stavby, Rozhodnutí plánu 1, 3 a 8): úsek hradby, brána, ohrada, modla či svatyně `ref` vsi
 * `villageId` stojí v den výběru, jinak `no-target` s důvodem u kurzoru (`structureRefusal` –
 * „Úsek už je prolomený.“, „Val se prolomit nedá.“, „Ohrada je za hradbou.“, „Ke stavbě se nedá
 * dojít.“). Ves a rod podle Útoku na ves (`verifyRaid` – za války i pravým tlačítkem, v míru
 * tlačítkem Útok; válku začne nájezd na ves stavby). Cíl je místo u stavby (`structureSpotOf`);
 * muži k němu dojdou pěšky – luk nepomůže, střelci jen ostřelují lidi na hradbě.
 */
async function verifyStructure(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  plan: Plan,
  from: CampaignPlace,
  villageId: string,
  ref: AttackedStructureRef,
  force: boolean,
): Promise<Verdict> {
  const record = await deps.villages.find(villageId);
  if (!record) return refused('no-target');
  const verdict = await verifyRaid(deps, input, plan, from.cell, villageId, force);
  if (!verdict.ok || verdict.target?.kind !== 'village') return verdict;
  const state = record.state;
  const day = plan.situation.day;
  const stands = structureStands(state, day, ref);
  const forts = villageBattleForts(
    (await deps.cells.mapOf(from.cell)).landscape,
    state,
    day,
    villageFortifications(state),
  );
  const at = structureSpotOf(state, day, ref, from.pos, forts);
  const fortified = ref.structure === 'section' || ref.structure === 'gate';
  const known = fortified ? forts.some((f) => f.fort.id === ref.fortificationId) : true;
  if (!known || (at === null && stands === 'ok')) return refused('no-target');
  const shutIn = !fortified && at !== null && shutInWalls(forts, day, at);
  const reachable =
    at === null || houseReachable(await gridOn(deps, plan, from.cell), from.pos, at);
  const text = structureRefusal({ structure: ref.structure, stands, reachable, shutIn });
  if (text !== null || at === null) {
    return { ok: false, reason: 'no-target', text: text ?? 'Stavba nestojí.' };
  }
  return {
    ok: true,
    target: {
      kind: 'structure',
      villageId,
      ...(verdict.target.name === undefined ? {} : { name: verdict.target.name }),
      houseId: verdict.target.houseId,
      cell: { ...from.cell },
      ref,
      pos: at,
    },
  };
}

/**
 * Útok na kostel (groups.md – řádky 55–56; plán 2026-12-10-church-attack – Rozhodnutí plánu 1, 3, 7
 * a 12): kostel `churchId` vsi `villageId` stojí v den výběru, jinak `no-target`; vyhořelý
 * (`churchRoofed`) `no-target` s textem „Kostel už vyhořel.“. Ves a rod podle Útoku na ves
 * (`verifyRaid` – za války i pravým tlačítkem, v míru tlačítkem Útok; válku začne nájezd na ves
 * kostela). Střechu zapálí střelci (`isArcher`), nebo muž po žebříku z lesa (Úloha 5) – nemá-li
 * nikdo z výběru luk: ke dveřím kostela vůdce z `from` nedojde (`houseReachable`) – `no-target`
 * s důvodem `arrowRefusal` („Kostel je za vodou a nikdo nemá luk.“, za hradbou obdobně); hustý les
 * není dosažitelný (`nearestReachableForest`) – „Není les na žebřík a nikdo nemá luk.“ (luky bez šípů – „šípy“). Cíl jsou
 * dveře kostela (`churchDoor`), střed hlavní lodi (střecha – cíl šípů) a kudy podle kliku (`way`).
 */
async function verifyChurch(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  plan: Plan,
  from: CampaignPlace,
  target: { villageId: string; churchId: number; burn?: true },
  force: boolean,
): Promise<Verdict> {
  const { villageId, churchId } = target;
  const burn = target.burn === true;
  const record = await deps.villages.find(villageId);
  const church = record?.state.churches?.find((c) => c.id === churchId);
  if (!church) return refused('no-target');
  if (!churchRoofed(church)) return { ok: false, reason: 'no-target', text: 'Kostel už vyhořel.' };
  const verdict = await verifyRaid(deps, input, plan, from.cell, villageId, force);
  if (!verdict.ok || verdict.target?.kind !== 'village') return verdict;
  const door = churchDoor(church.type, church.dims, church.position);
  if (!burn) {
    // Útok bez Ctrl: ke dveřím se musí dát dojít, luk ani žebřík netřeba
    const grid = await gridOn(deps, plan, from.cell);
    if (!houseReachable(grid, from.pos, { x: door.x, z: door.z })) {
      return { ok: false, reason: 'no-target', text: DOOR_UNREACHABLE };
    }
  } else if (!placesOf(plan).some(({ who }) => isArcher(who))) {
    // bez luku jen žebříkem z lesa – ke kostelu i k lesu se musí dát dojít
    const grid = await gridOn(deps, plan, from.cell);
    const at = { x: door.x, z: door.z };
    if (!houseReachable(grid, from.pos, at)) {
      const geo = (await deps.cells.mapOf(from.cell)).landscape;
      const forts = record ? villageBattleForts(geo, record.state, plan.situation.day) : [];
      const text = arrowRefusal(forts, from.pos, at, 'Kostel', arrowLack(plan));
      return { ok: false, reason: 'no-target', text };
    }
    if (nearestReachableForest(grid, from.pos) === null) {
      const text = `Není les na žebřík a nikdo nemá ${arrowLack(plan)}.`;
      return { ok: false, reason: 'no-target', text };
    }
  }
  return {
    ok: true,
    target: {
      kind: 'church',
      villageId,
      ...(verdict.target.name === undefined ? {} : { name: verdict.target.name }),
      churchId,
      houseId: verdict.target.houseId,
      cell: { ...from.cell },
      pos: { x: door.x, z: door.z },
      roof: { x: church.position.x, z: church.position.z },
      way: burn ? 'roof' : 'door',
      mode: burn ? 'burn' : 'enter',
    },
  };
}

/**
 * Útok na karavanu kupců (groups.md – bod 24, Martin 6. 12. 2026: „Ano smí“; plán 2026-12-06-groups –
 * Úloha B14): karavana právě projíždí mapu vůdce výběru `cell` (`caravanPresencesOn` – jinak, i když
 * ji už drží boj jiné výpravy, `no-target`). Jen tlačítkem Útok (návrh Clauda – karavana není rod,
 * válka s ní není; pravé tlačítko na ni zůstává „Jdi sem“, bez tlačítka `not-at-war`). Válka
 * nevznikne.
 */
async function verifyCaravan(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  cell: GridCell,
  key: string,
  force: boolean,
  journeyId: string | null | undefined,
): Promise<Verdict> {
  if (!deps.caravanWorld) return refused('no-target');
  const presence = (
    await caravanPresencesOn(
      { ...deps.caravanWorld, world: deps.world, journeys: deps.journeys },
      cell,
      input.now.getTime(),
      journeyId ?? '',
    )
  ).find((c) => c.key === key);
  if (!presence || presence.held) return refused('no-target');
  if (!force) return refused('not-at-war');
  return { ok: true, target: { kind: 'caravan', key, cell: { ...cell } } };
}

/** Vidí někdo z výběru na mapě `cell` některý hlouček cíle (`inSight` na mřížce pochodu mapy)? */
async function seen(
  deps: ExpeditionDeps,
  plan: Plan,
  cell: GridCell,
  presence: PartyPresence,
  places: readonly { at: CampaignPlace }[],
): Promise<boolean> {
  const grid = await gridOn(deps, plan, cell);
  const here = places.filter((p) => sameCell(p.at.cell, cell));
  return presence.groups.some(
    (g) => sameCell(g.cell, cell) && here.some((p) => inSight(grid, p.at.pos, g.pos)),
  );
}

/**
 * Osedlat (expeditions.md – Koně): jde, má-li výběr jezdce ze vsi (kůň v ohradě), jezdce s koněm
 * vedeným za uzdu, nebo jezdce bez koně u sebe na domovské mapě, jehož kůň je v ohradě
 * (`riderHorse`). Jinak mají-li jezdci venku koně v ohradě – „Kůň je doma.“ (`horse-home`), jinak
 * `nobody`.
 */
function saddleRefusal(plan: Plan): ExpeditionRefusal | null {
  if (plan.chosen.recruits.length > 0) return null;
  const { own, day, journey } = plan.situation;
  const groups = new Map(journey?.groups.map((g) => [g.id, g]) ?? []);
  let horseHome = false;
  for (const m of plan.chosen.members) {
    if (m.horse === 'led') return null;
    if (m.horse !== undefined) continue;
    // kůň člověka jiné vsi je v ohradě jeho vsi – ta tu není (Úloha B9)
    const penned =
      m.ref.villageId === own.village.id &&
      riderHorse(own.village.state, m.ref.personId, m.horseId, day) !== null;
    if (!penned) continue;
    const mine = ownPlaceOf(plan);
    if (mine && sameCell(groups.get(m.group)!.cell, mine.cell)) return null;
    horseHome = true;
  }
  return horseHome ? 'horse-home' : 'nobody';
}

/**
 * Místo vsi výběru ve výpravě (Úloha B9): nové místo (`own`), domov výpravy, nebo další domov
 * z `homes`; ves, kterou výprava nezná – null.
 */
function ownPlaceOf(plan: Plan): CampaignVillage | null {
  const id = plan.situation.own.village.id;
  const journey = plan.situation.journey;
  const place = plan.own ?? (journey ? homeOfVillage(journey, id) : plan.home);
  return place.villageId === id ? place : null;
}

/**
 * Mapa políčka – jednou za use-case (`CampaignCells.mapOf`); výprava místní mřížky rodu z krajiny
 * vsi (`journeyCells`).
 */
async function mapOn(
  deps: ExpeditionDeps,
  maps: Map<string, CampaignMap>,
  cell: GridCell,
  journey: JourneyState | null,
): Promise<CampaignMap> {
  const key = `${cell.x},${cell.y}`;
  let map = maps.get(key);
  if (!map) {
    map = await (journey ? journeyCells(deps.cells, journey) : deps.cells).mapOf(cell);
    maps.set(key, map);
  }
  return map;
}

/**
 * Mřížka pochodu mapy `cell` ve dni vsi: domovská mapa s čerstvým stavem vlastní vsi (jako dřív
 * vyslání), jiná mapa s vsí na ní (`mapGrid`) – obě s osami pokračování stezek sousedních vsí.
 */
async function gridOn(deps: ExpeditionDeps, plan: Plan, cell: GridCell): Promise<MarchGrid> {
  const { own, day } = plan.situation;
  const mine = ownPlaceOf(plan);
  if (!mine || !sameCell(cell, mine.cell)) return mapGrid(deps, cell, day);
  const map = await mapOn(deps, plan.maps, cell, plan.situation.journey);
  return marchGrid(map.landscape, map.obstacles, own.village.state, {
    day,
    trailContinuations: continuationsOf(map, own.village.state, day),
    fordsClosed: mapFordsClosed(map, own.village.state, day),
  });
}

/**
 * Zápis (kroky 1–3 a 5 `musterExpedition`): bez rekrutů (a bez útočníků předchozího lovu –
 * `rejoining`) jen záměr. `ended` – výprava mezitím skončila (`addIntent` null), rekruti jsou zase
 * doma.
 */
async function carryOut(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  plan: Plan,
  target: FightTarget | null,
): Promise<ExpeditionResult | 'ended'> {
  const { situation, chosen } = plan;
  const rejoin = rejoining(plan, input.command);
  if (chosen.recruits.length === 0 && rejoin.length === 0) {
    const id = situation.journeyId!;
    const since = situation.journey!.tick;
    const captives = captiveRefs(chosen);
    const people = memberIds(chosen);
    const animals = animalsOf(input, null);
    const queued = await queue(
      deps,
      input,
      id,
      since,
      people,
      [],
      target,
      [],
      undefined,
      captives,
      animals,
    );
    return queued ? journeyOk(id) : 'ended';
  }
  const villageId = situation.own.village.id;
  const journeyId = situation.journeyId ?? deps.newId();
  // útok na zvíře: značka lovu z bodu, který use-case četl (`select` – zvíře je venku)
  const huntId = input.command.kind === 'strike' ? situation.journey?.hunt?.id : undefined;
  let sent: JourneyRecruit[] = [];
  let carts: JourneyCartLoad[] = [];
  let herd: Record<HerdSpecies, number> | null = null;
  const failed = await editVillage<ExpeditionRefusal>(
    deps.villages,
    villageId,
    (fresh) => {
      const again = freshRecruits(fresh, chosen.recruits, input.command, villageId);
      if (typeof again === 'string') return again;
      const ids = again.map((r) => r.ref.personId);
      // jídlo na cestu ze zásob vsi – ves dá, co má (groups.md – body 21–23); doma pak nejí (`fed`)
      const food = takeTravelFood(fresh, ids, fresh.lastDay);
      sendAway(fresh, fresh.lastDay, ids, {
        kind: 'journey',
        refId: journeyId,
        fed: true,
        ...(huntId === undefined ? {} : { huntId }),
      });
      for (const r of again) r.foodKg = food.get(r.ref.personId) ?? 0;
      // vozy s jídlem jedou jen s rozkazem a s lidmi ze vsi (Úloha B2, návrh Clauda)
      carts =
        input.command.kind === 'order' && again.length > 0
          ? takeTravelCarts(fresh, cartIds(input.carts), journeyId, fresh.lastDay)
          : [];
      // kusy dobytka vsi jdou s lidmi ze vsi při rozkazu a do lesa (Úloha 13 – ves je vydá hned)
      herd = again.length > 0 && drivesHerd(input.command) ? takeAnimals(fresh, input) : null;
      if (huntId !== undefined) {
        // útočník lovu zaplatí jeden den práce jako honec – noví ze vsi i ti, kdo jdou z předchozího
        // lovu (plán 2026-11-22-hunting – Rozhodnutí 3; Martin 22. 11. 2026)
        const paid = ids.length + moveHuntAway(fresh, journeyId, huntId, rejoin);
        if (paid > 0) reserveBeaters(fresh, fresh.lastDay, paid);
      }
      sent = again;
      return null;
    },
    'busy',
  );
  if (failed !== null) return { ok: false, reason: failed };
  const ids = sent.map((r) => r.ref.personId);
  const foodKg =
    sent.reduce((sum, r) => sum + (r.foodKg ?? 0), 0) + carts.reduce((sum, c) => sum + c.foodKg, 0);
  const back = { ids, carts: carts.map((c) => c.cartId), foodKg, ...(herd ? { herd } : {}) };
  const animals = animalsOf(input, herd);

  if (situation.journeyId === null) {
    const first = input.command.kind === 'order' ? cleanOrder(input.command.order) : undefined;
    try {
      await deps.journeys.create(
        newJourney(
          {
            id: journeyId,
            seed: deps.seeds.nextSeed(),
            playerId: input.playerId,
            houseId: plan.houseId!,
            home: plan.home,
            recruits: sent,
            ...(carts.length > 0 ? { carts } : {}),
            ...(herd ? { animals: herd } : {}),
            startMs: input.now.getTime(),
            ...(first ? { order: first } : {}),
          },
          deps.world,
        ),
        input.now,
      );
    } catch (error) {
      await release(deps.villages, villageId, journeyId, back);
      throw error;
    }
    // Osedlat, Sesednout a Útok jako první příkaz: lidé už jsou ve výpravě (skupina 0 doma); záměr,
    // který by nevyšel, je nechá stát doma – po čekání se vrátí
    if (!first) await queue(deps, input, journeyId, -Infinity, ids, [], target);
    return journeyOk(journeyId);
  }
  const since = situation.journey!.tick;
  const from = plan.own;
  const people = memberIds(chosen);
  const captives = captiveRefs(chosen);
  if (
    await queue(deps, input, journeyId, since, people, sent, target, carts, from, captives, animals)
  ) {
    return journeyOk(journeyId);
  }
  await release(deps.villages, villageId, journeyId, back);
  return 'ended';
}

/** Nejvíc vozů v jednom výběru – ochrana vstupu (návrh Clauda), ne pravidlo hry. */
const MAX_CARTS = 50;

/** Id vozů od klienta – jen celá čísla bez duplicit (nejvýš `MAX_CARTS`); jiný vstup – žádné. */
function cartIds(carts: unknown): number[] {
  if (!Array.isArray(carts) || carts.length > MAX_CARTS) return [];
  const out: number[] = [];
  for (const id of carts) {
    if (!Number.isInteger(id) || out.includes(id as number)) return [];
    out.push(id as number);
  }
  return out;
}

function memberIds(chosen: Chosen): number[] {
  return chosen.members.map((m) => m.ref.personId);
}

/**
 * Rekruti ověření znovu na čerstvém stavu vsi (souběžný zápis): data z čerstvého stavu; kdo mezitím
 * nesmí (Osedlat – nebo už nemá koně; na zvíře `huntRecruit`), odmítne celý příkaz svým důvodem.
 */
function freshRecruits(
  state: VillageState,
  recruits: readonly JourneyRecruit[],
  command: ExpeditionCommand,
  villageId: string,
): JourneyRecruit[] | ExpeditionRefusal {
  const day = state.lastDay;
  const out: JourneyRecruit[] = [];
  for (const r of recruits) {
    const person = state.people.find((p) => p.id === r.ref.personId);
    const now = person ? recruitFor(command, state, person, day, villageId) : 'away';
    if (typeof now === 'string') return now;
    if (command.kind === 'saddle' && now.horseId === undefined) return 'nobody';
    out.push(now);
  }
  return out;
}

/**
 * Záměr výpravy `journeyId` na takt teď + `INTENT_LEAD_TICKS`, nejdřív za kontrolním bodem `since`,
 * který use-case četl: příkaz lidem výpravy `people` (id) a novým lidem `recruits`; Útok s cílem
 * `target` z ověření. Zapsán – true; výprava skončila (nebo bod je už za taktem) – false.
 */
async function queue(
  deps: ExpeditionDeps,
  input: ExpeditionInput,
  journeyId: string,
  since: number,
  people: number[],
  recruits: JourneyRecruit[],
  target: FightTarget | null,
  carts: JourneyCartLoad[] = [],
  home?: CampaignVillage,
  captives?: PersonRef[],
  animals: Animals = {},
): Promise<boolean> {
  const tick = Math.max(tickOfMs(input.now.getTime(), deps.world), since) + INTENT_LEAD_TICKS;
  const body = bodyOf(input.command, people, recruits, target, carts, home, captives, animals);
  return (
    (await deps.journeys.addIntent(journeyId, { tick, byPlayer: input.playerId, body })) !== null
  );
}

/**
 * Tělo záměru – rozkaz lidem `people` (nikdy bez nich – chybí = všem), noví lidé jen s nimi, vozy
 * ze vsi `carts` jen s rozkazem a novými lidmi, zajatci `captives` jen s rozkazem, Vejít a Vyjít
 * (`commandCaptives`, `CAPTIVE_COMMANDS`).
 */
function bodyOf(
  command: ExpeditionCommand,
  people: number[],
  recruits: JourneyRecruit[],
  target: FightTarget | null,
  carts: JourneyCartLoad[] = [],
  home?: CampaignVillage,
  captives?: PersonRef[],
  animals: Animals = {},
): JourneyCommand {
  // noví lidé z jiné vsi než domov výpravy nesou domov své vsi (Úloha B9)
  const fresh = recruits.length > 0 ? { recruits, ...(home === undefined ? {} : { home }) } : {};
  switch (command.kind) {
    case 'order':
      return {
        kind: 'order',
        order: cleanOrder(command.order),
        people,
        ...fresh,
        ...(recruits.length > 0 && carts.length > 0 ? { carts } : {}),
        ...(captives === undefined ? {} : { captives }),
        ...animals,
      };
    case 'saddle':
      return { kind: 'saddle', people, ...fresh };
    case 'dismount':
      return { kind: 'dismount', people };
    case 'strike':
      return { kind: 'strike', people, ...fresh };
    case 'patrol': {
      const { settings } = command;
      return { kind: 'patrol', people, settings: settings && cleanPatrolSettings(settings) };
    }
    case 'attack':
      // cíl je vždy z ověření (`verifyAttack`) – bez něj by záměr mířil na nic
      if (target === null) throw new Error('Útok bez ověřeného cíle');
      return { kind: 'attack', people, ...fresh, target };
    case 'surrender':
      return { kind: 'surrender', people, order: command.order };
    case 'enter': {
      if (isForest(command.target)) {
        const { cell, pos } = command.target;
        return {
          kind: 'enter',
          people,
          ...fresh,
          ...(captives === undefined ? {} : { captives }),
          ...animals,
          target: { kind: 'forest', cell: { x: cell.x, y: cell.y }, pos: { x: pos.x, z: pos.z } },
        };
      }
      if (isChurch(command.target)) {
        const { villageId, churchId } = command.target;
        return {
          kind: 'enter',
          people,
          ...fresh,
          ...(captives === undefined ? {} : { captives }),
          target: { kind: 'church', villageId, churchId },
        };
      }
      const { villageId, dwellingId } = command.target;
      return {
        kind: 'enter',
        people,
        ...fresh,
        ...(captives === undefined ? {} : { captives }),
        target: { kind: 'house', villageId, dwellingId },
      };
    }
    case 'disarm':
      return { kind: 'disarm', people };
    case 'exit':
      return { kind: 'exit', people, ...(captives === undefined ? {} : { captives }) };
    case 'trade': {
      // validTradeOrder prošlo v `verifyTrade` – záměr nese jen očištěné tvary
      const order = validTradeOrder(command);
      if (order === null) throw new Error('Obchod bez ověřené objednávky');
      return { kind: 'trade', people, hostId: command.hostId, ...order };
    }
    case 'take-goods': {
      // cleanTake prošlo v `verifyTake` – záměr nese jen očištěné tvary
      const order = cleanTake(command);
      if (order === null) throw new Error('Odvézt bez ověřené objednávky');
      return { kind: 'take-goods', people, villageId: command.villageId, ...order };
    }
    case 'set-fire':
      return {
        kind: 'set-fire',
        villageId: command.villageId,
        building: cleanBuilding(command.building),
      };
  }
}

/** Budova bez polí navíc od klienta (do záměru jde jen tvar `CaptureRef`). */
function cleanBuilding(b: CaptureRef): CaptureRef {
  return b.kind === 'church'
    ? { kind: 'church', churchId: b.churchId }
    : { kind: 'dwelling', dwellingId: b.dwellingId };
}

/** Rozkaz bez polí navíc od klienta (do záměru i bodu jde jen tvar `JourneyOrder`). */
function cleanOrder(order: JourneyOrder): JourneyOrder {
  switch (order.kind) {
    case 'go':
      return {
        kind: 'go',
        pos: { x: order.pos.x, z: order.pos.z },
        ...(order.cell ? { cell: { x: order.cell.x, y: order.cell.y } } : {}),
      };
    case 'cross':
      return { kind: 'cross', cell: { x: order.cell.x, y: order.cell.y } };
    case 'home':
      return { kind: 'home' };
  }
}

/**
 * Vrátí rekruty `ids` domů (výpravu se nepovedlo založit, nebo mezitím skončila): `away` výpravy
 * `journeyId` zmizí – jen jim, členové výpravy se vracejí jejím `away-ends`; vozy `carts` jsou zase
 * doma (`journeyId` zmizí); jídlo na cestu a obilí z vozů `foodKg` jde zpět do zásob.
 */
export async function release(
  villages: Pick<VillageRepository, 'find' | 'save' | 'findMap' | 'saveMap'>,
  villageId: string,
  journeyId: string,
  sent: {
    ids: readonly number[];
    carts: readonly number[];
    foodKg: number;
    herd?: Record<HerdSpecies, number>;
  },
): Promise<void> {
  const back = new Set(sent.ids);
  const carts = new Set(sent.carts);
  const foodKg = sent.foodKg;
  await editVillage<'gone'>(
    villages,
    villageId,
    (state) => {
      for (const p of state.people) {
        if (back.has(p.id) && p.away?.kind === 'journey' && p.away.refId === journeyId) {
          delete p.away;
        }
      }
      for (const c of state.carts ?? []) {
        if (carts.has(c.id) && c.journeyId === journeyId) delete c.journeyId;
      }
      state.storesKg += foodKg;
      // kusy dobytka zpět do stád (Úloha 13)
      if (sent.herd) herdIn(state, sent.herd);
      return null;
    },
    'gone',
  );
}

/** Kusy dobytka v záměru (`order`, Vejít do lesa – Úloha 13). */
type Animals = Pick<Extract<JourneyCommand, { kind: 'order' }>, 'animals' | 'villageAnimals'>;

const HERD_SPECIES: readonly HerdSpecies[] = ['sheep', 'goat', 'pig', 'cow'];

/** Nejvíc kusů v jednom výběru – ochrana vstupu (návrh Clauda), ne pravidlo hry. */
const MAX_ANIMALS = 2000;

/** Příkaz, se kterým jdou kusy dobytka – rozkaz a Vejít do lesa (Úloha 13). */
const drivesHerd = (command: ExpeditionCommand): boolean =>
  command.kind === 'order' || (command.kind === 'enter' && isForest(command.target));

/**
 * Kusy dobytka záměru: vybrané kusy výpravy (celá čísla bez duplicit, nejvýš `MAX_ANIMALS`; jiný
 * vstup – příkaz bez kusů) a kusy, které ves vydala (`herd`).
 */
function animalsOf(input: ExpeditionInput, herd: Record<HerdSpecies, number> | null): Animals {
  if (!drivesHerd(input.command)) return {};
  const ids = input.animals;
  const valid =
    Array.isArray(ids) &&
    ids.length <= MAX_ANIMALS &&
    ids.every((id) => Number.isInteger(id)) &&
    new Set(ids).size === ids.length;
  return {
    ...(valid ? { animals: [...ids] } : {}),
    ...(herd ? { villageAnimals: { ...herd } } : {}),
  };
}

/**
 * Kusy dobytka vsi, které jdou s lidmi ze vsi (`villageAnimals` – celá čísla ≥ 0 po druzích; Úloha
 * 13): ves vydá nejvýš co má, napřed dospělé (`takeHerd`, mutuje). Nic – null.
 */
function takeAnimals(
  state: VillageState,
  input: ExpeditionInput,
): Record<HerdSpecies, number> | null {
  const wanted = input.villageAnimals;
  if (typeof wanted !== 'object' || wanted === null) return null;
  const herds = state.livestock;
  const out = { sheep: 0, goat: 0, pig: 0, cow: 0 };
  for (const sp of HERD_SPECIES) {
    const n = wanted[sp];
    if (n === undefined || !Number.isInteger(n) || n <= 0 || !herds) continue;
    const have = Math.floor(herds.herds[sp] + 1e-9) + Math.floor(herds.young[sp] + 1e-9);
    out[sp] = Math.min(n, MAX_ANIMALS, have);
  }
  if (!HERD_SPECIES.some((sp) => out[sp] > 0)) return null;
  takeHerd(state, out);
  return out;
}

/**
 * Odkud výprava vyjíždí a kam se vrací (lord-control.md – Rozkazy: „Domů – nejkratší cestou do
 * vlastní vsi“; Ve scéně: odjezd branou dvorce): branka pozemku dvorce (`dwellingGatePoint` – kde
 * z něj vychází síť pěšin; bez pozemku před vchodem domu – `villageGate`, totéž místo jako tažení).
 * Ze středu dvorce trasa vedla zdí domu a mřížka pochodu, která celý pozemek i s brankou blokuje,
 * ji vyvedla nejbližší volnou buňkou a kolem pozemku (D49, Martin 15. 11. 2026: „vyběhl boční
 * stěnou domu a velkým obloukem…“). Hráč staví ves, kde chce – místo vsi krajiny (`villagePlace`)
 * od ní může ležet daleko (Martinův Vlkov ≈ 430 m). Dokud zakladatelé první zemnici staví,
 * staveniště dvorce; ves bez obydlí i staveniště – místo vsi krajiny. Odtud vyjdou i honci lovu
 * (`declare-hunt.ts`).
 */
export function journeyHome(state: VillageState, cell: GridCell, landscape: Landscape): Pos {
  if (villageSeat(state)) return villageGate(state, landscape);
  const manorId = villageManorId(state);
  const site =
    manorId === null
      ? undefined
      : state.constructions.find((c) => c.kind === 'dwelling' && c.dwellingId === manorId);
  const at = site?.position;
  return at ? { x: at.x, z: at.z } : villagePlace(cell, landscape).pos;
}
