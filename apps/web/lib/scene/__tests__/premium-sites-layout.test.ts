import { describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  defaultAsset,
  generateLandscape,
  OBSTACLE_SOURCES,
  obstacleId,
  ORE_FIELD_STONE_MEMBER,
  premiumFeaturesOf,
  PREMIUM_ASSETS,
  PREMIUM_LAYER_VERSION,
  PREMIUM_TYPES,
  SURFACE_CODES,
  type Landscape,
  type PremiumAsset,
  type PremiumType,
  type SkeletonSlice,
} from '@bohemia/game';
import { terrainMeshHeight } from '../drape';
import {
  beeYard,
  premiumDecals,
  premiumDecor,
  premiumFocus,
  premiumProps,
  premiumRockTint,
  villageCenter,
  wallows,
} from '../premium-sites-layout';
import { buildRenderSurface, type RenderSurface } from '../render-surface';
import type { Point } from '../village-layout';

const SEED = 42;
/** Výřez s řekou a stezkou přes brod (jako `brod` v testech pásma kostry) a jeho verze vrstev. */
const FORD_SLICE: SkeletonSlice = {
  world: 1,
  rivers: [
    { side: 'N', at: 60, widthM: 35, flow: 'in' },
    { side: 'S', at: 70, widthM: 35, flow: 'out' },
  ],
  trails: [
    { side: 'W', at: 40 },
    { side: 'E', at: 90 },
  ],
};
const FORD_VERSIONS = {
  ...CURRENT_LAYER_VERSIONS,
  skeleton: 1,
  premium: PREMIUM_LAYER_VERSION,
} as const;
const cache = new Map<string, { l: Landscape; surface: RenderSurface }>();
/** Krajina z mezipaměti testu s výškovou sítí scény. */
function cached(key: string, make: () => Landscape): { l: Landscape; surface: RenderSurface } {
  let hit = cache.get(key);
  if (!hit) {
    const l = make();
    hit = { l, surface: buildRenderSurface(l) };
    cache.set(key, hit);
  }
  return hit;
}
/** Krajina typu (null = průměrná) s výškovou sítí scény. */
function scene(type: PremiumType | null): { l: Landscape; surface: RenderSurface } {
  // Říční niva a skalní meandr jsou jen na kostře (premium: 2, výřez s brodem) – průsmyk
  // a soutok na suché mapě (verze 1).
  return cached(type ?? 'average', () =>
    type === 'river-floodplain' || type === 'meander-spur'
      ? generateLandscape(SEED, FORD_VERSIONS, type, FORD_SLICE)
      : generateLandscape(SEED, CURRENT_LAYER_VERSIONS, type ?? undefined),
  );
}
/** Průměrná mapa s jedním assetem (vývojová stránka – parametr `assets`). */
function assetScene(asset: PremiumAsset): { l: Landscape; surface: RenderSurface } {
  return cached(`asset:${asset}`, () =>
    generateLandscape(SEED, CURRENT_LAYER_VERSIONS, undefined, null, [defaultAsset(asset)]),
  );
}
const heightOf =
  (surface: RenderSurface) =>
  (x: number, z: number): number =>
    terrainMeshHeight(surface, x, z);

function surfaceAt(l: Landscape, x: number, z: number): number {
  const half = (l.size * l.cellSizeM) / 2;
  const tx = Math.floor((x + half) / l.cellSizeM);
  const tz = Math.floor((z + half) / l.cellSizeM);
  return l.surface[tz * l.size + tx]!;
}

describe('prvky prémiové krajiny ve scéně – průměrná krajina nic nemá', () => {
  it('bez prvků žádné obtisky, dřevo, ozdoby ani zaměření kamery', () => {
    const { l, surface } = scene(null);
    const features = premiumFeaturesOf(l);
    expect(features).toBeNull();
    expect(premiumDecals(l, features, surface.stream)).toEqual([]);
    const props = premiumProps(l, features, heightOf(surface), surface.stream);
    expect(props.wood.indices).toHaveLength(0);
    expect(props.pools.indices).toHaveLength(0);
    expect(premiumDecor(l, features, surface.stream)).toEqual([]);
    expect(premiumFocus(l, features)).toBeNull();
  });
});

