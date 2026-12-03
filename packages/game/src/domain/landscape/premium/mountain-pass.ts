import { createRandom, deriveSeed } from '../random';
import type { Terrain } from '../terrain';
import type { Landscape } from '../types';
import type { PremiumAsset } from './assets';
import {
  clearForest,
  clearGoldDeposit,
  cutQuarry,
  goldDepositSite,
  passDepositsOf,
  passDepositsOfTerrain,
  passIronOreSite,
  passOreClearing,
  passQuarryClearing,
  passQuarryPlan,
  quarrySite,
  shallowGoldSoil,
  type PassDeposits,
} from './deposits';
import type { PremiumPass, PremiumPassContext, PremiumSiteContext } from './generate';
import {
  MOUNTAIN_PASS,
  mountainPassSites,
  PASS_STREAM,
  passAssetInputOf,
  passAssetInputOfTerrain,
  passHighland,
  passInputOfTerrain,
  passPlan,
  sculptMountainPass,
  skeletonMountainPassSites,
  skeletonPassPlan,
} from './relief';
import { siteIntrudes } from './geometry';
import { passHuntingSite } from './soil-forest';
import { beeTreeSites } from './trees';
import type { PremiumSite, PremiumType } from './types';

// Horský průsmyk jako prémiový průchod (premium-landscapes.md – Typy krajin, Horské assety
// průsmyku): terén (masivy s předhůřím, ostrožna se sedlem – `relief.ts`) a vlastní pravidla míst
// assetů, které dorovnají horský terén a méně úrodné půdy – rudiště, lom, malé ložisko zlata,
// honitba a brtě na kopcích průsmyku (`passHighland`). Které assety mapa má, určí seznam assetů
// krajiny (`assets.ts`); assety mají vlastní seedy, terén, ostrožnu ani stezku nehnou.

/** Stezka (i stezka kostry) drží od obrysu rudiště, lomu a ložiska aspoň tolik m. */
const ROUTE_CLEAR_M = 15;

/** Vede stezka (lomená čára) přes prvek nebo blíž než `ROUTE_CLEAR_M` k jeho obrysu? */
function onRoute(route: PremiumSite, site: PremiumSite): boolean {
  return (route.line ?? []).some(([x, z]) => siteIntrudes(site, { x, z }, ROUTE_CLEAR_M));
}

/**
 * Naleziště jako prvek assetu průsmyku – null, když chybí nebo přes něj vede stezka (`onRoute`;
 * paseka naleziště mění povrch při generování terénu, kdy stezka ještě není).
 */
function depositSites(ctx: PremiumSiteContext, site: PremiumSite | null): PremiumSite[] | null {
  const route = ctx.typeSites?.find((s) => s.kind === 'route');
  if (!site || !route || onRoute(route, site)) return null;
  return [site];
}

const terrainDeposits = new WeakMap<Terrain, PassDeposits>();

/** Naleziště průsmyku z hotového terénu (po `finishTerrain` se výšky nemění) – jednou na terén. */
function depositsOfTerrain(terrain: Terrain): PassDeposits {
  const cached = terrainDeposits.get(terrain);
  if (cached) return cached;
  const deposits = passDepositsOfTerrain(terrain);
  terrainDeposits.set(terrain, deposits);
  return deposits;
}

/** Rudiště průsmyku – výchoz na svahu kopce, paseka kolem. */
const passIronOre = {
  vegetation(surface: Uint8Array, terrain: Terrain): Uint8Array {
    const { ore } = depositsOfTerrain(terrain);
    return ore ? clearForest(surface, terrain.size, [passOreClearing(ore)]) : surface;
  },
  sites(ctx: PremiumSiteContext): readonly PremiumSite[] | null {
    return depositSites(ctx, passIronOreSite(ctx.landscape, passDepositsOf(ctx.landscape).ore));
  },
} satisfies PremiumPass;

