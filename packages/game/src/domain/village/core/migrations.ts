import { dateOfDayIndex } from '../../calendar';
import { hasOakForest, type Landscape, type ObstacleLayer } from '../../landscape';
import { withArmsCaps } from '../people/arms-caps';
import { withArcheryBows } from '../people/archers';
import { withAwaitingLord } from '../people/appoint-lord';
import { withoutTrampledParts } from '../crafts/cart-jobs';
import { withoutSameMapVillages } from '../crafts/cart-iron';
import { needsFourWheelReach, withFourWheelReach } from '../crafts/carts';
import { withCattleKinds } from '../trade/cattle-trade';
import { withCoinRate } from '../trade/coin-rate';
import { cloneState } from './clone';
import { withCraftSkill } from '../crafts/craft-skill';
import { withoutButtonClosure } from '../disasters/village-closed';
import { withDynasty } from '../people/dynasty';
import { withoutFieldLegumes } from '../fields/field-legumes';
import { withMergedFields } from '../fields/fields';
import { withForestClearing } from '../forest/forest-clearing-migration';
import { needsFortPoints, withFortPoints } from '../fortification/convert';
import { withoutOrphanGates } from '../fortification/state/fortifications';
import { needsQuarryMove, withQuarriesBesideRocks } from '../fortification/state/quarry-move';
import { withoutGardenFlax } from '../fields/garden';
import { withGrainPits } from '../fields/grain-pit-site';
import { withHorsePenStock } from '../livestock/horse-stock';
import { withToolEquipment } from '../crafts/iron';
import { craftCoverage } from '../crafts/crafts';
import { withKinship } from '../people/kinship';
import { withRoadLogPiles } from '../forest/log-piles-migration';
import { withoutSowingHelp } from '../people/lord';
import { villageManorId, withManor, withManorBuilding } from '../people/manor';
import { withoutSurplusCrops } from '../fields/merge-surplus';
import { withObstacleClearing } from './obstacles';
import { withOxen } from '../livestock/oxen';
import { withRoadCondition } from '../paths/road-condition';
import { withPlannedLining } from '../paths/road-lining';
import { withMergedRoads } from '../paths/roads-form';
import { withoutPointRoads } from '../paths/roads-overgrow';
import { withBuildingPaths, withStructureRoads } from '../paths/site-roads';
import { withVillagePlaces } from '../paths/village-places';
import { withFieldRoads } from '../paths/field-roads';
import { withoutStoredRoutes, withoutWalkStages } from '../paths/village';
import { withVisitsSeed } from '../paths/visits';
import { withPenGrace, withPenSpecies } from '../livestock/pens';
import { withForestDistances, withLivestockLand } from '../placement/placement-squares';
import { withPlots } from '../buildings/plots';
import { withBridgedRoads } from '../roads/road-upgrades';
import { withRoadSwaths } from '../roads/road-swath';
import { withSowingRotation, withoutRotationNext } from '../fields/rotation';
import { withCharredRuins } from '../buildings/ruins';
import { withChurchQuarryDistance } from '../buildings/church-build';
import { withSeedForgiven, withoutSeedTarget } from '../fields/seed';
import { withDwellingShapes } from '../buildings/shape-migration';
import { withSteward } from '../steward/steward-state';
import { convertSheafWorkByKg, needsSheafWorkByKg, withThreshingGrace } from '../fields/threshing';
import { withIronBarsTrade, withoutForeignGoods } from '../trade/trade';
import { withoutFictionalNeighbours } from '../trade/legacy-neighbours';
import type { ContagionMap, MerchantStop, VillageState } from '../types';
import { withWeatherSeed } from '../disasters/weather';
import { withWildlife } from '../wildlife/wildlife';
import { partsByIdOf } from './parts-by-id';
import { needsPloughRate, setPloughRate, withSeason } from './year-plan';
import { withPeopleNames } from '../people/people-names';
import type { DiscoveryYears } from '../../world/discoveries';
import { tidingsFromDiscoveries, withDiscoveries } from './discoveries';
import { withPlagueNewsTidings } from '../disasters/plague-news';

