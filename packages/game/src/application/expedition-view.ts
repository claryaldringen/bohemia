import type { GridCell } from '../domain/village/people/world-grid';
import { sameCell } from '../domain/village/people/world-grid';
import { ageGroupOf } from '../domain/village/people/people';
import type { CaptureRef, HerdSpecies, QuarryKind } from '../domain/village/types';
import { homeVillageIds } from '../domain/war/journey-homes';
import { buildingsAtHandOn } from './building-hand';
import { houseVillageHere } from './house-here';
import {
  battleForts,
  commandOf,
  groupSetOut,
  mergeKnowledge,
  partyLeader,
  patrolBlocks,
  patrolKey,
  upgradeJourney,
  warSceneBattleOf,
  type CampaignPlace,
  type FightRef,
  type FightTarget,
  type PartyTarget,
  type HorseWork,
  type HuntBeaters,
  type HuntFight,
  type JourneyFight,
  type JourneyHunt,
  type JourneyMember,
  type JourneyCart,
  type JourneyParty,
  type JourneyRaid,
  type JourneyState,
  type MemberHorse,
  type PatrolSettings,
  type Pos,
  type QuarryState,
  type SeenCell,
  type SurrenderOrder,
  type WarSceneBattle,
  type BattleFort,
} from '../domain/war';
import { cellKey } from '../domain/war/tick-context';
import { headsIn, herdOf } from '../domain/war/journey-animals';
import { bridgeCutAt } from '../domain/war/journey-bridge';
import { arrowsAt } from '../domain/war/journey-arrows';
import { memberArmed } from '../domain/war/fight-strength';
import { memberHasBow, memberQuiver } from '../domain/war/journey-quiver';
import { buildingBurnAt } from '../domain/war/journey-burn';
import { churchWorkAt, type ChurchAttackWork } from '../domain/war/journey-church';
import { plunderingAt } from '../domain/war/journey-plunder';
import { journeyWrecks, seenWithWrecks } from '../domain/war/journey-site';
import { foodDaysLeft } from '../domain/war/journey-food';
import {
  controllable,
  membersOf,
  patrolSpotViews,
  waitDaysLeft,
  type JourneyReadDeps,
  type PatrolSpotView,
} from './journey-view';
import { partyTakeView, type PartyTakeView } from './building-take';
import { partyTradeView, type PartyTradeView } from './group-trade';
import type { JourneyCaravanRaid } from '../domain/war/journey-types';
import { caravanRoster, fightRoster, raidRoster, type FightRoster } from './fight-roster';
import type { JourneyRepository } from './journeys';

// Pohled hráče na jeho výpravy (expeditions.md – Výběr a skupina, Ve scéně; plán 2026-11-14 –
// Úloha 6). Web nic nepočítá: čte kontrolní bod každé běžící výpravy hráče (jedna za domovskou
// ves) a ukazuje skupiny a hloučky a lov vsi (`hunt` – plán 2026-11-22-hunting, Úloha 9). Starší
// bod převede `upgradeJourney` (jedna skupina).

