import { waresDay } from '../wares/wares';
import { discoveriesDay } from './discoveries';
import { recordFelledSacredOn } from '../people/desecration';
import { TOTAL_GAME_DAYS, dateOfDayIndex } from '../../calendar';
import type { Landscape, ObstacleLayer } from '../../landscape';
import { abandonmentCheck, abandonmentDay } from '../buildings/abandonment';
import { retireCarts } from '../crafts/carts';
import { closeBoatYear, retireBoats } from '../crafts/boats';
import { updateOrePits } from '../crafts/smith-supply';
import { finishPurchases } from '../crafts/craft-buying';
import { cartIronDay } from '../crafts/cart-iron';
import { cloneState } from './clone';
import { updateKilnRemnants } from '../crafts/charcoal';
import { updateCampRemnants } from '../crafts/burner-camp';
import { craftCoverage, wearCraftStocks } from '../crafts/crafts';
import { updateHappiness } from '../people/happiness';
import { occupyEmptyDwellings } from '../people/households';
import { priestDay } from '../people/church-life';
import { lodgeArrivalsDay } from '../people/lodge';
import { lodgeLifeDay } from '../people/lodge-life';
import { husbandryDay } from '../livestock/husbandry';
import { cattlePlagueDay, keptCattlePens } from '../disasters/cattle-plague';
import { plagueDay } from '../disasters/plague';
import { plagueExposureDay } from '../disasters/plague-trips';
import { locustsDay } from '../disasters/locusts';
import { askSmithDay } from '../livestock/smith-visit';
import { arrangeMarriages } from '../people/marriage';
import { askKinDay } from '../people/kin-match';
import { bufferFill } from '../fields/field-food';
import { overgrowthDay } from '../fields/overgrowth';
import { roadsDay, roadsMonthSteps } from '../paths/roads';
import { siteRoadsDay } from '../paths/site-roads';
import { refreshWalkDistancesSteps } from '../paths/village';
import { placesDay } from '../paths/village-places';
import { fieldRoadsDay } from '../paths/field-roads';
import { roadFieldsDay } from '../roads/road-fields';
import { villageSacredOaks } from '../people/sacred';
import { moveGrainFromCoveredPits } from '../fields/grain-pit-site';
import { spoilSheaves } from '../fields/threshing';
import { settleSowingSeed } from '../fields/seed';
import { seedReserveDay } from '../fields/seed-reserve';
import { sacredOakEvents } from '../people/sacred-life';
import { orchardSeasonDay } from '../buildings/orchard';
import { vineyardSeasonDay } from '../buildings/vineyard';
import { fruitEatenUntilRotKg } from '../buildings/fruit-target';
import {
  inLuckyYears,
  nextStarvationDays,
  populationDay,
  type HungerDay,
} from '../people/population';
import { advanceGroupStarvation } from '../people/hunger-groups';
import { keepManor } from '../people/manor';
import { fillOrders } from '../trade/craft-orders';
import { marketDay } from '../trade/market';
import { bowsDay } from '../people/archers';
import { marketTripsDay } from '../trade/market-trip';
import { merchantsArrive } from '../trade/merchants';
import { finishExpeditions } from '../trade/trade';
import { villagerTripsDay } from '../trade/villager-trips';
import { swathRoadsInWork, trailsDay } from '../trade/trail';
import { roadSwathDay } from '../roads/road-swath';
import { wagonRoadsDay } from '../roads/wagon-road';
import { decideFortRebuilds } from '../fortification/decay';
import { gateRoadCrossings } from '../fortification/state/fortifications';
import { isVillageDormant, isVillageTravelling } from '../people/departure';
import { endVillage } from './extinction';
import { applyInboxDay, inboxByDay, withJourneyInbox, type VillageEvent } from './inbox';
import { forgetStaleTidings } from './tidings';
import { raidTracesDay } from './raid-traces';
import { woundDeathsDay } from '../../war/raid-apply';
import { returnHome } from '../../vassalage/guests';
import { refugeFoodDay } from '../fortification/state/refugees';
import { stewardDay } from '../steward/steward';
import { stewardArrival, stewardSonDay } from '../steward/steward-son';
import { npcMasonryDay } from '../steward/npc-masonry';
import { ensureMainWives } from '../people/dynasty-wives';
import { updateRuins } from '../buildings/ruins';
import {
  CHRONICLE_MAX_EVENTS,
  HARVEST_DAY,
  LATE_HARVEST_DAY,
  PLANNING_DAY,
  THRESH_END_DAY,
  WINTER_HARVEST_DAY,
} from '../rules';
import type { ChronicleEvent, VillageState } from '../types';
import { rotLogs } from '../forest/wood';
import { localDisastersDay } from '../disasters/local-disasters';
import { migrateVillage } from './migrations';
import { SLAUGHTER_DAY } from './diet';
import { decideRebuilds, finishConstructions } from './simulate-build';
import { stockLastsDays } from './food-lasts';
import { eat, endThreshing, harvest, harvestLateSpring, harvestWinter } from './simulate-food';
import {
  fieldStoresOutlook,
  harvestLaborPerDay,
  isOn,
  lordHelpDay,
  seasonDay,
  startSeason,
} from './simulate-plan';
import { work } from './simulate-work';
import { seasonPloughAtTools } from './year-plan';
import { patrolHuntDay, settlePatrol } from '../wildlife/field-patrol';
import { npcHuntDay } from '../wildlife/npc-hunt';
import { dogsYear } from '../wildlife/manor-dogs';
import { conversionDay } from '../people/conversion';
import { wildlifeYearDay } from '../wildlife/wildlife';
import { weatherDay } from '../disasters/weather';
import { partProtectionDay } from '../disasters/part-protection';
import { famineMemoryDay } from '../disasters/weather-effects';
import { damageWindowStart, wildlifeDamageDay } from '../wildlife/wildlife-damage';
import { trainLordDay, updateLordTraining } from '../people/lord';
import { dynastyDay } from '../people/succession';
import { noticeStatesDay } from './lasting-notices';
import { nameUnnamed } from '../people/people-names';
import { mapIdsOf, stampNewOnMap } from './map-owner';

