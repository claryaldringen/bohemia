import { createNoise2D } from 'simplex-noise';
import { detCos, detSin, length2, smoothstep } from '../det-math';
import { distanceToMask } from '../grid';
import { transferHeights } from '../quantize';
import { createRandom, deriveSeed, type Random } from '../random';
import { portTile } from '../skeleton/ports-map';
import { skeletonRoute } from '../skeleton/route';
import { edgeSideOf, passEntryTrails, trailEdgePoint } from '../skeleton/pass-entry';
import { MOUNTAIN_WALL } from '../skeleton/rules-map';
import type { SkeletonSlice } from '../skeleton/types';
import type { EdgeSide, PassStreamOptions, Terrain } from '../terrain';
import {
  STREAM_PROMONTORY_KINDS,
  CELL_SIZE_M,
  promontoriesOf,
  SURFACE_CODES,
  type Landscape,
  type Promontory,
} from '../types';
import { tileCenterWorld } from '../world';
import type { PremiumPassContext } from './generate';
import type { WorldPoint } from './geometry';
import {
  addSkeletonSpur,
  directionAlong,
  landRegion,
  reliefOf,
  SPUR,
  spurFit,
  type SpurPlan,
} from './river';
import {
  cellWorld,
  cellXY,
  lineKeepsAway,
  lineToEdges,
  onBorder,
  routeLeg,
  skeletonRouteSite,
  smoothLine,
  spurPlateauMask,
  trailCellCost,
  VILLAGE_ROUTE,
  villageBypass,
} from './route';
import type { PremiumSite } from './types';
import { flowingWater } from '../wetlands';

// Prémiový typ reliéfu (premium-landscapes.md – Typy krajin): horský průsmyk se stezkou. Průsmyk
// mění terén (jen server při generování); kde leží, je čistá funkce vody, místa pro vesnici
// a pramene potoka (`passPlan`), takže prvky typu najde z hotové krajiny i prohlížeč – jen det-math.
// Hodnoty jsou návrh Clauda, doladí je kalibrace.

const WATER = SURFACE_CODES.water;

/** Vstup plánu prvku: voda a místo pro vesnici – v terénu i v hotové krajině stejné. */
export interface PlanInput {
  readonly size: number;
  readonly water: Uint8Array;
  readonly villageSite: { readonly x: number; readonly y: number };
}

/** Plán z hotové krajiny – voda z povrchu (vegetace přebírá vodu terénu beze změny). */
export function planInputOf(l: Landscape): PlanInput {
  return {
    size: l.size,
    // tůňky mokřadů a pramenišť (`wetlands.ts`) nejsou tok – masivy a naleziště se jimi neřídí
    water: flowingWater(
      l.surface.map((v) => (v === WATER ? 1 : 0)),
      l.size,
      l.wetlands,
      l.springs,
    ),
    villageSite: l.villageSite,
  };
}

/** Plán z terénu při generování. */
export function planInputOfTerrain(terrain: Terrain): PlanInput {
  return {
    size: terrain.size,
    water: flowingWater(terrain.water, terrain.size, terrain.wetlands, terrain.springs),
    villageSite: terrain.villageSite,
  };
}

/**
 * Úpravy reliéfu nemění rovinu kolem místa pro vesnici (políčka – jako řeka) ani okolí vody:
 * u vody nic, naplno od druhé meze (políčka od vody).
 */
const RELIEF_KEEP = {
  village: [17, 27],
  water: [3, 10],
} as const;

/** Jak moc smí úprava reliéfu měnit políčko (0 = beze změny). */
export function reliefKeep(
  x: number,
  y: number,
  village: { readonly x: number; readonly y: number },
  waterDistance: number,
): number {
  return (
    smoothstep(
      RELIEF_KEEP.village[0],
      RELIEF_KEEP.village[1],
      length2(x - village.x, y - village.y),
    ) * smoothstep(RELIEF_KEEP.water[0], RELIEF_KEEP.water[1], waterDistance)
  );
}

export function range(random: Random, [min, max]: readonly [number, number]): number {
  return min + random.next() * (max - min);
}

/** Výška v bodě (políčka, celé číslo = střed políčka) – bilineárně, oříznutá na krajinu. */
export function heightAtCell(heights: Float32Array, size: number, x: number, y: number): number {
  const fx = Math.min(size - 1, Math.max(0, x));
  const fy = Math.min(size - 1, Math.max(0, y));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(size - 1, x0 + 1);
  const y1 = Math.min(size - 1, y0 + 1);
  const v = (tx: number, ty: number): number => heights[ty * size + tx]!;
  const top = v(x0, y0) + (v(x1, y0) - v(x0, y0)) * (fx - x0);
  const bottom = v(x0, y1) + (v(x1, y1) - v(x0, y1)) * (fx - x0);
  return top + (bottom - top) * (fy - y0);
}

/** Bod v políčkách ve světě (m). */
export function cellPointWorld(
  l: Pick<Landscape, 'size' | 'cellSizeM'>,
  x: number,
  y: number,
): WorldPoint {
  const half = (l.size * l.cellSizeM) / 2;
  return [-half + (x + 0.5) * l.cellSizeM, -half + (y + 0.5) * l.cellSizeM];
}

/** Ostrožna z dat krajiny jako prvek typu (střed a obrys plochy nahoře ve světě). */
export function promontorySiteOf(
  l: Pick<Landscape, 'size' | 'cellSizeM'>,
  promontory: Promontory,
): PremiumSite {
  const world = (p: { x: number; y: number }): WorldPoint => cellPointWorld(l, p.x, p.y);
  const [x, z] = world(promontory.center);
  return { kind: 'promontory', x, z, outline: promontory.outline.map(world) };
}

/**
 * Ostrožna prémie daného druhu z dat krajiny jako prvek typu (obrys plochy nahoře) – kontrola typu
 * vyvýšeniny nad brodem, soutoku i průsmyku: plošina pro hradiště aspoň `SPUR.minPlateauHa`,
 * jinak null.
 */
export function promontorySite(l: Landscape, kind: SpurPlan['kind']): PremiumSite | null {
  const promontory = promontoriesOf(l).find((p) => p.kind === kind);
  if (!promontory || promontory.areaHa < SPUR.minPlateauHa) return null;
  return promontorySiteOf(l, promontory);
}

/** Kde smí ležet prvek reliéfu (`pickSite`). */
export interface SiteRule {
  /** Vzdálenost od místa pro vesnici (m) a nejraději. */
  readonly distanceM: readonly [number, number];
  readonly targetM: number;
  /** Střed aspoň tolik políček od vody a od okraje mapy. */
  readonly waterMinCells: number;
  readonly edgeMinCells: number;
  /** Dosah prvku od středu (políčka) – nejraději celý na mapě a dál od vody. */
  readonly reachCells: number;
  /** Další podmínka celé podoby prvku (políčko středu a směr ke vsi). */
  readonly fits?: (x: number, y: number, toward: { x: number; y: number }) => boolean;
  /** Přirážka ke skóre políčka středu (menší = lepší) – např. sklon terénu. */
  readonly penalty?: (x: number, y: number) => number;
}

/**
 * Střed prvku reliéfu (políčko) – nejblíž `targetM` od vsi, nejraději na straně vody se vsí,
 * s dosahem celým na mapě a dál od vody. Čistá funkce vody a místa vsi (terén i hotová krajina).
 */
export function pickSite(input: PlanInput, rule: SiteRule): { x: number; y: number } | null {
  const { size, water, villageSite: village } = input;
  const waterDistance = distanceToMask(water, size);
  const region = landRegion(water, size, village);
  let best: { i: number; score: number } | null = null;
  for (let i = 0; i < size * size; i++) {
    const { x, y } = cellXY(i, size);
    const d = length2(x - village.x, y - village.y) * CELL_SIZE_M;
    if (d < rule.distanceM[0] || d > rule.distanceM[1]) continue;
    const margin = Math.min(x, y, size - 1 - x, size - 1 - y);
    if (margin < rule.edgeMinCells || waterDistance[i]! < rule.waterMinCells) continue;
    const score =
      Math.abs(d - rule.targetM) / 150 +
      Math.max(0, rule.reachCells - margin) * 0.15 +
      (region[i] ? 0 : 1.5) +
      Math.max(0, rule.reachCells + 2 - waterDistance[i]!) * 0.05 +
      (rule.penalty ? rule.penalty(x, y) : 0);
    if (best && score >= best.score) continue;
    if (rule.fits) {
      const length = length2(village.x - x, village.y - y);
      const toward = { x: (village.x - x) / length, y: (village.y - y) / length };
      if (!rule.fits(x, y, toward)) continue;
    }
    best = { i, score };
  }
  return best ? cellXY(best.i, size) : null;
}

