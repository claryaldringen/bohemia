import { afterEach, describe, expect, it, vi } from 'vitest';
import { landscapeHash } from '../../__tests__/landscape-checks';
import { checkBand } from '../../band';
import {
  generateAcceptedLandscape,
  generateLandscape,
  generateLandscapeAttempt,
} from '../../generate';
import { deriveSeed } from '../../random';
import { SKELETON_BAND_CASES } from '../../skeleton/__tests__/skeleton-band';
import type { SkeletonSlice } from '../../skeleton/types';
import type { Terrain } from '../../terrain';
import {
  CURRENT_LAYER_VERSIONS,
  SURFACE_CODES,
  type Landscape,
  type LayerVersions,
} from '../../types';
import { tileCenterWorld } from '../../world';
import { PREMIUM_TYPES } from '../catalog';
import {
  checkPremium,
  checkPremiumFeatures,
  PREMIUM_LAND_KINDS,
  PREMIUM_VILLAGE_CLEARANCE_M,
  siteIntrudes,
} from '../check';
import {
  hasPremiumPass,
  PREMIUM_LAYER_VERSION,
  premiumAssetSitesOf,
  premiumFeaturesOf,
  type PremiumPass,
} from '../generate';
import { defaultAsset, PREMIUM_ASSETS, type PlacedPremiumAsset } from '../assets';
import { DEPOSIT_ASSET_PASSES } from '../deposits';
import type { PremiumFeatures, PremiumSite, PremiumType } from '../types';
import { SKELETON_PREMIUM_VERSIONS } from './skeleton-type-band';
import { GROUPED_ASSETS, GROUPED_TYPES, SKELETON_ONLY_TYPES } from './type-band';

// Průchod assetu s širším typem (`PremiumPass`), aby špion viděl i třetí a čtvrtý argument –
// kontext průchodu. Ložisko zlata mění vegetaci (paseka) i úrodnost (mělká půda) a místo hledá
// z vody, vsi a výšek – vykácený les ani úrodnost ho neovlivní.
const goldPass: Required<Pick<PremiumPass, 'vegetation' | 'fertility'>> = DEPOSIT_ASSET_PASSES.gold;
const GOLD: readonly PlacedPremiumAsset[] = [defaultAsset('gold')];

const UNKNOWN = 'atlantis' as PremiumType;

