import { tileOfWorldPoint, type Landscape, type ObstacleLayer } from '../../landscape';
import {
  foundCemetery,
  foundField,
  foundOrchard,
  foundVineyard,
  foundPen,
  startNewDwelling,
  startReplacement,
  startSacredBuilding,
  startBridge,
  startPier,
  startThreshingFloor,
  startWorkshop,
} from '../core/actions';
import { PAGAN_PLACES_FORBIDDEN } from '../people/faith';
import { BUILD_COSTS, buildAffordability, workshopCosts } from './costs';
import { workshopBlocked } from '../crafts/gold-crafts';
import { buildManor, type ManorIntent } from './build-manor';
import { startStoneManor, startStoneManorRoof, stoneManorBlocked } from './stone-manor';
import { dwellingYearReason, isHouseType, type HouseType } from './log-house';
import {
  startFortification,
  startFortificationUpgrade,
} from '../fortification/state/fortifications';
import { startSectionUpgrade } from '../fortification/state/fortification-upgrade';
import { startMoatFill, startRampartAddition } from '../fortification/state/fortification-rampart';
import { HORSE_PEN_NO_SURPLUS } from '../livestock/horse-pen-payment';
import { villageNetWalk } from '../paths/village';
import {
  checkDwellingPlacement,
  checkPlotPlacement,
  checkWorkshopPlacement,
} from '../placement/placement-dwellings';
import {
  cemeteryPartsFromCells,
  fieldPartsFromCells,
  orchardPartsFromCells,
} from '../placement/placement-fields';
import { vineyardPartsFromCells } from '../placement/placement-vineyard';
import { vineyardYearReason } from './vineyard-year';
import { bridgeYearReason } from './bridge-year';
import { bridgeCosts } from '../bridges/bridge';
import { startStoneBridge, stoneBridgeStartProblem } from '../bridges/stone-bridge';
import {
  BRIDGE_ONLY_OVER_WATER,
  bridgeSpanAt,
  checkBridgePlacement,
} from '../placement/placement-bridge';
import { canonicalPlot } from '../placement/placement-geometry';
import { penSquaresFromCells } from '../placement/placement-pens';
import {
  checkSacredBuildingPlacement,
  checkThreshingFloorPlacement,
} from '../placement/placement-sacred';
import { checkPierPlacement } from '../placement/placement-pier';
import { forestEdgeDistanceM, waterDistanceM } from '../placement/placement-squares';
import { startQuarry } from '../fortification/state/quarry';
import {
  churchStartProblem,
  snapChurchRotation,
  startChurch,
  startChurchRoof,
} from './church-build';
import { clampChurchDims } from './church-geometry';
import { checkChurchPlacement } from '../placement/placement-church';
import type { DwellingPlacementCheck } from '../placement/placement-types';
import {
  placementVillageOf,
  playerPlacementVillage,
  villageDwellingPositions,
} from '../placement/placement-village';
import type { PlacementVillage } from '../placement/placement-types';
import { recordDesecration, recordFelledSacredSince } from '../people/desecration';
import { villageCemeteries } from './cemetery';
import { rodBaptized } from '../people/faith';
import type { Point } from '../placement/polygon';
import { relocationBlock, replacementAffordability } from '../people/relocation';
import { NO_ROAD, roadApplesOption, startRoadApples } from '../roads/road-apples';
import {
  NO_UPGRADE,
  roadUpgradeOptions,
  startRoadUpgrade,
  type RoadUpgrade,
} from '../roads/road-upgrades';
import { CRAFTS, PLOT_TYPES } from '../rules';
import { hasShrine } from '../people/sacred';
import { DIRECTIONS, planTrail, startTrail } from '../trade/trail';
import type {
  BridgeKind,
  BuildableDwellingType,
  Craft,
  Direction8,
  DwellingPlot,
  FortKind,
  FortTop,
  WallKind,
  PenSpecies,
  Position,
  ChurchDims,
  ChurchType,
  SacredBuildingKind,
  SquareGrid,
  TileCell,
  VillageState,
} from '../types';
import { startWagonRoad } from '../roads/wagon-road';

// Doménový příkaz stavby (steward.md – Kde správce běží): jedno pravidlo stavby pro hráče
// i správce vsi – cena předem (`buildAffordability`), kontrola místa a akce domény. Use-casy
// hráče jen načtou ves, zavolají `applyBuildIntent` a uloží výsledek; správce ho volá zevnitř
// simulace. Kdo pravidlo změní, změní ho oběma.

/** Ves nemá suroviny, které stavba stojí předem (population.md – Odemčení). */
export const CANNOT_AFFORD = 'Na tuhle stavbu ves nemá suroviny.';
/** Klády na hromadě ani dospělé stromy sídla na stavbu nestačí (forest.md – Stavby a kácení). */
export const NO_WOOD = 'Na stavbu chybí dřevo – klády ani stromy ke kácení nestačí.';
/** Polozemnice se staví na pozemku – políčku krajiny (population.md – Umístění obydlí). */
export const NO_PLOT = 'Polozemnice potřebuje pozemek – celé políčko.';
/** Pozemek s neplatným natočením (jen po 15°) nebo natočený dvorec. */
export const BAD_PLOT = 'Neplatné natočení pozemku.';
/** Neznámé řemeslo (vstup z klienta). */
export const UNKNOWN_CRAFT = 'Takové řemeslo ves nezná.';
/** Neznámý typ nadzemní dílny (vstup z klienta). */
export const UNKNOWN_HOUSE_TYPE = 'Taková dílna se nestaví.';
/** Na modlu nebo svatyni chybí dospělý dub ke kácení (happiness.md). */
export const NO_OAKS = 'Na stavbu chybí dospělé duby ke kácení.';
/** Svatyně je jedna na ves (happiness.md). */
export const SHRINE_EXISTS = 'Ves už svatyni má – svatyně je jedna na ves.';
/** Neznámý směr stezky. */
export const UNKNOWN_DIRECTION = 'Neznámý směr stezky.';
// Důvody cest žijí vedle akcí, které je vyhazují (jeden text pro hráče i správce).
export { NO_ROAD, NO_UPGRADE };
/** Domácnost si teď nový dům stavět nemůže (`relocationBlock`) – náhradu zakládá jen správce. */
export const REPLACEMENT_BLOCKED = 'Tahle domácnost si teď nový dům stavět nemůže.';

