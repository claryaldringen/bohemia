import { detSin, length2, smoothstep } from './det-math';
import { premiumFeaturesOf } from './premium/generate';
import { axisWorld, QUARRY, quarryPlanOf, quarrySite } from './premium/deposits';
import type { PremiumSite, PremiumSiteKind } from './premium/types';
import { skeletonFeaturesOf } from './skeleton/features';
import {
  riverCenterlines,
  streamCenterline,
  streamStations,
  watersCenterline,
  type StreamCenterline,
} from './stream-geometry';
import { promontoriesOf, SURFACE_CODES, type Landscape, type Promontory } from './types';
import { wetMaskOf } from './wetlands';
import { heightAtWorld, tileOfWorldPoint } from './world';

// Skalní stěny (landscape.md – Tvary krajiny a drobné dekorace podle 0 A.D. – Skalní stěny).
// Herní výšky po políčkách se nemění: stěna je pás svahu, který scéna zostří skoro do svislé
// skály (render-surface.ts – `sharpenCliffWalls`), vrstva překážek na jeho hranu postaví skalní
// výchozy a pod něj suť (obstacles/cliff-rocks.ts). Hledá se v hotové krajině s přesností
// prohlížeče – server i prohlížeč, proto jen deterministická matematika (det-math.ts).

/** Čísla skalních stěn (návrh Clauda, landscape.md – Skalní stěny). */
export const CLIFF_WALLS = {
  /** Krok bodů stěny podél toku i podél obrysu ostrožny a lomu (m). */
  stepM: 7.5,
  /**
   * Stěna v údolí toku: pás svahu `bandM` široký, který začíná `searchM` od okraje vody (za
   * hlinitým nárazovým břehem až `afterBankM`), převýšení pásu aspoň `minRiseM` (průměrný sklon
   * ≈ 5 % – krajina je mírná, landscape.md – Skalní stěny); stěna `lengthM` dlouhá, delší úsek
   * se dělí s mezerou `gapM`. U skalního břehu (výška stěny u potoka nad `maxBankM`) stěna není.
   */
  valley: {
    bandM: 90,
    searchM: [3, 90],
    afterBankM: 20,
    minRiseM: 4.5,
    smooth: 2,
    lengthM: [45, 150],
    gapM: 30,
    maxBankM: 2.5,
  },

  /**
   * Čelo ostrožny: oblouk obrysu kolem čela (m), pás svahu pod hranou plochy, nejmenší převýšení
   * a dolní konec pásu aspoň `waterM` od okraje vody (pás nezasáhne koryto). Stěnu tu nezastaví
   * prvek typu, který je celou oblastí (`ignoreSites` – honitba je les, stěna v něm smí být);
   * brod, stezka a bodové prvky oblouk jen zkrátí.
   */
  promontory: {
    arcM: 150,
    bandM: 60,
    searchM: [-60, 0],
    minRiseM: 3,
    waterM: 3,
    ignoreSites: ['hunting-ground'],
  },
  /**
   * Masiv skalní ostrožny v meandru (`ROCK_BY_RIVER`): celý obvod plochy kromě strany šíje (bod
   * obrysu víc než `backShare` nejdelší poloosy za středem k šíji), pás svahu pod hranou plochy
   * s převýšením aspoň `minRiseM` jen na strmém svahu (úsek `steep.windowM` stoupá aspoň
   * `steep.minSlope` m na m – zalesněný svah masivu ≈ 0,35, skalní úsek ≈ 0,8), takže skála je jen na skalních úsecích
   * masivu a mezi nimi les. Stěna `lengthM` dlouhá,
   * delší úsek se dělí s mezerou `valley.gapM` (čela přerušovaná). Stěny údolí toku pod plochou
   * (horní konec pásu do `topGapM` od obrysu) odpadnou – svah masivu má stěny jen odsud.
   */
  massif: {
    bandM: 75,
    searchM: [-75, 0],
    minRiseM: 12,
    steep: { windowM: 15, minSlope: 0.6 },
    lengthM: [45, 150],
    waterM: 3,
    backShare: 0.25,
    topGapM: 45,
    ignoreSites: ['hunting-ground'],
  },
  /**
   * Lom: pás pod hranou stěny lomu (od hrany ke vsi); honitbu nechá být jako čelo ostrožny.
   * Paseka lomu (`clearing`): bez stromů a keřů pruh `topM` za hranou čela a `frontM` před úpatím
   * čela (suť a plocha lomu); okraj paseky se vlní o ± `waveM` (pruh za hranou tedy 9–15 m).
   */
  quarry: {
    bandM: 45,
    searchM: [-45, 0],
    minRiseM: 3,
    ignoreSites: ['hunting-ground'],
    clearing: { topM: 12, frontM: 20, waveM: 3 },
  },
  /**
   * Zostřený profil pásu (podíl převýšení): plošina nad stěnou klesne o `plateau`, suťový svah
   * pod ní o `apron`, zbytek je čelo, nejvýš však `maxFaceM` metrů – nad stropem připadne zbytek
   * převýšení plošině a suti v poměru `plateau` : `apron` (hluboké údolí řeky). Šířka čela
   * `faceShare` × výška čela v mezích `faceM` (m).
   */
  profile: { plateau: 0.05, apron: 0.12, maxFaceM: 40, faceShare: 0.35, faceM: [3, 12] },
  /**
   * Vysoká stěna (hluboké údolí – skalní meandr, Martin 30. 11. 2026: „Skalní
   * stěny vypadají fakt divně“; návrh Clauda): pás s převýšením nad `riseM` (čelo by bylo nad
   * 15 m) je stěnou jen na strmém svahu – nejstrmější úsek `windowM` stoupá aspoň `minSlope`
   * (m na m, ≈ 39°); mírnější svah hlubokého údolí je les, ne řada skalních desek. Čelo vezme
   * většinu převýšení (`profile.maxFaceM`), souvislý úsek se nedělí do `lengthM[1]`, kratší než
   * `lengthM[0]` odpadne (vysoké úzké čelo by stálo jako sloup) a konce doznívají
   * o `endFadeShare` m na každý metr čela nad 15 m déle. Mírná krajina (převýšení do 18 m) se nemění.
   */
  tall: { riseM: 18, windowM: 30, minSlope: 0.8, lengthM: [100, 600], endFadeShare: 1.5 },
  /** Sousední body stěny nejvýš tolik kroků od sebe – jinak stěna končí (pás přeskočil). */
  jumpSteps: 2,
  /** Konce stěny dozní na tolika metrech (vysoká stěna déle – `tall.endFadeShare`). */
  endFadeM: 15,
  /** Odstupy (m): místo pro vesnici, brody (u čela ostrožny menší), stezka kostry, prvky typů. */
  siteM: 150,
  fordM: 60,
  promontoryFordM: 30,
  routeM: 30,
  featureM: 30,
  /**
   * Terasa říční nivy: odstup stěny od obrysu plošiny (m) – celý mírný svah terasy a šíje až do
   * nivy (`GENTLE_PROMONTORIES`).
   */
  terraceM: 90,
  /** Stěna nejméně tolik políček od okraje mapy. */
  edgeCells: 2,
} as const;

