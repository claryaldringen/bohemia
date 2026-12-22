import type { FortEditPoint } from './fort-points';
import { problemMarks } from './problem-marks';
import { FORT_NOT_ENCLOSED, fortLeakLine, sideOfLine } from './fort-leak';
import {
  CRAFT_BASE,
  autoGates,
  enclosedSide,
  enclosureAreaM2,
  fortEnclosed,
  fortEnclosure,
  type Fortification,
  checkQuarryPlacement,
  checkChurchPlacement,
  type ChurchDims,
  type ChurchType,
  STONE,
  checkFortificationPlacement,
  fortSegments,
  proposeFortificationIn,
  fortificationCost,
  fortificationOutline,
  FORT_NO_STONE,
  wallYearReason,
  isManorType,
  logsFromClearedTrees,
  type FortKind,
  type FortPlacementCheck,
  type VillageState,
  PLOT_TYPES,
  cemeteryPartsFromCells,
  checkDwellingPlacement,
  checkManorPlacement,
  checkPlotPlacement,
  checkSacredBuildingPlacement,
  checkPierPlacement,
  bridgeLengthM,
  bridgeSpanAt,
  checkBridgePlacement,
  bridgeLaborManDays,
  planBridgeWoodFrom,
  stoneBridgeManDaysPerM,
  type BridgeKind,
  type BridgeSpan,
  checkThreshingFloorPlacement,
  checkWorkshopPlacement,
  dwellingLaborManDays,
  manorBuildCost,
  manorFenceCost,
  MANOR_FOUNDING_COST,
  type ManorDwellingType,
  workshopLaborManDays,
  workshopTrees,
  fieldPartsFromCells,
  NO_OBSTACLE_CHANGES,
  obstaclesOf,
  orchardPartsFromCells,
  vineyardPartsFromCells,
  newFenceSides,
  penLaborManDays,
  penTrees,
  penSquaresFromCells,
  planDwellingWoodFrom,
  planSacredWood,
  pierLaborManDays,
  planPierWoodFrom,
  planThreshingFloorWoodFrom,
  planWoodFrom,
  placementWalk,
  sacredLaborManDays,
  sameGrid,
  threshingFloorLaborManDays,
  type BuildKind,
  type Craft,
  type DwellingPlacementCheck,
  type DwellingPlot,
  type BuildableDwellingType,
  type DwellingType,
  type Landscape,
  type ObstacleLayer,
  type PenSpecies,
  type PenSquaresCheck,
  type PlacementCheck,
  type PlacementVillage,
  type Position,
  type SacredBuildingKind,
  type SacredPlacementCheck,
  type SquareGrid,
  type PierPlacementCheck,
  type ThreshingFloorPlacementCheck,
  type TileCell,
  type Walk,
  penSpecies,
} from '@bohemia/game';
import type { PlacementCost, SquaresVariant } from './scene/village-types';
import type { BuildOption } from './village-view-types';
import type { ChurchBuildKind } from './church-view';
import { churchPlacementCost } from './church-placement';
import {
  fortShape,
  missingLogsText,
  refugePlaces,
  type FortPoint,
  type FortStoneSupply,
} from './fort-view';

// Katalog staveb pro mřížku staveb (jako v 0 A.D.): název, ikona, klávesová zkratka, způsob
// umístění a kontrola, jestli stavba smí kam. Čistý modul (kontroly z herního jádra běží
// i v prohlížeči, server je ověří znovu). Nová stavba = nový záznam tady, cena v jádře
// (`BUILD_COSTS`) a server action v `SUBMIT_SQUARES` (`village-game/use-build-mode.ts`) – rozhraní
// se nemění.
//
// Zkratky jsou spodní řada levé ruky jako fronta výroby v 0 A.D. (Z X C V B N M) – WASD, Q/E
// a R patří kameře. Sad [B] staví se jako pole (orchard.md), modla [N] a svatyně [M] půdorysem
// u kurzoru jako obydlí (happiness.md). Řemeslné dílny (crafts.md) na volných klávesách
// prostřední řady – hrnčíř [F], kovář [G], uhlíř [H] – volně u kurzoru jako zemnice. Humno [K]
// (production-chains.md – Humno) půdorysem u kurzoru jako dílna.

/**
 * Kontrola stavby po čtvercích: projde? a které čtverce jsou zakázané (červeně); u prošlé
 * stavby cena (práce i s překážkami) a volitelně varování `check.warning`, které ji
 * neblokuje, a jeho čtverce (oranžově).
 */
export interface SquaresCheck {
  check: PlacementCheck;
  blockedCells: readonly TileCell[];
  warningCells?: readonly TileCell[];
  /**
   * Čtverce, které scéna vyplní podle úrody (vinice – wine.md, Co hráč vidí): tyto zeleně
   * (svah ke slunci), ostatní povolené žlutě, `blockedCells` červeně. Bez údaje se vyplňuje
   * podle zakázaných a varovaných čtverců.
   */
  sunCells?: readonly TileCell[];
  /** Cena prošlé stavby, jinak null. */
  cost: PlacementCost | null;
  /**
   * Náhled obrysu (opevnění): uzavřené lomené čáry vnějšího okraje a obdélníky pásu, které se
   * kreslí čarou, a brány (krátké úsečky na okraji).
   */
  outline?: readonly (readonly FortPoint[])[];
  gates?: readonly (readonly FortPoint[])[];
  /** Místo problému neprošlého opevnění – čáry, které scéna nakreslí červeně (`problemMarks`). */
  problem?: readonly (readonly FortPoint[])[];
  /** Cesta ven kolem otevřené hradby, která ves neuzavírá – scéna ji zvýrazní žlutě. */
  leak?: readonly (readonly FortPoint[])[];
}

/** Kontrola obvodu opevnění z bodů – jako u stavby po čtvercích, jen bez čtverců. */
export type FortPointsCheck = Omit<SquaresCheck, 'blockedCells' | 'warningCells' | 'sunCells'>;

/** Co kontrola stavby po čtvercích ví o vsi navíc – dřevo vsi (klády a stromy ke kácení). */
export interface SquaresContext {
  woodSupply: number;
  /** Kámen vsi pro opevnění (hromady a lom); bez údaje žádný. */
  stoneSupply?: FortStoneSupply;
  /** Opevnění z bodů: body jsou otevřená čára (hradba přes šíji), ne obvod. */
  open?: boolean;
  /** Opevnění z bodů: rychlý náhled při tažení bodu – bez uzávěry (útočiště a cesta ven). */
  quick?: boolean;
  /** Den hry – které mosty stojí (průchody uzávěry otevřené hradby). */
  day?: number;
}

/** Kontrola obydlí: projde? a u prošlého umístění cena (práce a stromy ke kácení). */
export type FootprintCheck = PlacementCheck & { cost: PlacementCost | null };
/** Kontrola obydlí na pozemku – navíc poloha domu na něm (null = pozemek neprošel). */
export type PlotCheck = FootprintCheck & { position: Position | null };
/** Kontrola mostu: projde? a u prošlého umístění cena a most (konce na březích) pro duch a staveniště. */
export type BridgeCheck = FootprintCheck & { span: BridgeSpan | null };

/**
 * Druh stavby v katalogu staveb webu – stavby jádra (`BuildKind`, cena v `BUILD_COSTS`) a opevnění,
 * které cenu nemá pevnou: počítá se podle délky obvodu (`fortificationCost`), proto `BuildKind`
 * v jádru zůstává beze změny (Ú5.6) a opevnění je jen záznam katalogu s vlastní kontrolou.
 */
export type WebBuildKind =
  | BuildKind
  | 'fortification'
  | 'dwelling'
  | 'manor'
  | 'sacred-hub'
  | 'bridge-hub'
  | 'craft-hub'
  | 'stone-bridge'
  | ChurchBuildKind;

interface BuildItemBase {
  kind: WebBuildKind;
  /**
   * Stavba je jen druhem rozcestníku (obydlí: zemnice, polozemnice, nadzemní dům jsou druhy
   * rozcestníku `dwelling`; modla, svatyně a kostely jsou druhy rozcestníku `sacred-hub`; řemeslné
   * dílny druhy rozcestníku `craft-hub`) – v mřížce staveb nemá vlastní tlačítko, zkratka ale
   * vybere druh rovnou.
   */
  hubOf?: 'dwelling' | 'sacred-hub' | 'bridge-hub' | 'craft-hub';
  name: string;
  /** Soubor v `public/icons/build/` bez přípony. */
  icon: string;
  /** `KeyboardEvent.code` zkratky. */
  hotkey: string;
  hotkeyLabel: string;
}

/**
 * Stavba v mřížce staveb. `footprint` = půdorys u kurzoru (duch obydlí, otáčí se), `plot` =
 * pozemek na políčku pod kurzorem (polozemnice – varianty, kde na něm dům stojí), `squares` =
 * malování po čtvercích políček jako pole.
 */
