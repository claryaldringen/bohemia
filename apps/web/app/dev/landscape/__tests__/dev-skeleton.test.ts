import { describe, expect, it } from 'vitest';
import {
  cellSkeletonVersions,
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  PREMIUM_TYPES,
  PREMIUM_LAYER_VERSION,
  riverCenterlines,
  skeletonFeaturesOf,
  type Landscape,
} from '@bohemia/game';
import { premiumOverlay } from '../dev-premium';
import {
  DEV_SKELETONS,
  parseSkeleton,
  premiumFitsSkeleton,
  skeletonForPremium,
  skeletonHasNoSeat,
  skeletonFocus,
  skeletonOverlay,
  type DevSkeleton,
} from '../dev-skeleton';

// Mapa z kostry světa na /dev/landscape (world-skeleton.md – Mapa z kostry): výběr výřezu,
// překryv trasy stezky kostry a pohled na soutok nebo brod.

const cache = new Map<string, Landscape>();
function landscapeOf(name: DevSkeleton, premium?: 'meander-spur'): Landscape {
  const key = `${name}:${premium ?? ''}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const slice = DEV_SKELETONS[name];
  const versions = cellSkeletonVersions(slice, CURRENT_LAYER_VERSIONS);
  const l = generateLandscape(
    1,
    premium ? { ...versions, premium: PREMIUM_LAYER_VERSION } : versions,
    premium,
    slice,
  );
  cache.set(key, l);
  return l;
}

describe('mapa z kostry na /dev/landscape', () => {
  it('?skeleton= přijme jen výřez náhledu, jinak suchá mapa', () => {
    for (const name of Object.keys(DEV_SKELETONS)) expect(parseSkeleton(name)).toBe(name);
    expect(parseSkeleton(undefined)).toBeUndefined();
    expect(parseSkeleton('')).toBeUndefined();
    expect(parseSkeleton('toString')).toBeUndefined();
    expect(parseSkeleton('řeka')).toBeUndefined();
  });

  it('prémie jen na svém místě kostry – suchá mapa žádnou', () => {
    expect(premiumFitsSkeleton('confluence', 'straight')).toBe(true);
    expect(premiumFitsSkeleton('meander-spur', 'ford')).toBe(true);
    expect(premiumFitsSkeleton('river-floodplain', 'ford')).toBe(true);
    expect(premiumFitsSkeleton('mountain-pass', 'trail')).toBe(true);
    // niva a meandr i na řece bez stezky (Martin 2. 12. 2026: „Ano, dejme u nich stezku jako
    // jeden z assetů“)
    expect(premiumFitsSkeleton('meander-spur', 'straight')).toBe(true);
    expect(premiumFitsSkeleton('river-floodplain', 'corner')).toBe(true);
    expect(premiumFitsSkeleton('meander-spur', 'trail')).toBe(false);
    expect(premiumFitsSkeleton('confluence', 'junction')).toBe(false);
    expect(premiumFitsSkeleton('meander-spur', undefined)).toBe(false);
    expect(premiumFitsSkeleton('mountain-pass', undefined)).toBe(false);
  });

  it('překryv stezky kostry: úseky trasy jako otevřené čáry, brod kroužkem; bez stezky nic', () => {
    expect(skeletonOverlay(generateLandscape(1))).toEqual([]);
    expect(skeletonOverlay(landscapeOf('straight'))).toEqual([]);
    const ford = landscapeOf('ford');
    const route = skeletonFeaturesOf(ford)!.route!;
    const overlay = skeletonOverlay(ford);
    const lines = overlay.filter((s) => s.open);
    expect(lines.length).toBe(route.legs.length);
    expect(lines.map((s) => s.lines![0]!.length)).toEqual(route.legs.map((leg) => leg.length));
    expect(overlay.length - lines.length).toBe(route.fords.length);
    expect(route.fords.length).toBeGreaterThan(0);
  });

  it('prémie brodu na kostře: stezku kreslí jen překryv kostry, ne podruhé prvek route', () => {
    const l = landscapeOf('ford', 'meander-spur');
    expect(skeletonFeaturesOf(l)?.route).toBeTruthy();
    const premium = premiumOverlay(l);
    // jediná otevřená čára prvků prémie by byla stezka – na kostře ji nese skeletonOverlay
    expect(premium.some((s) => s.open)).toBe(false);
    expect(skeletonOverlay(l).some((s) => s.open)).toBe(true);
  });

  it('pohled: brod trasy, ústí přítoku do hlavního toku, pramen řeky, jinak nic', () => {
    const ford = landscapeOf('ford');
    const [fx, fz] = skeletonFeaturesOf(ford)!.route!.fords[0]!;
    expect(skeletonFocus(ford)).toMatchObject({ x: fx, z: fz });
    const junction = landscapeOf('junction');
    const mouth = riverCenterlines(junction)[1]!.points.at(-1)!;
    expect(skeletonFocus(junction)).toMatchObject({ x: mouth.x, z: mouth.z });
    const source = landscapeOf('source');
    const head = riverCenterlines(source)[0]!.points[0]!;
    expect(skeletonFocus(source)).toMatchObject({ x: head.x, z: head.z });
    expect(skeletonFocus(landscapeOf('straight'))).toBeNull();
    expect(skeletonFocus(landscapeOf('trail'))).toBeNull();
    expect(skeletonFocus(generateLandscape(1))).toBeNull();
  });
});

describe('výběr typu přepne kostru', () => {
  it('každý typ dostane výřez, na který patří', () => {
    for (const type of PREMIUM_TYPES) {
      for (const current of [undefined, ...(Object.keys(DEV_SKELETONS) as DevSkeleton[])]) {
        expect(premiumFitsSkeleton(type, skeletonForPremium(type, current))).toBe(true);
      }
    }
  });

  it('vhodná kostra zůstane, jinak se vybere výřez místa typu', () => {
    expect(skeletonForPremium('confluence', 'straight')).toBe('straight');
    expect(skeletonForPremium('confluence', 'source')).toBe('straight');
    expect(skeletonForPremium('meander-spur', 'source')).toBe('ford');
    expect(skeletonForPremium('mountain-pass', 'source')).toBe('trail');
  });

  it('výřezy bez místa pro hráče', () => {
    const none = (Object.keys(DEV_SKELETONS) as DevSkeleton[]).filter(skeletonHasNoSeat);
    expect(none.sort()).toEqual(['crossroads', 'junction', 'source']);
  });
});
