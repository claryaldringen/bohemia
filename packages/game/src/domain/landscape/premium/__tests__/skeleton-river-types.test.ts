// Prémie na kostře – typy řeky (premium: 2, world-skeleton.md – Mapa z kostry): soutok, říční niva
// a Skalní meandr berou řeku z výřezu kostry, vlastní řeku nepřidávají. Průchod 1 (dnešní prémiové
// mapy s náhodnou řekou) se nemění ani o bit, assety na suché mapě (dřívější typy) mají vrstvy
// jako dřívější typy; typ, který výřezu neodpovídá, vyhodí RangeError.
import { describe, expect, it } from 'vitest';
import { landscapeHash } from '../../__tests__/landscape-checks';
import { checkBand } from '../../band';
import { generateAcceptedLandscape, generateLandscapeAttempt } from '../../generate';
import { SKELETON_BAND_CASES } from '../../skeleton/__tests__/skeleton-band';
import type { SkeletonSlice } from '../../skeleton/types';
import { heightAboveStream } from '../../floodplain';
import { distanceToMask } from '../../grid';
import { riverCenterline } from '../../stream-geometry';
import {
  CURRENT_LAYER_VERSIONS,
  promontoriesOf,
  SURFACE_CODES,
  type Landscape,
  type LayerVersions,
  type Promontory,
  type StreamPoint,
} from '../../types';
import { heightAtWorld, tileCenterWorld, tileOfWorldPoint } from '../../world';
import { defaultAsset, PREMIUM_ASSETS, skeletonAssets, type StockAsset } from '../assets';
import { checkPremium } from '../check';
import { assetValue, mapValue, placedAssetsValue } from '../value';
import { PREMIUM_TYPES } from '../catalog';
import {
  hasPremiumPass,
  PREMIUM_LAYER_VERSION,
  premiumAssetSitesOf,
  premiumFeaturesOf,
} from '../generate';
import { CONFLUENCE, RIVER, SPUR } from '../river';
import { cartRouteToPlateau, SKELETON_CONFLUENCE } from '../confluence';
import { FLOODPLAIN_ISLAND, FLOODPLAIN_TERRACE, floodplainIsland } from '../river-floodplain';
import { MEANDER_SPUR, ridgeAt } from '../meander-spur';
import { axisCartCheck } from '../../../village/paths/cart';
import { PATH_FORD_SHALLOW, trailTerrain } from '../../../village/paths/terrain';
import { CART_ROUTES } from '../../../village/rules/rules-roads';
import { MERCHANTS } from '../../../village/rules/rules-merchants';
import { transferPrecision } from '../../quantize';
import { CLIFF_WALLS, cliffWallsOf } from '../../cliff-walls';
import { SLOPE_GRID_PER_TILE, slopeAtGrid, STEEP_SLOPE } from '../../steep';
import { FLOODPLAIN_MEANDERS } from '../../skeleton/meanders';
import { skeletonRoute } from '../../skeleton/route';
import {
  SKELETON_PREMIUM_SLOTS,
  type PremiumSite,
  type PremiumSiteKind,
  type PremiumType,
} from '../types';
import { SKELETON_PREMIUM_VERSIONS as PREMIUM2 } from './skeleton-type-band';

/** Mapa z kostry bez prémie – stejný výřez a seed pro srovnání. */
const PLAIN: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
/** Průchod 2 na suché mapě (bez výřezu). */
const PREMIUM2_DRY: LayerVersions = { ...CURRENT_LAYER_VERSIONS, premium: PREMIUM_LAYER_VERSION };
const { rovně, ohyb, stezka, brod } = SKELETON_BAND_CASES;
const TIMEOUT_MS = 120_000;
const SAMPLE = 6;

interface Pair {
  readonly premium: Landscape;
  readonly plain: Landscape;
}

/** Přijaté prémiové mapy z kostry a mapa z kostry bez prémie z téhož (přijatého) seedu pokusu. */
function pairs(type: PremiumType, slice: SkeletonSlice): Pair[] {
  return Array.from({ length: SAMPLE }, (_, i): Pair => {
    const accepted = generateAcceptedLandscape(i + 1, PREMIUM2, type, slice);
    return {
      premium: accepted.landscape,
      plain: generateLandscapeAttempt(accepted.seed, PLAIN, undefined, slice),
    };
  });
}

function sitesOf(l: Landscape, kind: PremiumSiteKind): PremiumSite[] {
  const features = premiumFeaturesOf(l);
  expect(features).not.toBeNull();
  return features!.sites.filter((s) => s.kind === kind);
}

function onlySite(l: Landscape, kind: PremiumSiteKind): PremiumSite {
  const sites = sitesOf(l, kind);
  expect(sites, kind).toHaveLength(1);
  return sites[0]!;
}

const village = (l: Landscape): { x: number; z: number } =>
  tileCenterWorld(l, l.villageSite.x, l.villageSite.y);

function tileIndex(l: Landscape, x: number, z: number): number {
  const tile = tileOfWorldPoint(l, x, z)!;
  return tile.y * l.size + tile.x;
}

/** Nejmenší vzdálenost bodu od uzavřeného obrysu (m). */
function outlineDistance(
  outline: readonly (readonly [number, number])[],
  c: { x: number; z: number },
): number {
  let best = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i]!;
    const [bx, bz] = outline[(i + 1) % outline.length]!;
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((c.x - ax) * dx + (c.z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(ax + t * dx - c.x, az + t * dz - c.z));
  }
  return best;
}

describe('soutok na kostře (premium: 2)', () => {
  for (const [name, slice] of [
    ['rovně', rovně],
    ['ohyb', ohyb],
  ] as const) {
    it(
      `${name}: potok ústí do řeky kostry, ostrožna mezi nimi nad soutokem, aspoň 120 m od vsi`,
      () => {
        for (const { premium, plain } of pairs('confluence', slice)) {
          expect(checkBand(premium, PREMIUM2)).toEqual({ ok: true, failures: [] });
          // Řeka zůstane, kde byla na mapě z kostry bez prémie; přítok začíná u okraje jako potok.
          const axis = (l: Landscape): number[][] =>
            // bez slepých ramen a ostrůvků – ty se soutoku vyhnou, takže mohou ležet jinde
            l
              .rivers!.slice(0, l.rivers!.length - (l.riverArms?.length ?? 0))
              .flat()
              .map((p) => [p.x, p.y, p.level]);
          expect(axis(premium)).toEqual(axis(plain));
          expect([premium.stream[0]!.x, premium.stream[0]!.y]).toEqual([
            plain.stream[0]!.x,
            plain.stream[0]!.y,
          ]);
          const confluence = onlySite(premium, 'confluence');
          const river = riverCenterline(premium)!;
          const atJunction = river.nearest(confluence.x, confluence.z);
          expect(atJunction.bankDistance).toBeLessThanOrEqual(2 * premium.cellSizeM);
          const spur = onlySite(premium, 'promontory');
          expect(promontoriesOf(premium).some((p) => p.kind === 'confluence')).toBe(true);
          // Mezi řekou a potokem: blízko obou toků a soutoku (střed nejvýš `CONFLUENCE.maxCells`).
          expect(Math.hypot(spur.x - confluence.x, spur.z - confluence.z)).toBeLessThanOrEqual(
            CONFLUENCE.maxCells * premium.cellSizeM,
          );
          const promontory = promontoriesOf(premium).find((p) => p.kind === 'confluence')!;
          const center = promontory.center;
          const axisCells = (points: readonly StreamPoint[]): number =>
            Math.min(...points.map((p) => Math.hypot(p.x - center.x, p.y - center.y)));
          expect(axisCells(premium.rivers![0]!)).toBeLessThanOrEqual(CONFLUENCE.maxCells);
          expect(axisCells(premium.stream)).toBeLessThanOrEqual(CONFLUENCE.maxCells);
          // Plošina pro hrad nebo hradiště – plocha podle losu (Martin 1. 12. 2026).
          expect(promontory.targetHa).toBeDefined();
          expect(promontory.areaHa).toBeGreaterThanOrEqual(
            SKELETON_CONFLUENCE.plateauMinShare * promontory.targetHa!,
          );
          // Plocha nahoře je souš nad hladinou řeky v soutoku.
          expect(premium.surface[tileIndex(premium, spur.x, spur.z)]).not.toBe(SURFACE_CODES.water);
          expect(heightAtWorld(premium, spur.x, spur.z) - atJunction.level).toBeGreaterThanOrEqual(
            CONFLUENCE.heightM[0] - 2,
          );
          // Aspoň 120 m od vsi (obrys plochy i střed).
          expect(outlineDistance(spur.outline!, village(premium))).toBeGreaterThanOrEqual(120);
        }
      },
      TIMEOUT_MS,
    );
  }
});

