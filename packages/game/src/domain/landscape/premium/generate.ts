import { seatSlot } from '../../world/skeleton/sites';
import { obstaclesOf, type ObstacleLayer } from '../obstacles';
import { transferPrecision } from '../quantize';
import { deriveSeed } from '../random';
import type { SkeletonTerrainOptions } from '../skeleton/terrain';
import type { SkeletonSlice } from '../skeleton/types';
import type { Terrain, TerrainOptions } from '../terrain';
import type { Landscape, LayerVersions } from '../types';
import { assetPassOf } from './asset-passes';
import type { PlacedPremiumAsset, PremiumAsset } from './assets';
import { PREMIUM_TYPES } from './catalog';
import { MOUNTAIN_PASS_PASSES, SKELETON_MOUNTAIN_PASS_PASSES } from './mountain-pass';
import { SKELETON_WATER_PASSES, WATER_PASSES } from './water';
import {
  SKELETON_PREMIUM_SLOTS,
  type PremiumFeatures,
  type PremiumSite,
  type PremiumType,
} from './types';

/**
 * Verze prémiového průchodu (premium-landscapes.md – Generátor). Ukládá se u sídla s prémiovým
 * typem v `LayerVersions.premium`; chybí = 1, jako u vrstvy překážek (návrh Clauda). Po ostrém
 * spuštění vyžaduje změna průchodu kteréhokoli typu novou verzi – průměrnou krajinu (bez typu)
 * průchod nemění nikdy. 1 = typy kostry s vlastní řekou s náhodným vstupem a výstupem (bez
 * výřezu – jen uložená vývojová sídla); 2 = prémie na kostře (world-skeleton.md – Mapa z kostry):
 * typ jen na svých místech kostry (`SKELETON_PREMIUM_SLOTS`, řeku a stezku bere z výřezu).
 */
export const PREMIUM_LAYER_VERSION = 2;

/** Verze prémiového průchodu, které generátor umí. */
export type PremiumLayerVersion = NonNullable<LayerVersions['premium']>;

/** Verze průchodu z verzí vrstev – chybí = 1; neznámá verze vyhodí RangeError. */
export function premiumVersionOf(versions: LayerVersions): PremiumLayerVersion {
  const version = versions.premium ?? 1;
  if (version !== 1 && version !== 2) {
    throw new RangeError(`Neznámá verze prémiového průchodu: ${String(version)}`);
  }
  return version;
}

/**
 * Smí typ v dané verzi průchodu vzniknout na mapě s tímto výřezem kostry? Verze 1 jen na suché
 * mapě (výřez null) – řeku si typ přidá sám; typ jen na kostře (bez průchodu 1 – říční niva,
 * Skalní meandr) ve verzi 1 vůbec. Verze 2: typ jen na svých místech kostry
 * (`SKELETON_PREMIUM_SLOTS` obsahuje `seatSlot(výřez)`). Jinak RangeError – takové sídlo hra nezaloží
 * (`placeSeat`).
 */
export function assertPremiumSlot(
  type: PremiumType,
  version: PremiumLayerVersion,
  slice: SkeletonSlice | null,
): void {
  if (version === 1) {
    if (slice) throw new RangeError(`Prémiový typ ${type} na mapě z kostry jen s premium: 2.`);
    // Typ, který vznikl až s prémií na kostře (říční niva), průchod 1 nemá.
    if (!PREMIUM_PASSES[type] && SKELETON_PREMIUM_PASSES[type]) {
      throw new RangeError(`Prémiový typ ${type} je jen na kostře (premium: 2).`);
    }
    return;
  }
  const expected = SKELETON_PREMIUM_SLOTS[type];
  const slot = seatSlot(slice);
  if (slot === null || !expected.includes(slot)) {
    throw new RangeError(
      `Prémiový typ ${type} (premium: 2) patří na místo ${expected.join(' nebo ')}, výřez je ${String(slot)}.`,
    );
  }
}

/** Vstup průchodu typu (i průchodu assetu) při generování krajiny. */
export interface PremiumPassContext {
  /** Typ mapy; krajina jen s assety (testy, vývojová stránka) typ nemá. */
  readonly type: PremiumType | undefined;
  /** Assety pokusu (`Landscape.assets`) – pravidlo místa assetu podle nich (paseky průsmyku). */
  readonly assets: readonly PlacedPremiumAsset[];
  readonly version: PremiumLayerVersion;
  /**
   * Vlastní seed průchodu (`deriveSeed(seed pokusu, 'premium')`) – průchod nebere náhodu
   * z vrstev průměrné krajiny, takže se jim nic nepřelosuje.
   */
  readonly seed: number;
  /** Verze vrstev průměrné krajiny, nad kterou průchod běží. */
  readonly versions: LayerVersions;
  /** Výřez kostry mapy (prémie na kostře, verze 2); null = suchá mapa. */
  readonly skeleton: SkeletonSlice | null;
}

