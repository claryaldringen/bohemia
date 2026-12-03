import { randomInt } from 'node:crypto';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import {
  BandFailureError,
  cellSkeletonVersions,
  CURRENT_LAYER_VERSIONS,
  defaultAsset,
  generateLandscape,
  generateLandscapeAttempt,
  PREMIUM_ASSET_INFO,
  PREMIUM_ASSETS,
  PREMIUM_CATALOG,
  PREMIUM_LAYER_VERSION,
  PREMIUM_TYPES,
  type Landscape,
  type LayerVersions,
  type PremiumAsset,
  type PremiumType,
  type SkeletonSlice,
} from '@bohemia/game';
import { parseSeed } from '@/lib/dev-seed';
import { encodeLandscape } from '@/lib/landscape-transfer';
import {
  assetsChange,
  landscapeHref,
  premiumChange,
  type LandscapeChange,
} from './dev-landscape-href';
import { DevVillagePreview } from './DevVillagePreview';
import { LandscapeControls } from './LandscapeControls';
import { PROMONTORY_SEEDS } from './dev-promontory';
import { parseAssets, parsePremium } from './dev-premium';
import {
  DEV_SKELETON_NAMES,
  DEV_SKELETONS,
  parseSkeleton,
  premiumFitsSkeleton,
  skeletonForPremium,
  skeletonHasNoSeat,
  type DevSkeleton,
} from './dev-skeleton';

interface Props {
  searchParams: Promise<{ seed?: string; premium?: string; skeleton?: string; assets?: string }>;
}

const skeletonKeys = Object.keys(DEV_SKELETONS) as DevSkeleton[];

/**
 * Krajina náhledu: s výřezem kostry verze vrstev se `skeleton` (`cellSkeletonVersions`), prémie
 * na mapě z kostry s průchodem 2; assety (jen průměrná suchá mapa) s velikostí dřívějšího typu
 * (`defaultAsset`) – co se nevejde, generátor vynechá. Když seed neprojde pásmem do
 * `MAX_ATTEMPTS`, ukáže se krajina přesně ze seedu – náhled se nezasekne na chybě.
 */
function devLandscape(
  seed: number,
  versions: LayerVersions,
  premium: PremiumType | undefined,
  slice: SkeletonSlice | null,
  assets: readonly PremiumAsset[],
): Landscape {
  const withSkeleton = slice ? cellSkeletonVersions(slice, versions) : versions;
  const layerVersions: LayerVersions =
    slice && premium ? { ...withSkeleton, premium: PREMIUM_LAYER_VERSION } : withSkeleton;
  const placed = assets.length > 0 ? assets.map(defaultAsset) : undefined;
  try {
    return generateLandscape(seed, layerVersions, premium, slice, placed);
  } catch (error) {
    if (!(error instanceof BandFailureError)) throw error;
    return generateLandscapeAttempt(seed, layerVersions, premium, slice, placed);
  }
}

/**
 * Vývojový náhled krajiny bez přihlášení a databáze – pro ladění vzhledu a generátoru;
 * jeden panel (výběr krajiny nahoře, pod ním skupiny nástrojů) pro zkoušku umisťování staveb a vzhledu vsi (DevVillagePreview). V produkci
 * neexistuje. `?premium=<typ>` ukáže prémiovou krajinu (premium-landscapes.md) –
 * výběr typu (select Typ krajiny, „průměrná“) pro porovnání na stejném seedu (jen nové vrstvy). `?skeleton=<výřez>`
 * ukáže mapu z kostry světa (world-skeleton.md – Mapa z kostry; výřezy v dev-skeleton.ts) – s ní
 * jen prémie, které na takové místo kostry patří (premium: 2). `?assets=<asset>,…` položí assety
 * (premium-landscapes.md – Kalibrace) na průměrnou suchou mapu.
 */
export default async function DevLandscapePage({ searchParams }: Props): Promise<ReactElement> {
  if (process.env.NODE_ENV === 'production') notFound();
  const params = await searchParams;
  const seed = parseSeed(params.seed);
  const versions = CURRENT_LAYER_VERSIONS;
  // prémiový typ a kostra jen s novými vrstvami (průměrná krajina prémiových sídel)
  // odkaz jen s typem kostry (bez `?skeleton=`) dostane výřez, na který typ patří
  const requested = parsePremium(params.premium);
  const skeleton =
    parseSkeleton(params.skeleton) ??
    (requested && params.skeleton === undefined
      ? skeletonForPremium(requested, undefined)
      : undefined);
  const premium = requested && premiumFitsSkeleton(requested, skeleton) ? requested : undefined;
  // assety jen na průměrné suché mapě (typ má své – `PROVISIONAL_ASSETS`)
  const assets = premium === undefined && !skeleton ? parseAssets(params.assets) : [];
  const current = { seed, premium, skeleton, assets };
  const href = (next?: LandscapeChange): string => landscapeHref(current, next);
  const landscape = devLandscape(
    seed,
    versions,
    premium,
    skeleton ? DEV_SKELETONS[skeleton] : null,
    assets,
  );
  const assetKey = assets.join(',');

  return (
    <main className="h-screen overflow-hidden">
      <DevVillagePreview
        landscape={encodeLandscape(landscape)}
        controls={
          <LandscapeControls
            seed={seed}
            prevHref={href({ seed: Math.max(0, seed - 1) })}
            nextHref={href({ seed: seed + 1 })}
            randomHref={href({ seed: randomInt(0, 2 ** 31) })}
            premium={premium ?? ''}
            skeleton={skeleton ?? ''}
            asset={assetKey}
            premiumOptions={[
              { value: '', label: 'průměrná' },
              ...PREMIUM_TYPES.map((type) => ({ value: type, label: PREMIUM_CATALOG[type].name })),
            ]}
            assetOptions={[
              { value: '', label: 'žádný' },
              ...PREMIUM_ASSETS.map((asset) => ({
                value: asset,
                label: PREMIUM_ASSET_INFO[asset].name,
              })),
              // víc assetů z adresy (`?assets=a,b`) – volba, aby select ukázal výběr
              ...(assets.length > 1
                ? [
                    {
                      value: assetKey,
                      label: assets.map((a) => PREMIUM_ASSET_INFO[a].name).join(' + '),
                    },
                  ]
                : []),
            ]}
            skeletonOptions={[
              { value: '', label: 'suchá' },
              ...skeletonKeys.map((name) => ({
                value: name,
                label: `${DEV_SKELETON_NAMES[name]}${skeletonHasNoSeat(name) ? ' (bez hráče)' : ''}`,
              })),
            ]}
            promontorySeeds={PROMONTORY_SEEDS}
            promontoryHrefs={Object.fromEntries(
              PROMONTORY_SEEDS.map((s) => [s, href({ seed: s, premium: null })]),
            )}
            hrefs={{
              premium: {
                '': href({ premium: null }),
                ...Object.fromEntries(
                  PREMIUM_TYPES.map((type) => [type, href(premiumChange(type, current))]),
                ),
              },
              skeleton: {
                '': href({ skeleton: null }),
                ...Object.fromEntries(skeletonKeys.map((name) => [name, href({ skeleton: name })])),
              },
              asset: {
                '': href({ assets: null }),
                ...Object.fromEntries(
                  PREMIUM_ASSETS.map((asset) => [asset, href(assetsChange([asset]))]),
                ),
              },
            }}
          />
        }
      />
    </main>
  );
}