export type BuildItem =
  | (BuildItemBase & {
      placement: 'footprint';
      /** Model a půdorys ducha. */
      dwellingType: BuildableDwellingType;
      /** `woodLogs` = klády na hromadě v kusech (`VillageView.woodLogs`) – pro cenu dřeva. */
      check(
        landscape: Landscape,
        village: PlacementVillage,
        position: Position,
        woodLogs: number,
      ): FootprintCheck;
    })
  | (BuildItemBase & {
      placement: 'plot';
      /** Model ducha domu. */
      dwellingType: BuildableDwellingType;
      check(
        landscape: Landscape,
        village: PlacementVillage,
        plot: DwellingPlot,
        woodLogs: number,
      ): PlotCheck;
    })
  | (BuildItemBase & {
      /**
       * Dvorec vojvody při založení vsi (trade.md – Dvůr od prvního dne): pozemek dvou políček –
       * dům a dvůr vedle něj; `position` prošlého umístění je poloha domu (stojí tam zemnice).
       */
      placement: 'manor';
      /** `type` – druh dvorce ve vsi bez dvorce (`BuildOption.dwellingType`); při založení zemnice. */
      check(
        landscape: Landscape,
        village: PlacementVillage,
        plot: DwellingPlot,
        woodLogs: number,
        type?: ManorDwellingType,
      ): PlotCheck;
    })
  | (BuildItemBase & {
      placement: 'squares';
      /**
       * Stavba jde natáčet ve vlastní mřížce (pole, sad – fields.md, Natočené stavby); hřbitov
       * a ohrada leží v mřížce krajiny.
       */
      rotatable?: boolean;
      /**
       * Druhy stavby (ohrada – druh zvířat, oxen.md): tlačítko stavby je jen rozcestník, mřížka
       * staveb po kliknutí nabídne druhy a malování začne s vybraným; `check` pak dostane id druhu
       * (`variant`).
       */
      variants?: readonly SquaresVariant[];
      check(
        landscape: Landscape,
        village: PlacementVillage,
        cells: TileCell[],
        grid?: SquareGrid,
        variant?: string,
        context?: SquaresContext,
      ): SquaresCheck;
    })
  | (BuildItemBase & {
      /**
       * Obvod z bodů (opevnění – fortifications.md, Obvod): hra obvod navrhne (`propose`), hráč
       * body táhne, přidává a ubírá; tlačítko je rozcestník druhů (`variants`).
       */
      placement: 'fort-points';
      variants: readonly SquaresVariant[];
      /** Návrh obvodu druhu `variant` – kolem jádra vsi, bez jádra kruh u bodu `at` (kurzor). */
      propose(
        landscape: Landscape,
        village: PlacementVillage,
        at: { x: number; z: number },
        variant?: string,
        grainPits?: readonly { x: number; z: number }[],
      ): FortEditPoint[];
      check(
        landscape: Landscape,
        village: PlacementVillage,
        points: readonly FortEditPoint[],
        variant?: string,
        context?: SquaresContext,
      ): FortPointsCheck;
    })
  | (BuildItemBase & {
      /**
       * Rozcestník obydlí: tlačítko mřížky otevře druhy (zemnice, polozemnice, nadzemní dům –
       * `DWELLING_VARIANTS`); druh spustí umisťování stavby `buildItem(variant)`. Zkratky druhů
       * (Z, X, 1) vybírají druh rovnou, rozcestník vlastní zkratku nemá.
       */
      placement: 'dwellings';
      variants: readonly SquaresVariant[];
    })
  | (BuildItemBase & {
      /**
       * Rozcestník posvátných míst (Martin 16. 11. 2026: „sluč sakrální stavby do jedné ikony,
       * jako je třeba obytný dům“): modla, svatyně a po křtu malý a velký kostel (`SACRED_VARIANTS`,
       * id druhu = druh stavby); druh spustí umisťování stavby `buildItem(variant)`. Zkratky druhů
       * (N, M, I, Y) vybírají druh rovnou, rozcestník vlastní zkratku nemá.
       */
      placement: 'sacred-hub';
      variants: readonly SquaresVariant[];
    })
  | (BuildItemBase & {
      /**
       * Rozcestník Řemesla (Martin 10. 12. 2026: „sjednoť všechny stavby řemeslníků pod jednu
       * ikonku, už je jich moc“): řemeslné dílny (`CRAFT_VARIANTS`, id druhu = řemeslo). Řemeslo
       * z rozcestníku udělá totéž co dřív jeho tlačítko – staví rovnou, nebo otevře druhy dílny
       * (`workshopChoice`). Zkratky řemesel (F, G, H, T, 3, 4, 5) vybírají řemeslo rovnou,
       * rozcestník vlastní zkratku nemá.
       */
      placement: 'craft-hub';
      variants: readonly SquaresVariant[];
    })
  | (BuildItemBase & {
      /** Modla nebo svatyně – čtvercový půdorys u kurzoru (otáčí se jako obydlí). */
      placement: 'sacred';
      sacredKind: SacredBuildingKind;
      check(landscape: Landscape, village: PlacementVillage, position: Position): FootprintCheck;
    })
  | (BuildItemBase & {
      /** Řemeslná dílna (crafts.md) – volně u kurzoru jako zemnice, uhlíř i s milířem. */
      placement: 'workshop';
      craft: Craft;
      /** Dnešní obydlí, na kterém dílna stojí (půdorys, jáma) – bez rozcestníku. */
      dwellingType: DwellingType;
      /**
       * Rozcestník řemesla od roku 750 (`WORKSHOP_VARIANTS` – workshops.md): dnešní dílna,
       * vypletená a roubená; `check` dostane vybraný druh (`type`), bez něj dnešní dílnu.
       */
      variants: readonly (SquaresVariant & { id: BuildableDwellingType })[];
      check(
        landscape: Landscape,
        village: PlacementVillage,
        position: Position,
        woodLogs: number,
        type?: BuildableDwellingType,
      ): FootprintCheck;
    })
  | (BuildItemBase & {
      /**
       * Humno (production-chains.md – Humno) – obdélníkový půdorys u kurzoru (otáčí se jako
       * obydlí), volně jako dílna.
       */
      placement: 'threshing-floor';
      check(
        landscape: Landscape,
        village: PlacementVillage,
        position: Position,
        woodLogs: number,
      ): FootprintCheck;
    })
  | (BuildItemBase & {
      /**
       * Molo (boats.md – Molo jen u vsi) – pevný konec na břehu řeky kostry u kurzoru, natočení
       * k vodě dopočítá doména (`position` prošlé kontroly); [ a ] nic neotáčejí.
       */
      placement: 'pier';
      check(
        landscape: Landscape,
        village: PlacementVillage,
        position: Position,
        woodLogs: number,
      ): FootprintCheck & { position?: Position };
    })
  | (BuildItemBase & {
      /** Rozcestník mostů (Martin 5. 12. 2026): druhy dřevěný a kamenný (`BRIDGE_VARIANTS`). */
      placement: 'bridge-hub';
      variants: readonly SquaresVariant[];
    })
  | (BuildItemBase & {
      /**
       * Most (bridges.md – Umístění): klik na vodní tok, osa kolmo k toku natočená klávesami [ a ]
       * (nejvýš `BRIDGE_TURN_MAX_DEG`); konce na březích dopočítá `bridgeSpanAt`. Dřevěný
       * (`bridge`) a kamenný (`stone-bridge`) jsou druhy rozcestníku `bridge-hub` (zkratky 8 a 9
       * vybírají druh rovnou); dokud ves kamenný most nezná, rozcestník v nabídce není a dřevěný
       * most je tlačítko sám.
       */
      placement: 'bridge';
      bridge: BridgeKind;
      check(
        landscape: Landscape,
        village: PlacementVillage,
        x: number,
        z: number,
        turnDeg: number,
        woodLogs: number,
      ): BridgeCheck;
    })
  | (BuildItemBase & {
      /** Lom (fortifications.md – Kámen) – jen na skalním výchozu, značka u kurzoru. */
      placement: 'quarry';
      check(landscape: Landscape, village: PlacementVillage, position: Position): FootprintCheck;
    })
  | (BuildItemBase & {
      /**
       * Kostel (churches.md – Stavba) – malý, nebo velký typ okruhu huti (`churchTypesFor`); tah
       * od vstupu ke kněžišti, rozměry v panelu u potvrzení. Ikona a název podle typu dává
       * nabídka (`BuildOption.look`).
       */
      placement: 'church';
      size: 'small' | 'large';
      check(
        landscape: Landscape,
        village: PlacementVillage,
        type: ChurchType,
        dims: ChurchDims,
        position: Position,
      ): FootprintCheck;
    });

/** Názvy typů kostela (churches.md – Typy podle okruhu huti) – popisek tlačítka a panelu. */
export const CHURCH_TYPE_NAMES: Record<ChurchType, string> = {
  chancel: 'Kostel s pravoúhlým kněžištěm',
  apse: 'Kostel s apsidou',
  rotunda: 'Rotunda se dvěma apsidami',
  basilica: 'Trojlodní bazilika',
};

