// Účinky prémiových krajin „hned“ přes existující mechaniky (premium-landscapes.md – Typy krajin,
// sloupec „Hned“): bohaté rudiště a hliniště dílen, náplavy zlatonosného potoka. Krajina bez
// typu i assetů (NPC, Vlkov, dnešní hráči) nic nemá – ves je bit po bitu stejná. Prvky typu
// a assetů jsou čistá funkce krajiny (`premiumFeaturesOf`).
import {
  hasPremiumAsset,
  premiumFeaturesOf,
  type Landscape,
  type PremiumSite,
  type PremiumSiteKind,
} from '../../landscape';
import { PREMIUM_EFFECTS } from '../rules';

/** Prvky typu a assetů krajiny druhu `kind` (krajina bez typu i assetů nebo bez krajiny – žádné). */
export function premiumSites(
  landscape: Landscape | null | undefined,
  kind: PremiumSiteKind,
): readonly PremiumSite[] {
  if (!landscape || (landscape.premium === undefined && !landscape.assets?.length)) return [];
  return (premiumFeaturesOf(landscape)?.sites ?? []).filter((s) => s.kind === kind);
}

/**
 * Bohaté naleziště dílny v prémiové krajině (premium-landscapes.md – Bohatá železná ruda, Dobrá
 * keramická hlína, Horské assety průsmyku): rudiště krajiny s assetem `iron-ore` pro rudu,
 * hliniště krajiny s assetem `clay` pro hlínu; jinak null.
 */
export function premiumDugSpot(
  landscape: Landscape | null,
  material: 'ore' | 'clay',
): { x: number; z: number } | null {
  if (!landscape || !hasPremiumAsset(landscape, material === 'ore' ? 'iron-ore' : 'clay')) {
    return null;
  }
  const site = premiumSites(landscape, material === 'ore' ? 'iron-ore' : 'clay')[0];
  return site ? { x: Math.round(site.x * 100) / 100, z: Math.round(site.z * 100) / 100 } : null;
}

/**
 * Násobek suroviny na kg výrobku dílny, která kope na bohatém nalezišti (`OreSite.rich`): ruda
 * kováře `PREMIUM_EFFECTS.richOre`, hlína hrnčíře `fineClay`; jinde 1.
 */
export function dugMaterialFactor(
  site: { rich?: true } | null | undefined,
  material: 'ore' | 'clay',
): number {
  if (!site?.rich) return 1;
  return material === 'ore' ? PREMIUM_EFFECTS.richOre : PREMIUM_EFFECTS.fineClay;
}

/**
 * Náplavy zlatonosného potoka (m, na cm) v pevném pořadí `goldPlacerSites` (gold.md – Pravidla 1);
 * krajina bez assetu `gold-placers` nebo bez krajiny [] bez výpočtu, jinak přes mezipaměť
 * `premiumFeaturesOf`.
 */
export function goldPlacers(
  landscape: Landscape | null | undefined,
): readonly { x: number; z: number }[] {
  if (!landscape || !hasPremiumAsset(landscape, 'gold-placers')) return [];
  return premiumSites(landscape, 'gold-placer').map((s) => ({
    x: Math.round(s.x * 100) / 100,
    z: Math.round(s.z * 100) / 100,
  }));
}