describe('prémiový typ jako třetí vstup generátoru', () => {
  const average = generateLandscape(1);

  it('průměrná krajina nemá typ ani prvky a kontrolou typu projde', () => {
    expect('premium' in average).toBe(false);
    expect(premiumFeaturesOf(average)).toBeNull();
    expect(checkPremium(average)).toEqual({ ok: true });
  });

  it('každý typ má průchod a test pásma ve své skupině, každý asset test pásma na suché mapě', () => {
    for (const type of PREMIUM_TYPES) {
      // Typ jen na kostře (říční niva, Skalní meandr) má jen průchod 2.
      const skeletonOnly = SKELETON_ONLY_TYPES.includes(type);
      expect(hasPremiumPass(type), type).toBe(!skeletonOnly);
      expect(hasPremiumPass(type, PREMIUM_LAYER_VERSION), type).toBe(true);
      expect(GROUPED_TYPES.has(type), type).toBe(true);
    }
    for (const asset of PREMIUM_ASSETS) expect(GROUPED_ASSETS.has(asset), asset).toBe(true);
  });

  it('krajina s typem nese typ – i typ, který ještě nemá průchod', () => {
    for (const type of PREMIUM_TYPES) {
      if (SKELETON_ONLY_TYPES.includes(type)) continue;
      expect(generateLandscapeAttempt(7, CURRENT_LAYER_VERSIONS, type).premium, type).toBe(type);
    }
  });

  it('typ jen na kostře v průchodu 1 vyhodí RangeError', () => {
    for (const type of SKELETON_ONLY_TYPES) {
      expect(() => generateLandscapeAttempt(7, CURRENT_LAYER_VERSIONS, type), type).toThrow(
        RangeError,
      );
    }
  });

  it('verze prémiového průchodu 1 průměrnou krajinu nezmění, 2 bez typu je odříznutý nováček', () => {
    expect(PREMIUM_LAYER_VERSION).toBe(2);
    const v1 = generateAcceptedLandscape(1, { ...CURRENT_LAYER_VERSIONS, premium: 1 });
    expect(v1.seed).toBe(1);
    expect(landscapeHash(v1.landscape)).toBe(landscapeHash(average));
    expect('premium' in v1.landscape).toBe(false);
    // průměrná mapa s premium: 2 bez typu a výřezu = sídlo odříznutého nováčka, dorovnané assety
    // na cíl (Martin 2. 12. 2026: „použijme průměrnou mapu dorovnanou assety“) – bez typu
    const v2 = generateAcceptedLandscape(1, { ...CURRENT_LAYER_VERSIONS, premium: 2 });
    expect('premium' in v2.landscape).toBe(false);
    expect(v2.landscape.assets?.length).toBeGreaterThan(0);
  });

  it('neznámý typ i neznámá verze průchodu vyhodí RangeError', () => {
    expect(() => generateAcceptedLandscape(1, CURRENT_LAYER_VERSIONS, UNKNOWN)).toThrow(RangeError);
    expect(() => generateLandscapeAttempt(1, CURRENT_LAYER_VERSIONS, UNKNOWN)).toThrow(RangeError);
    const premium3 = { ...CURRENT_LAYER_VERSIONS, premium: 3 } as unknown as LayerVersions;
    expect(() => generateAcceptedLandscape(1, premium3)).toThrow(RangeError);
    expect(() => generateLandscapeAttempt(1, premium3, 'confluence')).toThrow(RangeError);
    expect(() => premiumFeaturesOf({ ...average, premium: UNKNOWN })).toThrow(RangeError);
  });

  it('pásmo kontroluje i typ – neznámý typ neprojde ani pásmem', () => {
    expect(checkBand(average, CURRENT_LAYER_VERSIONS).ok).toBe(true);
    expect(() => checkBand({ ...average, premium: UNKNOWN }, CURRENT_LAYER_VERSIONS)).toThrow(
      RangeError,
    );
  });

  it('prvky se počítají jednou na objekt krajiny', () => {
    const l = generateLandscapeAttempt(7, CURRENT_LAYER_VERSIONS, undefined, null, GOLD);
    const features = premiumFeaturesOf(l);
    expect(features).not.toBeNull();
    expect(premiumFeaturesOf(l)).toBe(features);
    // Jiný objekt téže krajiny – spočítá se znovu, vyjde stejně.
    const copy = { ...l };
    expect(premiumFeaturesOf(copy)).not.toBe(features);
    expect(premiumFeaturesOf(copy)).toEqual(features);
  });
});

describe('napojení průchodu typu na generátor', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const seed = 7;
  const average = generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS);
  // Verze vrstev bez `premium` = průchod 1, suchá mapa bez výřezu, asset bez typu.
  const ctx = {
    type: undefined,
    assets: GOLD,
    version: 1,
    seed: deriveSeed(seed, 'premium'),
    versions: CURRENT_LAYER_VERSIONS,
    skeleton: null,
  };

  it('vegetace dostane terén a povrch průměrné krajiny a její výsledek je povrch krajiny', () => {
    const vegetation = vi.spyOn(goldPass, 'vegetation');
    const l = generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS, undefined, null, GOLD);
    expect(l.assets).toEqual(GOLD);
    expect(vegetation).toHaveBeenCalledTimes(1);
    const [surface, terrain, passCtx] = vegetation.mock.calls[0]!;
    expect(surface).toEqual(average.surface);
    expect(terrain.heights).toEqual(average.heights);
    expect(terrain.villageSite).toEqual(average.villageSite);
    expect(passCtx).toEqual(ctx);
    expect(l.surface).toBe(vegetation.mock.results[0]!.value);
    expect(l.heights).toEqual(average.heights);
  });

  it('úrodnost běží po vegetaci – dostane hotový povrch a její výsledek je úrodnost krajiny', () => {
    const fertility = vi.spyOn(goldPass, 'fertility');
    const l = generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS, undefined, null, GOLD);
    expect(fertility).toHaveBeenCalledTimes(1);
    // Průchod assetu kontext nepotřebuje – generátor ho předá i tak (čtvrtý argument).
    const [base, terrain, surface, passCtx] = fertility.mock.calls[0]! as unknown as [
      Uint8Array,
      Terrain,
      Uint8Array,
      unknown,
    ];
    expect(base).toEqual(average.fertility);
    expect(terrain.heights).toEqual(average.heights);
    expect(surface).toBe(l.surface);
    expect(passCtx).toEqual(ctx);
    expect(l.fertility).toBe(fertility.mock.results[0]!.value);
  });
});