/** Přestavba dvorce vsi na kámen (manor.md – Druhy dvorce); dvorec je ve stavu vsi. */
export interface StoneManorIntent {
  kind: 'stone-manor';
}

/** Nová střecha vyhořelého kamenného dvorce (manor.md – Druhy dvorce, Požár). */
export interface StoneManorRoofIntent {
  kind: 'stone-manor-roof';
}

/** Nové obydlí – volná poloha (zemnice), nebo pozemek (polozemnice, `PLOT_TYPES`). */
export interface DwellingIntent {
  kind: 'dwelling';
  type: BuildableDwellingType;
  /** Volná poloha (zemnice); u obydlí na pozemku ji určí pozemek. */
  position: Position;
  /** Pozemek – povinný u polozemnice (`PLOT_TYPES`), u zemnice se nebere. */
  plot?: DwellingPlot;
}

/**
 * Náhrada domu správcem (demolition.md – Správce): nový dům obydlí `dwellingId` (id obydlí = id
 * domácnosti) jako stavba obydlí, jen bez lidí k osídlení; po dostavění se domácnost přestěhuje
 * a starý dům se zbourá.
 */
export interface ReplacementIntent {
  kind: 'replacement';
  /** Obydlí, jehož domácnost se stěhuje. */
  dwellingId: number;
  /** Typ nového domu – zemnice, nebo polozemnice. */
  type: BuildableDwellingType;
  /** Volná poloha (zemnice); u obydlí na pozemku ji určí pozemek. */
  position: Position;
  /** Pozemek – povinný u polozemnice (`PLOT_TYPES`), u zemnice se nebere. */
  plot?: DwellingPlot;
}

/** Řemeslná dílna (crafts.md – Budovy) – volná poloha jako u zemnice, i milíř uhlíře. */
export interface WorkshopIntent {
  kind: 'workshop';
  craft: Craft;
  position: Position;
  /**
   * Nadzemní dílna (workshops.md): vypletený nebo roubený dům s přístřeškem; bez údaje dnešní
   * dílna na `CRAFT_BASE`.
   */
  type?: HouseType;
}

/** Dřevěná modla nebo svatyně (happiness.md). */
export interface SacredIntent {
  kind: 'sacred';
  building: SacredBuildingKind;
  position: Position;
}

/** Nové opevnění přes body obvodu (fortifications.md – Obvod); správce bere návrh hry. */
export interface FortificationIntent {
  kind: 'fortification';
  points: Point[];
  fortKind: FortKind;
  /** Otevřená čára místo obvodu (Opevnění opřené o terén); chybí = uzavřený obvod. */
  open?: true;
}

/** Vylepšení opevnění – plot na palisádu, nebo nástavba na val (fortifications.md – Druhy). */
export interface FortificationUpgradeIntent {
  kind: 'fortification-upgrade';
  fortificationId: number;
  work: 'upgrade' | 'top';
  top?: FortTop;
  /**
   * Vylepšení po úsecích (Hradby a obrana – Druhy a postup vylepšení): cílová hradba – s ní se
   * `work` a `top` nečtou; úsek s dílem `segment` (null či chybí – celé opevnění).
   */
  target?: WallKind;
  segment?: number | null;
}

/**
 * Val s příkopem pod stojící hradbou (fortifications.md – Hradby a obrana, Druhy): úsek s dílem
 * `segment`, null – celé opevnění (`startRampartAddition`).
 */
export interface FortificationRampartIntent {
  kind: 'fortification-rampart';
  fortificationId: number;
  segment: number | null;
}

/** Napuštění příkopu úseku s dílem `segment` (Hradby a obrana – Druhy; `startMoatFill`). */
export interface FortificationMoatIntent {
  kind: 'fortification-moat';
  fortificationId: number;
  segment: number;
}

/** Humno (production-chains.md – Humno) – volně u kurzoru jako dílna. */
export interface ThreshingFloorIntent {
  kind: 'threshing-floor';
  /** Střed a natočení humna. */
  position: Position;
}

/** Molo (boats.md – Molo) – bod na břehu řeky, natočení k vodě dopočítá doména. */
export interface PierIntent {
  kind: 'pier';
  /** Pevný konec mola na břehu; natočení se přepíše (míří k vodě). */
  position: Position;
}

/**
 * Most přes vodní tok (bridges.md; plán Mosty, mýto a karavany – Úloha 10): klik na vodu a natočení
 * klávesou – osu a konce dopočítá server (`bridgeSpanAt`), klient konce neposílá.
 */
export interface BridgeIntent {
  kind: 'bridge';
  /** Druh mostu – dřevěný od novinky `woodenBridge`; kamenný zatím nejde (Úloha 14). */
  bridge: BridgeKind;
  /** Bod kliku na vodu (m). */
  x: number;
  z: number;
  /** Natočení osy od kolmice k toku (stupně, nejvýš ± `BRIDGE_TURN_MAX_DEG`). */
  turnDeg: number;
}

/** Lom (fortifications.md – Kámen) – jen na skalním výchozu; střed padne na střed výchozu. */
export interface QuarryIntent {
  kind: 'quarry';
  /** Bod na výchozu a natočení značky lomu. */
  position: Position;
}