// ── Horský průsmyk ───────────────────────────────────────────────────────────────────────────

/**
 * Horský průsmyk se stezkou (návrh Clauda; Martin 29. 11. 2026: „vadí mi, jak se pohoří zvedá
 * z ničeho na kraji mapy. Mapa klidně může začínat zvednutým pohořím.“, „Furt tam je prudký
 * sešup k okraji mapy.“, „Koukni se, kterými českými historickými průsmyky protéká nějaký vodní
 * tok – většinou to byl právě ten, který vyřízl prostup mezi horami.“). Mapa ukáže jednu stranu
 * průsmyku jako skutečné průsmyky s potokem (Vlára, Drietomica, Všerubský s Koubou): podél okraje
 * průlomu (`side` – kudy stezka odchází) dva masivy, nejvyšší na okraji a pokračují za něj; mezi
 * nimi průlom – dno údolí potoka. Potok pramení v průlomu (terén typu `PASS_STREAM`) a údolím teče
 * dolů ke kotlině vsi, stezka vede údolím podél něj.
 *
 * Martin 2. 12. 2026: „česká údolí nebývají tak strmé kaňony“ – svahy masivů, údolí i předhůří
 * jsou zalesněné a oblé, většinou do ≈ 0,25 m/m (scéna je kreslí převýšené ×3 – `HEIGHT_SCALE`);
 * skála jen na krátkém čele ostrožny nad potokem (`PASS_HILL`).
 *
 * Masiv: na okraji `edgeRiseM` nad dnem průlomu (vlna podél okraje `waveCells` – vrcholky
 * a sedélka hřbetu), do mapy klesá rovnoměrným svahem se zaobleným hřbetem a úpatím
 * (`massProfile`, `massRound`) na hloubku úměrnou výšce (`depthCellsPerM` – svah ≈ 0,19 m/m,
 * rozsochy `spurShare`); boční údolíčka `gully…` od úpatí k okraji mizí, tvar zvlní šum
 * `warpCells`. Před loukami vsi se masiv celý sníží a zkrátí (svah zůstane oblý). Okraj je
 * nejvyšší: k okraji průlomu (pás
 * `edgeBandCells`) ani k bočním okrajům v rozích (`cornerCells` – vlny u nich stojí) terén
 * neklesá, vlnky srovná průběžné maximum k okraji (mimo údolí: `breachCells`, `valleyCells`).
 * Údolí: strop stěn `wallSlope` od vody potoka (dno `floorCells` od vody u okraje, níž
 * `floorWideCells` – `floorWidenCells`, vyduté úpatí `wallFootCells`); u jiných bodů stezky kostry
 * na okraji masiv ustoupí stejně. Svahy k loukám vsi nejvýš `capSlope` (úpatí `capFootCells`), od
 * `meadowCells` k vsi nic. Drsnost `roughM` (u okraje nic). Louky vsi a okolí vody beze změny
 * (`reliefKeep`).
 */
export const MOUNTAIN_PASS = {
  edgeRiseM: [75, 115],
  waveCells: 30,
  /** Hloubka masivu do mapy na metr výšky (políčka – svah nejvýš asi 26 % a náběh), ± rozsochy. */
  depthCellsPerM: 0.42,
  /** Zaoblený hřbet a úpatí masivu – podíl hloubky na každém konci profilu (`massProfile`). */
  massRound: 0.15,
  spurShare: 0.12,
  gullySpacingCells: 22,
  gullyHalfCells: [10, 14],
  gullyShare: [0.15, 0.28],
  cornerCells: 14,
  edgeBandCells: 16,
  breachCells: 14,
  valleyCells: 10,
  floorCells: 5,
  floorWideCells: 9,
  floorWidenCells: 60,
  wallSlope: 0.24,
  wallFootCells: 5,
  capSlope: 0.22,
  capFootCells: 8,
  meadowCells: [40, 46],
  warpCells: 3,
  warpWaveCells: 32,
  roughM: 3,
  roughCells: 12,
  /** Bod stezky v průlomu tolik políček od pramene (stezka po dně vedle potoka). */
  trailGapCells: 4,
  /** Bod stezky kostry průlomu aspoň tolik políček od rohu mapy (masiv po obou stranách). */
  cornerGapCells: 30,
  /** Kontrola typu: masiv po obou stranách aspoň tolik políček od pramene a bodu stezky… */
  massGapCells: 8,
  /** …v pásu tolika políček od okraje aspoň `minRiseM` nad dnem průlomu (m). */
  massBandCells: 4,
  minRiseM: 60,
  /** Stezka vede do tolika políček od průlomu. */
  routeBreachCells: 4,
} as const;

/**
 * Terén typu (`PremiumPass.terrainOptions`, terrain.ts – `PassStreamOptions`): k okraji průlomu
 * stoupá o `riseM` na `rampCells` políček (dno údolí klesá ke kotlině vsi o 2–5 %), potok
 * pramení na okraji a prvních `straightCells` políček teče kolmo do mapy, ves aspoň
 * `villageEdgeCells` od okraje (masivy se vejdou před louky vsi).
 */
export const PASS_STREAM: PassStreamOptions = {
  riseM: [32, 48],
  rampCells: 72,
  straightCells: 10,
  villageEdgeCells: 76,
};

/**
 * Předhůří průsmyku (Martin 30. 11. 2026: „V česku nebývají z roviny strmě vystupující pohoří,
 * spíš se to všechno postupně zvedá od menších kopců až po největší hory“): od kotliny vsi
 * k masivům krajina stoupá postupně – oblé nepravidelné pahorky (šum s vlnou `waveCells`), mezi
 * nimi sníženiny a sedla (dno `floorShare` obálky). Obálka pahorků roste od `heightM[0]` na vnější
 * mezi předhůří k masivu o `(heightM[1] − heightM[0])` na `reachCells` políček a pod masivem dál
 * (masiv nad pahorky vystoupí). Předhůří sahá nejvýš `reachCells` za úpatí masivu (mez zvlní
 * `warpCells`) a před loukami vsi jen po `meadowCells[1]` od vsi – tam je nízké nebo žádné, do stran
 * podél okraje víc místa. U vody (a u jiných bodů stezky kostry na okraji) nic do `waterCells`
 * políček (údolí potoka zůstane široké). Boční údolíčka masivů pokračují mezi pahorky. U bočních
 * okrajů mapy v pásu masivu předhůří mizí (od `cornerCells` masivu), dál od okraje průlomu sahá
 * k bočním okrajům. Na všech třech mezích pahorky končí oblým svahem nejvýš `fadeSlope` (strop od
 * meze s vydutým úpatím `fadeFootCells` – Martin 2. 12. 2026: „česká údolí nebývají tak strmé
 * kaňony“). Náhoda z vlastního seedu (`pass-foothills`). Čísla jsou návrh Clauda.
 */
export const PASS_FOOTHILLS = {
  heightM: [10, 45],
  reachCells: 36,
  waveCells: 27,
  floorShare: 0.12,
  warpCells: 6,
  waterCells: 14,
  fadeSlope: 0.2,
  fadeFootCells: 4,
} as const;

/** Strana mapy, kudy stezka z průsmyku odchází (`EdgeSide`): 0 nahoře, 1 dole, 2 vlevo, 3 vpravo. */
type Side = EdgeSide;

/** Plán průsmyku: strana průlomu, bod stezky a pramen potoka na okraji. */
export interface PassPlan {
  readonly side: Side;
  /** Bod stezky v průlomu – souřadnice podél okraje (políčka, x u stran 0 a 1, y u stran 2 a 3). */
  readonly t: number;
  /** Pramen potoka na okraji – souřadnice podél okraje (políčka). */
  readonly source: number;
  /** Jiné body stezky kostry na okraji mapy (políčka) – masiv kolem nich ustoupí jako u průlomu. */
  readonly ports: readonly { readonly x: number; readonly y: number }[];
  /**
   * Strany stěny hor mimo stranu průlomu (brána u hor – `skeleton/mountain-wall.ts`): předhůří
   * se do stopy jejich masivu (`MOUNTAIN_WALL.footprintCells`) nepřidá, k ní končí oblým svahem.
   */
  readonly walls?: readonly Side[];
}

/** Vstup plánu průsmyku: voda, místo vsi a pramen potoka (první bod osy po proudu). */
export interface PassInput extends PlanInput {
  readonly source: { readonly x: number; readonly y: number } | null;
}

export function passInputOf(l: Landscape): PassInput {
  return { ...planInputOf(l), source: l.stream[0] ?? null };
}

export function passInputOfTerrain(terrain: Terrain): PassInput {
  return { ...planInputOfTerrain(terrain), source: terrain.stream[0] ?? null };
}