describe('pásmo prémiové krajiny – celé na průměrné krajině pokusu, na prémiové dolní meze', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** První pokus od `seed`, jehož průměrná krajina projde celým pásmem. */
  const firstAverageInBand = (seed: number): number => {
    for (let s = seed; ; s++) {
      if (
        checkBand(generateLandscapeAttempt(s, CURRENT_LAYER_VERSIONS), CURRENT_LAYER_VERSIONS).ok
      ) {
        return s;
      }
    }
  };

  it('základ pod dolní mezí neprojde ani s bonusem prémie', () => {
    // Pokus 20: průměrná krajina má málo úrodných políček, +15 úrodnosti by ji do pásma vytáhlo
    // (do 29. 11. 2026 pokus 59 – s mokřady v nivě projde pásmem). Bonus dá (naschvál) průchod
    // ložiska zlata – dřív ho dávala Velmi úrodná krajina (zanikla 2. 12. 2026).
    const original = goldPass.fertility;
    vi.spyOn(goldPass, 'fertility').mockImplementation((fertility, terrain, surface, ctx) =>
      original(fertility, terrain, surface, ctx).map((v) => (v > 0 ? Math.min(100, v + 15) : v)),
    );
    const average = generateLandscapeAttempt(20, CURRENT_LAYER_VERSIONS);
    expect(checkBand(average, CURRENT_LAYER_VERSIONS).failures).toEqual(['fertile-cells']);
    const fertile = generateLandscapeAttempt(20, CURRENT_LAYER_VERSIONS, undefined, null, GOLD);
    expect(fertile.assets).toEqual(GOLD);
    expect(checkBand(fertile, CURRENT_LAYER_VERSIONS).ok).toBe(true);
    const accepted = generateAcceptedLandscape(20, CURRENT_LAYER_VERSIONS, undefined, null, GOLD);
    expect(accepted.seed).not.toBe(20);
    expect(accepted.seed).toBe(generateAcceptedLandscape(20).seed);
  });

  it('prémiová krajina, která po průchodu poruší dolní mez, neprojde', () => {
    expect(firstAverageInBand(1)).toBe(1);
    const original = goldPass.vegetation;
    const broken = deriveSeed(1, 'premium');
    // Pokus 1: průchod (naschvál) vykácí všechen les – podíl lesa pod dolní mezí.
    vi.spyOn(goldPass, 'vegetation').mockImplementation((surface, terrain, ctx) =>
      ctx.seed === broken
        ? surface.map((v) => (v === SURFACE_CODES.forest ? SURFACE_CODES.meadow : v))
        : original(surface, terrain, ctx),
    );
    const attempt = generateLandscapeAttempt(1, CURRENT_LAYER_VERSIONS, undefined, null, GOLD);
    expect(attempt.assets).toEqual(GOLD);
    expect(checkBand(attempt, CURRENT_LAYER_VERSIONS).failures).toContain('forest-share');
    const accepted = generateAcceptedLandscape(1, CURRENT_LAYER_VERSIONS, undefined, null, GOLD);
    expect(accepted.seed).toBeGreaterThan(1);
    expect(checkBand(accepted.landscape, CURRENT_LAYER_VERSIONS).ok).toBe(true);
  });

  it('na prémiové krajině neplatí horní meze, dolní ano', () => {
    const average = generateLandscapeAttempt(1, CURRENT_LAYER_VERSIONS);
    const lush = { ...average, fertility: average.fertility.map((v) => (v > 0 ? 100 : 0)) };
    expect(checkBand(lush, CURRENT_LAYER_VERSIONS).failures).toContain('fertile-cells');
    // Rudiště u potoka se najde i v průměrné krajině – kontrola assetu projde.
    const ore = [defaultAsset('iron-ore')];
    expect(checkBand({ ...lush, assets: ore }, CURRENT_LAYER_VERSIONS).ok).toBe(true);
    const bare = {
      ...average,
      surface: average.surface.map((v) => (v === SURFACE_CODES.forest ? SURFACE_CODES.meadow : v)),
      assets: ore,
    };
    expect(checkBand(bare, CURRENT_LAYER_VERSIONS).failures).toContain('forest-share');
  });

  it('průměrná krajina beze změny – první pokus v celém pásmu', () => {
    for (let seed = 55; seed <= 62; seed++) {
      const accepted = generateAcceptedLandscape(seed);
      expect(accepted.seed).toBe(firstAverageInBand(seed));
      expect('premium' in accepted.landscape).toBe(false);
    }
  });
});