/** Kostel s hřbitůvkem (churches.md – Stavba): typ okruhu huti, rozměry lodi, střed a natočení osy. */
export interface ChurchIntent {
  kind: 'church';
  type: ChurchType;
  dims: ChurchDims;
  position: Position;
}

/**
 * Nová střecha vyhořelého kostela (plán 2026-12-10-church-attack, Otázka 5 – návrh Clauda
 * 10. 12. 2026): za práci a dřevo střechy jako při stavbě kostela.
 */
export interface ChurchRoofIntent {
  kind: 'church-roof';
  churchId: number;
}

/** Nové pole ze čtverců (fields.md). */
export interface FieldIntent {
  kind: 'field';
  /** Čtverce pole – políčka krajiny, u natočeného pole čtverce v jeho mřížce `grid`. */
  cells: TileCell[];
  /** Natočená mřížka pole (fields.md – Natočené stavby); bez ní mřížka krajiny. */
  grid?: SquareGrid;
}

/** Jabloňový sad ze čtverců (orchard.md – staví se jako pole). */
export interface OrchardIntent {
  kind: 'orchard';
  /** Čtverce sadu – políčka krajiny, u natočeného sadu čtverce v jeho mřížce `grid`. */
  cells: TileCell[];
  /** Natočená mřížka sadu (fields.md – Natočené stavby); bez ní mřížka krajiny. */
  grid?: SquareGrid;
}

/** Vinice ze čtverců (wine.md – staví se jako sad; od roku 850). */
export interface VineyardIntent {
  kind: 'vineyard';
  /** Čtverce vinice – políčka krajiny, u natočené vinice čtverce v její mřížce `grid`. */
  cells: TileCell[];
  /** Natočená mřížka vinice (fields.md – Natočené stavby); bez ní mřížka krajiny. */
  grid?: SquareGrid;
}

/** Pohřebiště ze čtverců – hráči se vždy říká Hřbitov. */
export interface CemeteryIntent {
  kind: 'cemetery';
  /** Čtverce pohřebiště – políčka krajiny, nebo čtverce natočené mřížky `grid`. */
  cells: TileCell[];
  /** Natočená mřížka hřbitova (fields.md – Natočené stavby); bez ní mřížka krajiny. */
  grid?: SquareGrid;
}

/** Ohrada s přístřeškem, nebo její rozšíření (oxen.md – Ohrady podle druhu). */
export interface PenIntent {
  kind: 'pen';
  /** Druh zvířat ohrady. */
  species: PenSpecies;
  /** Čtverce ohrady – políčka krajiny, nebo čtverce natočené mřížky `grid` (nejvýš 4). */
  cells: TileCell[];
  /** Natočená mřížka ohrady (fields.md – Natočené stavby); bez ní mřížka krajiny. */
  grid?: SquareGrid;
}

/** Zemská stezka ke kraji mapy (trade.md – Zemská stezka). */
export interface TrailIntent {
  kind: 'trail';
  direction: Direction8;
}

/** Vozová cesta (roads.md – Vozová cesta) – kterýkoli úsek cesty, jádro si dopočítá řetěz. */
export interface WagonRoadIntent {
  kind: 'wagon-road';
  roadId: number;
}

/** Vylepšení pevné cesty (roads.md – Vylepšení cesty): upravená cesta, nebo hať a lávka. */
export interface RoadUpgradeIntent {
  kind: 'road-upgrade';
  roadId: number;
  upgrade: RoadUpgrade;
}

/** Jabloně podél úseku cesty (roads.md – Vysazení jabloní). */
export interface RoadApplesIntent {
  kind: 'road-apples';
  roadId: number;
}

/** Co se má stavět a kde – druh stavby a místo (poloha, pozemek, čtverce, mřížka, cesta). */
export type BuildIntent =
  | FortificationIntent
  | FortificationUpgradeIntent
  | FortificationRampartIntent
  | FortificationMoatIntent
  | DwellingIntent
  | ManorIntent
  | StoneManorIntent
  | StoneManorRoofIntent
  | ReplacementIntent
  | WorkshopIntent
  | SacredIntent
  | ThreshingFloorIntent
  | PierIntent
  | BridgeIntent
  | QuarryIntent
  | ChurchIntent
  | ChurchRoofIntent
  | FieldIntent
  | OrchardIntent
  | VineyardIntent
  | CemeteryIntent
  | PenIntent
  | TrailIntent
  | WagonRoadIntent
  | RoadUpgradeIntent
  | RoadApplesIntent;

/** Výsledek příkazu stavby – nový stav vsi, nebo důvod odmítnutí česky pro hráče. */
export type BuildResult = { ok: true; state: VillageState } | { ok: false; reason: string };

/**
 * Zahájí stavbu podle záměru `intent` ve dni `day` (den, do kterého je ves dopočítaná,
 * tedy `state.lastDay` – doména to nevynucuje, volající včetně správce to musí dodržet, jinak se
 * kontroly umístění a akce rozejdou) – jen když ves má suroviny předem a místo projde kontrolou
 * umístění. Vstupní stav nemění.
 */
export function applyBuildIntent(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: BuildIntent,
  actor: BuildActor = 'player',
): BuildResult {
  // posvátná místa nebrání jen stavbám hráče pokřtěného rodu – správce je obchází (christianity.md)
  const free = actor === 'player' && rodBaptized(state);
  // ves pro kontrolu umístění jen pro záměry, které ji potřebují (cesty ne), jednou
  const placed: { village?: PlacementVillage } = {};
  const place = (): PlacementVillage =>
    (placed.village ??= free ? playerPlacementVillage(state, day) : placementVillageOf(state, day));
  const result = applyIntent(state, day, landscape, obstacles, intent, place);
  if (!result.ok || !free) return result;
  // posvátné stromy, které stavba hráče hned odstranila; pole, sady a hřbitovy je odstraní až při
  // zakládání (simulace – `recordFelledSacredOn`)
  recordFelledSacredSince(state, result.state, obstacles, day);
  const village = placed.village;
  if (!village) return result;
  // hřbitov, který smí zmizet, ves hráče nezná (`playerPlacementVillage`) – stavba, která by s ním
  // neprošla, stojí přes něj: hřbitov se zaorá (christianity.md – Co křest rodu umožní)
  const shown = new Set<object>(village.cemeteries ?? []);
  for (const cemetery of villageCemeteries(state)) {
    if (shown.has(cemetery)) continue;
    const blocking = (): PlacementVillage => ({
      ...village,
      cemeteries: [...(village.cemeteries ?? []), cemetery],
    });
    if (applyIntent(state, day, landscape, obstacles, intent, blocking).ok) continue;
    result.state.cemeteries = villageCemeteries(result.state).filter((c) => c.id !== cemetery.id);
    recordDesecration(result.state, 'cemetery', day);
  }
  return result;
}

