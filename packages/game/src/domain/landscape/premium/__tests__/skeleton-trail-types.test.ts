// Prémie na kostře – typ stezky (premium: 2, world-skeleton.md – Mapa z kostry): horský průsmyk
// má sedlo na stezce kostry u okraje, kterým stezka vstupuje. Stezka typu je stezka kostry
// (`skeletonRoute`), ne vlastní. Vyvýšenina nad brodem zanikla (Kalibrace 2. 12. 2026).
import { describe, expect, it } from 'vitest';
import { checkBand } from '../../band';
import { generateAcceptedLandscape } from '../../generate';
import { SKELETON_BAND_CASES } from '../../skeleton/__tests__/skeleton-band';
import { skeletonFeaturesOf } from '../../skeleton/features';
import { portTile } from '../../skeleton/ports-map';
import type { SkeletonRoute } from '../../skeleton/route';
import type { SkeletonSlice } from '../../skeleton/types';
import type { Landscape } from '../../types';
import { tileCenterWorld } from '../../world';
import { checkPremium } from '../check';
import { premiumFeaturesOf } from '../generate';
import { MOUNTAIN_PASS, PASS_STREAM } from '../relief';
import type { PremiumSite, PremiumSiteKind, PremiumType } from '../types';
import { expectBreach, expectPassHill } from './site-checks';
import { SKELETON_PREMIUM_VERSIONS as PREMIUM2 } from './skeleton-type-band';

const { stezka, 'brána-hory': bránaHory } = SKELETON_BAND_CASES;
/** Stezka od jihu k severu – průsmyk u strany N nebo S (`stezka` má jen E a W). */
const severJih: SkeletonSlice = {
  world: 1,
  rivers: [],
  trails: [
    { side: 'N', at: 80 },
    { side: 'S', at: 50 },
  ],
};
/** Brána v rohu kotliny – hory na S i E, průlom u bodu stezky S70 (stěna zůstane na E). */
const bránaRoh: SkeletonSlice = { ...bránaHory, mountains: ['E', 'S'] };
const TIMEOUT_MS = 180_000;
const SAMPLE = 6;

/** Přijaté prémiové mapy z kostry (seedy 1…SAMPLE). */
function accepted(type: PremiumType, slice: SkeletonSlice): Landscape[] {
  return Array.from(
    { length: SAMPLE },
    (_, i) => generateAcceptedLandscape(i + 1, PREMIUM2, type, slice).landscape,
  );
}

function onlySite(l: Landscape, kind: PremiumSiteKind): PremiumSite {
  const sites = premiumFeaturesOf(l)!.sites.filter((s) => s.kind === kind);
  expect(sites, kind).toHaveLength(1);
  return sites[0]!;
}

function routeOf(l: Landscape): SkeletonRoute {
  const route = skeletonFeaturesOf(l)?.route ?? null;
  expect(route).not.toBeNull();
  return route!;
}

/** Nejmenší vzdálenost bodu od lomené čáry (m). */
function lineDistance(line: readonly (readonly [number, number])[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i]!;
    const [bx, bz] = line[i + 1]!;
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(ax + t * dx - x, az + t * dz - z));
  }
  return best;
}

/** Prvek `route` je stezka kostry: konce v bodech výřezu, čára = oba úseky trasy. */
function expectSkeletonRoute(l: Landscape, slice: SkeletonSlice): void {
  const route = routeOf(l);
  const line = onlySite(l, 'route').line!;
  expect(line[0]).toEqual(route.legs[0]![0]);
  expect(line.at(-1)).toEqual(route.legs[1]![0]);
  for (const [k, trail] of slice.trails.entries()) {
    const tile = portTile(trail.side, trail.at, l.size);
    const centre = tileCenterWorld(l, tile.x, tile.y);
    const [x, z] = route.ends[k]!.point;
    expect(Math.hypot(x - centre.x, z - centre.z)).toBeLessThanOrEqual(15);
  }
}

describe('horský průsmyk na kostře (premium: 2)', () => {
  for (const [name, slice] of [
    ['stezka', stezka],
    ['sever–jih', severJih],
    // Brána u hor (world-skeleton.md – Hranice po horách): průlom na straně hor (S70).
    ['brána-hory', bránaHory],
    ['brána-roh', bránaRoh],
  ] as [string, SkeletonSlice][]) {
    it(
      `${name}: průlom u bodu stezky kostry, oba masivy ≥ 60 m nad dnem, okraj nejvyšší`,
      () => {
        for (const l of accepted('mountain-pass', slice)) {
          expect(l.premium).toBe('mountain-pass');
          expect(l.rivers).toBeUndefined();
          expect(checkBand(l, PREMIUM2)).toEqual({ ok: true, failures: [] });
          expect(checkPremium(l)).toEqual({ ok: true });
          expectSkeletonRoute(l, slice);
          // Ostrožna v ústí průsmyku, stezka kostry ji obchází.
          expectPassHill(l);
          const pass = onlySite(l, 'pass');
          const route = onlySite(l, 'route');
          // Stezka kostry vede průlomem.
          expect(lineDistance(route.line!, pass.x, pass.z)).toBeLessThanOrEqual(
            MOUNTAIN_PASS.routeBreachCells * l.cellSizeM,
          );
          // Průlom u jednoho z bodů stezky výřezu, potok pramení vedle něj.
          const tiles = slice.trails.map((t) => portTile(t.side, t.at, l.size));
          const at = (p: { x: number; y: number }): number =>
            Math.hypot(
              tileCenterWorld(l, p.x, p.y).x - pass.x,
              tileCenterWorld(l, p.x, p.y).z - pass.z,
            );
          const entry = tiles.reduce((a, b) => (at(b) < at(a) ? b : a));
          expect(at(entry)).toBeLessThanOrEqual(3 * l.cellSizeM);
          // Brána u hor: průlom u bodu stezky na straně k horám.
          const mountains = slice.mountains ?? [];
          if (mountains.length > 0) {
            const toMountains = slice.trails.filter((t) => mountains.includes(t.side));
            expect(toMountains.map((t) => portTile(t.side, t.at, l.size))).toContainEqual(entry);
          }
          const source = l.stream[0]!;
          expect(Math.hypot(source.x - entry.x, source.y - entry.y)).toBeLessThanOrEqual(
            MOUNTAIN_PASS.trailGapCells + 0.5,
          );
          expectBreach(
            l,
            pass,
            tiles.filter((t) => t !== entry),
          );
          // Ves daleko od okraje průlomu.
          const village = tileCenterWorld(l, l.villageSite.x, l.villageSite.y);
          expect(Math.hypot(pass.x - village.x, pass.z - village.z)).toBeGreaterThanOrEqual(
            (PASS_STREAM.villageEdgeCells - 3) * l.cellSizeM,
          );
        }
      },
      TIMEOUT_MS,
    );
  }
});
