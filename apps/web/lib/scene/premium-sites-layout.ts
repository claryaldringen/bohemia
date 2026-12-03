import {
  OBSTACLE_SOURCES,
  ORE_FIELD_STONE_MEMBER,
  SURFACE_CODES,
  springsOf,
  tileCenterWorld,
  wetlandsOf,
  type Landscape,
  type PathLine,
  type PremiumAsset,
  type PremiumFeatures,
  type PremiumSite,
  type PremiumSiteKind,
  type PremiumType,
} from '@bohemia/game';
import type { DecorPlacement } from './decor-placement';
import type { ColoredGeometry, HeightFn } from './ore-site-layout';
import { pathRibbons, PATH_WORN_LAYER, type RibbonLayer } from './path-ribbon';
import { hash01 } from './smoke-schedule';
import { pondCenters, springRivulet, WETLAND_WATER } from './wetland-water';
import type { StreamCenterline } from './stream-geometry';
import {
  decalGrid,
  polygonBounds,
  softCoverage,
  smoothstep,
  type DecalGrid,
  type Point,
} from './village-layout';

// Prémiové krajiny ve scéně (premium-landscapes.md – Vzhled: „každý typ musí být vidět“): z prvků
// typu a assetů (`premiumFeaturesOf` – stejně na serveru i v prohlížeči; kreslí se podle druhu
// prvku, ne podle typu mapy) obtisky na terénu (náplavy, rudiště, hliniště, lom, žíla, stezka,
// zvěřní stezky), drobné stavby z prken a kůlů (kůly u brodu, klátové úly u brtí, kůl na mohyle
// v sedle), rezavé louže a ozdoby z modelů krajiny (mohyla v sedle, rákosí mokřadu). Jen vzhled,
// žádné překážky – čisté funkce bez Babylonu (testy), kreslí premium-sites.ts. Průměrná krajina
// bez assetů prvky nemá a nic z toho nevznikne – kreslí se jí jen mokřady a prameniště (konec
// souboru).

type Rgb = [number, number, number];

/**
 * Kam se podívat na prémiovou krajinu: bod hlavního prvku, přiblížení kamery (m) a natočení
 * kamery (Babylon alpha) – kamera stojí na straně vsi a dívá se od vsi k prvku (hřbet průsmyku
 * pak nezakryje sedlo); prvek u vsi natočení nemá (výchozí – k severu).
 */
export interface PremiumFocus {
  x: number;
  z: number;
  radiusM: number;
  alpha?: number;
}

/** Od jaké vzdálenosti od vsi se kamera k prvku natočí (m). */
const FOCUS_TURN_M = 150;

/** Zaměření na bod s natočením kamery od vsi. */
function focusAt(
  x: number,
  z: number,
  radiusM: number,
  village: { x: number; z: number },
): PremiumFocus {
  const d = Math.hypot(village.x - x, village.z - z);
  return d < FOCUS_TURN_M
    ? { x, z, radiusM }
    : { x, z, radiusM, alpha: Math.atan2(village.z - z, village.x - x) };
}

/** Hlavní prvek pro kameru: druh prvku (nejbližší ke vsi) a přiblížení, při kterém je celý vidět. */
interface FocusSpec {
  kind: PremiumSiteKind | 'bee-yard';
  radiusM: number;
}

/** Hlavní prvek typu pro kameru (vývojový náhled – tlačítka typů, snímky). */
const FOCUS: Record<PremiumType, FocusSpec> = {
  'mountain-pass': { kind: 'pass', radiusM: 520 },
  'river-floodplain': { kind: 'promontory', radiusM: 420 },
  'meander-spur': { kind: 'promontory', radiusM: 360 },
  confluence: { kind: 'confluence', radiusM: 300 },
};

/**
 * Hlavní prvek assetu – mapa jen s assety (vývojová stránka, parametr `assets`; odříznutý
 * nováček). Černozem prvek nemá.
 */
const ASSET_FOCUS: Partial<Record<PremiumAsset, FocusSpec>> = {
  gold: { kind: 'deposit', radiusM: 130 },
  'gold-placers': { kind: 'gold-placer', radiusM: 140 },
  'iron-ore': { kind: 'iron-ore', radiusM: 120 },
  clay: { kind: 'clay', radiusM: 120 },
  'bee-trees': { kind: 'bee-yard', radiusM: 110 },
  'hunting-ground': { kind: 'hunting-ground', radiusM: 280 },
  quarry: { kind: 'quarry', radiusM: 240 },
};

/** Střed místa pro vesnici ve světě (m). */
export function villageCenter(l: Landscape): { x: number; z: number } {
  const half = (l.size * l.cellSizeM) / 2;
  return {
    x: -half + (l.villageSite.x + 0.5) * l.cellSizeM,
    z: -half + (l.villageSite.y + 0.5) * l.cellSizeM,
  };
}

/** Kam se podívat na prémiovou krajinu – na prvek typu, bez typu na první asset; bez prvků null. */
export function premiumFocus(l: Landscape, features: PremiumFeatures | null): PremiumFocus | null {
  if (!features) return null;
  const first = l.assets?.find((a) => ASSET_FOCUS[a.asset])?.asset;
  const spec = features.type ? FOCUS[features.type] : first ? (ASSET_FOCUS[first] ?? null) : null;
  if (!spec) return null;
  const { kind, radiusM } = spec;
  const village = villageCenter(l);
  const siteKind = kind === 'bee-yard' ? 'bee-trees' : kind;
  let best: PremiumSite | null = null;
  for (const site of features.sites) {
    if (site.kind !== siteKind) continue;
    const d = Math.hypot(site.x - village.x, site.z - village.z);
    if (!best || d < Math.hypot(best.x - village.x, best.z - village.z)) best = site;
  }
  const site = best ?? features.sites[0];
  if (!site) return null;
  const yard = kind === 'bee-yard' ? beeYard(l, site, village) : null;
  return yard
    ? focusAt(yard.x, yard.z, radiusM, village)
    : focusAt(site.x, site.z, radiusM, village);
}