/** Kdo stavbu zahajuje: hráč (pokřtěnému rodu posvátná místa nebrání), nebo správce vsi. */
export type BuildActor = 'player' | 'steward';

function applyIntent(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: BuildIntent,
  place: () => PlacementVillage,
): BuildResult {
  switch (intent.kind) {
    case 'fortification': {
      const r = startFortification(
        state,
        day,
        landscape,
        obstacles,
        { points: intent.points, kind: intent.fortKind, ...(intent.open ? { open: true } : {}) },
        villageNetWalk(state, day, landscape, obstacles),
        place(),
      );
      return r.ok ? r : { ok: false, reason: r.reason };
    }
    case 'fortification-upgrade':
      if (intent.target !== undefined) {
        return startSectionUpgrade(
          state,
          day,
          landscape,
          obstacles,
          {
            fortificationId: intent.fortificationId,
            segment: intent.segment ?? null,
            target: intent.target,
          },
          villageNetWalk(state, day, landscape, obstacles),
          place(),
        );
      }
      return startFortificationUpgrade(
        state,
        day,
        landscape,
        obstacles,
        { fortificationId: intent.fortificationId, work: intent.work, top: intent.top },
        villageNetWalk(state, day, landscape, obstacles),
        place(),
      );
    case 'fortification-rampart':
      return startRampartAddition(
        state,
        day,
        landscape,
        obstacles,
        { fortificationId: intent.fortificationId, segment: intent.segment },
        villageNetWalk(state, day, landscape, obstacles),
        place(),
      );
    case 'fortification-moat':
      return startMoatFill(state, day, landscape, {
        fortificationId: intent.fortificationId,
        segment: intent.segment,
      });
    case 'dwelling':
      return buildDwelling(state, day, landscape, obstacles, intent, place);
    case 'manor':
      return buildManor(state, day, landscape, obstacles, intent, place);
    case 'stone-manor': {
      const blocked = stoneManorBlocked(state, day);
      if (blocked !== null) return { ok: false, reason: blocked };
      return startStoneManor(state, day, landscape, obstacles);
    }
    case 'stone-manor-roof':
      return startStoneManorRoof(state, day, obstacles);
    case 'replacement':
      return buildReplacement(state, day, landscape, obstacles, intent, place);
    case 'workshop':
      return buildWorkshop(state, day, landscape, obstacles, intent, place);
    case 'sacred':
      return buildSacred(state, day, landscape, obstacles, intent, place);
    case 'threshing-floor':
      return buildThreshingFloor(state, day, landscape, obstacles, intent, place);
    case 'pier':
      return buildPier(state, day, landscape, obstacles, intent, place);
    case 'bridge':
      return buildBridge(state, day, landscape, obstacles, intent, place);
    case 'quarry':
      return startQuarry(state, day, landscape, obstacles, intent.position, place());
    case 'church':
      return buildChurch(state, day, landscape, obstacles, intent, place);
    case 'church-roof':
      return startChurchRoof(
        state,
        day,
        obstacles,
        intent.churchId,
        villageNetWalk(state, day, landscape, obstacles),
      );
    case 'field':
      return buildField(state, day, landscape, obstacles, intent, place);
    case 'orchard':
      return buildOrchard(state, day, landscape, obstacles, intent, place);
    case 'vineyard':
      return buildVineyard(state, day, landscape, obstacles, intent, place);
    case 'cemetery':
      return buildCemetery(state, day, landscape, obstacles, intent, place);
    case 'pen':
      return buildPen(state, day, landscape, obstacles, intent, place);
    case 'trail':
      return buildTrail(state, day, landscape, obstacles, intent);
    case 'wagon-road':
      return buildWagonRoad(state, day, landscape, obstacles, intent);
    case 'road-upgrade':
      return buildRoadUpgrade(state, day, landscape, obstacles, intent);
    case 'road-apples':
      return buildRoadApples(state, day, landscape, obstacles, intent);
  }
}

/** Místo obydlí, které prošlo kontrolou – poloha domu, pozemek a výsledek kontroly. */
interface DwellingSite {
  ok: true;
  check: DwellingPlacementCheck;
  position: Position;
  plot: DwellingPlot | undefined;
}

/**
 * Kontrola místa obydlí (nového i přestěhování): obydlí na pozemku má polohu domu podle
 * pozemku (klientská poloha se nebere), pozemek v ukládané podobě (střed na cm, natočení po 15°).
 */
function dwellingSite(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  type: BuildableDwellingType,
  at: Position,
  requested: DwellingPlot | undefined,
  place: () => PlacementVillage,
): DwellingSite | { ok: false; reason: string } {
  const village = place();
  const plot = PLOT_TYPES[type] && requested ? canonicalPlot(landscape, requested) : undefined;
  if (PLOT_TYPES[type] && !requested) return { ok: false, reason: NO_PLOT };
  if (plot === null) return { ok: false, reason: BAD_PLOT };
  const plotCheck = plot ? checkPlotPlacement(landscape, village, type, plot, obstacles) : null;
  const check = plotCheck ?? checkDwellingPlacement(landscape, village, type, at, obstacles);
  if (!check.ok) return { ok: false, reason: check.reason ?? 'Sem obydlí nepatří.' };
  const position = plotCheck?.position ?? { ...at };
  return { ok: true, check, position, plot };
}