// Převody starších vsí (village-core.md – Převody starších vsí): jeden seřazený seznam, který
// volá načtení vsi (`updateVillage`) i dopočet (`advanceVillage`) – každý převod jednou, vždy ve
// stejném pořadí. Převod je jednorázový a idempotentní (ves, které nic nechybí, vrací týž objekt)
// a vstupní stav nemění. Nový převod patří na konec seznamu (pravidlo v village-core.md).

/**
 * Načtení vsi (`updateVillage`): den, do kterého se ves dopočítá, seed počasí a zastávky stezek mapy
 * a krajina.
 */
export interface VillageLoadContext {
  readonly today: number;
  readonly weatherSeed: number | null;
  /** Zastávky dálkových stezek mapy (`VillageRepository.merchantStopsOf`); chybí nebo null = neznámé. */
  readonly merchantStops?: readonly MerchantStop[] | null;
  /**
   * Co úložiště ví o novinkách sídla (`VillageRepository.discoveriesOf`): roky ciziny odříznutého
   * nováčka, `'in-world'` – ves stojí ve světě a zná novinky jen ze zpráv; chybí nebo null = neznámé.
   */
  readonly discoveries?: DiscoveryYears | 'in-world' | null;
  /**
   * Den prvního kroku světa dálkových karavan (`VillageRepository.caravanStartDay`); chybí nebo null
   * = svět karavan ještě nejede (kupci dál podle jízdního řádu).
   */
  readonly caravanStartDay?: number | null;
  /**
   * Seed nákaz světa a políčko mapy vsi (`VillageRepository.contagionOf`); chybí nebo null =
   * neznámé (ves si nechá, co má).
   */
  readonly contagion?: ContagionMap | null;
  readonly landscape: Landscape;
  readonly obstacles: ObstacleLayer;
}

/**
 * Kontext převodů: vrstva překážek a krajina sídla (u dopočtu bez nich jen testy a měření); `load`
 * jen při načtení vsi – bez něj (dopočet) se převody `loadOnly` přeskočí.
 */
export interface VillageMigrationContext {
  readonly obstacles: ObstacleLayer | null;
  readonly landscape: Landscape | null;
  readonly load?: VillageLoadContext;
}

/**
 * Převod starší vsi: `id` (jméno, jedinečné), `since` (den zavedení, RRRR-MM-DD) a `run`. Převod
 * `loadOnly` běží jen při načtení vsi – dopočet ho přeskočí (proč: tabulka ve village-core.md).
 */
export type VillageMigration =
  | {
      readonly id: string;
      readonly since: string;
      readonly loadOnly?: false;
      readonly run: (state: VillageState, ctx: VillageMigrationContext) => VillageState;
    }
  | {
      readonly id: string;
      readonly since: string;
      readonly loadOnly: true;
      readonly run: (state: VillageState, ctx: VillageLoadContext) => VillageState;
    };

/**
 * Pořadí běhu = pořadí, ve kterém převody dosud skutečně běžely: nejdřív řetěz načtení vsi, pak
 * převody, které uměl jen dopočet (village-core.md – Převody starších vsí). Nový převod na konec.
 */