describe('zaměření kamery na prvek typu nebo assetu', () => {
  const inBounds = (l: Landscape): void => {
    const focus = premiumFocus(l, premiumFeaturesOf(l))!;
    const half = (l.size * l.cellSizeM) / 2;
    expect(Math.abs(focus.x)).toBeLessThan(half);
    expect(Math.abs(focus.z)).toBeLessThan(half);
    expect(focus.radiusM).toBeGreaterThanOrEqual(50);
    expect(focus.radiusM).toBeLessThanOrEqual(1400);
  };

  it.each(PREMIUM_TYPES)('%s: bod na mapě, přiblížení v mezích kamery', (type) => {
    inBounds(scene(type).l);
  });

  // černozem prvek nemá – kamera se na ni nezaměří
  const FOCUSED_ASSETS = PREMIUM_ASSETS.filter((a) => a !== 'chernozem');

  it.each(FOCUSED_ASSETS)('asset %s na mapě bez typu: bod na mapě, přiblížení v mezích', (a) => {
    const { l } = assetScene(a);
    expect(premiumFeaturesOf(l)?.type).toBeUndefined();
    inBounds(l);
  });

  it('černozem na mapě bez typu nemá prvek ani zaměření', () => {
    const { l } = assetScene('chernozem');
    expect(premiumFeaturesOf(l)?.sites).toEqual([]);
    expect(premiumFocus(l, premiumFeaturesOf(l))).toBeNull();
  });

  it('kamera se k vzdálenému prvku dívá od vsi (průsmyk), u vsi bez natočení', () => {
    const pass = scene('mountain-pass').l;
    const focus = premiumFocus(pass, premiumFeaturesOf(pass))!;
    const v = villageCenter(pass);
    // kamera leží od cíle ve směru (cos alpha, sin alpha) – ke vsi
    const toVillage = Math.atan2(v.z - focus.z, v.x - focus.x);
    expect(focus.alpha).toBeCloseTo(toVillage, 6);
    const near = {
      type: 'confluence',
      sites: [{ kind: 'confluence', x: v.x + 20, z: v.z }],
    } as const;
    expect(premiumFocus(pass, near)!.alpha).toBeUndefined();
  });
});

describe('obtisky prvků', () => {
  const names = ({ l, surface }: { l: Landscape; surface: RenderSurface }): string[] =>
    premiumDecals(l, premiumFeaturesOf(l), surface.stream).map((d) => d.name);

  it('každý druh má svůj obtisk – náplavy, rudiště, hliniště, lom, žíla, stezka', () => {
    expect(names(assetScene('gold-placers')).filter((n) => n === 'premium-placer')).toHaveLength(
      premiumFeaturesOf(assetScene('gold-placers').l)!.sites.length,
    );
    expect(names(assetScene('iron-ore'))).toEqual(['premium-ore-bog']);
    expect(names(assetScene('clay'))).toEqual(['premium-clay']);
    expect(names(assetScene('quarry'))).toEqual(['premium-scree']);
    expect(names(assetScene('gold'))).toEqual(['premium-gold-scree']);
    expect(names(scene('mountain-pass'))).toEqual(
      expect.arrayContaining(['premium-route-worn', 'premium-route-earth']),
    );
    expect(names(assetScene('hunting-ground'))).toEqual(
      expect.arrayContaining(['premium-game-trails', 'premium-wallow']),
    );
    expect(names(assetScene('bee-trees'))).toContain('premium-bee-yard');
  });

  it('obtisk má síť a krytí 0–1 (měkký okraj, skvrny)', () => {
    const { l, surface } = assetScene('iron-ore');
    const [decal] = premiumDecals(l, premiumFeaturesOf(l), surface.stream);
    expect(decal!.grid.indices.length).toBeGreaterThan(0);
    const alphas = [...decal!.grid.alphas];
    expect(Math.min(...alphas)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...alphas)).toBeLessThanOrEqual(1);
    expect(Math.max(...alphas)).toBeGreaterThan(0.9);
  });

  it('kaliště honitby leží na břehu, ne ve vodě', () => {
    const { l, surface } = assetScene('hunting-ground');
    const site = premiumFeaturesOf(l)!.sites.find((s) => s.kind === 'hunting-ground')!;
    const spots = wallows(site, surface.stream);
    expect(spots.length).toBeGreaterThan(0);
    for (const w of spots) {
      expect(surface.stream.nearest(w.x, w.z, 60).bankDistance).toBeGreaterThan(3);
    }
  });
});