// ── Obtisky ──────────────────────────────────────────────────────────────────────────────────

/** Textura terénu z 0 A.D. (public/textures/terrain/), kterou obtisk nese. */
export type PremiumDecalTexture = 'gravel' | 'sand' | 'mud' | 'shore' | 'grass-dirt';

/** Obtisk prvku: síť s krytím, textura a barva (násobí texturu). */
export interface PremiumDecal {
  name: string;
  texture: PremiumDecalTexture;
  color: Rgb;
  grid: DecalGrid;
}

/** Krok sítě obtisku (m) – položí se na terén bod po bodu. */
const DECAL_STEP_M = 1.25;

/**
 * Barvy obtisků (násobí texturu): zlatonosný náplav – teplý světlý štěrk s pískem; bahenní ruda –
 * rezavé bahno; jemná hlína – šedookrový jíl; suť lomu –
 * bledý vápenec; drť pod zlatými výchozy – teplý světlý štěrk; prameniště – mokrá stružka.
 */
const COLORS = {
  placer: [1.25, 1.08, 0.62],
  ore: [1.22, 0.8, 0.56],
  clay: [0.98, 0.9, 0.78],
  scree: [1.22, 1.18, 1.1],
  goldScree: [1.2, 1.1, 0.84],
  wallow: [0.78, 0.7, 0.6],
  rivulet: [0.6, 0.66, 0.56],
  yard: [0.9, 0.84, 0.72],
  worn: [0.92, 0.84, 0.7],
  earth: [0.9, 0.74, 0.58],
} as const satisfies Record<string, Rgb>;