export const VILLAGE_MIGRATIONS: readonly VillageMigration[] = [
  // vsi rodu na téže mapě jsou zrušené (migration.md) – zbytky se zahodí
  { id: 'same-map-villages', since: '2026-11-02', loadOnly: true, run: withoutSameMapVillages },
  // kopie seedu počasí mapy (disasters.md – Kraj) – seed drží úložiště
  {
    id: 'weather-seed',
    since: '2026-10-27',
    loadOnly: true,
    run: (s, ctx) => withWeatherSeed(s, ctx.weatherSeed),
  },
  // roční plán → hospodářský rok a osevní postup po dílech (fields.md – bod 7)
  { id: 'season', since: '2026-10-25', run: withSeason },
  { id: 'sowing-rotation', since: '2026-10-25', run: withSowingRotation },
  // odstraněné překážky, vzdálenost k lesu, pozemky, varianty rozměrů domů (population.md),
  // sloučená pole, dobytek s pastvou (diet.md)
  {
    id: 'obstacle-clearing',
    since: '2026-10-17',
    loadOnly: true,
    run: (s, ctx) => withObstacleClearing(s, ctx.obstacles),
  },
  {
    id: 'forest-distances',
    since: '2026-10-17',
    loadOnly: true,
    run: (s, ctx) => withForestDistances(s, ctx.landscape),
  },
  {
    id: 'plots',
    since: '2026-10-18',
    loadOnly: true,
    run: (s, ctx) => withPlots(s, ctx.landscape, ctx.obstacles),
  },
  {
    id: 'dwelling-shapes',
    since: '2026-10-20',
    loadOnly: true,
    run: (s, ctx) => withDwellingShapes(s, ctx.landscape, ctx.obstacles),
  },
  { id: 'merged-fields', since: '2026-10-18', loadOnly: true, run: withMergedFields },
  {
    id: 'livestock-land',
    since: '2026-10-18',
    loadOnly: true,
    run: (s, ctx) => withLivestockLand(s, ctx.landscape),
  },
  // zvěř na stropu (wildlife.md) – i nová ves, zakládání ji nemá (domácí foundVillage je bez krajiny)
  { id: 'wildlife', since: '2026-10-26', run: (s, ctx) => withWildlife(s, ctx.landscape) },
  // spojené cesty a průsek lesem (roads.md – Průsek lesem)
  {
    id: 'merged-roads',
    since: '2026-10-18',
    loadOnly: true,
    run: (s, ctx) => withMergedRoads(s, ctx.landscape),
  },
  {
    id: 'road-swaths',
    since: '2026-10-19',
    loadOnly: true,
    run: (s, ctx) => withRoadSwaths(s, ctx.obstacles, ctx.landscape),
  },
  // pohlaví a manželé (kinship.md), rod vojvody (lord.md – Převod starších vsí)
  { id: 'kinship', since: '2026-10-18', run: (s) => withKinship(s) },
  { id: 'dynasty', since: '2026-10-24', run: withDynasty },
  // obchod: tři druhy dobytka, hřivny místo nástrojů, jen společné suroviny (trade.md,
  // production-chains.md – Kovář)
  { id: 'cattle-kinds', since: '2026-10-20', run: withCattleKinds },
  { id: 'tool-equipment', since: '2026-10-21', run: withToolEquipment },
  { id: 'iron-bars-trade', since: '2026-10-21', run: withIronBarsTrade },
  { id: 'foreign-goods', since: '2026-10-19', run: withoutForeignGoods },
  // ohrady podle druhu a roční odklad míst od dneška (oxen.md – Ohrady podle druhu); odklad
  // mlácení od dneška (production-chains.md – Starší vsi) – při dopočtu od dne po `lastDay`
  { id: 'pen-species', since: '2026-10-19', run: withPenSpecies },
  {
    id: 'pen-grace',
    since: '2026-10-19',
    loadOnly: true,
    run: (s, ctx) => withPenGrace(s, ctx.today),
  },
  {
    id: 'threshing-grace',
    since: '2026-10-20',
    run: (s, ctx) => withThreshingGrace(s, ctx.load?.today),
  },
  // ohořelé jámy (disasters.md – Požár), cesty a stálé trasy (paths.md – Stálé trasy; roads.md)
  { id: 'charred-ruins', since: '2026-10-31', loadOnly: true, run: withCharredRuins },
  { id: 'walk-stages', since: '2026-10-26', loadOnly: true, run: withoutWalkStages },
  { id: 'planned-lining', since: '2026-10-31', loadOnly: true, run: withPlannedLining },
  { id: 'trampled-parts', since: '2026-10-26', loadOnly: true, run: withoutTrampledParts },
  { id: 'bridged-roads', since: '2026-10-24', loadOnly: true, run: withBridgedRoads },
  // voli po kusech (oxen.md), koně ohrady (horses.md)
  { id: 'oxen', since: '2026-10-20', run: withOxen },
  { id: 'horse-pen-stock', since: '2026-10-26', run: withHorsePenStock },
  // dvorec vojvody (trade.md), provoz ke stavbám a stav cest (paths.md – Převod starých vsí),
  // obilné jámy (production-chains.md – Obilné jámy)
  { id: 'manor', since: '2026-10-18', loadOnly: true, run: withManor },
  { id: 'visits-seed', since: '2026-10-24', loadOnly: true, run: withVisitsSeed },
  { id: 'road-condition', since: '2026-10-24', loadOnly: true, run: withRoadCondition },
  {
    id: 'grain-pits',
    since: '2026-10-20',
    loadOnly: true,
    run: (s, ctx) => withGrainPits(s, ctx.landscape, ctx.obstacles),
  },
  // fáze klučení rozestavěných dílů v lese a hromada klád na dnešním místě (forest.md)
  {
    id: 'forest-clearing',
    since: '2026-10-26',
    run: (s, ctx) => withForestClearing(s, ctx.obstacles),
  },
  {
    id: 'road-log-piles',
    since: '2026-11-08',
    loadOnly: true,
    run: (s, ctx) => withRoadLogPiles(s, ctx.landscape),
  },
  // pole bez pevného sledu, odpuštěné osivo, díly nad potřebu jednou frontou, plán bez cíle
  // osevu, rodina bez pomoci s osevem, bez luštěnin na poli a lnu na zahrádce (fields.md, lord.md)
  { id: 'rotation-next', since: '2026-11-10', run: withoutRotationNext },
  { id: 'seed-forgiven', since: '2026-10-27', run: withSeedForgiven },
  { id: 'surplus-crops', since: '2026-11-09', run: withoutSurplusCrops },
  { id: 'seed-target', since: '2026-11-09', run: withoutSeedTarget },
  { id: 'sowing-help', since: '2026-11-09', run: withoutSowingHelp },
  { id: 'field-legumes', since: '2026-11-09', run: withoutFieldLegumes },
  { id: 'garden-flax', since: '2026-11-09', run: withoutGardenFlax },
  // strop dovedností (war.md – Síla; nová ves ho má od založení), čekání na vojvodu
  // (lord.md), praxe řemeslníků (crafts.md – Učení řemesla), správce (steward.md)
  { id: 'arms-caps', since: '2026-11-06', run: withArmsCaps },
  { id: 'awaiting-lord', since: '2026-11-05', run: withAwaitingLord },
  { id: 'craft-skill', since: '2026-10-20', run: withCraftSkill },
  { id: 'steward', since: '2026-10-30', run: withSteward },
  // dosahy čtyřkoláku po loukách (wagons.md) a opevnění z bodů (fortifications.md – Obvod z bodů)
  { id: 'four-wheel-reach', since: '2026-10-20', run: fourWheelReach },
  { id: 'fort-points', since: '2026-11-07', run: fortPoints },
  // lámání kostela s nošením v nůších (fortifications.md – Kámen, Nošení kamene a vůz)
  { id: 'church-quarry-carry', since: '2026-11-12', run: withChurchQuarryDistance },
  // brány bez hradby po zboření úseků zmizí s opevněním (fortifications.md – Zboření)
  { id: 'orphan-gates', since: '2026-11-14', run: withoutOrphanGates },
  // starší lom na výchozu se přesune na plochu u skal (fortifications.md – Lom jako plocha u skal)
  { id: 'quarry-area', since: '2026-11-15', run: quarryArea },
  // jména všech lidí (population.md – Jména) – muži rodu svá jména nemění
  { id: 'people-names', since: '2026-11-15', run: withPeopleNames },
  // práce výmlatu uložených snopů podle kg (production-chains.md – Humno, Práce výmlatu podle snopů)
  { id: 'sheaf-work-by-kg', since: '2026-11-18', run: sheafWorkByKg },
  // dvě zásoby uzeného – z porážky 1. 11. rovným dílem, ostatní hned (diet.md – Pořadí jídla)
  { id: 'smoked-meat-stocks', since: '2026-11-18', run: smokedMeatStocks },
  // konec kalendářního lovu a lovu navíc (hunting.md – Pravidla 1) – zůstane úlovek roku
  { id: 'calendar-hunt', since: '2026-11-22', run: withoutCalendarHunt },
  // konec smyšlených sousedů (markets.md – Pravidla 10) – zbytky roku sousedů zmizí, výpravy na
  // cestě doběhnou
  { id: 'fictional-neighbours', since: '2026-11-23', run: withoutFictionalNeighbours },
  // sazba orby letošního plánu (oxen.md – Účinek na práci, Nástroje během sezóny)
  { id: 'plough-rate', since: '2026-11-25', run: ploughRate },
  // zastávky dálkových stezek mapy (markets.md – Rozhodnutí plánu 4, bod 5) – zná je úložiště
  {
    id: 'merchant-stops',
    since: '2026-11-25',
    loadOnly: true,
    run: (s, ctx) => withMerchantStops(s, ctx.merchantStops ?? null),
  },
  // mince 90 kg obilí (gold.md – Mince 2,4 g zlata za 90 kg obilí, bod 3) – ceny v mincích, které si
  // trh vsi a zprávy o trzích pamatují, se jednou vydělí šesti; počty mincí zůstanou
  { id: 'coin-rate', since: '2026-11-27', run: withCoinRate },
  // lužní les a doubravy nivy (`hasOakForest`, premium-landscapes.md – Říční niva, Les) –
  // prasata vsi potřebují méně lesa (diet.md – prasata)
  { id: 'oak-forest', since: '2026-11-30', run: (s, ctx) => withOakForestLand(s, ctx.landscape) },
  // novinky se šíří po mapách (discoveries.md – Převod uložených vsí) – roky zná úložiště; ves
  // uložená dřív si ponechá novinky, jejichž pevný rok už prožila. Od zpráv (news.md) roky dostane
  // jen odříznutý nováček – ves ve světě převede `tidings-from-discoveries`
  {
    id: 'discoveries',
    since: '2026-12-04',
    loadOnly: true,
    run: (s, ctx) =>
      ctx.discoveries === 'in-world' ? s : withDiscoveries(s, ctx.discoveries ?? null),
  },
  // kupci jen z dálkových karavan (plán mostů – Rozhodnutí plánu 11 a 23) – den prvního kroku světa
  // karavan zná úložiště
  {
    id: 'merchant-caravans',
    since: '2026-12-04',
    loadOnly: true,
    run: (s, ctx) => withMerchantCaravans(s, ctx.caravanStartDay ?? null),
  },
  // kopie seedu nákaz a políčka mapy (plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 2) – seed
  // světa zná jen úložiště; ves bez něj nákazy nemá
  {
    id: 'contagion',
    since: '2026-12-04',
    loadOnly: true,
    run: (s, ctx) => withContagion(s, ctx.contagion ?? null),
  },
  // tlačítko Zavřít ves zaniklo – ves zavírají hlídky (patrols.md – Rozhodnutí plánu 10; plán
  // 2026-12-05-patrols – Úloha 6): ves zavřená vojvodou bez hlídek se otevře
  { id: 'button-closure', since: '2026-12-05', run: withoutButtonClosure },
  // cesty ke stavbám (building-paths.md – Pravidlo 5; plán 2026-12-05-building-paths – Úloha 5):
  // vyšlapanost pryč, cesty u vchodů dostanou klíč stavby, rozestavěné stavby cestu nedostanou
  {
    id: 'building-paths',
    since: '2026-12-05',
    loadOnly: true,
    run: (s, ctx) => withBuildingPaths(s, ctx.landscape),
  },
  // místa bez stavění s cestou (building-paths.md – Rozhodnutí Martina, 5. 12. 2026; plán
  // 2026-12-05-building-paths – Úloha 9): místo pro vodu a lesní místo na konci cesty k vodě
  // a lesu, cesty k rudišti a hliništi dostanou klíč místa – převod cestu nedostaví
  {
    id: 'village-places',
    since: '2026-12-05',
    loadOnly: true,
    run: (s, ctx) => withVillagePlaces(s, ctx.landscape, ctx.obstacles),
  },
  // cesty k okraji vzdálených polí, sadů a vinic (building-paths.md – Rozhodnutí Martina, 5. 12.
  // 2026; plán 2026-12-05-building-paths – Úloha 10): celky s prací dostanou `roadDone`, cesta
  // k vzdálenému celku jeho klíč – převod cestu nedostaví
  {
    id: 'field-roads',
    since: '2026-12-05',
    loadOnly: true,
    run: (s, ctx) => withFieldRoads(s, ctx.landscape, ctx.obstacles),
  },
  // cesty ke kostelu, molu, lomu a mostu (building-paths.md – Rozhodnutí Martina, 5. 12. 2026
  // podle doporučení; plán 2026-12-05-building-paths – Úloha 15): cesty u vchodu dostanou klíč
  // stavby, stavby s prací cestu nedostanou – převod cestu nedostaví
  { id: 'structure-roads', since: '2026-12-06', loadOnly: true, run: withStructureRoads },
  // trasy domácností pryč (building-paths.md – pravidlo 7; plán 2026-12-05-building-paths –
  // Úloha 13): návštěvy staveb z uložených tras, trasy a starý otisk vzdáleností se smažou
  { id: 'walk-network', since: '2026-12-06', run: withoutStoredRoutes },
  // novinky jen s lidmi (news.md – Objevy z ciziny, bod 6; plán zpráv – Úloha 3): ves ve světě zná,
  // co už prožila, jako zprávy – roky mapy a budoucí novinky zmizí; odříznutý nováček až po umístění
  {
    id: 'tidings-from-discoveries',
    since: '2026-12-08',
    loadOnly: true,
    run: (s, ctx) => (ctx.discoveries === 'in-world' ? tidingsFromDiscoveries(s) : s),
  },
  // úseky cest z jediného bodu pryč (building-paths.md – Doplnění – oprava 8. 12. 2026): nemají
  // délku a zarůstání je přeskakuje, takže by ve stavu zůstaly navždy
  { id: 'point-roads', since: '2026-12-08', run: withoutPointRoads },
  // starší zajatci (z tažení, bez výpravy) bydlí ve dvorci a zabírají v něm místo (groups.md –
  // Zajetí, les a dobytek – rozhodnutí plánu 11; plán 2026-12-08-captives-forest-herds – Úloha 7)
  { id: 'prisoner-dwelling', since: '2026-12-09', run: withPrisonerDwellings },
  // postoj vsi zrušen – ves řídí hráč, za nepřítomného správce (groups.md, řádky 52–53; plán
  // 2026-12-08-captives-forest-herds – Úloha 12); nahrazuje i převod zrušeného postoje 'surrender'
  { id: 'defense-stance-dropped', since: '2026-12-09', run: withoutDefenseStance },
  // zpráva o moru jde s lidmi (news.md – Mor, body 1–2; plán zpráv – Úloha 6): zprávy z pošty do 3 map
  // se stanou zprávami vsi, odchozí zprávy bez cíle zmizí
  { id: 'plague-news-tidings', since: '2026-12-09', run: withPlagueNewsTidings },
  // luk je věc (archery.md – Pravidla 9): muži rodu od 14 let si luk nechají a mají plný toulec
  { id: 'archery-bows', since: '2026-12-10', run: withArcheryBows },
  // Začít znovu už ves nevzdává – rod převezme NPC (population.md – Rod převezme NPC; plán
  // 2026-12-12-restart-npc, Úloha 4): značka vzdání vsi ze stavu pryč
  { id: 'surrender-dropped', since: '2026-12-12', run: withoutSurrenderMark },
  // dvorec je samostatná budova – zaniklý dvorec se nenahradí nejstarším obydlím, ves je bez dvorce
  // (manor.md – Jeden dvorec, pevná budova)
  { id: 'manor-building', since: '2026-12-13', run: withManorBuilding },
];