/** Skupina výpravy, jak ji vidí její hráč. */
export interface PartyView {
  id: number;
  phase: 'out' | 'returning';
  /** Hráč skupině rozkazuje – neztratila vojvodu. */
  controllable: boolean;
  /** Vůdce skupiny (nejstarší živý – `partyLeader`); null = nikdo nežije. */
  leaderId: number | null;
  /**
   * Celé dny do automatického návratu (3, 2, 1), jen když skupina stojí na místě; hlídka
   * s blokováním se sama nevrací – null.
   */
  waitDaysLeft: number | null;
  /** Probíhající osedlání nebo sesednutí. */
  horseWork: HorseWork | null;
  /** Nastavení hlídání (plán 2026-12-05-patrols – Úloha 1); chybí – skupina jen stojí nebo jde. */
  patrol?: PatrolSettings;
  /** Cíl Útoku skupiny (groups.md – Rozhodnutí plánu 1–8); chybí – neútočí. */
  attack?: FightTarget;
  /**
   * Skupina je napadená a bojuje v boji jiné výpravy (groups.md – Rozhodnutí plánu 9) – hráč ji
   * řídí v boji jako útočník (Úloha B6), ve scéně ji kreslí boj; chybí – napadená není.
   */
  engaged?: FightRef;
  /**
   * Na kolik celých dní mají lidé skupiny jídlo (`foodDaysLeft` – groups.md, body 21–23); chybí –
   * nikdo nenese jídlo (výprava vyslaná dřív, jí doma).
   */
  foodDays?: number;
  /**
   * Herní den, kdy skončí služba svolaných ve skupině (nejdřívější `JourneyMember.serviceUntil` –
   * groups.md, 12k; journey.md – Svolaní muži); pak jdou domů sami. Chybí – ve skupině nikdo nemá
   * běžící službu (lidé hráče, svolaní ještě nedošli na sraz).
   */
  serviceUntil?: number;
  /**
   * Vozy s jídlem hloučků skupiny (Úloha B2 – `JourneyState.carts`): vůz vsi, druh, hlouček a obilí
   * na něm (kg). Chybí – žádný.
   */
  carts?: JourneyCart[];
  /**
   * Útok na ves a kořist skupiny (plán 2026-12-06-groups – Úloha B4b): `target` – ves, na kterou
   * útočí (jde k ní, nebo vede nájezd – `JourneyState.raids`; null – jen nese kořist), volba ke vzdaným
   * (`surrendered`, bez volby Odvést – jako tažení), kořist jejích lidí a vozů (`foodKg`, celé kg)
   * a stádo za jejím hloučkem (`livestock` kusů, `led` odvedení a zajatci). Chybí – skupina na ves
   * neútočí a nic nenese.
   */
  raid?: PartyRaidView;
  /**
   * Ves na mapě skupiny, se kterou smí obchodovat (groups.md – Obchod skupiny ve vsi; plán
   * 2026-12-11-group-trade, Úloha 6): stojí, nebojuje a rod vsi není ve válce (`tradeSpot` – táž
   * kontrola jako příkaz), s tím, co nese a kolik unese. Chybí – skupina nestojí, není u vsi,
   * bojuje, nebo pohled nedostal porty obchodu.
   */
  trade?: PartyTradeView;
  /** Proč Obchod nejde, když skupina u vsi stojí (tooltip): rod vsi je ve válce. */
  tradeWhy?: 'at-war';
  /**
   * Vybavení budov vsi ve válce na mapě skupiny, které smí odvézt (plán Dobývání budov – Úloha 7;
   * `takeSpot` – táž kontrola jako příkaz): co je k dispozici, co nese a kolik unese. Chybí – skupina
   * nestojí, není u vsi ve válce, nebo pohled nedostal porty obchodu.
   */
  take?: PartyTakeView;
  groups: {
    id: number;
    cell: GridCell;
    pos: Pos;
    goal: CampaignPlace | null;
    arrived: boolean;
    /**
     * Hlouček stojí na mapě, kde má rod výpravy ves (`houseVillageHere` – tam se neozbrojení Vejít
     * nastěhují); chybí – jinde, výprava místní mřížky, nebo pohled nedostal porty obchodu.
     */
    houseHere?: true;
    /**
     * Kde a v kterém taktu hlouček naposledy stál, než vyrazil po současném úseku (`groupSetOut`) –
     * scéna podle něj ví, kdy se stojící hlouček rozjel; stojí – chybí.
     */
    setOut?: { tick: number; pos: Pos };
    /** Hlouček stojí a hlídá – bod registru hlídek (závora ve scéně); jinak chybí. */
    patrol?: PatrolSpotView;
    /**
     * Muži hloučku sekají pilíř mostu u tohoto místa (`bridgeCutAt` – scéna je kreslí v pozici
     * práce); jinak chybí.
     */
    cutting?: Pos;
    /**
     * Muži hloučku zapalují stavbu u tohoto místa (`buildingBurnAt` – pochodeň; groups.md – 31–35);
     * jinak chybí.
     */
    lighting?: Pos;
    /**
     * Lidé hloučku dnes vyplenili dům (`plunderingAt` – dveře a střed domu; plán
     * 2026-12-09-house-plunder, Úloha 9): scéna do vzplanutí domu ukazuje, jak chodí ke dveřím a zpět;
     * jinak chybí.
     */
    plundering?: { door: Pos; house: Pos };
    /**
     * Střelci hloučku dnes zapálili dům zápalnými šípy (`arrowsAt` – střed domu a počet střelců):
     * scéna do vzplanutí domu kreslí šípy s plamenem; jinak chybí.
     */
    arrows?: { house: Pos; archers: number };
    /**
     * Muži hloučku u napadeného kostela (`churchWorkAt` – dveře, žebřík, zápalné šípy; plán
     * 2026-12-10-church-attack, Úloha 10): scéna kreslí práci; jinak chybí.
     */
    churchWork?: ChurchAttackWork;
    /**
     * Hlouček je ukrytý v lese (`JourneyGroup.inside` – groups.md, řádky 44–45; Úloha 10 plánu
     * 2026-12-08-captives-forest-herds): id lesa (`ExpeditionView.forests`); scéna ho nekreslí.
     * Chybí – není v lese.
     */
    forest?: number;
    /**
     * Hlouček je v kostele vlastní vsi (`JourneyGroup.inside` – groups.md, řádek 55; plán
     * 2026-12-10-church-attack, Úloha 10): ves a kostel (`ExpeditionView.churches`); scéna ho
     * nekreslí. Chybí – není v kostele.
     */
    church?: { villageId: string; churchId: number };
    /**
     * Hlouček je v obydlí (dům, dílna, dvorec – vlastní vsi i cizí k dispozici; `JourneyGroup.inside`,
     * plán Dobývání budov – Úloha 4): ves a obydlí; ozbrojení uvnitř nikdo nevidí ani nenapadne,
     * scéna je nekreslí. Chybí – není v obydlí.
     */
    house?: { villageId: string; dwellingId: number };
    /**
     * Kusy dobytka hloučku (`JourneyAnimal` – id a druh; plán 2026-12-08-captives-forest-herds,
     * Úloha 15): scéna je kreslí po kusech v šiku za hloučkem (`herdFormation`), klik vybere kus.
     * Bez kusů chybí.
     */
    animals?: { id: number; species: HerdSpecies }[];
  }[];
  people: {
    personId: number;
    /** Hlouček (`groups[].id`), ve kterém člověk je. */
    group: number;
    lord: boolean;
    rider: boolean;
    mounted: boolean;
    horse: MemberHorse | null;
    horseId: number | null;
    wounded: boolean;
    /** Síla do meče; na koni se svým koněm `strengthMounted`. */
    strength: number;
    female: boolean;
    child: boolean;
    /**
     * Dá se odzbrojit (Odzbrojit; village-conquest.md): má zbraň – ozbrojený muž nebo luk – a není
     * to muž rodu, zajatec ani už odzbrojený (`disarm` jádra). Jinak chybí.
     */
    disarmable?: true;
    /**
     * Nese luk (archery.md – Pravidla 1) a kolik šípů má v toulci (`JourneyMember.quiver`; plný toulec
     * 24); bez luku obojí chybí. Jezdec luk nese, ale nestřílí (Martin 10. 12. 2026).
     */
    bow?: true;
    quiver?: number;
  }[];
  /**
   * Zajatci skupiny (groups.md, řádky 39–40; Úloha 6 plánu 2026-12-08-captives-forest-herds –
   * `JourneyMember.captive`): v `people` nejsou – čísla lidí se mezi vsemi opakují, zajatce určuje
   * ves a číslo. Chybí – skupina nikoho nevězní.
   */
  captives?: CaptiveView[];
}