/** Hladký hodnotový šum 0–1 (skvrny obtisku – okraj a krytí nejsou jednolité). */
function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash01(ix, iz, seed);
  const b = hash01(ix + 1, iz, seed);
  const c = hash01(ix, iz + 1, seed);
  const d = hash01(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Skvrnité krytí 0–1: dvě oktávy šumu s velikostí skvrn ≈ `sizeM`, nejméně `floor`. */
function blotch(x: number, z: number, sizeM: number, seed: number, floor: number): number {
  const n =
    0.65 * valueNoise(x / sizeM, z / sizeM, seed) +
    0.35 * valueNoise(x / (sizeM * 0.4) + 7.1, z / (sizeM * 0.4) - 3.3, seed + 1);
  return floor + (1 - floor) * smoothstep(0.25, 0.7, n);
}

/** Obrys prvku jako body scény. */
function outlineOf(site: PremiumSite): Point[] {
  return (site.outline ?? []).map(([x, z]) => [x, z] as Point);
}

/** Obtisk plochy obrysu se skvrnami a měkkým okrajem. */
function outlineDecal(
  polygon: readonly Point[],
  softM: number,
  sizeM: number,
  seed: number,
  floor: number,
): DecalGrid {
  const inside = softCoverage(polygon, softM);
  const bounds = polygonBounds(polygon);
  const margin = softM;
  return decalGrid(
    {
      minX: bounds.minX - margin,
      maxX: bounds.maxX + margin,
      minZ: bounds.minZ - margin,
      maxZ: bounds.maxZ + margin,
    },
    DECAL_STEP_M,
    (x, z) => inside(x, z) * blotch(x, z, sizeM, seed, floor),
  );
}

/** Obtisk kruhu s nepravidelným okrajem (poloměr kolísá o `ragged`). */
function discDecal(
  x0: number,
  z0: number,
  radiusM: number,
  softM: number,
  seed: number,
  floor: number,
  ragged = 0.25,
): DecalGrid {
  const reach = radiusM * (1 + ragged) + softM;
  return decalGrid(
    { minX: x0 - reach, maxX: x0 + reach, minZ: z0 - reach, maxZ: z0 + reach },
    DECAL_STEP_M,
    (x, z) => {
      const angle = Math.atan2(z - z0, x - x0);
      const r =
        radiusM *
        (1 +
          ragged * (valueNoise(Math.cos(angle) * 1.6 + 5, Math.sin(angle) * 1.6 + 5, seed) - 0.5));
      const d = Math.hypot(x - x0, z - z0);
      return (1 - smoothstep(r - softM, r + softM * 0.5, d)) * blotch(x, z, 4, seed, floor);
    },
  );
}

/** Pás podél čáry (stružka) – průřez s měkkým okrajem. */
const RIVULET_LAYER: RibbonLayer = {
  width: { weak: 3.2, strong: 3.2 },
  softM: 1.1,
  alpha: () => 0.85,
  widthFactor: 1,
  wobble: 0.3,
};
/**
 * Stezka prvku (obchodní stezka přes brod a sedlo – kostra světa): vyšlapaná stezka jako pevná
 * vyšlapaná cesta vsi (path-ribbon.ts – ROAD_WORN_LAYER / ROAD_EARTH_LAYER), jen o kus užší –
 * ves ji s účinky typu dostane jako svou cestu – obtisk pak leží pod pásem cesty vsi.
 */
const ROUTE_WORN_LAYER: RibbonLayer = {
  width: { weak: 1.6, strong: 1.6 },
  softM: 0.6,
  alpha: () => 0.85,
  widthFactor: 1,
};
const ROUTE_EARTH_LAYER: RibbonLayer = {
  width: { weak: 1.6, strong: 1.6 },
  softM: 0.35,
  alpha: () => 0.8,
  widthFactor: 0.5,
};

/** Čára prvku jako pěšina (síla 1, volné konce). */
function lineOf(points: readonly (readonly [number, number])[], strength = 1): PathLine {
  return {
    points: points.map(([x, z]) => ({ x, z })),
    strength: points.map(() => strength),
    years: points.map(() => 0),
    openStart: true,
    openEnd: true,
  };
}

/** Obtisky prvků prémiové krajiny. `waters` – voda krajiny (potok i řeka). */
export function premiumDecals(
  l: Landscape,
  features: PremiumFeatures | null,
  waters: StreamCenterline,
): PremiumDecal[] {
  if (!features) return [];
  const out: PremiumDecal[] = [];
  const add = (
    name: string,
    texture: PremiumDecalTexture,
    color: Rgb,
    grid: DecalGrid | null,
  ): void => {
    if (grid && grid.indices.length > 0) out.push({ name, texture, color, grid });
  };
  const routes: PathLine[] = [];
  features.sites.forEach((site, k) => {
    const seed = 911 + k * 7;
    switch (site.kind) {
      case 'gold-placer':
        add(
          'premium-placer',
          'sand',
          COLORS.placer,
          outlineDecal(onBank(outlineOf(site), site, waters, PLACER_SCALE), 4, 4, seed, 0.7),
        );
        break;
      case 'iron-ore':
        // výchoz horní rudy na svahu (průsmyk): odkopaná rezavá hlína a drť, bez bahna
        if (site.outcrop) {
          add(
            'premium-ore-outcrop',
            'gravel',
            COLORS.ore,
            outlineDecal(outlineOf(site), 5, 7, seed, 0.5),
          );
        } else {
          add(
            'premium-ore-bog',
            'mud',
            COLORS.ore,
            outlineDecal(outlineOf(site), 5, 7, seed, 0.45),
          );
        }
        break;
      case 'clay':
        add(
          'premium-clay',
          'sand',
          COLORS.clay,
          outlineDecal(onBank(outlineOf(site), site, waters, 1), 4, 6, seed, 0.65),
        );
        break;
      case 'quarry':
        add(
          'premium-scree',
          'gravel',
          COLORS.scree,
          outlineDecal(outlineOf(site), 4, 6, seed, 0.4),
        );
        break;
      case 'deposit':
        // kamenitá drť pod shlukem zlatých výchozů – skvrny kolem obrysu shluku
        add(
          'premium-gold-scree',
          'gravel',
          COLORS.goldScree,
          outlineDecal(outlineOf(site), 6, 6, seed, 0.15),
        );
        break;
      case 'bee-trees': {
        const yard = beeYard(l, site, villageCenter(l));
        if (yard)
          add(
            'premium-bee-yard',
            'grass-dirt',
            COLORS.yard,
            discDecal(yard.x, yard.z, 2.6, 1.2, seed, 0.7),
          );
        break;
      }
      case 'route':
        if (site.line) routes.push(lineOf(site.line));
        break;
      case 'hunting-ground':
        add('premium-game-trails', 'grass-dirt', COLORS.worn, gameTrails(l, site));
        for (const w of wallows(site, waters)) {
          add(
            'premium-wallow',
            'mud',
            COLORS.wallow,
            discDecal(w.x, w.z, w.r, 1.2, seed + w.k, 0.75),
          );
        }
        break;
      default:
        break;
    }
  });
  if (routes.length > 0) {
    add('premium-route-worn', 'grass-dirt', COLORS.worn, maskedRibbon(routes, ROUTE_WORN_LAYER));
    add('premium-route-earth', 'mud', COLORS.earth, maskedRibbon(routes, ROUTE_EARTH_LAYER));
  }
  return out;
}

/** Náplav ve scéně o tolik větší než čočka prvku (z kamery je čočka 30 × 10 m malá). */
const PLACER_SCALE = 1.35;
/** Náplav a hliniště ve scéně nejméně tolik metrů od okraje vody (střed obrysu). */
const BANK_PATCH_M = 3;

/**
 * Obrys plochy u vody ve scéně: zvětšený `k`× kolem bodu prvku a posunutý od vody, až je střed
 * aspoň BANK_PATCH_M na břehu – čočka prvku sahá do vody po políčkách, vyhlazené koryto scény je
 * jinde a pod kalnou hladinou by plocha zmizela.
 */
function onBank(
  polygon: readonly Point[],
  center: { x: number; z: number },
  waters: StreamCenterline,
  k: number,
): Point[] {
  const at = awayFromWater(waters, center, BANK_PATCH_M);
  return polygon.map(([x, z]) => [at.x + (x - center.x) * k, at.z + (z - center.z) * k]);
}

/**
 * Kaliště zvěře (hojná zvěř, návrh Clauda): bahnité plochy na břehu mokřadu honitby po ≈ 90 m
 * podél `line` prvku, střídavě na obou stranách, 4–7 m od vody.
 */
export function wallows(
  site: PremiumSite,
  waters: StreamCenterline,
): { x: number; z: number; r: number; k: number }[] {
  const line = site.line ?? [];
  const out: { x: number; z: number; r: number; k: number }[] = [];
  let travelled = 0;
  let next = 30;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!;
    const [bx, bz] = line[i]!;
    const length = Math.hypot(bx - ax, bz - az);
    travelled += length;
    if (travelled < next || length < 1e-6) continue;
    next += 90;
    const k = out.length;
    const side = k % 2 === 0 ? 1 : -1;
    const nx = (-(bz - az) / length) * side;
    const nz = ((bx - ax) / length) * side;
    let d = 0;
    while (d < 40 && waters.nearest(bx + nx * d, bz + nz * d, 60).bankDistance < 4) d += 0.5;
    out.push({ x: bx + nx * (d + 1.5), z: bz + nz * (d + 1.5), r: 3 + hash01(k, 1, 91) * 2, k });
  }
  return out;
}