/** Vstup hledání prvků typu – na serveru i v prohlížeči stejný. */
export interface PremiumSiteContext {
  /** Krajina s přesností prohlížeče (`transferPrecision`) – obě strany počítají ze stejných čísel. */
  readonly landscape: Landscape;
  /** Vrstva překážek krajiny – líně, z mezipaměti původního objektu krajiny (`obstaclesOf`). */
  obstacles(): ObstacleLayer;
  /** Prvky typu mapy (u assetu – stezka průsmyku nesmí vést přes naleziště); u typu chybí. */
  readonly typeSites?: readonly PremiumSite[];
}

/**
 * Prémiový průchod jednoho typu. Úpravy vrstev běží při generování (jen server – prohlížeč
 * dostane hotové vrstvy přenosem); prvky typu hledá `sites` v hotové krajině na serveru
 * i v prohlížeči, proto jen deterministickou matematikou (`det-math.ts`, celá složka `premium/`
 * je v deterministické vrstvě – hlídá ESLint). Úpravy vrstvy překážek patří do rozmisťovačů
 * (`landscape.premium` jde přenosem i do prohlížeče). Chybějící úprava = vrstva průměrné krajiny.
 */
export interface PremiumPass {
  /**
   * Parametry terénu typu (`generateTerrain`) – terén se pak generuje ze seedu terénu pokusu
   * s nimi, ne z terénu průměrné krajiny (horský průsmyk – potok z průlomu). Náhoda vrstev zůstane.
   */
  readonly terrainOptions?: TerrainOptions;
  /**
   * Parametry terénu mapy z kostry (`generateSkeletonTerrain`) – terén se generuje znovu ze seedu
   * terénu pokusu a výřezu s nimi (vyvýšenina nad brodem – jeden brod; průsmyk – potok z průlomu u bodu
   * stezky). Jen prémie na kostře.
   */
  readonly skeletonTerrainOptions?: SkeletonTerrainOptions;
  /** Terén před vegetací – výšky, voda, potok, místo pro vesnici (smí upravit předaný objekt). */
  readonly terrain?: (terrain: Terrain, ctx: PremiumPassContext) => Terrain;
  /**
   * Nájezdy k brodům (`rampFords`) po `terrain` a zachování mokřadů, před `finishTerrain`;
   * kontrola typu pak hlídá přístup pěšky k brodům a na plošinu (`fordAccessFailure`).
   */
  readonly fordRamps?: true;
  /**
   * Úprava terénu po `terrain` a po zachování mokřadů (`keepWetlands`) – výšky se pak už nemění,
   * takže místo vybrané z nich najde i prohlížeč v hotové krajině (lom průsmyku – `cutQuarry`).
   */
  readonly finishTerrain?: (terrain: Terrain, ctx: PremiumPassContext) => Terrain;
  /**
   * Úrodnost se počítá s průměrnou výškou souše průměrné krajiny pokusu, ne upraveného terénu
   * (typy reliéfu – hora zvedne průměr a zbytek mapy by vyšel úrodnější; výhoda nesouvisející
   * s typem pryč).
   */
  readonly fertilityAverageMean?: true;
  /** Povrch (kódy `SURFACE_CODES`) před úrodností. */
  readonly vegetation?: (
    surface: Uint8Array,
    terrain: Terrain,
    ctx: PremiumPassContext,
  ) => Uint8Array;
  /** Úrodnost 0–100 (voda 0). */
  readonly fertility?: (
    fertility: Uint8Array,
    terrain: Terrain,
    surface: Uint8Array,
    ctx: PremiumPassContext,
  ) => Uint8Array;
  /** Prvky typu; null = prvek v krajině chybí (pokus neprojde kontrolou typu – `checkPremium`). */
  readonly sites: (ctx: PremiumSiteContext) => readonly PremiumSite[] | null;
}

/**
 * Průchody typů ve verzi 1 (vlastní řeka na suché mapě – jen uložená vývojová sídla). Typ bez
 * průchodu 1 (říční niva, Skalní meandr) ve verzi 1 nevznikne (`assertPremiumSlot`).
 */
const PREMIUM_PASSES: Partial<Record<PremiumType, PremiumPass>> = {
  ...WATER_PASSES,
  ...MOUNTAIN_PASS_PASSES,
};

/**
 * Průchody typů ve verzi 2 (prémie na kostře) – řeku a stezku berou z výřezu: soutok, říční niva
 * a Skalní meandr (`water.ts`), horský průsmyk (`mountain-pass.ts`).
 */
