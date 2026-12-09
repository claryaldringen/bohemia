import { checkBand } from './band';
import { withStreamFord } from './stream-ford';
import { computeFertility, meanLandHeight } from './fertility';
import {
  assertPremiumSlot,
  hasPremiumPass,
  premiumGeneration,
  premiumVersionOf,
  type PremiumGeneration,
} from './premium/generate';
import {
  PROVISIONAL_ASSETS,
  skeletonAssets,
  type PlacedPremiumAsset,
  type PremiumAsset,
} from './premium/assets';
import { assetDrawOrder, CALIBRATION, drawAssets, excludedAssets } from './premium/calibrate';
import { checkPremium, missingPremiumAssets } from './premium/check';
import { cliffWallsOf } from './cliff-walls';
import { QUARRY } from './premium/deposits';
import { chernozemRoomHa } from './premium/soil-forest';
import { beeTreeSpots } from './premium/trees';
import { mapValue, mapValueTotal, PREMIUM_VALUE } from './premium/value';
import { goldPlacerSites } from './premium/water';
import type { PremiumType } from './premium/types';
import { deriveSeed } from './random';
import { generateSkeletonTerrain } from './skeleton/terrain';
import { withTrailFords } from './skeleton/trail-fords';
import { isEmptySlice, type SkeletonSlice } from './skeleton/types';
import { generateTerrain, type Terrain } from './terrain';
import { keepWetlands } from './wetlands';
import { rampFords } from './premium/ford-ramp';
import {
  CELL_SIZE_M,
  CURRENT_LAYER_VERSIONS,
  SKELETON_LAYER_VERSION,
  type Landscape,
  type LayerVersions,
} from './types';
import { generateVegetation } from './vegetation';

export const MAX_ATTEMPTS = 16;

/** Žádný z `MAX_ATTEMPTS` pokusů nepadl do pásma srovnatelnosti (i s kontrolou prémiového typu). */
export class BandFailureError extends Error {
  constructor(readonly seed: number) {
    super(`Krajina pro seed ${seed} nesplnila pásmo ani na ${MAX_ATTEMPTS} pokusů.`);
    this.name = 'BandFailureError';
  }
}

/** Verze, které generátor umí, po vrstvách. */
const KNOWN_VERSIONS: { readonly [K in keyof LayerVersions]-?: readonly LayerVersions[K][] } = {
  terrain: [1, 2],
  vegetation: [1, 2],
  fertility: [1, 2],
  obstacles: [1, 2],
  premium: [1, 2],
  skeleton: [SKELETON_LAYER_VERSION],
};

/**
 * Výřez kostry mapy – prázdný výřez (`isEmptySlice` – bez řek, stezek i hor) je suchá mapa (null);
 * suchá mapa u hor má výřez se stranami k horám. Verze `skeleton` patří jen k neprázdnému
 * výřezu a naopak; prémiový typ musí výřezu odpovídat (`assertPremiumSlot` – na kostře jen
 * `premium: 2` a typ kostry na svém místě), jinak `RangeError`.
 */
function skeletonOf(
  versions: LayerVersions,
  skeleton: SkeletonSlice | null | undefined,
  premium: PremiumType | undefined,
): SkeletonSlice | null {
  const slice = skeleton && !isEmptySlice(skeleton) ? skeleton : null;
  if (slice && versions.skeleton === undefined) {
    throw new RangeError('Výřez kostry bez verze vrstvy skeleton.');
  }
  if (!slice && versions.skeleton !== undefined) {
    throw new RangeError(`Verze vrstvy skeleton ${String(versions.skeleton)} bez výřezu kostry.`);
  }
  if (premium !== undefined) assertPremiumSlot(premium, premiumVersionOf(versions), slice);
  return slice;
}