/** Bod posunutý od vody, až je aspoň `bankM` od jejího okraje (nejvýš o 25 m). */
export function awayFromWater(
  waters: StreamCenterline,
  site: { x: number; z: number },
  bankM: number,
): { x: number; z: number } {
  const [dx, dz] = towardWater(waters, site.x, site.z);
  let x = site.x;
  let z = site.z;
  for (let d = 0; d < 25; d += 0.5) {
    if (waters.nearest(x, z, 60).bankDistance >= bankM) break;
    x = site.x - dx * d;
    z = site.z - dz * d;
  }
  return { x, z };
}

/** Pás čar `lines` (path-ribbon.ts) s krytím násobeným `alphaAt`, bez plácků rozcestí. */
function maskedRibbon(
  lines: readonly PathLine[],
  layer: RibbonLayer,
  alphaAt: (x: number, z: number) => number = () => 1,
): DecalGrid {
  return pathRibbons(lines, layer, undefined, alphaAt, []);
}

/**
 * Zvěřní stezky honitby (hojná zvěř): z mokřadu u potoka (`line` prvku) do lesa honitby – slabě
 * prošlapané stopy po ≈ 70 m mokřadu, směrem od vody ke středu honitby, 35–60 m dlouhé.
 */
export function gameTrailLines(l: Landscape, site: PremiumSite): PathLine[] {
  if (!site.line || site.line.length < 2) return [];
  const outline = site.outline ?? [];
  let cx = site.x;
  let cz = site.z;
  if (outline.length > 0) {
    cx = outline.reduce((sum, p) => sum + p[0], 0) / outline.length;
    cz = outline.reduce((sum, p) => sum + p[1], 0) / outline.length;
  }
  const lines: PathLine[] = [];
  let travelled = 0;
  let next = 20;
  for (let i = 1; i < site.line.length; i++) {
    const [ax, az] = site.line[i - 1]!;
    const [bx, bz] = site.line[i]!;
    travelled += Math.hypot(bx - ax, bz - az);
    if (travelled < next) continue;
    next += 70;
    const k = lines.length;
    // od vody ke středu honitby, s odchylkou ±35°
    const base = Math.atan2(cz - bz, cx - bx) + (hash01(k, 3, 77) - 0.5) * 1.2;
    const length = 35 + hash01(k, 4, 77) * 25;
    const points: [number, number][] = [];
    for (let s = 0; s <= 8; s++) {
      const t = s / 8;
      const bend = Math.sin(t * Math.PI * 1.5 + k) * 0.25;
      const angle = base + bend;
      const prev = points[points.length - 1] ?? [bx, bz];
      points.push(
        s === 0
          ? [bx, bz]
          : [prev[0] + Math.cos(angle) * (length / 8), prev[1] + Math.sin(angle) * (length / 8)],
      );
    }
    if (points.every(([x, z]) => insideMap(l, x, z))) lines.push(lineOf(points, 0.7));
  }
  return lines;
}

function gameTrails(l: Landscape, site: PremiumSite): DecalGrid | null {
  const lines = gameTrailLines(l, site);
  return lines.length > 0 ? maskedRibbon(lines, PATH_WORN_LAYER) : null;
}

function insideMap(l: Landscape, x: number, z: number): boolean {
  const half = (l.size * l.cellSizeM) / 2 - l.cellSizeM;
  return Math.abs(x) < half && Math.abs(z) < half;
}

// ── Stavby z prken a kůlů, tůňky ──────────────────────────────────────────────────────────────

/** Dřevo (prkna, kůly, úly, člun) a voda tůněk – sítě s barvami vrcholů. */
export interface PremiumProps {
  wood: ColoredGeometry;
  pools: ColoredGeometry;
}

/** Barvy dřeva a vody (RGB 0–1). */
const WOOD = {
  post: [0.33, 0.25, 0.17],
  hive: [0.58, 0.47, 0.33],
  roof: [0.3, 0.23, 0.16],
  hole: [0.08, 0.06, 0.04],
  straw: [0.72, 0.62, 0.36],
} as const satisfies Record<string, Rgb>;
const POOL = {
  rust: { center: [0.3, 0.17, 0.07], edge: [0.4, 0.24, 0.12] },
} as const satisfies Record<string, { center: Rgb; edge: Rgb }>;

/** Dřevo a tůňky prvků; `height` – výška terénu ve scéně, `water` – hladina ve scéně (m). */
export function premiumProps(
  l: Landscape,
  features: PremiumFeatures | null,
  height: HeightFn,
  waters: StreamCenterline,
): PremiumProps {
  const wood: ColoredGeometry = { positions: [], colors: [], indices: [] };
  const pools: ColoredGeometry = { positions: [], colors: [], indices: [] };
  if (!features) return { wood, pools };
  const village = villageCenter(l);
  features.sites.forEach((site, k) => {
    switch (site.kind) {
      case 'ford':
        addFordPoles(wood, site, height, waters);
        break;
      case 'bee-trees': {
        const yard = beeYard(l, site, village);
        if (yard) {
          for (let h = 0; h < 3; h++) {
            const side = h - 1;
            addHive(
              wood,
              yard.x - yard.dz * side * 1.3,
              yard.z + yard.dx * side * 1.3,
              height,
              Math.atan2(yard.dz, yard.dx),
              k * 3 + h,
            );
          }
        }
        break;
      }
      case 'pass':
        addPole(wood, site.x, site.z, height(site.x, site.z), 3.2, 0.09, true);
        break;
      case 'hunting-ground':
        for (const w of wallows(site, waters)) {
          addPool(pools, w.x, w.z, w.r * 0.35, height, POOL.rust, k * 50 + w.k);
        }
        break;
      case 'iron-ore':
        if (site.outcrop) break; // výchoz na svahu – žádné bahenní kaluže (skalky – `premiumDecor`)
        for (let p = 0; p < 4; p++) {
          const a = hash01(k, p, 31) * Math.PI * 2;
          const r = 3 + hash01(k, p, 32) * 7;
          const x = site.x + Math.cos(a) * r * 1.6;
          const z = site.z + Math.sin(a) * r * 0.8;
          addPool(pools, x, z, 0.7 + hash01(k, p, 33) * 0.7, height, POOL.rust, k * 8 + p);
        }
        break;
      default:
        break;
    }
  });
  return { wood, pools };
}