/**
 * Nové obydlí – kdykoli, když je kým ho osadit a ves má suroviny a dřevo předem. Stromy
 * z vyklízené plochy jdou na hromadu klád, stavba vezme klády z hromady a zbytek dřeva vyhradí
 * mezi nejbližšími dospělými stromy.
 */
function buildDwelling(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: DwellingIntent,
  place: () => PlacementVillage,
): BuildResult {
  // nadzemní dům, až ho ves zná (log-house.md – Dům; discoveries.md) – i když hráč obejde zašedlé
  // tlačítko
  const year = dwellingYearReason(intent.type, day, state);
  if (year !== null) return { ok: false, reason: year };
  const { affordable, missing } = buildAffordability(state, intent.type, obstacles);
  if (!affordable) {
    const reason = missing.wood ? NO_WOOD : CANNOT_AFFORD;
    return { ok: false, reason };
  }
  const site = dwellingSite(
    state,
    day,
    landscape,
    obstacles,
    intent.type,
    intent.position,
    intent.plot,
    place,
  );
  if (!site.ok) return site;
  const { check, position, plot } = site;
  // překážky na vyklízené ploše: práce navíc, osadníci je odstraní při zahájení stavby
  return {
    ok: true,
    state: startNewDwelling(
      state,
      day,
      intent.type,
      position,
      check.obstacleCost,
      check.obstacleIds,
      {
        obstacles,
        clearedTrees: check.obstacleCounts.tree ?? 0,
        forestDistanceM: forestEdgeDistanceM(landscape, position.x, position.z),
        ...(plot ? { plot } : {}),
        sacred: check.spared,
        // pole a sady pod obydlím se o zabranou plochu zmenší
        takenLand: check.takenLand,
        // kácení dřeva chůzí po síti cest od lesního místa (building-paths.md – pravidlo 6)
        walk: villageNetWalk(state, day, landscape, obstacles),
      },
    ),
  };
}

/**
 * Náhrada domu správcem – stejné kontroly umístění, pozemek polozemnice, dřevo a cena jako nové
 * obydlí, jen bez lidí k osídlení; obyvatelé si dům postaví ze společné práce vsi.
 */
function buildReplacement(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: ReplacementIntent,
  place: () => PlacementVillage,
): BuildResult {
  const year = dwellingYearReason(intent.type, day, state);
  if (year !== null) return { ok: false, reason: year };
  const block = relocationBlock(state, intent.dwellingId);
  if (block !== null) return { ok: false, reason: REPLACEMENT_BLOCKED };
  if (!replacementAffordability(state, intent.type, obstacles).affordable) {
    return { ok: false, reason: NO_WOOD };
  }
  const site = dwellingSite(
    state,
    day,
    landscape,
    obstacles,
    intent.type,
    intent.position,
    intent.plot,
    place,
  );
  if (!site.ok) return site;
  const { check, position, plot } = site;
  try {
    return {
      ok: true,
      state: startReplacement(
        state,
        day,
        intent.dwellingId,
        intent.type,
        position,
        check.obstacleCost,
        check.obstacleIds,
        {
          obstacles,
          clearedTrees: check.obstacleCounts.tree ?? 0,
          forestDistanceM: forestEdgeDistanceM(landscape, position.x, position.z),
          ...(plot ? { plot } : {}),
          sacred: check.spared,
          takenLand: check.takenLand,
        },
      ),
    };
  } catch (error) {
    // dřevo mezitím vyhradila jiná stavba
    if (error instanceof RangeError) return { ok: false, reason: NO_WOOD };
    throw error;
  }
}

/**
 * Řemeslná dílna – jako nové obydlí: ves musí mít dřevo a mladý pár, který se do dílny
 * nastěhuje; místo ověří `checkWorkshopPlacement` (i milíř uhlíře). Vzdálenost k lesu (palivo)
 * a k potoku (ruda, hlína) se změří z krajiny.
 */
function buildWorkshop(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: WorkshopIntent,
  place: () => PlacementVillage,
): BuildResult {
  if (!CRAFTS.includes(intent.craft)) return { ok: false, reason: UNKNOWN_CRAFT };
  // zámek dílny zlata (gold.md – Pravidla 1 a 3): bez náplavu, vyrýžováno, mincovna neznámá
  const locked = workshopBlocked(state, day, landscape, intent.craft);
  if (locked !== null) return { ok: false, reason: locked };
  // nadzemní dílna, až ves zná svou variantu (workshops.md; discoveries.md) – i když hráč obejde
  // zašedlé tlačítko
  if (intent.type !== undefined) {
    if (!isHouseType(intent.type)) return { ok: false, reason: UNKNOWN_HOUSE_TYPE };
    const year = dwellingYearReason(intent.type, day, state);
    if (year !== null) return { ok: false, reason: year };
  }
  const costs = intent.type ? workshopCosts(intent.craft, intent.type) : BUILD_COSTS;
  const { affordable, missing } = buildAffordability(state, intent.craft, obstacles, costs);
  if (!affordable) {
    const reason = missing.wood ? NO_WOOD : CANNOT_AFFORD;
    return { ok: false, reason };
  }
  const village = place();
  const position = { ...intent.position };
  const check = checkWorkshopPlacement(
    landscape,
    village,
    intent.craft,
    position,
    obstacles,
    intent.type,
  );
  if (!check.ok) return { ok: false, reason: check.reason ?? 'Sem dílna nepatří.' };
  const tile = tileOfWorldPoint(landscape, position.x, position.z);
  return {
    ok: true,
    state: startWorkshop(
      state,
      day,
      intent.craft,
      position,
      check.obstacleCost,
      check.obstacleIds,
      {
        obstacles,
        clearedTrees: check.obstacleCounts.tree ?? 0,
        forestDistanceM: forestEdgeDistanceM(landscape, position.x, position.z),
        ...(tile ? { waterDistanceM: waterDistanceM(landscape, tile) } : {}),
        sacred: check.spared,
        // pole a sady pod obydlím se o zabranou plochu zmenší
        takenLand: check.takenLand,
        walk: villageNetWalk(state, day, landscape, obstacles),
      },
      intent.type,
    ),
  };
}

