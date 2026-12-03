// Voda prémiových map na suché mapě (premium-landscapes.md – Typy krajin): soutok s vlastní řekou
// (průchod 1) a asset náplavů zlatonosného potoka (dřívější typ – Kalibrace 2. 12. 2026; vyvýšenina
// nad brodem a posvátný pramen zanikly). Co průchod udělá s krajinou proti průměrné krajině téhož
// (přijatého) seedu a jaké prvky vrátí. Hodnoty z plánu (návrh Clauda).
import { describe, expect, it } from 'vitest';
import { NEAR_SITE_RADIUS_CELLS } from '../../band';
import { obstaclesOf } from '../../obstacles/generate';
import { obstacleKind } from '../../obstacles/query';
import { riverCenterline, streamCenterline, watersCenterline } from '../../stream-geometry';
import { promontoriesOf, SURFACE_CODES, type Landscape, type StreamPoint } from '../../types';
import { heightAtWorld, tileCenterWorld, tileOfWorldPoint } from '../../world';
import { buildPathTerrain, pathWindowFor, PATH_WATER } from '../../../village/paths/terrain';
import { premiumFeaturesOf } from '../generate';
import type { PremiumSite, PremiumSiteKind } from '../types';
import { CONFLUENCE, RIVER } from '../river';
import { GOLD_PLACERS } from '../water';
import { pairs } from './site-checks';

const SAMPLE = 12;
const TIMEOUT_MS = 120_000;

const village = (l: Landscape): { x: number; z: number } =>
  tileCenterWorld(l, l.villageSite.x, l.villageSite.y);

const half = (l: Landscape): number => (l.size * l.cellSizeM) / 2;

function sitesOf(l: Landscape, kind: PremiumSiteKind): readonly PremiumSite[] {
  const features = premiumFeaturesOf(l);
  expect(features).not.toBeNull();
  return features!.sites.filter((s) => s.kind === kind);
}