/** Zajatec ve skupině, jak ho vidí věznitel (`PartyView.captives`). */
export interface CaptiveView {
  /** Ves a číslo zajatce (`JourneyMember.ref`) – rozkaz a Útok ho adresují oběma. */
  villageId: string;
  personId: number;
  /** Hlouček (`groups[].id`), ve kterém je. */
  group: number;
  female: boolean;
  child: boolean;
  wounded: boolean;
  /** Jeho ves (`MemberCaptive.home`); null – kupec bez domova. */
  homeVillageId: string | null;
  /** Den zajetí. */
  sinceDay: number;
  /**
   * Je v domě `dwellingId` vsi `villageId` (`JourneyGroup.inside` jeho hloučku – groups.md,
   * řádky 41–45): scéna ho nekreslí, panel domu ukáže pouta a Vyjít. Chybí – venku.
   */
  inside?: { villageId: string; dwellingId: number };
}

/** Útok skupiny na ves a její kořist (`PartyView.raid`). */
export interface PartyRaidView {
  target: string | null;
  surrendered: SurrenderOrder;
  foodKg: number;
  livestock: number;
  led: number;
}

/** Pohled hráče na jednu jeho výpravu (domovská ves `villageId`, lidé i z dalších vsí). */
export interface ExpeditionView {
  journeyId: string;
  villageId: string;
  /**
   * Další domovské vsi lidí výpravy (`JourneyState.homes` – plán 2026-12-06-groups, Úloha B9);
   * chybí – jen `villageId`.
   */
  villages?: string[];
  /** Ves lovu, je-li jiná než `villageId` (`JourneyHunt.villageId` – Úloha B9). */
  huntVillageId?: string;
  tick: number;
  day: number;
  home: GridCell;
  /**
   * Výprava v místní mřížce rodu – lov odříznutého nováčka (`JourneyState.localGrid`): `home`
   * a políčka hloučků jsou místní políčka, ne políčka světa (web podle nich cizí mapy nedává).
   */
  localGrid?: true;
  /** Dvorec domovské vsi – odkud výprava vyjela a kam se vrací. */
  homePos: Pos;
  parties: PartyView[];
  /**
   * Co rod ví o cizích mapách, na kterých hloučky stojí (klíč `x,y`): znalost rodu sloučená s tím,
   * co výprava viděla teď (`mergeKnowledge`). Domovská mapa tu není – hráč ji zná celou.
   */
  seen: Record<string, SeenCell>;
  /** Lov vsi ve výpravě (plán 2026-11-22-hunting – Úloha 9); null – žádný neběží. */
  hunt: HuntView | null;
  /** Běžící boje útočících skupin výpravy (plán 2026-12-06-groups – Úloha A4); žádný – []. */
  fights: FightView[];
  /**
   * Běžící boje nájezdů skupin výpravy na vsi (plán 2026-12-06-groups – Úloha B4c); chybí nebo [] –
   * žádný.
   */
  raids?: RaidView[];
  /**
   * Běžící přepadení karavan kupců skupinami výpravy (plán 2026-12-06-groups – Úloha B14); chybí
   * nebo [] – žádné.
   */
  caravanRaids?: CaravanRaidView[];
  /**
   * Stádo výpravy (`JourneyState.herd` – Úloha B4c): hlouček, za kterým jde, kusy dobytka a odvedení
   * se zajatci. Chybí – výprava nic nežene ani nevede.
   */
  herd?: HerdView;
  /**
   * Lesy, ve kterých jsou ukrytí lidé výpravy (groups.md, řádky 44–46; Úloha 10 plánu
   * 2026-12-08-captives-forest-herds) – vidí je jen jejich hráč: mapa, les (`forestRegionAt`),
   * dveře prvního hloučku (kde stojí číslo), živí lidé uvnitř (i zajatci) a kusy stáda, které jde
   * za hloučkem uvnitř. Chybí – nikdo v lese není.
   */
  forests?: ForestView[];
  /**
   * Kostely, ve kterých jsou lidé výpravy (groups.md, řádek 55; plán 2026-12-10-church-attack –
   * Úloha 10) – vidí je jen jejich hráč: mapa, ves a kostel, dveře (kde stojí číslo) a živí lidé
   * uvnitř. Chybí – nikdo v kostele není.
   */
  churches?: ChurchShelterView[];
  /**
   * Budovy cizích vsí ve válce, které má výprava k dispozici (plán Dobývání budov – Úloha 6;
   * Rozhodnutí plánu 1) – podle vsí na mapách, kde stojí její hloučky: tlačítko Zapálit je zašedlé
   * u budovy mimo ně. Chybí – žádná ves ve válce na mapě, nebo pohled bez portů `trade`.
   */
  atHand?: { villageId: string; buildings: CaptureRef[] }[];
}