describe('soutok dvou toků na kostře – rovina, ostrožna, přítok', () => {
  it('kontrola cesty vozem počítá s čísly vozové sítě vsi', () => {
    const C = SKELETON_CONFLUENCE;
    expect(C.cartMaxGrade).toBe(CART_ROUTES.maxGrade);
    expect(C.cartFordShallow).toBe(PATH_FORD_SHALLOW);
    const l = generateLandscapeAttempt(1, PLAIN, undefined, rovně);
    expect(trailTerrain(l, null).cellM).toBe(l.cellSizeM / C.cartGridPerCell);
  });

  // Martin 29. 11. 2026: „Ta ostrožna nad soutokem mi příjde malá“ – „Ať je to od 30 do 80“.
  // Martin 1. 12. 2026: „… soutok Berounky s Vltavou, Sázavy s Vltavou nebo jako Nižbor - aby nad
  // soutokem byla nějaká ostrožna, ale i dost krajiny na hospodaření“ (premium-landscapes.md –
  // Soutok dvou toků).
  for (const [name, slice] of [
    ['rovně', rovně],
    ['ohyb', ohyb],
  ] as const) {
    it(
      `${name}: plošina 30–80 m nad řekou různě velká, rovina u soutoku, širší přítok, vůz od vsi na plošinu i po šíji, hrdlo bez stěny`,
      () => {
        const areas: number[] = [];
        for (let seed = 1; seed <= SAMPLE; seed++) {
          const premium = generateAcceptedLandscape(seed, PREMIUM2, 'confluence', slice).landscape;
          const confluence = onlySite(premium, 'confluence');
          const level = riverCenterline(premium)!.nearest(confluence.x, confluence.z).level;
          const promontory = promontoriesOf(premium).find((p) => p.kind === 'confluence')!;
          const center = tileCenterWorld(premium, promontory.center.x, promontory.center.y);
          // Střed plošiny proti hladině řeky v soutoku.
          const above = heightAtWorld(premium, center.x, center.z) - level;
          expect(above).toBeGreaterThanOrEqual(CONFLUENCE.heightM[0] - 1);
          expect(above).toBeLessThanOrEqual(CONFLUENCE.heightM[1] + 1);
          expect(promontory.heightM).toBeGreaterThanOrEqual(CONFLUENCE.heightM[0]);
          expect(promontory.heightM).toBeLessThanOrEqual(CONFLUENCE.heightM[1]);
          // Plošina různě velká (Martin 1. 12. 2026: „někdy se na ní vejde celé hradiště, jindy
          // jen malý hrad“) – plocha podle losu v `plateauHa`, změřená aspoň `plateauMinShare`.
          const [minHa, maxHa] = SKELETON_CONFLUENCE.plateauHa;
          expect(promontory.targetHa!).toBeGreaterThanOrEqual(minHa);
          expect(promontory.targetHa!).toBeLessThanOrEqual(maxHa);
          expect(promontory.areaHa).toBeGreaterThanOrEqual(
            SKELETON_CONFLUENCE.plateauMinShare * promontory.targetHa!,
          );
          areas.push(promontory.areaHa);
          // Vůz od vsi na plošinu (Martin 1. 12. 2026: „Ano.“): cesta z kontroly typu projde
          // i kontrolou osy vozové sítě vsi (sklon po kusech, voda jen brodem).
          const transferred = transferPrecision(premium);
          const route = cartRouteToPlateau(transferred, promontory);
          expect(route, `${name} ${seed} cesta vozem`).not.toBeNull();
          const points = route!.cells.map((i) =>
            tileCenterWorld(premium, i % premium.size, Math.floor(i / premium.size)),
          );
          const cart = axisCartCheck(
            points.map((p) => ({ x: p.x, z: p.z })),
            trailTerrain(transferred, null),
          );
          expect(cart.passable, `${name} ${seed} vůz od vsi: ${JSON.stringify(cart)}`).toBe(true);
          // Rovina u soutoku: do 300 m od soutoku aspoň ROVINA_HA ha souše nejvýš 4 m nad řekou.
          let flat = 0;
          const n = premium.size;
          const water = premium.surface.map((v) => (v === SURFACE_CODES.water ? 1 : 0));
          for (let i = 0; i < n * n; i++) {
            if (water[i]) continue;
            const c = tileCenterWorld(premium, i % n, Math.floor(i / n));
            if (Math.hypot(c.x - confluence.x, c.z - confluence.z) > 300) continue;
            if (premium.heights[i]! <= level + 4) flat++;
          }
          expect((flat * premium.cellSizeM ** 2) / 10_000).toBeGreaterThanOrEqual(PLAIN_MIN_HA);
          // Bez schodu (Martin 1. 12. 2026 – seed 58: „pokud je tam takovýhle sráz, měly by tam být
          // skály“): zdvižená a nezdvižená krajina se potkají svahem, ne srázem v lese.
          const step = landStep(premium, promontory);
          expect(step.stepM, `${name} ${seed} schod ${step.at}`).toBeLessThanOrEqual(
            LAND_STEP_MAX_M,
          );
          // Přítok – menší řeka: šířka u ústí aspoň polovina šířky řeky v soutoku.
          const width = (p: StreamPoint): number => p.halfWidthLeft + p.halfWidthRight;
          const tail = premium.stream
            .slice(-12)
            .map(width)
            .sort((a, b) => a - b);
          const river = premium.rivers![0]!;
          let atMouth = river[0]!;
          const mouth = premium.stream.at(-1)!;
          for (const p of river) {
            if (
              Math.hypot(p.x - mouth.x, p.y - mouth.y) <
              Math.hypot(atMouth.x - mouth.x, atMouth.y - mouth.y)
            ) {
              atMouth = p;
            }
          }
          expect(tail[tail.length >> 1]!).toBeGreaterThanOrEqual(0.5 * width(atMouth));
          // Šíje hřbetem k vrchovině: vůz po ose od středu plošiny přes šíji, nejprudší krok
          // podél osy v hrdle za šíjí nejvýš jako zalesněný bok masivu.
          const { neckCart, wall } = spurRidge(premium, promontory, THROAT_BAND_CELLS);
          expect(neckCart.passable, `${name} ${seed} vůz po šíji`).toBe(true);
          expect(wall, `${name} ${seed} hrdlo`).toBeLessThanOrEqual(CONFLUENCE_THROAT_MAX_STEP_M);
          // Bez souvislé skalní stěny (kolo 2, 1. 12. 2026): plošina od vody aspoň odstup boku
          // (`flankFallM` – bok k řece zalesněný; obrys plošiny je nepravidelný, proto o
          // `FLANK_GAP_SLACK_CELLS` méně), skalní čela masivu dohromady nejvýš dvě nejdelší.
          const toWater = distanceToMask(water, n);
          const gap = Math.min(
            ...promontory.outline.map((p) => toWater[Math.round(p.y) * n + Math.round(p.x)]!),
          );
          expect(gap, `${name} ${seed} odstup plošiny`).toBeGreaterThanOrEqual(
            SPUR.bankGap +
              promontory.heightM / SKELETON_CONFLUENCE.flankFallM -
              FLANK_GAP_SLACK_CELLS,
          );
          const rock = cliffWallsOf(premium).filter((w) => w.kind === 'promontory');
          expect(rock.reduce((sum, w) => sum + w.lengthM, 0)).toBeLessThanOrEqual(
            2 * CLIFF_WALLS.massif.lengthM[1],
          );
        }
        // Napříč seedy malý hrad i velké hradiště.
        expect(Math.min(...areas)).toBeLessThanOrEqual(PLATEAU_SMALL_HA);
        expect(Math.max(...areas)).toBeGreaterThanOrEqual(PLATEAU_LARGE_HA);
      },
      TIMEOUT_MS,
    );
  }
});

describe('soutok na kostře – bez schodu v lese', () => {
  // Martin 1. 12. 2026 (seed 58, výřez rovně, plošina 1,5 ha): schod 30–45 m na jediném políčku
  // ≈ 200 m dlouhý v lese u okraje mapy – „pokud je tam takovýhle sráz, měly by tam být skály“.
  it(
    'rovně 58 a 52: zdvižená krajina se k nezdvižené sklání svahem, ne srázem',
    () => {
      for (const seed of [52, 58]) {
        const premium = generateAcceptedLandscape(seed, PREMIUM2, 'confluence', rovně).landscape;
        const promontory = promontoriesOf(premium).find((p) => p.kind === 'confluence')!;
        const step = landStep(premium, promontory);
        expect(step.stepM, `${seed} schod ${step.at}`).toBeLessThanOrEqual(LAND_STEP_MAX_M);
      }
    },
    TIMEOUT_MS,
  );
});

/** Hrdlo soutoku – pás hřbetu za šíjí (políčka od osy) po konec rampy, kde se měří nejprudší krok. */
const THROAT_BAND_CELLS = SPUR.neckHalfWidth + 2;

/**
 * Hrdlo soutoku – nejprudší krok podél osy na hřbetu (m na políčko, ≈ 27°): les, ne skála; tolik
 * nejvýš naměřil i Skalní meandr (7,6 – premium-landscapes.md, Změřeno 1. 12. 2026). Kde hřbet
 * končí rokli nebo dnem údolí, sestoupí do ní zalesněným svahem.
 */
const CONFLUENCE_THROAT_MAX_STEP_M = 7.5;

/** Odstup plošiny soutoku od vody – o tolik políček méně než pro bok `flankFallM` (obrys ± 15 %). */
const FLANK_GAP_SLACK_CELLS = 3;

/** Plošina soutoku napříč vzorkem seedů – nejmenší nejvýš, největší aspoň (ha). */
const PLATEAU_SMALL_HA = 4;
const PLATEAU_LARGE_HA = 8;

/** Rovina u soutoku – souše nejvýš 4 m nad řekou do 300 m od soutoku aspoň (ha). */
const PLAIN_MIN_HA = 8;

/**
 * Souš soutoku bez schodu – největší skok výšky mezi sousedními políčky (m): svah údolí a zalesněný
 * bok masivu mají nejvýš ≈ 5,3 m na políčko (1,5 × `wallFallM` / `forestFallM`), mez s rezervou
 * na zvlněnou vrchovinu. Kolo 4 soutoku 1. 12. 2026: seed 58 měl v lese u okraje mapy schod
 * 30–45 m na jediném políčku (přechod čela masivu ke straně šíje), jinde prstenec jádra klínu
 * a schod roviny mezi hladinou řeky a přítoku ≈ 10 m.
 */
