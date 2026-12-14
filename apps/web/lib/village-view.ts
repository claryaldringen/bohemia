import {
  ALL_RIGHTS,
  ownsOnMap,
  rodBaptized,
  CEMETERY_AT_CHURCH_ONLY,
  PEN_BY_SPECIES,
  HORSE_PEN_NO_SURPLUS,
  horsePenPayment,
  type TradeGood,
  type BuildCost,
  type StockResource,
  fieldCapacity,
  housingPlaces,
  BUILD_COSTS,
  isCancellable,
  paymentValueKg,
  purchaseDaysLeft,
  STOCK_RESOURCES,
  affordability,
  ageYears,
  dateOfDayIndex,
  monthInWindow,
  ORCHARD_PLANTING_WINDOWS,
  VINEYARD_WINDOWS,
  villageVineyards,
  vineyardYearReason,
  NOT_YET_KNOWN,
  bridgeYearReason,
  stoneBridgeBlocked,
  obstaclesOf,
  type ObstacleLayer,
  cartWorldOf,
  isAbandoned,
  isVillageClosed,
  structureCondition,
  summarizeVillage,
  villageStock,
  wholeLogs,
  HAY_WINTER_MONTHS,
  foundingCostPerHa,
  manorArea,
  manorBuildCost,
  manorBuildProblem,
  manorTypeOn,
  villageManorId,
  type BuildKind,
  type CraftCoverage,
  type Direction8,
  type GridCell,
  type Landscape,
  type LeaveRoute,
  type PendingDeparture,
  type VillageRecord,
  type VillageState,
  type VillageSummary,
  hasShrine,
  hasOutcrop,
  PIER_ONLY_AT_RIVER,
  QUARRY_NO_ROCKS,
  riverNetwork,
  villageCemeteries,
  villageLifespan,
  villageOrchards,
  abandonedVillageAt,
  type PenSpecies,
  type HerdPlaces,
  penHerdSpecies,
  isStewardOn,
  relocationBlock,
  raidHiding,
  dwellingYearReason,
  workshopBlocked,
  CRAFTS,
  workshopBuildCost,
  type Craft,
  MANOR_FOUNDING_COST,
} from '@bohemia/game';
import { churchBuildChoices, churchesOf } from './church-view';
import { formatGameDate } from './game-date';

import {
  DAYS_PER_YEAR,
  BuildOption,
  VillagePen,
  VillagePurchase,
  VillageView,
  VillageRightsView,
  boughtProducts,
} from './village-view-types';
import { SceneVillage } from './village-view-scene-types';
import { structureUseOf } from './village-view-structure-use';
import { cartEarthworksOf, cartFieldsOf } from './cart-routes';
import {
  CHRONICLE_LENGTH,
  chronicleText,
  constructionLabel,
  repairProgress,
} from './village-view-chronicle';
import { sceneVillage } from './village-view-scene';
import { roadViews } from './village-view-roads';
import { craftsView } from './village-view-crafts';
import {
  cemeteryProgress,
  extensionProgress,
  oxenViewOf,
  penShortOf,
  sacredView,
  threshingOf,
  piersOf,
  bridgesOf,
  threshingFloorsOf,
} from './village-view-buildings';
import { fortificationViews, fortStoneSupply, fortWoodSupply } from './fort-view';
import { fortVariantsBlocked } from './build-items';
import {
  fieldViews,
  orchardSquareView,
  sowingSeedView,
  vineyardSquareView,
} from './village-view-fields';
import { burntManorView, manorView } from './manor-view';
import { wildlifeView, type VillageWildlife } from './wildlife-view';
import { disasterChronicleFields, weatherView, type WeatherView } from './disasters-view';
import { personPortrait, scenePersons, type DwellingResident } from './person-view';
import { ROLE_NAMES } from './person-roles';
import { dynastyView, expeditionsAway } from './dynasty-view';
import { horsesView, type VillageHorses } from './horse-view';

import { dugSitesField } from './ore-site-view';

import { kilnsField } from './kiln-view';

import { grainPitsField } from './grain-pit-view';
import { junctionsField } from './junction-view';

import { sceneTrailContinuations, sceneTrailEdgePieces, sceneTrails } from './trail-view';

import { sceneExpeditions } from './caravan-view';
import { sceneWalkNet } from './scene-routes';

import type { VillageListItem } from './village-list';
import type { LineEndView } from './line-end-view';

import {
  journeyView,
  leaveOptions,
  pendingDepartureView,
  villageAbandonment,
} from './departure-view';

// Pohled na ves pro panel a scénu (DTO server actions). Čistý modul – smí ho importovat
// i klient (typy, převod scény na data pro kontrolu umístění).

export type {
  BuildKind,
  Craft,
  Crop,
  HerdSpecies,
  FieldSurface,
  LaborActivity,
  LaborShare,
  LaborTarget,
  PartStage,
  SacredBuildingKind,
  StockResource,
  WorkshopActivity,
  KilnStage,
} from '@bohemia/game';

export * from './village-view-types';
export * from './village-view-scene-types';
export * from './village-view-chronicle';
export * from './village-view-scene';
export * from './village-view-roads';
export * from './village-view-crafts';
export * from './village-view-buildings';
export * from './village-view-fields';

/** Den poslední svatby mezi domy v kronice; žádná null. */
export function lastMarriageDay(state: VillageState): number | null {
  for (let i = state.chronicle.length - 1; i >= 0; i--) {
    const event = state.chronicle[i];
    if (event?.kind === 'marriage') return event.day;
  }
  return null;
}