const SKELETON_PREMIUM_PASSES: Partial<Record<PremiumType, PremiumPass>> = {
  ...SKELETON_WATER_PASSES,
  ...SKELETON_MOUNTAIN_PASS_PASSES,
};

const KNOWN_TYPES: ReadonlySet<string> = new Set(PREMIUM_TYPES);

/**
 * Průchod typu ve verzi (null = typ bez průchodu v této verzi); neznámý typ vyhodí RangeError
 * jako neznámá verze.
 */
function premiumPassOf(type: PremiumType, version: PremiumLayerVersion): PremiumPass | null {
  if (!KNOWN_TYPES.has(type)) throw new RangeError(`Neznámý prémiový typ: ${String(type)}`);
  return (version === 2 ? SKELETON_PREMIUM_PASSES[type] : PREMIUM_PASSES[type]) ?? null;
}

/** Hlídá kontrola typu přístup pěšky k brodům krajiny (`PremiumPass.fordRamps`)? */
export function premiumFordRamps(landscape: Landscape): boolean {
  const type = landscape.premium;
  return type !== undefined && premiumPassOf(type, landscape.skeleton ? 2 : 1)?.fordRamps === true;
}

/** Umí generátor prémiový typ ve verzi průchodu (má průchod)? Bez verze verze 1. */
export function hasPremiumPass(type: PremiumType, version: PremiumLayerVersion = 1): boolean {
  return premiumPassOf(type, version) !== null;
}

/** Úpravy vrstev jednoho pokusu – bez úpravy vrací vrstvu beze změny. */
export interface PremiumGeneration {
  /** Průchod mění terén / povrch – vrstvy průměrné krajiny pak nejde použít znovu. */
  readonly changesTerrain: boolean;
  readonly changesVegetation: boolean;
  /**
   * Parametry terénu typu – terén se generuje s nimi znovu ze seedu terénu (ne kopie terénu
   * průměrné krajiny); null = terén průměrné krajiny.
   */
  readonly terrainOptions: TerrainOptions | null;
  /**
   * Parametry terénu mapy z kostry typu – terén se generuje s nimi znovu z výřezu (ne kopie
   * terénu průměrné krajiny); null = bez nich (i na suché mapě).
   */
  readonly skeletonTerrainOptions: SkeletonTerrainOptions | null;
  /** Úrodnost s průměrnou výškou souše průměrné krajiny pokusu (`PremiumPass.fertilityAverageMean`). */
  readonly fertilityAverageMean: boolean;
  terrain(terrain: Terrain): Terrain;
  /** Nájezdy k brodům před `finishTerrain` (`PremiumPass.fordRamps`). */
  readonly fordRamps: boolean;
  /** Po `terrain` a po zachování mokřadů (`PremiumPass.finishTerrain`). */
  finishTerrain(terrain: Terrain): Terrain;
  vegetation(surface: Uint8Array, terrain: Terrain): Uint8Array;
  fertility(fertility: Uint8Array, terrain: Terrain, surface: Uint8Array): Uint8Array;
}

/**
 * Prémiový průchod pokusu `attemptSeed` – generátor ho volá po každé vrstvě: průchod typu
 * a za ním průchody assetů (`assets`, pravidlo místa assetu podle typu mapy – `assetPassOf`)
 * v pořadí seznamu. Terén typu (`terrainOptions`, `skeletonTerrainOptions`), nájezdy k brodům
 * a průměr souše určuje jen typ. Výřez kostry (`skeleton`, null = suchá mapa) musí typu a verzi
 * odpovídat (`assertPremiumSlot`). Bez typu (krajina jen s assety) jen průchody assetů.
 */
export function premiumGeneration(
  type: PremiumType | undefined,
  attemptSeed: number,
  versions: LayerVersions,
  skeleton: SkeletonSlice | null = null,
  assets: readonly PlacedPremiumAsset[] = [],
): PremiumGeneration {
  const version = premiumVersionOf(versions);
  const pass = type === undefined ? null : premiumPassOf(type, version);
  if (type !== undefined) assertPremiumSlot(type, version, skeleton);
  const ctx: PremiumPassContext = {
    type,
    assets,
    version,
    seed: deriveSeed(attemptSeed, 'premium'),
    versions,
    skeleton,
  };
  const passes = [...(pass ? [pass] : []), ...assets.map(({ asset }) => assetPassOf(asset, type))];
  const skeletonTerrainOptions = skeleton ? (pass?.skeletonTerrainOptions ?? null) : null;
  return {
    changesTerrain:
      passes.some((p) => p.terrain !== undefined || p.finishTerrain !== undefined) ||
      pass?.terrainOptions !== undefined ||
      skeletonTerrainOptions !== null,
    changesVegetation: passes.some((p) => p.vegetation !== undefined),
    terrainOptions: pass?.terrainOptions ?? null,
    fordRamps: pass?.fordRamps === true,
    skeletonTerrainOptions,
    fertilityAverageMean: pass?.fertilityAverageMean === true,
    terrain: (terrain) => passes.reduce((t, p) => p.terrain?.(t, ctx) ?? t, terrain),
    finishTerrain: (terrain) => passes.reduce((t, p) => p.finishTerrain?.(t, ctx) ?? t, terrain),
    vegetation: (surface, terrain) =>
      passes.reduce((s, p) => p.vegetation?.(s, terrain, ctx) ?? s, surface),
    fertility: (fertility, terrain, surface) =>
      passes.reduce((f, p) => p.fertility?.(f, terrain, surface, ctx) ?? f, fertility),
  };
}