/**
 * Krajina pro nové sídlo: první pokus (seed, seed+1, …), který padne do pásma srovnatelnosti.
 * Vrací i seed přijatého pokusu – ten se ukládá u sídla, aby krajinu ukotvil i při pozdějším
 * ladění pásma (uložené sídlo se pak generuje jen přes generateLandscapeAttempt). S prémiovým
 * typem (návrh Clauda) se celé pásmo měří na průměrné krajině pokusu – vrstvách před prémiovým
 * průchodem –, takže bonus typu nevytáhne do pásma základ, který by neprošel; prémiová krajina
 * pak musí splnit dolní meze pásma (start není horší) a kontrolu typu (`checkPremium`). Neznámý
 * typ vyhodí RangeError jako neznámá verze. Výřez kostry (`skeleton`, world-skeleton.md – Mapa z kostry)
 * je čtvrtý vstup: s řekou terén „řeka první“, se stezkou jen nese výřez; null = suchá mapa bit
 * po bitu jako dřív. Prémiový typ na výřezu = prémie na kostře (`premium: 2`, typ na svém místě
 * kostry – `assertPremiumSlot`): pásmo jako u mapy z kostry bez typu, prémie navíc dolní meze,
 * kontrolu typu i kontrolu kostry. Assety (`assets`, premium-landscapes.md – Kalibrace) dostane
 * prémiová mapa podle typu (`PROVISIONAL_ASSETS`); zadané assety bez typu položí na průměrnou
 * mapu (testy, vývojová stránka) – pásmo pak jako u prémie. Asset, který se nevejde, se nepoloží
 * (`premiumLandscape`).
 */
export function generateAcceptedLandscape(
  seed: number,
  versions: LayerVersions = CURRENT_LAYER_VERSIONS,
  premium?: PremiumType,
  skeleton?: SkeletonSlice | null,
  assets?: readonly PlacedPremiumAsset[],
): { seed: number; landscape: Landscape } {
  for (const [layer, version] of Object.entries(versions)) {
    const known = KNOWN_VERSIONS[layer as keyof LayerVersions] as readonly unknown[] | undefined;
    if (!known?.includes(version)) {
      throw new RangeError(`Neznámá verze vrstvy ${layer}: ${String(version)}`);
    }
  }
  // Neznámý typ → RangeError hned.
  if (premium !== undefined) hasPremiumPass(premium, premiumVersionOf(versions));
  const slice = skeletonOf(versions, skeleton, premium);
  const requested = requestedAssets(premium, versions, assets, slice);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const attemptSeed = (seed + attempt) >>> 0;
    const average = averageLayers(attemptSeed, versions, slice);
    const plain = assemble(attemptSeed, versions, average, undefined, [], slice);
    if (!checkBand(plain, versions).ok) continue;
    if (premium === undefined && requested?.length === 0) {
      return { seed: attemptSeed, landscape: plain };
    }
    // dorovnání assety jen u pokusu, jehož krajina typu bez assetů pásmem projde
    const landscape = premiumLandscape(
      attemptSeed,
      versions,
      premium,
      requested,
      average,
      slice,
      (bare) => checkBand(bare, versions).ok,
    );
    if (landscape && checkBand(landscape, versions).ok) return { seed: attemptSeed, landscape };
  }
  throw new BandFailureError(seed);
}

/**
 * Assety pokusu: zadané; prémie na kostře (`premium: 2`) bez zadaných assetů null – dorovná je
 * kalibrace (`calibratedLandscape`); prémie verze 1 (uložená vývojová sídla) prozatímní assety
 * typu (`PROVISIONAL_ASSETS`). Bez typu žádné – kromě sídla odříznutého nováčka: suchá mapa bez
 * typu s verzí `premium: 2` (`PREMIUM_SEAT_VERSIONS`) je průměrná krajina dorovnaná assety na
 * cíl (Martin 2. 12. 2026: „Ok, v tom případě to udělejme jak říkáš, použijme průměrnou mapu
 * dorovnanou assety“ – premium-landscapes.md, Kalibrace). Ostatní průměrné mapy (vsi synů,
 * prázdná políčka, NPC) verzi `premium` nemají – beze změny.
 */
function requestedAssets(
  premium: PremiumType | undefined,
  versions: LayerVersions,
  assets: readonly PlacedPremiumAsset[] | undefined,
  slice: SkeletonSlice | null,
): readonly PlacedPremiumAsset[] | null {
  if (assets) return assets;
  // suchá mapa – i u hor (výřez jen se stranami k horám)
  const dry = slice === null || (slice.rivers.length === 0 && slice.trails.length === 0);
  if (premium === undefined) return versions.premium === 2 && dry ? null : [];
  return premiumVersionOf(versions) === 2 ? null : PROVISIONAL_ASSETS[premium];
}

/**
 * Prémiová krajina pokusu s assety, které se vešly (premium-landscapes.md – Kalibrace, Asset sedí
 * ke krajině): assety, které se nevejdou (`missingPremiumAssets`), se vynechají a vrstvy pokusu se
 * spočítají znovu bez nich – asset, který se nepoložil, v krajině nic nezmění. Deterministické,
 * přijetí i uložené sídlo (`generateLandscapeAttempt`) tak vyjdou stejně.
 */