/**
 * Dřevěná modla nebo svatyně (svatyně je jedna na ves). Stavba vyhradí nejbližší dospělé duby
 * a skácí je jako první část práce, překážky na půdorysu osadníci odstraní hned.
 */
function buildSacred(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: SacredIntent,
  place: () => PlacementVillage,
): BuildResult {
  if (intent.building === 'shrine' && hasShrine(state)) return { ok: false, reason: SHRINE_EXISTS };
  const { affordable, missing } = buildAffordability(state, intent.building, obstacles);
  if (!affordable) return { ok: false, reason: missing.oaks ? NO_OAKS : CANNOT_AFFORD };
  const check = checkSacredBuildingPlacement(
    landscape,
    place(),
    intent.building,
    intent.position,
    obstacles,
  );
  if (!check.ok) return { ok: false, reason: check.reason ?? 'Sem stavba nepatří.' };
  try {
    return {
      ok: true,
      state: startSacredBuilding(
        state,
        day,
        intent.building,
        { ...intent.position },
        check.obstacleCost,
        check.obstacleIds,
        {
          obstacles,
          clearedTrees: check.clearedTrees,
          walk: villageNetWalk(state, day, landscape, obstacles),
          // díly polí pod půdorysem se zmenší (fields.md – Pole jako krajina)
          takenLand: check.takenLand,
        },
      ),
    };
  } catch (error) {
    // duby nestačí ke kácení (vyhradila je mezitím jiná stavba)
    if (error instanceof RangeError) {
      return { ok: false, reason: rodBaptized(state) ? PAGAN_PLACES_FORBIDDEN : NO_OAKS };
    }
    throw error;
  }
}

/**
 * Humno – ves musí mít dřevo předem; stavba vyhradí nejbližší dospělé stromy a překážky na
 * půdorysu osadníci odstraní hned. Díly polí pod humnem se zmenší (fields.md – Pole jako krajina).
 */
function buildThreshingFloor(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: ThreshingFloorIntent,
  place: () => PlacementVillage,
): BuildResult {
  const { affordable, missing } = buildAffordability(state, 'threshing-floor', obstacles);
  if (!affordable) return { ok: false, reason: missing.wood ? NO_WOOD : CANNOT_AFFORD };
  const position = { ...intent.position };
  const check = checkThreshingFloorPlacement(landscape, place(), position, obstacles);
  if (!check.ok) return { ok: false, reason: check.reason ?? 'Sem humno nepatří.' };
  try {
    return {
      ok: true,
      state: startThreshingFloor(state, day, position, obstacles, {
        obstacleCost: check.obstacleCost,
        obstacleIds: check.obstacleIds,
        clearedTrees: check.clearedTrees,
        takenLand: check.takenLand,
        walk: villageNetWalk(state, day, landscape, obstacles),
      }),
    };
  } catch (error) {
    // stromy nestačí ke kácení (vyhradila je mezitím jiná stavba)
    if (error instanceof RangeError) return { ok: false, reason: NO_WOOD };
    throw error;
  }
}

/**
 * Molo (boats.md – Molo) – ves musí mít dřevo předem; natočení k vodě dopočítá kontrola místa.
 * Stavba vyhradí nejbližší dospělé stromy, překážky na pevné části osadníci odstraní hned.
 */
function buildPier(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: PierIntent,
  place: () => PlacementVillage,
): BuildResult {
  const { affordable, missing } = buildAffordability(state, 'pier', obstacles);
  if (!affordable) return { ok: false, reason: missing.wood ? NO_WOOD : CANNOT_AFFORD };
  const check = checkPierPlacement(landscape, place(), intent.position, obstacles);
  if (!check.ok || !check.position)
    return { ok: false, reason: check.reason ?? 'Sem molo nepatří.' };
  try {
    return {
      ok: true,
      state: startPier(state, day, check.position, obstacles, {
        obstacleCost: check.obstacleCost,
        obstacleIds: check.obstacleIds,
        clearedTrees: check.clearedTrees,
        takenLand: check.takenLand,
        walk: villageNetWalk(state, day, landscape, obstacles),
      }),
    };
  } catch (error) {
    // stromy nestačí ke kácení (vyhradila je mezitím jiná stavba)
    if (error instanceof RangeError) return { ok: false, reason: NO_WOOD };
    throw error;
  }
}

/**
 * Most (bridges.md): jen od novinky druhu (`woodenBridge`, `stoneBridge`). Dřevěný potřebuje klády
 * předem; kamenný se staví jako kostel – bez ceny předem, jen se stavbyvedoucím huti a lomem
 * (`stoneBridgeStartProblem`). Osu a konce dá `bridgeSpanAt` z kliku a natočení, místo ověří
 * `checkBridgePlacement`; stavba vyhradí nejbližší dospělé stromy a překážky pod pásem mostu
 * osadníci odstraní.
 */
