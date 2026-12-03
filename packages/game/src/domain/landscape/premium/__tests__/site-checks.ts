// Pomocné kontroly prvků prémiových krajin pro testy typů reliéfu a nalezišť – nezávislé na kódu
// průchodů (jen typy a hotová krajina), ať chyba v průchodu neprojde stejnou chybou v kontrole.
import { expect } from 'vitest';
import { NEAR_SITE_RADIUS_CELLS } from '../../band';
import { distanceToMask } from '../../grid';
import { generateAcceptedLandscape, generateLandscapeAttempt } from '../../generate';
import { CURRENT_LAYER_VERSIONS, promontoriesOf, SURFACE_CODES, type Landscape } from '../../types';
import { heightAtWorld, tileCenterWorld, tileOfWorldPoint } from '../../world';
import { defaultAsset, hasPremiumAsset, isPremiumAsset, type PremiumAsset } from '../assets';
import { premiumFeaturesOf } from '../generate';
import { streamPointWorld } from '../geometry';
import { heightAtCell, MOUNTAIN_PASS, PASS_HILL } from '../relief';
import { SPUR } from '../river';
import type { PremiumSite, PremiumSiteKind, PremiumType } from '../types';

/** Přijatá prémiová krajina a průměrná krajina z téhož (přijatého) seedu pokusu. */
export interface Pair {
  readonly premium: Landscape;
  readonly average: Landscape;
}

const pairCache = new Map<string, readonly Pair[]>();

/**
 * Přijaté krajiny typu (průchod 1 na suché mapě) pro seedy 1…count, nebo `count` přijatých
 * krajin s jedním assetem na suché mapě (`defaultAsset` – dřívější typ, premium-landscapes.md –
 * Kalibrace) od seedu 1, a průměrné krajiny jejich pokusů. Asset, který se nevejde, generátor
 * vynechá (krajina zůstane průměrná) – takový seed se přeskočí, nejvýš `count` seedů navíc.
 */
export function pairs(what: PremiumType | PremiumAsset, count: number): readonly Pair[] {
  const key = `${what}|${count}`;
  const cached = pairCache.get(key);
  if (cached) return cached;
  const result: Pair[] = [];
  for (let seed = 1; result.length < count && seed <= 2 * count; seed++) {
    const accepted = isPremiumAsset(what)
      ? generateAcceptedLandscape(seed, CURRENT_LAYER_VERSIONS, undefined, null, [
          defaultAsset(what),
        ])
      : generateAcceptedLandscape(seed, CURRENT_LAYER_VERSIONS, what);
    if (isPremiumAsset(what) && !hasPremiumAsset(accepted.landscape, what)) continue;
    result.push({
      premium: accepted.landscape,
      average: generateLandscapeAttempt(accepted.seed, CURRENT_LAYER_VERSIONS),
    });
  }
  expect(result, `${what} se vešel na ${count} map z ${2 * count} seedů`).toHaveLength(count);
  pairCache.set(key, result);
  return result;
}

export const village = (l: Landscape): { x: number; z: number } =>
  tileCenterWorld(l, l.villageSite.x, l.villageSite.y);

export const half = (l: Landscape): number => (l.size * l.cellSizeM) / 2;

/**
 * Průlom horského průsmyku (`pass`) – z hotové krajiny: bod u okraje mapy, osa = vrchol masivu
 * na okraji – průlom – vrchol druhého masivu na témž okraji, oba aspoň `minRiseM` nad dnem
 * průlomu (políčko okraje u bodu). Okraj je nejvyšší: ve sloupcích, jejichž políčko okraje je
 * aspoň `breachCells` od vody a od jiných bodů stezky (`ports`, políčka), terén k okraji v pásu
 * `edgeBandCells` neklesá; v rozích (`cornerCells`, do `cornerBand` od okraje) neklesá ani
 * k bočnímu okraji (mimo `valleyCells` od vody). Vrací stranu (0 y = 0, 1 y = max, 2 x = 0, 3).
 */