/** Kostel s lidmi výpravy uvnitř (`ExpeditionView.churches`). */
export interface ChurchShelterView {
  cell: GridCell;
  villageId: string;
  churchId: number;
  door: Pos;
  people: number;
}

/** Les s ukrytými lidmi výpravy (`ExpeditionView.forests`). */
export interface ForestView {
  cell: GridCell;
  forestId: number;
  door: Pos;
  people: number;
  animals: number;
}

/**
 * Nájezd skupin výpravy na ves, jak ho vidí jejich hráč (plán 2026-12-06-groups – Úloha B4c): mapa,
 * napadená ves, skupiny nájezdu (ve scéně je kreslí boj, ne hloučky) a boj pro scénu
 * (`warSceneBattleOf` s opevněním vsi – strana útočníka, hradby jako u boje tažení).
 */
export interface RaidView {
  id: number;
  cell: GridCell;
  villageId: string;
  parties: number[];
  battle: WarSceneBattle;
  /**
   * Kdo je kdo v boji nájezdu (`raidRoster` – výběr a Útok na vesničana ve scéně); starší pohledy
   * a testy bez něj.
   */
  roster?: FightRoster;
}

/**
 * Přepadení karavany kupců, jak ho vidí hráč výpravy (plán 2026-12-06-groups – Úloha B14): mapa,
 * karavana (`key` – scéna ji kreslí stát), skupiny v boji (ve scéně je kreslí boj, ne hloučky), boj
 * pro scénu (`warSceneBattleOf` – strana útočníka) a kdo je kdo (`caravanRoster`).
 */
export interface CaravanRaidView {
  id: number;
  cell: GridCell;
  key: string;
  parties: number[];
  battle: WarSceneBattle;
  roster: FightRoster;
}

/** Stádo za hloučkem `group` (`ExpeditionView.herd`): kusy dobytka a odvedení se zajatci. */
export interface HerdView {
  group: number;
  livestock: number;
  led: number;
}

/**
 * Boj útočící skupiny, jak ho vidí její hráč (plán 2026-12-06-groups – Úloha A4): mapa, cíl,
 * skupiny výpravy v boji (`parties` – ve scéně je kreslí boj, ne hloučky), skupiny jiných výprav
 * přidané k boji (`guests` – Úloha A6, také je kreslí boj), boj pro scénu (`warSceneBattleOf` –
 * strana útočníka) a kdo je který bojovník (`roster` – výběr a Útok ve scéně, Úloha B6).
 */
export interface FightView {
  id: number;
  cell: GridCell;
  target: PartyTarget;
  parties: number[];
  guests: { journeyId: string; partyId: number }[];
  battle: WarSceneBattle;
  roster: FightRoster;
}

/**
 * Lov vsi, jak ho vidí hráč (plán 2026-11-22-hunting – Úloha 9): zvíře, honci (polohu spočte scéna
 * z taktu – `beatersAt`), psi a útočníci. Útočníky kreslí scéna jako lidi výpravy (jejich hlouček
 * má polohu bojovníka).
 */
export interface HuntView {
  /** null – zvíře je ještě v lese, nebo už zmizelo. */
  quarry: { kind: QuarryKind; pos: Pos; heading: Pos; state: QuarryState; hits: number } | null;
  beaters: HuntBeaters;
  dogs: number;
  /** Útočníci v souboji (personId). */
  strikers: number[];
  outcome: HuntFight['outcome'];
  /** Takt souboje, ke kterému platí poloha a stav zvířete (`HuntFight.tick`). */
  tick: number;
}

/**
 * Běží ve výpravě lov vsi (plán 2026-11-22-hunting – Rozhodnutí 1: nejvýš jeden; tlačítko lovu
 * zašedne s `already`)? Lov trvá, dokud honci nejsou doma; skončená výprava a žádná – ne.
 */
export function huntRunning(state: JourneyState | null): boolean {
  return state !== null && state.phase !== 'done' && state.hunt !== undefined;
}

/** Porty pro `huntRunningIn` – běžící výprava vsi, její kontrolní bod a záměry za ním. */
export interface HuntRunningDeps {
  journeys: Pick<JourneyRepository, 'activeIn' | 'checkpoint' | 'intentsAfter'>;
}

/** Běžící výprava vsi (`id`, stav bodu převedený `upgradeJourney`) a zda v ní běží lov vsi. */
export interface VillageJourneyHunt {
  id: string | null;
  journey: JourneyState | null;
  running: boolean;
}