/** Ikona typu kostela (`public/icons/build/kostel-<typ>.png`, render z Blenderu). */
export function churchIcon(type: ChurchType): string {
  return `kostel-${type}`;
}

/**
 * Kostel v nabídce staveb (churches.md – Stavba): kontrola místa `checkChurchPlacement` jako na
 * serveru a cena u kurzoru z rozměrů (`churchPlacementCost`) – bez ceny předem, materiál vzniká
 * prací vsi. Zkratky I (malý) a Y (velký) – volné klávesy (návrh Clauda).
 */
const church = (
  kind: ChurchBuildKind,
  size: 'small' | 'large',
  name: string,
  icon: ChurchType,
  hotkeyLabel: string,
): BuildItem => ({
  kind,
  hubOf: 'sacred-hub',
  name,
  icon: churchIcon(icon),
  hotkey: `Key${hotkeyLabel}`,
  hotkeyLabel,
  placement: 'church',
  size,
  check: (landscape, village, type, dims, position) => {
    const check = checkChurchPlacement(landscape, village, type, dims, position);
    return {
      ok: check.ok,
      reason: check.reason,
      ...(check.ok && check.warning ? { warning: check.warning } : {}),
      cost: check.ok ? churchPlacementCost(type, dims, check.obstacleCost) : null,
    };
  },
});

/**
 * `KeyboardEvent.code` zkratky: písmeno `KeyX`, číslice `Digit1` (nadzemní dům), `Digit2` (vypletený
 * dům), `Digit3`–`Digit5` (dílny zlata), `Digit6` (molo) a `Digit0` (lukař) – písmena jsou obsazená.
 */
const hotkeyCode = (label: string): string =>
  /^\d$/.test(label) ? `Digit${label}` : `Key${label}`;

const dwelling = (kind: BuildableDwellingType, name: string, hotkeyLabel: string): BuildItem => {
  const base = {
    kind,
    name,
    icon: kind,
    hotkey: hotkeyCode(hotkeyLabel),
    hotkeyLabel,
    hubOf: 'dwelling' as const,
  };
  if (PLOT_TYPES[kind]) {
    return {
      ...base,
      placement: 'plot',
      dwellingType: kind,
      check: (landscape, village, plot, woodLogs) => {
        const check = checkPlotPlacement(landscape, village, kind, plot);
        return {
          ...check,
          cost:
            check.ok && check.position
              ? dwellingPlacementCost(landscape, village, kind, check.position, check, woodLogs)
              : null,
        };
      },
    };
  }
  return {
    ...base,
    placement: 'footprint',
    dwellingType: kind,
    check: (landscape, village, position, woodLogs) => {
      const check = checkDwellingPlacement(landscape, village, kind, position);
      return {
        ...check,
        cost: check.ok
          ? dwellingPlacementCost(landscape, village, kind, position, check, woodLogs)
          : null,
      };
    },
  };
};

/** Cena prošlé stavby po čtvercích – jen práce (pole, sad ani hřbitov nechtějí dřevo). */
const squaresCost = (check: PlacementCheck, laborManDays: number): PlacementCost | null =>
  check.ok ? { laborManDays, trees: 0 } : null;

/** Cena pole u kurzoru: práce a čtverce lesa, které se kácí, suší a pálí (díl se `standing`, jako v `createField`). */
const fieldCost = (
  check: PlacementCheck,
  laborManDays: number,
  parts: readonly { surface: string; standing?: unknown }[],
): PlacementCost | null => {
  const cost = squaresCost(check, laborManDays);
  const burn = parts.filter((p) => p.surface === 'forest' && p.standing !== undefined).length;
  return cost && burn > 0 ? { ...cost, burn } : cost;
};

/**
 * Cena obydlí u kurzoru: práce celkem jako při zahájení stavby (`dwellingLaborManDays` –
 * stavba, překážky na vyklízené ploše a kácení) a kolik stromů se skácí, když klády na hromadě
 * (i ze stromů vyklízené plochy) nestačí – nejbližší dospělé stromy jako na serveru
 * (`planDwellingWoodFrom`). Stromy, které už patří jiným stavbám, zná jen server
 * (`PlacementVillage.reservedTrees`, díly a čtverce ve stavbě) – kácení pak u kurzoru může
 * vyjít o kousek blíž (vzdálenostní přirážka), počet stromů sedí. `obstacles` = vrstva
 * překážek krajiny (jako u `checkDwellingPlacement`).
 */
export function dwellingPlacementCost(
  landscape: Landscape,
  village: PlacementVillage,
  type: DwellingType,
  position: Position,
  check: Pick<DwellingPlacementCheck, 'obstacleCost' | 'obstacleIds' | 'clearedTrees'>,
  woodLogs: number,
  obstacles: ObstacleLayer = obstaclesOf(landscape),
): PlacementCost {
  const plan = planDwellingWoodFrom(
    type,
    position,
    {
      logs: woodLogs,
      changes: () => village.obstacleChanges ?? NO_OBSTACLE_CHANGES,
      claimed: () => new Set(village.reservedTrees ?? []),
    },
    {
      obstacles,
      clearedTrees: check.clearedTrees,
      clearedIds: check.obstacleIds,
      // kácení chůzí po pevných cestách jako na serveru (roads.md)
      walk: placementWalk(landscape, village),
    },
  );
  return {
    laborManDays: dwellingLaborManDays(type, check.obstacleCost, plan),
    trees: plan.fell.length,
  };
}

/**
 * Cena řemeslné dílny u kurzoru – jako u obydlí (`dwellingPlacementCost`), jen dřevo a práce
 * dílny (+ 30 %, crafts.md) a překážky i kolem milíře.
 */
export function workshopPlacementCost(
  landscape: Landscape,
  village: PlacementVillage,
  craft: Craft,
  position: Position,
  check: Pick<DwellingPlacementCheck, 'obstacleCost' | 'obstacleIds' | 'clearedTrees'>,
  woodLogs: number,
  obstacles: ObstacleLayer = obstaclesOf(landscape),
  type: DwellingType = CRAFT_BASE[craft],
): PlacementCost {
  const plan = planDwellingWoodFrom(
    type,
    position,
    {
      logs: woodLogs,
      changes: () => village.obstacleChanges ?? NO_OBSTACLE_CHANGES,
      claimed: () => new Set(village.reservedTrees ?? []),
    },
    {
      obstacles,
      clearedTrees: check.clearedTrees,
      clearedIds: check.obstacleIds,
      trees: workshopTrees(craft, type),
      walk: placementWalk(landscape, village),
    },
  );
  return {
    laborManDays: workshopLaborManDays(craft, check.obstacleCost, plan, type),
    trees: plan.fell.length,
  };
}

/**
 * Druhy řemeslné dílny v rozcestníku (workshops.md): dnešní dílna (polozemnice, u uhlíře zemnice),
 * vypletená a roubená; ikony `build/<model>-<druh>` – model dílny je ikona řemesla (`icon`).
 * Dostupnost a důvod zašednutí („Zatím neznámé“) dává nabídka staveb
 * (`BuildOption.variants`).
 */
export function WORKSHOP_VARIANTS(
  craft: Craft,
): readonly (SquaresVariant & { id: BuildableDwellingType })[] {
  const model = WORKSHOP_ICONS[craft];
  return [
    {
      id: CRAFT_BASE[craft] as BuildableDwellingType,
      icon: `build/${model}`,
      name: CRAFT_BASE[craft] === 'zemnice' ? 'Zemnice' : 'Polozemnice',
    },
    { id: 'vypleteny', icon: `build/${model}-vypleteny`, name: 'Vypletená' },
    { id: 'srub', icon: `build/${model}-srub`, name: 'Roubená' },
  ];
}

/**
 * Co udělá tlačítko nebo klávesa řemesla (workshops.md): dokud ves nezná ani vypletenou dílnu
 * (`option.variants.vypleteny.blocked`), staví rovnou dnešní dílnu – jako rozcestník obydlí
 * s jediným druhem; pak otevře rozcestník (`hub`), druh z rozcestníku spustí umisťování
 * (`start`). Neznámý nebo zašedlý druh (ruční volání) nejde (`denied`).
 */
export function workshopChoice(
  item: BuildItem & { placement: 'workshop' },
  option: { variants?: BuildOption['variants'] } | null | undefined,
  variant?: string,
): { kind: 'hub' } | { kind: 'start'; type: BuildableDwellingType } | { kind: 'denied' } {
  // nadzemní druhy, které ves zná (neznámé nabídka staveb vynechá – Martin 5. 12. 2026); bez nich
  // je dílna jediný druh a tlačítko i klávesa staví rovnou
  const known = Object.values(option?.variants ?? {});
  const hubOpen = known.some((v) => v.blocked === null);
  if (variant === undefined) {
    return hubOpen ? { kind: 'hub' } : { kind: 'start', type: item.variants[0]!.id };
  }
  const chosen = item.variants.find((v) => v.id === variant);
  const own = option?.variants?.[variant];
  const base = variant === item.variants[0]!.id;
  if (!chosen || (!base && (!own || own.blocked))) return { kind: 'denied' };
  return { kind: 'start', type: chosen.id };
}