function premiumLandscape(
  attemptSeed: number,
  versions: LayerVersions,
  premium: PremiumType | undefined,
  assets: readonly PlacedPremiumAsset[] | null,
  average: Layers | null,
  slice: SkeletonSlice | null,
): Landscape;
function premiumLandscape(
  attemptSeed: number,
  versions: LayerVersions,
  premium: PremiumType | undefined,
  assets: readonly PlacedPremiumAsset[] | null,
  average: Layers | null,
  slice: SkeletonSlice | null,
  acceptBare: (bare: Landscape) => boolean,
): Landscape | null;
function premiumLandscape(
  attemptSeed: number,
  versions: LayerVersions,
  premium: PremiumType | undefined,
  assets: readonly PlacedPremiumAsset[] | null,
  average: Layers | null,
  slice: SkeletonSlice | null,
  acceptBare?: (bare: Landscape) => boolean,
): Landscape | null {
  if (assets === null) {
    return calibratedLandscape(attemptSeed, versions, premium, average, slice, acceptBare);
  }
  let placed = assets;
  for (;;) {
    const layers = premiumLayers(attemptSeed, versions, premium, placed, average, slice);
    const landscape = assemble(attemptSeed, versions, layers, premium, placed, slice);
    const missing = missingPremiumAssets(landscape);
    if (missing.length === 0) return landscape;
    placed = placed.filter((a) => !missing.includes(a.asset));
  }
}

/**
 * Prémiová krajina pokusu dorovnaná assety na cíl (premium-landscapes.md – Kalibrace; Martin
 * 2. 12. 2026: „Ideálně na nivu“): krajina typu bez assetů, její hodnota (`mapValue`) a rozdíl
 * k cíli `PREMIUM_VALUE.targetKg`; mapě pod cílem směs assetů vylosovaná vlastním seedem
 * (`drawAssets` – brtě a náplavy nejvýš tolik, kolik se jich na mapu vejde). Asset, který se
 * nevešel, se vyřadí a směs se vylosuje znovu bez něj. Mapa nad cílem zůstane bez assetů.
 * Deterministické – přijetí i uložené sídlo vyjdou stejně. Přijetí (`acceptBare`) dorovnává jen
 * pokus, jehož krajina typu bez assetů projde pásmem – jinak null (pokus neprošel).
 */
function calibratedLandscape(
  attemptSeed: number,
  versions: LayerVersions,
  premium: PremiumType | undefined,
  average: Layers | null,
  slice: SkeletonSlice | null,
  acceptBare?: (bare: Landscape) => boolean,
): Landscape | null {
  const build = (assets: readonly PlacedPremiumAsset[]): Landscape =>
    assemble(
      attemptSeed,
      versions,
      premiumLayers(attemptSeed, versions, premium, assets, average, slice),
      premium,
      assets,
      slice,
    );
  const bare = build([]);
  if (acceptBare && !acceptBare(bare)) return null;
  const gap = PREMIUM_VALUE.targetKg - mapValueTotal(mapValue(bare));
  if (gap <= CALIBRATION.toleranceKg) return bare;
  const order = assetDrawOrder(deriveSeed(attemptSeed, 'premium-assets'));
  const maxSize = assetRoom(bare);
  const excluded = new Set<PremiumAsset>(excludedAssets(premium));
  for (;;) {
    const assets = drawAssets(gap, order, excluded, maxSize, slice?.discoveryYears);
    if (assets.length === 0) return bare;
    const landscape = build(assets);
    const missing = missingPremiumAssets(landscape);
    if (missing.length === 0 && !quarryBreaksType(landscape, premium)) return landscape;
    for (const asset of missing.length > 0 ? missing : (['quarry'] as const)) excluded.add(asset);
  }
}

/**
 * Pojistka lomu na nivě, Skalním meandru a soutoku (premium-landscapes.md – Dorovnání assety):
 * stěna lomu je jediný losovaný asset, který mění terén; kdyby i mimo zakázaná místa
 * (`QUARRY_SPUR_CLEAR`) zavřela přístup ke brodu nebo na plošinu (kontrola typu – `checkPremium`),
 * nebo by skalní stěna nepokryla čelo (`QUARRY.minFaceShare` – stěnu přeruší jiný prvek nebo
 * voda a zbytek čela by byl sráz bez skal), lom se nevejde a směs se vylosuje bez něj. Průsmyk
 * (vlastní lom v kopcích) a průměrná mapa beze změny.
 */