/** Souřadnice políčka podél okraje strany `side` (`u`) a hloubka od okraje (`v`, okraj = 0). */
function edgeCoordinates(side: Side, x: number, y: number, size: number): { u: number; v: number } {
  if (side === 0) return { u: x, v: y };
  if (side === 1) return { u: x, v: size - 1 - y };
  if (side === 2) return { u: y, v: x };
  return { u: y, v: size - 1 - x };
}

/** Políčko (zaokrouhlené, na mapě) v souřadnicích podél okraje a hloubce. */
function edgeCell(side: Side, u: number, v: number, size: number): { x: number; y: number } {
  const a = Math.min(size - 1, Math.max(0, Math.round(u)));
  const b = Math.min(size - 1, Math.max(0, Math.round(v)));
  if (side === 0) return { x: a, y: b };
  if (side === 1) return { x: a, y: size - 1 - b };
  if (side === 2) return { x: b, y: a };
  return { x: size - 1 - b, y: a };
}

/** Pramen na okraji mapy: strana a souřadnice podél okraje; null = pramen uvnitř mapy. */
function sourceEdge(input: PassInput): { side: Side; along: number } | null {
  const { source, size } = input;
  if (!source) return null;
  for (const side of [0, 1, 2, 3] as const) {
    const { u, v } = edgeCoordinates(side, source.x, source.y, size);
    if (v < 0.5) return { side, along: Math.round(u) };
  }
  return null;
}

/** Ves dost daleko od okraje průlomu (terén typu ji tam dá; jinak terén typu chybí). */
function villageFar(input: PassInput, side: Side): boolean {
  const { villageSite: v, size } = input;
  return edgeCoordinates(side, v.x, v.y, size).v >= PASS_STREAM.villageEdgeCells;
}

/**
 * Kde leží průsmyk: průlom u pramene potoka na okraji (terén typu ho tam dá), bod stezky
 * `trailGapCells` vedle pramene na straně vsi (stezka vede po souši na straně potoka se vsí).
 * Čistá funkce vody, místa vsi a pramene; null = pramen není na okraji nebo ves u okraje.
 */
export function passPlan(input: PassInput): PassPlan | null {
  const edge = sourceEdge(input);
  if (!edge || !villageFar(input, edge.side)) return null;
  const { size, water, villageSite: village } = input;
  const region = landRegion(water, size, village);
  for (const dir of [1, -1]) {
    const t = edge.along + dir * MOUNTAIN_PASS.trailGapCells;
    if (t < 0 || t > size - 1) continue;
    const c = edgeCell(edge.side, t, 0, size);
    if (region[c.y * size + c.x]) return { side: edge.side, t, source: edge.along, ports: [] };
  }
  return null;
}

/**
 * Hladký šum podél okraje (0–1): uzly po `step` políčkách s náhodnou hodnotou, mezi nimi smoothstep.
 * Sdílí ho stěna hor na okrajové mapě (`skeleton/mountain-wall.ts`).
 */
export function waveNoise(random: Random, size: number, step: number): (u: number) => number {
  const nodes = Array.from({ length: Math.ceil(size / step) + 4 }, () => random.next());
  return (u) => {
    const f = Math.max(0, u + step) / step;
    const k = Math.min(nodes.length - 2, Math.floor(f));
    const a = nodes[k]!;
    return a + (nodes[k + 1]! - a) * smoothstep(0, 1, f - k);
  };
}

/** Kosinový profil (r = 0 střed, 1 kraj) – průřez bočního údolíčka. */
function domeProfile(r: number): number {
  return r >= 1 ? 0 : 0.5 + 0.5 * detCos(Math.PI * Math.max(0, r));
}

/**
 * Profil masivu do mapy (s = 0 okraj, 1 úpatí): rovnoměrný svah se zaobleným hřbetem a úpatím
 * (`MOUNTAIN_PASS.massRound` hloubky na každém konci) – při stejné hloubce mírnější než kosinový
 * profil. Sdílí ho stěna hor na okrajové mapě (`skeleton/mountain-wall.ts`).
 */
export function massProfile(s: number): number {
  const a = MOUNTAIN_PASS.massRound;
  const k = 1 / (1 - a);
  if (s <= 0) return 1;
  if (s >= 1) return 0;
  if (s <= a) return 1 - (k * s * s) / (2 * a);
  if (s >= 1 - a) return (k * (1 - s) * (1 - s)) / (2 * a);
  return 1 - k * (s - a / 2);
}

/** Hladké minimum dvou výšek (měkkost `k` m) – strop bez ostré hrany. */
export function smoothMin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Hladké maximum dvou výšek (měkkost `k` m) – pahorky splynou s masivem bez ostré hrany. */
function smoothMax(a: number, b: number, k: number): number {
  return -smoothMin(-a, -b, k);
}

/** Vzdálenost za mezí (políčka) pro strop svahu: u meze mírně (vyduté úpatí `foot`), dál naplno. */
export function footed(d: number, foot: number): number {
  return d > 0 ? (d * d) / (d + foot) : 0;
}

/** Vzdálenost políčka za stopou stěny hor nejbližší ze stran `walls` (uvnitř stopy záporná). */
function wallFootDistance(walls: readonly Side[], x: number, y: number, size: number): number {
  let best = Infinity;
  for (const side of walls) {
    best = Math.min(best, edgeCoordinates(side, x, y, size).v - MOUNTAIN_WALL.footprintCells);
  }
  return best;
}

/**
 * Průsmyk (`MOUNTAIN_PASS`): dva masivy podél okraje průlomu, nejvyšší na okraji, mezi nimi údolí
 * potoka. Vodu, okolí vody a louky vsi nemění.
 */