/** Volby dopočtu vsi. */
export interface AdvanceOptions {
  /**
   * Role vsi na sdílené mapě (docs/code/village-core.md – Dvě vsi na jedné mapě): `'host'` (výchozí,
   * i jediná ves) pouští kroky mapy – zvěř, počasí a pohromy kraje, sarančata, cesty a jejich
   * stav, zarůstání, mor dobytka, zbytky a chátrání; `'guest'` je přeskočí (mapu dopočítá jen
   * host, jinak by se její změna udělala dvakrát). RangeError, když je `'guest'` u vsi bez
   * `mapShare` nebo u vsi, která mapu drží (`mapShare.host`).
   */
  mapRole?: 'host' | 'guest';
}

/**
 * Dopočítá ves do dne `toDay` včetně – den po dni od `lastDay + 1`. Vstup nemění.
 * Výsledek nezávisí na tom, po jakých kouscích se dopočítává (náhoda dne je ze seedu a dne;
 * kronika se zkrátí na posledních CHRONICLE_MAX_EVENTS událostí – simulace ji nečte).
 * `obstacles` = vrstva překážek krajiny sídla: přestavby podle ní vyhradí stromy ke kácení
 * (forest.md). Povinná – `null` (kácení bez polohy) jen v testech; volající ji musí dávat vždy
 * stejně, jinak výsledek na kouscích závisí. `landscape` = krajina sídla jen pro přestavbu
 * polozemnice bez pozemku – postaví ji na nejbližším volném políčku (`relocationPlot`); bez ní
 * (testy, měření) se obydlí přestaví na místě. Také ji volající dává vždy stejně.
 * `inbox` = události schránky vsi (inbox.ts): události dne `d` se použijí na začátku dne `d`, před
 * jeho simulací; události mimo dopočítávané dny (`day ≤ state.lastDay`, `day > toDay`, dny, kdy se
 * ves nesimuluje) se přeskočí – výsledek tak nezávisí na kouscích dopočtu, stačí předat aspoň
 * události z rozsahu `(state.lastDay, toDay]`. Bez schránky (testy, měření) prázdná.
 * Vymřelá ves (`extinctDay`) se už nesimuluje – jen se posune `lastDay`; lidé, pole, stavby,
 * zásoby i klády stojí, jak byly v den vymření.
 * RangeError, když `toDay` leží za koncem světa nebo před už odsimulovaným dnem.
 */