/** Ikona řemesla v mřížce staveb (model dílny) – základ ikon druhů. */
const WORKSHOP_ICONS: Readonly<Record<Craft, string>> = {
  potter: 'hrncir',
  smith: 'kovar',
  burner: 'uhlir',
  carpenter: 'tesar',
  panner: 'ryzovnik',
  jeweller: 'sperkar',
  minter: 'mincovna',
  // archery.md – lukař: dílna tesaře s odznakem luku, dokud nebude vlastní model (plán luku, Úloha 14)
  bowyer: 'lukar',
};

const workshop = (
  craft: Craft,
  name: string,
  icon: string,
  hotkeyLabel: string,
): BuildItem & { placement: 'workshop' } => ({
  kind: craft,
  hubOf: 'craft-hub',
  name,
  icon,
  hotkey: hotkeyCode(hotkeyLabel),
  hotkeyLabel,
  placement: 'workshop',
  craft,
  dwellingType: CRAFT_BASE[craft],
  variants: WORKSHOP_VARIANTS(craft),
  check: (landscape, village, position, woodLogs, type) => {
    const obstacles = obstaclesOf(landscape);
    const house = type === 'vypleteny' || type === 'srub' ? type : undefined;
    const check = checkWorkshopPlacement(landscape, village, craft, position, obstacles, house);
    return {
      ...check,
      cost: check.ok
        ? workshopPlacementCost(
            landscape,
            village,
            craft,
            position,
            check,
            woodLogs,
            obstacles,
            house ?? CRAFT_BASE[craft],
          )
        : null,
    };
  },
});

/**
 * Cena modly nebo svatyně u kurzoru: práce celkem jako při zahájení stavby (`sacredLaborManDays`
 * – stavba, překážky na půdorysu a kácení dubů) a kolik dubů se skácí – nejbližší dospělé duby
 * jako na serveru (`planSacredWood`). Duby jiných staveb zná jen server (jako u obydlí).
 */
export function sacredPlacementCost(
  village: PlacementVillage,
  kind: SacredBuildingKind,
  position: Position,
  check: Pick<SacredPlacementCheck, 'obstacleCost' | 'obstacleIds'>,
  obstacles: ObstacleLayer,
  walk?: Walk,
): PlacementCost {
  const plan = planSacredWood(
    kind,
    position,
    {
      changes: () => village.obstacleChanges ?? NO_OBSTACLE_CHANGES,
      claimed: () => new Set(village.reservedTrees ?? []),
    },
    { obstacles, clearedIds: check.obstacleIds, ...(walk ? { walk } : {}) },
  );
  return {
    laborManDays: sacredLaborManDays(kind, check.obstacleCost, plan),
    trees: 0,
    oaks: plan.fell.length,
  };
}

const sacred = (
  kind: SacredBuildingKind,
  name: string,
  icon: string,
  hotkeyLabel: string,
): BuildItem & { placement: 'sacred' } => ({
  kind,
  hubOf: 'sacred-hub',
  name,
  icon,
  hotkey: `Key${hotkeyLabel}`,
  hotkeyLabel,
  placement: 'sacred',
  sacredKind: kind,
  check: (landscape, village, position) => {
    const obstacles = obstaclesOf(landscape);
    const check = checkSacredBuildingPlacement(landscape, village, kind, position, obstacles);
    return {
      ...check,
      cost: check.ok
        ? sacredPlacementCost(
            village,
            kind,
            position,
            check,
            obstacles,
            placementWalk(landscape, village),
          )
        : null,
    };
  },
});

/**
 * Cena humna u kurzoru: práce celkem jako při zahájení stavby (`threshingFloorLaborManDays` –
 * stavba, překážky a les pod půdorysem a kácení) a kolik stromů se skácí, když klády na hromadě
 * nestačí – nejbližší dospělé stromy jako na serveru (`planThreshingFloorWoodFrom`; stromy
 * jiných staveb zná jen server – jako u obydlí).
 */
export function threshingFloorPlacementCost(
  landscape: Landscape,
  village: PlacementVillage,
  position: Position,
  check: Pick<ThreshingFloorPlacementCheck, 'obstacleCost' | 'obstacleIds' | 'clearedTrees'>,
  woodLogs: number,
  obstacles: ObstacleLayer = obstaclesOf(landscape),
): PlacementCost {
  const plan = planThreshingFloorWoodFrom(
    position,
    {
      logs: woodLogs,
      changes: () => village.obstacleChanges ?? NO_OBSTACLE_CHANGES,
      claimed: () => new Set(village.reservedTrees ?? []),
    },
    {
      obstacles,
      clearedTrees: check.clearedTrees,
      clearedIds: check.obstacleIds,
      walk: placementWalk(landscape, village),
    },
  );
  return {
    laborManDays: threshingFloorLaborManDays(check.obstacleCost, plan),
    trees: plan.fell.length,
  };
}

/** Humno (production-chains.md – Humno) – půdorys u kurzoru, zkratka K. */
const THRESHING_FLOOR: BuildItem & { placement: 'threshing-floor' } = {
  kind: 'threshing-floor',
  name: 'Humno',
  icon: 'humno',
  hotkey: 'KeyK',
  hotkeyLabel: 'K',
  placement: 'threshing-floor',
  check: (landscape, village, position, woodLogs) => {
    const obstacles = obstaclesOf(landscape);
    const check = checkThreshingFloorPlacement(landscape, village, position, obstacles);
    return {
      ...check,
      cost: check.ok
        ? threshingFloorPlacementCost(landscape, village, position, check, woodLogs, obstacles)
        : null,
    };
  },
};

/**
 * Cena mola u kurzoru: práce celkem jako při zahájení stavby (`pierLaborManDays` – stavba,
 * překážky a les pod pevnou částí a kácení) a kolik stromů se skácí, když klády na hromadě
 * nestačí (`planPierWoodFrom`) – jako humno.
 */
export function pierPlacementCost(
  landscape: Landscape,
  village: PlacementVillage,
  position: Position,
  check: Pick<PierPlacementCheck, 'obstacleCost' | 'obstacleIds' | 'clearedTrees'>,
  woodLogs: number,
  obstacles: ObstacleLayer = obstaclesOf(landscape),
): PlacementCost {
  const plan = planPierWoodFrom(
    position,
    {
      logs: woodLogs,
      changes: () => village.obstacleChanges ?? NO_OBSTACLE_CHANGES,
      claimed: () => new Set(village.reservedTrees ?? []),
    },
    {
      obstacles,
      clearedTrees: check.clearedTrees,
      clearedIds: check.obstacleIds,
      walk: placementWalk(landscape, village),
    },
  );
  return {
    laborManDays: pierLaborManDays(check.obstacleCost, plan),
    trees: plan.fell.length,
  };
}

/**
 * Molo (boats.md – Molo jen u vsi) – bod na břehu řeky u kurzoru, zkratka 6. Bez řeky kostry
 * na mapě je tlačítko zašedlé (`VillageView.build.pier.blocked`).
 */
const PIER_ITEM: BuildItem & { placement: 'pier' } = {
  kind: 'pier',
  name: 'Molo',
  icon: 'molo',
  hotkey: hotkeyCode('6'),
  hotkeyLabel: '6',
  placement: 'pier',
  check: (landscape, village, position, woodLogs) => {
    const obstacles = obstaclesOf(landscape);
    const check = checkPierPlacement(landscape, village, position, obstacles);
    const placed = check.position;
    return {
      ...check,
      cost:
        check.ok && placed
          ? pierPlacementCost(landscape, village, placed, check, woodLogs, obstacles)
          : null,
    };
  },
};

/** Krok natočení mostu klávesou [ a ] (stupně) – meze `BRIDGE_TURN_MAX_DEG`. */
export const BRIDGE_TURN_STEP_DEG = 5;

/**
 * Cena mostu u kurzoru (bridges.md – Cena): dřevěný – práce jako při zahájení stavby
 * (`bridgeLaborManDays` – stavba, překážky pod pásem a kácení klád, když na hromadě nestačí)
 * a stromy ke kácení; kamenný – práce na metr délky (`stoneBridgeManDaysPerM`) a překážky pod
 * pásem, materiál (zdivo, vápno, skruž) se vozí z lomu a pálí během stavby, bez kácení předem.
 */