/** Kronika pro pohled; `cell` – políčko vsi ve světě (místo přepadení karavany od vsi). */
export function chronicle(
  state: VillageState,
  name: string,
  cell?: GridCell | null,
): VillageView['chronicle'] {
  return state.chronicle
    .slice(-CHRONICLE_LENGTH)
    .reverse()
    .map((event) => ({
      day: event.day,
      kind: event.kind,
      ...('kg' in event ? { kg: event.kg } : {}),
      ...(event.kind === 'structure-fell' || event.kind === 'structure-repaired'
        ? { structure: event.structure }
        : {}),
      // zánik mostu – upozornění, když most přesekal nepřítel (bridges.md – Zničení ve válce)
      ...(event.kind === 'bridge-lost' ? { cause: event.cause } : {}),
      // požár založil nepřítel – upozornění (groups.md 31–35)
      ...(event.kind === 'fire' && event.arson ? { arson: true as const } : {}),
      // stavbu zničil útok – upozornění vlastníka (plán 2026-12-10-wooden-fire)
      ...(event.kind === 'structure-destroyed'
        ? {
            destroyed: event.structure,
            ...(event.burned ? { burned: true as const } : {}),
          }
        : {}),
      ...(event.kind === 'newcomer'
        ? {
            group: event.group,
            direction: event.direction,
            ...(event.villageName !== undefined ? { villageName: event.villageName } : {}),
            ...(event.returned ? { returned: true as const } : {}),
            ...(event.female ? { female: true as const } : {}),
          }
        : {}),
      // sňatky se skutečným sousedem (plán 3): jméno vsi pro upozornění
      ...((event.kind === 'bride-from-outside' ||
        event.kind === 'groom-from-outside' ||
        event.kind === 'married-away') &&
      event.villageName !== undefined
        ? { villageName: event.villageName }
        : {}),
      ...(event.kind === 'married-away' && event.groom ? { groom: true as const } : {}),
      // kovář nebo partner, o kterého ves žádala, se otočil domů (trade.md – Návrat výpravy)
      ...(event.kind === 'trip-turned'
        ? {
            villageName: event.villageName,
            ...(event.by === 'smith' ? { smith: true as const } : {}),
            ...(event.groom ? { groom: true as const } : {}),
          }
        : {}),
      ...(event.kind === 'emergency-slaughter' ? { animals: event.animals } : {}),
      ...(event.kind === 'led-settled' ? { slaves: event.slaves, free: event.free } : {}),
      ...((event.kind === 'team-ready' ||
        event.kind === 'team-retired' ||
        event.kind === 'ox-died') &&
      event.oxen !== undefined
        ? { oxen: event.oxen }
        : {}),
      ...(event.kind === 'horse-retired'
        ? { horses: event.horses, retired: event.reason }
        : event.kind === 'horse-starved'
          ? { horses: event.horses }
          : event.kind === 'foal-born'
            ? { horses: event.foals }
            : {}),
      ...(event.kind === 'crafts-bought'
        ? {
            direction: event.direction,
            products: boughtProducts(event.get),
            ...(event.cart ? { cart: event.cart } : {}),
          }
        : {}),
      ...(event.kind === 'iron-trip'
        ? {
            place: event.to,
            son: event.son,
            ...(event.direction ? { direction: event.direction } : {}),
            ...(event.porters ? { porters: event.porters } : {}),
            ...(event.byCart ? { byCart: true as const } : {}),
          }
        : {}),
      ...(event.kind === 'iron-brought' ? { son: event.son } : {}),
      // vyrýžovaný náplav – kolik jich zbývá (upozornění; gold.md – Pravidla 1)
      ...(event.kind === 'placer-exhausted' ? { left: event.left } : {}),
      // kdo koně okul (horses.md – Kování) – kronika; upozornění se nedává (Martin 27. 10. 2026)
      ...(event.kind === 'horses-shod' ? { horses: event.horses, own: event.own } : {}),
      // pohromy – stupeň vody, síla smrště, díly a domy pro upozornění (disasters.md)
      ...disasterChronicleFields(event),
      dateLabel: formatGameDate(dateOfDayIndex(event.day)),
      text: chronicleText(event, name, state.seed, cell),
    }));
}

/**
 * Nabízené stavby = všechny s cenou – ručně psaný seznam už jednou zapomněl tesaře; pořadí
 * v mřížce dává katalog staveb (`build-items.ts`).
 */
const BUILD_KINDS = Object.keys(BUILD_COSTS) as BuildKind[];
/** Kolik štěstí přidá modla a svatyně (happiness.md). */
/** Svatyně je jedna na ves (happiness.md) – důvod v popisku nabídky staveb. */
export const SHRINE_LIMIT = 'Ves už svatyni má.';

/**
 * Ohrada koní (horses.md – Koně se stavbou ohrady): vyšší plot (50 člověkodní, 8 stromů) a koně
 * zaplacení předem z přebytku vsi (hřivny, zvířata, obilí – `horsePenPayment`); nestačí-li přebytek,
 * stavba je zablokovaná.
 */
function horsePenOption(
  state: VillageState,
  base: BuildCost,
  stock: Record<StockResource, number>,
  coverage: CraftCoverage,
): NonNullable<BuildOption['variants']>[string] {
  const upfront = { ...base.upfront, wood: PEN_BY_SPECIES.horse.trees };
  const { affordable, missing } = affordability(stock, upfront);
  const paid = horsePenPayment(state, state.lastDay, coverage);
  const payment: { good: TradeGood; amount: number }[] = paid
    ? [
        { good: 'ironBars' as const, amount: paid.ironBarsKg },
        { good: 'cows' as const, amount: paid.cows },
        { good: 'foals' as const, amount: paid.horseCounts.foals ?? 0 },
        { good: 'mares' as const, amount: paid.horseCounts.mares ?? 0 },
        { good: 'ridingHorses' as const, amount: paid.horseCounts.ridingHorses ?? 0 },
        { good: 'grain' as const, amount: Math.ceil(paid.grainKg) },
        { good: 'legumes' as const, amount: Math.ceil(paid.legumesKg) },
      ].filter((p) => p.amount > 0)
    : [];
  return {
    laborManDays: PEN_BY_SPECIES.horse.laborManDays,
    upfront: STOCK_RESOURCES.flatMap((resource) => {
      const amount = upfront[resource] ?? 0;
      return amount > 0 ? [{ resource, amount, missing: missing[resource] ?? 0 }] : [];
    }),
    affordable: affordable && paid !== null,
    blocked: paid === null ? HORSE_PEN_NO_SURPLUS : null,
    payment,
    extendAffordable: affordable,
  };
}

/** Je druh stavby řemeslná dílna? */
function isCraft(kind: BuildKind): kind is Craft {
  return (CRAFTS as readonly string[]).includes(kind);
}

/**
 * Nadzemní varianty řemeslné dílny (workshops.md): vypletená a roubená – cena domu toho typu
 * s přístřeškem (`workshopBuildCost`), dostupnost podle surovin předem a podle toho, zda ves
 * variantu zná (`dwellingYearReason` – „Zatím neznámé“ u kurzoru, discoveries.md). Klíč = typ obydlí.
 */