export type CliffWallKind = 'valley' | 'promontory' | 'quarry';

/** Bod osy stěny: střed pásu svahu, směr dolů (jednotkový), poloviční šířka pásu a převýšení. */
export interface CliffWallPoint {
  readonly x: number;
  readonly z: number;
  readonly nx: number;
  readonly nz: number;
  /** Poloviční šířka pásu svahu (m). */
  readonly halfBandM: number;
  /** Převýšení pásu (m, herní výšky). */
  readonly riseM: number;
  /**
   * Stálé číslo bodu v krajině (id skal vrstvy překážek): stanice toku a strana, bod obrysu
   * ostrožny, bod lomu – nezávisí na tom, které jiné stěny odpadly.
   */
  readonly key: number;
}

/** Rozsahy `CliffWallPoint.key`: stanice toků, pak ostrožny, lom a masiv ostrožny v meandru. */
const KEY = {
  course: 20_000,
  promontories: 60_000,
  promontory: 64,
  quarry: 61_000,
  massif: 62_000,
} as const;

export interface CliffWall {
  readonly kind: CliffWallKind;
  readonly points: readonly CliffWallPoint[];
  /** Výška čela (m) – průměr podél stěny. */
  readonly heightM: number;
  /** Délka osy stěny (m). */
  readonly lengthM: number;
}

/** Výška čela stěny (m) z převýšení pásu – podíl převýšení, nejvýš `profile.maxFaceM`. */
export function cliffFaceHeight(riseM: number): number {
  const P = CLIFF_WALLS.profile;
  return Math.min(P.maxFaceM, (1 - P.plateau - P.apron) * riseM);
}

/** Poloviční šířka čela (m) – vodorovně, kolmo na stěnu. */
export function cliffFaceHalfM(riseM: number): number {
  const P = CLIFF_WALLS.profile;
  const face = Math.min(P.faceM[1], Math.max(P.faceM[0], P.faceShare * cliffFaceHeight(riseM)));
  return face / 2;
}

/**
 * Zostřený profil pásu: podíl převýšení, o který terén klesl od horního konce pásu (u = −1) po
 * `u` (dolní konec u = +1). `f` = poloviční šířka čela / poloviční šířka pásu, `riseM` =
 * převýšení pásu. Plošina mírně, čelo skoro svisle (podíl `cliffFaceHeight` / převýšení), suťový
 * svah pod ním vyduté.
 */
export function cliffDescent(u: number, f: number, riseM: number): number {
  const P = CLIFF_WALLS.profile;
  const face = riseM > 0 ? cliffFaceHeight(riseM) / riseM : 1 - P.plateau - P.apron;
  // nad stropem čela dostanou plošina a suť zbytek převýšení v původním poměru
  const plateau = ((1 - face) * P.plateau) / (P.plateau + P.apron);
  const apron = 1 - face - plateau;
  if (u <= -f) return (plateau * (u + 1)) / (1 - f);
  if (u < f) return plateau + face * smoothstep(-f, f, u);
  const v = Math.min(1, (u - f) / (1 - f));
  return 1 - apron * (1 - v) * (1 - v);
}

const cache = new WeakMap<Landscape, readonly CliffWall[]>();

/**
 * Skalní stěny krajiny (terén 2 – jen krajiny s osou potoka nebo řeky ve verzi s výškami stěn,
 * nebo s ostrožnou či lomem; ostatní nemají žádné). Čistá funkce krajiny, mezipaměť podle
 * objektu krajiny.
 */
export function cliffWallsOf(l: Landscape): readonly CliffWall[] {
  const cached = cache.get(l);
  if (cached) return cached;
  const walls = hasCliffs(l) ? findWalls(l) : [];
  cache.set(l, walls);
  return walls;
}

/**
 * Stěny mají jen krajiny terénu 2 – poznají se podle výšek stěn u toku (`bankLeft`), ostrožny
 * nebo lomu. Terén 1 (sídla do 20. 10. 2026) skály nemá a vrstva překážek 1 se nemění.
 */
function hasCliffs(l: Landscape): boolean {
  return (
    l.stream.some((p) => p.bankLeft !== undefined) ||
    (l.rivers?.length ?? 0) > 0 ||
    (l.river?.some((p) => p.bankLeft !== undefined) ?? false) ||
    promontoriesOf(l).length > 0 ||
    quarryPlanOf(l) !== null
  );
}

interface Rules {
  readonly l: Landscape;
  readonly waters: StreamCenterline;
  readonly fords: readonly { x: number; z: number }[];
  readonly routes: readonly (readonly { x: number; z: number }[])[];
  readonly sites: readonly PremiumSite[];
  /** Obrysy teras říční nivy (svět, uzavřené) – k vodě mírný svah, stěna u nich není. */
  readonly terraces: readonly (readonly { x: number; z: number }[])[];
  /** Obrysy masivů (`ROCK_BY_RIVER`) rozšířené o `massif.topGapM` – stěny údolí pod nimi ne. */
  readonly massifs: readonly (readonly { x: number; z: number }[])[];
  readonly wet: Uint8Array;
  readonly village: { x: number; z: number };
}

/**
 * Terasa říční nivy (`floodplain-terrace`, premium-landscapes.md – Říční niva) má k vodě mírný
 * svah: stěnu nedostane na čele ani v údolí podél svého okraje.
 */
const GENTLE_PROMONTORIES: readonly Promontory['kind'][] = ['floodplain-terrace'];

/**
 * Skalní ostrožna v meandru (premium-landscapes.md – Skalní meandr, Martin
 * 1. 12. 2026: „Ta rovná skalní stěna v českých podmínkách vypadá divně.“): skála jen tam, kde je
 * svah masivu strmý (`massifWalls`, `CLIFF_WALLS.tall`), ne souvislé čelo kolem dokola.
 */
const ROCK_BY_RIVER: readonly Promontory['kind'][] = ['meander-spur'];