/**
 * Zajatci bez domu (`Prisoner.dwellingId`) dostanou dvorec vsi (`villageManorId`) – starší zajatci
 * z tažení bydlí ve dvorci. Idempotentní; ves bez dvorce i bez zajatců beze změny.
 */
export function withPrisonerDwellings(state: VillageState): VillageState {
  if (!state.prisoners?.some((p) => p.dwellingId === undefined)) return state;
  const manor = villageManorId(state);
  if (manor === null || !state.dwellings.some((d) => d.id === manor)) return state;
  return {
    ...state,
    prisoners: state.prisoners.map((p) =>
      p.dwellingId === undefined ? { ...p, dwellingId: manor } : p,
    ),
  };
}

/**
 * Ves dostane kopii seedu nákaz světa a políčka své mapy (převod při načtení a nová ves – plán
 * 2026-12-04-plagues.md, Rozhodnutí plánu, bod 2; vzor `withWeatherSeed`). Idempotentní; řídí se
 * mapou – ves na jiném políčku dostane jeho kopii. Bez mapy (null – testy, kalibrace, odříznutý
 * nováček, neznámé sídlo) beze změny.
 */
export function withContagion(state: VillageState, map: ContagionMap | null): VillageState {
  if (map === null) return state;
  const own = state.contagion;
  if (own && own.seed === map.seed && own.x === map.x && own.y === map.y) return state;
  return { ...state, contagion: { seed: map.seed, x: map.x, y: map.y } };
}