function workshopVariants(
  craft: Craft,
  stock: Record<StockResource, number>,
  day: number,
  locked: string | null,
  known: Pick<VillageState, 'discoveries' | 'tidings'>,
): NonNullable<BuildOption['variants']> {
  const variants: NonNullable<BuildOption['variants']> = {};
  for (const type of ['vypleteny', 'srub'] as const) {
    const cost = workshopBuildCost(craft, type);
    const { affordable, missing } = affordability(stock, cost.upfront);
    const blocked = locked ?? dwellingYearReason(type, day, known);
    variants[type] = {
      laborManDays: cost.laborManDays,
      upfront: STOCK_RESOURCES.flatMap((resource) => {
        const amount = cost.upfront[resource] ?? 0;
        return amount > 0 ? [{ resource, amount, missing: missing[resource] ?? 0 }] : [];
      }),
      affordable: affordable && blocked === null,
      blocked,
    };
  }
  return variants;
}

/**
 * Jde druh stavby zahájit (tlačítko mřížky, klávesa)? Ohrada koní se platí koňmi jen při založení;
 * rozšíření vybrané ohrady téhož druhu (`extending`) platbu nechce, i když přebytek na koně nestačí.
 */
export function isBuildAffordable(
  option: BuildOption | null | undefined,
  variant?: string,
  extending = false,
): boolean {
  if (!option) return true;
  const own = variant ? option.variants?.[variant] : undefined;
  if (!own) return option.affordable;
  return extending ? (own.extendAffordable ?? own.affordable) : own.affordable;
}

/**
 * Nabídka staveb jen z toho, co ves zná (Martin 5. 12. 2026: „Pokud ještě nějaká stavba není
 * známá, vůbec jí nedávej do nabídky“; discoveries.md): stavba, která čeká na novinku
 * (`NOT_YET_KNOWN`), chybí celá – klíč i druhy dílny (vypletená, roubená). Zašednutí z jiných
 * důvodů (suroviny, huť, lom…) zůstává.
 */
export function knownBuildOptions<T extends Partial<Record<string, BuildOption | null>>>(
  build: T,
): Partial<T> {
  const known: Partial<Record<string, BuildOption | null>> = {};
  for (const [kind, option] of Object.entries(build)) {
    if (option?.blocked === NOT_YET_KNOWN) continue;
    if (option?.variants) {
      const variants = Object.fromEntries(
        Object.entries(option.variants).filter(([, v]) => v.blocked !== NOT_YET_KNOWN),
      );
      known[kind] = { ...option, variants };
    } else {
      known[kind] = option;
    }
  }
  return known as Partial<T>;
}

/** Druhy obydlí rozcestníku od nejlepšího – ikonu tlačítka dává první, který ves postaví. */
const DWELLING_BEST_FIRST = ['srub', 'vypleteny', 'polozemnice', 'zemnice'] as const;

/**
 * Nabídka rozcestníku obydlí (zemnice, polozemnice, vypletený a nadzemní dům): cena a dostupnost každého druhu
 * je v `variants` (zašedlý druh nese důvod v `blocked`), tlačítko samo cenu nemá a je dostupné,
 * pokud ves postaví aspoň jeden druh. Ikona tlačítka je obydlí, které hráč nejspíš postaví –
 * nejlepší druh, na který ves má (nadzemní dům, vypletený dům, polozemnice, zemnice), jinak zemnice.
 */
export function dwellingHubOption(build: Partial<Record<string, BuildOption | null>>): BuildOption {
  const variants: NonNullable<BuildOption['variants']> = {};
  for (const type of DWELLING_BEST_FIRST) {
    const own = build[type];
    if (!own) continue;
    variants[type] = {
      laborManDays: own.laborManDays,
      upfront: own.upfront,
      affordable: own.affordable,
      blocked: own.blocked,
      payment: [],
      extendAffordable: own.affordable,
    };
  }
  const best = DWELLING_BEST_FIRST.find((type) => variants[type]?.affordable) ?? 'zemnice';
  return {
    laborManDays: 0,
    perHa: false,
    perSquare: false,
    upfront: [],
    blocked: null,
    affordable: Object.values(variants).some((v) => v.affordable),
    look: { icon: best, name: 'Obydlí' },
    variants,
  };
}

/** Druhy posvátných míst od nejlepšího – ikonu tlačítka dává první, který ves postaví. */
const SACRED_BEST_FIRST = ['church-large', 'church-small', 'shrine', 'idol'] as const;
/** Ikony modly a svatyně (kostel nese ikonu v `look` své nabídky). */
const SACRED_ICONS: Record<string, string> = { idol: 'modla', shrine: 'svatyne' };

/**
 * Nabídka rozcestníku posvátných míst (modla, svatyně, po křtu malý a velký kostel): dostupné je,
 * pokud ves začne aspoň jeden druh; cena a důvod zašednutí zůstávají u nabídky každého druhu.
 * Nezačne-li ves žádný, zašedlé tlačítko nese důvod nejlepšího nabízeného druhu – rozcestník
 * otevřít nejde, takže by důvod u druhů hráč jinak neviděl (po křtu „Bez stavbyvedoucího huti…“).
 * Ikona tlačítka je nejlepší dostupný druh (kostel, svatyně, modla), jinak nejlepší nabízený.
 */
export function sacredHubOption(build: Partial<Record<string, BuildOption | null>>): BuildOption {
  const offered = SACRED_BEST_FIRST.filter((kind) => build[kind]);
  const best = offered.find((kind) => build[kind]?.affordable) ?? offered[0] ?? 'shrine';
  const affordable = offered.some((kind) => build[kind]?.affordable);
  return {
    laborManDays: 0,
    perHa: false,
    perSquare: false,
    upfront: [],
    blocked: affordable
      ? null
      : (offered.map((kind) => build[kind]?.blocked ?? null).find((r) => r !== null) ?? null),
    affordable,
    look: {
      icon: build[best]?.look?.icon ?? SACRED_ICONS[best] ?? 'svatyne',
      name: 'Posvátná místa',
    },
  };
}

/**
 * Nabídka rozcestníku mostů (dřevěný, kamenný; Martin 5. 12. 2026): dostupný, pokud ves začne
 * aspoň jeden druh; jinak nese důvod prvního nabízeného druhu (rozcestník otevřít nejde).
 * Ikona tlačítka je nejlepší dostupný druh (kamenný, jinak dřevěný).
 */