export function bridgePlacementCost(
  landscape: Landscape,
  village: PlacementVillage,
  kind: BridgeKind,
  span: BridgeSpan,
  check: Pick<SacredPlacementCheck, 'obstacleCost' | 'obstacleIds' | 'clearedTrees'>,
  woodLogs: number,
  obstacles: ObstacleLayer = obstaclesOf(landscape),
): PlacementCost {
  if (kind === 'stone') {
    return {
      laborManDays: bridgeLengthM(span.ends) * stoneBridgeManDaysPerM() + check.obstacleCost,
      trees: 0,
    };
  }
  const site = { kind, ends: span.ends };
  const plan = planBridgeWoodFrom(
    site,
    {
      logs: woodLogs,
      changes: () => village.obstacleChanges ?? NO_OBSTACLE_CHANGES,
      claimed: () => new Set(village.reservedTrees ?? []),
    },
    {
      obstacles,
      clearedTrees: check.clearedTrees,
      clearedIds: check.obstacleIds,
      walk: placementWalk(landscape, village),
    },
  );
  return {
    laborManDays: bridgeLaborManDays(site, check.obstacleCost, plan),
    trees: plan.fell.length,
  };
}

/** Most druhu `bridge` – druh rozcestníku mostů, zkratka 8 (dřevěný) a 9 (kamenný). */
function bridgeItem(bridge: BridgeKind): BuildItem & { placement: 'bridge' } {
  const wood = bridge === 'wood';
  return {
    kind: wood ? 'bridge' : 'stone-bridge',
    hubOf: 'bridge-hub',
    name: wood ? 'Dřevěný most' : 'Kamenný most',
    icon: wood ? 'most' : 'most-kamenny',
    hotkey: hotkeyCode(wood ? '8' : '9'),
    hotkeyLabel: wood ? '8' : '9',
    placement: 'bridge',
    bridge,
    check: (landscape, village, x, z, turnDeg, woodLogs) => {
      const obstacles = obstaclesOf(landscape);
      const span = bridgeSpanAt(landscape, x, z, turnDeg);
      const check = checkBridgePlacement(landscape, village, span, obstacles);
      return {
        ...check,
        span,
        cost:
          check.ok && span
            ? bridgePlacementCost(landscape, village, bridge, span, check, woodLogs, obstacles)
            : null,
      };
    },
  };
}

/**
 * Lom (fortifications.md – Kámen; Martin 8. 11. 2026) – rovná plocha do 50 m od skalního výchozu
 * (Lom jako plocha u skal, Martin 14. 11. 2026), u výchozu jeden; cena u kurzoru je práce stavby
 * (bez dřeva), zkratka L. Bez výchozu na mapě je tlačítko zašedlé (`VillageView.build.quarry.blocked`).
 */
const QUARRY: BuildItem & { placement: 'quarry' } = {
  kind: 'quarry',
  name: 'Lom',
  icon: 'lom',
  hotkey: 'KeyL',
  hotkeyLabel: 'L',
  placement: 'quarry',
  check: (landscape, village, position) => {
    const check = checkQuarryPlacement(landscape, village, position, obstaclesOf(landscape));
    return {
      ok: check.ok,
      reason: check.reason,
      cost: check.ok ? { laborManDays: STONE.quarryLaborManDays, trees: 0 } : null,
    };
  },
};

/**
 * Druhy ohrady v pořadí rozcestníku mřížky staveb (oxen.md – Ohrady podle druhu): ovce, kozy, prasata,
 * skot, voli (ohrada volů – oxen.md, Ohrada volů; v kódu druh `team`), koně (ohrada koní – horses.md) –
 * ikony zvířat
 * (`public/icons/resources/`).
 */
export const PEN_VARIANTS: readonly (SquaresVariant & { id: PenSpecies })[] = [
  { id: 'sheep', icon: 'sheep', name: 'Ovce' },
  { id: 'goat', icon: 'goat', name: 'Kozy' },
  { id: 'pig', icon: 'pig', name: 'Prasata' },
  { id: 'cattle', icon: 'cow', name: 'Skot' },
  { id: 'team', icon: 'ox', name: 'Voli' },
  { id: 'horse', icon: 'horse', name: 'Koně' },
];

/** Název ohrady podle druhu – portrét panelu (oxen.md – Ohrady podle druhu). */
export const PEN_NAMES: Record<PenSpecies, string> = {
  sheep: 'Ohrada ovcí',
  goat: 'Ohrada koz',
  pig: 'Ohrada prasat',
  cattle: 'Ohrada skotu',
  team: 'Ohrada volů',
  horse: 'Ohrada koní',
};

/** Ikona a název zvířat ohrady podle druhu (ikony `public/icons/resources/`). */
export function penVariant(species: PenSpecies): SquaresVariant {
  return PEN_VARIANTS.find((v) => v.id === species) ?? PEN_VARIANTS[0]!;
}

/**
 * Název druhu stavby v rozcestníku mřížky staveb – u ohrady „Ohrada ovcí“ (`PEN_NAMES`), jinak
 * název stavby a druhu.
 */
export function buildVariantName(item: BuildItem, variant: SquaresVariant): string {
  if (item.kind === 'pen') return PEN_NAMES[penVariantSpecies(variant.id)];
  if (
    item.kind === 'fortification' ||
    item.kind === 'dwelling' ||
    item.kind === 'sacred-hub' ||
    item.kind === 'craft-hub'
  ) {
    return variant.name;
  }
  return `${item.name} – ${variant.name}`;
}

/** Druh ohrady z id druhu stavby (bez údaje nebo neznámý první – ovce). */
export function penVariantSpecies(variant: string | undefined): PenSpecies {
  return PEN_VARIANTS.find((v) => v.id === variant)?.id ?? PEN_VARIANTS[0]!.id;
}

/**
 * Druhy opevnění v pořadí rozcestníku mřížky staveb (fortifications.md – Rozhraní; Hradby a obrana
 * – Druhy): plot, palisáda, roštová a komorová hradba, val – ikony `public/icons/resources/fort-*`.
 * Palisáda s ochozem vzniká jen vylepšením palisády, v rozcestníku není.
 */
export const FORT_VARIANTS: readonly (SquaresVariant & { id: FortKind })[] = [
  { id: 'fence', icon: 'fort-fence', name: 'Polský plot' },
  { id: 'palisade', icon: 'fort-palisade', name: 'Palisáda' },
  { id: 'crib', icon: 'fort-crib', name: 'Roštová hradba' },
  { id: 'chamber', icon: 'fort-chamber', name: 'Komorová hradba' },
  { id: 'rampart', icon: 'fort-rampart', name: 'Val s příkopem' },
];

/**
 * Druhy opevnění, které ves v den `day` ještě nezná (roštová a komorová hradba – novinky,
 * discoveries.md): id druhu → důvod u kurzoru. Počítá server do pohledu vsi
 * (`VillageView.blockedFortVariants`), rozcestník je jen zašedne stejným textem (`wallYearReason`).
 */
export function fortVariantsBlocked(
  day: number,
  known: Pick<VillageState, 'discoveries' | 'tidings'>,
): Record<string, string> {
  const blocked: Record<string, string> = {};
  for (const v of FORT_VARIANTS) {
    const reason = wallYearReason(v.id, day, known);
    if (reason) blocked[v.id] = reason;
  }
  return blocked;
}

/** Druh opevnění z id druhu stavby (bez údaje nebo neznámý – plot). */
export function fortVariantKind(variant: string | undefined): FortKind {
  return FORT_VARIANTS.find((v) => v.id === variant)?.id ?? FORT_VARIANTS[0]!.id;
}

/** Uzavřená lomená čára – první bod ještě jednou na konci. */
function closeLoop(points: readonly FortPoint[]): FortPoint[] {
  return points.length > 0 ? [...points, points[0]!] : [];
}

/** Délka brány v náhledu (m) – úsečka na okraji obvodu. */
const GATE_MARK_M = 4;

/** Kotva vsi pro bránu bez cesty – dvorec, jinak průměr poloh obydlí (jako `villageAnchor`). */
function villageAnchorOf(village: PlacementVillage): Position | { x: number; z: number } {
  const manor = village.dwellings.find((d) => isManorType(d.type));
  const list = manor ? [manor] : village.dwellings;
  if (list.length === 0) return { x: 0, z: 0 };
  return {
    x: list.reduce((sum, d) => sum + d.position.x, 0) / list.length,
    z: list.reduce((sum, d) => sum + d.position.z, 0) / list.length,
  };
}

/**
 * Kontrola obvodu opevnění z bodů `points` (fortifications.md – Obvod, Cena a stavba; Hradby
 * a obrana – Cena): umístění jako na serveru (`checkFortificationPlacement`), u prošlého cena podle
 * délky obvodu – člověkodny bez kácení a lámání, klády, kámen a útočiště (lidé); když ves nemá dost
 * dřeva (klády a stromy ke kácení), důvod „Chybí N klád.“, když nemá kámen na hromadách ani lom
 * ve skále, „Chybí N m³ kamene.“. Do náhledu patří obrys, pás, brány na cestách (`autoGates`)
 * a místo problému. `line.open` – body jsou otevřená čára (hradba přes šíji): útočiště je plocha,
 * kterou čára uzavírá s terénem a opevněními vsi (`fortLineEnclosure`); neuzavírá-li, umístění
 * projde s varováním `FORT_NOT_ENCLOSED` a náhled nese cestu ven (`leak`). `line.quick` (tažení
 * bodu) uzávěru nepočítá. Otevřená čára se kontroluje v pořadí bodů, v jakém ji založí server
 * (`fortLineFlipped` – vnitřek vpravo, vyhrazený pás na stejné straně); při tažení bodu podle
 * poslední spočítané uzávěry.
 */