/**
 * Běžící výprava hráče ze vsi `villageId` a zda v ní běží lov vsi: lov v kontrolním bodu
 * (`huntRunning`), nebo nevyřízený záměr `hunt` za bodem – s lidmi venku jde vyhlášení záměrem
 * na takt teď + `INTENT_LEAD_TICKS` a do bodu se dostane až s workerem. Jinak by druhé vyhlášení před uplatněním záměru prošlo, ves by
 * zaplatila honce dvakrát a výprava by druhý lov zahodila (`startHunt`).
 */
export async function villageJourneyHunt(
  deps: HuntRunningDeps,
  playerId: string,
  villageId: string,
): Promise<VillageJourneyHunt> {
  const id = await deps.journeys.activeIn(playerId, villageId);
  const point = id === null ? null : await deps.journeys.checkpoint(id);
  const journey = point ? upgradeJourney(point.state) : null;
  if (id === null || journey === null || journey.phase === 'done') {
    return { id, journey, running: false };
  }
  if (huntRunning(journey)) return { id, journey, running: true };
  const intents = await deps.journeys.intentsAfter(id, journey.tick);
  return { id, journey, running: intents.some((i) => commandOf(i.body).kind === 'hunt') };
}

/**
 * Běží lov vsi `villageId` hráče (`villageJourneyHunt` – v bodu výpravy, nebo čeká jeho záměr)?
 * Tlačítko lovu pak zašedne s `already` a vyhlášení se odmítne (`declareHuntInVillage`).
 */
export async function huntRunningIn(
  deps: HuntRunningDeps,
  playerId: string,
  villageId: string,
): Promise<boolean> {
  return (await villageJourneyHunt(deps, playerId, villageId)).running;
}

/**
 * Pohledy hráče na všechny jeho běžící výpravy (podle založení); hráč bez výprav a cizí výprava –
 * prázdno. Lidé, kteří padli nebo zemřeli doma, se neukazují.
 */
export async function expeditionViewsFor(
  deps: JourneyReadDeps,
  input: { playerId: string },
): Promise<ExpeditionView[]> {
  const views: ExpeditionView[] = [];
  for (const id of await deps.journeys.activeOfPlayer(input.playerId)) {
    const point = await deps.journeys.checkpoint(id);
    const state = point ? upgradeJourney(point.state) : null;
    if (!state || state.playerId !== input.playerId || state.phase === 'done') continue;
    // body hlídek jen u výpravy, která hlídá (jeden dotaz na domovskou ves)
    const spots =
      deps.patrols && state.parties.some((p) => patrolBlocks(p.patrol))
        ? patrolSpotViews(await deps.patrols.ofVillage(state.home.villageId))
        : null;
    const houseCells = await houseCellsOf(deps, state);
    views.push({
      journeyId: state.id,
      villageId: state.home.villageId,
      ...(state.homes ? { villages: Object.keys(state.homes) } : {}),
      ...(state.hunt?.villageId ? { huntVillageId: state.hunt.villageId } : {}),
      tick: state.tick,
      day: state.day,
      home: { ...state.home.cell },
      ...(state.localGrid ? { localGrid: true as const } : {}),
      homePos: { ...state.home.pos },
      parties: await Promise.all(
        state.parties.map(async (party) => ({
          ...partyView(deps, state, party, spots, houseCells),
          ...(deps.trade ? await partyTradeView(deps.trade, state, party.id) : {}),
          ...(deps.trade ? await takeViewOf(deps, state, party.id) : {}),
        })),
      ),
      seen: await seenOnMaps(deps, state),
      hunt: state.hunt ? huntView(state.hunt) : null,
      fights: fightViews(state, state.fights ?? [], state.day),
      raids: await raidViews(deps, state),
      caravanRaids: caravanRaidViews(state),
      ...herdView(state),
      ...forestViews(state),
      ...churchViews(state),
      ...(await atHandViews(deps, state)),
    });
  }
  return views;
}

/** Klíče map hloučků výpravy, kde má její rod ves (`PartyView.groups[].houseHere`); bez portů obchodu žádné. */
async function houseCellsOf(deps: JourneyReadDeps, state: JourneyState): Promise<Set<string>> {
  const cells = new Set<string>();
  if (!deps.trade) return cells;
  const checked = new Set<string>();
  for (const g of state.groups) {
    const key = cellKey(g.cell);
    if (checked.has(key)) continue;
    checked.add(key);
    if ((await houseVillageHere(deps.trade, state, g.cell)) !== null) cells.add(key);
  }
  return cells;
}

/** `PartyView.take` skupiny `partyId` (`partyTakeView`), nebo nic. */
async function takeViewOf(
  deps: JourneyReadDeps,
  state: JourneyState,
  partyId: number,
): Promise<{ take?: PartyTakeView }> {
  const take = await partyTakeView({ ...deps.trade!, journeys: deps.journeys }, state, partyId);
  return take === undefined ? {} : { take };
}

/**
 * Budovy cizích vsí ve válce k dispozici na mapách hloučků výpravy (`ExpeditionView.atHand`; jako
 * Vejít a Zapálit – `buildingsAtHandOn`): vsi v pořadí hloučků a vsí map, bez vlastních vsí výpravy
 * a bez vsí bez budov k dispozici. Bez portů `trade` nic.
 */