export function bridgeHubOption(build: Partial<Record<string, BuildOption | null>>): BuildOption {
  const offered = (['stone-bridge', 'bridge'] as const).filter((kind) => build[kind]);
  const best = offered.find((kind) => build[kind]?.affordable) ?? offered[0] ?? 'bridge';
  const affordable = offered.some((kind) => build[kind]?.affordable);
  return {
    laborManDays: 0,
    perHa: false,
    perSquare: false,
    upfront: [],
    blocked: affordable
      ? null
      : (offered.map((kind) => build[kind]?.blocked ?? null).find((r) => r !== null) ?? null),
    affordable,
    look: { icon: best === 'stone-bridge' ? 'most-kamenny' : 'most', name: 'Mosty' },
  };
}

/**
 * Jde řemeslnou dílnu zahájit? Dílna s druhy (workshops.md) jde, když ves zaplatí aspoň jeden
 * druh – vypletená dílna chce míň dřeva než dnešní.
 */
export function workshopOptionAffordable(option: BuildOption): boolean {
  return option.affordable || Object.values(option.variants ?? {}).some((v) => v.affordable);
}

/**
 * Nabídka rozcestníku Řemesla (Martin 10. 12. 2026: „sjednoť všechny stavby řemeslníků pod jednu
 * ikonku, už je jich moc“): dostupný, pokud ves začne aspoň jednu nabízenou dílnu (`crafts` – id
 * řemesel v pořadí mřížky; bez ceny – null – jde). Cena a důvod zašednutí zůstávají u nabídky
 * každého řemesla – tlačítko samo je jako u obydlí nemá (dílny brzdí hlavně dřevo, každou jinak).
 */
export function craftHubOption(
  build: Partial<Record<string, BuildOption | null>>,
  crafts: readonly string[],
): BuildOption {
  const affordable = crafts.some((craft) => {
    const own = build[craft];
    return own === null || (own !== undefined && workshopOptionAffordable(own));
  });
  return {
    laborManDays: 0,
    perHa: false,
    perSquare: false,
    upfront: [],
    blocked: null,
    affordable,
  };
}

/**
 * Nabídka při zakládání vsi (trade.md – Dvůr od prvního dne): jediné tlačítko Dvorec vojvody
 * s cenou zemnice a plotu dvora – 78 člověkodnů a 21 stromů dřeva (zemnice 7, plot dvora 14).
 * Osadníci ji zaplatí při založení, kácení a překážky přičte kurzor při umisťování.
 */
export const FOUNDING_MANOR_OPTION: BuildOption = {
  laborManDays: MANOR_FOUNDING_COST.laborManDays,
  perHa: false,
  perSquare: false,
  upfront: [{ resource: 'wood', amount: MANOR_FOUNDING_COST.upfront.wood ?? 0, missing: 0 }],
  blocked: null,
  affordable: true,
  look: { icon: 'dvorec', name: 'Dvorec vojvody' },
};

/**
 * Nabídka staveb: cena z pravidel a co z ceny předem (suroviny, dřevo, lidé k osídlení) ves nemá.
 * Dřevo = klády + dospělé stromy krajiny sídla, které jde skácet (vrstva překážek).
 */
function buildOptions(
  state: VillageState,
  landscape: Landscape,
  coverage: CraftCoverage,
  day: number,
): Record<BuildKind, BuildOption> & { manor?: BuildOption } {
  const obstacles = obstaclesOf(landscape);
  const stock = villageStock(state, obstacles);
  // lom jen u skal – mapa bez skalního výchozu ho nemá (fortifications.md – Lom jako plocha u skal)
  const noRocks = !hasOutcrop(obstacles);
  // molo jen u řeky kostry nebo prémie – mapa bez řeky ho nemá (boats.md – Molo jen u vsi)
  const noRiver = riverNetwork(landscape) === null;
  const entries = BUILD_KINDS.map((kind): [BuildKind, BuildOption] => {
    const base = BUILD_COSTS[kind];
    // založení pole podle pokrytí nástroji (crafts.md – meze produktivity)
    const cost =
      kind === 'field'
        ? { ...base, laborManDays: foundingCostPerHa('meadow', coverage.tools) }
        : base;
    const { affordable, missing } = affordability(stock, cost.upfront);
    const upfront = STOCK_RESOURCES.flatMap((resource) => {
      const amount = cost.upfront[resource] ?? 0;
      return amount > 0 ? [{ resource, amount, missing: missing[resource] ?? 0 }] : [];
    });
    // vypletený dům do roku 750 a nadzemní dům do roku 800 zašedlý (log-house.md – Dům, Dům
    // s vypletenými stěnami: „Od roku 800“, „Od roku 750“)
    const blocked =
      kind === 'shrine' && hasShrine(state)
        ? SHRINE_LIMIT
        : kind === 'quarry' && noRocks
          ? QUARRY_NO_ROCKS
          : kind === 'pier' && noRiver
            ? PIER_ONLY_AT_RIVER
            : kind === 'srub' || kind === 'vypleteny'
              ? dwellingYearReason(kind, day, state)
              : kind === 'vineyard'
                ? vineyardYearReason(day, state)
                : kind === 'bridge'
                  ? bridgeYearReason('wood', day, state)
                  : isCraft(kind)
                    ? workshopBlocked(state, day, landscape, kind)
                    : null;
    const option: BuildOption = {
      laborManDays: cost.laborManDays,
      perHa: cost.perHa,
      perSquare: cost.perSquare ?? false,
      upfront,
      blocked,
      affordable: affordable && blocked === null,
    };
    // po křtu rodu křesťanský hřbitov jen u kostela (cemetery.md – Po křtu rodu)
    if (kind === 'cemetery' && rodBaptized(state)) {
      option.look = { icon: 'hrbitov-kriz', name: 'Hřbitov' };
      if (!(state.churches ?? []).length && !state.constructions.some((c) => c.church)) {
        option.blocked = CEMETERY_AT_CHURCH_ONLY;
        option.affordable = false;
      }
    }
    if (kind === 'pen') option.variants = { horse: horsePenOption(state, base, stock, coverage) };
    if (isCraft(kind))
      option.variants = workshopVariants(
        kind,
        stock,
        day,
        workshopBlocked(state, day, landscape, kind),
        state,
      );
    return [kind, option];
  });
  return {
    ...(Object.fromEntries(entries) as Record<BuildKind, BuildOption>),
    ...manorOption(state, day, stock),
  };
}