/**
 * Masiv ostrožny (skála jen kde je svah strmý – `massifWalls`): skalní meandr a soutok na kostře
 * (premium-landscapes.md – Soutok dvou toků, ostrožna jako masiv Skalního meandru); soutok
 * průchodu 1 (mapa bez kostry) má dál souvislé čelo.
 */
function isMassif(p: Promontory, skeleton: boolean): boolean {
  return ROCK_BY_RIVER.includes(p.kind) || (skeleton && p.kind === 'confluence');
}

/** Prvky typů, které stěnu neomezují: voda řeky (pás končí na souši), ostrožna a lom (mají vlastní). */
const OWN_SITES: readonly PremiumSiteKind[] = ['river', 'quarry', 'promontory'];

function findWalls(l: Landscape): CliffWall[] {
  const half = (l.size * l.cellSizeM) / 2;
  const skeleton = skeletonFeaturesOf(l);
  const route = skeleton?.route ?? null;
  const courses = [streamCenterline(l), ...riverCenterlines(l)].filter((c) => c.points.length > 1);
  const fords: { x: number; z: number }[] = (route?.fords ?? []).map(([x, z]) => ({ x, z }));
  for (const c of courses) for (const p of c.points) if (p.shallow > 0) fords.push(p);
  const rules: Rules = {
    l,
    waters: watersCenterline(l),
    fords,
    routes: (route?.legs ?? []).map((leg) => leg.map(([x, z]) => ({ x, z }))),
    sites: (premiumFeaturesOf(l)?.sites ?? []).filter((s) => !OWN_SITES.includes(s.kind)),
    terraces: promontoriesOf(l)
      .filter((p) => GENTLE_PROMONTORIES.includes(p.kind))
      .map((p) => {
        const ring = p.outline.map((q) => ({
          x: -half + (q.x + 0.5) * l.cellSizeM,
          z: -half + (q.y + 0.5) * l.cellSizeM,
        }));
        return [...ring, ring[0]!];
      }),
    massifs: promontoriesOf(l)
      .filter((p) => isMassif(p, skeleton !== null))
      .map((p) => {
        const c = {
          x: -half + (p.center.x + 0.5) * l.cellSizeM,
          z: -half + (p.center.y + 0.5) * l.cellSizeM,
        };
        const ring = p.outline.map((q) => {
          const x = -half + (q.x + 0.5) * l.cellSizeM;
          const z = -half + (q.y + 0.5) * l.cellSizeM;
          const d = length2(x - c.x, z - c.z);
          const k = d > 0 ? (d + CLIFF_WALLS.massif.topGapM) / d : 1;
          return { x: c.x + (x - c.x) * k, z: c.z + (z - c.z) * k };
        });
        return [...ring, ring[0]!];
      }),
    wet: wetMaskOf(l),
    village: {
      x: -half + (l.villageSite.x + 0.5) * l.cellSizeM,
      z: -half + (l.villageSite.y + 0.5) * l.cellSizeM,
    },
  };
  const walls: CliffWall[] = [];
  courses.forEach((course, c) => walls.push(...valleyWalls(rules, course, c * KEY.course)));
  promontoriesOf(l).forEach((p, k) => {
    if (GENTLE_PROMONTORIES.includes(p.kind)) return;
    if (isMassif(p, skeleton !== null)) {
      walls.push(...massifWalls(rules, p));
      return;
    }
    const wall = promontoryWall(rules, p, KEY.promontories + k * KEY.promontory);
    if (wall) walls.push(wall);
  });
  const quarry = quarryWall(rules);
  if (quarry) walls.push(quarry);
  return walls;
}

/**
 * Převýšení pásu [s, s + width] na přímce; null, když pás (konce a body po `stepM`) sahá mimo
 * mapu nebo do vody – pás nepřekročí koryto ani tůňku.
 */
function riseAlong(
  r: Rules,
  ox: number,
  oz: number,
  ux: number,
  uz: number,
  s: number,
  width: number,
): number | null {
  const fx = ox + ux * s;
  const fz = oz + uz * s;
  const tx = fx + ux * width;
  const tz = fz + uz * width;
  if (!onLand(r.l, fx, fz) || !onLand(r.l, tx, tz)) return null;
  for (let d = CLIFF_WALLS.stepM; d < width; d += CLIFF_WALLS.stepM) {
    if (!onLand(r.l, fx + ux * d, fz + uz * d)) return null;
  }
  return heightAtWorld(r.l, tx, tz) - heightAtWorld(r.l, fx, fz);
}

/** Bod v mapě (dál než `edgeCells` od okraje) a na souši. */
function onLand(l: Landscape, x: number, z: number): boolean {
  const tile = tileOfWorldPoint(l, x, z);
  if (!tile) return false;
  const e = CLIFF_WALLS.edgeCells;
  if (tile.x < e || tile.y < e || tile.x >= l.size - e || tile.y >= l.size - e) return false;
  return l.surface[tile.y * l.size + tile.x] !== SURFACE_CODES.water;
}

/**
 * Smí tu stěna být? Pás (oba konce a střed) dál než `siteM` od místa pro vesnici, mimo brody
 * (`fordM`), stezku kostry, prvky prémiových typů (kromě `ignoreSites`), terasy nivy (uvnitř
 * a `terraceM` kolem), mokřady a stružky pramenišť.
 */
function allowed(r: Rules, pts: readonly { x: number; z: number }[], rule: BandRule): boolean {
  const C = CLIFF_WALLS;
  for (const p of pts) {
    if (length2(p.x - r.village.x, p.z - r.village.z) < C.siteM) return false;
    for (const f of r.fords) if (length2(p.x - f.x, p.z - f.z) < rule.fordM) return false;
    for (const leg of r.routes) if (nearLine(leg, p, C.routeM)) return false;
    for (const site of r.sites) {
      if (rule.ignoreSites?.includes(site.kind)) continue;
      if (nearSite(site, p, C.featureM)) return false;
    }
    for (const t of r.terraces) {
      if (insidePolygon(t, p) || nearLine(t, p, C.terraceM)) return false;
    }
    const tile = tileOfWorldPoint(r.l, p.x, p.z);
    if (!tile) return false;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = tile.x + dx;
        const y = tile.y + dy;
        if (x < 0 || y < 0 || x >= r.l.size || y >= r.l.size) continue;
        if (r.wet[y * r.l.size + x]) return false;
      }
    }
  }
  return true;
}

function nearLine(
  line: readonly { x: number; z: number }[],
  p: { x: number; z: number },
  d: number,
): boolean {
  for (let k = 0; k + 1 < line.length; k++) {
    if (segmentDistance(p, line[k]!, line[k + 1]!) < d) return true;
  }
  return line.length === 1 && length2(p.x - line[0]!.x, p.z - line[0]!.z) < d;
}