describe('kontrola typu – prvek existuje a nezasahuje do místa vsi', () => {
  const l: Landscape = { ...generateLandscape(1), premium: 'mountain-pass' };
  const village = tileCenterWorld(l, l.villageSite.x, l.villageSite.y);
  const R = PREMIUM_VILLAGE_CLEARANCE_M;
  /** Bod ve vzdálenosti `d` od místa vsi ve směru (dx, dz) – jednotkový vektor. */
  const at = (d: number, dx = 1, dz = 0): [number, number] => [
    village.x + d * dx,
    village.z + d * dz,
  ];
  const square = (cx: number, cz: number, half: number): [number, number][] => [
    [cx - half, cz - half],
    [cx + half, cz - half],
    [cx + half, cz + half],
    [cx - half, cz + half],
  ];
  const features = (...sites: PremiumSite[]): PremiumFeatures => ({ type: 'mountain-pass', sites });

  it('okruh vsi má 120 m', () => {
    expect(R).toBe(120);
  });

  it('typ bez prvků neprojde', () => {
    expect(checkPremiumFeatures(l, null)).toEqual({ ok: false, reason: 'no-features' });
    expect(checkPremiumFeatures(l, features())).toEqual({ ok: false, reason: 'no-sites' });
  });

  it('les (honitba, brtě) okruh vsi nemá – obrys kolem vsi smí', () => {
    expect([...PREMIUM_LAND_KINDS].sort()).toEqual(['bee-trees', 'hunting-ground'].sort());
    const [x, z] = at(0);
    const around: PremiumSite = { kind: 'hunting-ground', x, z, outline: square(x, z, 600) };
    expect(checkPremiumFeatures(l, features(around))).toEqual({ ok: true });
    const across: PremiumSite = { kind: 'bee-trees', x, z, outline: square(x, z, 30) };
    expect(checkPremiumFeatures(l, features(across))).toEqual({ ok: true });
    const quarry: PremiumSite = { kind: 'quarry', x, z, outline: square(x, z, 30) };
    expect(checkPremiumFeatures(l, features(across, quarry))).toEqual({
      ok: false,
      reason: 'village-site',
    });
  });

  it('obrys přes místo vsi nebo kolem něj zasahuje, obrys dál ne', () => {
    const [x, z] = at(0);
    expect(siteIntrudes({ kind: 'quarry', x, z, outline: square(x, z, 30) }, village, R)).toBe(
      true,
    );
    // Velký obrys kolem vsi – hrany daleko, ale ves uvnitř.
    expect(siteIntrudes({ kind: 'quarry', x, z, outline: square(x, z, 600) }, village, R)).toBe(
      true,
    );
    const [fx, fz] = at(300);
    expect(
      siteIntrudes({ kind: 'quarry', x: fx, z: fz, outline: square(fx, fz, 50) }, village, R),
    ).toBe(false);
    // Hrana obrysu 110 m od vsi.
    const [nx, nz] = at(160);
    expect(
      siteIntrudes({ kind: 'quarry', x: nx, z: nz, outline: square(nx, nz, 50) }, village, R),
    ).toBe(true);
  });

  it('osa přes okruh zasahuje, kolem něj ne; bod bez obrysu a osy se nekontroluje', () => {
    const through = [at(400, 0, -1), at(400, 0, 1)];
    expect(siteIntrudes({ kind: 'river', x: 0, z: 0, line: through }, village, R)).toBe(true);
    const near = [at(100, 1, 0), [village.x + 100, village.z + 400] as [number, number]];
    expect(siteIntrudes({ kind: 'river', x: 0, z: 0, line: near }, village, R)).toBe(true);
    const clear = [at(130, 1, 0), [village.x + 130, village.z + 400] as [number, number]];
    expect(siteIntrudes({ kind: 'river', x: 0, z: 0, line: clear }, village, R)).toBe(false);
    const [x, z] = at(0);
    expect(siteIntrudes({ kind: 'ford', x, z }, village, R)).toBe(false);
  });

  it('stezka smí vést k okraji okruhu, ne přes něj', () => {
    const toEdge = [at(800, 0, 1), at(R, 0, 1)];
    expect(siteIntrudes({ kind: 'route', x: 0, z: 0, line: toEdge }, village, R)).toBe(false);
    const inside = [at(800, 0, 1), at(R - 10, 0, 1)];
    expect(siteIntrudes({ kind: 'route', x: 0, z: 0, line: inside }, village, R)).toBe(true);
    const across = [at(800, 0, 1), at(800, 0, -1)];
    expect(siteIntrudes({ kind: 'route', x: 0, z: 0, line: across }, village, R)).toBe(true);
  });

  it('jediný zasahující prvek stačí, aby krajina neprošla', () => {
    const [fx, fz] = at(300);
    const ok: PremiumSite = { kind: 'pass', x: fx, z: fz, outline: square(fx, fz, 40) };
    const bad: PremiumSite = { kind: 'route', x: 0, z: 0, line: [at(500, -1), at(500, 1)] };
    expect(checkPremiumFeatures(l, features(ok))).toEqual({ ok: true });
    expect(checkPremiumFeatures(l, features(ok, bad))).toEqual({
      ok: false,
      reason: 'village-site',
    });
  });
});