function quarryBreaksType(landscape: Landscape, premium: PremiumType | undefined): boolean {
  if (premium === undefined || premium === 'mountain-pass') return false;
  if (!landscape.assets?.some((a) => a.asset === 'quarry')) return false;
  const faceM = cliffWallsOf(landscape)
    .filter((w) => w.kind === 'quarry')
    .reduce((sum, w) => sum + w.lengthM, 0);
  if (faceM < QUARRY.minFaceShare * 2 * QUARRY.halfLengthM) return true;
  return !checkPremium(landscape).ok;
}

/**
 * Kolik brtí, náplavů a hektarů černozemě se na mapu vejde – hledá se v krajině bez assetů (brtě
 * ani náplavy vrstvy nemění, černozem jen úrodnost); ostatní assety vyzkouší až položení.
 */
function assetRoom(bare: Landscape): Partial<Record<PremiumAsset, number>> {
  const with_ = (asset: PremiumAsset, size: number): Landscape => ({
    ...bare,
    assets: [{ asset, size }],
  });
  return {
    'bee-trees': beeTreeSpots(with_('bee-trees', 1000)).length,
    'gold-placers': goldPlacerSites(with_('gold-placers', 1000))?.length ?? 0,
    chernozem: chernozemRoomHa(bare),
  };
}

/** Krajina z vylosovaného seedu – první pokus v pásmu srovnatelnosti. */
export function generateLandscape(
  seed: number,
  versions: LayerVersions = CURRENT_LAYER_VERSIONS,
  premium?: PremiumType,
  skeleton?: SkeletonSlice | null,
  assets?: readonly PlacedPremiumAsset[],
): Landscape {
  return generateAcceptedLandscape(seed, versions, premium, skeleton, assets).landscape;
}

/**
 * Krajina přesně z daného seedu, bez kontroly pásma – pro uložená sídla a měření. Prémiový typ
 * (premium-landscapes.md) je třetí vstup: jeho průchod upraví vrstvy po terénu, vegetaci
 * a úrodnosti (`premiumGeneration`, vlastní seed – náhoda vrstev se nemění) a krajina nese typ.
 * Bez typu je krajina bit po bitu jako dřív. Průměrné vrstvy se tu nepočítají zbytečně: každá
 * vrstva vznikne jednou (průchod, který mění terén, dostane rovnou čerstvý terén) – vyjde stejně
 * jako prémiová krajina přijatého pokusu v `generateAcceptedLandscape`. Výřez kostry a assety
 * jako tam.
 */
export function generateLandscapeAttempt(
  attemptSeed: number,
  versions: LayerVersions,
  premium?: PremiumType,
  skeleton?: SkeletonSlice | null,
  assets?: readonly PlacedPremiumAsset[],
): Landscape {
  const slice = skeletonOf(versions, skeleton, premium);
  const requested = requestedAssets(premium, versions, assets, slice);
  if (premium === undefined && requested?.length === 0) {
    return assemble(
      attemptSeed,
      versions,
      averageLayers(attemptSeed, versions, slice),
      undefined,
      [],
      slice,
    );
  }
  return premiumLandscape(attemptSeed, versions, premium, requested, null, slice);
}

/** Vrstvy pokusu před sestavením krajiny. */
interface Layers {
  readonly terrain: Terrain;
  readonly surface: Uint8Array;
  readonly fertility: Uint8Array;
}

/** Vrstvy průměrné krajiny pokusu – terén a voda → vegetace → úrodnost. */
function averageLayers(
  attemptSeed: number,
  versions: LayerVersions,
  slice: SkeletonSlice | null = null,
): Layers {
  const terrain = averageTerrain(attemptSeed, versions, slice);
  const surface = averageVegetation(attemptSeed, versions, terrain);
  const fertility = averageFertility(attemptSeed, versions, terrain, surface);
  return { terrain, surface, fertility };
}

/** Terén průměrné krajiny pokusu – s výřezem kostry terén mapy z kostry. */
function averageTerrain(
  attemptSeed: number,
  versions: LayerVersions,
  slice: SkeletonSlice | null = null,
): Terrain {
  const seed = deriveSeed(attemptSeed, 'terrain');
  return slice
    ? generateSkeletonTerrain(seed, versions.terrain, slice)
    : generateTerrain(seed, versions.terrain);
}