function sculptPass(terrain: Terrain, plan: PassPlan, random: Random, hillsRandom: Random): void {
  const { size, heights, villageSite: village } = terrain;
  const P = MOUNTAIN_PASS;
  const { side } = plan;
  const waterDistance = distanceToMask(
    flowingWater(terrain.water, size, terrain.wetlands, terrain.springs),
    size,
  );
  // Masiv ustoupí i u jiných bodů stezky kostry na okraji (údolí jako u průlomu).
  const portMask = new Uint8Array(size * size);
  for (const p of plan.ports) portMask[p.y * size + p.x] = 1;
  const portDistance = plan.ports.length > 0 ? distanceToMask(portMask, size) : null;
  // Předhůří u vody nízké – u každé vody (i tůní a pramenišť), ať nebere úrodnou půdu u ní.
  const anyWaterDistance = distanceToMask(terrain.water, size);
  // Dno průlomu – hladina pramene.
  const source = edgeCell(side, plan.source, 0, size);
  const floor = terrain.stream[0]?.level ?? heights[source.y * size + source.x]!;
  const riseWave = waveNoise(random, size, P.waveCells);
  const spurWave = waveNoise(random, size, P.waveCells * 0.5);
  const home = edgeCoordinates(side, village.x, village.y, size);
  // U bočních okrajů vlny stojí – masiv k nim neklesá.
  const inner = (u: number): number =>
    Math.min(size - 1 - P.cornerCells, Math.max(P.cornerCells, u));
  // Masiv v souřadnici podél okraje: výška nad dnem průlomu na okraji a hloubka do mapy (úměrná
  // výšce – svahy stejně strmé; rozsochy `spurShare`). Před loukami vsi se
  // masiv celý sníží a zkrátí (`room` – svah zůstane oblý, žádné ramínko pod stropem luk).
  const massAt = (u: number): { rise: number; depth: number; room: number } => {
    const at = inner(u);
    const rise = P.edgeRiseM[0] + (P.edgeRiseM[1] - P.edgeRiseM[0]) * riseWave(at);
    const depth = rise * P.depthCellsPerM * (1 + P.spurShare * (2 * spurWave(at) - 1));
    const across = Math.abs(at - home.u);
    const room =
      across < P.meadowCells[1]
        ? home.v - Math.sqrt(P.meadowCells[1] * P.meadowCells[1] - across * across)
        : Infinity;
    const share = Math.min(1, Math.max(0, room) / depth);
    return { rise: rise * share, depth: Math.max(1, depth * share), room };
  };
  // Boční údolíčka mezi rozsochami: po `gullySpacingCells` (± los) zářez od úpatí k okraji, u úpatí
  // nejhlubší (`gullyShare` výšky masivu) a nejširší, k okraji mizí – okraj zůstane nejvyšší.
  // Ne u průlomu, u jiných bodů stezky ani u rohů.
  const gullies: { u: number; half: number; share: number }[] = [];
  for (
    let u = P.cornerCells + P.gullyHalfCells[1];
    u < size - P.cornerCells - P.gullyHalfCells[1];
  ) {
    const at = u + random.next() * P.gullySpacingCells * 0.5;
    const half = range(random, P.gullyHalfCells);
    const share = range(random, P.gullyShare);
    const c = edgeCell(side, at, 0, size);
    const clear =
      Math.abs(at - plan.t) > P.breachCells + half &&
      Math.abs(at - plan.source) > P.breachCells + half &&
      plan.ports.every((p) => length2(p.x - c.x, p.y - c.y) > P.breachCells + half);
    if (clear && at < size - P.cornerCells - half) gullies.push({ u: at, half, share });
    u += P.gullySpacingCells;
  }
  const gullyAt = (u: number, s: number): number => {
    let cut = 0;
    for (const g of gullies) {
      const half = g.half * (0.6 + 0.4 * s);
      const d = Math.abs(u - g.u);
      if (d < half)
        cut = Math.max(cut, g.share * domeProfile(d / half) * smoothstep(0.15, 0.75, s));
    }
    return cut;
  };
  const noise = createNoise2D(() => random.next());
  const F = PASS_FOOTHILLS;
  const hillNoise = createNoise2D(() => hillsRandom.next());
  // Předhůří: výška pahorků nad terénem (m) – obálka podle vzdálenosti `w` za úpatím masivu (mez
  // `reach` – kolik se vejde před louky vsi), tvar ze šumu, u vody a u bočních údolíček nižší.
  const foothillAt = (hx: number, hy: number, u: number, v: number, valley: number): number => {
    const mass = massAt(u);
    const reach = Math.min(F.reachCells, Math.max(0, mass.room - mass.depth));
    const w = v + hillNoise(hx / 40 + 11.3, hy / 40 - 7.9) * F.warpCells - mass.depth;
    if (w >= reach) return 0;
    const grow = Math.min(1, (reach - w) / F.reachCells);
    const envelope = F.heightM[0] + (F.heightM[1] - F.heightM[0]) * grow;
    const n =
      0.75 * hillNoise(hx / F.waveCells, hy / F.waveCells) +
      0.25 * hillNoise(hx / (F.waveCells * 0.5) - 23.1, hy / (F.waveCells * 0.5) + 5.7);
    const shape = F.floorShare + (1 - F.floorShare) * smoothstep(-0.45, 0.85, n);
    const s = Math.min(1, Math.max(0, v) / mass.depth);
    // Pahorky končí svahem nejvýš `fadeSlope` (strop od meze, vyduté úpatí): u vody, za mezí
    // předhůří a u bočních okrajů v pásu masivu (průběžné maximum k okraji v rozích – pahorky se do
    // pruhů neprotáhnou; za ním pahorky sahají až k okraji).
    const corner = Math.max(
      Math.min(u, size - 1 - u) - P.cornerCells,
      v - massAt(u < size / 2 ? 0 : size - 1).depth,
    );
    const fade = (d: number): number => F.fadeSlope * CELL_SIZE_M * footed(d, F.fadeFootCells);
    const cap = Math.min(fade(corner), fade(reach - w), fade(valley - F.waterCells));
    // Stěna hor na jiné straně (brána u hor) – předhůří se na její masiv nevrší.
    const walled = plan.walls
      ? Math.min(cap, fade(wallFootDistance(plan.walls, hx, hy, size)))
      : cap;
    return smoothMin(envelope * shape * (1 - gullyAt(u, s)), walled, 4);
  };
  const original = heights.slice();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (terrain.water[i]) continue;
      const villageDistance = length2(x - village.x, y - village.y);
      const keep =
        reliefKeep(x, y, village, waterDistance[i]!) *
        smoothstep(P.meadowCells[0], P.meadowCells[1], villageDistance);
      if (keep <= 0) continue;
      const ground = heights[i]!;
      const { u, v } = edgeCoordinates(side, x, y, size);
      // Tvar zvlní šum – u okraje průlomu a u bočních okrajů nic (okraj masivu je nejvyšší).
      const sideFade = smoothstep(0, P.cornerCells, Math.min(u, size - 1 - u));
      const fade = sideFade * smoothstep(0, 10, v);
      const wu = noise(x / P.warpWaveCells, y / P.warpWaveCells) * P.warpCells * fade;
      const wv = noise(x / P.warpWaveCells + 31.7, y / P.warpWaveCells - 17.3) * P.warpCells * fade;
      // Výška bez šumu – na okraji je masiv nejvyšší v celém sloupci.
      const top = floor + massAt(u).rise;
      const s = Math.max(0, v + wv) / massAt(u + wu).depth;
      const share = top > ground ? massProfile(s) * (1 - gullyAt(u + wu, s)) : 0;
      // U bočních okrajů roste masiv z terénu sloupce `cornerCells` od okraje – k okraji neklesá.
      const c = edgeCell(side, inner(u), v, size);
      const base = ground + (original[c.y * size + c.x]! - ground) * share;
      let target = share > 0 ? base + (top - base) * share : ground;
      const valley = Math.min(waterDistance[i]!, portDistance ? portDistance[i]! : Infinity);
      const hills = foothillAt(
        x,
        y,
        u + wu,
        v + wv,
        Math.min(anyWaterDistance[i]!, portDistance ? portDistance[i]! : Infinity),
      );
      if (hills > 0) target = smoothMax(target, ground + hills, 6);
      if (target <= ground) continue;
      // Stropy: stěny údolí od vody (a od jiných bodů stezky), svahy k loukám vsi.
      const half =
        P.floorCells + (P.floorWideCells - P.floorCells) * smoothstep(0, P.floorWidenCells, v);
      const wall = P.wallSlope * CELL_SIZE_M * footed(valley - half, P.wallFootCells);
      const meadow =
        P.capSlope * CELL_SIZE_M * footed(villageDistance + wu - P.meadowCells[0], P.capFootCells);
      target = smoothMin(target, ground + wall, 4);
      target = smoothMin(target, ground + meadow, 6);
      if (target <= ground) continue;
      // Drsnost svahů – u okraje nic.
      const rough =
        0.65 * noise(x / P.roughCells + 50, y / P.roughCells) +
        0.35 * noise(x / (P.roughCells * 0.45) - 40, y / (P.roughCells * 0.45));
      const weight = Math.min(1, (target - ground) / 30) * sideFade * smoothstep(2, 12, v);
      target = Math.max(ground, target + P.roughM * rough * weight);
      heights[i] = ground + (target - ground) * keep;
    }
  }
  // Okraj nejvýš: u okraje průlomu (pás `edgeBandCells`) i u bočních okrajů v rozích (po hloubku
  // masivu) terén k okraji neklesá – vlnky terénu a drsnosti srovná průběžné maximum
  // k okraji. Mimo údolí: sloupce u průlomu a u jiných bodů stezky (`breachCells`) a políčka blíž
  // `valleyCells` k vodě nechá být.
  const valleyAt = (c: { x: number; y: number }): number => {
    const i = c.y * size + c.x;
    return Math.min(waterDistance[i]!, portDistance ? portDistance[i]! : Infinity);
  };
  const raise = (from: { x: number; y: number }, to: { x: number; y: number }): void => {
    if (valleyAt(from) < P.valleyCells || valleyAt(to) < P.valleyCells) return;
    const i = to.y * size + to.x;
    heights[i] = Math.max(heights[i]!, heights[from.y * size + from.x]!);
  };
  for (let u = 0; u < size; u++) {
    if (valleyAt(edgeCell(side, u, 0, size)) < P.breachCells) continue;
    for (let v = P.edgeBandCells - 1; v >= 0; v--) {
      raise(edgeCell(side, u, v + 1, size), edgeCell(side, u, v, size));
    }
  }
  for (const [corner, dir] of [
    [0, 1],
    [size - 1, -1],
  ] as const) {
    const band = massAt(corner).depth;
    for (let v = 0; v <= band; v++) {
      for (let k = P.cornerCells - 1; k >= 0; k--) {
        raise(
          edgeCell(side, corner + dir * (k + 1), v, size),
          edgeCell(side, corner + dir * k, v, size),
        );
      }
    }
  }
}

