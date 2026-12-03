import type { PremiumAsset, PremiumType } from '@bohemia/game';
import { premiumFitsSkeleton, skeletonForPremium, type DevSkeleton } from './dev-skeleton';

/** Současný výběr náhledu krajiny (z adresy). */
export interface LandscapeSelection {
  seed: number;
  premium: PremiumType | undefined;
  skeleton: DevSkeleton | undefined;
  /** Assety položené na průměrnou suchou mapu (`?assets=`); jinak prázdné. */
  assets?: readonly PremiumAsset[];
}

/**
 * Změna výběru: chybějící klíč = současná hodnota, `undefined` (nebo `null`) = odebrat
 * (průměrná krajina, suchá mapa, bez assetů). Výchozí hodnota parametru by `undefined` spolkla,
 * proto se klíč hledá přes `in`.
 */
export interface LandscapeChange {
  seed?: number;
  premium?: PremiumType | null;
  skeleton?: DevSkeleton | null;
  assets?: readonly PremiumAsset[] | null;
}

/**
 * Adresa náhledu po změně. Prémie, která na výslednou kostru nepatří, se vynechá (kostra má
 * přednost – výběr kostry, na kterou typ nepatří, přepne na průměrnou krajinu). Assety jen na
 * průměrné suché mapě – typ i kostra je vynechají (typ má své assety – `PROVISIONAL_ASSETS`).
 */
export function landscapeHref(current: LandscapeSelection, next: LandscapeChange = {}): string {
  const seed = next.seed ?? current.seed;
  const skeleton = 'skeleton' in next ? (next.skeleton ?? undefined) : current.skeleton;
  const premium = 'premium' in next ? (next.premium ?? undefined) : current.premium;
  const fits = premium !== undefined && premiumFitsSkeleton(premium, skeleton);
  const assets = 'assets' in next ? (next.assets ?? []) : (current.assets ?? []);
  const withAssets = !fits && skeleton === undefined && assets.length > 0;
  return `/dev/landscape?seed=${seed}${fits ? `&premium=${premium}` : ''}${
    skeleton ? `&skeleton=${skeleton}` : ''
  }${withAssets ? `&assets=${assets.join(',')}` : ''}`;
}

/** Výběr typu: kostra se sama přepne na výřez, kam typ patří (`skeletonForPremium`). */
export function premiumChange(type: PremiumType, current: LandscapeSelection): LandscapeChange {
  return { premium: type, skeleton: skeletonForPremium(type, current.skeleton) ?? null };
}

/** Výběr assetů: průměrná suchá mapa (bez typu a kostry) s assety. */
export function assetsChange(assets: readonly PremiumAsset[]): LandscapeChange {
  return { premium: null, skeleton: null, assets };
}