/**
 * Terén, který dostane průchod typu: vlastní terén typu (`terrainOptions` – generuje se znovu
 * ze seedu terénu pokusu; na mapě z kostry `skeletonTerrainOptions` z výřezu), kopie terénu
 * průměrné krajiny (přijetí – ten zůstane pro pásmo), nebo terén průměrné krajiny spočítaný
 * jednou (uložené sídlo).
 */
function passTerrain(
  attemptSeed: number,
  versions: LayerVersions,
  pass: PremiumGeneration,
  average: Layers | null,
  slice: SkeletonSlice | null,
): Terrain {
  if (slice && pass.skeletonTerrainOptions) {
    return generateSkeletonTerrain(
      deriveSeed(attemptSeed, 'terrain'),
      versions.terrain,
      slice,
      pass.skeletonTerrainOptions,
    );
  }
  if (pass.terrainOptions) {
    return generateTerrain(
      deriveSeed(attemptSeed, 'terrain'),
      versions.terrain,
      pass.terrainOptions,
    );
  }
  return average ? cloneTerrain(average.terrain) : averageTerrain(attemptSeed, versions, slice);
}

function averageVegetation(
  attemptSeed: number,
  versions: LayerVersions,
  terrain: Terrain,
): Uint8Array {
  return generateVegetation(deriveSeed(attemptSeed, 'vegetation'), terrain, versions.vegetation);
}

function averageFertility(
  attemptSeed: number,
  versions: LayerVersions,
  terrain: Terrain,
  surface: Uint8Array,
  meanHeight?: number,
): Uint8Array {
  return computeFertility(
    deriveSeed(attemptSeed, 'fertility'),
    terrain,
    surface,
    versions.fertility,
    meanHeight,
  );
}

/**
 * Vrstvy prémiové krajiny pokusu: průchod typu po každé vrstvě. Se zadanými vrstvami průměrné
 * krajiny (přijetí – měří se na nich pásmo) se použijí znovu ty, které průchod nemění; průchod
 * dostane vlastní kopie (terén zkopírovaný – nebo vlastní terén typu, `passTerrain` –, povrch
 * a úrodnost `slice()`), takže průměrné vrstvy zůstanou, jak byly. Bez nich (uložené sídlo) se
 * každá vrstva spočítá jen jednou – vegetace a úrodnost průměrné krajiny jen tam, kde z nich
 * průchod vychází.
 */
function premiumLayers(
  attemptSeed: number,
  versions: LayerVersions,
  type: PremiumType | undefined,
  assets: readonly PlacedPremiumAsset[],
  average: Layers | null,
  slice: SkeletonSlice | null,
): Layers {
  const pass = premiumGeneration(type, attemptSeed, versions, slice, assets);
  const base = pass.changesTerrain
    ? passTerrain(attemptSeed, versions, pass, average, slice)
    : (average?.terrain ?? averageTerrain(attemptSeed, versions, slice));
  const ownTerrain = pass.terrainOptions !== null || pass.skeletonTerrainOptions !== null;
  // Průměr souše průměrné krajiny pokusu (typy reliéfu) – spočítá se před průchodem, který terén
  // upraví na místě; vlastní terén typu (`terrainOptions`) průměrný není, pak se průměrný terén
  // u uloženého sídla spočítá navíc.
  const meanHeight = pass.fertilityAverageMean
    ? meanLandHeight(
        average?.terrain ?? (ownTerrain ? averageTerrain(attemptSeed, versions, slice) : base),
      )
    : undefined;
  // Mokřady a prameniště, kam průchod typu sáhne, zmizí (`keepWetlands`).
  const wet =
    pass.changesTerrain && (base.wetlands?.length || base.springs?.length)
      ? { heights: base.heights.slice(), water: base.water.slice() }
      : null;
  const shaped = pass.changesTerrain ? pass.terrain(base) : base;
  if (wet) keepWetlands(shaped, wet);
  // Nájezdy k brodům (premium/ford-ramp.ts) – na hotový tvar typu, před `finishTerrain`.
  if (pass.changesTerrain && pass.fordRamps) rampFords(shaped);
  const terrain = pass.changesTerrain ? pass.finishTerrain(shaped) : shaped;
  const ownSurface = pass.changesTerrain || average === null;
  const baseSurface = ownSurface
    ? averageVegetation(attemptSeed, versions, terrain)
    : average.surface;
  const surface = pass.vegetation(ownSurface ? baseSurface : baseSurface.slice(), terrain);
  // Úrodnost průměrné krajiny platí, jen když terén i povrch zůstaly.
  const ownFertility = pass.changesTerrain || pass.changesVegetation || average === null;
  const baseFertility = ownFertility
    ? averageFertility(attemptSeed, versions, terrain, surface, meanHeight)
    : average.fertility;
  const fertility = pass.fertility(
    ownFertility ? baseFertility : baseFertility.slice(),
    terrain,
    surface,
  );
  return { terrain, surface, fertility };
}