/**
 * Ostrožna v ústí průsmyku (Martin 30. 11. 2026: „V krajině s horským průsmykem, ještě musí být
 * nějaká vyvýšenina, na které lze podle plochy postavit hrad nebo město/hradiště“): stejná
 * ostrožna jako u brodu a soutoku (`SPUR` – plošina ≈ 5 ha, šíje s předhradím) na straně potoka se
 * vsí a stezkou, plošina `heightM` nad hladinou potoka u ostrožny. Martin 30. 11. 2026: „ta
 * ostrožna klidně může stát i dál od toho masivu se sedlem“ – ostrožna je kopec předhůří (nebo
 * výběžek masivu) a za šíjí je sedlo, za ním vyšší terén (`saddle…`, `knobM`). Šíje míří od potoka
 * – kolmo na potok, nebo natočená proti proudu (`turnDeg`) k masivu. Martin 2. 12. 2026: „česká
 * údolí nebývají tak strmé kaňony“ – boky ostrožny jsou zalesněné a oblé: od plošiny oblá hrana
 * (`rimCells`) a svah `flankFallM` (m na políčko, ≈ 0,27 m/m); jen čelo k potoku (směr od středu
 * plošiny k nejbližšímu bodu osy potoka, kosinus úhlu `rockCos` – ± 37°, do ± 65° slábne) má
 * nahoře krátkou skálu `rockM` (los) se spádem `faceFallM` (≈ 0,67 m/m – sráz, `STEEP_SLOPE`), pod
 * ní zase zalesněný bok. Dno údolí (`MOUNTAIN_PASS.floorWideCells` od toku) ani potok se nemění
 * – boky ho nezvednou víc než o `floorRaiseM` (`passHillFits`; plošina je od vody aspoň dno + skála
 * + `floorMarginCells`), stezka vede údolím pod ní; u tůní a pramenišť boky stoupají nejvýš
 * o `waterSlope` na políčko. Střed plošiny nejvýš `backCells` dál od vody než nejbližší možné
 * místo. Terén pod středem plošiny je aspoň `massShare` výšky plošiny nad potokem – napřed vyšší
 * podíl (méně úrodné půdy pod plošinou a boky), pak nižší (kopec předhůří, ne nový vrch v rovině
 * kotliny). Rovina vsi jako u ostrožen řeky (`SPUR.villageCells`, `neckVillageCells`). Okraj
 * zůstane nejvyšší – ostrožna se sedlem nesmí v pásu u okraje průlomu ani v rozích přidat místo,
 * kde terén k okraji klesá (`passHillFits`). Čísla jsou návrh Clauda.
 */
export const PASS_HILL = {
  heightM: [30, 60],
  flankFallM: 4,
  rimCells: 2,
  faceFallM: 10,
  rockM: [8, 15],
  rockCos: [0.42, 0.8],
  floorMarginCells: 1,
  floorRaiseM: 0.5,
  waterSlope: 0.25,
  turnDeg: [0, 25, 50, 75],
  backCells: 12,
  massShare: [0.75, 0.5, 0.25],
  /**
   * V rozích ostrožna nesmí do této hloubky od okraje průlomu (políčka) přidat místo, kde terén
   * klesá k bočnímu okraji (masiv u okraje pokračuje za něj); hlouběji v ústí smí.
   */
  cornerBandCells: 20,
  /**
   * Sedlo za šíjí: hřbet od konce předhradí klesá `saddleFallM` (m na políčko) do sedla `saddleM`
   * pod plošinou (los) a od sedla stoupá `saddleRiseM` na vyšší kopec předhůří `knobM` nad plošinou
   * (los; oblý vrchol, svahy `SPUR.fallM`). Hřbet i kopec terén jen zvednou – kde je terén za šíjí
   * výš (masiv, vyšší kopec předhůří), je sedlo nebo vyšší terén v něm. Nejnižší místo osy za šíjí,
   * než osa vystoupá nad plošinu (na mapě), musí být `saddleDropM` pod plošinou.
   */
  saddleM: [13, 22],
  saddleFallM: 2.5,
  saddleRiseM: 2,
  knobM: [4, 12],
  saddleDropM: [10, 25],
  /** Výšku plošiny zkouší od losované po tolika metrech výš i níž (sedlo za šíjí, kopec pod ní). */
  heightStepM: 2.5,
} as const;

/** Sedlo ostrožny průsmyku na ose za koncem předhradí (políčka od konce předhradí, výšky v m). */
interface PassSaddle {
  /** Nejnižší místo hřbetu a jeho výška. */
  readonly at: number;
  readonly level: number;
  /** Střed vyššího kopce za sedlem a jeho výška. */
  readonly knobAt: number;
  readonly knobTop: number;
}

/** Oblý vrchol kopce za sedlem: do tolika políček od středu parabola, dál svah `SPUR.fallM`. */
const KNOB_ROUND_CELLS = 5;

/** Ostrožna průsmyku: plán ostrožny, sedlo za šíjí, směr k potoku (čelo) a výška skalního čela. */
interface PassHill {
  readonly spur: SpurPlan;
  readonly saddle: PassSaddle;
  /** Jednotkový směr od středu plošiny k nejbližšímu bodu osy potoka. */
  readonly front: { readonly x: number; readonly y: number };
  readonly rockM: number;
}

/**
 * Spád terénu ostrožny pod plošinou (m) ve vzdálenosti `o` políček za okrajem elipsy (uvnitř
 * záporná): oblá hrana (`rimCells` – začne třetinu z ní uvnitř elipsy, na okraji elipsy je terén
 * jen ≈ 0,4 m pod plošinou) a zalesněný bok `flankFallM`; na čele k potoku (`front` 0–1) nahoře
 * skála `rockM` se spádem `faceFallM`, pod ní bok.
 */
function hillDrop(o: number, front: number, rockM: number): number {
  const H = PASS_HILL;
  const r = H.rimCells;
  const t = o + r / 3;
  const flank = t <= 0 ? 0 : t < r ? (H.flankFallM * t * t) / (2 * r) : H.flankFallM * (t - r / 2);
  if (front <= 0 || o <= 0) return flank;
  const rockCells = rockM / H.faceFallM;
  const face = o < rockCells ? H.faceFallM * o : rockM + H.flankFallM * (o - rockCells);
  return flank + (Math.max(flank, face) - flank) * front;
}

/**
 * Bod vůči plošině ostrožny (políčka): `u` podél osy (k šíji kladně), `v` napříč a `o` – vzdálenost
 * za okrajem elipsy plošiny (uvnitř záporná).
 */
function plateauAxes(spur: SpurPlan, x: number, y: number): { u: number; v: number; o: number } {
  const dx = x - spur.center.x;
  const dy = y - spur.center.y;
  const u = dx * spur.dir.x + dy * spur.dir.y;
  const v = -dx * spur.dir.y + dy * spur.dir.x;
  const a = SPUR.halfLength;
  const b = SPUR.halfWidth;
  return { u, v, o: (length2(u / a, v / b) - 1) * Math.min(a, b) };
}

/** Výška tvaru ostrožny průsmyku v bodě (m): plošina, boky, skalní čelo k potoku, šíje a hřbet. */
function passHillShape(hill: PassHill, x: number, y: number): number {
  const { spur, front } = hill;
  const H = PASS_HILL;
  const dx = x - spur.center.x;
  const dy = y - spur.center.y;
  const { u, v, o } = plateauAxes(spur, x, y);
  const a = SPUR.halfLength;
  const r = length2(dx, dy);
  const facing = r > 0 ? (dx * front.x + dy * front.y) / r : 0;
  let shape = spur.top - hillDrop(o, smoothstep(H.rockCos[0], H.rockCos[1], facing), hill.rockM);
  if (u > 0) {
    const du = Math.max(0, u - a);
    const fall =
      SPUR.neckFallM * Math.min(du, SPUR.neckLength) +
      H.saddleFallM * Math.max(0, du - SPUR.neckLength);
    shape = Math.max(shape, spur.top - fall - hillDrop(Math.abs(v) - SPUR.neckHalfWidth, 0, 0));
  }
  return shape;
}

/**
 * Tvar ostrožny průsmyku do terénu: plošinu srovná (vyšší terén sníží, nižší zvedne), jinde souš
 * zvedne na tvar ostrožny. Vyšší terén kolem plošiny (úpatí masivu nebo vyššího kopce) sníží na
 * svah stoupající od okraje plošiny jako bok (`hillDrop`) – plošina je zahloubená do svahu bez
 * kolmé stěny. Vodu ani rovinu vsi nemění (jako `sculptSpur`).
 */