/**
 * Ves na nivě (`hasOakForest`) uložená dřív, než ho krajina pro dobytek znala, dostane
 * `livestock.land.oakForest` (premium-landscapes.md – Říční niva, Les). Na kopii, jen jednou;
 * bez krajiny, bez údaje o krajině nebo na jiné mapě týž stav. Krajinu zvěře přepočte 1. 5. sama.
 */
export function withOakForestLand(state: VillageState, landscape: Landscape | null): VillageState {
  const land = state.livestock?.land;
  if (!landscape || !land || land.oakForest || !hasOakForest(landscape)) {
    return state;
  }
  const next = cloneState(state);
  next.livestock!.land = { ...land, oakForest: true };
  return next;
}

/** Pole stavu lovu, která nesl kalendářní lov rodu a lov navíc (hunting.md – Pravidla 1). */
const CALENDAR_HUNT_KEYS = ['hope', 'today', 'extraDay', 'lastExtraDay'] as const;

/**
 * Kalendářní lov rodu a lov navíc jsou pryč (hunting.md – Pravidla 1): ze stavu lovu zmizí naděje
 * úlovku, lov dne a lov navíc; úlovek roku (`hunt.year`) zůstane. Zlomek naděje prasat se do
 * hlídky polí nepřenáší – hlídka začne vlastní (`WildlifeState.patrolHope`) od nuly. Na kopii,
 * jen když ves některé z polí má.
 */