describe('dřevo a tůňky', () => {
  it('brod: kůly na obou březích, ne ve vodě', () => {
    const { l, surface } = scene('meander-spur');
    const props = premiumProps(l, premiumFeaturesOf(l), heightOf(surface), surface.stream);
    expect(props.wood.indices.length).toBeGreaterThan(0);
    const ford = premiumFeaturesOf(l)!.sites.find((s) => s.kind === 'ford')!;
    // spodky kůlů (válce od země) leží na suchu
    const bases: Point[] = [];
    for (let i = 0; i < props.wood.positions.length; i += 6) {
      bases.push([props.wood.positions[i]!, props.wood.positions[i + 2]!]);
    }
    const near = bases.filter(([x, z]) => Math.hypot(x - ford.x, z - ford.z) < 80);
    expect(near.length).toBeGreaterThan(0);
    for (const [x, z] of near) {
      expect(surface.stream.nearest(x, z, 60).bankDistance).toBeGreaterThan(0.5);
    }
  });

  it('brtě: úly na okraji lesa ke vsi (louka), ne pod korunami', () => {
    const { l } = assetScene('bee-trees');
    const village = villageCenter(l);
    const sites = premiumFeaturesOf(l)!.sites;
    let yards = 0;
    for (const site of sites) {
      const yard = beeYard(l, site, village);
      if (!yard) continue;
      yards++;
      expect(surfaceAt(l, yard.x, yard.z)).not.toBe(SURFACE_CODES.forest);
      expect(Math.hypot(yard.x - site.x, yard.z - site.z)).toBeLessThan(210);
    }
    expect(yards).toBeGreaterThan(sites.length / 2);
  });

  it('rudiště má rezavé louže', () => {
    const { l, surface } = assetScene('iron-ore');
    const props = premiumProps(l, premiumFeaturesOf(l), heightOf(surface), surface.stream);
    expect(props.pools.indices.length).toBeGreaterThan(0);
  });
});

describe('ozdoby prvků z modelů krajiny', () => {
  it('mohyla v sedle – vlastní skupina bez id', () => {
    const pass = scene('mountain-pass');
    const cairn = premiumDecor(pass.l, premiumFeaturesOf(pass.l), pass.surface.stream);
    expect(cairn.length).toBeGreaterThan(10);
    expect(cairn.some((p) => p.group === 'site')).toBe(true);
    expect(cairn.every((p) => p.group === 'site' || p.group === 'ore')).toBe(true);
    expect(cairn.every((p) => p.id === undefined)).toBe(true);
  });

  it('rudiště průsmyku je výchoz ve svahu – rezavé skalky, odkopaná drť, žádné bahno ani voda', () => {
    const pass = scene('mountain-pass');
    const features = premiumFeaturesOf(pass.l)!;
    const ore = features.sites.find((x) => x.kind === 'iron-ore')!;
    expect(ore.outcrop).toBe(true);
    const rocks = premiumDecor(pass.l, features, pass.surface.stream).filter(
      (p) => p.group === 'ore',
    );
    expect(rocks.length).toBeGreaterThan(8);
    for (const p of rocks) expect(Math.hypot(p.worldX - ore.x, p.worldZ - ore.z)).toBeLessThan(40);
    const names = premiumDecals(pass.l, features, pass.surface.stream).map((d) => d.name);
    expect(names).toContain('premium-ore-outcrop');
    expect(names).not.toContain('premium-ore-bog');
  });

  it('rákosí mokřadu honitby na suchu u vody', () => {
    const { l, surface } = assetScene('hunting-ground');
    const marsh = premiumDecor(l, premiumFeaturesOf(l), surface.stream);
    expect(marsh.length).toBeGreaterThan(20);
    for (const p of marsh) {
      expect(['reeds', 'cattails']).toContain(p.model);
      expect(surface.stream.nearest(p.worldX, p.worldZ, 60).bankDistance).toBeGreaterThanOrEqual(1);
    }
  });

  it('odstín skal: zlaté výchozy a vápenec lomu podle zdroje překážky, ostatní ne', () => {
    expect(premiumRockTint(obstacleId('oreRock', 3, 0))).toBe('ore');
    // obyčejné kameny na paseče ložiska zlata zůstanou šedé
    expect(premiumRockTint(obstacleId('oreRock', 33, ORE_FIELD_STONE_MEMBER))).toBeNull();
    expect(premiumRockTint(obstacleId('quarryRock', 7, 0))).toBe('limestone');
    expect(premiumRockTint(obstacleId('outcrop', 7, 0))).toBeNull();
    expect(premiumRockTint(undefined)).toBeNull();
    expect(OBSTACLE_SOURCES.oreRock).not.toBe(OBSTACLE_SOURCES.quarryRock);
  });
});