function sculptPassHill(terrain: Terrain, hill: PassHill): void {
  const { size, heights, water, villageSite: village } = terrain;
  const { spur } = hill;
  const { min } = reliefOf(heights);
  const reach = Math.ceil(
    Math.max(SPUR.halfLength, SPUR.halfWidth) +
      SPUR.neckLength +
      PASS_HILL.rimCells +
      Math.max(0, spur.top - min) / Math.min(PASS_HILL.flankFallM, PASS_HILL.saddleFallM) +
      1,
  );
  for (
    let y = Math.max(0, Math.floor(spur.center.y) - reach);
    y <= Math.min(size - 1, Math.ceil(spur.center.y) + reach);
    y++
  ) {
    for (
      let x = Math.max(0, Math.floor(spur.center.x) - reach);
      x <= Math.min(size - 1, Math.ceil(spur.center.x) + reach);
      x++
    ) {
      const i = y * size + x;
      if (water[i]) continue;
      const h = heights[i]!;
      const { o } = plateauAxes(spur, x, y);
      const cut = spur.top + hillDrop(o, 0, 0);
      const shape = passHillShape(hill, x, y);
      const target = o <= 0 ? shape : h > cut ? cut : Math.max(h, shape);
      if (target === h) continue;
      const keep = smoothstep(
        RELIEF_KEEP.village[0],
        RELIEF_KEEP.village[1],
        length2(x - village.x, y - village.y),
      );
      heights[i] = h + (target - h) * keep;
    }
  }
}

/** Ostrožna průsmyku do terénu: tvar, stěny u potoka a popis (`addSkeletonSpur`), pak sedlo. */
function placePassHill(terrain: Terrain, hill: PassHill): void {
  sculptPassHill(terrain, hill);
  addSkeletonSpur(terrain, { ...hill.spur, sculpted: true });
  sculptSaddle(terrain, hill.spur, hill.saddle);
}

/** Hřbet za šíjí na ose (m): z konce předhradí do sedla a od něj ke kopci. */
function saddleCrestLine(spur: SpurPlan, saddle: PassSaddle, d: number): number {
  const neckEnd = spur.top - SPUR.neckFallM * SPUR.neckLength;
  if (d <= saddle.at) return neckEnd - PASS_HILL.saddleFallM * d;
  return Math.min(saddle.knobTop, saddle.level + PASS_HILL.saddleRiseM * (d - saddle.at));
}

/** Výška hřbetu se sedlem a kopce za šíjí v bodě (m; −∞ = mimo). */
function saddleShape(spur: SpurPlan, saddle: PassSaddle, x: number, y: number): number {
  const dx = x - spur.center.x;
  const dy = y - spur.center.y;
  const d = dx * spur.dir.x + dy * spur.dir.y - SPUR.halfLength - SPUR.neckLength;
  const across = Math.abs(-dx * spur.dir.y + dy * spur.dir.x);
  const ridge =
    d > 0 && d <= saddle.knobAt
      ? saddleCrestLine(spur, saddle, d) - SPUR.fallM * Math.max(0, across - SPUR.neckHalfWidth)
      : -Infinity;
  const r = length2(d - saddle.knobAt, across);
  const R = KNOB_ROUND_CELLS;
  const round = (SPUR.fallM / (2 * R)) * Math.min(r, R) * Math.min(r, R);
  return Math.max(ridge, saddle.knobTop - round - SPUR.fallM * Math.max(0, r - R));
}

/**
 * Sedlo za šíjí ostrožny (`PASS_HILL` – hřbet se sedlem a vyšší kopec za ním). Null = osa za šíjí
 * opustí mapu, než vystoupá nad plošinu, nebo nejnižší místo osy za šíjí (hřbet, nebo terén, je-li
 * výš) není `saddleDropM` pod plošinou (masiv hned za šíjí nebo sedlo moc hluboko).
 */
function passSaddle(
  heights: Float32Array,
  size: number,
  spur: SpurPlan,
  saddleM: number,
  knobM: number,
): PassSaddle | null {
  const H = PASS_HILL;
  const start = SPUR.halfLength + SPUR.neckLength;
  const neckEnd = spur.top - SPUR.neckFallM * SPUR.neckLength;
  const level = spur.top - saddleM;
  const at = (neckEnd - level) / H.saddleFallM;
  const knobTop = spur.top + knobM;
  const saddle = { at, level, knobAt: at + (knobTop - level) / H.saddleRiseM, knobTop };
  let low = spur.top;
  for (let d = 0; ; d += 0.5) {
    const x = spur.center.x + spur.dir.x * (start + d);
    const y = spur.center.y + spur.dir.y * (start + d);
    if (x < 0 || y < 0 || x > size - 1 || y > size - 1) return null;
    const shaped = Math.max(heightAtCell(heights, size, x, y), saddleCrestLine(spur, saddle, d));
    if (shaped >= spur.top) break;
    low = Math.min(low, shaped);
  }
  const drop = spur.top - low;
  return drop >= H.saddleDropM[0] && drop <= H.saddleDropM[1] ? saddle : null;
}

/** Hřbet se sedlem a kopec za šíjí do terénu (jen zvedne; vodu, louky vsi a okolí vody nemění). */
function sculptSaddle(terrain: Terrain, spur: SpurPlan, saddle: PassSaddle): void {
  const { size, heights, water, villageSite: village } = terrain;
  const waterDistance = distanceToMask(water, size);
  const { min } = reliefOf(heights);
  const reach =
    SPUR.halfLength +
    SPUR.neckLength +
    saddle.knobAt +
    KNOB_ROUND_CELLS +
    Math.max(0, saddle.knobTop - min) / SPUR.fallM +
    1;
  const box = (c: number): [number, number] => [
    Math.max(0, Math.floor(c - reach)),
    Math.min(size - 1, Math.ceil(c + reach)),
  ];
  const [x0, x1] = box(spur.center.x);
  const [y0, y1] = box(spur.center.y);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * size + x;
      if (water[i]) continue;
      const shape = saddleShape(spur, saddle, x, y);
      const h = heights[i]!;
      if (shape <= h) continue;
      heights[i] = h + (shape - h) * reliefKeep(x, y, village, waterDistance[i]!);
    }
  }
}

/** Vzdálenosti od vody pro ostrožnu průsmyku (políčka): od toku a od jakékoli vody (i tůní). */
interface HillWater {
  readonly stream: Float32Array;
  readonly any: Float32Array;
}

/**
 * Vejde se ostrožna se sedlem? Tvar zkusí na kopii výšek. Boky ostrožny dno údolí nezvednou
 * (do `MOUNTAIN_PASS.floorWideCells` od toku nejvýš o `floorRaiseM`) a u ostatní vody nejvýš
 * o `waterSlope` na políčko od ní (tůňka ani pramen nezůstanou v jámě). Okraj zůstane nejvyšší
 * (`sculptPass`): u žádného změněného políčka v pásu `edgeBandCells` u okraje průlomu terén
 * k okraji neklesá a v rozích (`cornerCells` od bočního okraje, do `PASS_HILL.cornerBandCells` od
 * okraje průlomu) neklesá k bočnímu okraji.
 */
function passHillFits(terrain: Terrain, plan: PassPlan, hill: PassHill, water: HillWater): boolean {
  const { size, heights } = terrain;
  const P = MOUNTAIN_PASS;
  const H = PASS_HILL;
  const shaped = heights.slice();
  sculptPassHill({ ...terrain, heights: shaped }, hill);
  for (let i = 0; i < shaped.length; i++) {
    const raise = shaped[i]! - heights[i]!;
    if (raise <= H.floorRaiseM) continue;
    if (water.stream[i]! < P.floorWideCells) return false;
    if (raise > H.floorRaiseM + H.waterSlope * CELL_SIZE_M * (water.any[i]! - 1)) return false;
  }
  sculptSaddle({ ...terrain, heights: shaped }, hill.spur, hill.saddle);
  const at = (u: number, v: number): number => {
    const c = edgeCell(plan.side, u, v, size);
    return shaped[c.y * size + c.x]!;
  };
  // Výška políčka (u, v) nejvýš výška políčka blíž okraji (`toU`, `toV`).
  const falls = (u: number, v: number, toU: number, toV: number): boolean =>
    at(u, v) > at(toU, toV) + 1e-3;
  for (let i = 0; i < shaped.length; i++) {
    if (shaped[i] === heights[i]) continue;
    const { u, v } = edgeCoordinates(plan.side, i % size, Math.floor(i / size), size);
    if (v >= 1 && v <= P.edgeBandCells && falls(u, v, u, v - 1)) return false;
    if (v < P.edgeBandCells && falls(u, v + 1, u, v)) return false;
    for (const [corner, dir] of [
      [0, 1],
      [size - 1, -1],
    ] as const) {
      const k = v <= H.cornerBandCells ? (u - corner) * dir : -1;
      if (k >= 1 && k <= P.cornerCells && falls(u, v, u - dir, v)) return false;
      if (k >= 0 && k < P.cornerCells && falls(u + dir, v, u, v)) return false;
    }
  }
  return true;
}