async function atHandViews(
  deps: JourneyReadDeps,
  state: JourneyState,
): Promise<{ atHand?: { villageId: string; buildings: CaptureRef[] }[] }> {
  if (!deps.trade || state.localGrid) return {};
  const own = new Set(homeVillageIds(state));
  const seen: GridCell[] = [];
  const atHand: { villageId: string; buildings: CaptureRef[] }[] = [];
  for (const g of state.groups) {
    if (seen.some((c) => sameCell(c, g.cell))) continue;
    seen.push(g.cell);
    for (const villageId of (await deps.trade.cells.mapOf(g.cell)).villageIds) {
      if (own.has(villageId) || atHand.some((a) => a.villageId === villageId)) continue;
      const hand = await buildingsAtHandOn(
        { ...deps.trade, journeys: deps.journeys },
        state,
        g.cell,
        villageId,
      );
      if (hand.ok && hand.refs.length > 0) atHand.push({ villageId, buildings: hand.refs });
    }
  }
  return atHand.length > 0 ? { atHand } : {};
}

/**
 * Lesy s ukrytými lidmi výpravy (`ExpeditionView.forests`) v pořadí hloučků; les bez živých – nic.
 */
export function forestViews(state: JourneyState): { forests?: ForestView[] } {
  const forests = new Map<string, ForestView>();
  for (const g of state.groups) {
    const inside = g.inside;
    if (inside?.kind !== 'forest') continue;
    const people = state.members.filter((m) => m.group === g.id && m.status === 'active').length;
    const animals = headsIn(state, new Set([g.id]));
    if (people === 0) continue;
    const key = `${inside.cell.x},${inside.cell.y}:${inside.forestId}`;
    const known = forests.get(key);
    if (known) {
      known.people += people;
      known.animals += animals;
    } else {
      forests.set(key, {
        cell: { ...inside.cell },
        forestId: inside.forestId,
        door: { ...inside.door },
        people,
        animals,
      });
    }
  }
  return forests.size > 0 ? { forests: [...forests.values()] } : {};
}

/**
 * Kostely s lidmi výpravy (`ExpeditionView.churches`) v pořadí hloučků; dveře prvního hloučku,
 * počet živých lidí všech hloučků v témže kostele. Kostel bez živých – nic.
 */
export function churchViews(state: JourneyState): { churches?: ChurchShelterView[] } {
  const churches = new Map<string, ChurchShelterView>();
  for (const g of state.groups) {
    const inside = g.inside;
    if (inside?.kind !== 'church') continue;
    const people = state.members.filter((m) => m.group === g.id && m.status === 'active').length;
    if (people === 0) continue;
    const key = `${inside.villageId}:${inside.churchId}`;
    const known = churches.get(key);
    if (known) known.people += people;
    else {
      churches.set(key, {
        cell: { ...g.cell },
        villageId: inside.villageId,
        churchId: inside.churchId,
        door: { ...inside.door },
        people,
      });
    }
  }
  return churches.size > 0 ? { churches: [...churches.values()] } : {};
}

/**
 * Běžící boje nájezdů výpravy pro jejího hráče – strana útočníka, s opevněním napadené vsi
 * (`villages` a `cells` – jinak bez hradeb). Nájezd bez boje a rozhodnutý boj – nic.
 */
async function raidViews(deps: JourneyReadDeps, state: JourneyState): Promise<RaidView[]> {
  const out: RaidView[] = [];
  for (const raid of state.raids ?? []) {
    if (!raid.battle || raid.battle.outcome !== 'ongoing') continue;
    const forts = await raidForts(deps, raid);
    const battle = warSceneBattleOf(raid.battle, state.day, 'attack', forts);
    if (!battle) continue;
    out.push({
      id: raid.id,
      cell: { ...raid.target.cell },
      villageId: raid.target.villageId,
      parties: [...raid.parties],
      battle,
      roster: raidRoster(state, raid, state.playerId, null),
    });
  }
  return out;
}

/** Běžící přepadení karavan výpravy `state` pro jejího hráče – strana útočníka; po boji nic. */
export function caravanRaidViews(state: JourneyState): CaravanRaidView[] {
  return (state.caravanRaids ?? []).flatMap((raid: JourneyCaravanRaid) => {
    const battle = raid.battle ? warSceneBattleOf(raid.battle, state.day, 'attack') : null;
    return battle
      ? [
          {
            id: raid.id,
            cell: { ...raid.cell },
            key: raid.key,
            parties: [...raid.parties],
            battle,
            roster: caravanRoster(state, raid, state.playerId),
          },
        ]
      : [];
  });
}

/** Opevnění napadené vsi na mapě nájezdu; bez úložišť, bez vsi a bez hradeb – []. */
async function raidForts(deps: JourneyReadDeps, raid: JourneyRaid): Promise<BattleFort[]> {
  if (!deps.villages || !deps.cells) return [];
  const village = await deps.villages.find(raid.target.villageId);
  const fortifications = village?.state.fortifications ?? [];
  if (fortifications.length === 0) return [];
  return battleForts((await deps.cells.mapOf(raid.target.cell)).landscape, fortifications);
}

/**
 * Kusy dobytka hloučku `group` pro pohled (`PartyView.groups[].animals` – Úloha 15 plánu
 * 2026-12-08-captives-forest-herds); bez kusů nic.
 */