const LAND_STEP_MAX_M = 9;

/** Pás skalního čela masivu – políčka od obrysu plošiny navíc k nejprudšímu boku (`maxFallM`). */
const ROCK_ZONE_SLACK_CELLS = 3;

/**
 * Největší skok výšky mezi sousedními políčky souše (4 sousedé) mimo skalní čela – pásy skalních
 * stěn (`cliffWallsOf`) a pás čela masivu u obrysu plošiny (nejprudší bok 1,5 × výška /
 * `maxFallM` + `ROCK_ZONE_SLACK_CELLS`), kde je svah masivu skalní i bez stěny.
 */
function landStep(l: Landscape, promontory: Promontory): { stepM: number; at: string } {
  const n = l.size;
  const c = l.cellSizeM;
  const half = (n * c) / 2;
  const rock = new Uint8Array(n * n);
  for (const wall of cliffWallsOf(l)) {
    for (const p of wall.points) {
      const r = (p.halfBandM + 1.5 * c) / c;
      const cx = (p.x + half) / c - 0.5;
      const cy = (p.z + half) / c - 0.5;
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(n - 1, Math.ceil(cy + r)); y++) {
        for (
          let x = Math.max(0, Math.floor(cx - r));
          x <= Math.min(n - 1, Math.ceil(cx + r));
          x++
        ) {
          if (Math.hypot(x - cx, y - cy) <= r) rock[y * n + x] = 1;
        }
      }
    }
  }
  const plateau = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) {
    if (insidePolygon(promontory.outline, i % n, Math.floor(i / n))) plateau[i] = 1;
  }
  const toPlateau = distanceToMask(plateau, n);
  const zone = (1.5 * promontory.heightM) / MEANDER_SPUR.massif.maxFallM + ROCK_ZONE_SLACK_CELLS;
  const skip = (i: number): boolean =>
    l.surface[i] === SURFACE_CODES.water || rock[i] === 1 || toPlateau[i]! <= zone;
  let stepM = 0;
  let at = '';
  for (let i = 0; i < n * n; i++) {
    if (skip(i)) continue;
    const x = i % n;
    for (const j of [x + 1 < n ? i + 1 : -1, i + n < n * n ? i + n : -1]) {
      if (j < 0 || skip(j)) continue;
      const d = Math.abs(l.heights[i]! - l.heights[j]!);
      if (d > stepM) {
        stepM = d;
        at = `(${x}, ${Math.floor(i / n)}) → (${j % n}, ${Math.floor(j / n)})`;
      }
    }
  }
  return { stepM, at };
}