/**
 * Ostrožna průsmyku (`PASS_HILL`) nejblíž kotlině vsi, kde se vejde: body osy potoka od místa
 * nejblíž vsi proti proudu k průlomu (po políčku), u každého směry šíje `turnDeg`, střed plošiny
 * od dna údolí dál (`spurFit`, plošina celá za rovinou vsi má přednost) a výšky plošiny od
 * losované po `heightStepM`; projde místo se sedlem za šíjí (`passSaddle`), jehož boky nezvednou
 * dno údolí a okraj zůstane nejvyšší (`passHillFits`). Napřed na vyšším
 * terénu (první `massShare`), pak i na nižším. Mění terén na místě (`placePassHill`); když se
 * ostrožna nevejde, terén zůstane – pokus neprojde kontrolou typu.
 */
function addPassHill(terrain: Terrain, plan: PassPlan, random: Random): void {
  const { size, stream, heights, water, villageSite: village } = terrain;
  if (stream.length < 2) return;
  const H = PASS_HILL;
  const preferred = range(random, H.heightM);
  const saddleM = range(random, H.saddleM);
  const knobM = range(random, H.knobM);
  const rockM = range(random, H.rockM);
  // Výšky plošiny k vyzkoušení: losovaná napřed, pak střídavě vyšší a nižší po `heightStepM`.
  const heightsM = [preferred];
  for (let k = 1; k * H.heightStepM <= H.heightM[1] - H.heightM[0]; k++) {
    for (const h of [preferred + k * H.heightStepM, preferred - k * H.heightStepM]) {
      if (h >= H.heightM[0] && h <= H.heightM[1]) heightsM.push(h);
    }
  }
  // Plošina od vody: dno údolí, svah plošiny a rezerva.
  const gap = Math.max(
    SPUR.otherWaterCells,
    MOUNTAIN_PASS.floorWideCells + H.rockM[0] / H.faceFallM + H.floorMarginCells,
  );
  const waterDistance = distanceToMask(water, size);
  const hillWater: HillWater = {
    stream: distanceToMask(flowingWater(water, size, terrain.wetlands, terrain.springs), size),
    any: waterDistance,
  };
  const region = landRegion(water, size, village);
  const villageDistance = (p: { x: number; y: number }): number =>
    length2(p.x - village.x, p.y - village.y);
  // Konec údolí průsmyku – bod osy nejblíž vsi (dál po proudu je kotlina vsi).
  let end = 0;
  stream.forEach((p, k) => {
    if (villageDistance(p) < villageDistance(stream[end]!)) end = k;
  });
  const nearest = (c: { x: number; y: number }): (typeof stream)[number] => {
    let best = stream[0]!;
    for (const q of stream) {
      if (length2(q.x - c.x, q.y - c.y) < length2(best.x - c.x, best.y - c.y)) best = q;
    }
    return best;
  };
  type Found = PassHill;
  // První ostrožna, která se vejde celá za rovinu vsi (`'full'`); jinou si zapamatuje (`partial`).
  const found: { partial: Found | null } = { partial: null };
  const searchHill = (massShare: number): Found | null => {
    // Po políčku (dva body osy) od konce údolí proti proudu.
    for (let k = end; k >= 0; k -= 2) {
      const p = stream[k]!;
      const along = directionAlong(stream, k, 4);
      for (const side of [1, -1] as const) {
        const half = side > 0 ? p.halfWidthLeft : p.halfWidthRight;
        const normal = { x: -along.y * side, y: along.x * side };
        for (const turn of H.turnDeg) {
          const a = (turn * Math.PI) / 180;
          // Natočení proti proudu – do vyšší části masivu u průlomu.
          const dir = {
            x: normal.x * detCos(a) - along.x * detSin(a),
            y: normal.y * detCos(a) - along.y * detSin(a),
          };
          const near = half + gap + SPUR.halfLength;
          for (let d = near; d <= near + H.backCells; d++) {
            const center = { x: p.x + dir.x * d, y: p.y + dir.y * d };
            const cx = Math.round(center.x);
            const cy = Math.round(center.y);
            // Jen na straně potoka se vsí a stezkou (souš spojená se vsí).
            if (cx < 0 || cy < 0 || cx >= size || cy >= size || !region[cy * size + cx]) break;
            const toStream = nearest(center);
            const reference = toStream.level;
            const across = length2(toStream.x - center.x, toStream.y - center.y);
            const front = {
              x: (toStream.x - center.x) / across,
              y: (toStream.y - center.y) / across,
            };
            const ground = heightAtCell(heights, size, center.x, center.y);
            for (const heightM of heightsM) {
              // Kopec předhůří: pod středem plošiny je terén aspoň do `massShare` výšky.
              if (ground < reference + heightM * massShare) continue;
              const fit = spurFit(terrain, waterDistance, center, dir, gap);
              if (!fit) continue;
              const spur: SpurPlan = {
                kind: 'mountain-pass',
                center,
                dir,
                top: reference + heightM,
                reference,
                ridgeFallM: H.saddleFallM,
              };
              // Za šíjí sedlo a pak vyšší terén (masiv nebo vyšší kopec předhůří).
              const saddle = passSaddle(heights, size, spur, saddleM, knobM);
              if (!saddle) continue;
              const hill: PassHill = { spur, saddle, front, rockM };
              if (!passHillFits(terrain, plan, hill, hillWater)) continue;
              if (fit === 'full') return hill;
              found.partial ??= hill;
            }
          }
        }
      }
    }
    return null;
  };
  // Nejdřív plošina na vyšším terénu (méně úrodné půdy pod ní), pak i na nižším kopci předhůří.
  for (const massShare of H.massShare) {
    const full = searchHill(massShare);
    if (full) {
      placePassHill(terrain, full);
      return;
    }
  }
  if (found.partial) placePassHill(terrain, found.partial);
}

/**
 * Stezka přes průsmyk: od bodu stezky v průlomu údolím dolů ke vsi, kolem ní (nejblíž 150 m – bod
 * obejití jako u brodu) a dál k okraji za vsí; po souši na straně vsi, mimo břehy.
 */
function passRoute(l: Landscape, plan: PassPlan): WorldPoint[] | null {
  const { size } = l;
  // stezka jde po souši – tůňky mokřadů a pramenišť obchází (voda povrchu, ne jen toky)
  const water = l.surface.map((v) => (v === WATER ? 1 : 0));
  const nearWater = distanceToMask(water, size);
  const village = l.villageSite;
  const region = landRegion(water, size, village);
  const cellCost = trailCellCost(l);
  // plošinu ostrožny v ústí průsmyku stezka obejde – vede údolím pod ní
  const plateau = spurPlateauMask(l);
  const allowed = (i: number): boolean => {
    if (!region[i] || water[i] || plateau[i] || nearWater[i]! < 1.5) return false;
    const c = cellXY(i, size);
    return length2(c.x - village.x, c.y - village.y) >= VILLAGE_ROUTE.villageMinCells;
  };
  const e = edgeCell(plan.side, plan.t, 0, size);
  const edge = e.y * size + e.x;
  if (!allowed(edge)) return null;
  const pass = villageBypass(size, village, e, allowed);
  if (pass < 0) return null;
  const down = routeLeg(size, edge, allowed, cellCost, (i) => i === pass);
  // Za obejitím dál od průsmyku – k okraji za vsí, jinak k jakémukoli okraji.
  const ux = village.x - e.x;
  const uy = village.y - e.y;
  const border = (i: number): boolean => onBorder(i, size) && i !== edge;
  const beyond = (i: number): boolean => {
    const c = cellXY(i, size);
    return border(i) && (c.x - village.x) * ux + (c.y - village.y) * uy > 0;
  };
  const onward =
    routeLeg(size, pass, allowed, cellCost, beyond) ??
    routeLeg(size, pass, allowed, cellCost, border);
  if (!down || !onward) return null;
  const cells = [...down, ...onward.slice(1)];
  const line = lineToEdges(
    l,
    smoothLine(
      cells.map((i) => cellWorld(l, i)),
      2,
    ),
  );
  const v = tileCenterWorld(l, village.x, village.y);
  return lineKeepsAway(line, v, VILLAGE_ROUTE.villageMinM) ? line : null;
}

/** Prvky průsmyku: průlom (s osou hřbetu obou masivů), stezka jím a ostrožna v ústí. */
export function mountainPassSites(l: Landscape): PremiumSite[] | null {
  const plan = passPlan(passInputOf(l));
  if (!plan) return null;
  const pass = passSite(l, plan);
  const hill = pass ? promontorySite(l, 'mountain-pass') : null;
  if (!pass || !hill) return null;
  const route = passRoute(l, plan);
  if (!route) return null;
  const middle = route[Math.floor(route.length / 2)]!;
  return [pass, { kind: 'route', x: middle[0], z: middle[1], line: route }, hill];
}

