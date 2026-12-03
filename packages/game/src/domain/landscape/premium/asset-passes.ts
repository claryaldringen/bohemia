import type { PremiumAsset } from './assets';
import { DEPOSIT_ASSET_PASSES } from './deposits';
import type { PremiumPass } from './generate';
import { PASS_ASSET_PASSES } from './mountain-pass';
import { SOIL_FOREST_ASSET_PASSES } from './soil-forest';
import type { PremiumType } from './types';
import { WATER_ASSET_PASSES } from './water';

// Pravidla míst assetů (premium-landscapes.md – Kalibrace, Asset sedí ke krajině): každý asset
// umí na kteroukoli prémiovou mapu, kde se vejde – na horském průsmyku jeho horské assety na
// kopcích průsmyku (`mountain-pass.ts` – Horské assety průsmyku), jinde pravidlo dřívějšího typu
// (ruda a hlína u potoka, ložisko zlata a lom na kopcích, náplavy na obloucích potoka, honitba
// a brtě v lese – `deposits.ts`, `water.ts`, `soil-forest.ts`).

/**
 * Obchodní stezka nivy a Skalního meandru (`skeletonAssets`) – asset z kostry: generátor ji
 * nepokládá (trasu vede stezka kostry, `skeletonRoute`), vlastní prvek nemá – stezka přes brod je
 * prvek typu (`route`, kontrola typu hlídá, že vede brodem), a tak se vždy „vejde“.
 */
const TRAIL_ASSET_PASS: PremiumPass = { sites: () => [] };

/** Pravidla míst assetů dřívějších typů (na kterékoli mapě kromě vlastních pravidel typu). */
const GENERAL_ASSET_PASSES: Readonly<Record<PremiumAsset, PremiumPass>> = {
  ...DEPOSIT_ASSET_PASSES,
  ...SOIL_FOREST_ASSET_PASSES,
  ...WATER_ASSET_PASSES,
  trail: TRAIL_ASSET_PASS,
};

/** Vlastní pravidla míst assetů podle typu mapy (horský průsmyk). */
const TYPE_ASSET_PASSES: Partial<Record<PremiumType, Partial<Record<PremiumAsset, PremiumPass>>>> =
  {
    'mountain-pass': PASS_ASSET_PASSES,
  };

/**
 * Průchod assetu na mapě typu `type` (bez typu – krajina jen s assety): vlastní pravidlo typu,
 * jinak pravidlo dřívějšího typu. Vrátí prvky assetu, nebo null – asset se nevešel.
 */
export function assetPassOf(asset: PremiumAsset, type: PremiumType | undefined): PremiumPass {
  return (type && TYPE_ASSET_PASSES[type]?.[asset]) ?? GENERAL_ASSET_PASSES[asset];
}