/** Leží bod (políčka) uvnitř mnohoúhelníku (políčka)? */
function insidePolygon(poly: readonly { x: number; y: number }[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Ohyby osy řeky (mezi inflexemi) se stočením aspoň `minDeg` – velké meandry. */
function bigBends(river: readonly StreamPoint[], minDeg: number): number {
  const step = 4;
  const headings: number[] = [];
  for (let k = step; k < river.length; k += step) {
    const a = river[k - step]!;
    const b = river[k]!;
    headings.push(Math.atan2(b.y - a.y, b.x - a.x));
  }
  const turns = headings.slice(1).map((h, k) => {
    let d = h - headings[k]!;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  });
  let count = 0;
  let sum = 0;
  for (const t of turns) {
    if (sum !== 0 && Math.sign(t) !== Math.sign(sum) && Math.abs(t) > 0.01) {
      if (Math.abs(sum) >= (minDeg * Math.PI) / 180) count++;
      sum = 0;
    }
    sum += t;
  }
  if (Math.abs(sum) >= (minDeg * Math.PI) / 180) count++;
  return count;
}

describe('říční niva na kostře (premium: 2)', () => {
  // Martin 30. 11. 2026: splavná řeka s velkými meandry, hradiště na meandru, brod se stezkou, soutok.
  it(
    'brod: pět ohybů, slepá ramena, ostrov, terasa ≥ 4,5 ha nad povodní se šíjí, brod se stezkou, soutok',
    () => {
      for (const { premium, plain } of pairs('river-floodplain', brod)) {
        expect(checkBand(premium, PREMIUM2)).toEqual({ ok: true, failures: [] });
        const river = premium.rivers![0]!;
        const arms = premium.riverArms ?? [];
        // Aspoň pět ohybů přes 90° (s ostrovem čtyři – mírný úsek místo smyčky), smyčky přes 150°
        // i s odškrcenými (ramena) aspoň dvě, 1–2 slepá ramena a nejvýš jedno rameno kolem ostrova;
        // řeka i s rameny o polovinu delší než na mapě z kostry.
        const withIsland = (premium.riverArms ?? []).some((a) => a.kind === 'island');
        expect(bigBends(river, 90)).toBeGreaterThanOrEqual(withIsland ? 4 : 5);
        expect(bigBends(river, 150) + arms.length).toBeGreaterThanOrEqual(2);
        const oxbows = arms.filter((a) => a.kind === 'oxbow').length;
        expect(oxbows).toBeGreaterThanOrEqual(1);
        expect(oxbows).toBeLessThanOrEqual(2);
        expect(arms.length - oxbows).toBeLessThanOrEqual(1);
        expect(premium.rivers!.length).toBe(1 + arms.length);
        const length = (course: readonly StreamPoint[]): number =>
          course.reduce(
            (sum, p, k) =>
              k === 0 ? 0 : sum + Math.hypot(p.x - course[k - 1]!.x, p.y - course[k - 1]!.y),
            0,
          );
        const total = premium.rivers!.reduce((sum, course) => sum + length(course), 0);
        expect(total).toBeGreaterThanOrEqual(1.5 * length(plain.rivers![0]!));
        // Slepé rameno ústí do řeky dolním koncem (ve vodě řeky – osa řeky je vyhlazená), horní
        // konec je ucpaný (šíje poloostrova).
        for (const arm of arms.filter((a) => a.kind === 'oxbow')) {
          const course = premium.rivers![arm.river]!;
          const gap = (p: StreamPoint): number =>
            Math.min(...river.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
          expect(gap(course.at(-1)!)).toBeLessThanOrEqual(1.5);
          expect(gap(course[0]!)).toBeGreaterThanOrEqual(FLOODPLAIN_MEANDERS.oxbowPlugCells - 1);
        }
        // Ostrov ve tvaru kanoe 3–6 ha s jádrem nad povodní ≥ 2 ha (protáhlý – aspoň 3,5× delší
        // než široký), užší rameno s brodem.
        if (withIsland) {
          const island = onlySite(premium, 'island');
          expect(island.outline!.length).toBeGreaterThan(3);
          const found = floodplainIsland(
            premium.surface.map((v) => (v === SURFACE_CODES.water ? 1 : 0)),
            premium.heights,
            premium.size,
            RIVER.depthM,
          )!;
          expect(found.areaHa).toBeGreaterThanOrEqual(FLOODPLAIN_ISLAND.areaHa[0]);
          expect(found.areaHa).toBeLessThanOrEqual(FLOODPLAIN_ISLAND.areaHa[1]);
          expect(found.coreHa).toBeGreaterThanOrEqual(FLOODPLAIN_ISLAND.minCoreHa);
          const xs = found.cells.map((i) => i % premium.size);
          const ys = found.cells.map((i) => Math.floor(i / premium.size));
          const spread = Math.hypot(
            Math.max(...xs) - Math.min(...xs) + 1,
            Math.max(...ys) - Math.min(...ys) + 1,
          );
          const toWater = distanceToMask(
            premium.surface.map((v) => (v === SURFACE_CODES.water ? 1 : 0)),
            premium.size,
          );
          const width = 2 * Math.max(...found.cells.map((i) => toWater[i]!)) - 1;
          expect(spread / width).toBeGreaterThanOrEqual(3.5);
        } else {
          expect(sitesOf(premium, 'island')).toHaveLength(0);
        }

        // Terasa v jádru meandru: plošina ≥ 4,5 ha, 4,5–6 m nad hladinou, voda ze tří stran.
        const terrace = promontoriesOf(premium).find((p) => p.kind === 'floodplain-terrace')!;
        expect(terrace).toBeDefined();
        expect(terrace.areaHa).toBeGreaterThanOrEqual(4.5);
        expect(terrace.heightM).toBeGreaterThanOrEqual(FLOODPLAIN_TERRACE.heightM[0]);
        expect(terrace.heightM).toBeLessThanOrEqual(FLOODPLAIN_TERRACE.heightM[1]);
        const { size } = premium;
        const water = premium.surface.map((v) => (v === SURFACE_CODES.water ? 1 : 0));
        let hits = 0;
        for (let j = 0; j < 16; j++) {
          const a = (2 * Math.PI * j) / 16;
          for (let d = 1; d <= FLOODPLAIN_TERRACE.core.reachCells; d++) {
            const x = Math.round(terrace.center.x + Math.cos(a) * d);
            const y = Math.round(terrace.center.y + Math.sin(a) * d);
            if (x < 0 || y < 0 || x >= size || y >= size) break;
            if (water[y * size + x]) {
              hits++;
              break;
            }
          }
        }
        expect(hits).toBeGreaterThanOrEqual(FLOODPLAIN_TERRACE.core.minHits);
        // Šíje na souši.
        const neck = {
          x: Math.round((terrace.neck[0].x + terrace.neck[1].x) / 2),
          y: Math.round((terrace.neck[0].y + terrace.neck[1].y) / 2),
        };
        expect(water[neck.y * size + neck.x]).toBe(0);
        // Plošina nad nejvyšší vodou povodně kraje (tisíciletá 3,5 m nad dnem nejbližší vody).
        const above = heightAboveStream(water, premium.heights, size);
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            if (!insidePolygon(terrace.outline, x, y)) continue;
            expect(above[y * size + x]).toBeGreaterThanOrEqual(3.5);
          }
        }

        // Jediný brod na řece (a brod na rameni kolem ostrova), stezka kostry vede tím na řece
        // a ne přes plošinu.
        const fords = sitesOf(premium, 'ford');
        expect(fords).toHaveLength(arms.some((a) => a.kind === 'island') ? 2 : 1);
        const ford = fords[0]!;
        const route = skeletonRoute(premium)!;
        expect(
          route.fords.some(([x, z]) => Math.hypot(x - ford.x, z - ford.z) <= premium.cellSizeM),
        ).toBe(true);
        const plateau = onlySite(premium, 'promontory');
        for (const leg of route.legs) {
          for (const [x, z] of leg) {
            const tile = tileOfWorldPoint(premium, x, z);
            if (tile) expect(insidePolygon(terrace.outline, tile.x, tile.y)).toBe(false);
          }
        }
        expect(outlineDistance(plateau.outline!, village(premium))).toBeGreaterThanOrEqual(120);

        // Soutok: potok mapy ústí do řeky.
        const confluence = onlySite(premium, 'confluence');
        const atJunction = riverCenterline(premium)!.nearest(confluence.x, confluence.z);
        expect(atJunction.bankDistance).toBeLessThanOrEqual(2 * premium.cellSizeM);
      }
    },
    TIMEOUT_MS,
  );
});

describe('skalní meandr na kostře (premium: 2)', () => {
  // Martin 30. 11. 2026: meandry, v jednom vyvýšenina jako Český Krumlov, Loket, Rožmberk, soutok
  // s menším tokem a brod se stezkou.
  it(
    'brod: zaklesnuté meandry v hlubokém údolí, ostrožna 30–50 m nad řekou se skalními čely, soutok a brod pod ní',
    () => {
      // Seedy s oběma podobami (Loket 1–3, Krumlov 7, 13, 16 – přijaté pokusy 2, 3, 4, 8, 13, 20).
      const forms = new Set<string>();
      let rockSpurs = 0;
      for (const seed of [1, 3, 4, 7, 13, 16]) {
        const premium = generateAcceptedLandscape(seed, PREMIUM2, 'meander-spur', brod).landscape;
        expect(checkBand(premium, PREMIUM2)).toEqual({ ok: true, failures: [] });
        const river = premium.rivers![0]!;
        expect(premium.riverArms ?? []).toHaveLength(0);
        const spur = promontoriesOf(premium).find((p) => p.kind === 'meander-spur')!;
        const loket = spur.form === 'loket';
        forms.add(spur.form!);
        // Martin 30. 11. 2026 – Dvě podoby: Loket jeden velký meandr (malý ohyb, velká smyčka,
        // malý ohyb) s plošinou pro hrad i celé město; Krumlov pět ohybů (malý, velký, malý,
        // velký, malý), ostrožna ≈ 5 ha a rovina města ve vedlejším velkém ohybu.
        expect(bigBends(river, 90)).toBeGreaterThanOrEqual(loket ? 3 : 5);
        expect(bigBends(river, 150)).toBeGreaterThanOrEqual(loket ? 1 : 3);
        expect(spur.areaHa).toBeGreaterThanOrEqual(
          loket ? MEANDER_SPUR.loket.minPlateauHa : SPUR.minPlateauHa,
        );
        if (loket) {
          expect(spur.town).toBeUndefined();
          expect(sitesOf(premium, 'town-plain')).toHaveLength(0);
        } else {
          expect(spur.areaHa).toBeLessThan(6);
          const town = spur.town!;
          expect(town.areaHa).toBeGreaterThanOrEqual(MEANDER_SPUR.town.minHa);
          expect(town.heightM).toBeGreaterThanOrEqual(MEANDER_SPUR.town.heightM[0]);
          expect(town.heightM).toBeLessThanOrEqual(MEANDER_SPUR.town.heightM[1]);
          // Rovina města nad tisíciletou vodou (3,5 m nad dnem nejbližší vody) a s obrysem.
          const site = onlySite(premium, 'town-plain');
          expect(site.outline!.length).toBeGreaterThanOrEqual(16);
          const water = premium.surface.map((v) => (v === SURFACE_CODES.water ? 1 : 0));
          const above = heightAboveStream(water, premium.heights, premium.size);
          expect(above[tileIndex(premium, site.x, site.z)]!).toBeGreaterThanOrEqual(4);
        }
        expect(spur.heightM).toBeGreaterThanOrEqual(MEANDER_SPUR.heightM[0] - 0.01);
        expect(spur.heightM).toBeLessThanOrEqual(MEANDER_SPUR.heightM[1] + 0.01);
        // Údolí: vrchovina 25 políček od vody aspoň 40 m nad nejbližší hladinou řeky (medián).
        const { size } = premium;
        const water = premium.surface.map((v) => (v === SURFACE_CODES.water ? 1 : 0));
        const near = distanceToMask(water, size);
        const depths: number[] = [];
        for (let i = 0; i < water.length; i++) {
          if (near[i]! < 22 || near[i]! > 28) continue;
          const x = i % size;
          const y = Math.floor(i / size);
          let level = 0;
          let best = Infinity;
          for (const p of river) {
            const d = Math.hypot(p.x - x, p.y - y);
            if (d < best) {
              best = d;
              level = p.level;
            }
          }
          depths.push(premium.heights[i]! - level);
        }
        depths.sort((a, b) => a - b);
        expect(depths[Math.floor(depths.length / 2)]!).toBeGreaterThanOrEqual(35);
        // Skalní čela ostrožny (stěna druhu ostrožna u plošiny; plošina Lokte je větší) – Martin
        // 1. 12. 2026: „Ta rovná skalní stěna v českých podmínkách vypadá divně.“ Čela jen na
        // skalních úsecích masivu (`CLIFF_WALLS.massif.lengthM`), dohromady méně než půl obvodu.
        const center = onlySite(premium, 'promontory');
        const reach = loket ? 400 : 260;
        const faces = cliffWallsOf(premium).filter(
          (w) =>
            w.kind === 'promontory' &&
            w.points.some((p) => Math.hypot(p.x - center.x, p.z - center.z) < reach),
        );
        if (faces.length > 0) rockSpurs++;
        let perimeter = 0;
        spur.outline.forEach((p, k) => {
          const q = spur.outline[(k + 1) % spur.outline.length]!;
          perimeter += Math.hypot(q.x - p.x, q.y - p.y) * premium.cellSizeM;
        });
        for (const w of faces) {
          expect(w.lengthM).toBeLessThanOrEqual(CLIFF_WALLS.massif.lengthM[1] + 1);
        }
        expect(faces.reduce((sum, w) => sum + w.lengthM, 0)).toBeLessThan(0.5 * perimeter);
        // Šíje bez srázu (Martin 1. 12. 2026: „strmý sráz mezi tou šíjí v každé mapě“): souš do
        // 3 políček od šíje nikde nespadne víc než `NECK_MAX_STEP_M` na políčko.
        const [n0, n1] = spur.neck;
        const toNeck = (x: number, y: number): number => {
          const dx = n1.x - n0.x;
          const dy = n1.y - n0.y;
          const t = Math.max(
            0,
            Math.min(1, ((x - n0.x) * dx + (y - n0.y) * dy) / (dx * dx + dy * dy)),
          );
          return Math.hypot(x - n0.x - dx * t, y - n0.y - dy * t);
        };
        const n = premium.size;
        let neckStep = 0;
        for (let y = 0; y < n - 1; y++) {
          for (let x = 0; x < n - 1; x++) {
            const i = y * n + x;
            if (premium.surface[i] === SURFACE_CODES.water || toNeck(x, y) > 3) continue;
            for (const j of [i + 1, i + n]) {
              if (premium.surface[j] === SURFACE_CODES.water) continue;
              if (toNeck(j % n, Math.floor(j / n)) > 3) continue;
              neckStep = Math.max(neckStep, Math.abs(premium.heights[i]! - premium.heights[j]!));
            }
          }
        }
        expect(neckStep).toBeLessThanOrEqual(NECK_MAX_STEP_M);
        // Před šíjí bez stěny (Martin 1. 12. 2026: „pořád před šíjí vidím výraznou stěnu, která je
        // pravděpodobně neschůdná“): vůz projede po ose od středu plošiny přes sedlo po hřebeni až
        // na konec rampy k vrchovině (`ridgeAt`) a hrdlo za šíjí nikde nestoupá podél osy prudčeji
        // než `THROAT_MAX_STEP_M` na políčko (mimo svahy údolí ramen řeky).
        const { cart, wall } = spurRidge(premium, spur);
        expect(cart.passable, `vůz po hřebeni ${cart.maxGrade}`).toBe(true);
        expect(wall).toBeLessThanOrEqual(THROAT_MAX_STEP_M);
        // Martin 30. 11. 2026: „tu část, po které přitéká potok, nech plochou ať nemusíš dělat
        // vodopády“ – hladina potoka klesá nejvýš 1,5 m na políčko a od okraje mapy k soutoku
        // nejvýš o 25 m (údolí řeky je hluboké aspoň 40 m).
        const stream = premium.stream;
        for (let k = 1; k < stream.length; k++) {
          const a = stream[k - 1]!;
          const b = stream[k]!;
          const run = Math.max(0.5, Math.hypot(b.x - a.x, b.y - a.y));
          expect((a.level - b.level) / run).toBeLessThanOrEqual(1.5);
        }
        expect(stream[0]!.level - stream.at(-1)!.level).toBeLessThanOrEqual(25);
        // Česká údolí, ne kaňony (Martin 2. 12. 2026: „česká údolí nebývají tak strmé kaňony“):
        // svahy údolí zalesněné bez stěn (stěna jen na opravdu strmém pásu `CLIFF_WALLS.tall`),
        // skála na čele ostrožny nad vodou – u Lokte vysoká stěna (plošina sahá k vodě), u Krumlova
        // aspoň skalní sráz u plošiny (`STEEP_SLOPE`).
        const walls = cliffWallsOf(premium);
        expect(walls.filter((w) => w.kind === 'valley').length).toBeLessThanOrEqual(4);
        if (loket) expect(walls.some((w) => w.heightM > 15)).toBe(true);
        expect(steepNear(premium, center, SPUR_ROCK_RADIUS_M)).toBeGreaterThan(0);
        for (const w of walls) {
          if (w.kind === 'valley' && w.heightM > 15) {
            expect(w.lengthM).toBeGreaterThanOrEqual(CLIFF_WALLS.tall.lengthM[0]);
          }
        }
        // Brod a soutok pod ostrožnou, stezka kostry vede brodem.
        const ford = onlySite(premium, 'ford');
        const mouth = onlySite(premium, 'confluence');
        const limits = loket ? MEANDER_SPUR.loket : MEANDER_SPUR;
        expect(Math.hypot(ford.x - center.x, ford.z - center.z)).toBeLessThanOrEqual(
          limits.fordMaxM,
        );
        expect(Math.hypot(mouth.x - center.x, mouth.z - center.z)).toBeLessThanOrEqual(
          limits.mouthMaxM,
        );
        const route = skeletonRoute(premium)!;
        expect(route.fords).toHaveLength(1);
        expect(Math.hypot(route.fords[0]![0] - ford.x, route.fords[0]![1] - ford.z)).toBeLessThan(
          2 * premium.cellSizeM,
        );
      }
      expect([...forms].sort()).toEqual(['krumlov', 'loket']);
      expect(rockSpurs).toBeGreaterThanOrEqual(3);
    },
    TIMEOUT_MS,
  );
});

/** Otisk krajiny i s osami toků, ostrožnami a prvky typu (FNV-1a). */
function fullHash(l: Landscape): string {
  const text = JSON.stringify([
    l.stream,
    l.river ?? null,
    l.promontories ?? null,
    premiumFeaturesOf(l),
  ]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${landscapeHash(l)}:${(h >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Zlatý otisk průchodu 1 (dnešní prémiové mapy – typy kostry s náhodnou řekou) – spočítaný před
 * průchodem 2. Nesmí se změnit ani o bit. Před ostrým spuštěním přepsaný deep-gold (28. 11. 2026 –
 * ložisko zlata po vzoru 0 A.D. místo hřbetu, landscape.md – Typy reliéfu a nalezišť) a ford-hill
 * i confluence (28. 11. 2026 – ostrožna s plošinou ≈ 5 ha a šíjí pro předhradí; pokus 7
 * vyvýšeniny nad brodem plánem neprojde – krajina bez řeky) a mountain-pass (29. 11. 2026 –
 * průlom u okraje s potokem z něj, vlastní terén typu). 29. 11. 2026 přepsaná krajina všech typů
 * (první část otisku) – rokle a strže v terénu 2 (`gullies.ts`); osy toků, ostrožny a prvky typů
 * (druhá část) zůstaly. 29. 11. 2026 přepsaný confluence@accepted1 – ostrožna nad soutokem 30–80 m
 * nad řekou ve vyšší krajině se zaříznutými údolími (pokus 7 soutoku je dál krajina bez řeky).
 * 29. 11. 2026 přepsaná krajina všech typů znovu – mokřady v nivě a prameniště v terénu 2
 * (`wetlands.ts`); tůňky jsou voda, proto se posunuly i prvky typů, které hledají místo podle
 * vzdálenosti od vody (posvátný pramen, brtě, jižní svahy, honitba). 30. 11. 2026 přepsaný
 * mountain-pass – ostrožna v ústí průsmyku (`PASS_HILL`); pokus 7 ji nemá (jediné místo, kde by
 * se vešla, je u okraje průlomu, který by pak nezůstal nejvyšší), proto neprojde kontrolou typu
 * – prvky typu null, krajina beze změny. Tvar ostrožny hlídá nový mountain-pass@accepted1.
 * 30. 11. 2026 přepsaný mountain-pass i mountain-pass@accepted1 znovu – předhůří
 * (`PASS_FOOTHILLS`, krajina stoupá k masivům postupně) a ostrožna se sedlem (`PASS_HILL`); pokus 7
 * dál bez ostrožny (za šíjí není sedlo – masiv hned za ní), prvky typu null.
 * 30. 11. 2026 přepsaný mountain-pass i mountain-pass@accepted1 znovu – horské assety průsmyku
 * (rudiště, lom vylomený do svahu, malé ložisko zlata s pasekou, honitba, brtě – `mountain-pass.ts`);
 * pokus 7 má lom a paseku v krajině, prvky typu dál null (bez ostrožny).
 * 30. 11. 2026 přepsaný znovu – paseky rudiště a před lomem (`passClearings`).
 * 2. 12. 2026 přepsaný mountain-pass i mountain-pass@accepted1 – údolí bez kaňonu (Martin: „česká
 * údolí nebývají tak strmé kaňony“): mírnější a širší údolí, svahy masivů a předhůří, ostrožna
 * s oblými boky a krátkou skálou jen na čele k potoku (`MOUNTAIN_PASS`, `PASS_FOOTHILLS`,
 * `PASS_HILL`); pokus 7 dál bez ostrožny, prvky typu null (druhá část otisku beze změny).
 */
const PREMIUM1_GOLDEN: Readonly<Record<string, string>> = {
  // 2. 12. 2026 – Kalibrace (Martin: „Považujme za prémiové ty 4 typy“): dřívější typy na suché
  // mapě jsou assety (`ASSET1_GOLDEN` níž), vyvýšenina nad brodem, posvátná hora, posvátný pramen,
  // jižní svahy a velmi úrodná krajina zanikly – jejich otisky (i ford-hill@accepted1) pryč.
  // Průsmyk a soutok průchodu 1 beze změny.
  'mountain-pass': '41a1a909:694762e1',
  confluence: '8ea6dc6a:033511fc',
  'confluence@accepted1': '1:081fca58:b7ad1e06',
  'mountain-pass@accepted1': '1:ac70b998:5cb27089',
  // Říční niva (premium: 2 na výřezu brod) – průchod 1 nemá; přijatá krajina seedu 1. Před
  // ostrým spuštěním přepsaná 30. 11. 2026 – pět ohybů, slepá ramena a ostrov (premium-landscapes.md
  // – Říční niva) a plošina terasy nad povodní v celém obrysu; znovu 30. 11. 2026 – ostrov ve tvaru
  // kanoe na mírném úseku místo krajní smyčky (přijatý pokus 2). Přepsaná 2. 12. 2026 – černozem
  // na celé souši nivy (`chernozemEverywhere`, Kalibrace – Černozem) místo dřívějšího bonusu
  // úrodnosti: mění se jen úrodnost (první část otisku), osy toků, ostrožny a prvky typu (druhá
  // část) beze změny; přijatý pokus 2.
  // 2. 12. 2026 (T2b) – dorovnání assety na úroveň nivy (Kalibrace – Dorovnání assety): přijatý
  // pokus nese vylosovanou směs assetů (vrstvy assetů i prvky); přijatý pokus beze změny.
  // 2. 12. 2026 (T2b2) – lom se na nivě znovu losuje (stěna mimo plošinu, šíji a cestu na plošinu
  // – `QUARRY_SPUR_CLEAR`), meze brtí 40, rudy a hlíny 2,5: směs ruda 2,5, lom 2, zlato, hlína –
  // stěna lomu mění terén (obě části otisku); přijatý pokus beze změny.
  // 4. 12. 2026 (T2f) – hodnota assetů od roku, kdy je hra opravdu využívá (Martin: „Já měl za to,
  // že hřivny jsou zboží jako každé jiné“, „Hlubinné zlato dej od roku 1100“; premium-landscapes.md
  // – Dorovnání assety): ruda 1 008, hlína 398, lom 398, hluboké zlato 443 – jiná směs. Niva:
  // ruda 2,5, lom 0,5 (dřív i zlato a hlína, lom 2) – menší stěna lomu mění terén (obě části
  // otisku); přijatý pokus beze změny.
  // 4. 12. 2026 (T2g) – ruda jako úspora tavby krevelu (Martin: „Výtěžnost bahenní rudy byla 10 - 20%,
  // výtěžnost krevelu byla 30 - 45%“; premium-landscapes.md – Dorovnání assety): jednotka rudy 455 místo
  // 1 008 – rozdíl k cíli doplní další assety. Niva: ruda 2,5, lom 2 (dřív 0,5), hluboké zlato,
  // brtě 8 – větší stěna lomu mění terén (obě části otisku); přijatý pokus beze změny.
  // 4. 12. 2026 (Úloha 4b plánu mostů – obchod z toku dálkových karavan): cíl dorovnání
  // 24 700 místo 25 700 – medián nivy bez assetů s obchodem z toku karavan (premium-landscapes.md –
  // Kalibrace, Změřeno – obchod z toku karavan); výřez testu je bez toku i objížďky (obchod 0), mění
  // se jen rozdíl k cíli – o 1 000 kg menší. Niva: ruda 2,5, lom 1,32 (dřív lom 2, hluboké zlato,
  // brtě 8) – menší stěna lomu mění terén (obě části otisku); přijatý pokus beze změny.
  // 16. 12. 2026 – cíl 17 700 a hodnoty klády, kamene a kůže podle práce (premium-landscapes.md – Přeměřeno 16. 12. 2026).
  // 17. 12. 2026 – slepá ramena a ostrůvky na průměrné mapě (`side-arms.ts`): typ je nemá, jen
  // úrodnost se počítá proti průměrné výšce průměrné mapy – o 1 bod méně na 1–5 % políček.
  'river-floodplain@brod1': '2:5bb4c00c:a573270b',
  // Skalní meandr (premium: 2 na výřezu brod, 30. 11. 2026) – průchod 1 nemá;
  // přijatá krajina seedu 1. Před ostrým spuštěním přepsaná týž den – rovina kolem potoka místo
  // bočního údolí (bez vodopádů) a vnější strana ohybů opravdu strmá (`banksAlong`); přijatý pokus 1.
  // Přepsaná znovu týž den – dvě podoby Loket a Krumlov (los podoby v `incisedBelt`, plošina Lokte,
  // rovina města Krumlova); přijatý pokus 2 (Loket). Přepsaná 1. 12. 2026 – masiv ostrožny
  // (Martin: „Ta rovná skalní stěna v českých podmínkách vypadá divně. Také je nějaký strmý sráz
  // mezi tou šíjí v každé mapě.“ – `MEANDER_SPUR.massif`: nepravidelný obrys, boky k vodě, šíje
  // jako hřbet k vrchovině); přijatý pokus 2 (Loket). Přepsaná znovu týž den – hřeben za šíjí
  // (Martin: „pořád před šíjí vidím výraznou stěnu, která je pravděpodobně neschůdná“ – rampa
  // `ridgeAt` sjízdná vozem, hrdlo smyčky pod ní `throatCap`, konec hřbetu `ridgeOut`); přijatý
  // pokus 3 (Loket – pokus 2 už nemá dost rovné louky pro ves, `village-site`). Přepsaná
  // 2. 12. 2026 – česká údolí, ne kaňony (Martin: „česká údolí nebývají tak strmé kaňony“):
  // svahy údolí jako zalesněné esovky (`valleyReach`, `valleyRise`) místo přímé stěny 9–14 m na
  // políčko, skalní výchozy jen na nárazovém břehu, svah roviny potoka a roviny města mírnější,
  // rovina vsi v zátoce, skalní úseky masivu jen nad vodou (`massif.rockWaterCells`); přijatý
  // pokus 3 (Loket). Přepsaná 2. 12. 2026 – černozem v plošších částech (`chernozemFlat`,
  // Kalibrace – Černozem): mění se jen úrodnost (první část otisku), druhá část beze změny;
  // přijatý pokus 3.
  // 2. 12. 2026 (T2b) – dorovnání assety na úroveň nivy (Kalibrace – Dorovnání assety): přijatý
  // pokus nese vylosovanou směs assetů (vrstvy assetů i prvky); přijatý pokus beze změny.
  // 2. 12. 2026 (T2b2) – meze brtí 40, rudy a hlíny 2,5 (Dorovnání assety): větší ruda, hlína
  // a víc brtí – mění se jen assety (druhá část otisku), lom se tu nevylosoval; přijatý pokus beze
  // změny.
  // 4. 12. 2026 (T2f – hodnota assetů od roku, kdy je hra využívá; viz niva výš): ruda 2,5,
  // zlato 0,64, brtě 40, hlína 2,5 – mění se jen assety (druhá část otisku); přijatý pokus beze
  // změny.
  // 4. 12. 2026 (T2g – ruda jako úspora tavby krevelu, viz niva výš): ruda 2,5, hluboké zlato 1
  // (dřív 0,64), brtě 40, náplavy 4 (nové), hlína 2,5 – mění se jen assety (druhá část otisku);
  // přijatý pokus beze změny.
  // 4. 12. 2026 (Úloha 4b plánu mostů – obchod z toku dálkových karavan): cíl dorovnání
  // 24 700 místo 25 700 – medián nivy bez assetů s obchodem z toku karavan (premium-landscapes.md –
  // Kalibrace, Změřeno – obchod z toku karavan); výřez testu je bez toku i objížďky (obchod 0), mění
  // se jen rozdíl k cíli – o 1 000 kg menší. Meandr: ruda 2,5, hluboké zlato 1, brtě 40, hlína 2,5 (bez
  // náplavů) – mění se jen assety (druhá část otisku); přijatý pokus beze změny.
  // 17. 12. 2026 – slepá ramena a ostrůvky na průměrné mapě (`side-arms.ts`): typ je nemá, jen
  // úrodnost se počítá proti průměrné výšce průměrné mapy – o 1 bod méně na 1–5 % políček.
  // 19. 12. 2026 – konec potoka dovedený do vody řeky (`stream-mouth.ts`): potok má o bod víc, 9 políček terénu u meandru se liší do 0,63 m; přijatý pokus beze změny.
  'meander-spur@brod1': '3:2bfde234:8fabede6',
  // Soutok dvou toků (premium: 2 na výřezu rovně, 1. 12. 2026 – premium-landscapes.md, Soutok
  // dvou toků) – průchod 1 má vlastní soutok (`confluence` výš, beze změny); přijatá krajina
  // seedu 1. Rovina s loukami u soutoku, údolí do vrchoviny, ostrožna jako masiv Skalního meandru
  // se šíjí hřbetem k vrchovině, přítok širší než potok. Do spuštění se mění současná vrstva.
  // Přepsaná týž den (kolo 2) – plošina v klínu dál od vody (bok k řece zalesněný, ne souvislá
  // skála – `flankFallM`; když se nevejde, nižší plošina), místa po celém klínu, mírnější svahy
  // údolí, širší rovina u soutoku; přijatý pokus 1. Přepsaná týž den (kolo 3) – plošina různě
  // velká podle losu (Martin: „někdy se na ní vejde celé hradiště, jindy jen malý hrad“ –
  // `SKELETON_CONFLUENCE.plateauHa`) a kontrola typu cesty vozem od vsi na plošinu
  // (`cartRouteToPlateau`); přijatý pokus 1. Přepsaná týž den (kolo 4) – bez schodu v lese
  // (seed 58: 30–45 m na jediném políčku): bok čela masivu přejde ke straně šíje po úhlu
  // (`SKELETON_CONFLUENCE.frontCos`), jádro klínu do zdvihu údolí pozvolna (`wallSpan`), rovina
  // u soutoku na hladině řeky a přítoku vážené vzdáleností; přijatý pokus 1. Přepsaná 2. 12. 2026
  // – česká údolí, ne kaňony (Martin: „česká údolí nebývají tak strmé kaňony“): mírnější svahy
  // údolí (`SKELETON_CONFLUENCE.wallFallM` 3 místo 3,5), skalní úseky čela masivu jen nad vodou
  // (`MEANDER_SPUR.massif.rockWaterCells`); přijatý pokus 1. Přepsaná 2. 12. 2026 – černozem
  // v plošších částech (`chernozemFlat`, Kalibrace – Černozem): mění se jen úrodnost (první část
  // otisku), druhá část beze změny; přijatý pokus 1.
  // 2. 12. 2026 (T2b) – dorovnání assety na úroveň nivy (Kalibrace – Dorovnání assety): přijatý
  // pokus nese vylosovanou směs assetů (vrstvy assetů i prvky); přijatý pokus beze změny.
  // 2. 12. 2026 (T2b2) – lom se na soutoku znovu losuje (stěna mimo plošinu, šíji a cestu na
  // plošinu – `QUARRY_SPUR_CLEAR`), meze brtí 40, rudy a hlíny 2,5: směs lom 2, brtě, náplavy,
  // hlína 2,5 – stěna lomu mění terén (obě části otisku); přijatý pokus beze změny.
  // 4. 12. 2026 (T2f – hodnota assetů od roku, kdy je hra využívá; viz niva výš): lom 2, brtě 28,
  // náplavy 3, hlína 2,5 – lom stejný, mění se jen assety (druhá část otisku); přijatý pokus beze
  // změny.
  // 4. 12. 2026 (Úloha 4b plánu mostů – obchod z toku dálkových karavan): cíl dorovnání
  // 24 700 místo 25 700 – medián nivy bez assetů s obchodem z toku karavan (premium-landscapes.md –
  // Kalibrace, Změřeno – obchod z toku karavan); výřez testu je bez toku i objížďky (obchod 0), mění
  // se jen rozdíl k cíli – o 1 000 kg menší. Soutok: lom 2, brtě 8 (dřív 28), náplavy 3, hlína 2,5 –
  // lom stejný, mění se jen assety (druhá část otisku); přijatý pokus beze změny.
  // 16. 12. 2026 – cíl 17 700 a hodnoty klády, kamene a kůže podle práce (premium-landscapes.md – Přeměřeno 16. 12. 2026).
  // 17. 12. 2026 – slepá ramena a ostrůvky (`side-arms.ts`): obě části otisku; přijatý pokus beze změny.
  // 19. 12. 2026 – hodnota náplavu podle klesajícího výnosu (199 kg místo 264): mění se jen assety.
  'confluence@rovně1': '1:3627b66a:ea305e6a',
  // 2. 12. 2026 (T2d) – niva a Skalní meandr i na řece bez stezky (Martin: „Ano, dejme u nich
  // stezku jako jeden z assetů“): brod jen pro vesničany, bez stezky kostry a obchodu – dorovnají
  // jiné assety. Vrstvy (první část) i přijatý pokus jako na brodu – terén z kostry stezku nečte
  // a výřez testu brodu je bez objížďky (stejný rozdíl k cíli, stejná směs); prvky bez stezky.
  // 4. 12. 2026 (T2f – viz niva na brodu výš): niva na řece jako na brodu (ruda 2,5, lom 0,5 –
  // obě části otisku); přijatý pokus beze změny.
  // 4. 12. 2026 (T2g – viz niva na brodu výš): niva na řece jako na brodu (ruda 2,5, lom 2, hluboké
  // zlato, brtě 8 – obě části otisku); přijatý pokus beze změny.
  // 4. 12. 2026 (Úloha 4b – cíl 24 700, viz niva na brodu výš): niva na řece jako na brodu (ruda
  // 2,5, lom 1,32 – obě části otisku); přijatý pokus beze změny.
  // 16. 12. 2026 – cíl 17 700 a hodnoty klády, kamene a kůže podle práce (premium-landscapes.md – Přeměřeno 16. 12. 2026).
  // 17. 12. 2026 – slepá ramena a ostrůvky na průměrné mapě (`side-arms.ts`): typ je nemá, jen
  // úrodnost se počítá proti průměrné výšce průměrné mapy – o 1 bod méně na 1–5 % políček.
  'river-floodplain@rovně1': '2:5bb4c00c:92498be7',
  // T2f – meandr na řece: jiná směs bez lomu, mění se jen assety (druhá část otisku).
  // T2g (ruda jako úspora tavby krevelu – viz niva na brodu výš): meandr na řece jako na brodu
  // (ruda 2,5, hluboké zlato 1, brtě 40, náplavy 4, hlína 2,5) – mění se jen assety (druhá část).
  // 4. 12. 2026 (Úloha 4b – cíl 24 700, viz niva na brodu výš): meandr na řece jako na brodu (ruda
  // 2,5, hluboké zlato 1, brtě 40, hlína 2,5, bez náplavů) – mění se jen assety (druhá část).
  // 17. 12. 2026 – slepá ramena a ostrůvky na průměrné mapě (`side-arms.ts`): typ je nemá, jen
  // úrodnost se počítá proti průměrné výšce průměrné mapy – o 1 bod méně na 1–5 % políček.
  // 19. 12. 2026 – konec potoka dovedený do vody řeky (`stream-mouth.ts`): potok má o bod víc, 9 políček terénu u meandru se liší do 0,63 m; přijatý pokus beze změny.
  'meander-spur@rovně1': '3:2bfde234:01625e00',
};

/**
 * Zlatý otisk assetů na suché mapě (pokus 7, výchozí velikost – `defaultAsset`). 2. 12. 2026
 * převzatý z otisků dřívějších typů (Kalibrace – dřívější typy na suché mapě jsou assety): gold =
 * deep-gold, gold-placers = gold-stream, iron-ore, clay = fine-clay, bee-trees = wild-bees,
 * hunting-ground = game-furs, quarry = building-stone. První část (vrstvy, `landscapeHash`) vyšla
 * u všech stejně jako u dřívějšího typu; druhá se změnila jen tím, že prvky nenesou typ – s typem
 * dřívějšího typu v JSON vyjde i druhá část bit po bitu jako dřív (ověřeno 2. 12. 2026).
 */
const ASSET1_GOLDEN: Readonly<Record<StockAsset, string>> = {
  gold: 'f8fd9aa4:d2db56b8',
  'gold-placers': '8ea6dc6a:4383377e',
  'iron-ore': '8ea6dc6a:f614e182',
  clay: '8ea6dc6a:e9c26d9d',
  'bee-trees': '8ea6dc6a:c476f060',
  'hunting-ground': 'ab39373f:8b8946bd',
  quarry: 'fc1428da:6cbaf73d',
  // 2. 12. 2026 (T2b) – úrodná černozem jen pro odříznutého nováčka (Martin: „Jinak v tomto případě
  // mezi assety patří i úrodná černozem“), výchozí 30 ha
  chernozem: '52a31330:b44d8e15',
};

/** Skalní sráz ostrožny skalního meandru do tolika metrů od středu plošiny (Loket ≈ 17 ha). */
const SPUR_ROCK_RADIUS_M = 400;

/** Body mřížky sklonu nad mezí srázu (`STEEP_SLOPE` – skála) do `radiusM` od bodu světa. */
function steepNear(l: Landscape, at: { x: number; z: number }, radiusM: number): number {
  const half = (l.size * l.cellSizeM) / 2;
  const step = l.cellSizeM / SLOPE_GRID_PER_TILE;
  const n = (l.size - 1) * SLOPE_GRID_PER_TILE + 1;
  const origin = -half + l.cellSizeM / 2;
  let count = 0;
  for (let gj = 0; gj < n; gj++) {
    for (let gi = 0; gi < n; gi++) {
      const x = origin + gi * step;
      const z = origin + gj * step;
      if (Math.hypot(x - at.x, z - at.z) > radiusM) continue;
      if (slopeAtGrid(l, gi, gj) > STEEP_SLOPE) count++;
    }
  }
  return count;
}

/** Šíje bez srázu – největší rozdíl výšek sousedních políček u šíje (m, ≈ 31°). */
const NECK_MAX_STEP_M = 9;

/** Hrdlo smyčky bez stěny – nejvýš jako zalesněný bok masivu (m na políčko podél osy). */
const THROAT_MAX_STEP_M = 6;

/**
 * Hřeben ostrožny v meandru za šíjí: vůz po ose od středu plošiny po poslední políčko osy na rampě
 * (`ridgeAt`, body po dvou buňkách mřížky pěšin přichycené na mřížku) a největší skok výšky podél
 * osy v hrdle – souš od konce šíje po konec rampy (aspoň 10 políček) do poloviny šířky jádra smyčky
 * od osy, aspoň 10 políček od řeky (svahy údolí ramen) a 3 od vody.
 */
function spurRidge(
  l: Landscape,
  spur: ReturnType<typeof promontoriesOf>[number],
  band?: number,
): {
  cart: ReturnType<typeof axisCartCheck>;
  neckCart: ReturnType<typeof axisCartCheck>;
  wall: number;
} {
  const n = l.size;
  const [n0, n1] = spur.neck;
  const mid = { x: (n0.x + n1.x) / 2, y: (n0.y + n1.y) / 2 };
  const a = Math.hypot(mid.x - spur.center.x, mid.y - spur.center.y);
  const dir = { x: (mid.x - spur.center.x) / a, y: (mid.y - spur.center.y) / a };
  const from = a + SPUR.neckLength;
  const river = l.rivers![0]!;
  let reference = river[0]!;
  for (const p of river) {
    const d = Math.hypot(p.x - spur.center.x, p.y - spur.center.y);
    if (d < Math.hypot(reference.x - spur.center.x, reference.y - spur.center.y)) reference = p;
  }
  const top = reference.level + spur.heightM;
  const water = l.surface.map((v) => (v === SURFACE_CODES.water ? 1 : 0));
  const cellAt = (u: number): number => {
    const x = Math.round(spur.center.x + dir.x * u);
    const y = Math.round(spur.center.y + dir.y * u);
    return x < 0 || y < 0 || x >= n || y >= n ? -1 : y * n + x;
  };
  const uOf = (i: number): number =>
    ((i % n) - spur.center.x) * dir.x + (Math.floor(i / n) - spur.center.y) * dir.y;
  let end = from;
  for (let u = Math.ceil(from); ; u++) {
    const i = cellAt(u);
    if (i < 0 || water[i] || l.heights[i]! < ridgeAt(uOf(i), top, a, from) - 0.5) break;
    end = u;
  }
  const terrain = trailTerrain(l, null);
  const piece = (2 * terrain.cellM) / l.cellSizeM;
  const half = (n * l.cellSizeM) / 2;
  const snap = (v: number, origin: number): number =>
    origin + Math.round((v - origin) / terrain.cellM) * terrain.cellM;
  const points = Array.from({ length: Math.floor((end - 1) / piece) + 1 }, (_, k) => ({
    x: snap(-half + (spur.center.x + dir.x * k * piece + 0.5) * l.cellSizeM, terrain.originX),
    z: snap(-half + (spur.center.y + dir.y * k * piece + 0.5) * l.cellSizeM, terrain.originZ),
  }));
  const cart = axisCartCheck(points, terrain);
  // Vůz po šíji: od středu plošiny na konec šíje (`from`).
  const neckCart = axisCartCheck(points.slice(0, Math.floor(from / piece) + 1), terrain);
  const riverWater = water.map((w, i) => {
    if (!w) return 0;
    const x = i % n;
    const y = Math.floor(i / n);
    return river.some(
      (p) => Math.hypot(p.x - x, p.y - y) <= Math.max(p.halfWidthLeft, p.halfWidthRight) + 1.5,
    )
      ? 1
      : 0;
  });
  const toRiver = distanceToMask(riverWater, n);
  const toWater = distanceToMask(water, n);
  const halfWidth = band ?? Math.sqrt((from + 16) * (from + 16) - from * from);
  const inThroat = (i: number): boolean => {
    const dx = (i % n) - spur.center.x;
    const dy = Math.floor(i / n) - spur.center.y;
    const u = dx * dir.x + dy * dir.y;
    return (
      !water[i] &&
      u >= from - 1 &&
      u <= (band === undefined ? Math.max(end, from + 10) : end) &&
      Math.abs(-dx * dir.y + dy * dir.x) <= halfWidth &&
      toRiver[i]! >= 10 &&
      toWater[i]! >= 3
    );
  };
  let wall = 0;
  for (let i = 0; i < n * n; i++) {
    if (!inThroat(i)) continue;
    const x = i % n;
    const y = Math.floor(i / n);
    const x2 = Math.round(x + dir.x);
    const y2 = Math.round(y + dir.y);
    if (x2 < 0 || y2 < 0 || x2 >= n || y2 >= n || water[y2 * n + x2]) continue;
    const step = Math.abs(l.heights[i]! - l.heights[y2 * n + x2]!) / Math.hypot(x2 - x, y2 - y);
    wall = Math.max(wall, step);
  }
  return { cart, neckCart, wall };
}

describe('průchod 1 beze změny – zlatý otisk', () => {
  const PREMIUM1: LayerVersions = { ...CURRENT_LAYER_VERSIONS, premium: 1 };

  it(
    'každý typ (pokus 7) – bez verze průchodu i s premium: 1',
    () => {
      for (const type of PREMIUM_TYPES) {
        // Typ jen na kostře (říční niva) průchod 1 nemá – RangeError hlídá `generate.test.ts`.
        if (!hasPremiumPass(type)) continue;
        const expected = PREMIUM1_GOLDEN[type];
        expect(fullHash(generateLandscapeAttempt(7, CURRENT_LAYER_VERSIONS, type)), type).toBe(
          expected,
        );
        expect(fullHash(generateLandscapeAttempt(7, PREMIUM1, type)), type).toBe(expected);
      }
    },
    TIMEOUT_MS,
  );

  it(
    'typy s ostrožnou – přijatá krajina seedu 1',
    () => {
      for (const type of ['confluence', 'mountain-pass'] as const) {
        const accepted = generateAcceptedLandscape(1, CURRENT_LAYER_VERSIONS, type);
        expect(`${accepted.seed}:${fullHash(accepted.landscape)}`, type).toBe(
          PREMIUM1_GOLDEN[`${type}@accepted1`],
        );
      }
    },
    TIMEOUT_MS,
  );

  it(
    'říční niva na brodu – přijatá krajina seedu 1 (premium: 2)',
    () => {
      const accepted = generateAcceptedLandscape(1, PREMIUM2, 'river-floodplain', brod);
      expect(`${accepted.seed}:${fullHash(accepted.landscape)}`).toBe(
        PREMIUM1_GOLDEN['river-floodplain@brod1'],
      );
    },
    TIMEOUT_MS,
  );

  it(
    'skalní meandr na brodu – přijatá krajina seedu 1 (premium: 2)',
    () => {
      const accepted = generateAcceptedLandscape(1, PREMIUM2, 'meander-spur', brod);
      expect(`${accepted.seed}:${fullHash(accepted.landscape)}`).toBe(
        PREMIUM1_GOLDEN['meander-spur@brod1'],
      );
    },
    TIMEOUT_MS,
  );

  it(
    'soutok dvou toků na výřezu rovně – přijatá krajina seedu 1 (premium: 2)',
    () => {
      const accepted = generateAcceptedLandscape(1, PREMIUM2, 'confluence', rovně);
      expect(`${accepted.seed}:${fullHash(accepted.landscape)}`).toBe(
        PREMIUM1_GOLDEN['confluence@rovně1'],
      );
    },
    TIMEOUT_MS,
  );

  it(
    'každý asset na suché mapě (pokus 7) – bez verze průchodu i s premium: 2',
    () => {
      for (const asset of PREMIUM_ASSETS) {
        const assets = [defaultAsset(asset)];
        const l = generateLandscapeAttempt(7, CURRENT_LAYER_VERSIONS, undefined, null, assets);
        expect(l.assets, asset).toEqual(assets);
        expect(fullHash(l), asset).toBe(ASSET1_GOLDEN[asset]);
        const l2 = generateLandscapeAttempt(7, PREMIUM2_DRY, undefined, null, assets);
        expect(fullHash(l2), asset).toBe(ASSET1_GOLDEN[asset]);
      }
    },
    TIMEOUT_MS,
  );
});

describe('niva a Skalní meandr na řece bez stezky, stezka jako asset', () => {
  // Martin 2. 12. 2026 na otázku „Můžou niva a meandr stát i na řece bez obchodní stezky?“: „Ano,
  // dejme u nich stezku jako jeden z assetů“ – brod zůstane vesničanům, stezka kostry ne.
  it(
    'na řece (rovně) projdou kontrolou typu s brodem, bez stezky a bez obchodu',
    () => {
      for (const type of ['river-floodplain', 'meander-spur'] as const) {
        for (const seed of [1, 4]) {
          const { landscape } = generateAcceptedLandscape(seed, PREMIUM2, type, rovně);
          expect(checkPremium(landscape), `${type} ${seed}`).toEqual({ ok: true });
          const kinds = premiumFeaturesOf(landscape)!.sites.map((s) => s.kind);
          expect(kinds).toContain('ford');
          expect(kinds).not.toContain('route');
          expect(landscape.assets?.some((a) => a.asset === 'trail') ?? false).toBe(false);
          expect(mapValue(landscape).trade).toBe(0);
        }
      }
    },
    TIMEOUT_MS,
  );

  it(
    'na brodu mají obchodní stezku s objížďkou jako první asset – bez vlastního prvku a hodnoty',
    () => {
      const withDetour: SkeletonSlice = { ...brod, trailDetourMaps: 60 };
      for (const type of ['river-floodplain', 'meander-spur'] as const) {
        const { landscape } = generateAcceptedLandscape(1, PREMIUM2, type, withDetour);
        expect(landscape.assets?.[0]).toEqual({ asset: 'trail', size: 60 });
        expect(premiumAssetSitesOf(landscape, 'trail')).toEqual([]);
        expect(premiumFeaturesOf(landscape)!.sites.map((s) => s.kind)).toContain('route');
        const value = mapValue(landscape);
        // výřez bez toku karavan (sídla uložená dřív): obchod jako dřív – průjezdy × objížďka
        // úseku (Úloha 4b plánu mostů – tok karavan má hodnotu `caravanDetourMaps`)
        expect(value.trade).toBeCloseTo(assetValue('trail', 60) * MERCHANTS.passesPerYear, 6);
        // obchod je v hodnotě mapy, asset ho nezapočte podruhé
        const without = { ...landscape, assets: landscape.assets!.slice(1) };
        expect(placedAssetsValue(landscape)).toBe(placedAssetsValue(without));
      }
      // průsmyk ani soutok stezku jako asset nemají
      expect(skeletonAssets('mountain-pass', { ...stezka, trailDetourMaps: 150 })).toEqual([]);
      expect(skeletonAssets('confluence', rovně)).toEqual([]);
    },
    TIMEOUT_MS,
  );

  it(
    'niva a meandr na řece – přijatá krajina seedu 1 (zlatý otisk)',
    () => {
      for (const type of ['river-floodplain', 'meander-spur'] as const) {
        const accepted = generateAcceptedLandscape(1, PREMIUM2, type, rovně);
        expect(`${accepted.seed}:${fullHash(accepted.landscape)}`, type).toBe(
          PREMIUM1_GOLDEN[`${type}@rovně1`],
        );
      }
    },
    TIMEOUT_MS,
  );
});

describe('typ a výřez si musí odpovídat', () => {
  it('průchod 2 má všechny typy kostry (soutok, brod, průsmyk)', () => {
    for (const type of Object.keys(SKELETON_PREMIUM_SLOTS) as PremiumType[]) {
      expect(hasPremiumPass(type, PREMIUM_LAYER_VERSION), type).toBe(true);
    }
    // řeka v ohybu (`bend`, jen při umístění nového sídla – `worldSeatSlot`) jen soutok
    expect(SKELETON_PREMIUM_SLOTS).toEqual({
      confluence: ['river', 'bend'],
      'mountain-pass': ['trail'],
      'river-floodplain': ['ford', 'river'],
      'meander-spur': ['ford', 'river'],
    });
  });

  it('typ kostry bez svého místa i průchod 1 na kostře → RangeError', () => {
    const cases: [PremiumType, LayerVersions, SkeletonSlice | null][] = [
      ['confluence', PREMIUM2_DRY, null],
      ['confluence', PREMIUM2, stezka],
      ['confluence', PREMIUM2, brod],
      ['mountain-pass', PREMIUM2, rovně],
      // Říční niva jen na brodu nebo řece a jen s premium: 2.
      ['river-floodplain', PREMIUM2, stezka],
      ['river-floodplain', PREMIUM2_DRY, null],
      ['river-floodplain', CURRENT_LAYER_VERSIONS, null],
      // Skalní meandr taky jen na brodu nebo řece a jen s premium: 2.
      ['meander-spur', PREMIUM2, stezka],
      ['meander-spur', PREMIUM2_DRY, null],
      ['meander-spur', CURRENT_LAYER_VERSIONS, null],
      ['mountain-pass', PREMIUM2_DRY, null],
      ['confluence', { ...PLAIN, premium: 1 }, rovně],
    ];
    for (const [type, versions, slice] of cases) {
      expect(() => generateLandscapeAttempt(1, versions, type, slice), type).toThrow(RangeError);
      expect(() => generateAcceptedLandscape(1, versions, type, slice), type).toThrow(RangeError);
    }
  });
});