function animalsView(
  state: JourneyState,
  group: number,
): { animals?: { id: number; species: HerdSpecies }[] } {
  const list = herdOf(state, group);
  return list.length > 0 ? { animals: list.map((a) => ({ id: a.id, species: a.species })) } : {};
}

/**
 * Stádo staršího bodu výpravy pro pohled (`ExpeditionView.herd` – `JourneyState.herd`: stádo počtů
 * a odvedení); kusy dobytka nese hlouček (`animalsView`). Prázdné stádo – nic.
 */
function herdView(state: JourneyState): { herd?: HerdView } {
  const herd = state.herd;
  if (!herd) return {};
  const group = herd.group;
  const livestock = headsIn({ herd }, new Set([group]));
  const led = (herd.people?.length ?? 0) + (herd.prisoners?.length ?? 0);
  return livestock > 0 || led > 0 ? { herd: { group, livestock, led } } : {};
}

/** Běžící boje výpravy `state` pro jejího hráče – strana útočníka. */
function fightViews(
  state: JourneyState,
  fights: readonly JourneyFight[],
  day: number,
): FightView[] {
  return fights.flatMap((f) => {
    const battle = warSceneBattleOf(f.battle, day, 'attack');
    return battle
      ? [
          {
            id: f.id,
            cell: { ...f.cell },
            target: structuredClone(f.target),
            parties: [...f.parties],
            guests: (f.guests ?? []).map((g) => ({ journeyId: g.journeyId, partyId: g.partyId })),
            battle,
            roster: fightRoster(state, f, state.playerId),
          },
        ]
      : [];
  });
}

/** Zvíře v lese (`hidden`) a zmizelé (`gone`) scéna nekreslí. */
const UNSEEN: ReadonlySet<QuarryState> = new Set<QuarryState>(['hidden', 'gone']);

/**
 * Pohled na lov: zvíře venku (i padlé – leží, dokud ho honci neodnesou), honci a psi; útočníci jsou
 * bojovníci, kteří v souboji jednají – ne odvolaní (`left`) ani padlí (`down`).
 */
function huntView(hunt: JourneyHunt): HuntView {
  const f = hunt.fight;
  const q = f.quarry;
  return {
    quarry: UNSEEN.has(q.state)
      ? null
      : {
          kind: q.kind,
          pos: { ...q.pos },
          heading: { ...q.heading },
          state: q.state,
          hits: q.hits,
        },
    beaters: structuredClone(hunt.beaters),
    dogs: hunt.dogs,
    strikers: f.hunters.filter((h) => !h.left && h.state !== 'down').map((h) => h.personId),
    outcome: f.outcome,
    tick: f.tick,
  };
}

/**
 * Útok skupiny na ves a kořist (`PartyView.raid`): nájezd, který vede, volba ke vzdaným, kořist
 * jejích živých lidí a vozů jejích hloučků a stádo výpravy, jde-li za jejím hloučkem; null –
 * neútočí na ves a nic nenese.
 */
function partyRaid(
  state: JourneyState,
  party: JourneyParty,
  people: readonly JourneyMember[],
  carts: readonly JourneyCart[],
  groupIds: ReadonlySet<number>,
): PartyRaidView | null {
  const raiding = (state.raids ?? []).find((r) => r.parties.includes(party.id));
  const kg =
    people.reduce((sum, m) => sum + (m.lootKg ?? 0), 0) +
    carts.reduce((sum, c) => sum + (c.lootKg ?? 0), 0);
  const herd = state.herd && groupIds.has(state.herd.group) ? state.herd : null;
  const livestock = headsIn(state, groupIds);
  const led = herd ? (herd.people?.length ?? 0) + (herd.prisoners?.length ?? 0) : 0;
  const foodKg = Math.round(kg);
  const attacking = party.attack?.kind === 'village' || raiding !== undefined;
  if (!attacking && foodKg === 0 && livestock === 0 && led === 0) return null;
  const target =
    raiding?.target.villageId ?? (party.attack?.kind === 'village' ? party.attack.villageId : null);
  return {
    target,
    surrendered: party.surrendered ?? 'lead',
    foodKg,
    livestock,
    led,
  };
}