/**
 * Průlom jako prvek typu – bod stezky kousek od okraje, osa = nejvyšší místo každého masivu na
 * okraji, průlom, nejvyšší místo druhého. Jen když jsou oba masivy (pás `massBandCells` od okraje,
 * aspoň `massGapCells` od pramene a bodu stezky) aspoň `minRiseM` nad dnem průlomu, jinak null.
 */
function passSite(l: Landscape, plan: PassPlan): PremiumSite | null {
  const { size, heights } = l;
  const P = MOUNTAIN_PASS;
  const { side, t } = plan;
  const b = edgeCell(side, t, 0, size);
  const floor = heights[b.y * size + b.x]!;
  const low = Math.min(t, plan.source) - P.massGapCells;
  const high = Math.max(t, plan.source) + P.massGapCells;
  const tops: { x: number; y: number }[] = [];
  for (const [from, to] of [
    [0, low],
    [high, size - 1],
  ] as const) {
    let top: { x: number; y: number; h: number } | null = null;
    for (let u = from; u <= to; u++) {
      for (let v = 0; v <= P.massBandCells; v++) {
        const c = edgeCell(side, u, v, size);
        const h = heights[c.y * size + c.x]!;
        if (!top || h > top.h) top = { ...c, h };
      }
    }
    if (!top || top.h - floor < P.minRiseM) return null;
    tops.push(top);
  }
  const s = edgeCell(side, t, 2, size);
  const [x, z] = cellPointWorld(l, s.x, s.y);
  return {
    kind: 'pass',
    x,
    z,
    line: [
      cellPointWorld(l, tops[0]!.x, tops[0]!.y),
      [x, z],
      cellPointWorld(l, tops[1]!.x, tops[1]!.y),
    ],
  };
}

/**
 * Terén průsmyku podle plánu (prémiový průchod – `mountain-pass.ts`): masivy s předhůřím
 * a ostrožna se sedlem, každé z vlastního seedu.
 */
export function sculptMountainPass(
  terrain: Terrain,
  plan: PassPlan,
  ctx: PremiumPassContext,
): void {
  sculptPass(
    terrain,
    plan,
    createRandom(deriveSeed(ctx.seed, 'mountain-pass')),
    createRandom(deriveSeed(ctx.seed, 'pass-foothills')),
  );
  addPassHill(terrain, plan, createRandom(deriveSeed(ctx.seed, 'pass-hill')));
}

/** Vstup míst assetů průsmyku: voda, místo vsi, výšky s přesností prohlížeče a ostrožny. */
export interface PassAssetInput extends PlanInput {
  readonly heights: Float32Array;
  readonly promontories: readonly Promontory[];
}

/** Vstup z hotové krajiny (krajina s přesností prohlížeče – `transferPrecision`). */
export function passAssetInputOf(l: Landscape): PassAssetInput {
  return { ...planInputOf(l), heights: l.heights, promontories: promontoriesOf(l) };
}

/** Vstup z terénu při generování – výšky zaokrouhlené jako v hotové krajině. */
export function passAssetInputOfTerrain(terrain: Terrain): PassAssetInput {
  return {
    ...planInputOfTerrain(terrain),
    heights: transferHeights(terrain.heights),
    promontories: terrain.promontories ?? [],
  };
}

/**
 * Kopce průsmyku, kde leží jeho assety (návrh Clauda – premium-landscapes.md, Horské assety
 * průsmyku): kopce předhůří a masivy aspoň `minAboveM` nad místem pro vesnici, dál než louky vsi
 * (`MOUNTAIN_PASS.meadowCells[0]`), mimo dno údolí se stezkou (`waterCells` od toku), mimo
 * ostrožnu (`hillCells` od středu plošiny, `neckCells` od šíje) a `edgeCells` od okraje mapy.
 */
export const PASS_ASSETS = {
  minAboveM: 10,
  /** Les na kopcích u vsi (`woods` – brtě) stačí tolik m nad vsí. */
  woodsAboveM: 5,
  waterCells: 8,
  hillCells: 12,
  neckCells: 6,
  edgeCells: 2,
} as const;

/**
 * Maska kopců průsmyku (1 = asset smí ležet) – na straně potoka se vsí; s `anySide` na obou,
 * s `woods` i blíž než louky vsi a nižší (`woodsAboveM` – les na kopcích u vsi, brtě). Výška rozhoduje jen „aspoň tolik
 * nad vsí“ – snížení terénu jinde masku jen zmenší (lom průsmyku na tom stojí – `passQuarryPlan`).
 */
export function passHighland(
  input: PassAssetInput,
  { anySide = false, woods = false }: { anySide?: boolean; woods?: boolean } = {},
): Uint8Array {
  const { size, water, villageSite: village, heights } = input;
  const A = PASS_ASSETS;
  const waterDistance = distanceToMask(water, size);
  const region = anySide ? null : landRegion(water, size, village);
  const floor = heights[village.y * size + village.x]! + (woods ? A.woodsAboveM : A.minAboveM);
  const hills = input.promontories.filter((p) => !STREAM_PROMONTORY_KINDS.includes(p.kind));
  const mask = new Uint8Array(size * size);
  for (let i = 0; i < mask.length; i++) {
    if (region && !region[i]) continue;
    if (waterDistance[i]! < A.waterCells || heights[i]! < floor) continue;
    const { x, y } = cellXY(i, size);
    if (Math.min(x, y, size - 1 - x, size - 1 - y) < A.edgeCells) continue;
    const meadows = woods ? 0 : MOUNTAIN_PASS.meadowCells[0];
    if (length2(x - village.x, y - village.y) < meadows) continue;
    const nearHill = hills.some(
      (p) =>
        length2(x - p.center.x, y - p.center.y) < A.hillCells ||
        p.neck.some((q) => length2(x - q.x, y - q.y) < A.neckCells),
    );
    if (!nearHill) mask[i] = 1;
  }
  return mask;
}

// ── Horský průsmyk na kostře (premium: 2) ────────────────────────────────────────────────────

/**
 * Průsmyk na kostře (world-skeleton.md – Mapa z kostry, prémie na kostře): průlom u bodu stezky
 * kostry, který je na své straně mapy sám (`passEntryTrails`; terén typu ho losuje a pramen dá
 * `trailGapCells` od něj ke středu strany – `skeletonTerrainOptions`), takže stezka kostry vstupuje
 * průlomem a údolím vede ke vsi. Bod stezky průlomu se pozná podle pramene; ostatní body stezky
 * na okraji dostanou údolí (`ports`). Čistá funkce vody, místa vsi, pramene a výřezu; null =
 * výřez s řekou, pramen není u bodu stezky nebo ves u okraje.
 */
export function skeletonPassPlan(input: PassInput, slice: SkeletonSlice): PassPlan | null {
  if (slice.rivers.length > 0) return null;
  const edge = sourceEdge(input);
  if (!edge || !villageFar(input, edge.side)) return null;
  const { size } = input;
  const entry = passEntryTrails(slice, size, MOUNTAIN_PASS.cornerGapCells).find((trail) => {
    const p = trailEdgePoint(trail, size);
    return p.side === edge.side && Math.abs(p.along - edge.along) === MOUNTAIN_PASS.trailGapCells;
  });
  if (!entry) return null;
  const plan: PassPlan = {
    side: edge.side,
    t: trailEdgePoint(entry, size).along,
    source: edge.along,
    ports: slice.trails.filter((t) => t !== entry).map((t) => portTile(t.side, t.at, size)),
  };
  // Brána u hor: na straně průlomu jsou masivy průsmyku místo stěny, ostatní strany stěnu mají.
  const walls = (slice.mountains ?? []).map(edgeSideOf).filter((side) => side !== edge.side);
  return walls.length > 0 ? { ...plan, walls } : plan;
}

/**
 * Prvky průsmyku na kostře: průlom (oba masivy aspoň `minRiseM` nad ním), stezka kostry
 * (`skeletonRoute`, ne vlastní stezka), která vede do `routeBreachCells` od průlomu, a ostrožna
 * v ústí (`PASS_HILL` – stezka kostry plošiny obchází).
 */
export function skeletonMountainPassSites(l: Landscape): PremiumSite[] | null {
  const plan = l.skeleton ? skeletonPassPlan(passInputOf(l), l.skeleton) : null;
  const pass = plan ? passSite(l, plan) : null;
  const hill = pass ? promontorySite(l, 'mountain-pass') : null;
  const route = hill ? skeletonRoute(l) : null;
  const trail = route ? skeletonRouteSite(route) : null;
  if (!pass || !hill || !trail) return null;
  const breach = { x: pass.x, z: pass.z };
  if (lineKeepsAway(trail.line!, breach, MOUNTAIN_PASS.routeBreachCells * l.cellSizeM)) {
    return null;
  }
  return [pass, trail, hill];
}