export function fortPointsPlacement(
  landscape: Landscape,
  village: PlacementVillage,
  points: readonly FortEditPoint[],
  kind: FortKind,
  woodSupply: number,
  stoneSupply: FortStoneSupply = { m3: 0, quarry: false },
  line: { open?: boolean; quick?: boolean; day?: number } = {},
): FortPointsCheck {
  const open = line.open === true;
  const ordered = points.map(([x, z]): [number, number] => [x, z]);
  if (open && fortLineFlipped(landscape, village, points, kind, line.day, line.quick)) {
    ordered.reverse();
  }
  const check: FortPlacementCheck = checkFortificationPlacement(
    landscape,
    village,
    obstaclesOf(landscape),
    ordered,
    kind,
    undefined,
    undefined,
    undefined,
    open,
  );
  const outline = check.outline;
  const shape = outline ? fortShape(outline) : null;
  // vnitřní okraj pásu (poslední roh každého kusu pásu – `fortBandPieces`)
  const inner = shape ? shape.band.map((piece) => piece[piece.length - 1]!) : [];
  const preview = {
    ...(shape
      ? {
          // vnější okraj a vnitřní okraj pásu; otevřená čára bez uzavření, s čely na koncích
          outline: open
            ? [shape.outline, ...openBandEdges(shape.outline, shape.band)]
            : [shape.outline, closeLoop(inner)],
        }
      : {}),
  };
  if (!check.ok || !outline) {
    return { check, cost: null, ...preview, problem: problemMarks(check.where) };
  }
  const cost = fortificationCost(kind, outline.lengthM);
  const logs = Math.max(0, Math.ceil(cost.logs - 1e-9));
  const missing = logs - woodSupply - logsFromClearedTrees(check.clearedTrees);
  const missingStone = stoneSupply.quarry ? 0 : cost.stoneM3 - stoneSupply.m3;
  const roads = (village.walkRoads ?? []).map((r) => r.points);
  const gates = autoGates(outline, roads, villageAnchorOf(village)).map((g) => {
    const line = fortSegments(outline)[g.segment]!.line;
    const half = GATE_MARK_M / 2;
    return [
      [g.x - line.dx * half, g.z - line.dz * half],
      [g.x + line.dx * half, g.z + line.dz * half],
    ] as const;
  });
  const short = missing > 0 || missingStone > 1e-9;
  // otevřená čára: co uzavírá s terénem (útočiště), nebo kudy se dá obejít (varování a cesta ven)
  const enclosure =
    open && !short && !line.quick
      ? fortLineEnclosure(landscape, village, points, kind, outline, line.day)
      : null;
  const warning = check.warning ?? (enclosure && !enclosure.enclosed ? FORT_NOT_ENCLOSED : null);
  return {
    check:
      missing > 0
        ? { ok: false, reason: missingLogsText(missing) }
        : missingStone > 1e-9
          ? { ok: false, reason: FORT_NO_STONE(missingStone) }
          : warning
            ? { ok: true, reason: null, warning }
            : { ok: true, reason: null },
    cost: short
      ? null
      : {
          laborManDays: cost.laborManDays,
          trees: 0,
          logs,
          ...(cost.stoneM3 > 0 ? { stoneM3: Math.ceil(cost.stoneM3 - 1e-9) } : {}),
          refuge: refugePlaces(open ? (enclosure?.areaM2 ?? 0) : outline.innerAreaM2).people,
        },
    ...preview,
    gates,
    ...(enclosure?.leak ? { leak: [enclosure.leak] } : {}),
  };
}

/**
 * Vnitřní okraj pásu otevřené čáry a čela pásu na obou koncích – z kusů pásu (`fortBandPieces`:
 * čtyřúhelník, poslední roh leží na vnitřním okraji u konce kusu).
 */
function openBandEdges(
  outer: readonly FortPoint[],
  band: readonly (readonly FortPoint[])[],
): FortPoint[][] {
  const first = band[0];
  const last = band[band.length - 1];
  if (!first || !last || outer.length < 2) return [];
  const startIn = first[first.length - 2] ?? first[first.length - 1]!;
  const inner: FortPoint[] = [startIn, ...band.map((piece) => piece[piece.length - 1]!)];
  return [inner, [outer[0]!, inner[0]!], [outer[outer.length - 1]!, inner[inner.length - 1]!]];
}

/**
 * Uzávěra kandidáta otevřené hradby: uzavírá?, plocha útočiště (m²), kus cesty ven a strana čáry
 * (ve směru bodů), kde leží uzavřená plocha (`enclosedSide`; nic neuzavírá – null).
 */
interface FortLineEnclosure {
  enclosed: boolean;
  areaM2: number;
  leak: FortPoint[] | null;
  side: 'right' | 'left' | null;
}

/** Poslední spočítaná uzávěra kandidáta – potvrzení a překreslení stejných bodů ji nepočítá znovu. */
let lineEnclosureMemo: { key: string; value: FortLineEnclosure } | null = null;

/**
 * Co otevřená čára `points` druhu `kind` uzavírá spolu s terénem a opevněními vsi
 * (fortifications.md – Návrh hradby přes šíji): stejná uzávěra jako na serveru (`fortEnclosure`
 * s mosty a cestami vsi). Neuzavírá-li, kus cesty ven od strany ke dvorci (`fortLeakLine` – server
 * tam při založení vnitřek otočí, `orientOpenFort`). Výpočet trvá desítky ms – drží se poslední
 * výsledek podle bodů.
 */
export function fortLineEnclosure(
  landscape: Landscape,
  village: PlacementVillage,
  points: readonly FortEditPoint[],
  kind: FortKind,
  outline: { polyline: readonly (readonly [number, number])[] },
  day?: number,
): FortLineEnclosure {
  // pohled vsi pro umístění vzniká při každé kontrole znovu – klíč proto nese jen to, co uzávěru
  // mění: body, druh, den a počty opevnění, mostů a cest vsi
  const sizes = [village.fortifications, village.bridges, village.walkRoads].map(
    (list) => list?.length ?? 0,
  );
  const key = `${kind}|${day ?? ''}|${sizes.join(',')}|${points.map(([x, z]) => `${x},${z}`).join(';')}`;
  if (lineEnclosureMemo?.key === key) return lineEnclosureMemo.value;
  const candidate: Fortification = {
    id: -1,
    points: points.map(([x, z]): [number, number] => [x, z]),
    open: true,
    kind,
    segments: [],
    gates: [],
  };
  // uzávěra čte z opevnění jen tvar (`fortOutlineOf`) a `open` – pohled pro umístění je nese
  const forts = [...((village.fortifications ?? []) as unknown as Fortification[]), candidate];
  const enc = fortEnclosure(landscape, forts, {
    bridges: (village.bridges ?? [])
      .filter((b) => b.goneDay === undefined || day === undefined || day < b.goneDay)
      .map((b) => ({ ends: [b.ends[0], b.ends[1]] as [(typeof b.ends)[0], (typeof b.ends)[1]] })),
    roads: (village.walkRoads ?? []).map((r) => r.points.map((p) => ({ x: p.x, z: p.z }))),
  });
  const index = forts.length - 1;
  const enclosed = fortEnclosed(enc, index);
  const path = outline.polyline.map((p) => ({ x: p[0], z: p[1] }));
  const value: FortLineEnclosure = {
    enclosed,
    areaM2: enclosureAreaM2(enc, index),
    side: enclosedSide(enc, path),
    leak: enclosed
      ? null
      : fortLeakLine(enc, path, sideOfLine(path, villageAnchorOf(village)) ?? 'right'),
  };
  lineEnclosureMemo = { key, value };
  return value;
}

/**
 * Obrátí server otevřenou čáru `points` při založení (fortifications.md – Opevnění opřené o terén)?
 * Stejné pravidlo jako `orientOpenFort` jádra nad pohledem vsi pro umístění: vnitřek musí ležet
 * vpravo ve směru bodů – strana, kterou čára uzavírá s terénem a opevněními vsi (`enclosedSide`
 * téže uzávěry jako `fortLineEnclosure`), jinak strana ke dvorci (bez dvorce k průměru obydlí –
 * jádro bere sídlo vojvody, které pohled pro umístění nezná); ves bez obydlí a bod na čáře pořadí
 * nemění. Náhled i ohyb (`fortLineBend`) tak kontrolují čáru s vyhrazeným pásem na stejné straně
 * jako server. `quick` (tažení bodu) uzávěru nepočítá – vezme stranu poslední spočítané čáry
 * téhož druhu (čára před tažením), bez ní pořadí hráče.
 */