function withoutCalendarHunt(state: VillageState): VillageState {
  const hunt = state.wildlife?.hunt;
  if (!hunt || !CALENDAR_HUNT_KEYS.some((key) => key in hunt)) return state;
  const next = cloneState(state);
  const legacy = next.wildlife?.hunt as Partial<Record<string, unknown>> | undefined;
  for (const key of CALENDAR_HUNT_KEYS) delete legacy?.[key];
  return next;
}

/**
 * Uzené ve vsi před dvěma zásobami (diet.md – Pořadí jídla, Uzené z porážky 1. 11. rovným dílem):
 * mezi 1. 11. a 31. 8. je skoro celé ze zásoby z porážky 1. 11. – celé do ní, v září a říjnu (po
 * zkažení 1. 9., do porážky) do ostatního uzeného. Na kopii, jen jednou – pak `slaughterMeatKg`
 * vždy číslo (i 0).
 */
function smokedMeatStocks(state: VillageState): VillageState {
  if (state.slaughterMeatKg !== undefined) return state;
  const next = cloneState(state);
  const { month } = dateOfDayIndex(next.lastDay);
  next.slaughterMeatKg = month === 9 || month === 10 ? 0 : Math.max(0, next.meatKg ?? 0);
  return next;
}

/**
 * Zrušený postoj vsi (`defense` – obrana / evakuace, i dřívější 'surrender') ze stavu pryč; na
 * mělké kopii, jen když ho ves má (groups.md, řádek 52).
 */