/**
 * Dvorec z nabídky staveb (manor.md – Ves bez dvorce): jen ve vsi bez dvorce a bez jeho
 * staveniště; druh a cenu dává doba (`manorTypeOn`, `manorBuildCost`).
 */
function manorOption(
  state: VillageState,
  day: number,
  stock: Record<StockResource, number>,
): { manor?: BuildOption } {
  if (villageManorId(state) !== null || manorBuildProblem(state) !== null) return {};
  const type = manorTypeOn(day, state);
  const cost = manorBuildCost(type);
  const { affordable, missing } = affordability(stock, cost.upfront);
  return {
    manor: {
      laborManDays: cost.laborManDays,
      perHa: false,
      perSquare: false,
      upfront: STOCK_RESOURCES.flatMap((resource) => {
        const amount = cost.upfront[resource] ?? 0;
        return amount > 0 ? [{ resource, amount, missing: missing[resource] ?? 0 }] : [];
      }),
      blocked: null,
      affordable,
      look: { icon: 'dvorec', name: 'Dvorec vojvody' },
      dwellingType: type,
    },
  };
}

/** Co pohled na jednu ves sám neví – zjistí ho vstupní bod přes `dynastyStatus`. */
export interface VillageViewContext {
  /** Lov vsi už běží ve výpravě (`huntRunning`) – tlačítko lovu zašedne s `already`. */
  huntRunning?: boolean;
  /** Hráči vymřely všechny vsi (ne jen tahle), nebo vymřel rod. */
  gameOver?: boolean;
  /** Rod vymřel po meči – kronika rodu (`lineEndView` přes všechny vsi hráče). */
  lineEnded?: LineEndView | null;
  /** Všechny vsi hráče pro přepínač; bez nich jen tahle ves. */
  villages?: VillageListItem[];
  /** Vlastní vsi na sousedních mapách po směrech – tam se neodchází. */
  ownMaps?: Partial<Record<Direction8, string>>;
  /** Mapa vsi v mřížce světa – mýto hlídek na jejích cestách (`roadTolls`); bez polohy null. */
  cell?: GridCell | null;
  /** Proč z téhle mapy na novou mapu odejít nejde (mapa bez polohy v mřížce), nebo null. */
  mapsBlocked?: string | null;
  /** Kam a kudy by lidé při odchodu šli po směrech (`leaveRoutes`); bez nich k sousedovi ve směru. */
  leaveRoutes?: Partial<Record<Direction8, LeaveRoute>>;
  /** Práva hráče v téhle vsi (`villageAccess`); bez nich všechna (vlastní ves, dev náhled). */
  rights?: VillageRightsView;
  /** Čekající odchod mladšího syna po pohřbu (`House.pendingDeparture`) – ukáže se v jeho vsi. */
  pendingDeparture?: PendingDeparture | null;
  /** Varovaná ves čeká na rozhodnutí hráče (`alarmAwaitsPlayer`). */
  alarmPending?: boolean;
  /** Vojvoda vsi se smí nechat pokřtít (`VillageAccess.baptizable` – christianity.md). */
  baptizable?: boolean;
  /**
   * Osy pokračování zemských stezek sousedních vsí na mapě vsi (`mapTrailContinuations` – trade.md,
   * Pokračování na sousední mapě); ve scéně jako `SceneVillage.trailContinuations`.
   */
  trailContinuations?: readonly (readonly { x: number; z: number }[])[];
  /**
   * Síť chůze pro postavy ve scéně (`SceneVillage.walkNet` – building-paths.md, pravidlo 7) – jen
   * pohled hráče (server ji počítá s otiskem mapy chůze, ne každý den); bez údaje žádná.
   */
  walkNet?: boolean;
  /** Id druhé vsi na sdílené mapě (`VillageRepository.findMap`); bez něj ves `mapShare` v pohledu nemá. */
  mapPartnerVillageId?: string;
}

/**
 * Pohled na ves v den `day` (ves má být dopočítaná do tohoto dne). `context` – konec hry a vsi
 * hráče pro přepínač (vstupní bod je zná ze všech vsí hráče).
 */
/** Síť chůze pro postavy (`sceneWalkNet` – v paměti podle otisku); ves bez cesty nic. */
function walkNetField(
  state: VillageState,
  landscape: Landscape,
  day: number,
): Pick<SceneVillage, 'walkNet'> {
  const net = sceneWalkNet(state, landscape, day);
  return net ? { walkNet: net } : {};
}

/** Pole uživí ≈ N lidí (fields.md – Co hráč vidí) – výpočet je v jádru, tady jen tvar pro panel. */
function fieldCapacityView(
  state: VillageState,
  day: number,
  potteryCoverage: number,
): VillageView['fieldCapacity'] {
  const capacity = fieldCapacity(state, day, potteryCoverage);
  return (
    capacity && {
      people: capacity.people,
      rotationHa: capacity.rotationHa,
      fertility: capacity.fertility,
      soil: capacity.soil,
    }
  );
}

/** Opevnění pro panel, dřevo a kámen vsi pro cenu u kurzoru (fortifications.md – Rozhraní). */
function fortificationsOf(
  state: VillageState,
  landscape: Landscape,
  day: number,
  obstacles: ObstacleLayer,
): Pick<VillageView, 'fortifications' | 'woodSupply' | 'stoneSupply' | 'fortContested'> {
  const woodSupply = fortWoodSupply(state, obstacles);
  const fortifications = fortificationViews(state, landscape, day, woodSupply, obstacles);
  return {
    woodSupply,
    stoneSupply: fortStoneSupply(state),
    ...(fortifications.length > 0 ? { fortifications } : {}),
    // cizí vojsko dnes na mapě vsi – úsek jinudy počká (demolition.md – Rozhodnutí)
    ...(fortifications.length > 0 && raidHiding(state, day)
      ? { fortContested: true as const }
      : {}),
  };
}