export function advanceVillage(
  state: VillageState,
  toDay: number,
  obstacles: ObstacleLayer | null,
  landscape: Landscape | null = null,
  inbox: readonly VillageEvent[] = [],
  options: AdvanceOptions = {},
): VillageState {
  const steps = advanceVillageSteps(state, toDay, obstacles, landscape, inbox, options);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/**
 * `advanceVillage` po dnech: po každém odsimulovaném dni se zastaví (vrátí jeho index), aby
 * volající mohl mezi dny pustit ke slovu jinou práci (server – dlouhý dopočet neblokuje ostatní
 * požadavky). Výsledek (hodnota po posledním kroku) je stejný jako u `advanceVillage` – je to
 * tatáž smyčka, stav se klonuje jen jednou. Uvnitř dne se zastaví i u drahých kroků (cesty, trasy,
 * chůze) – bez hodnoty. RangeError jako `advanceVillage` (při prvním kroku).
 */
export function* advanceVillageSteps(
  state: VillageState,
  toDay: number,
  obstacles: ObstacleLayer | null,
  landscape: Landscape | null = null,
  inbox: readonly VillageEvent[] = [],
  options: AdvanceOptions = {},
): Generator<number | void, VillageState, void> {
  if (options.mapRole === 'guest' && (state.mapShare === undefined || state.mapShare.host)) {
    throw new RangeError(
      "mapRole 'guest' má jen druhá ves na sdílené mapě (bez mapShare nebo host).",
    );
  }
  const mapSteps = options.mapRole !== 'guest';
  if (!Number.isInteger(toDay) || toDay >= TOTAL_GAME_DAYS) {
    throw new RangeError(`Den ${toDay} neleží ve světě (0 až ${TOTAL_GAME_DAYS - 1}).`);
  }
  if (toDay < state.lastDay) {
    throw new RangeError(`Ves je dopočítaná do dne ${state.lastDay}, nelze zpět na ${toDay}.`);
  }
  // ves na cestě se správcem se v den příjezdu založí sama a křest rodu ji zastihne i na cestě
  const start = arrive(state, toDay, landscape, obstacles, inbox);
  // převody starších vsí (village-core.md – Převody starších vsí) – jednou, idempotentně, v pořadí
  // seznamu; převody jen pro načtení vsi (`loadOnly`) dopočet přeskočí
  const next = cloneState(migrateVillage(start, { obstacles, landscape }));
  const eventsByDay = inboxByDay(inbox);
  // vymřelá, opuštěná a ves na cestě se nesimulují – jen se posune den (migration.md)
  for (let day = next.lastDay + 1; day <= toDay && !isVillageDormant(next); day++) {
    // návraty domů a odchody hostů v pevný den (plán 2026-11-03 – rozhodnutí 11) – před
    // událostmi dne, ať host, který dnes odchází, a nový host, který dnes přijde, nesplynou
    const idsBefore = mapIdsOf(next);
    next.chronicle.push(...returnHome(next, day));
    // výprava na trh (markets.md – Rozhodnutí plánu 2, bod 2): od prvního dne doma jsou vozy se
    // spřežením zase ve vsi, i když výsledek trhu ještě nepřišel
    marketTripsDay(next, day);
    // zastaralé zprávy (news.md – Rozhodnutí: zapomínání) – před zprávami dne
    forgetStaleTidings(next, day);
    // události schránky dne – na začátku dne, před jeho simulací (village-core.md – Schránka vsi)
    const events = eventsByDay.get(day);
    const morning: ChronicleEvent[] = events ? applyInboxDay(next, day, events) : [];
    // cizí kupci na dálkové stezce (markets.md – Rozhodnutí plánu 4, bod 5) – za výpravami, které
    // dnes přijely, a před tržním dnem, ať obchodují už dnes
    morning.push(...merchantsArrive(next, day));
    // mor (plán nákaz 2026-12-04 – Úloha 9): výpravy na trhu a hosté ve vsi s morem se nakazí –
    // před tržním dnem, ať výprava, která dnes odjede, nese mor domů
    plagueExposureDay(next, day);
    // trh ve vsi (markets.md – Pravidla 3) hned po událostech schránky – výprava, která dnes
    // přijela, obchoduje už dnes; v kronice po zápisu o příjezdu
    morning.push(...marketDay(next, day));
    // luk a toulec ze zásoby vsi střelcům doma (archery.md – Pravidla 6.18 a 6.19) – po schránce a trhu,
    // ať dnešní příjem luků a šípů už dnes dostane střelec
    bowsDay(next, day);
    // úmrtí na rány z nájezdu (war.md – Ztráty) – nástupnictví po nich ještě týž den (`dynastyDay`)
    morning.push(...woundDeathsDay(next, day));
    // mor (disasters.md – Mor): onemocnění, šíření mezi domácnostmi a úmrtí dne – za tržním dnem,
    // ať se domácnost nakažená dnes rozstoná až zítra; úmrtí ves oplakává jako u pohrom
    morning.push(...plagueDay(next, day));
    next.chronicle.push(...morning);
    // kdo zahynul na výpravě nebo ve válce a ves se to dozvěděla dnes, oplakává jako každé úmrtí
    // (happiness.md – Úmrtí; Martin 23. 11. 2026) – zajatí a odvedení v kronice `death` nemají
    yield* simulateDaySteps(
      next,
      day,
      obstacles,
      landscape,
      morning.filter((e) => e.kind === 'death'),
      mapSteps,
    );
    // druhá ves na sdílené mapě: věci, které dnes založila, dostanou její značku (u jediné vsi nic)
    stampNewOnMap(next, idsBefore);
    // stopy přepadení karavan na mapě vsi (news.md – Přepadení karavany, bod 2): kdo z lidí vsi
    // byl dnes kolem místa (doma, při práci dne, na cestách vsi), ves zprávu zná – po práci dne
    raidTracesDay(next, day, landscape, obstacles);
    // jméno každému, kdo dnes přišel bez jména (population.md – Jména) – na konci dne, ať výsledek
    // nezávisí na kouscích dopočtu (narození a další manželky ho dostanou hned)
    nameUnnamed(next);
    // pokřtěný rod: posvátné stromy, které dnes odstranilo zakládání polí, sadů a hřbitovů hráče
    // (christianity.md – Co křest rodu umožní)
    if (obstacles) recordFelledSacredOn(next, obstacles, day);
    yield day;
  }
  next.lastDay = toDay;
  trimChronicle(next);
  return next;
}

/**
 * Ves na cestě: křest rodu ji zastihne i na cestě (christianity.md – Křest rodu; `withJourneyInbox`)
 * – do dne před jejím založením, ať ho osadníci přinesou do nové vsi. Ves se správcem se v den
 * příjezdu založí sama (steward.md – Kde správce běží) a dál se simuluje jako nová ves. Jiná ves
 * beze změny.
 */
function arrive(
  state: VillageState,
  toDay: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
  inbox: readonly VillageEvent[],
): VillageState {
  if (!isVillageTravelling(state)) return state;
  const byDay = inboxByDay(inbox);
  const arrived = stewardArrival(state, toDay, landscape, obstacles);
  if (!arrived) return withJourneyInbox(state, toDay, byDay);
  const baptized = withJourneyInbox(state, arrived.lastDay, byDay);
  return baptized === state
    ? arrived
    : (stewardArrival(baptized, toDay, landscape, obstacles) ?? baptized);
}

/** Kronika drží jen posledních CHRONICLE_MAX_EVENTS událostí (mutuje stav). */
function trimChronicle(state: VillageState): void {
  const excess = state.chronicle.length - CHRONICLE_MAX_EVENTS;
  if (excess > 0) state.chronicle.splice(0, excess);
}

/**
 * Jeden den vsi v pevném pořadí kroků (mutuje stav). Drahé kroky (měsíční kontrola cest, přepočet
 * tras a chůze) se zastavují (`yield` bez hodnoty), aby volající mohl dát přestávku – pořadí kroků
 * ani výsledek tím nezávisí.
 */
function* simulateDaySteps(
  state: VillageState,
  day: number,
  obstacles: ObstacleLayer | null,
  landscape: Landscape | null,
  morningDeaths: readonly ChronicleEvent[] = [],
  mapSteps = true,
): Generator<void, void, void> {
  const date = dateOfDayIndex(day);
  morningDay(state, day, landscape, obstacles, mapSteps);
  // nové stavby dne – jámy pod nimi se vyprázdní (production-chains.md – Obilné jámy): stavby vsi
  // vznikají jen s novým id z `nextId`, viz kontrola níž
  const idsBefore = state.nextId;
  yield* routesDaySteps(state, day, date, landscape, obstacles, mapSteps);
  // pokrytí výrobky řemeslníků ze včerejších zásob – meze produktivity celého dne (crafts.md)
  const coverage = craftCoverage(state, day);
  // orba letošního plánu při témže pokrytí jako dnešní kapacita spřežení – nástroje získané během
  // sezóny vesničané použijí hned (oxen.md – Účinek na práci, Nástroje během sezóny); před díly na
  // řadě a prací dne
  seasonPloughAtTools(state.season, coverage.tools);
  storesAndHerdsDay(state, day, coverage, landscape, obstacles, mapSteps);
  yield;
  const waiting = seasonPlanDay(state, day, date, coverage, landscape, obstacles, mapSteps);
  yield;
  const { toil, lordField, disasterEvents } = workDayStep(
    state,
    day,
    coverage,
    landscape,
    obstacles,
    waiting,
    mapSteps,
  );
  yield;
  afterWorkDay(state, day, landscape, obstacles, mapSteps);
  yield;
  remnantsDay(state, day, landscape, idsBefore, mapSteps);
  const eaten = marriagesAndMealDay(state, day, coverage);
  yield;
  const huntEvents = lordEveningDay(state, day, lordField);
  const dayResult = { toil, eaten, huntEvents, disasterEvents, morningDeaths };
  // vymřelá ves se dál nesimuluje (ani sklizeň dne)
  if (!peopleDay(state, day, landscape, obstacles, dayResult)) return;
  harvestAndUpkeepDay(state, day, date, landscape, obstacles, mapSteps);
}

/** Ráno dne: výcvik rodiny vojvody, roční přepočet zvěře, počasí kraje, sarančata, ochrana dílů, teplé sady a psi. */
function morningDay(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
  mapSteps: boolean,
): void {
  // vojvodova rodina (lord.md): cvičí, nebo pracuje – rozhodnout jednou na začátku dne, ať ho
  // stejně vidí pasení, výběr dílů, nákupy i `work()` (i v den přechodu)
  updateLordTraining(state, day);
  // zvěř: 1. 5. roční přepočet podle krajiny a stropů (wildlife.md – Roční přepočet)
  if (mapSteps) wildlifeYearDay(state, day, landscape);
  // počasí kraje: v den, kdy se ukáže zlá zima nebo neobvyklé léto, zápis do kroniky
  // (disasters.md – Léto, Zima, „Kdy je vidět“)
  if (mapSteps) state.chronicle.push(...weatherDay(state, day));
  // sarančata (disasters.md – Sarančata): sednutí roje na mapu a za 2 dny škody na nesklizené
  // úrodě, loukách, ovoci a hroznech – ráno, ať dnešní žeň, seč i sklizeň už vidí, co zbylo
  if (mapSteps) state.chronicle.push(...locustsDay(state, day));
  // 1. 4.: ochrana dílů před počasím ze zeleně a vlhkosti (disasters.md – Ochrana dílu)
  if (mapSteps) partProtectionDay(state, day, landscape, obstacles);
  // psi dvorce 1. 5.: úbytek a štěňata (wildlife.md – Psi)
  dogsYear(state, day);
  // 1. 1.: ves poznala novinku – zápis do kroniky (discoveries.md – Rozhraní)
  discoveriesDay(state, day);
}

/** Cesty a vzdálenosti chůze: měsíční kontrola cest, cesty přes pole, brány v opevnění a přepočet tras (se zastávkami). */
function* routesDaySteps(
  state: VillageState,
  day: number,
  date: ReturnType<typeof dateOfDayIndex>,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
  mapSteps: boolean,
): Generator<void, void, void> {
  // vzdálenosti chůze dílů po pěšinách – jen když se změnilo rozložení vsi (paths.md); bez
  // krajiny (kalibrace, testy) zůstávají přímé vzdálenosti
  // měsíční kontrola cest (building-paths.md – Pravidla 2 a 3): 1. dne v měsíci stav cest
  // z držení, zánik kusů a křižovatky – z chůze cesty nevznikají
  if (mapSteps && landscape && date.day === 1) yield* roadsMonthSteps(state, day, landscape);
  yield;
  // pevné cesty ubírají polím plochu (roads.md a fields.md – Cesta přes pole) – jen když se od
  // včerejška změnily cesty nebo čtverce polí
  if (mapSteps && landscape) roadFieldsDay(state, day, landscape);
  // cesta přes stojící opevnění dostane bránu (fortifications.md – Brány) – před přepočtem tras
  if (mapSteps && landscape) gateRoadCrossings(state, landscape);
  if (landscape) yield* refreshWalkDistancesSteps(state, day, landscape, obstacles);
  yield;
}

/** Zásoby a stáda: hnijící klády, kazící se snopy, ruce pro výmlat, dosloužilé vozy, sady, zarůstání a hospodářství. */
function storesAndHerdsDay(
  state: VillageState,
  day: number,
  coverage: ReturnType<typeof craftCoverage>,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
  mapSteps: boolean,
): void {
  if (mapSteps) rotLogs(state);
  // snopy, které dnes nikdo nemlátí, se kazí (production-chains.md – Humno); ruce pro výmlat dne
  // – podle nich výhled výmlatu do konce okna (`sheavesOutlook`)
  spoilSheaves(state, day);
  state.threshHands = harvestLaborPerDay(state, day, coverage);
  // vozy, které dosloužily – tesař vyrobí nové (wagons.md – Vůz)
  state.chronicle.push(...retireCarts(state, day));
  // čluny, které dosloužily, a rok člunů – uzavře se s rokem vozů 1. 11. (boats.md – Zbytek podle
  // vozů)
  state.chronicle.push(...retireBoats(state, day));
  if (isOn(dateOfDayIndex(day), SLAUGHTER_DAY)) closeBoatYear(state, day);
  // sady: shnilá jablka, konec péče a stárnutí (1. 3.), začátek a konec sklizně a péče, obnova
  // starých čtverců v oknech výsadby (stavba ze společné práce – dostane práci už dnes); sklizeň
  // jen tolik jablek, kolik ves od dneška do zkažení sní (cíl ovoce – orchard.md, Práce)
  for (const event of orchardSeasonDay(state, day, coverage.pottery, (s) =>
    fruitEatenUntilRotKg(s, day),
  )) {
    // zásoba jablek po sklizni (kronika – Martin 17. 11. 2026)
    if (event.kind === 'apple-harvest') {
      const outlook = stockLastsDays(state, day, 'apples', coverage.pottery);
      event.stock = {
        kg: Math.round(outlook.kg),
        days: outlook.days,
        people: state.people.length,
      };
    }
    state.chronicle.push(event);
  }
  // vinice: péče (1. 3.–31. 8.), vinobraní (1. 9.–31. 10.) a jeho konec (wine.md – Práce a úroda)
  state.chronicle.push(...vineyardSeasonDay(state, day));
  // zarůstání přílohu (1. 11., před porážkou – stáda jsou ještě letní): díly, které se nespásly
  // ani neposekly, zarůstají, les z pole vypadne (fields.md – Zarůstání)
  if (mapSteps) state.chronicle.push(...overgrowthDay(state, day, obstacles ?? landscape));
  // stáda, seno a ohrady: mláďata, seč, porážka, vejce, zimní krmení, spřežení (diet.md, oxen.md);
  // při dobytčím moru drží ves ohrady na seně – jednou za den, před krmením i nákazou
  // (disasters.md – Dobytčí mor)
  const keptPens = keptCattlePens(state, day);
  state.chronicle.push(...husbandryDay(state, day, coverage.tools, landscape, obstacles, keptPens));
  // dobytčí mor: příchod vlny, nákaza ohrad z pastvy a od sousedů, úhyn, konec
  if (mapSteps) state.chronicle.push(...cattlePlagueDay(state, day, keptPens));
  // zboží vsi: med a vosk z klátů (hides-honey.md)
  waresDay(state, day, landscape);
}

/** Plán dne: posvátné duby, paměť hladu, obrácení, nový hospodářský rok a díly na řadě. Vrací díly, které čekají. */
function seasonPlanDay(
  state: VillageState,
  day: number,
  date: ReturnType<typeof dateOfDayIndex>,
  coverage: ReturnType<typeof craftCoverage>,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
  mapSteps: boolean,
): ReturnType<typeof seasonDay> {
  // ušetřené posvátné duby stářím usychají a souše padají – den plyne z dubu (happiness.md)
  if (mapSteps) {
    state.chronicle.push(...sacredOakEvents(villageSacredOaks(state), obstacles, day));
  }
  // 1. 9. nový hospodářský rok a postup dílů, každý den díly na řadě a konce oken setí (fields.md –
  // Osevní postup po dílech); podíl dne rodiny ve žních (lord.md – Kdy jde rodina na pole)
  // paměť hladu: po krutém roce drží ves 10 let vyšší pojistku – před novým hospodářským rokem
  // (disasters.md – Dopady, Zásoby a pojistka)
  famineMemoryDay(state, day);
  // 1. 1.: dospělí pohané se v pokřtěném rodě obracejí (christianity.md – Obrácení)
  state.chronicle.push(...conversionDay(state, day));
  if (isOn(date, PLANNING_DAY)) startSeason(state, day, coverage, landscape);
  const waiting = seasonDay(state, day, coverage);
  return waiting;
}

/**
 * Práce dne: pomoc rodiny, škody zvěře, místní pohromy, rezerva osiva a `work()`; osivo za
 * nestihnuté setí zpět.
 */
function workDayStep(
  state: VillageState,
  day: number,
  coverage: ReturnType<typeof craftCoverage>,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
  waiting: ReturnType<typeof seasonDay>,
  mapSteps: boolean,
): {
  toil: boolean;
  lordField: ReturnType<typeof work>['lordField'];
  disasterEvents: ReturnType<typeof localDisastersDay>;
} {
  lordHelpDay(state, day, coverage, landscape);
  // zvěř: 1. 6. ohrožené díly polí podle vzdálenosti od lesa (wildlife.md – Škody)
  if (mapSteps) damageWindowStart(state, day, landscape);
  // místní pohromy (disasters.md – Místní pohromy – jedna ves): smršť, kroupy, povodeň, požár –
  // po plánu dne, před rezervou osiva a prací; při požáru dnes dospělí hasí (`villagersToday`,
  // `work()`)
  const disasterEvents = mapSteps ? localDisastersDay(state, day, landscape, obstacles) : [];
  state.chronicle.push(...disasterEvents);
  // rezerva osiva – 1. 6. je nezaseté osivo obyčejné zrno, 1. 9. a 1. 3. kronika, kolik osiva
  // chybí (fields.md – Osivo pro ves bez zásob); po plánu dne, před prací
  state.chronicle.push(...seedReserveDay(state, day));
  // vesničané na trhu (markets.md – Pravidla 9, Rozhodnutí plánu 3, bod 7) – jen ves s okolím:
  // hotové zakázky, 15. 11. výrobky a vůz, 1. 9. a 1. 3. osivo, kdykoli hřivny na kování vozu
  villagerTripsDay(state, day, coverage);
  const { toil, lordField } = work(
    state,
    day,
    obstacles,
    coverage,
    landscape,
    new Set(waiting.map((j) => j.crop)),
  );
  // osivo za nestihnutou část dne zpět do jídla (fields.md – Osivo bez cíle osevu)
  settleSowingSeed(state, day);
  // kovář souseda (markets.md – Rozhodnutí plánu 3, bod 9) – po kování dne (`finishShoeing` ve
  // `work()`): koně po termínu bez vlastního kováře → dotaz `smith-ask`; jen ves s okolím
  askSmithDay(state, day);
  return { toil, lordField, disasterEvents };
}

/** Po práci: hotové zakázky, opotřebení, škody zvěře, stezky a cesty, výpravy a nákupy, kování vozů, dokončené stavby, místa s cestou, přestavby a den správce. */
function afterWorkDay(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
  mapSteps: boolean,
): void {
  // hotové zakázky z dnešní výroby – před opotřebením, které zásobu nad potřebou ubírá (markets.md
  // – Rozhodnutí plánu 3, bod 6); ves bez zakázek nic
  fillOrders(state, day);
  // nástroje a nádoby v užívání se opotřebí (crafts.md – Účinek)
  wearCraftStocks(state, day);
  // škody zvěře na polích po práci dne – nesklizené díly (wildlife.md – Škody)
  settlePatrol(state, day);
  if (mapSteps) wildlifeDamageDay(state, day);
  // zemské stezky – dostavěné úseky od vsi ven hned vylepšené, vrácené výpravy (trade.md)
  trailsDay(state);
  // vozové cesty – hotové úseky od vsi ven jsou hned pevnou cestou (roads.md – Vozová cesta)
  wagonRoadsDay(state, day, landscape, obstacles);
  // průsek lesem – úseky, na které vylepšení cesty došlo (roads.md – Průsek lesem)
  roadSwathDay(state, day, obstacles, landscape, swathRoadsInWork(state));
  state.chronicle.push(...finishExpeditions(state, day));
  state.chronicle.push(...finishPurchases(state, day));
  // kování vozů (wagons.md – Kování vozů): vůz s hotovou dřevěnou prací vezme kování z hřiven vsi;
  // kdo se vrátil z cesty uložené ve starší vsi, vůz dokončí
  state.chronicle.push(...cartIronDay(state, day));
  // cesta ke stavbě s prvním dnem práce – před dokončením, ať ji má i stavba hotová za den
  // (building-paths.md – Pravidlo 1)
  siteRoadsDay(state, day, landscape, obstacles);
  // cesta k okraji vzdáleného pole, sadu a vinice prvním dnem zakládání – před dokončením, ať ji má
  // i pole založené za den (building-paths.md – Rozhodnutí Martina, 5. 12. 2026)
  fieldRoadsDay(state, day, landscape, obstacles);
  finishConstructions(state, day, landscape ?? undefined);
  // místo pro vodu, lesní místo, rudiště a hliniště s cestou – po dokončení staveb, ať je ves má
  // hned s první stojící stavbou a rudiště prvním dnem kopání (building-paths.md – Rozhodnutí
  // Martina, 5. 12. 2026)
  if (mapSteps) placesDay(state, day, landscape, obstacles);
  // dvorec vojvody – role nepřeskakuje: po zániku dvorce je ves bez dvorce (`manorId: null`), starší
  // ves bez údaje dvorec dostane (trade.md; manor.md – Jeden dvorec, pevná budova)
  keepManor(state);
  decideRebuilds(state, day, obstacles, landscape);
  // přestavba dožilých úseků opevnění a obnova valu – hned za přestavbami obydlí (fortifications.md –
  // Životnost a oprava); stavba dostane práci až další den
  decideFortRebuilds(state, day, landscape, obstacles);
  // mistři a kněží, kterým vypršela cesta (stone-masonry.md – Příchod) – před osídlením prázdných obydlí
  lodgeArrivalsDay(state, day);
  // kněz do dostavěného kostela hned, po smrti nový za 60 dní (churches.md – Co kostel dává)
  priestDay(state, day);
  occupyEmptyDwellings(state, day);
  // den správce (steward.md – Rozhodovací pořadí v den správce): jen zapnutý správce s krajinou
  // a vrstvou překážek, každý `STEWARD.everyDays`. den – nové stavby dostanou id z `nextId` před
  // kontrolou obilných jam níž a zbytky jam pod nimi zmizí v `updateRuins`
  // kroky 1 a 2 – jména synů, 31. 8. odchod syna do schránky (steward-son.ts)
  stewardSonDay(state, day, landscape, obstacles);
  stewardDay(state, day, landscape, obstacles);
  // ves NPC rodu (`nobles`) – huť, lom a kostel v den správce (churches.md – Stavba, NPC rod);
  // ves hráče přeskočí bez losu
  npcMasonryDay(state, day, landscape, obstacles);
}

/**
 * Zbytky jam, rudišť, milířů a zemnic uhlířů; obilné jámy pod dnešními novými stavbami
 * (`idsBefore`).
 */
function remnantsDay(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  idsBefore: number,
  mapSteps: boolean,
): void {
  if (mapSteps) {
    // zbytky jam po zaniklých obydlích zarůstají, pod novou stavbou zmizí (ruins.ts)
    updateRuins(state, day, landscape);
    updateOrePits(state, day);
    updateKilnRemnants(state, day);
    // opuštěné zemnice uhlířů u milířů chátrají a zmizí (workshops.md – Uhlíř – zemnice u milíře)
    updateCampRemnants(state, day);
  }
  // obilné jámy pod stavbou, kterou ves dnes začala, zmizí – vesničané zrno přendají
  // (production-chains.md – Obilné jámy). Podmínka: každá stavba, kterou ves založí sama, dostane
  // id z `nextId` a všechny kroky, které je zakládají, běží před touto kontrolou – obnova sadu
  // (`orchardSeasonDay`), rádla při výcviku (`husbandryDay`), práce dne (`work()` – milíře
  // `startKiln`, místo nové jámy), dokončení staveb (`finishConstructions`) a přestavby
  // (`decideRebuilds` – i na novém pozemku). Stavby hráče a zemní práce vozové cesty kontroluje akce
  // (`withoutBuiltOverGrainPits` v updateVillage). Co bere id až po kontrole (porody, sňatky,
  // hlavní manželky), nic nestaví. Nový krok, který staví bez nového id nebo po
  // kontrole, musí kontrolu spustit sám.
  if (state.nextId !== idsBefore) moveGrainFromCoveredPits(state, day, landscape);
}

/** Sňatky, jídlo uprchlíků a jídlo dne (`eat`). */
function marriagesAndMealDay(
  state: VillageState,
  day: number,
  coverage: ReturnType<typeof craftCoverage>,
): ReturnType<typeof eat> {
  // sňatky mezi domy – svobodní ve dvou domech se vezmou (population.md – Sňatky mezi domy); muž
  // bez hlavní manželky, který nějakou manželku má (osadníci výpravy), se před nimi nežení
  // (lord.md – Nová hlavní manželka); svatby čekají, dokud výhled zásob k příští sklizni nemá
  // pojistku (kinship.md – Sňatky čekají na zásoby; Martin 27. 10. 2026) – naplnění se spočítá
  // jednou za den, jen když je svatba na řadě; v hájení ne (hladem v něm nikdo nezemře, ves má
  // růst – population.md, Hájení)
  let fill: number | undefined;
  const lucky = inLuckyYears(state.foundedDay, day);
  const storesFill = (): number =>
    (fill ??= lucky ? 1 : bufferFill(fieldStoresOutlook(state, day, coverage)));
  state.chronicle.push(...ensureMainWives(state, day));
  state.chronicle.push(...arrangeMarriages(state, day, storesFill));
  // sňatky se skutečnými sousedy (markets.md – Rozhodnutí plánu 3, body 11 a 12) – jen ves
  // s okolím: kdo ve vsi nemá s kým (ani dnes), se zeptá sousední vsi (`kin-ask`, proud 'kin:')
  askKinDay(state, day, storesFill);
  // uprchlíci jedí napřed své – v lese z ukrytého, v hradišti ze zásob pobytu (war.md – Varování,
  // poslové a útěk do hradiště); bez útěku a hostů uprchlíků nic
  if (state.refuge?.hidden !== undefined || state.refugeStays !== undefined) {
    refugeFoodDay(state, day);
  }
  return eat(state, day, coverage);
}

/** Večer rodiny vojvody: hlášení porážky, lov správce, lov z hlídky a výcvik. Vrací události lovu správce. */
function lordEveningDay(
  state: VillageState,
  day: number,
  lordField: ReturnType<typeof work>['lordField'],
): ReturnType<typeof npcHuntDay> {
  // letní a nouzová porážka běží až v `eat()`, po `work()` – doplnit hlášení kusů do dnešního rozvrhu práce
  // (jen hlášení pro scénu, simulaci to nemění)
  const slaughteredToday = state.livestock?.slaughtered;
  if (state.labor?.day === day && slaughteredToday?.day === day) {
    state.labor.slaughterHeads = { ...slaughteredToday.heads };
  }
  // lov správce bez scény (hunting.md – Pravidla 8): v den lovu po práci (honci a lovci chyběli
  // v práci dne – `allocateDay`) souboj se zvěří na louce a výsledek hned ve vsi – úlovek, výcvik,
  // rány a smrt lovců; před výcvikem dne (padlý ani raněný už necvičí)
  const huntEvents = npcHuntDay(state, day);
  state.chronicle.push(...huntEvents);
  // úlovek prasat z jezdecké hlídky polí (červen–říjen; wildlife.md – Obrana polí)
  patrolHuntDay(state, day);
  // vojvodova rodina (lord.md): výcvik dne – kdo necvičil (na poli ve žních), zapomíná –
  // a koně pod jezdci (horses.md – Výcvik koně a jezdec) – po péči (`work()`) a obilí (`eat()`)
  state.chronicle.push(...trainLordDay(state, day, lordField));
  return huntEvents;
}

/** Lidé na konci dne: hlad, úmrtí, nástupnictví a štěstí. Vrací, jestli ves žije (vymřelá se dál nesimuluje). */
function peopleDay(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
  dayResult: {
    toil: boolean;
    eaten: ReturnType<typeof eat>;
    huntEvents: ReturnType<typeof npcHuntDay>;
    disasterEvents: ReturnType<typeof localDisastersDay>;
    morningDeaths: readonly ChronicleEvent[];
  },
): boolean {
  const { toil, eaten, huntEvents, disasterEvents, morningDeaths } = dayResult;
  const { satiation, energy, diet, groups } = eaten;
  // nahromaděný hlad se počítá z dnešní energie (hladem se umírá z energie, ne z pestrosti –
  // diet.md) – úmrtí dne podle něj (population.md); v hájení zůstává pod prahem, aby po něm lidé
  // umírali postupně
  // skupiny přednosti v hladu (population.md – Přednost v hladu) mají hlad každá zvlášť; jí-li se
  // dosyta a všechny mají stejný hlad, vede se jediný hlad vsi jako dřív
  const lucky = inLuckyYears(state.foundedDay, day);
  let hunger: HungerDay | undefined;
  if (groups) {
    const starvation = advanceGroupStarvation(state, groups.energy, groups.counts, lucky);
    hunger = { groupOf: groups.groupOf, energy: groups.energy, starvation };
  } else {
    state.starvationDays = nextStarvationDays(state.starvationDays ?? 0, energy, lucky);
  }
  const events = populationDay(state, day, satiation, energy, hunger);
  state.chronicle.push(...events);
  // kdo zahynul na lovu správce nebo při pohromě, ves oplakává jako každé úmrtí (štěstí), i když
  // zápis dělá lov či pohroma
  const happinessEvents = [
    ...events,
    ...huntEvents.filter((e) => e.kind === 'death'),
    ...disasterEvents.filter((e) => e.kind === 'death'),
    ...morningDeaths,
  ];
  // nová hlavní manželka a nástupnictví (lord.md – Rod vojvody); ves bez rodu nic
  state.chronicle.push(...dynastyDay(state, day));
  // štěstí na konci dne – hlad, úmrtí, přeplněnost, dřina, zásoby, maso, ovoce a med po lidech
  // a posvátná místa (happiness.md, diet.md – Spokojenost ze stravy)
  updateHappiness(state, day, {
    satiation,
    events: happinessEvents,
    toil,
    diet,
    obstacles,
  });
  if (state.people.length === 0) {
    // zemřel poslední člověk – ves vymřela, dál se nesimuluje (ani sklizeň dne)
    endVillage(state, 'extinctDay', day);
    state.chronicle.push({ day, kind: 'village-extinct' });
    return false;
  }
  // mistři huti – odchod při hladu a neštěstí, noví mistři (stone-masonry.md); ves bez huti nic
  lodgeLifeDay(state, groups ? (groups.energy[1] ?? energy) : energy, day);
  return true;
}

/** Sklizně po jídle, konec výmlatu, roční kontrola cest, opuštěné stavby a trvalé stavy z upozornění. */
function harvestAndUpkeepDay(
  state: VillageState,
  day: number,
  date: ReturnType<typeof dateOfDayIndex>,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
  mapSteps: boolean,
): void {
  // Sklizeň a ztráta nevymláceného až po jídle (Ruling 13) – 31. 8. se jí ještě z loňských
  // zásob, jak počítá daysUntilHarvest (31. 8. → 1 den); ozim stejně 31. 7. (co červenec
  // nedosklidil, 31. 8. s jaří – fields.md, Žně i v srpnu); jař, kterou srpen nedosklidil, v září,
  // až je dožatá, nejpozději 30. 9. (fields.md – Žeň jaře i v září); s jaří končí sezóna škod zvěře
  const pottery = (): number => craftCoverage(state, day).pottery;
  if (isOn(date, WINTER_HARVEST_DAY)) harvestWinter(state, day, landscape, pottery());
  if (isOn(date, HARVEST_DAY)) harvest(state, day, pottery());
  if (date.month === LATE_HARVEST_DAY.month) {
    harvestLateSpring(state, day, isOn(date, LATE_HARVEST_DAY), pottery());
  }
  if (isOn(date, THRESH_END_DAY)) endThreshing(state);
  // pevné cesty (roads.md): práce dne do ročního součtu, 1. 11. roční kontrola cest a stromů
  // (krok mapy – druhá ves na sdílené mapě ho přeskočí)
  if (mapSteps) {
    const visits = roadsDay(state, day, landscape, obstacles);
    // opuštěné stavby (abandonment.md): 1. 11. podle provozu roční sítě začnou nebo přestanou
    // chátrat, každý den spadnou ty, jejichž stav došel na nulu
    if (visits) abandonmentCheck(state, day, visits);
    state.chronicle.push(...abandonmentDay(state, day, landscape));
  }
  // trvalé stavy z upozornění – začátek a konec do kroniky (absence.md)
  state.chronicle.push(...noticeStatesDay(state, day));
}