describe('assety (premium-landscapes.md – Kalibrace, Asset sedí ke krajině)', () => {
  const ALL = PREMIUM_ASSETS.map(defaultAsset);

  it('asset, který se nevejde, se vynechá – krajina jako bez něj, kontrola projde, deterministické', () => {
    // Pokus 5 se všemi assety na suché mapě: lom se nevejde (hledáno 2. 12. 2026 na pokusech 1–8).
    const l = generateLandscapeAttempt(5, CURRENT_LAYER_VERSIONS, undefined, null, ALL);
    const placed = (l.assets ?? []).map((a) => a.asset);
    expect(placed).not.toContain('quarry');
    expect(placed).toEqual(PREMIUM_ASSETS.filter((a) => a !== 'quarry'));
    expect(checkPremium(l)).toEqual({ ok: true });
    expect(premiumFeaturesOf(l)).not.toBeNull();
    // Asset, který se nepoložil, v krajině nic nezmění – vyjde jako pokus jen s položenými assety.
    const without = generateLandscapeAttempt(
      5,
      CURRENT_LAYER_VERSIONS,
      undefined,
      null,
      ALL.filter((a) => a.asset !== 'quarry'),
    );
    expect(landscapeHash(without)).toBe(landscapeHash(l));
    expect(without.assets).toEqual(l.assets);
    // Opakovaně stejná krajina.
    const again = generateLandscapeAttempt(5, CURRENT_LAYER_VERSIONS, undefined, null, ALL);
    expect(landscapeHash(again)).toBe(landscapeHash(l));
    expect(again.assets).toEqual(l.assets);
    expect(premiumFeaturesOf(again)).toEqual(premiumFeaturesOf(l));
  });

  it('každý asset na každé ze 4 prémiových map – pravidlo místa vrátí prvky nebo null bez výjimky', () => {
    const { rovně, stezka, brod } = SKELETON_BAND_CASES;
    const maps: [PremiumType, SkeletonSlice][] = [
      ['mountain-pass', stezka],
      ['river-floodplain', brod],
      ['meander-spur', brod],
      ['confluence', rovně],
    ];
    for (const [type, slice] of maps) {
      const l = generateAcceptedLandscape(1, SKELETON_PREMIUM_VERSIONS, type, slice).landscape;
      expect(l.premium).toBe(type);
      for (const asset of PREMIUM_ASSETS) {
        const sites = premiumAssetSitesOf(l, asset);
        expect(sites === null || Array.isArray(sites), `${type} ${asset}`).toBe(true);
      }
    }
  }, 120_000);
});

// Pásmo a místo vsi po typech (300 seedů) má každá skupina typů a assetů vlastní soubor
// (`type-band.ts`).