export function fortLineFlipped(
  landscape: Landscape,
  village: PlacementVillage,
  points: readonly FortEditPoint[],
  kind: FortKind,
  day?: number,
  quick = false,
): boolean {
  if (quick) return lineFlipMemo?.kind === kind && lineFlipMemo.flipped;
  const outline = fortificationOutline(
    points.map(([x, z]): [number, number] => [x, z]),
    kind,
    true,
  );
  if (!outline) return false;
  const path = outline.polyline.map((p) => ({ x: p[0], z: p[1] }));
  const side =
    fortLineEnclosure(landscape, village, points, kind, outline, day).side ??
    (village.dwellings.length > 0 ? sideOfLine(path, villageAnchorOf(village)) : null);
  const flipped = side === 'left';
  lineFlipMemo = { kind, flipped };
  return flipped;
}

/** Strana poslední čáry z `fortLineFlipped` – při tažení bodu se uzávěra nepočítá. */
let lineFlipMemo: { kind: FortKind; flipped: boolean } | null = null;

/** Zástupná zkratka rozcestníku obydlí – nic ji nespustí (druhy mají Z, X a 1). */
const NO_HOTKEY = 'None';

/**
 * Druhy obydlí v pořadí rozcestníku mřížky staveb: zemnice, polozemnice, vypletený dům, nadzemní
 * dům – ikony `public/icons/build/`. Dostupnost a důvod zašednutí (vypletený dům a srub, dokud je
 * ves nezná – „Zatím neznámé“) dává nabídka staveb (`BuildOption.variants`).
 */
export const DWELLING_VARIANTS: readonly (SquaresVariant & { id: BuildableDwellingType })[] = [
  { id: 'zemnice', icon: 'build/zemnice', name: 'Zemnice' },
  { id: 'polozemnice', icon: 'build/polozemnice', name: 'Polozemnice' },
  { id: 'vypleteny', icon: 'build/vypleteny', name: 'Vypletený dům' },
  { id: 'srub', icon: 'build/srub', name: 'Srub' },
];

/**
 * Druhy rozcestníku posvátných míst v pořadí mřížky: modla, svatyně, malý a velký kostel (kostely
 * jen po křtu rodu – nabídka je bez křtu nemá). Ikonu a název kostela dává nabídka podle okruhu huti
 * (`BuildOption.look`), tady je záloha.
 */
export const SACRED_VARIANTS: readonly SquaresVariant[] = [
  { id: 'idol', icon: 'build/modla', name: 'Modla' },
  { id: 'shrine', icon: 'build/svatyne', name: 'Svatyně' },
  { id: 'church-small', icon: `build/${churchIcon('chancel')}`, name: 'Malý kostel' },
  { id: 'church-large', icon: `build/${churchIcon('basilica')}`, name: 'Velký kostel' },
];

/** Druhy rozcestníku mostů v pořadí mřížky: dřevěný, kamenný (ten jen po novince `stoneBridge`). */
export const BRIDGE_VARIANTS: readonly SquaresVariant[] = [
  { id: 'bridge', icon: 'build/most', name: 'Dřevěný most' },
  { id: 'stone-bridge', icon: 'build/most-kamenny', name: 'Kamenný most' },
];

/**
 * Řemeslné dílny v pořadí rozcestníku Řemesla – každá je samostatná stavba s vlastní zkratkou,
 * cenou a rozcestníkem druhů dílny (`workshopChoice`).
 */
const CRAFT_ITEMS: readonly (BuildItem & { placement: 'workshop' })[] = [
  workshop('potter', 'Hrnčíř', 'hrncir', 'F'),
  workshop('smith', 'Kovář', 'kovar', 'G'),
  workshop('burner', 'Uhlíř', 'uhlir', 'H'),
  // wagons.md – tesař: vozy, dřevěné nářadí a pomoc stavbám
  workshop('carpenter', 'Tesař', 'tesar', 'T'),
  // gold.md – dílny zlata; zkratky 3–5 (písmena jsou obsazená, návrh Clauda)
  workshop('panner', 'Rýžovník', 'ryzovnik', '3'),
  workshop('jeweller', 'Šperkař', 'sperkar', '4'),
  workshop('minter', 'Mincovna', 'mincovna', '5'),
  // archery.md – lukař: luky a šípy pro střelce vsi; zkratka 0 (písmena a 1–6 jsou obsazená)
  workshop('bowyer', 'Lukař', 'lukar', '0'),
];

/**
 * Druhy rozcestníku Řemesla v pořadí mřížky – id druhu = řemeslo (druh stavby). Ikonu, cenu
 * a zašednutí má v mřížce každé řemeslo své (záznam katalogu a jeho nabídka).
 */
export const CRAFT_VARIANTS: readonly SquaresVariant[] = CRAFT_ITEMS.map((item) => ({
  id: item.kind,
  icon: `build/${item.icon}`,
  name: item.name,
}));

/**
 * Cena dvorce u kurzoru při založení (trade.md – Dvůr od prvního dne): práce zemnice a plotu dvora,
 * překážky obou políček a kácení. Dřevo zemnice i plotu (21 stromů) se plánuje najednou – nejdřív
 * klády z hromady (i ze stromů vyklízených políček), zbytek nejbližší dospělé stromy; úhrnná cena
 * kácení je tak táž jako při dvou po sobě jdoucích plánech na serveru (`firstFieldAndWood`).
 */
export function manorPlacementCost(
  landscape: Landscape,
  village: PlacementVillage,
  position: Position,
  check: Pick<DwellingPlacementCheck, 'obstacleCost' | 'obstacleIds' | 'clearedTrees'>,
  woodLogs: number,
  obstacles: ObstacleLayer = obstaclesOf(landscape),
  type: 'zemnice' | ManorDwellingType = 'zemnice',
): PlacementCost {
  const trees =
    type === 'zemnice'
      ? (MANOR_FOUNDING_COST.upfront.wood ?? 0)
      : (manorBuildCost(type).upfront.wood ?? 0);
  const plan = planDwellingWoodFrom(
    type,
    position,
    {
      logs: woodLogs,
      changes: () => village.obstacleChanges ?? NO_OBSTACLE_CHANGES,
      claimed: () => new Set(village.reservedTrees ?? []),
    },
    {
      obstacles,
      clearedTrees: check.clearedTrees,
      clearedIds: check.obstacleIds,
      trees,
      walk: placementWalk(landscape, village),
    },
  );
  return {
    laborManDays:
      dwellingLaborManDays(type, check.obstacleCost, plan) + manorFenceCost().laborManDays,
    trees: plan.fell.length,
  };
}