export function withoutDefenseStance(state: VillageState): VillageState {
  if (!('defense' in state)) return state;
  const next: VillageState & { defense?: unknown } = { ...state };
  delete next.defense;
  return next;
}

/**
 * Zrušená značka vzdání vsi (`surrender` – Začít znovu obránce, war.md – Začít znovu během nájezdu,
 * nahrazeno) ze stavu pryč; na mělké kopii, jen když ji ves má.
 */
export function withoutSurrenderMark(state: VillageState): VillageState {
  if (!('surrender' in state)) return state;
  const next: VillageState & { surrender?: unknown } = { ...state };
  delete next.surrender;
  return next;
}

/** `withFourWheelReach` mutuje – na kopii, jen když ves převod potřebuje. */
function fourWheelReach(state: VillageState): VillageState {
  if (!needsFourWheelReach(state)) return state;
  const next = cloneState(state);
  withFourWheelReach(next);
  return next;
}

/** `withFortPoints` mutuje a potřebuje rozměry krajiny – na kopii, jen když ves převod potřebuje. */
function fortPoints(state: VillageState, ctx: VillageMigrationContext): VillageState {
  if (!ctx.landscape || !needsFortPoints(state)) return state;
  const next = cloneState(state);
  withFortPoints(next, ctx.landscape);
  return next;
}