const preciseCache = new WeakMap<Landscape, Landscape>();

/**
 * Kontext hledání prvků – krajina s přesností prohlížeče (jeden objekt na krajinu, ať mezipaměti
 * podle objektu – naleziště průsmyku – platí pro typ i všechny assety) a líná vrstva překážek.
 */
function siteContext(landscape: Landscape): PremiumSiteContext {
  let precise = preciseCache.get(landscape);
  if (!precise) {
    precise = transferPrecision(landscape);
    preciseCache.set(landscape, precise);
  }
  return { landscape: precise, obstacles: () => obstaclesOf(landscape) };
}

const typeSitesCache = new WeakMap<Landscape, readonly PremiumSite[] | null>();

/**
 * Prvky typu krajiny (bez assetů); null = typ bez průchodu nebo prvek typu chybí. Krajina bez
 * typu – prázdný seznam.
 */
export function premiumTypeSitesOf(landscape: Landscape): readonly PremiumSite[] | null {
  const type = landscape.premium;
  if (type === undefined) return [];
  const cached = typeSitesCache.get(landscape);
  if (cached !== undefined) return cached;
  const pass = premiumPassOf(type, landscape.skeleton ? 2 : 1);
  const sites = pass?.sites(siteContext(landscape)) ?? null;
  typeSitesCache.set(landscape, sites);
  return sites;
}

const assetSitesCache = new WeakMap<Landscape, Map<PremiumAsset, readonly PremiumSite[] | null>>();

/**
 * Prvky assetu `asset` v krajině podle pravidla místa assetu na typu mapy (`assetPassOf`); null =
 * asset se na mapu nevešel (nebo typ mapy sám chybí). Asset nemusí být v seznamu krajiny – tak
 * generátor zjistí, jestli se vejde (`missingPremiumAssets`).
 */
export function premiumAssetSitesOf(
  landscape: Landscape,
  asset: PremiumAsset,
): readonly PremiumSite[] | null {
  let byAsset = assetSitesCache.get(landscape);
  if (!byAsset) {
    byAsset = new Map();
    assetSitesCache.set(landscape, byAsset);
  }
  const cached = byAsset.get(asset);
  if (cached !== undefined) return cached;
  const typeSites = premiumTypeSitesOf(landscape);
  const sites =
    typeSites === null
      ? null
      : assetPassOf(asset, landscape.premium).sites({ ...siteContext(landscape), typeSites });
  byAsset.set(asset, sites);
  return sites;
}

const featuresCache = new WeakMap<Landscape, PremiumFeatures | null>();

/**
 * Prvky prémiové krajiny (naleziště, brod, průsmyk…) – prvky typu a za nimi prvky assetů v pořadí
 * `Landscape.assets`; čistá funkce krajiny, spočítaná jednou na objekt krajiny jako `obstaclesOf`.
 * Vychází z krajiny s přesností prohlížeče, takže prohlížeči (krajina z přenosu) vyjde stejně
 * jako serveru. null = krajina bez typu i assetů, typ bez prvků, nebo asset ze seznamu chybí.
 * Verzi průchodu krajina nenese – určí ji výřez: prémie na mapě z kostry je vždy verze 2, verze
 * 1 výřez nikdy nemá.
 */
export function premiumFeaturesOf(landscape: Landscape): PremiumFeatures | null {
  const type = landscape.premium;
  const assets = landscape.assets ?? [];
  if (type === undefined && assets.length === 0) return null;
  const cached = featuresCache.get(landscape);
  if (cached !== undefined) return cached;
  const sites: PremiumSite[] = [...(premiumTypeSitesOf(landscape) ?? [])];
  let complete = premiumTypeSitesOf(landscape) !== null;
  for (const { asset } of assets) {
    const own = complete ? premiumAssetSitesOf(landscape, asset) : null;
    if (own === null) complete = false;
    else sites.push(...own);
  }
  const features = !complete ? null : type === undefined ? { sites } : { type, sites };
  featuresCache.set(landscape, features);
  return features;
}