export function expectBreach(
  l: Landscape,
  pass: PremiumSite,
  ports: readonly { readonly x: number; readonly y: number }[] = [],
  cornerBand = 20,
): number {
  const P = MOUNTAIN_PASS;
  const n = l.size;
  const tile = tileOfWorldPoint(l, pass.x, pass.z)!;
  const depths = [tile.y, n - 1 - tile.y, tile.x, n - 1 - tile.x];
  const side = depths.indexOf(Math.min(...depths));
  expect(depths[side]).toBeLessThanOrEqual(3);
  const cell = (u: number, v: number): number =>
    side === 0
      ? v * n + u
      : side === 1
        ? (n - 1 - v) * n + u
        : side === 2
          ? u * n + v
          : u * n + n - 1 - v;
  const along = side < 2 ? tile.x : tile.y;
  const floor = l.heights[cell(along, 0)]!;
  const [a, , b] = pass.line! as [[number, number], [number, number], [number, number]];
  for (const end of [a, b]) {
    const t = tileOfWorldPoint(l, end[0], end[1])!;
    expect(Math.min(t.y, n - 1 - t.y, t.x, n - 1 - t.x)).toBeLessThanOrEqual(P.massBandCells);
    expect(heightAtWorld(l, end[0], end[1]) - floor).toBeGreaterThanOrEqual(P.minRiseM);
  }
  const water = l.surface.map((v) => (v === SURFACE_CODES.water ? 1 : 0));
  const near = distanceToMask(water, n);
  const portMask = new Uint8Array(n * n);
  for (const p of ports) portMask[p.y * n + p.x] = 1;
  const nearPort = ports.length > 0 ? distanceToMask(portMask, n) : null;
  const valley = (i: number): number => Math.min(near[i]!, nearPort ? nearPort[i]! : Infinity);
  let columns = 0;
  for (let u = 0; u < n; u++) {
    if (valley(cell(u, 0)) < P.breachCells) continue;
    columns++;
    for (let v = 1; v <= P.edgeBandCells; v++) {
      if (valley(cell(u, v)) < P.valleyCells) break;
      expect(l.heights[cell(u, v)]!, `u ${u} v ${v}`).toBeLessThanOrEqual(
        l.heights[cell(u, v - 1)]! + 1e-3,
      );
    }
  }
  // Masiv lemuje skoro celý okraj (kromě průlomu a údolí u jiných bodů stezky).
  expect(columns).toBeGreaterThanOrEqual(n - 2 * P.breachCells * (1 + ports.length) - 16);
  for (const [corner, dir] of [
    [0, 1],
    [n - 1, -1],
  ] as const) {
    for (let v = 0; v <= cornerBand; v++) {
      for (let k = 1; k <= P.cornerCells; k++) {
        const i = cell(corner + dir * k, v);
        const j = cell(corner + dir * (k - 1), v);
        if (valley(i) < P.valleyCells || valley(j) < P.valleyCells) continue;
        expect(l.heights[i]!, `roh ${corner} v ${v} k ${k}`).toBeLessThanOrEqual(
          l.heights[j]! + 1e-3,
        );
      }
    }
  }
  return side;
}

export function sitesOf(l: Landscape, kind: PremiumSiteKind): readonly PremiumSite[] {
  const features = premiumFeaturesOf(l);
  expect(features).not.toBeNull();
  return features!.sites.filter((s) => s.kind === kind);
}

export function onlySite(l: Landscape, kind: PremiumSiteKind): PremiumSite {
  const sites = sitesOf(l, kind);
  expect(sites, kind).toHaveLength(1);
  return sites[0]!;
}

/** Nejmenší vzdálenost bodu od lomené čáry (m). */
export function lineDistance(
  line: readonly (readonly [number, number])[],
  x: number,
  z: number,
): number {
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
export function edgeSide(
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
export function surfaceAtWorld(l: Landscape, x: number, z: number): number {
  const inner = half(l) - 1e-6;
  const tile = tileOfWorldPoint(
    l,
    Math.min(inner, Math.max(-inner, x)),
    Math.min(inner, Math.max(-inner, z)),
  )!;
  return l.surface[tile.y * l.size + tile.x]!;
}

function count(l: Landscape, test: (i: number) => boolean): number {
  let n = 0;
  for (let i = 0; i < l.surface.length; i++) if (test(i)) n++;
  return n;
}

/** Louka do 600 m od místa vsi (políčka). */
export const nearMeadow = (l: Landscape): number =>
  count(
    l,
    (i) =>
      l.surface[i] === SURFACE_CODES.meadow &&
      Math.hypot((i % l.size) - l.villageSite.x, Math.floor(i / l.size) - l.villageSite.y) <=
        NEAR_SITE_RADIUS_CELLS,
  );

export const forestShare = (l: Landscape): number =>
  count(l, (i) => l.surface[i] === SURFACE_CODES.forest) / l.surface.length;

/** Plocha mnohoúhelníku (m²). */
export function polygonArea(points: readonly (readonly [number, number])[]): number {
  let twice = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i]!;
    const [bx, bz] = points[(i + 1) % points.length]!;
    twice += ax * bz - bx * az;
  }
  return Math.abs(twice) / 2;
}