/** Směr k vodě (jednotkový vektor) z bodu na břehu – proti nárůstu vzdálenosti od vody. */
function towardWater(waters: StreamCenterline, x: number, z: number): [number, number] {
  const e = 1.5;
  const d = (px: number, pz: number): number => waters.nearest(px, pz, 60).bankDistance;
  const gx = d(x + e, z) - d(x - e, z);
  const gz = d(x, z + e) - d(x, z - e);
  const g = Math.hypot(gx, gz);
  return g > 1e-6 && Number.isFinite(g) ? [-gx / g, -gz / g] : [1, 0];
}

/** Kůly u brodu: na obou březích dva kůly s otýpkou slámy (značka brodu). */
function addFordPoles(
  out: ColoredGeometry,
  site: PremiumSite,
  height: HeightFn,
  waters: StreamCenterline,
): void {
  const here = waters.nearest(site.x, site.z, 60);
  if (!Number.isFinite(here.distance)) return;
  const nx = -here.flowZ;
  const nz = here.flowX;
  for (const side of [-1, 1]) {
    let d = 0;
    while (
      d < 60 &&
      waters.nearest(site.x + nx * side * d, site.z + nz * side * d, 60).bankDistance < 1.5
    ) {
      d += 0.5;
    }
    for (const along of [-2.2, 2.2]) {
      const x = site.x + nx * side * d + here.flowX * along;
      const z = site.z + nz * side * d + here.flowZ * along;
      addPole(out, x, z, height(x, z), 2.6, 0.1, true);
    }
  }
}

/**
 * Místo pro úly u brtě (návrh Clauda – brtě stojí 30–90 m v lese, pod korunami by z kamery
 * nebyly vidět): okraj lesa nejblíž brti po směru ke vsi – včely létají z lesa na louky. Bod
 * 3 m za okrajem lesa a směr od brtě k louce; bez okraje do 200 m null.
 */
export function beeYard(
  l: Landscape,
  site: { x: number; z: number },
  village: { x: number; z: number },
): { x: number; z: number; dx: number; dz: number } | null {
  const toward = Math.hypot(village.x - site.x, village.z - site.z) || 1;
  const dx = (village.x - site.x) / toward;
  const dz = (village.z - site.z) / toward;
  for (let d = 0; d <= 200; d += 1.5) {
    const x = site.x + dx * d;
    const z = site.z + dz * d;
    if (surfaceCode(l, x, z) === SURFACE_CODES.forest) continue;
    if (surfaceCode(l, x, z) === SURFACE_CODES.water) return null;
    return { x: x + dx * 3, z: z + dz * 3, dx, dz };
  }
  return null;
}

function surfaceCode(l: Landscape, x: number, z: number): number {
  const half = (l.size * l.cellSizeM) / 2;
  const tx = Math.min(l.size - 1, Math.max(0, Math.floor((x + half) / l.cellSizeM)));
  const tz = Math.min(l.size - 1, Math.max(0, Math.floor((z + half) / l.cellSizeM)));
  return l.surface[tz * l.size + tx]!;
}

/** Klátový úl: špalek dutého kmene (≈ 1,3 m) s prkennou stříškou a česnem ve směru `facing`. */
function addHive(
  out: ColoredGeometry,
  x: number,
  z: number,
  height: HeightFn,
  facing: number,
  k: number,
): void {
  const ground = height(x, z);
  const h = 1.45 + hash01(k, 2, 41) * 0.3;
  addCylinder(out, x, ground - 0.1, z, 0.4, h + 0.1, 8, WOOD.hive, WOOD.hive);
  addBox(out, x, ground + h + 0.05, z, 1.15, 0.09, 1.15, facing, WOOD.roof);
  // česno – tmavý otvor na straně k louce
  const hx = x + Math.cos(facing) * 0.39;
  const hz = z + Math.sin(facing) * 0.39;
  addBox(out, hx, ground + h * 0.55, hz, 0.14, 0.22, 0.05, Math.PI / 2 - facing, WOOD.hole);
}

/** Kůl (válec) s otýpkou slámy navrchu (`bundle`). */
function addPole(
  out: ColoredGeometry,
  x: number,
  z: number,
  ground: number,
  heightM: number,
  radius: number,
  bundle: boolean,
): void {
  addCylinder(out, x, ground - 0.3, z, radius, heightM + 0.3, 6, WOOD.post, WOOD.post);
  if (bundle)
    addCylinder(out, x, ground + heightM - 0.55, z, radius * 2.6, 0.5, 6, WOOD.straw, WOOD.straw);
}