function partyView(
  deps: JourneyReadDeps,
  state: JourneyState,
  party: JourneyParty,
  spots: ReadonlyMap<string, PatrolSpotView> | null,
  houseCells: ReadonlySet<string>,
): PartyView {
  const groups = state.groups.filter((g) => g.party === party.id);
  const active = membersOf(state, party.id).filter((m) => m.status === 'active');
  // zajatci jdou zvlášť (`captives`) – jejich čísla by se pletla s vlastními lidmi (Úloha 6)
  const people = active.filter((m) => m.captive === undefined);
  const captives = active.filter((m) => m.captive !== undefined);
  const groupIds = new Set(groups.map((g) => g.id));
  const carts = (state.carts ?? []).filter((c) => groupIds.has(c.group));
  const foodDays = foodDaysLeft(active, state.day, carts);
  const raid = partyRaid(state, party, active, carts, groupIds);
  const serviceEnds = active.flatMap((m) => (m.serviceUntil === undefined ? [] : [m.serviceUntil]));
  return {
    id: party.id,
    phase: party.phase,
    controllable: controllable(party),
    leaderId: partyLeader(people)?.ref.personId ?? null,
    waitDaysLeft: waitDaysLeft(state, party, deps.world),
    horseWork: party.horseWork ? structuredClone(party.horseWork) : null,
    ...(party.patrol ? { patrol: structuredClone(party.patrol) } : {}),
    ...(party.attack ? { attack: structuredClone(party.attack) } : {}),
    ...(party.engaged ? { engaged: { ...party.engaged } } : {}),
    ...(foodDays === null ? {} : { foodDays }),
    ...(serviceEnds.length > 0 ? { serviceUntil: Math.min(...serviceEnds) } : {}),
    ...(carts.length > 0 ? { carts: carts.map((c) => ({ ...c })) } : {}),
    ...(raid ? { raid } : {}),
    groups: groups.map((g) => {
      const setOut = groupSetOut(state, g);
      const patrol = spots?.get(patrolKey(state.id, g.id));
      const cutting = bridgeCutAt(state, g);
      const lighting = buildingBurnAt(state, g);
      const plundering = plunderingAt(state, g);
      const arrows = arrowsAt(state, g);
      const churchWork = churchWorkAt(state, g);
      return {
        id: g.id,
        cell: { ...g.cell },
        pos: { ...g.pos },
        goal: g.goal ? structuredClone(g.goal) : null,
        arrived: g.arrived,
        ...(houseCells.has(cellKey(g.cell)) ? { houseHere: true as const } : {}),
        ...(setOut ? { setOut } : {}),
        ...(patrol ? { patrol } : {}),
        ...(cutting ? { cutting } : {}),
        ...(lighting ? { lighting } : {}),
        ...(plundering ? { plundering } : {}),
        ...(arrows ? { arrows } : {}),
        ...(churchWork ? { churchWork } : {}),
        ...(g.inside?.kind === 'forest' ? { forest: g.inside.forestId } : {}),
        ...(g.inside?.kind === 'church'
          ? { church: { villageId: g.inside.villageId, churchId: g.inside.churchId } }
          : {}),
        ...(g.inside?.kind === 'house'
          ? { house: { villageId: g.inside.villageId, dwellingId: g.inside.dwellingId } }
          : {}),
        ...animalsView(state, g.id),
      };
    }),
    people: people.map((m) => personView(m, state.day)),
    ...(captives.length > 0
      ? { captives: captives.map((m) => captiveView(m, state.day, groups)) }
      : {}),
  };
}

function captiveView(
  m: JourneyMember,
  day: number,
  groups: readonly JourneyState['groups'][number][],
): CaptiveView {
  const { captive } = m;
  const inside = groups.find((g) => g.id === m.group)?.inside;
  return {
    villageId: m.ref.villageId,
    personId: m.ref.personId,
    group: m.group,
    female: m.female === true,
    child: m.bornDay !== undefined && ageGroupOf(m.bornDay, day) === 'child',
    wounded: m.wounded,
    homeVillageId: captive?.home?.villageId ?? null,
    sinceDay: captive?.sinceDay ?? day,
    ...(inside?.kind === 'house'
      ? { inside: { villageId: inside.villageId, dwellingId: inside.dwellingId } }
      : {}),
  };
}

function personView(m: JourneyMember, day: number): PartyView['people'][number] {
  return {
    personId: m.ref.personId,
    group: m.group,
    lord: m.lord,
    rider: m.horseId !== undefined,
    mounted: m.mounted,
    horse: m.horse ?? null,
    horseId: m.horseId ?? null,
    wounded: m.wounded,
    strength: m.mounted ? (m.strengthMounted ?? m.strength) : m.strength,
    female: m.female === true,
    // bez dne narození (starší bod) je to vojvoda nebo družina – dospělí
    child: m.bornDay !== undefined && ageGroupOf(m.bornDay, day) === 'child',
    ...((memberArmed(m, day) || memberHasBow(m)) && m.line !== true && m.disarmed !== true
      ? { disarmable: true as const }
      : {}),
    ...(memberHasBow(m) ? { bow: true as const, quiver: memberQuiver(m) } : {}),
  };
}

/** Znalost rodu o cizích mapách hloučků výpravy – jeden dotaz na políčko. */
async function seenOnMaps(
  deps: JourneyReadDeps,
  state: JourneyState,
): Promise<Record<string, SeenCell>> {
  const seen: Record<string, SeenCell> = {};
  const done: GridCell[] = [];
  for (const g of state.groups) {
    if (sameCell(g.cell, state.home.cell) || done.some((c) => sameCell(c, g.cell))) continue;
    done.push(g.cell);
    const fresh = state.seen?.[cellKey(g.cell)] ?? null;
    const known = (await deps.knowledge?.of(state.houseId, g.cell)) ?? null;
    const merged =
      known === null || fresh === null ? (fresh ?? known) : mergeKnowledge(known, fresh);
    // co výprava zničila, ves se dozví až další den – pohled to ukáže hned (groups.md – 31–35)
    if (merged !== null) {
      seen[cellKey(g.cell)] =
        merged.villageId === undefined
          ? merged
          : seenWithWrecks(merged, journeyWrecks(state, merged.villageId));
    }
  }
  return seen;
}