export const BUILD_ITEMS: readonly BuildItem[] = [
  {
    kind: 'manor',
    name: 'Dvorec vojvody',
    icon: 'dvorec',
    // zkratka Z patří zemnici – při zakládání vsi ji použije dvorec (`startBuild`)
    hotkey: NO_HOTKEY,
    hotkeyLabel: 'Z',
    placement: 'manor',
    check: (landscape, village, plot, woodLogs, type) => {
      const check = checkManorPlacement(landscape, village, plot);
      return {
        ...check,
        cost:
          check.ok && check.position
            ? manorPlacementCost(
                landscape,
                village,
                check.position,
                check,
                woodLogs,
                obstaclesOf(landscape),
                type,
              )
            : null,
      };
    },
  },
  {
    kind: 'dwelling',
    name: 'Obydlí',
    icon: 'zemnice',
    hotkey: NO_HOTKEY,
    hotkeyLabel: 'Z / X / 2 / 1',
    placement: 'dwellings',
    variants: DWELLING_VARIANTS,
  },
  dwelling('zemnice', 'Zemnice', 'Z'),
  dwelling('polozemnice', 'Polozemnice', 'X'),
  // vypletený dům (log-house.md – Dům s vypletenými stěnami): do roku 750 zašedlý – důvod „Od roku
  // 750“ dává server (`VillageView.build.vypleteny.blocked`)
  dwelling('vypleteny', 'Vypletený dům', '2'),
  // nadzemní dům (log-house.md – Dům): zašedlý, dokud ho ves nezná – důvod dává server
  // (`VillageView.build.srub.blocked`)
  dwelling('srub', 'Srub', '1'),
  {
    kind: 'field',
    name: 'Pole',
    icon: 'pole',
    hotkey: 'KeyC',
    hotkeyLabel: 'C',
    placement: 'squares',
    rotatable: true,
    check: (landscape, village, cells, grid) => {
      const result = fieldPartsFromCells(
        landscape,
        village,
        cells,
        village.dwellings.map((d) => d.position),
        undefined,
        grid,
      );
      return {
        check: result.check,
        blockedCells: result.blockedCells,
        cost: fieldCost(result.check, result.foundingCost, result.parts),
      };
    },
  },
  {
    kind: 'cemetery',
    name: 'Hřbitov',
    icon: 'hrbitov',
    hotkey: 'KeyV',
    hotkeyLabel: 'V',
    placement: 'squares',
    rotatable: true,
    check: (landscape, village, cells, grid) => {
      const result = cemeteryPartsFromCells(
        landscape,
        village,
        cells,
        village.dwellings.map((d) => d.position),
        undefined,
        grid,
      );
      return {
        check: result.check,
        blockedCells: result.blockedCells,
        // čtverce polí, které hřbitov sebere, oranžově (fields.md – Pole jako krajina) – jen
        // čtverce v mřížce hřbitova
        warningCells: [
          ...result.warningCells,
          ...result.takenLand.filter((t) => sameGrid(t.grid, result.grid)).map((t) => t.cell),
        ],
        cost: squaresCost(result.check, result.foundingCost),
      };
    },
  },
  {
    kind: 'orchard',
    name: 'Sad',
    icon: 'sad',
    hotkey: 'KeyB',
    hotkeyLabel: 'B',
    placement: 'squares',
    rotatable: true,
    check: (landscape, village, cells, grid) => {
      const result = orchardPartsFromCells(
        landscape,
        village,
        cells,
        village.dwellings.map((d) => d.position),
        undefined,
        grid,
      );
      return {
        check: result.check,
        blockedCells: result.blockedCells,
        // čtverce polí, které sad sebere, oranžově (fields.md – Pole jako krajina) – jen čtverce
        // v mřížce sadu (zabrané kusy natočeného pole do výběru sadu nepatří)
        warningCells: result.takenLand
          .filter((t) => sameGrid(t.grid, result.grid))
          .map((t) => t.cell),
        cost: squaresCost(result.check, result.plantingCost),
      };
    },
  },
  {
    // wine.md – Vinice jako stavba: čtverce jako sad, zeleně svah ke slunci (dvojnásobná úroda),
    // žlutě ostatní povolené, červeně neprůchodný svah; zkratka 7 (písmena jsou obsazená)
    kind: 'vineyard',
    name: 'Vinice',
    icon: 'vinice',
    hotkey: hotkeyCode('7'),
    hotkeyLabel: '7',
    placement: 'squares',
    rotatable: true,
    check: (landscape, village, cells, grid) => {
      const result = vineyardPartsFromCells(
        landscape,
        village,
        cells,
        village.dwellings.map((d) => d.position),
        undefined,
        grid,
      );
      return {
        check: result.check,
        blockedCells: result.blockedCells,
        sunCells: result.sunCells,
        // čtverce polí, které vinice sebere – text varování u kurzoru (výplň má přednost podle úrody)
        warningCells: result.takenLand
          .filter((t) => sameGrid(t.grid, result.grid))
          .map((t) => t.cell),
        cost: squaresCost(result.check, result.plantingCost),
      };
    },
  },
  {
    kind: 'sacred-hub',
    name: 'Posvátná místa',
    icon: 'svatyne',
    hotkey: NO_HOTKEY,
    hotkeyLabel: 'N / M / I / Y',
    placement: 'sacred-hub',
    variants: SACRED_VARIANTS,
  },
  sacred('idol', 'Modla', 'modla', 'N'),
  sacred('shrine', 'Svatyně', 'svatyne', 'M'),
  {
    // řemeslné dílny jsou jedno políčko (Martin 10. 12. 2026) – ikona kováře (návrh Clauda)
    kind: 'craft-hub',
    name: 'Řemesla',
    icon: 'kovar',
    hotkey: NO_HOTKEY,
    hotkeyLabel: 'F / G / H / T / 3 / 4 / 5 / 0',
    placement: 'craft-hub',
    variants: CRAFT_VARIANTS,
  },
  ...CRAFT_ITEMS,
  {
    // oxen.md – Ohrady podle druhu: čtverce jako hřbitov (nejvýš 4), tlačítko je rozcestník druhů
    kind: 'pen',
    name: 'Ohrada',
    icon: 'ohrada',
    hotkey: 'KeyO',
    hotkeyLabel: 'O',
    placement: 'squares',
    // natočená ohrada (fields.md – Natočené stavby): čtverce natočené mřížky
    rotatable: true,
    variants: PEN_VARIANTS,
    check: (landscape, village, cells, grid, variant) => {
      const species = penVariantSpecies(variant);
      const result = penSquaresFromCells(landscape, village, cells, species, undefined, grid);
      return {
        check: result.check,
        blockedCells: result.blockedCells,
        // čtverce pole pod ohradou oranžově (fields.md – Pole jako krajina) – jen ve stejné mřížce
        warningCells: result.takenLand
          .filter((t) => sameGrid(t.grid, result.grid))
          .map((t) => t.cell),
        cost: result.check.ok ? penPlacementCost(village, result, species) : null,
      };
    },
  },
  {
    // fortifications.md – Rozhraní: hra obvod navrhne, hráč body upraví; tlačítko je rozcestník
    kind: 'fortification',
    name: 'Opevnění',
    icon: 'opevneni',
    hotkey: 'KeyP',
    hotkeyLabel: 'P',
    placement: 'fort-points',
    variants: FORT_VARIANTS,
    propose: (landscape, village, at, variant, grainPits) =>
      proposeFortificationIn(
        landscape,
        { ...village, ...(grainPits ? { grainPits } : {}) },
        obstaclesOf(landscape),
        fortVariantKind(variant),
        at,
      ).points,
    check: (landscape, village, points, variant, context) =>
      fortPointsPlacement(
        landscape,
        village,
        points,
        fortVariantKind(variant),
        context?.woodSupply ?? 0,
        context?.stoneSupply,
        {
          ...(context?.open ? { open: true } : {}),
          ...(context?.quick ? { quick: true } : {}),
          ...(context?.day !== undefined ? { day: context.day } : {}),
        },
      ),
  },
  THRESHING_FLOOR,
  PIER_ITEM,
  {
    kind: 'bridge-hub',
    name: 'Mosty',
    icon: 'most',
    hotkey: NO_HOTKEY,
    hotkeyLabel: '8 / 9',
    placement: 'bridge-hub',
    variants: BRIDGE_VARIANTS,
  },
  bridgeItem('wood'),
  bridgeItem('stone'),
  QUARRY,
  church('church-small', 'small', 'Malý kostel', 'chancel', 'I'),
  church('church-large', 'large', 'Velký kostel', 'basilica', 'Y'),
];

/**
 * Cena ohrady u kurzoru: práce jako při zahájení stavby (`penLaborManDays` – stavba po čtvercích,
 * překážky a kácení) – dřevo z klád na hromadě nezná (VillageView je ukazuje jen v kusech), proto
 * počítá, jako by se kácelo u ohrady všech 6 stromů na čtverec bez klád; stromy ke kácení ukáže 0
 * (cena dřeva je v nabídce staveb).
 */
export function penPlacementCost(
  village: PlacementVillage,
  check: Pick<PenSquaresCheck, 'squares' | 'obstacleCost' | 'extendsPen'>,
  species?: PenSpecies,
): PlacementCost {
  const n = Math.max(1, check.squares.length);
  // plot jen na nových vnějších stranách (oxen.md – Plot podle délky): rozšíření ušetří strany
  // sousedící s ohradou
  const extended = village.pens?.find((p) => p.id !== undefined && p.id === check.extendsPen);
  // rozšíření bere druh cílové ohrady (jako startPen), jinak druh z umisťování
  const penKind = extended ? penSpecies(extended) : species;
  const sides = newFenceSides(
    check.squares.map((q) => q.cell),
    extended ? [extended.cell, ...(extended.extraSquares ?? []).map((q) => q.cell)] : [],
  );
  const plan = planWoodFrom(
    penTrees(n, sides, penKind),
    {
      x: check.squares.reduce((sum, q) => sum + q.x, 0) / n,
      z: check.squares.reduce((sum, q) => sum + q.z, 0) / n,
    },
    {
      logs: 0,
      changes: () => village.obstacleChanges ?? NO_OBSTACLE_CHANGES,
      claimed: () => new Set(village.reservedTrees ?? []),
    },
    {
      clearedIds: check.squares.flatMap((q) => q.obstacleIds),
      clearedTrees: check.squares.reduce((sum, q) => sum + q.clearedTrees, 0),
    },
  );
  return { laborManDays: penLaborManDays(check.obstacleCost, plan, n, sides, penKind), trees: 0 };
}

/** Stavba podle druhu. */
export function buildItem(kind: WebBuildKind): BuildItem {
  const item = BUILD_ITEMS.find((i) => i.kind === kind);
  if (!item) throw new Error(`Stavba ${kind} není v katalogu staveb.`);
  return item;
}

/** Stavba na klávesovou zkratku – bez modifikátorů, jinak null (Ctrl+Z vrací tah pole…). */
export function buildItemForKey(event: {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): BuildItem | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null;
  return (
    BUILD_ITEMS.find((item) => item.hotkey !== NO_HOTKEY && item.hotkey === event.code) ?? null
  );
}