/**
 * Hluboká kopie terénu – průchod, který terén mění, ho smí upravit na místě; terén průměrné
 * krajiny pokusu (pásmo) zůstane. Vyjde stejně, jako kdyby se terén vygeneroval znovu.
 */
function cloneTerrain(terrain: Terrain): Terrain {
  return {
    size: terrain.size,
    heights: terrain.heights.slice(),
    water: terrain.water.slice(),
    villageSite: { ...terrain.villageSite },
    stream: terrain.stream.map((p) => ({ ...p })),
    ...(terrain.tributary ? { tributary: terrain.tributary.map((p) => ({ ...p })) } : {}),
    ...(terrain.promontories
      ? {
          promontories: terrain.promontories.map((p) => ({
            ...p,
            outline: p.outline.map((q) => ({ ...q })),
            neck: [{ ...p.neck[0] }, { ...p.neck[1] }] as const,
            center: { ...p.center },
          })),
        }
      : {}),
    ...(terrain.river ? { river: terrain.river.map((p) => ({ ...p })) } : {}),
    ...(terrain.rivers
      ? { rivers: terrain.rivers.map((course) => course.map((p) => ({ ...p }))) }
      : {}),
    ...(terrain.riverArms ? { riverArms: terrain.riverArms.map((a) => ({ ...a })) } : {}),
    ...(terrain.incisedForm ? { incisedForm: terrain.incisedForm } : {}),
    // strže průchod typu nemění (jen čtení) – stačí odkaz
    ...(terrain.gullies ? { gullies: terrain.gullies } : {}),
    // mokřady a prameniště průchod typu nemění na místě (`keepWetlands` vrací nové seznamy)
    ...(terrain.wetlands ? { wetlands: terrain.wetlands } : {}),
    ...(terrain.springs ? { springs: terrain.springs } : {}),
  };
}

/**
 * Krajina z vrstev pokusu (s prémiovým typem i typ, s assety seznam assetů, s výřezem kostry
 * i výřez a osy řek).
 */
function assemble(
  attemptSeed: number,
  versions: LayerVersions,
  { terrain, surface, fertility }: Layers,
  premium: PremiumType | undefined,
  assets: readonly PlacedPremiumAsset[],
  slice: SkeletonSlice | null = null,
): Landscape {
  // obchodní stezka nivy a meandru na brodu – asset z kostry, generátor ji nepokládá
  const all = [...skeletonAssets(premium, slice), ...assets];
  // brod stezky – kde stezka kostry přebrodí potok mapy (landscape.md – Brod stezky, 7. 12. 2026)
  return withTrailFords({
    size: terrain.size,
    cellSizeM: CELL_SIZE_M,
    heights: terrain.heights,
    surface,
    fertility,
    villageSite: terrain.villageSite,
    // brod na každé mapě s potokem (landscape.md, 14. 11. 2026) – terén 1 bit po bitu jako dřív
    stream:
      versions.terrain >= 2
        ? withStreamFord(terrain.stream, terrain.size, terrain.promontories)
        : terrain.stream,
    // přítok (soutok potoků) má brod jako potok – jen terén 2
    ...(terrain.tributary
      ? { tributary: withStreamFord(terrain.tributary, terrain.size, terrain.promontories) }
      : {}),
    obstacleLayer: {
      seed: deriveSeed(attemptSeed, 'obstacles'),
      version: versions.obstacles ?? 1,
    },
    ...(terrain.promontories ? { promontories: terrain.promontories } : {}),
    ...(terrain.wetlands ? { wetlands: terrain.wetlands } : {}),
    ...(terrain.springs ? { springs: terrain.springs } : {}),
    ...(terrain.river ? { river: terrain.river } : {}),
    ...(terrain.rivers ? { rivers: terrain.rivers } : {}),
    ...(terrain.riverArms ? { riverArms: terrain.riverArms } : {}),
    ...(premium !== undefined ? { premium } : {}),
    ...(all.length > 0 ? { assets: all } : {}),
    ...(slice ? { skeleton: slice } : {}),
  });
}