/** Svislý válec od `y` nahoru (víko nahoře). */
export function addCylinder(
  out: ColoredGeometry,
  x: number,
  y: number,
  z: number,
  radius: number,
  heightM: number,
  segments: number,
  side: Rgb | readonly number[],
  top: Rgb | readonly number[],
): void {
  const base = out.positions.length / 3;
  for (let s = 0; s < segments; s++) {
    const a = (s / segments) * Math.PI * 2;
    const cx = x + Math.cos(a) * radius;
    const cz = z + Math.sin(a) * radius;
    out.positions.push(cx, y, cz, cx, y + heightM, cz);
    out.colors.push(...side, ...side);
  }
  const center = out.positions.length / 3;
  out.positions.push(x, y + heightM, z);
  out.colors.push(...top);
  for (let s = 0; s < segments; s++) {
    const s1 = (s + 1) % segments;
    const a = base + s * 2;
    const b = base + s1 * 2;
    out.indices.push(a, b, a + 1, b, b + 1, a + 1);
    out.indices.push(center, a + 1, b + 1);
  }
}

/** Kvádr se středem (x, y, z), rozměry šířka (x) × výška × délka (z), otočený o `angle`. */
export function addBox(
  out: ColoredGeometry,
  x: number,
  y: number,
  z: number,
  width: number,
  heightM: number,
  length: number,
  angle: number,
  color: Rgb | readonly number[],
): void {
  const base = out.positions.length / 3;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  for (const [lx, ly, lz] of [
    [-1, -1, -1],
    [1, -1, -1],
    [1, -1, 1],
    [-1, -1, 1],
    [-1, 1, -1],
    [1, 1, -1],
    [1, 1, 1],
    [-1, 1, 1],
  ] as const) {
    const ox = (lx * width) / 2;
    const oz = (lz * length) / 2;
    out.positions.push(x + ox * c + oz * s, y + (ly * heightM) / 2, z - ox * s + oz * c);
    out.colors.push(...color);
  }
  for (const [a, b, cc, d] of [
    [0, 1, 2, 3],
    [4, 7, 6, 5],
    [0, 4, 5, 1],
    [1, 5, 6, 2],
    [2, 6, 7, 3],
    [3, 7, 4, 0],
  ] as const) {
    out.indices.push(base + a, base + b, base + cc, base + a, base + cc, base + d);
  }
}

/** Tůňka: kotouč vody těsně nad terénem (po vrcholech – i na mírném svahu), okraj nepravidelný. */
function addPool(
  out: ColoredGeometry,
  x: number,
  z: number,
  radius: number,
  height: HeightFn,
  colors: { center: Rgb | readonly number[]; edge: Rgb | readonly number[] },
  seed: number,
): void {
  const segments = 16;
  const base = out.positions.length / 3;
  const lift = 0.07;
  out.positions.push(x, height(x, z) + lift, z);
  out.colors.push(...colors.center);
  for (let s = 0; s < segments; s++) {
    const a = (s / segments) * Math.PI * 2;
    const r = radius * (0.85 + 0.3 * hash01(seed, s, 51));
    const px = x + Math.cos(a) * r;
    const pz = z + Math.sin(a) * r;
    out.positions.push(px, height(px, pz) + lift, pz);
    out.colors.push(...colors.edge);
  }
  for (let s = 0; s < segments; s++) {
    out.indices.push(base, base + 1 + ((s + 1) % segments), base + 1 + s);
  }
}

// ── Ozdoby z modelů krajiny ──────────────────────────────────────────────────────────────────

/**
 * Ozdoby prvků z modelů dekorací (bez id – nejsou překážky): mohyla z kamenů v sedle průsmyku,
 * rákosí a orobinec v mokřadu honitby, rezavé skalky výchozu rudy.
 */
export function premiumDecor(
  l: Landscape,
  features: PremiumFeatures | null,
  waters: StreamCenterline,
): DecorPlacement[] {
  if (!features) return [];
  const out: DecorPlacement[] = [];
  features.sites.forEach((site, k) => {
    if (site.kind === 'pass') addCairn(out, site.x, site.z, k);
    else if (site.kind === 'hunting-ground') addMarsh(out, l, site, waters, k);
  });
  const rocks: DecorPlacement[] = [];
  features.sites.forEach((site, k) => {
    if (site.kind === 'iron-ore' && site.outcrop) addOutcrop(rocks, site, k);
  });
  return [
    ...out.map((p) => ({ ...p, group: 'site' as const })),
    ...rocks.map((p) => ({ ...p, group: 'ore' as const })),
  ];
}