export function buildVillageView(
  record: VillageRecord,
  landscape: Landscape,
  day: number,
  context: VillageViewContext = {},
): VillageView {
  const { name } = record;
  // opuštěná ves jen jako pohled (migration.md)
  const state = abandonedVillageAt(record.state, day);
  const obstacles = obstaclesOf(landscape);
  const summary = summarizeVillage(state, day, obstacles, landscape);
  const gameOver = context.gameOver ?? false;
  const leave = leaveOptions(
    state,
    landscape,
    context.ownMaps ?? {},
    context.mapsBlocked ?? null,
    context.leaveRoutes,
  );
  const persons = scenePersons(state, day);
  return {
    id: record.id,
    settlementId: record.settlementId,
    name,
    villages: context.villages ?? [
      {
        id: record.id,
        settlementId: record.settlementId,
        name,
        people: state.people.length,
        extinct: state.extinctDay !== undefined,
        abandoned: state.abandonedDay !== undefined,
        travelling: state.journey !== undefined,
        hunger: summary.hunger,
      },
    ],
    dayIndex: day,
    blockedFortVariants: fortVariantsBlocked(day, state),
    people: summary.people,
    households: summary.households.map((h) => {
      const residents = persons
        .filter((p) => p.home === h.dwellingId)
        .map((p): DwellingResident => ({
          id: p.id,
          portrait: personPortrait(p),
          role: ROLE_NAMES[p.role],
          ...(p.name !== undefined ? { name: p.name } : {}),
          age: p.age,
        }))
        .sort((a, b) => b.age - a.age || a.id - b.id);
      const dwelling = state.dwellings.find((d) => d.id === h.dwellingId);
      return {
        ...h,
        ages: state.people
          .filter((p) => p.dwellingId === h.dwellingId)
          .map((p) => ageYears(p.bornDay, day))
          .sort((a, b) => b - a),
        residents,
        ageYears: dwelling ? Math.max(0, Math.floor((day - dwelling.builtDay) / DAYS_PER_YEAR)) : 0,
        relocationBlock: relocationBlock(state, h.dwellingId),
        ...structureUseOf(state, summary, { structure: 'dwelling', id: h.dwellingId }, day),
        ...(dwelling?.garden ? { garden: { legumeKg: dwelling.garden.legumeKg } } : {}),
      };
    }),
    storesKg: summary.storesKg,
    ...sowingSeedView(state),
    applesKg: summary.applesKg,
    wineL: Math.floor(summary.wine?.stockL ?? 0),
    ...(summary.wine ? { wine: summary.wine } : {}),
    ...(summary.candles ? { candles: summary.candles } : {}),
    wares: summary.wares,
    meatKg: summary.meatKg,
    legumesKg: summary.legumesKg,
    cheeseKg: summary.cheeseKg,
    coins: Math.floor(state.coins ?? 0),
    milkLPerDay: summary.livestock.milkLPerDay,
    hayKg: summary.hayKg,
    diet: { energy: summary.diet.energy, parts: summary.satiationParts },
    livestock: summary.livestock,
    woodLogs: wholeLogs(summary.woodLogs),
    crafts: craftsView(state, summary),
    storesMonths: summary.storesMonths,
    ...(summary.foodLastsDays !== null ? { foodLastsDays: summary.foodLastsDays } : {}),
    satiation: summary.satiation,
    fieldCapacity: fieldCapacityView(state, day, summary.crafts.coverage.pottery),
    housingPlaces: housingPlaces(state),
    commonLaborPerDay: summary.commonLaborPerDay,
    lord: state.labor?.lord ?? null,
    dynasty: dynastyView(state, day),
    ...(expeditionsAway(state, day) ? { expeditionsAway: true as const } : {}),
    steward: { on: isStewardOn(state), built: [...(state.steward?.built ?? [])] },
    fullHousehold: summary.fullHousehold,
    build: buildOptions(state, landscape, summary.crafts.coverage, day),
    churchBuild: churchBuildChoices(state),
    constructions: summary.constructions.map((c) => ({
      id: c.id,
      kind: c.kind,
      label: constructionLabel(c),
      progress: c.progress,
      dwellingType: c.dwellingType,
      craft:
        c.craft ??
        (c.kind === 'rebuild'
          ? (state.dwellings.find((d) => d.id === c.dwellingId)?.workshop?.craft ?? null)
          : null),
      dwellingId: c.kind === 'rebuild' || c.kind === 'stone-manor' ? c.dwellingId : null,
      relocates: state.constructions.find((x) => x.id === c.id)?.relocates ?? null,
      penId: state.constructions.find((x) => x.id === c.id)?.penId ?? null,
      cancellable: state.constructions.some((x) => x.id === c.id && isCancellable(x)),
      fieldId: c.kind === 'field' ? c.fieldId : null,
      cemeteryId: c.cemeteryId,
      orchardId: c.orchardId,
      vineyardId: state.constructions.find((x) => x.id === c.id)?.vineyardId ?? null,
      treesToFell: c.treesToFell,
    })),
    fields: fieldViews(state, day, summary.crafts.coverage, landscape),
    hungry: summary.hungry,
    starving: summary.starving,
    hunger: summary.hunger,
    ...(state.seedRation === true ? { seedRationing: true } : {}),
    constructionsStalled: summary.constructionsStalled,
    happiness: {
      value: summary.happiness.value,
      target: summary.happiness.target,
      laborFactor: summary.happiness.laborFactor,
      parts: summary.happiness.parts,
      // víra (christianity.md – Štěstí): jen když je co ukázat
      ...(summary.happiness.christianShare > 0
        ? { christianShare: summary.happiness.christianShare }
        : {}),
      ...(summary.happiness.desecration > 0 ? { desecration: summary.happiness.desecration } : {}),
    },
    sacred: sacredView(state, summary, obstacles, day),
    extinct: villageLifespan(state),
    abandoned: villageAbandonment(state),
    journey: journeyView(state, day),
    leave,
    pendingDeparture:
      context.pendingDeparture && context.pendingDeparture.villageId === record.id
        ? pendingDepartureView(state, context.pendingDeparture, day, leave)
        : null,
    ...(context.alarmPending ? { alarmPending: true as const } : {}),
    rights: context.rights ?? { allowed: [...ALL_RIGHTS], reason: null },
    gameOver,
    ...(gameOver && context.lineEnded ? { lineEnded: context.lineEnded } : {}),
    cemeteries: summary.cemeteries.map((c) => {
      const progress = cemeteryProgress(c.id, c.built, summary.constructions);
      const wear = villageCemeteries(state).find((x) => x.id === c.id)?.fenceWear;
      return {
        ...c,
        progress,
        fenceCondition: structureCondition(wear, 'cemetery-fence', day),
        abandoned: isAbandoned(wear),
        repair: repairProgress(summary.constructions, 'cemetery-fence', c.id),
        // zbourat (zaorat) smí jen pokřtěný rod – pohanovi se tlačítko neukáže (christianity.md)
        ...(rodBaptized(state)
          ? structureUseOf(state, summary, { structure: 'cemetery', id: c.id }, day)
          : {}),
      };
    }),
    orchards: summary.orchards.map((o) => {
      const planting = summary.constructions.find(
        (c) => c.kind === 'orchard' && c.orchardId === o.id,
      );
      const waits = !monthInWindow(ORCHARD_PLANTING_WINDOWS, dateOfDayIndex(day).month);
      const orchard = villageOrchards(state).find((x) => x.id === o.id);
      return {
        id: o.id,
        areaM2: o.areaM2,
        squares: o.squares,
        cells: (orchard?.squares ?? []).map((square) => orchardSquareView(square, day, waits)),
        ageYears: o.ageYears,
        expectedYieldKg: o.expectedYieldKg,
        planting: planting ? planting.progress : null,
        plantingWaits: planting !== undefined && waits,
        ...structureUseOf(state, summary, { structure: 'orchard', id: o.id }, day),
      };
    }),
    vineyards: summary.vineyards.map((v) => {
      const building = state.constructions.find(
        (c) => c.kind === 'vineyard' && c.vineyardId === v.id,
      );
      const planting = summary.constructions.find((c) => c.id === building?.id);
      const waits = !monthInWindow(VINEYARD_WINDOWS.planting, dateOfDayIndex(day).month);
      const vineyard = villageVineyards(state).find((x) => x.id === v.id);
      const squares = new Map(v.squares.map((q) => [`${q.cell.x},${q.cell.y}`, q]));
      return {
        id: v.id,
        areaM2: Math.round(v.areaM2),
        sunnyM2: Math.round(v.sunnyM2),
        squares: v.squares.length,
        cells: (vineyard?.squares ?? []).flatMap((square) => {
          const q = squares.get(`${square.cell.x},${square.cell.y}`);
          return q ? [vineyardSquareView(square, q, waits)] : [];
        }),
        ageYears: v.ageYears,
        expectedYieldL: Math.round(v.expectedYieldL),
        planting: planting ? planting.progress : null,
        plantingWaits: planting !== undefined && waits,
        ...structureUseOf(state, summary, { structure: 'vineyard', id: v.id }, day),
      };
    }),
    pens: penViews(state, day, summary),
    ...penShortOf(state),
    ...oxenViewOf(summary),
    ...horsesViewOf(state, day),
    ...threshingOf(state, day),
    ...threshingFloorsOf(state, summary.constructions, day),
    ...piersOf(state, summary.constructions, day),
    ...bridgesOf(state, summary, day),
    stoneBridgeBlocked: stoneBridgeBlocked(state, day),
    stoneBridgeKnown: bridgeYearReason('stone', day, state) === null,
    ...churchesOf(state),
    roads: roadViews(state, landscape, day, summary, context.ownMaps ?? {}, context.cell ?? null),
    ...fortificationsOf(state, landscape, day, obstacles),
    scene: {
      ...sceneWithCartWorld(
        sceneVillage(state, landscape, day, summary, context.baptizable === true),
        state,
        landscape,
        day,
      ),
      trails: sceneTrails(state),
      ...((context.trailContinuations ?? []).length > 0
        ? { trailContinuations: sceneTrailContinuations(context.trailContinuations ?? []) }
        : {}),
      ...trailEdgePiecesField(state, day),
      ...manorAreaField(state, landscape),
      expeditions: sceneExpeditions(state),
      ...(context.walkNet ? walkNetField(state, landscape, day) : {}),
    },
    chronicle: chronicle(state, name, context.cell),
    purchases: purchaseViews(state),
    lastMarriageDay: lastMarriageDay(state),
    manor: manorView(state, day, context.huntRunning ?? false),
    ...burntManorField(state),
    ...mapShareField(state, context),
    ...wildlifeField(state, day),
    ...weatherField(state, day),
    ...contagionField(state),
    ...dugSitesField(state, day),
    ...kilnsField(state, day),
    ...grainPitsField(state, day, summary),
    ...junctionsField(state, day, landscape),
  };
}

