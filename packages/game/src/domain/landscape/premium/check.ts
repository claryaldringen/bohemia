import type { Landscape } from '../types';
import { tileCenterWorld } from '../world';
import { fordAccessFailure } from './ford-ramp';
import type { PremiumAsset } from './assets';
import {
  premiumAssetSitesOf,
  premiumFeaturesOf,
  premiumFordRamps,
  premiumTypeSitesOf,
} from './generate';
import { siteIntrudes } from './geometry';
import type { PremiumFeatures, PremiumSite, PremiumSiteKind } from './types';

export { siteIntrudes };

/**
 * Okruh kolem místa pro vesnici (m), kam prvky typu s plochou nebo osou nesmí – ves a louka
 * u ní zůstanou volné (návrh Clauda).
 */
export const PREMIUM_VILLAGE_CLEARANCE_M = 120;
/**
 * Druhy prvků, které popisují les kolem vsi (honitba, brtě) – okruh vsi pro ně neplatí: nejsou to
 * stavby v cestě, ale les, ve kterém ves hospodaří (návrh Clauda).
 */
export const PREMIUM_LAND_KINDS: ReadonlySet<PremiumSiteKind> = new Set<PremiumSiteKind>([
  'hunting-ground',
  'bee-trees',
]);

/** Proč prémiová krajina neprošla kontrolou typu. */
export type PremiumFailure =
  /** Prvek typu v krajině chybí (nebo typ zatím nemá průchod). */
  | 'no-features'
  /** Typ nevrátil žádný prvek. */
  | 'no-sites'
  /** Prvek zasahuje do okruhu místa pro vesnici. */
  | 'village-site'
  /** Ze vsi se nedá dojít pěšky k některému brodu z obou břehů (nájezd k brodu – `ford-ramp.ts`). */
  | 'ford-bank'
  /** Ze vsi se nedá dojít pěšky na plošinu ostrožny. */
  | 'plateau';

export type PremiumCheck =
  { readonly ok: true } | { readonly ok: false; readonly reason: PremiumFailure };

/**
 * Kontrola prémiového typu (část pásma srovnatelnosti – `checkBand`): prvek typu existuje, prvky
 * všech assetů krajiny také (generátor nechá jen assety, které se vešly – `missingPremiumAssets`)
 * a nic nezasahuje do okruhu místa pro vesnici (kromě lesa – `PREMIUM_LAND_KINDS`); u typů
 * s nájezdy k brodům (`PremiumPass.fordRamps`) se ze vsi dá dojít pěšky ke každému brodu z obou
 * břehů a na plošinu ostrožny (`fordAccessFailure`). Krajina bez typu i assetů projde vždy.
 */
export function checkPremium(landscape: Landscape): PremiumCheck {
  if (landscape.premium === undefined && !landscape.assets?.length) return { ok: true };
  const features = checkPremiumFeatures(landscape, premiumFeaturesOf(landscape));
  if (!features.ok || !premiumFordRamps(landscape)) return features;
  const access = fordAccessFailure(landscape);
  return access === null ? { ok: true } : { ok: false, reason: access };
}

/** Kontrola daných prvků typu nad krajinou (`checkPremium` bez hledání prvků). */
export function checkPremiumFeatures(
  landscape: Landscape,
  features: PremiumFeatures | null,
): PremiumCheck {
  if (features === null) return { ok: false, reason: 'no-features' };
  if (features.type !== undefined && features.sites.length === 0) {
    return { ok: false, reason: 'no-sites' };
  }
  return features.sites.some((site) => intrudesVillage(landscape, site))
    ? { ok: false, reason: 'village-site' }
    : { ok: true };
}

/** Zasahuje prvek (kromě lesa – `PREMIUM_LAND_KINDS`) do okruhu místa pro vesnici? */
function intrudesVillage(landscape: Landscape, site: PremiumSite): boolean {
  if (PREMIUM_LAND_KINDS.has(site.kind)) return false;
  const village = tileCenterWorld(landscape, landscape.villageSite.x, landscape.villageSite.y);
  return siteIntrudes(site, village, PREMIUM_VILLAGE_CLEARANCE_M);
}

/**
 * Assety ze seznamu krajiny, které se na mapu nevešly (premium-landscapes.md – Kalibrace, Asset
 * sedí ke krajině): pravidlo místa assetu nenašlo místo (`premiumAssetSitesOf` null), nebo prvek
 * zasahuje do okruhu vsi. Typ mapy bez prvků – prázdný seznam (pokus neprojde kontrolou typu).
 */
export function missingPremiumAssets(landscape: Landscape): PremiumAsset[] {
  if (premiumTypeSitesOf(landscape) === null) return [];
  return (landscape.assets ?? [])
    .map(({ asset }) => asset)
    .filter((asset) => {
      const sites = premiumAssetSitesOf(landscape, asset);
      return sites === null || sites.some((site) => intrudesVillage(landscape, site));
    });
}