/** Leží bod uvnitř mnohoúhelníku (sudý–lichý počet průsečíků)? */
export function insidePolygon(
  points: readonly (readonly [number, number])[],
  x: number,
  z: number,
): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, zi] = points[i]!;
    const [xj, zj] = points[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Dojde se z bodu a do bodu b po souši (4-sousedství po políčkách)? */
export function landConnected(
  l: Landscape,
  a: { x: number; z: number },
  b: { x: number; z: number },
): boolean {
  const from = tileOfWorldPoint(l, a.x, a.z)!;
  const to = tileOfWorldPoint(l, b.x, b.z)!;
  const seen = new Uint8Array(l.size * l.size);
  const start = from.y * l.size + from.x;
  const goal = to.y * l.size + to.x;
  const queue = [start];
  seen[start] = 1;
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k]!;
    if (i === goal) return true;
    const x = i % l.size;
    const y = Math.floor(i / l.size);
    for (const [nx, ny] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ] as const) {
      if (nx < 0 || ny < 0 || nx >= l.size || ny >= l.size) continue;
      const n = ny * l.size + nx;
      if (seen[n] || l.surface[n] === SURFACE_CODES.water) continue;
      seen[n] = 1;
      queue.push(n);
    }
  }
  return false;
}

/**
 * Ostrožna v ústí průsmyku (premium-landscapes.md – Rozhodnutí 30. 11. 2026): plošina aspoň
 * `SPUR.minPlateauHa`, rovná, `PASS_HILL.heightM` nad potokem, na straně potoka se vsí; dno údolí
 * zůstane (plošina dál od osy potoka než dno `MOUNTAIN_PASS.floorWideCells`) a stezka plošinou
 * nevede. Za šíjí sedlo: nejnižší místo osy za předhradím, než terén na mapě vystoupá nad plošinu,
 * je `PASS_HILL.saddleDropM` pod plošinou (Martin 30. 11. 2026 – ostrožna se sedlem).
 */
export function expectPassHill(l: Landscape): void {
  const hill = onlySite(l, 'promontory');
  const promontory = promontoriesOf(l).find((p) => p.kind === 'mountain-pass');
  expect(promontory).toBeDefined();
  expect(promontory!.areaHa).toBeGreaterThanOrEqual(SPUR.minPlateauHa);
  expect(promontory!.heightM).toBeGreaterThanOrEqual(PASS_HILL.heightM[0] - 1e-6);
  expect(promontory!.heightM).toBeLessThanOrEqual(PASS_HILL.heightM[1] + 1e-6);
  const outline = hill.outline!;
  const top = heightAtWorld(l, hill.x, hill.z);
  const stream = l.stream.map((p) => streamPointWorld(l, p));
  const floorM = MOUNTAIN_PASS.floorWideCells * l.cellSizeM;
  for (const [x, z] of outline) {
    expect(Math.abs(heightAtWorld(l, x, z) - top)).toBeLessThanOrEqual(SPUR.plateauDropM + 0.5);
    expect(stream.every(([sx, sz]) => Math.hypot(sx - x, sz - z) > floorM)).toBe(true);
  }
  expect(landConnected(l, village(l), hill)).toBe(true);
  const { center, neck } = promontory!;
  const plateau = heightAtCell(l.heights, l.size, center.x, center.y);
  const neckMid = { x: (neck[0].x + neck[1].x) / 2, y: (neck[0].y + neck[1].y) / 2 };
  const dir = {
    x: (neckMid.x - center.x) / SPUR.halfLength,
    y: (neckMid.y - center.y) / SPUR.halfLength,
  };
  let low = plateau;
  let higher = false;
  for (let d = SPUR.halfLength + SPUR.neckLength; ; d += 0.5) {
    const x = center.x + dir.x * d;
    const y = center.y + dir.y * d;
    if (x < 0 || y < 0 || x > l.size - 1 || y > l.size - 1) break;
    const h = heightAtCell(l.heights, l.size, x, y);
    if (h >= plateau) {
      higher = true;
      break;
    }
    low = Math.min(low, h);
  }
  expect(higher).toBe(true);
  expect(plateau - low).toBeGreaterThanOrEqual(PASS_HILL.saddleDropM[0] - 1);
  expect(plateau - low).toBeLessThanOrEqual(PASS_HILL.saddleDropM[1] + 1);
  const route = onlySite(l, 'route').line!;
  expect(route.some(([x, z]) => insidePolygon(outline, x, z))).toBe(false);
}