/**
 * `withQuarriesBesideRocks` mutuje a potřebuje krajinu i vrstvu překážek – na kopii, jen když ves
 * převod potřebuje (bez krajiny – testy, měření – počká na dopočet nebo načtení s ní).
 */
function quarryArea(state: VillageState, ctx: VillageMigrationContext): VillageState {
  if (!ctx.landscape || !ctx.obstacles || !needsQuarryMove(state)) return state;
  const next = cloneState(state);
  withQuarriesBesideRocks(next, ctx.landscape, ctx.obstacles);
  return next;
}

/**
 * Snopy uložené s prací podle plochy dostanou práci podle kg (`convertSheafWorkByKg`, nástroje
 * podle dílen dne posledního dopočtu) – na kopii, jen jednou (snopy pak nesou `byKg`).
 */
function sheafWorkByKg(state: VillageState): VillageState {
  if (!needsSheafWorkByKg(state)) return state;
  const next = cloneState(state);
  convertSheafWorkByKg(next, craftCoverage(next, next.lastDay).tools);
  return next;
}

/** Orba letošního plánu uloženého bez sazby ji dostane (`setPloughRate`) – na kopii, jen jednou. */
function ploughRate(state: VillageState): VillageState {
  if (!needsPloughRate(state.season)) return state;
  const next = cloneState(state);
  setPloughRate(next.season, partsByIdOf(next.parts));
  return next;
}

/**
 * Zastávky dálkových stezek mapy (markets.md – Rozhodnutí plánu 4, bod 5): zapíše je, jen když je ves
 * ještě nemá a jsou známé (`null` = neznámé, nic); i prázdné (mapa bez stezky) – ves se pak podruhé
 * neptá.
 */
export function withMerchantStops(
  state: VillageState,
  stops: readonly MerchantStop[] | null,
): VillageState {
  if (stops === null || state.merchantStops !== undefined) return state;
  return { ...state, merchantStops: stops.map((stop) => ({ ...stop })) };
}

/**
 * Kupci jen z dálkových karavan (plán mostů – Rozhodnutí plánu 11): ves se zastávkami stezky dostane
 * den převodu `merchantsFromInbox = max(lastDay + 1, startDay)` – dny před ním (i už spočítané) mají
 * kupce z jízdního řádu, od něj jen ze schránky (`merchants-arrive` zapisuje svět karavan od svého
 * prvního dne `startDay`). Jen jednou; svět karavan neznámý (`null`), ves bez zastávek nebo se
 * zastávkami ještě nezjištěnými – týž stav.
 */
export function withMerchantCaravans(state: VillageState, startDay: number | null): VillageState {
  if (startDay === null || state.merchantsFromInbox !== undefined) return state;
  if (!state.merchantStops?.length) return state;
  return { ...state, merchantsFromInbox: Math.max(state.lastDay + 1, startDay) };
}

/**
 * Projde seznam převodů (`VILLAGE_MIGRATIONS`) v jeho pořadí; bez `ctx.load` (dopočet) přeskočí
 * převody `loadOnly`. Vstupní stav nemění; ves, které nic nechybí, vrací týž objekt.
 */
export function migrateVillage(state: VillageState, ctx: VillageMigrationContext): VillageState {
  let next = state;
  for (const migration of VILLAGE_MIGRATIONS) {
    if (!migration.loadOnly) next = migration.run(next, ctx);
    else if (ctx.load) next = migration.run(next, ctx.load);
  }
  return next;
}