function nearSite(site: PremiumSite, p: { x: number; z: number }, d: number): boolean {
  if (length2(p.x - site.x, p.z - site.z) < d) return true;
  const pts = (site.outline ?? site.line ?? []).map(([x, z]) => ({ x, z }));
  if (site.outline && insidePolygon(pts, p)) return true;
  const closed = site.outline ? [...pts, pts[0]!] : pts;
  return closed.length > 1 && nearLine(closed, p, d);
}

function segmentDistance(
  p: { x: number; z: number },
  a: { x: number; z: number },
  b: { x: number; z: number },
): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = dx * dx + dz * dz;
  const t = len > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len)) : 0;
  return length2(p.x - a.x - dx * t, p.z - a.z - dz * t);
}

function insidePolygon(
  poly: readonly { x: number; z: number }[],
  p: { x: number; z: number },
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** Bod stěny ze středu pásu – dolní konec `foot` na přímce (o, u), směr dolů −u. */
function bandPoint(
  key: number,
  ox: number,
  oz: number,
  ux: number,
  uz: number,
  foot: number,
  width: number,
  rise: number,
): CliffWallPoint {
  const c = foot + width / 2;
  return {
    x: ox + ux * c,
    z: oz + uz * c,
    nx: -ux,
    nz: -uz,
    halfBandM: width / 2,
    riseM: rise,
    key,
  };
}

/** Konce a střed pásu bodu stěny. */
function bandEnds(p: CliffWallPoint): { x: number; z: number }[] {
  const b = p.halfBandM;
  return [
    { x: p.x - p.nx * b, z: p.z - p.nz * b },
    { x: p.x, z: p.z },
    { x: p.x + p.nx * b, z: p.z + p.nz * b },
  ];
}

/** Počátek přímky napříč stěnou (okraj vody, hrana plochy, hrana lomu) a směr do kopce. */
interface Probe {
  readonly ox: number;
  readonly oz: number;
  readonly ux: number;
  readonly uz: number;
  /** Meze dolního konce pásu (m od počátku). */
  readonly search: readonly [number, number];
  /** `CliffWallPoint.key` bodu na této přímce. */
  readonly key: number;
  /** Další podmínka celého pásu (např. pás patří k této části toku). */
  readonly fits?: (point: CliffWallPoint) => boolean;
}

interface BandRule {
  readonly bandM: number;
  readonly minRiseM: number;
  readonly fordM: number;
  /** Dolní konec pásu aspoň tolik metrů od okraje vody (údolí to má dané počátkem přímky). */
  readonly waterM?: number;
  /** Prvky typů, které stěnu tady neomezují. */
  readonly ignoreSites?: readonly PremiumSiteKind[];
  /**
   * Dolní konec pásu sousedních přímek se liší nejvýš o krok (`continuousPoints`) – na zakřiveném
   * obrysu ostrožny pás jinak přeskakuje a stěna se rozpadne na kousky.
   */
  readonly continuous?: boolean;
  /** Vysoký pás (`CLIFF_WALLS.tall`) jen na strmém svahu – údolí toku. */
  readonly steepTall?: boolean;
  /** Každý pás jen na strmém svahu – úsek `windowM` stoupá aspoň `minSlope` (masiv ostrožny). */
  readonly steep?: { readonly windowM: number; readonly minSlope: number };
}

/**
 * Strmý pás (`CLIFF_WALLS.tall`): některý úsek `windowM` dlouhý (krok `stepM`) stoupá aspoň
 * `minSlope` – skalní stěna hlubokého údolí, ne mírný zalesněný svah.
 */
function steepBand(
  r: Rules,
  p: Probe,
  foot: number,
  width: number,
  T: { readonly windowM: number; readonly minSlope: number } = CLIFF_WALLS.tall,
): boolean {
  const step = CLIFF_WALLS.stepM;
  const heights: number[] = [];
  for (let d = 0; d <= width + 1e-9; d += step) {
    heights.push(heightAtWorld(r.l, p.ox + p.ux * (foot + d), p.oz + p.uz * (foot + d)));
  }
  const span = Math.round(T.windowM / step);
  for (let k = 0; k + span < heights.length; k++) {
    if (heights[k + span]! - heights[k]! >= T.minSlope * span * step) return true;
  }
  return false;
}

/**
 * Body stěny podél řady přímek: na každé pás svahu, jehož dolní konec (v mezích přímky, krok
 * `stepM`) má největší součet převýšení i se sousedy (± `valley.smooth` přímek – stěna se podél
 * toku nekroutí), převýšení aspoň `minRiseM` a pás smí stát (`allowed`). Null = stěna tu není.
 * Souvislé pravidlo (`BandRule.continuous`) volí dolní konce celé řady naráz (`continuousPoints`).
 */
function bandPoints(
  r: Rules,
  probes: readonly (Probe | null)[],
  rule: BandRule,
): (CliffWallPoint | null)[] {
  const smooth = CLIFF_WALLS.valley.smooth;
  // převýšení pásu pro každý dolní konec v mezích (krok `stepM`), null = konec mimo souš
  const rises = probes.map((p) => {
    if (!p) return null;
    const row: (number | null)[] = [];
    for (let s = p.search[0]; s <= p.search[1] + 1e-9; s += CLIFF_WALLS.stepM) {
      row.push(riseAlong(r, p.ox, p.oz, p.ux, p.uz, s, rule.bandM));
    }
    return row;
  });
  // bod stěny na přímce `k` s dolním koncem `i`, null = tady stěna být nesmí
  const pointAt = (k: number, i: number, minRise = rule.minRiseM): CliffWallPoint | null => {
    const p = probes[k];
    if (!p) return null;
    let foot = p.search[0] + i * CLIFF_WALLS.stepM;
    const waterM = rule.waterM;
    if (waterM !== undefined) {
      // dolní konec u vody posunout do kopce – pás nezasáhne koryto, stěna ale sahá až k vodě
      const gap = (s: number): number =>
        r.waters.nearest(p.ox + p.ux * s, p.oz + p.uz * s, waterM + 1).bankDistance;
      const near = gap(foot);
      if (near < waterM) foot += waterM - near;
      if (gap(foot) < waterM - 0.5) return null;
    }
    const rise = riseAlong(r, p.ox, p.oz, p.ux, p.uz, foot, rule.bandM);
    if (rise === null || rise < minRise) return null;
    if (rule.steepTall && rise > CLIFF_WALLS.tall.riseM && !steepBand(r, p, foot, rule.bandM)) {
      return null;
    }
    if (rule.steep && !steepBand(r, p, foot, rule.bandM, rule.steep)) return null;
    const point = bandPoint(p.key, p.ox, p.oz, p.ux, p.uz, foot, rule.bandM, rise);
    if (p.fits && !p.fits(point)) return null;
    // celý pás (i do stran) dál než `siteM` od místa pro vesnici
    if (length2(point.x - r.village.x, point.z - r.village.z) < CLIFF_WALLS.siteM + rule.bandM) {
      return null;
    }
    return allowed(r, bandEnds(point), rule) ? point : null;
  };
  if (rule.continuous) return continuousPoints(rises, pointAt, rule.minRiseM);
  return probes.map((p, k): CliffWallPoint | null => {
    const own = rises[k];
    if (!p || !own) return null;
    // dolní konec, který je nejlepší i pro sousedy – stěna se podél toku nekroutí
    let best = -1;
    let bestSum = -Infinity;
    own.forEach((rise, i) => {
      if (rise === null) return;
      let sum = 0;
      for (let j = k - smooth; j <= k + smooth; j++) sum += rises[j]?.[i] ?? 0;
      if (sum > bestSum) {
        bestSum = sum;
        best = i;
      }
    });
    return best < 0 ? null : pointAt(k, best);
  });
}

/**
 * Dolní konce pásu celé řady přímek naráz: sousední se liší nejvýš o jeden krok, takže pás
 * nepřeskakuje. Vybere se cesta s nejvíc body, kde stěna smí stát, a z nich s největším součtem
 * převýšení (dynamické programování po přímkách). Nejvýš `BRIDGE_STEPS` bodů s převýšením aspoň
 * polovičním mezi dvěma platnými stěnu nepřeruší – čelo se kvůli krátké mělčí vlně svahu
 * nerozpadne.
 */
function continuousPoints(
  rises: readonly (readonly (number | null)[] | null)[],
  pointAt: (k: number, i: number, minRise?: number) => CliffWallPoint | null,
  minRise: number,
): (CliffWallPoint | null)[] {
  const width = Math.max(0, ...rises.map((row) => row?.length ?? 0));
  if (width === 0) return rises.map(() => null);
  // hodnota bodu: platný bod víc než mělčí, oba víc než jakékoli převýšení, pak převýšení
  const VALID = 1000;
  const SHALLOW = 400;
  const candidates = rises.map((row, k) =>
    Array.from({ length: width }, (_, i) => {
      if (row?.[i] === null || row?.[i] === undefined) return null;
      const point = pointAt(k, i);
      if (point) return { point, valid: true };
      const shallow = pointAt(k, i, minRise / 2);
      return shallow ? { point: shallow, valid: false } : null;
    }),
  );
  const score: number[][] = [];
  const from: number[][] = [];
  candidates.forEach((row, k) => {
    const prev = score[k - 1];
    score.push([]);
    from.push([]);
    row.forEach((c, i) => {
      let best = 0;
      let bestJ = -1;
      if (prev) {
        for (let j = Math.max(0, i - 1); j <= Math.min(width - 1, i + 1); j++) {
          if (bestJ < 0 || prev[j]! > best) {
            best = prev[j]!;
            bestJ = j;
          }
        }
      }
      score[k]!.push(best + (c ? (c.valid ? VALID : SHALLOW) + c.point.riseM : 0));
      from[k]!.push(bestJ);
    });
  });
  const last = score[score.length - 1]!;
  let i = 0;
  last.forEach((v, j) => {
    if (v > last[i]!) i = j;
  });
  const path: ({ point: CliffWallPoint; valid: boolean } | null)[] = [];
  for (let k = candidates.length - 1; k >= 0; k--) {
    path.push(candidates[k]![i]!);
    i = from[k]![i]!;
  }
  path.reverse();
  // mělčí body jen v krátké mezeře mezi platnými
  return path.map((c, k) => {
    if (!c || c.valid) return c?.point ?? null;
    let a = k;
    while (a >= 0 && path[a] && !path[a]!.valid) a--;
    let b = k;
    while (b < path.length && path[b] && !path[b]!.valid) b++;
    const bridged = a >= 0 && b < path.length && path[a] && path[b] && b - a - 1 <= BRIDGE_STEPS;
    return bridged ? c.point : null;
  });
}

/** Nejvýš tolik mělčích bodů za sebou stěnu nepřeruší (`continuousPoints`). */
const BRIDGE_STEPS = 2;

/**
 * Stěny v zaříznutých úsecích údolí toku: na každé straně a stanici nejstrmější pás svahu nad
 * vodou; souvislé úseky s převýšením aspoň `minRiseM` dají stěny 45–150 m dlouhé. Kde je
 * hlinitý nárazový břeh (skály u potoka), pás začíná až za ním; u skalního břehu stěna není.
 */
function valleyWalls(r: Rules, course: StreamCenterline, firstKey: number): CliffWall[] {
  const V = CLIFF_WALLS.valley;
  const stations = streamStations(course, CLIFF_WALLS.stepM);
  const walls: CliffWall[] = [];
  for (const side of [1, -1]) {
    const probes = stations.map((st): Probe | null => {
      const here = course.nearest(st.x + st.nx * side * 0.5, st.z + st.nz * side * 0.5);
      if (here.bank > V.maxBankM) return null;
      const ux = st.nx * side;
      const uz = st.nz * side;
      const ox = st.x + ux * here.halfWidth;
      const oz = st.z + uz * here.halfWidth;
      return {
        key: firstKey + st.index * 2 + (side > 0 ? 1 : 0),
        ox,
        oz,
        ux,
        uz,
        search: [here.bank > 0 ? V.afterBankM : V.searchM[0], V.searchM[1]],
        // celý pás patří k této části toku (ne k protějšímu rameni meandru)
        fits: (point) =>
          bandEnds(point).every((e) => {
            const own = length2(e.x - st.x, e.z - st.z) - here.halfWidth;
            return r.waters.nearest(e.x, e.z, 200).bankDistance >= own - 4;
          }) && !underMassif(r, point),
      };
    });
    // Hluboké údolí skalního meandru (Martin 2. 12. 2026: „česká údolí nebývají tak strmé
    // kaňony“): svahy jsou zalesněné esovky, stěna jen na opravdu strmém pásu (`CLIFF_WALLS.tall`),
    // ne mírný pás nad potokem po celém údolí.
    const deep = promontoriesOf(r.l).some((p) => ROCK_BY_RIVER.includes(p.kind));
    const points = bandPoints(r, probes, {
      ...V,
      fordM: CLIFF_WALLS.fordM,
      steepTall: true,
      ...(deep ? { steep: CLIFF_WALLS.tall } : {}),
    });
    walls.push(...runsToWalls(points, 'valley'));
  }
  return walls;
}

/**
 * Souvislé úseky bodů (bez null a bez skoku – sousední body nejvýš `jumpSteps` kroků od sebe) →
 * stěny nejvýš `lengthM[1]` dlouhé s mezerou `gapM`; kratší než `lengthM[0]` odpadnou (vysoká
 * stěna `tall.lengthM`).
 */
function runsToWalls(
  points: readonly (CliffWallPoint | null)[],
  kind: CliffWallKind,
  lengthM?: readonly [number, number],
): CliffWall[] {
  const walls: CliffWall[] = [];
  for (const run of runsOf(points)) {
    // vysoká stěna (`CLIFF_WALLS.tall`) zůstane souvislá – kromě masivu (`lengthM`)
    const tall = run.some((p) => p.riseM > CLIFF_WALLS.tall.riseM);
    const [minLength, maxLength] =
      lengthM ?? (tall ? CLIFF_WALLS.tall.lengthM : CLIFF_WALLS.valley.lengthM);
    let piece: CliffWallPoint[] = [];
    let length = 0;
    let gap = 0;
    for (const p of run) {
      if (gap > 0) {
        gap -= CLIFF_WALLS.stepM;
        continue;
      }
      const prev = piece[piece.length - 1];
      const step = prev ? length2(p.x - prev.x, p.z - prev.z) : 0;
      if (length + step > maxLength) {
        walls.push(makeWall(kind, piece));
        piece = [];
        length = 0;
        gap = CLIFF_WALLS.valley.gapM - CLIFF_WALLS.stepM;
        continue;
      }
      piece.push(p);
      length += step;
    }
    if (length >= minLength) walls.push(makeWall(kind, piece));
  }
  return walls;
}

/** Souvislé úseky bodů – null nebo skok mezi sousedy (víc než `jumpSteps` kroků) úsek ukončí. */
function runsOf(points: readonly (CliffWallPoint | null)[]): CliffWallPoint[][] {
  const runs: CliffWallPoint[][] = [];
  let run: CliffWallPoint[] = [];
  for (const p of [...points, null]) {
    const prev = run[run.length - 1];
    const jump =
      p && prev && length2(p.x - prev.x, p.z - prev.z) > CLIFF_WALLS.jumpSteps * CLIFF_WALLS.stepM;
    if (p && !jump) {
      run.push(p);
      continue;
    }
    if (run.length > 1) runs.push(run);
    run = p ? [p] : [];
  }
  return runs;
}

function makeWall(kind: CliffWallKind, points: readonly CliffWallPoint[]): CliffWall {
  let length = 0;
  let height = 0;
  points.forEach((p, k) => {
    height += cliffFaceHeight(p.riseM);
    if (k > 0) length += length2(p.x - points[k - 1]!.x, p.z - points[k - 1]!.z);
  });
  return { kind, points, heightM: height / points.length, lengthM: length };
}

/**
 * Nejdelší souvislý úsek bodů, z obou konců zkrácený na nejvýš `maxM` – aspoň `valley.lengthM[0]`
 * dlouhý, jinak null.
 */
function longestRun(
  points: readonly (CliffWallPoint | null)[],
  kind: CliffWallKind,
  maxM: number,
): CliffWall | null {
  let best: CliffWallPoint[] = [];
  for (const run of runsOf(points)) if (run.length > best.length) best = run;
  let from = 0;
  let to = best.length - 1;
  let length = 0;
  for (let k = 1; k < best.length; k++) {
    length += length2(best[k]!.x - best[k - 1]!.x, best[k]!.z - best[k - 1]!.z);
  }
  while (length > maxM && to > from) {
    // zkrátit delší konec – čelo zůstane uprostřed
    const cut = from < best.length - 1 - to ? to : from;
    const next = cut === to ? best[to - 1]! : best[from + 1]!;
    length -= length2(best[cut]!.x - next.x, best[cut]!.z - next.z);
    if (cut === to) to--;
    else from++;
  }
  return length >= CLIFF_WALLS.valley.lengthM[0] ? makeWall(kind, best.slice(from, to + 1)) : null;
}

/**
 * Stěna na čele ostrožny: oblouk obrysu plochy kolem bodu nejdál od šíje (`arcM` po obrysu), pod
 * hranou plochy nejstrmější pás svahu směrem od středu – stěna vždy, kde to svah dovolí.
 */
function promontoryWall(r: Rules, p: Promontory, firstKey: number): CliffWall | null {
  const P = CLIFF_WALLS.promontory;
  const shape = promontoryRing(r.l, p);
  if (!shape) return null;
  const { center, ring, ahead } = shape;
  let front = 0;
  ring.forEach((q, k) => {
    if (ahead(q) > ahead(ring[front]!)) front = k;
  });
  const reach = Math.min(
    Math.floor(P.arcM / CLIFF_WALLS.stepM / 2),
    Math.floor((ring.length - 1) / 2),
  );
  const probes: (Probe | null)[] = [];
  for (let j = -reach; j <= reach; j++) {
    const q = ring[(((front + j) % ring.length) + ring.length) % ring.length]!;
    const ql = length2(q.x - center.x, q.z - center.z);
    // do kopce = ke středu plochy
    probes.push(
      ql === 0
        ? null
        : {
            key: firstKey + ((j + reach) % KEY.promontory),
            ox: q.x,
            oz: q.z,
            ux: -(q.x - center.x) / ql,
            uz: -(q.z - center.z) / ql,
            search: P.searchM,
          },
    );
  }
  return longestRun(
    bandPoints(r, probes, { ...P, fordM: CLIFF_WALLS.promontoryFordM, continuous: true }),
    'promontory',
    P.arcM,
  );
}

/**
 * Obvod plochy ostrožny ve světě převzorkovaný po `stepM`, střed plochy a vzdálenost bodu před
 * středem ve směru od šíje k čelu; null = ostrožna bez obrysu nebo šíje.
 */
function promontoryRing(
  l: Landscape,
  p: Promontory,
): {
  center: { x: number; z: number };
  ring: { x: number; z: number }[];
  ahead: (q: { x: number; z: number }) => number;
} | null {
  const half = (l.size * l.cellSizeM) / 2;
  const world = (q: { x: number; y: number }): { x: number; z: number } => ({
    x: -half + (q.x + 0.5) * l.cellSizeM,
    z: -half + (q.y + 0.5) * l.cellSizeM,
  });
  const center = world(p.center);
  const neck = world({ x: (p.neck[0].x + p.neck[1].x) / 2, y: (p.neck[0].y + p.neck[1].y) / 2 });
  const dl = length2(center.x - neck.x, center.z - neck.z);
  if (dl === 0 || p.outline.length < 3) return null;
  const dx = (center.x - neck.x) / dl;
  const dz = (center.z - neck.z) / dl;
  const outline = p.outline.map(world);
  // obvod převzorkovaný po `stepM`
  const ring: { x: number; z: number }[] = [];
  for (let k = 0; k < outline.length; k++) {
    const a = outline[k]!;
    const b = outline[(k + 1) % outline.length]!;
    const n = Math.max(1, Math.round(length2(b.x - a.x, b.z - a.z) / CLIFF_WALLS.stepM));
    for (let j = 0; j < n; j++) {
      ring.push({ x: a.x + ((b.x - a.x) * j) / n, z: a.z + ((b.z - a.z) * j) / n });
    }
  }
  const ahead = (q: { x: number; z: number }): number =>
    (q.x - center.x) * dx + (q.z - center.z) * dz;
  return { center, ring, ahead };
}

/**
 * Stěny masivu skalní ostrožny v meandru (`CLIFF_WALLS.massif`): obvod plochy od strany šíje
 * kolem čela zpět ke straně šíje, pás svahu pod hranou – stěna jen na strmých (skalních) úsecích
 * masivu, každý souvislý úsek je stěna.
 */
function massifWalls(r: Rules, p: Promontory): CliffWall[] {
  const M = CLIFF_WALLS.massif;
  const shape = promontoryRing(r.l, p);
  if (!shape) return [];
  const { center, ring, ahead } = shape;
  let back = 0;
  let reach = 0;
  ring.forEach((q, k) => {
    if (ahead(q) < ahead(ring[back]!)) back = k;
    reach = Math.max(reach, length2(q.x - center.x, q.z - center.z));
  });
  const probes: (Probe | null)[] = [];
  // od bodu nejblíž šíji dokola – čelo je uprostřed řady
  for (let j = 1; j < ring.length; j++) {
    const k = (back + j) % ring.length;
    const q = ring[k]!;
    const ql = length2(q.x - center.x, q.z - center.z);
    probes.push(
      ql === 0 || ahead(q) < -M.backShare * reach
        ? null
        : {
            key: KEY.massif + k,
            ox: q.x,
            oz: q.z,
            ux: -(q.x - center.x) / ql,
            uz: -(q.z - center.z) / ql,
            search: M.searchM,
          },
    );
  }
  const points = bandPoints(r, probes, {
    ...M,
    fordM: CLIFF_WALLS.promontoryFordM,
  });
  return runsToWalls(points, 'promontory', M.lengthM);
}

/** Leží horní konec pásu stěny údolí pod masivem ostrožny v meandru (`Rules.massifs`)? */
function underMassif(r: Rules, point: CliffWallPoint): boolean {
  const top = {
    x: point.x - point.nx * point.halfBandM,
    z: point.z - point.nz * point.halfBandM,
  };
  return r.massifs.some((poly) => insidePolygon(poly, top));
}

/**
 * Stěna lomu stavebního kamene (i lomu průsmyku): celé čelo lomu (`QUARRY.halfLengthM` na obě
 * strany), pás svahu od hrany ke vsi. Lom bez stěny (`quarrySite` null) stěnu nemá.
 */
function quarryWall(r: Rules): CliffWall | null {
  const Q = CLIFF_WALLS.quarry;
  const l = r.l;
  const plan = quarryPlanOf(l);
  if (!plan || !quarrySite(l, plan)) return null;
  const halfCells = QUARRY.halfLengthM / l.cellSizeM;
  const stepCells = CLIFF_WALLS.stepM / l.cellSizeM;
  const count = Math.floor((2 * halfCells) / stepCells + 1e-9) + 1;
  const probes: (Probe | null)[] = [];
  for (let k = 0; k < count; k++) {
    const v = -halfCells + k * stepCells;
    const [ex, ez] = axisWorld(l, plan, 0, v);
    const [tx, tz] = axisWorld(l, plan, 1, v);
    const tl = length2(tx - ex, tz - ez);
    // do kopce = od vsi (`toward` míří ke vsi, dolů)
    probes.push({
      key: KEY.quarry + k,
      ox: ex,
      oz: ez,
      ux: -(tx - ex) / tl,
      uz: -(tz - ez) / tl,
      search: Q.searchM,
    });
  }
  return longestRun(bandPoints(r, probes, { ...Q, fordM: CLIFF_WALLS.fordM }), 'quarry', Infinity);
}

/** Kde bod leží vůči stěně: napříč (m, + dolů), podíl pásu, váha podél stěny (konce dozní). */
export interface CliffHit {
  readonly wall: CliffWall;
  /** Napříč stěnou (m): 0 = střed čela, kladně dolů, záporně k plošině. */
  readonly across: number;
  /** Podíl pásu: −1 horní konec, +1 dolní konec. */
  readonly u: number;
  /** Váha 0–1 podél stěny – konce dozní na `endFadeM`. */
  readonly weight: number;
  readonly halfBandM: number;
  readonly faceHalfM: number;
  readonly riseM: number;
  /** Směr dolů (jednotkový). */
  readonly nx: number;
  readonly nz: number;
}

export interface CliffQuery {
  readonly walls: readonly CliffWall[];
  /** Nejbližší stěna, v jejímž pásu bod leží; jinak null. */
  at(x: number, z: number): CliffHit | null;
}

interface Segment {
  readonly wall: CliffWall;
  readonly a: CliffWallPoint;
  readonly b: CliffWallPoint;
  /** Vzdálenost podél stěny na začátku úseku (m) a délka úseku. */
  readonly from: number;
  readonly length: number;
}

const BUCKET_M = 30;
const queryCache = new WeakMap<Landscape, CliffQuery>();

/** Dotazy na skalní stěny krajiny (mřížka po `BUCKET_M`), mezipaměť podle objektu krajiny. */
export function cliffQueryOf(l: Landscape): CliffQuery {
  const cached = queryCache.get(l);
  if (cached) return cached;
  const query = cliffQuery(cliffWallsOf(l), (l.size * l.cellSizeM) / 2);
  queryCache.set(l, query);
  return query;
}

/** Holé místo u stěny: metry od okraje (záporně uvnitř), váha podél stěny, paseka lomu? */
export interface CliffClearingHit {
  readonly distanceM: number;
  readonly weight: number;
  readonly quarry: boolean;
}

export interface CliffClearing {
  /** Krajina bez skalních stěn – nic se nepočítá. */
  readonly empty: boolean;
  /** Nejbližší holé místo; daleko od stěn null. */
  at(x: number, z: number): CliffClearingHit | null;
}

/** Dosah dotazu na paseku lomu za pásem stěny (m) – ať plocha korun ve scéně stihne vystoupat. */
const CLEARING_REACH_M = 20;
const clearingCache = new WeakMap<Landscape, CliffClearing>();

/**
 * Holá místa u skalních stěn: čelo každé stěny (od okraje čela) a paseka lomu
 * (`CLIFF_WALLS.quarry.clearing` – pruh za hranou, suť a plocha lomu před čelem, okraj zvlněný
 * podél stěny). Vrstva překážek na paseče lomu nenechá stromy ani keře (`clearCliffFaces`),
 * scéna nad holým místem zanoří plochu korun lesa. Mezipaměť podle objektu krajiny.
 */
export function cliffClearingOf(l: Landscape): CliffClearing {
  const cached = clearingCache.get(l);
  if (cached) return cached;
  const faces = cliffQueryOf(l);
  // stěna lomu s pásem rozšířeným o dosah paseky (napříč i váha zůstanou, jen dotaz sáhne dál)
  const quarryWalls = faces.walls
    .filter((w) => w.kind === 'quarry')
    .map((w) => ({
      ...w,
      points: w.points.map((p) => ({ ...p, halfBandM: p.halfBandM + CLEARING_REACH_M })),
    }));
  const quarries =
    quarryWalls.length > 0 ? cliffQuery(quarryWalls, (l.size * l.cellSizeM) / 2) : null;
  const C = CLIFF_WALLS.quarry.clearing;
  const wave = (s: number, phase: number): number =>
    0.6 * detSin(s / 19 + phase) + 0.4 * detSin(s / 7 + 2 * phase);
  const clearing: CliffClearing = {
    empty: faces.walls.length === 0,
    at(x, z) {
      const face = faces.at(x, z);
      let best: CliffClearingHit | null = face
        ? { distanceM: Math.abs(face.across) - face.faceHalfM, weight: face.weight, quarry: false }
        : null;
      const hit = quarries?.at(x, z);
      if (hit) {
        // podél stěny (m) – lom je rovný, stačí průmět na směr stěny
        const s = x * -hit.nz + z * hit.nx;
        const top = C.topM + C.waveM * wave(s, 0.3);
        const front = C.frontM + C.waveM * wave(s, 1.9);
        const distanceM = Math.max(
          -hit.faceHalfM - top - hit.across,
          hit.across - hit.faceHalfM - front,
        );
        if (!best || distanceM < best.distanceM) {
          best = { distanceM, weight: hit.weight, quarry: true };
        }
      }
      return best;
    },
  };
  clearingCache.set(l, clearing);
  return clearing;
}

function cliffQuery(walls: readonly CliffWall[], half: number): CliffQuery {
  const cols = Math.ceil((2 * half) / BUCKET_M) + 1;
  const buckets = new Map<number, Segment[]>();
  for (const wall of walls) {
    let from = 0;
    for (let k = 0; k + 1 < wall.points.length; k++) {
      const a = wall.points[k]!;
      const b = wall.points[k + 1]!;
      const length = length2(b.x - a.x, b.z - a.z);
      const seg: Segment = { wall, a, b, from, length };
      from += length;
      const reach = Math.max(a.halfBandM, b.halfBandM) + 1;
      const i0 = Math.floor((Math.min(a.x, b.x) - reach + half) / BUCKET_M);
      const i1 = Math.floor((Math.max(a.x, b.x) + reach + half) / BUCKET_M);
      const j0 = Math.floor((Math.min(a.z, b.z) - reach + half) / BUCKET_M);
      const j1 = Math.floor((Math.max(a.z, b.z) + reach + half) / BUCKET_M);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const key = j * cols + i;
          const list = buckets.get(key);
          if (list) list.push(seg);
          else buckets.set(key, [seg]);
        }
      }
    }
  }
  // doznění konců: vysoká stěna (`CLIFF_WALLS.tall`) déle podle výšky čela nad stropem mírné krajiny
  const gentleFace = cliffFaceHeight(CLIFF_WALLS.tall.riseM);
  const fadeOf = (wall: CliffWall): number =>
    CLIFF_WALLS.endFadeM + CLIFF_WALLS.tall.endFadeShare * Math.max(0, wall.heightM - gentleFace);
  return {
    walls,
    at(x: number, z: number): CliffHit | null {
      const list = buckets.get(
        Math.floor((z + half) / BUCKET_M) * cols + Math.floor((x + half) / BUCKET_M),
      );
      if (!list) return null;
      let best: CliffHit | null = null;
      let bestDistance = Infinity;
      for (const seg of list) {
        const { a, b } = seg;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len2 = seg.length * seg.length;
        const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / len2)) : 0;
        const px = a.x + dx * t;
        const pz = a.z + dz * t;
        const distance = length2(x - px, z - pz);
        if (distance >= bestDistance) continue;
        let nx = a.nx + (b.nx - a.nx) * t;
        let nz = a.nz + (b.nz - a.nz) * t;
        const nl = length2(nx, nz);
        if (nl === 0) continue;
        nx /= nl;
        nz /= nl;
        const halfBand = a.halfBandM + (b.halfBandM - a.halfBandM) * t;
        const across = (x - px) * nx + (z - pz) * nz;
        if (Math.abs(across) >= halfBand) continue;
        // za koncem stěny (bod se promítne mimo úsek) – podél stěny dál než konec
        const along = seg.from + t * seg.length;
        const beyond = (x - px) * -nz + (z - pz) * nx;
        const sideways = Math.abs(beyond) > 1e-6 && (t === 0 || t === 1) ? Math.abs(beyond) : 0;
        const total = seg.wall.lengthM;
        const fade = fadeOf(seg.wall);
        const weight =
          smoothstep(0, fade, along - (t === 0 ? sideways : 0)) *
          smoothstep(0, fade, total - along - (t === 1 ? sideways : 0));
        if (weight <= 0) continue;
        const rise = a.riseM + (b.riseM - a.riseM) * t;
        bestDistance = distance;
        best = {
          wall: seg.wall,
          across,
          u: across / halfBand,
          weight,
          halfBandM: halfBand,
          faceHalfM: cliffFaceHalfM(rise),
          riseM: rise,
          nx,
          nz,
        };
      }
      return best;
    },
  };
}