/** Dvojice vsí na mapě: id druhé vsi a její obydlí (`ownsOnMap`); jediná ves bez pole. */
function mapShareField(
  state: VillageState,
  context: VillageViewContext,
): Pick<VillageView, 'mapShare'> {
  const share = state.mapShare;
  // bez id druhé vsi (pohled bez `findMap`) pole nevznikne – prázdné id by bylo neplatné
  if (share === undefined || context.mapPartnerVillageId === undefined) return {};
  return {
    mapShare: {
      host: share.host,
      otherVillageId: context.mapPartnerVillageId,
      otherDwellingIds: state.dwellings.filter((d) => !ownsOnMap(state, d)).map((d) => d.id),
    },
  };
}

/** Dvorec pro kurzor „Domů“ (`manorArea`); ves bez hotového dvorce – bez pole. */
/** Vyhořelý kamenný dvorec pro jeho panel (`VillageView.burntManor`). */
function burntManorField(state: VillageState): Pick<VillageView, 'burntManor'> {
  const burnt = burntManorView(state);
  return burnt ? { burntManor: burnt } : {};
}

function manorAreaField(
  state: VillageState,
  landscape: Landscape,
): Pick<SceneVillage, 'manorArea'> {
  const area = manorArea(state, landscape);
  return area ? { manorArea: area } : {};
}

/** Kusy hotových stezek ke kraji pro mřížku kurzoru (`sceneTrailEdgePieces`); žádné – bez pole. */
function trailEdgePiecesField(
  state: VillageState,
  day: number,
): Pick<SceneVillage, 'trailEdgePieces'> {
  const pieces = sceneTrailEdgePieces(state, day);
  return pieces.length > 0 ? { trailEdgePieces: pieces } : {};
}