function onlySite(l: Landscape, kind: PremiumSiteKind): PremiumSite {
  const sites = sitesOf(l, kind);
  expect(sites, kind).toHaveLength(1);
  return sites[0]!;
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

/** Strana okraje mapy, na které bod leží (do `tolerance` m), nebo null. */
function edgeSide(
  l: Landscape,
  [x, z]: readonly [number, number],
  tolerance = 0.01,
): string | null {
  const h = half(l);
  if (Math.abs(x + h) <= tolerance) return 'left';
  if (Math.abs(x - h) <= tolerance) return 'right';
  if (Math.abs(z + h) <= tolerance) return 'top';
  if (Math.abs(z - h) <= tolerance) return 'bottom';
  return null;
}

/** Povrch políčka pod bodem (bod na okraji mapy patří krajnímu políčku). */
function surfaceAtWorld(l: Landscape, x: number, z: number): number {
  const inner = half(l) - 1e-6;
  const tile = tileOfWorldPoint(
    l,
    Math.min(inner, Math.max(-inner, x)),
    Math.min(inner, Math.max(-inner, z)),
  )!;
  return l.surface[tile.y * l.size + tile.x]!;
}

const widthM = (l: Landscape, p: StreamPoint): number =>
  (p.halfWidthLeft + p.halfWidthRight) * l.cellSizeM;

/** Souvislé úseky brodů (mělčin) na ose řeky. */
function fordRuns(river: readonly StreamPoint[]): StreamPoint[][] {
  const runs: StreamPoint[][] = [];
  let run: StreamPoint[] = [];
  for (const p of river) {
    if (p.shallow) run.push(p);
    else if (run.length > 0) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length > 0) runs.push(run);
  return runs;
}

function count(l: Landscape, test: (i: number) => boolean): number {
  let n = 0;
  for (let i = 0; i < l.surface.length; i++) if (test(i)) n++;
  return n;
}

const nearMeadow = (l: Landscape): number =>
  count(
    l,
    (i) =>
      l.surface[i] === SURFACE_CODES.meadow &&
      Math.hypot((i % l.size) - l.villageSite.x, Math.floor(i / l.size) - l.villageSite.y) <=
        NEAR_SITE_RADIUS_CELLS,
  );
const forestShare = (l: Landscape): number =>
  count(l, (i) => l.surface[i] === SURFACE_CODES.forest) / l.surface.length;

const RIVER_TYPES = ['confluence'] as const;

describe('řeka – soutok', () => {
  for (const type of RIVER_TYPES) {
    it(
      `${type}: řeka vede od okraje k okraji, je aspoň 1,5× širší než potok (25–45 m) a je vodou krajiny`,
      () => {
        for (const { premium, average } of pairs(type, SAMPLE)) {
          const river = premium.river!;
          expect(river.length).toBeGreaterThan(100);
          const site = onlySite(premium, 'river');
          const line = site.line!;
          const first = edgeSide(premium, line[0]!);
          const last = edgeSide(premium, line.at(-1)!);
          expect(first).not.toBeNull();
          expect(last).not.toBeNull();
          expect(first).not.toBe(last);
          // Medián šířky potoka téže mapy (průměrná krajina – u soutoku je potok zkrácený).
          const streamWidths = average.stream.map((p) => widthM(average, p)).sort((a, b) => a - b);
          const mid = Math.floor(streamWidths.length / 2);
          const median =
            streamWidths.length % 2 === 1
              ? streamWidths[mid]!
              : (streamWidths[mid - 1]! + streamWidths[mid]!) / 2;
          const least = Math.min(45, Math.max(25, 1.5 * median));
          // Šířka platí všude – i v brodu a u soutoku na dolním toku (koryto potoka na šířku řeky).
          for (const p of river) {
            expect(widthM(premium, p)).toBeGreaterThanOrEqual(least - 0.05);
            expect(widthM(premium, p)).toBeLessThanOrEqual(45 + 1e-3);
            // Osa leží ve vodě (políčko pod osou je voda).
            const x = Math.min(premium.size - 1, Math.max(0, Math.round(p.x)));
            const y = Math.min(premium.size - 1, Math.max(0, Math.round(p.y)));
            expect(premium.surface[y * premium.size + x]).toBe(SURFACE_CODES.water);
          }
          // Hladina po proudu neroste.
          for (let k = 1; k < river.length; k++) {
            expect(river[k]!.level).toBeLessThanOrEqual(river[k - 1]!.level + 1e-4);
          }
        }
      },
      TIMEOUT_MS,
    );

    it(
      `${type}: brody jen na 1–2 místech a každý leží na řece`,
      () => {
        for (const { premium } of pairs(type, SAMPLE)) {
          const runs = fordRuns(premium.river!);
          expect(runs.length).toBeGreaterThanOrEqual(RIVER.fords[0]);
          expect(runs.length).toBeLessThanOrEqual(RIVER.fords[1]);
          const fords = sitesOf(premium, 'ford');
          expect(fords).toHaveLength(runs.length);
          const centerline = riverCenterline(premium)!;
          for (const ford of fords) {
            const here = centerline.nearest(ford.x, ford.z);
            expect(here.bankDistance).toBeLessThan(0);
            expect(here.shallow).toBeGreaterThan(0.5);
            expect(surfaceAtWorld(premium, ford.x, ford.z)).toBe(SURFACE_CODES.water);
          }
        }
      },
      TIMEOUT_MS,
    );

    it(
      `${type}: řeka zůstane mimo okolí vsi – les a louky u vsi jako v průměrné krajině`,
      () => {
        for (const { premium, average } of pairs(type, SAMPLE)) {
          const c = village(premium);
          const line = onlySite(premium, 'river').line!;
          expect(lineDistance(line, c.x, c.z)).toBeGreaterThanOrEqual(
            (RIVER.villageMinCells - 2) * premium.cellSizeM,
          );
          expect(premium.villageSite).toEqual(average.villageSite);
          expect(nearMeadow(premium)).toBeGreaterThanOrEqual(0.97 * nearMeadow(average));
          expect(Math.abs(forestShare(premium) - forestShare(average))).toBeLessThanOrEqual(0.04);
        }
      },
      TIMEOUT_MS,
    );

    it(
      `${type}: řeka je pro vesnici překážkou jako voda potoka – pěšina přes ni nevede`,
      () => {
        const { premium } = pairs(type, SAMPLE)[0]!;
        const h = half(premium);
        const terrain = buildPathTerrain(
          premium,
          pathWindowFor(premium, { minX: -h, minZ: -h, maxX: h, maxZ: h }),
        );
        const { width, height, originX, originZ, cellM } = terrain;
        let checked = 0;
        for (const p of premium.river!) {
          if (p.shallow) continue;
          const wx = -h + (p.x + 0.5) * premium.cellSizeM;
          const wz = -h + (p.y + 0.5) * premium.cellSizeM;
          const i = Math.round((wx - originX) / cellM);
          const j = Math.round((wz - originZ) / cellM);
          if (i < 3 || j < 3 || i > width - 4 || j > height - 4) continue;
          const c = j * width + i;
          expect(terrain.cost[c]).toBe(Infinity);
          expect(terrain.flags[c]! & PATH_WATER).toBe(PATH_WATER);
          checked++;
        }
        expect(checked).toBeGreaterThan(100);
      },
      TIMEOUT_MS,
    );
  }

  it(
    'vrstva překážek nedá strom do řeky a osa vod zná řeku i potok',
    () => {
      for (const { premium } of pairs('confluence', 3)) {
        const waters = watersCenterline(premium);
        const stream = streamCenterline(premium);
        const river = riverCenterline(premium)!;
        // Potok je pro rozmisťovače dál stejný – body osy jsou body potoka.
        expect(waters.points).toEqual(stream.points);
        const layer = obstaclesOf(premium);
        for (let i = 0; i < layer.count; i++) {
          if (obstacleKind(layer, i) !== 'tree') continue;
          const x = layer.x[i]!;
          const z = layer.z[i]!;
          expect(river.nearest(x, z).bankDistance).toBeGreaterThan(0);
          const near = waters.nearest(x, z);
          const either = Math.min(
            river.nearest(x, z).bankDistance,
            stream.nearest(x, z).bankDistance,
          );
          expect(near.bankDistance).toBe(either);
        }
      }
    },
    TIMEOUT_MS,
  );
});

describe('confluence – soutok řeky a potoka', () => {
  it(
    'potok ústí do řeky v soutoku a mezi nimi je ostrožna',
    () => {
      for (const { premium } of pairs('confluence', SAMPLE)) {
        const confluence = onlySite(premium, 'confluence');
        const river = riverCenterline(premium)!;
        expect(river.nearest(confluence.x, confluence.z).bankDistance).toBeLessThan(0);
        // Potok začíná na okraji mapy a končí v soutoku.
        const stream = premium.stream;
        const h = half(premium);
        const end = stream.at(-1)!;
        const endWorld = {
          x: -h + (end.x + 0.5) * premium.cellSizeM,
          z: -h + (end.y + 0.5) * premium.cellSizeM,
        };
        expect(Math.hypot(endWorld.x - confluence.x, endWorld.z - confluence.z)).toBeLessThan(
          2 * premium.cellSizeM,
        );
        const start = stream[0]!;
        expect(
          start.x <= 0.5 ||
            start.y <= 0.5 ||
            start.x >= premium.size - 1.5 ||
            start.y >= premium.size - 1.5,
        ).toBe(true);
        // Potok ústí – jeho hladina v soutoku není pod hladinou řeky.
        expect(end.level).toBeGreaterThanOrEqual(
          river.nearest(confluence.x, confluence.z).level - 1e-3,
        );
        const spur = onlySite(premium, 'promontory');
        expect(promontoriesOf(premium).some((p) => p.kind === 'confluence')).toBe(true);
        expect(Math.hypot(spur.x - confluence.x, spur.z - confluence.z)).toBeLessThanOrEqual(
          CONFLUENCE.maxCells * premium.cellSizeM,
        );
        // Plocha ostrožny je nad oběma toky – souš, ze které je k vodě vidět.
        expect(surfaceAtWorld(premium, spur.x, spur.z)).not.toBe(SURFACE_CODES.water);
        expect(heightAtWorld(premium, spur.x, spur.z) - end.level).toBeGreaterThanOrEqual(8);
        // Ostrožna 30–80 m nad hladinou řeky v soutoku (Martin 29. 11. 2026).
        const above =
          heightAtWorld(premium, spur.x, spur.z) - river.nearest(confluence.x, confluence.z).level;
        expect(above).toBeGreaterThanOrEqual(CONFLUENCE.heightM[0] - 1);
        expect(above).toBeLessThanOrEqual(CONFLUENCE.heightM[1] + 1);
      }
    },
    TIMEOUT_MS,
  );
});

describe('gold-placers – náplavy zlatonosného potoka (asset na suché mapě)', () => {
  it(
    '3–6 náplavů na vnitřní straně oblouků potoka, krajina jako průměrná',
    () => {
      for (const { premium, average } of pairs('gold-placers', SAMPLE)) {
        expect(premium.heights).toEqual(average.heights);
        expect(premium.surface).toEqual(average.surface);
        const placers = sitesOf(premium, 'gold-placer');
        expect(placers.length).toBeGreaterThanOrEqual(GOLD_PLACERS.count[0]);
        expect(placers.length).toBeLessThanOrEqual(GOLD_PLACERS.count[1]);
        const stream = streamCenterline(premium);
        const c = village(premium);
        for (const placer of placers) {
          const here = stream.nearest(placer.x, placer.z);
          expect(here.innerBend).toBeGreaterThan(0.3);
          expect(Math.abs(here.bankDistance)).toBeLessThanOrEqual(8);
          expect(Math.hypot(placer.x - c.x, placer.z - c.z)).toBeGreaterThan(150);
        }
      }
    },
    TIMEOUT_MS,
  );
});