/** Mohyla v sedle: kameny na hromadě kolem kůlu (kůl – `premiumProps`). */
function addCairn(out: DecorPlacement[], x: number, z: number, k: number): void {
  out.push({ model: 'boulder', worldX: x + 0.9, worldZ: z - 0.4, rotationY: 1.1, scale: 1.1 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + hash01(k, i, 61);
    const r = 0.6 + hash01(k, i, 62) * 1.6;
    out.push({
      model: hash01(k, i, 63) < 0.5 ? 'stone-1' : 'stone-2',
      worldX: x + Math.cos(a) * r,
      worldZ: z + Math.sin(a) * r,
      rotationY: hash01(k, i, 64) * Math.PI * 2,
      scale: 0.8 + hash01(k, i, 65) * 0.6,
    });
  }
}

/**
 * Výchoz horní rudy: rezavé skalky a kameny rozptýlené po obrysu rudiště (skupina `ore` – rezavý
 * odstín skal), bez vody a rákosí.
 */
function addOutcrop(out: DecorPlacement[], site: PremiumSite, k: number): void {
  const outline = site.outline ?? [];
  const models = ['rock-moss-1', 'boulder', 'rock-boulder', 'stone-1', 'stone-2'] as const;
  for (let i = 0; i < 16; i++) {
    const a = hash01(k, i, 91) * Math.PI * 2;
    // blíž ke středu elipsy rudiště (obrys určuje poloosy); bez obrysu malý kruh
    let rx = 5;
    let rz = 3;
    if (outline.length > 0) {
      rx = Math.max(...outline.map((q) => Math.abs(q[0] - site.x)));
      rz = Math.max(...outline.map((q) => Math.abs(q[1] - site.z)));
    }
    const r = Math.sqrt(hash01(k, i, 92)) * 0.85;
    const big = i < 4;
    out.push({
      model: big ? models[1 + (i % 2)]! : models[3 + (i % 2)]!,
      worldX: site.x + Math.cos(a) * rx * r,
      worldZ: site.z + Math.sin(a) * rz * r,
      rotationY: hash01(k, i, 93) * Math.PI * 2,
      scale: big ? 0.7 + hash01(k, i, 94) * 0.5 : 0.9 + hash01(k, i, 95) * 0.7,
    });
  }
}

/**
 * Mokřad honitby: shluky rákosí a orobince na mokré louce podél potoka (4–18 m od vody) –
 * podél `line` prvku po 7 m na obou stranách.
 */
function addMarsh(
  out: DecorPlacement[],
  l: Landscape,
  site: PremiumSite,
  waters: StreamCenterline,
  k: number,
): void {
  const line = site.line ?? [];
  let n = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!;
    const [bx, bz] = line[i]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 1e-6) continue;
    const steps = Math.max(1, Math.round(length / 7));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const x0 = ax + (bx - ax) * t;
      const z0 = az + (bz - az) * t;
      const nx = -(bz - az) / length;
      const nz = (bx - ax) / length;
      for (const side of [-1, 1]) {
        n++;
        if (hash01(k, n, 81) > 0.55) continue;
        const half = Math.max(0, waters.nearest(x0, z0, 60).halfWidth);
        const off = half + 4 + hash01(k, n, 82) * 14;
        const cx = x0 + nx * side * off;
        const cz = z0 + nz * side * off;
        if (!insideMap(l, cx, cz) || isWaterTile(l, cx, cz)) continue;
        const count = 4 + Math.floor(hash01(k, n, 83) * 5);
        for (let r = 0; r < count; r++) {
          const a = hash01(n, r, 84) * Math.PI * 2;
          const d = Math.sqrt(hash01(n, r, 85)) * 2.2;
          const x = cx + Math.cos(a) * d;
          const z = cz + Math.sin(a) * d;
          if (waters.nearest(x, z, 60).bankDistance < 1) continue;
          out.push({
            model: hash01(n, r, 86) < 0.45 ? 'cattails' : 'reeds',
            worldX: x,
            worldZ: z,
            rotationY: hash01(n, r, 87) * Math.PI * 2,
            scale: 1 + hash01(n, r, 88) * 0.5,
          });
        }
      }
    }
  }
}

function isWaterTile(l: Landscape, x: number, z: number): boolean {
  const half = (l.size * l.cellSizeM) / 2;
  const tx = Math.floor((x + half) / l.cellSizeM);
  const tz = Math.floor((z + half) / l.cellSizeM);
  if (tx < 0 || tz < 0 || tx >= l.size || tz >= l.size) return true;
  return l.surface[tz * l.size + tx] === SURFACE_CODES.water;
}

// ── Tón skal ─────────────────────────────────────────────────────────────────────────────────

/**
 * Vlastní skupina dekorací prémiové krajiny: odstín skal nalezišť – zlaté výchozy ložiska a světlý
 * vápenec lomu –, nebo ozdoba prvku bez id (`site`).
 */
export type DecorGroup = 'ore' | 'limestone' | 'site';

/** 2^22 – místo na zdroj v id překážky (obstacleId v jádru). */
const SOURCE_SHIFT = 4_194_304;

/** Místo pro pořadí ve skupině v id překážky (obstacleId v jádru). */
const MEMBERS = 8;

/**
 * Odstín skály podle zdroje překážky (id) – jen prémiová naleziště, jinak null. Obyčejné kameny
 * na paseče ložiska zlata (`ORE_FIELD_STONE_MEMBER`) zůstanou bez odstínu.
 */
export function premiumRockTint(id: number | undefined): 'ore' | 'limestone' | null {
  if (id === undefined) return null;
  const source = Math.floor(id / SOURCE_SHIFT);
  if (source === OBSTACLE_SOURCES.oreRock) {
    return id % MEMBERS === ORE_FIELD_STONE_MEMBER ? null : 'ore';
  }
  if (source === OBSTACLE_SOURCES.quarryRock) return 'limestone';
  return null;
}

// ── Mokřady v nivě a prameniště ──────────────────────────────────────────────────────────────
// (landscape.md – Jezírka, mokřady a prameniště; data `wetlandsOf` / `springsOf` z jádra.) Kreslí
// se v každé krajině terénu 2, i bez prémiového typu: tůňky jako plochá hladina v prohlubni
// políčka, stružka prameniště k vodě, kolem tůněk bahnitý břeh
// a na mokré louce rákosí a orobinec jako v mokřadu honitby.

/** Bahnitý břeh kolem tůňky (obtisk) – poloměr a měkký okraj (m). */
const POND_SHORE = { radiusM: 12.5, softM: 4 } as const;
/** Rákosí na mokré louce: šance shluku na políčko, rostlin ve shluku, rozptyl (m). */
const WET_REEDS = { chance: 0.6, count: [3, 7], spreadM: 2.4, offsetM: 6 } as const;
/** Rákos na břehu tůňky: shluků na tůňku, rostlin ve shluku, vzdálenost od středu (× poloměr). */
const POND_REEDS = { clumps: 7, count: [2, 5], from: 1.0, to: 1.35, spreadM: 1.6 } as const;
/** Kameny u zdroje prameniště: počet, vzdálenost od středu tůňky (m). */
const SPRING_STONES = { count: 4, fromM: 5, toM: 9 } as const;