function buildBridge(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: BridgeIntent,
  place: () => PlacementVillage,
): BuildResult {
  const year = bridgeYearReason(intent.bridge, day, state);
  if (year) return { ok: false, reason: year };
  const lodge = intent.bridge === 'stone' ? stoneBridgeStartProblem(state) : null;
  if (lodge) return { ok: false, reason: lodge };
  const span = bridgeSpanAt(landscape, intent.x, intent.z, intent.turnDeg);
  if (!span) return { ok: false, reason: BRIDGE_ONLY_OVER_WATER };
  const site = { kind: intent.bridge, ends: span.ends, over: span.over };
  if (intent.bridge === 'stone') {
    const check = checkBridgePlacement(landscape, place(), span, obstacles);
    if (!check.ok) return { ok: false, reason: check.reason ?? 'Sem most nepatří.' };
    return startStoneBridge(state, day, landscape, obstacles, site, {
      obstacleCost: check.obstacleCost,
      obstacleIds: check.obstacleIds,
      clearedTrees: check.clearedTrees,
      takenLand: check.takenLand,
      walk: villageNetWalk(state, day, landscape, obstacles),
    });
  }
  const { affordable, missing } = buildAffordability(state, 'bridge', obstacles, bridgeCosts(site));
  if (!affordable) return { ok: false, reason: missing.wood ? NO_WOOD : CANNOT_AFFORD };
  const check = checkBridgePlacement(landscape, place(), span, obstacles);
  if (!check.ok) return { ok: false, reason: check.reason ?? 'Sem most nepatří.' };
  try {
    return {
      ok: true,
      state: startBridge(state, day, site, obstacles, {
        obstacleCost: check.obstacleCost,
        obstacleIds: check.obstacleIds,
        clearedTrees: check.clearedTrees,
        takenLand: check.takenLand,
        walk: villageNetWalk(state, day, landscape, obstacles),
      }),
    };
  } catch (error) {
    // stromy nestačí ke kácení (vyhradila je mezitím jiná stavba)
    if (error instanceof RangeError) return { ok: false, reason: NO_WOOD };
    throw error;
  }
}

/**
 * Kostel (churches.md – Stavba): bez ceny předem – napřed huť, typ okruhu a lom
 * (`churchStartProblem`), pak místo (`checkChurchPlacement`, natočení po 15°).
 */
function buildChurch(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: ChurchIntent,
  place: () => PlacementVillage,
): BuildResult {
  const problem = churchStartProblem(state, intent.type);
  if (problem) return { ok: false, reason: problem };
  const dims = clampChurchDims(intent.type, intent.dims);
  const position = { ...intent.position, rotation: snapChurchRotation(intent.position.rotation) };
  const check = checkChurchPlacement(landscape, place(), intent.type, dims, position, obstacles);
  if (!check.ok) return { ok: false, reason: check.reason ?? 'Sem kostel nepatří.' };
  return startChurch(
    state,
    day,
    landscape,
    obstacles,
    { type: intent.type, dims, position },
    {
      obstacleCost: check.obstacleCost,
      obstacleIds: check.obstacleIds,
      clearedTrees: check.clearedTrees,
      takenLand: check.takenLand,
      walk: villageNetWalk(state, day, landscape, obstacles),
    },
  );
}

/** Nové pole ze čtverců – díly se měří od obydlí; posvátné duby a háje vesničané nechají stát. */
function buildField(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: FieldIntent,
  place: () => PlacementVillage,
): BuildResult {
  if (!buildAffordability(state, 'field').affordable) return { ok: false, reason: CANNOT_AFFORD };
  const field = fieldPartsFromCells(
    landscape,
    place(),
    intent.cells,
    villageDwellingPositions(state),
    obstacles,
    intent.grid,
  );
  if (!field.check.ok) return { ok: false, reason: field.check.reason ?? 'Sem pole nepatří.' };
  // posvátné duby a háje vesničané při mýcení nechají stát (happiness.md)
  const fieldInput = {
    parts: field.parts,
    sacred: field.spared,
    ...(field.grid ? { grid: field.grid } : {}),
  };
  return { ok: true, state: foundField(state, day, fieldInput) };
}

/**
 * Jabloňový sad ze čtverců – osadníci ho vysadí v nejbližším okně výsadby (jaro, podzim)
 * a překážky na čtvercích odstraní.
 */
function buildOrchard(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: OrchardIntent,
  place: () => PlacementVillage,
): BuildResult {
  if (!buildAffordability(state, 'orchard').affordable) {
    return { ok: false, reason: CANNOT_AFFORD };
  }
  const orchard = orchardPartsFromCells(
    landscape,
    place(),
    intent.cells,
    villageDwellingPositions(state),
    obstacles,
    intent.grid,
  );
  if (!orchard.check.ok) return { ok: false, reason: orchard.check.reason ?? 'Sem sad nepatří.' };
  // čtverce polí pod sadem z pole zmizí (fields.md – Pole jako krajina)
  const squares = {
    squares: orchard.squares,
    sacred: orchard.spared,
    takenLand: orchard.takenLand,
    ...(orchard.grid ? { grid: orchard.grid } : {}),
  };
  return { ok: true, state: foundOrchard(state, day, squares) };
}

/**
 * Vinice ze čtverců – až ji ves zná (`vineyardYearReason`); osadníci ji vysadí v dubnu a květnu
 * a překážky na čtvercích odstraní. Čtverec nad `CLIMB_SLOPE` je zakázaný, čtverec svahu ke
 * slunci si uloží příznak `sunny` (wine.md – Jižní svah).
 */
function buildVineyard(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: VineyardIntent,
  place: () => PlacementVillage,
): BuildResult {
  const year = vineyardYearReason(day, state);
  if (year) return { ok: false, reason: year };
  if (!buildAffordability(state, 'vineyard').affordable) {
    return { ok: false, reason: CANNOT_AFFORD };
  }
  const vineyard = vineyardPartsFromCells(
    landscape,
    place(),
    intent.cells,
    villageDwellingPositions(state),
    obstacles,
    intent.grid,
  );
  if (!vineyard.check.ok) {
    return { ok: false, reason: vineyard.check.reason ?? 'Sem vinice nepatří.' };
  }
  const input = {
    squares: vineyard.squares,
    sacred: vineyard.spared,
    takenLand: vineyard.takenLand,
    ...(vineyard.grid ? { grid: vineyard.grid } : {}),
  };
  return { ok: true, state: foundVineyard(state, day, input) };
}