/**
 * Scéna se vstupem vozových tras (`cartWorldOf`) – jen když dnes jede vůz nebo spřežení; trasy
 * z něj spočítá prohlížeč (cart-routes.ts).
 */
function sceneWithCartWorld(
  scene: SceneVillage,
  state: VillageState,
  landscape: Landscape,
  day: number,
): SceneVillage {
  const drives =
    (scene.carts ?? []).some((c) => c.goal !== undefined) ||
    scene.ploughLegs?.outGoals !== undefined ||
    scene.ploughLegs?.homeGoals !== undefined;
  if (!drives) return scene;
  const world = cartWorldOf(state, day, landscape, obstaclesOf(landscape));
  // změny překážek pro vůz bývají tytéž jako ve scéně – pak se neposílají dvakrát
  const same =
    world.changes !== null &&
    scene.obstacles !== undefined &&
    JSON.stringify(world.changes) === JSON.stringify(scene.obstacles);
  // díly polí pro vůz jsou výběrem z dílů scény – pak se neposílají (prohlížeč je sestaví)
  const fieldsAsScene =
    JSON.stringify(cartFieldsOf(scene)) === JSON.stringify(world.village.fields);
  // valy vozových cest jsou tytéž jako zemní práce scény (bez jejich údajů pro vzhled)
  const earthworksAsScene =
    world.village.earthworks !== undefined &&
    JSON.stringify(cartEarthworksOf(scene)) === JSON.stringify(world.village.earthworks);
  return {
    ...scene,
    cartWorld: {
      ...world,
      ...(fieldsAsScene || earthworksAsScene
        ? {
            village: {
              ...world.village,
              ...(fieldsAsScene ? { fields: [] } : {}),
              ...(earthworksAsScene ? { earthworks: [] } : {}),
            },
            ...(fieldsAsScene ? { fieldsAsScene: true as const } : {}),
            ...(earthworksAsScene ? { earthworksAsScene: true as const } : {}),
          }
        : {}),
      ...(same ? { changes: 'obstacles' as const } : {}),
    },
  };
}

/** Počasí roku pro lištu (`VillageView.weather` – disasters.md); obyčejný rok bez údaje. */
function weatherField(state: VillageState, day: number): { weather?: WeatherView } {
  const weather = weatherView(state, day);
  return weather ? { weather } : {};
}

/**
 * Nákazy pro rozhraní (`closed`, `plagueNews`, `cattlePlague`): jen co hráč smí vědět – kdo ves
 * zavřel, jméno a vzdálenost vsí, o jejichž moru ves ví ze zpráv (news.md – Mor; poslední zpráva
 * o vsi říká „mor je“, vzdálenost známá), nejbližší první, vlna dobytčího moru na mapě. Žádný seed
 * nákaz ani den, který ještě nenastal.
 */
function contagionField(
  state: VillageState,
): Pick<VillageView, 'closed' | 'plagueNews' | 'cattlePlague'> {
  const news = (state.tidings ?? [])
    .flatMap((t) =>
      t.fact.kind === 'plague' &&
      t.fact.sick &&
      t.fact.villageId !== '' &&
      t.fact.cells !== undefined
        ? [{ name: t.fact.name, cells: t.fact.cells }]
        : [],
    )
    .sort((a, b) => a.cells - b.cells);
  return {
    ...(isVillageClosed(state) && state.closed ? { closed: { by: state.closed.by } } : {}),
    ...(news.length > 0 ? { plagueNews: news } : {}),
    ...(state.cattlePlague ? { cattlePlague: true as const } : {}),
  };
}

/** Divoká zvěř vsi (`VillageView.wildlife`); ves bez zvěře bez údaje. */
function wildlifeField(state: VillageState, day: number): { wildlife?: VillageWildlife } {
  const wildlife = wildlifeView(state, day);
  return wildlife ? { wildlife } : {};
}

/** Nákupy u sousedů na cestě pro panel (crafts.md – Nákup u sousedů). */
function purchaseViews(state: VillageState): VillagePurchase[] {
  return (state.purchases ?? []).map((p) => ({
    direction: p.direction,
    get: { ...p.get },
    payKg: Math.round(paymentValueKg(p.pay)),
    group: p.group,
    daysLeft: purchaseDaysLeft(p),
    progress: p.days > 0 ? Math.min(1, p.done / p.days) : 1,
  }));
}

/** Koně vsi (`VillageView.horses`); ves bez ohrady koní bez údaje. */
function horsesViewOf(state: VillageState, day: number): { horses?: VillageHorses } {
  const horses = horsesView(state, day);
  return horses ? { horses } : {};
}

/** Místa stáda druhu ohrady (`VillagePen.herdPlaces`) – u ohrady volů null. */
function herdPlacesOf(summary: VillageSummary, species: PenSpecies): HerdPlaces | null {
  const herd = penHerdSpecies(species);
  return herd ? { ...summary.herdPlaces[herd] } : null;
}

/** Ohrady pro panel výběru – stavba, voli, výcvik a zvířata v ohradě. */
function penViews(state: VillageState, day: number, summary: VillageSummary): VillagePen[] {
  const winter = HAY_WINTER_MONTHS.includes(dateOfDayIndex(day).month);
  return summary.pens.map((pen) => {
    const construction = state.constructions.find((c) => c.kind === 'pen' && c.penId === pen.id);
    const progress = pen.built
      ? 1
      : (summary.constructions.find((c) => c.id === construction?.id)?.progress ?? 0);
    const wear = (state.pens ?? []).find((p) => p.id === pen.id)?.wear;
    return {
      id: pen.id,
      species: pen.species,
      squares: 1 + (pen.extraSquares?.length ?? 0),
      places: pen.places,
      animals: pen.animals,
      herdPlaces: herdPlacesOf(summary, pen.species),
      extension: extensionProgress(state, summary, pen).extension ?? null,
      built: pen.built,
      progress,
      team: pen.team,
      training: pen.training,
      cows: winter && pen.built && pen.species === 'cattle' ? pen.animals : 0,
      oxen: (pen.oxen?.trained ?? 0) + (pen.oxen?.training ?? 0),
      condition: structureCondition(wear, 'pen', day),
      abandoned: isAbandoned(wear),
      repair: repairProgress(summary.constructions, 'pen', pen.id),
      ...structureUseOf(state, summary, { structure: 'pen', id: pen.id }, day),
    };
  });
}