/** Lom vylomený do svahu – až po zachování mokřadů, výšky se pak nemění; paseka před stěnou. */
const passQuarry = {
  finishTerrain(terrain: Terrain, ctx: PremiumPassContext): Terrain {
    const plan = passQuarryPlan(passAssetInputOfTerrain(terrain));
    if (plan) cutQuarry(terrain, plan, createRandom(deriveSeed(ctx.seed, 'pass-quarry')));
    return terrain;
  },
  vegetation(surface: Uint8Array, terrain: Terrain): Uint8Array {
    const { quarry } = depositsOfTerrain(terrain);
    return quarry ? clearForest(surface, terrain.size, [passQuarryClearing(quarry)]) : surface;
  },
  sites(ctx: PremiumSiteContext): readonly PremiumSite[] | null {
    return depositSites(ctx, quarrySite(ctx.landscape, passDepositsOf(ctx.landscape).quarry));
  },
} satisfies PremiumPass;

/** Malé ložisko zlata – paseka a mělká půda kolem. */
const passGold = {
  vegetation(surface: Uint8Array, terrain: Terrain): Uint8Array {
    return clearGoldDeposit(surface, terrain.size, depositsOfTerrain(terrain).gold);
  },
  fertility(fertility: Uint8Array, terrain: Terrain, surface: Uint8Array): Uint8Array {
    return shallowGoldSoil(fertility, surface, terrain.size, depositsOfTerrain(terrain).gold);
  },
  sites(ctx: PremiumSiteContext): readonly PremiumSite[] | null {
    return depositSites(ctx, goldDepositSite(ctx.landscape, passDepositsOf(ctx.landscape).gold));
  },
} satisfies PremiumPass;

/** Honitba na kopcích průsmyku (obě strany potoka). */
const passHunting = {
  sites({ landscape }: PremiumSiteContext): readonly PremiumSite[] | null {
    const site = passHuntingSite(
      landscape,
      passHighland(passAssetInputOf(landscape), { anySide: true }),
    );
    return site ? [site] : null;
  },
} satisfies PremiumPass;

/** Brtě v lesích kopců průsmyku (`beeTreeSpots` – oblast podle typu). */
const passBees = {
  sites({ landscape }: PremiumSiteContext): readonly PremiumSite[] | null {
    return beeTreeSites(landscape);
  },
} satisfies PremiumPass;

/** Vlastní pravidla míst assetů průsmyku (registr `assetPassOf` v `asset-passes.ts`). */
export const PASS_ASSET_PASSES: Partial<Record<PremiumAsset, PremiumPass>> = {
  'iron-ore': passIronOre,
  quarry: passQuarry,
  gold: passGold,
  'hunting-ground': passHunting,
  'bee-trees': passBees,
};

const mountainPass = {
  fertilityAverageMean: true,
  terrainOptions: { passStream: PASS_STREAM },
  terrain(terrain: Terrain, ctx: PremiumPassContext): Terrain {
    const plan = passPlan(passInputOfTerrain(terrain));
    if (plan) sculptMountainPass(terrain, plan, ctx);
    return terrain;
  },
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    return mountainPassSites(landscape);
  },
} satisfies PremiumPass;

/** Průsmyk na kostře (premium: 2) – průlom u bodu stezky kostry (`skeletonPassPlan`). */
const skeletonMountainPass = {
  fertilityAverageMean: true,
  fordRamps: true,
  skeletonTerrainOptions: {
    passStream: {
      stream: PASS_STREAM,
      trailGapCells: MOUNTAIN_PASS.trailGapCells,
      cornerGapCells: MOUNTAIN_PASS.cornerGapCells,
    },
  },
  terrain(terrain: Terrain, ctx: PremiumPassContext): Terrain {
    const plan = ctx.skeleton ? skeletonPassPlan(passInputOfTerrain(terrain), ctx.skeleton) : null;
    if (plan) sculptMountainPass(terrain, plan, ctx);
    return terrain;
  },
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    return skeletonMountainPassSites(landscape);
  },
} satisfies PremiumPass;

/** Průchod průsmyku (registr `PREMIUM_PASSES` v `generate.ts`). */
export const MOUNTAIN_PASS_PASSES = {
  'mountain-pass': mountainPass,
} satisfies Partial<Record<PremiumType, PremiumPass>>;

/** Průchod průsmyku na kostře (prémiový průchod 2). */
export const SKELETON_MOUNTAIN_PASS_PASSES = {
  'mountain-pass': skeletonMountainPass,
} satisfies Partial<Record<PremiumType, PremiumPass>>;