/**
 * Pohřebiště ze čtverců. Blízkost obydlí a vody stavbu neblokuje – varuje jen náhled při
 * umisťování. Překážky na čtvercích zaplatí prací navíc a osadníci je odstraní, až hřbitov
 * dostaví.
 */
function buildCemetery(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: CemeteryIntent,
  place: () => PlacementVillage,
): BuildResult {
  const preview = cemeteryPartsFromCells(
    landscape,
    place(),
    intent.cells,
    villageDwellingPositions(state),
    obstacles,
    intent.grid,
  );
  if (!preview.check.ok) {
    return { ok: false, reason: preview.check.reason ?? 'Sem hřbitov nepatří.' };
  }
  // čtverce polí pod hřbitovem z pole zmizí (fields.md – Pole jako krajina)
  const cemetery = {
    squares: preview.squares,
    ...(preview.grid ? { grid: preview.grid } : {}),
    squareSizeM: landscape.cellSizeM,
    sacred: preview.spared,
    takenLand: preview.takenLand,
  };
  return { ok: true, state: foundCemetery(state, day, cemetery) };
}

/**
 * Ohrada s přístřeškem, nebo její rozšíření – dřevo (6 stromů na čtverec) vezme stavba
 * z hromady, zbytek vyhradí ke kácení, překážky na čtvercích osadníci odstraní hned.
 */
function buildPen(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: PenIntent,
  place: () => PlacementVillage,
): BuildResult {
  if (!buildAffordability(state, 'pen', obstacles).affordable) {
    return { ok: false, reason: NO_WOOD };
  }
  const check = penSquaresFromCells(
    landscape,
    place(),
    intent.cells,
    intent.species,
    obstacles,
    intent.grid,
  );
  if (!check.check.ok) {
    return { ok: false, reason: check.check.reason ?? 'Sem ohrada nepatří.' };
  }
  try {
    return {
      ok: true,
      state: foundPen(
        state,
        day,
        {
          species: intent.species,
          squares: check.squares,
          ...(check.grid ? { grid: check.grid } : {}),
          takenLand: check.takenLand,
        },
        obstacles,
        villageNetWalk(state, day, landscape, obstacles),
      ),
    };
  } catch (error) {
    // chybí obilí na koně, nebo dřevo mezitím vyhradila jiná stavba
    if (error instanceof RangeError) {
      return {
        ok: false,
        reason: error.message === HORSE_PEN_NO_SURPLUS ? HORSE_PEN_NO_SURPLUS : NO_WOOD,
      };
    }
    throw error;
  }
}

/**
 * Zemská stezka ke kraji mapy – stezka se naplánuje (`planTrail` – trasa, úseky, dřevo hatě
 * a lávek) a vrátí důvod česky, když nejde; dřevo kácí chůzí po síti cest.
 */
function buildTrail(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: TrailIntent,
): BuildResult {
  // záměrná dvojí kontrola: use-case hráče odmítá neznámý směr dřív, než načte ves; doména musí
  // být bezpečná i pro správce, který use-case nevolá
  if (!DIRECTIONS.includes(intent.direction)) return { ok: false, reason: UNKNOWN_DIRECTION };
  const walk = villageNetWalk(state, day, landscape, obstacles);
  const plan = planTrail(state, intent.direction, day, landscape, obstacles, walk);
  if (!plan.ok) return { ok: false, reason: plan.reason };
  return {
    ok: true,
    state: startTrail(state, day, intent.direction, landscape, obstacles, walk),
  };
}

/**
 * Vozová cesta – trasa se najde znovu ze stavu (`planWagonRoad` – stejně jako náhled
 * v prohlížeči), ověří a stavba se zahájí po úsecích od vsi ven; když nejde, vrátí důvod česky.
 */
function buildWagonRoad(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: WagonRoadIntent,
): BuildResult {
  try {
    return { ok: true, state: startWagonRoad(state, day, intent.roadId, landscape, obstacles) };
  } catch (error) {
    if (error instanceof RangeError) return { ok: false, reason: error.message };
    throw error;
  }
}

/**
 * Vylepšení pevné cesty – ověří ho nabídka úseku (`roadUpgradeOptions`) a vrátí důvod česky,
 * když nejde; dřevo vezme z hromady, zbytek vyhradí ke kácení chůzí po síti cest.
 */
function buildRoadUpgrade(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: RoadUpgradeIntent,
): BuildResult {
  const walk = villageNetWalk(state, day, landscape, obstacles);
  const option = roadUpgradeOptions(state, intent.roadId, day, obstacles, walk, landscape).find(
    (o) => o.upgrade === intent.upgrade,
  );
  if (!option) return { ok: false, reason: NO_UPGRADE };
  if (option.blocked) return { ok: false, reason: option.blocked };
  return {
    ok: true,
    state: startRoadUpgrade(state, day, intent.roadId, intent.upgrade, obstacles, walk, landscape),
  };
}

/**
 * Jabloně na volných místech podél úseku – vysadí je vesničané v oknech jara a podzimu.
 * Výsadbu ověří nabídka úseku (`roadApplesOption`) a vrátí důvod česky, když nejde.
 */
function buildRoadApples(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  intent: RoadApplesIntent,
): BuildResult {
  const option = roadApplesOption(state, intent.roadId, day, landscape, obstacles);
  if (!option) return { ok: false, reason: NO_ROAD };
  if (option.blocked) return { ok: false, reason: option.blocked };
  return { ok: true, state: startRoadApples(state, day, intent.roadId, landscape, obstacles) };
}