/** Obtisky mokřadů a pramenišť: bahnitý břeh kolem tůněk a stružky pramenišť. */
export function wetlandDecals(l: Landscape): PremiumDecal[] {
  const out: PremiumDecal[] = [];
  const shores = mergeGrids(
    pondCenters(l).map((c, k) =>
      discDecal(c.x, c.z, POND_SHORE.radiusM, POND_SHORE.softM, 1301 + k * 11, 0.6),
    ),
  );
  if (shores.indices.length > 0) {
    out.push({ name: 'wetland-shores', texture: 'mud', color: COLORS.wallow, grid: shores });
  }
  const lines = springsOf(l).map((s) => lineOf(springRivulet(l, s.rivulet)));
  if (lines.length > 0) {
    const grid = maskedRibbon(lines, RIVULET_LAYER);
    if (grid.indices.length > 0) {
      out.push({ name: 'wetland-rivulets', texture: 'shore', color: COLORS.rivulet, grid });
    }
  }
  return out;
}

/** Rákosí a orobinec na mokré louce mokřadů (bez id – nejsou překážky, skupina `site`). */
export function wetlandDecor(l: Landscape): DecorPlacement[] {
  const out: DecorPlacement[] = [];
  wetlandsOf(l).forEach((w, k) => {
    w.meadow.forEach((cell, n) => {
      if (hash01(k, n, 1311) > WET_REEDS.chance) return;
      const c = tileCenterWorld(l, cell.x, cell.y);
      const cx = c.x + (hash01(k, n, 1312) - 0.5) * 2 * WET_REEDS.offsetM;
      const cz = c.z + (hash01(k, n, 1313) - 0.5) * 2 * WET_REEDS.offsetM;
      const [min, max] = WET_REEDS.count;
      const count = min + Math.floor(hash01(k, n, 1314) * (max - min + 1));
      for (let r = 0; r < count; r++) {
        const a = hash01(n, r, 1315) * Math.PI * 2;
        const d = Math.sqrt(hash01(n, r, 1316)) * WET_REEDS.spreadM;
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d;
        if (!insideMap(l, x, z) || isWaterTile(l, x, z)) continue;
        out.push({
          model: hash01(n, r, 1317) < 0.45 ? 'cattails' : 'reeds',
          worldX: x,
          worldZ: z,
          rotationY: hash01(n, r, 1318) * Math.PI * 2,
          scale: 1 + hash01(n, r, 1319) * 0.5,
          group: 'site',
        });
      }
    });
  });
  // rákos a orobinec na břehu každé tůňky
  pondCenters(l).forEach((c, k) => {
    for (let n = 0; n < POND_REEDS.clumps; n++) {
      if (hash01(k, n, 1321) > 0.75) continue;
      const a = hash01(k, n, 1322) * Math.PI * 2;
      const d =
        WETLAND_WATER.radiusM *
        (POND_REEDS.from + (POND_REEDS.to - POND_REEDS.from) * hash01(k, n, 1323));
      const [min, max] = POND_REEDS.count;
      const count = min + Math.floor(hash01(k, n, 1324) * (max - min + 1));
      for (let r = 0; r < count; r++) {
        const b = hash01(n, r + k * 31, 1325) * Math.PI * 2;
        const e = Math.sqrt(hash01(n, r + k * 31, 1326)) * POND_REEDS.spreadM;
        const x = c.x + Math.cos(a) * d + Math.cos(b) * e;
        const z = c.z + Math.sin(a) * d + Math.sin(b) * e;
        if (!insideMap(l, x, z) || isWaterTile(l, x, z)) continue;
        out.push({
          model: hash01(n, r + k * 31, 1327) < 0.4 ? 'cattails' : 'reeds',
          worldX: x,
          worldZ: z,
          rotationY: hash01(n, r + k * 31, 1328) * Math.PI * 2,
          scale: 0.9 + hash01(n, r + k * 31, 1329) * 0.5,
          group: 'site',
        });
      }
    }
  });
  // pramen vyvěrá pod kameny: pár drobných kamenů kolem zdrojové tůňky
  springsOf(l).forEach((sp, k) => {
    const c = tileCenterWorld(l, sp.pool.x, sp.pool.y);
    for (let n = 0; n < SPRING_STONES.count; n++) {
      const a = hash01(k, n, 1331) * Math.PI * 2;
      const d =
        SPRING_STONES.fromM + (SPRING_STONES.toM - SPRING_STONES.fromM) * hash01(k, n, 1332);
      const x = c.x + Math.cos(a) * d;
      const z = c.z + Math.sin(a) * d;
      if (!insideMap(l, x, z) || isWaterTile(l, x, z)) continue;
      const pick = hash01(k, n, 1333);
      out.push({
        model: pick < 0.4 ? 'rock-moss-1' : pick < 0.75 ? 'boulder' : 'rock-boulder',
        worldX: x,
        worldZ: z,
        rotationY: hash01(k, n, 1334) * Math.PI * 2,
        scale: 0.35 + hash01(k, n, 1335) * 0.3,
        group: 'site',
      });
    }
  });
  return out;
}

/** Sítě obtisků v jedné (jeden mesh místo jednoho na tůňku). */
function mergeGrids(grids: readonly DecalGrid[]): DecalGrid {
  const vertices = grids.reduce((n, g) => n + g.alphas.length, 0);
  const positions = new Float32Array(vertices * 2);
  const alphas = new Float32Array(vertices);
  const indices = new Uint32Array(grids.reduce((n, g) => n + g.indices.length, 0));
  let v = 0;
  let k = 0;
  for (const g of grids) {
    positions.set(g.positions, v * 2);
    alphas.set(g.alphas, v);
    for (const i of g.indices) indices[k++] = i + v;
    v += g.alphas.length;
  }
  return { positions, alphas, indices };
}
