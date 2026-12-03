import {
  length2,
  SLOPE_GRID_PER_TILE,
  STEEP_SLOPE,
  slopeGridHeight,
  type CliffQuery,
  type Landscape,
} from '@bohemia/game';
import { HEIGHT_SCALE } from './constants';
import type { DecorModel, DecorPlacement } from './decor-placement';

/**
 * Členitý sráz ve scéně (landscape.md – Sráz je skála, tvar; Martin 1. 12. 2026: „V Česku
 * obvykle takhle hladké skalní stěny nejsou.“; návrh Clauda – kaňony Vltavy, Sázavy a Berounky,
 * Český kras, skalní města): herní výšky zůstávají, scéna na srázu (sklon nad `STEEP_SLOPE`)
 * posune body sítě svisle – sráz se rozláme na žebra a věže oddělené žleby a rozsedlinami, má
 * stupně a římsy po vrstevnici a dole ve žlebech suťové kužely.
 *
 * - Váha reliéfu je 0 do `fadePoints[0]` bodů sítě od nejbližšího bodu mimo sráz a plná od
 *   `fadePoints[1]` – co stojí mimo sráz (stromy okraje lesa, kameny, cesty, stavby), sedí na
 *   nezměněném terénu.
 * - Žebra: šum (dvě oktávy `ribM` m) zprůměrovaný po spádnici ± `ribReachM` m – žebro a žleb
 *   běží dolů po svahu; kontrast `ribEdge` (směrodatné odchylky šumu) dělá z žeber věže se
 *   strmými boky (asi čtvrtina srázu) a mezi nimi širší žleby a rozsedliny. Vrstevnice se posune vodorovně až o ± `ribShiftM` m (nejvýš podíl
 *   `ribShare` šířky srázu po spádnici), svisle tedy sklon × posun.
 * - Stupně: výšky po `stepM` m (herní) se sklopí do schodů (stupeň `stepRiser` délky, zbytek
 *   římsa) z podílu `stepShare`; na velmi strmé stěně (sklon `stepSlope`) slábnou – síť (bod po
 *   3,75 m) by je nevykreslila. Hrana stupně se vlní (`stepWaveM`).
 * - Suťové kužely: od podílu `coneFrom` šířky srázu dolů se žleb zvedne v kužel (až `coneShiftM`
 *   m posunu vrstevnice).
 * - U vody se terén nesníží pod hladinu + `waterMarginM`; skalní stěny masivu (`CLIFF_JAG`,
 *   `CLIFF_RELIEF`) mají vlastní tvar – v jejich pásu reliéf mizí.
 */
export const STEEP_RELIEF = {
  fadePoints: [1.5, 3.5],
  ribM: [26, 13],
  ribReachM: 16,
  ribEdge: [-0.3, 0.8],
  ribShiftM: 14,
  ribShare: 0.35,
  stepM: 6,
  stepRiser: 0.4,
  stepShare: 0.75,
  stepSlope: [0.8, 1.4],
  stepWaveM: 70,
  coneFrom: 0.6,
  coneShiftM: 3.5,
  waterMarginM: 0.3,
} as const;

/** Reliéf srázu po bodech sítě scény (jen body srázu s váhou > 0). */
export interface SteepRelief {
  /** Indexy bodů sítě. */
  points: Int32Array;
  /** Váha reliéfu 0–1. */
  weight: Float32Array;
  /** Žebro 0–1: 1 věž a žebro, 0 žleb a rozsedlina. */
  rib: Float32Array;
  /** Poloha napříč srázem po spádnici: 0 horní hrana, 1 pata. */
  across: Float32Array;
  /** Šířka srázu po spádnici (m). */
  bandM: Float32Array;
  /** Směr dolů po spádnici (jednotkový, světové x a z). */
  downX: Float32Array;
  downZ: Float32Array;
  /** Herní sklon (m/m). */
  slope: Float32Array;
  /** Seed šumu (vrstva překážek krajiny) – i pro skály srázu. */
  seed: number;
}

/**
 * Posune body sítě scény na srázu (`STEEP_RELIEF`) – mřížka sítě je mřížka sklonu herního jádra
 * (`SLOPE_GRID_PER_TILE` = body na políčko), sráz se tedy pozná stejně jako `isSteepAt`.
 */
export function roughenSteepSlopes(
  l: Landscape,
  heights: Float32Array,
  waterLevel: Float32Array,
  resolution: number,
  cliffs: CliffQuery,
  origin: { worldX: number; worldZ: number },
  step: number,
): SteepRelief | null {
  const R = STEEP_RELIEF;
  const n = resolution;
  if ((l.size - 1) * SLOPE_GRID_PER_TILE + 1 !== n) return null;
  // výšky mřížky sklonu jednou – sklon pak stejnými operacemi jako slopeAtGrid (mimo mřížku
  // se bod ořízne na kraj), tedy stejný sráz jako isSteepAt
  const grid = new Float64Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) grid[j * n + i] = slopeGridHeight(l, i, j);
  }
  const at = (i: number, j: number): number =>
    grid[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))]!;
  const gradient = (i: number, j: number): { gx: number; gz: number } => ({
    gx: (at(i + 1, j) - at(i - 1, j)) / (2 * step),
    gz: (at(i, j + 1) - at(i, j - 1)) / (2 * step),
  });
  const steep = new Uint8Array(n * n);
  let any = false;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const { gx, gz } = gradient(i, j);
      if (length2(gx, gz) > STEEP_SLOPE) {
        steep[j * n + i] = 1;
        any = true;
      }
    }
  }
  if (!any) return null;
  const dist = chamferDistance(steep, n);
  const list: number[] = [];
  for (let v = 0; v < n * n; v++) if (dist[v]! > R.fadePoints[0]) list.push(v);
  const count = list.length;
  const seed = (l.obstacleLayer?.seed ?? 0) % 9973;
  const relief: SteepRelief = {
    points: Int32Array.from(list),
    weight: new Float32Array(count),
    rib: new Float32Array(count),
    across: new Float32Array(count),
    bandM: new Float32Array(count),
    downX: new Float32Array(count),
    downZ: new Float32Array(count),
    slope: new Float32Array(count),
    seed,
  };
  const raw = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    const v = list[k]!;
    const i = v % n;
    const j = (v - i) / n;
    // spád po herních výškách (jako slopeAtGrid)
    const { gx, gz } = gradient(i, j);
    const slope = Math.hypot(gx, gz);
    const dx = slope > 0 ? -gx / slope : 0;
    const dz = slope > 0 ? -gz / slope : 0;
    const up = marchSteep(steep, n, i, j, -dx, -dz);
    const down = marchSteep(steep, n, i, j, dx, dz);
    const x = origin.worldX + i * step;
    const z = origin.worldZ + j * step;
    let rib = 0;
    const samples = 4;
    for (let s = -samples; s <= samples; s++) {
      const t = (s / samples) * R.ribReachM;
      const px = x + dx * t;
      const pz = z + dz * t;
      rib +=
        0.75 * valueNoise(px / R.ribM[0], pz / R.ribM[0], seed) +
        0.25 * valueNoise(px / R.ribM[1] + 17.3, pz / R.ribM[1] - 4.1, seed + 1);
    }
    raw[k] = rib / (2 * samples + 1);
    relief.weight[k] = smoothstep(R.fadePoints[0], R.fadePoints[1], dist[v]!);
    relief.across[k] = up / Math.max(up + down, 1e-6);
    relief.bandM[k] = (up + down) * step;
    relief.downX[k] = dx;
    relief.downZ[k] = dz;
    relief.slope[k] = slope;
  }
  // kontrast žeber podle rozptylu na tomto srázu – podíl věží a žlebů nezávisí na mapě
  let mean = 0;
  for (let k = 0; k < count; k++) mean += raw[k]!;
  mean /= Math.max(count, 1);
  let variance = 0;
  for (let k = 0; k < count; k++) variance += (raw[k]! - mean) ** 2;
  const sd = Math.sqrt(variance / Math.max(count, 1)) || 1;
  for (let k = 0; k < count; k++) {
    relief.rib[k] = smoothstep(R.ribEdge[0], R.ribEdge[1], (raw[k]! - mean) / sd);
  }

  // žebra a žleby (dole ve žlebu suťový kužel) – zdvih bodu, pak jednou vyhladit (věž bez špičky)
  const lift = new Float32Array(n * n);
  for (let k = 0; k < count; k++) {
    const v = list[k]!;
    const i = v % n;
    const j = (v - i) / n;
    const wall = cliffs.at(origin.worldX + i * step, origin.worldZ + j * step);
    const w =
      relief.weight[k]! * (wall ? 1 - wall.weight * (1 - smoothstep(0.7, 1, Math.abs(wall.u))) : 1);
    relief.weight[k] = w;
    if (w <= 0) continue;
    const rib = relief.rib[k]!;
    const reach = Math.min(R.ribShiftM, R.ribShare * relief.bandM[k]!);
    const cone = smoothstep(R.coneFrom, 1, relief.across[k]!);
    const shift =
      (2 * rib - 1) * reach * (1 - cone) + cone * Math.min(R.coneShiftM, reach) * (1 - rib);
    lift[v] = w * relief.slope[k]! * shift;
  }
  for (let k = 0; k < count; k++) {
    const w = relief.weight[k]!;
    if (w <= 0) continue;
    const v = list[k]!;
    const i = v % n;
    const j = (v - i) / n;
    const x = origin.worldX + i * step;
    const z = origin.worldZ + j * step;
    let sum = 0;
    let total = 0;
    for (let b = -1; b <= 1; b++) {
      for (let a = -1; a <= 1; a++) {
        if (i + a < 0 || j + b < 0 || i + a >= n || j + b >= n) continue;
        const kw = (2 - Math.abs(a)) * (2 - Math.abs(b));
        sum += kw * lift[v + b * n + a]!;
        total += kw;
      }
    }
    const h0 = heights[v]!;
    const h1 = h0 + (sum / total) * Math.min(1, 3 * w);
    // stupně a římsy po vrstevnici (střed schodu na průměru – sráz se nesníží ani nezvedne)
    const slope = relief.slope[k]!;
    const cone = smoothstep(R.coneFrom, 1, relief.across[k]!);
    const T = R.stepM;
    const phase = valueNoise(x / R.stepWaveM, z / R.stepWaveM, seed + 2);
    const hh = h1 / T + phase;
    const level = Math.floor(hh);
    const t = hh - level;
    const stair = (level + smoothstep(1 - R.stepRiser, 1, t) - phase + (1 - R.stepRiser) / 2) * T;
    const steps =
      R.stepShare * w * (1 - smoothstep(R.stepSlope[0], R.stepSlope[1], slope)) * (1 - cone);
    let h = h1 + (stair - h1) * steps;
    const water = waterLevel[v]!;
    if (Number.isFinite(water)) {
      const lowest = water + R.waterMarginM;
      h = h0 >= lowest ? Math.max(h, lowest) : h0;
    }
    heights[v] = h;
  }
  return relief;
}

/** Vzdálenost (v bodech sítě, 8-okolí) od nejbližšího bodu mimo sráz. */
function chamferDistance(steep: Uint8Array, n: number): Float32Array {
  const d = new Float32Array(n * n);
  for (let v = 0; v < n * n; v++) d[v] = steep[v] ? 1e9 : 0;
  const D = Math.SQRT2;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = j * n + i;
      if (d[v] === 0) continue;
      let m = d[v]!;
      if (i > 0) m = Math.min(m, d[v - 1]! + 1);
      if (j > 0) {
        m = Math.min(m, d[v - n]! + 1);
        if (i > 0) m = Math.min(m, d[v - n - 1]! + D);
        if (i < n - 1) m = Math.min(m, d[v - n + 1]! + D);
      }
      d[v] = m;
    }
  }
  for (let j = n - 1; j >= 0; j--) {
    for (let i = n - 1; i >= 0; i--) {
      const v = j * n + i;
      if (d[v] === 0) continue;
      let m = d[v]!;
      if (i < n - 1) m = Math.min(m, d[v + 1]! + 1);
      if (j < n - 1) {
        m = Math.min(m, d[v + n]! + 1);
        if (i < n - 1) m = Math.min(m, d[v + n + 1]! + D);
        if (i > 0) m = Math.min(m, d[v + n - 1]! + D);
      }
      d[v] = m;
    }
  }
  return d;
}

/** Délka (v bodech sítě) od bodu po okraj srázu ve směru (dx, dz) – po půl bodu, nejvýš 40 bodů. */
function marchSteep(
  steep: Uint8Array,
  n: number,
  i: number,
  j: number,
  dx: number,
  dz: number,
): number {
  for (let t = 0.5; t <= 40; t += 0.5) {
    const ci = Math.round(i + dx * t);
    const cj = Math.round(j + dz * t);
    if (ci < 0 || cj < 0 || ci >= n || cj >= n || !steep[cj * n + ci]) return t - 0.25;
  }
  return 40;
}

/** Hash celočíselného bodu a seedu → [0, 1). */
function hash2(x: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Hodnotový šum 0–1 (hladký, kvintická interpolace). */
function valueNoise(x: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(xi, zi, seed);
  const b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed);
  const d = hash2(xi + 1, zi + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Skály srázu (landscape.md – Sráz je skála, tvar; návrh Clauda): modely skal z 0 A.D. rozbijí
 * obrys, kde síť scény (bod po 3,75 m) nestačí – jen vzhled scény, ne vrstva překážek. Na mřížce
 * po `latticePoints` bodech sítě se los ze seedu rozhodne podle místa na srázu: skalní věže na
 * horní hraně věží a žeber (výchozy nad hranou), skalní hřbety po vrstevnici na žebrech
 * uprostřed a balvany s mechem dole ve žlebech – tři modely, tedy tři draw cally navíc. Skála stojí skoro svisle a je zabořená podle
 * sklonu terénu pod ní (`sinkM`), aby ze svahu nevisela.
 */
export const STEEP_ROCKS = {
  latticePoints: 2,
  minWeight: 0.5,
  tower: { share: 0.22, across: 0.35, rib: 0.6, scale: [1.3, 2.1] },
  ridge: { share: 0.1, across: [0.25, 0.75], rib: 0.45, scale: [1.4, 2.4] },
  scree: { share: 0.14, across: 0.6, rib: 0.4, scale: [0.9, 1.7] },
} as const;

/** Poloměr půdorysu modelu skály při měřítku 1 (m ve scéně) – kvůli zabořené patě. */
const ROCK_RADIUS: Partial<Record<DecorModel, number>> = {
  'rock-tower': 1.7,
  'rock-ridge': 1.9,
  'rock-moss-2': 1.8,
};

/** Modely skal srázu – skupina `cliff` (vlastní mesh bez id, decorations.ts). */
export function steepRockDecor(surface: {
  steep?: SteepRelief | null;
  resolution: number;
  position(v: number): { x: number; z: number };
  heightAt(x: number, z: number): number;
}): DecorPlacement[] {
  const relief = surface.steep;
  if (!relief) return [];
  const S = STEEP_ROCKS;
  const n = surface.resolution;
  const result: DecorPlacement[] = [];
  for (let k = 0; k < relief.points.length; k++) {
    const v = relief.points[k]!;
    const i = v % n;
    const j = (v - i) / n;
    if (i % S.latticePoints !== 0 || j % S.latticePoints !== 0) continue;
    if (relief.weight[k]! < S.minWeight) continue;
    const across = relief.across[k]!;
    const rib = relief.rib[k]!;
    const pick = hash2(i, j, relief.seed + 31);
    let model: DecorModel | null = null;
    let scale: readonly [number, number] = S.scree.scale;
    if (across < S.tower.across && rib > S.tower.rib && pick < S.tower.share) {
      model = 'rock-tower';
      scale = S.tower.scale;
    } else if (
      across > S.ridge.across[0] &&
      across < S.ridge.across[1] &&
      rib > S.ridge.rib &&
      pick < S.ridge.share
    ) {
      model = 'rock-ridge';
      scale = S.ridge.scale;
    } else if (across > S.scree.across && rib < S.scree.rib && pick < S.scree.share) {
      model = 'rock-moss-2';
    }
    if (!model) continue;
    const { x: px, z: pz } = surface.position(v);
    // posun v buňce mřížky, ať skály nestojí v řadách
    const x = px + (hash2(i, j, relief.seed + 41) - 0.5) * 3;
    const z = pz + (hash2(i, j, relief.seed + 43) - 0.5) * 3;
    const e = 2;
    const sx = (surface.heightAt(x + e, z) - surface.heightAt(x - e, z)) / (2 * e);
    const sz = (surface.heightAt(x, z + e) - surface.heightAt(x, z - e)) / (2 * e);
    const sceneSlope = Math.min(2.2, Math.hypot(sx, sz) * HEIGHT_SCALE);
    // hřbet leží delší stranou po vrstevnici, ostatní natočené náhodně
    const rotationY =
      model === 'rock-ridge'
        ? Math.atan2(-relief.downZ[k]!, relief.downX[k]!) +
          (hash2(i, j, relief.seed + 47) - 0.5) * 0.6
        : hash2(i, j, relief.seed + 47) * Math.PI * 2;
    result.push({
      model,
      worldX: x,
      worldZ: z,
      rotationY,
      scale: scale[0] + (scale[1] - scale[0]) * hash2(i, j, relief.seed + 53),
      group: 'cliff',
      sinkM: 0.25 + 0.85 * (ROCK_RADIUS[model] ?? 1.5) * sceneSlope,
    });
  }
  return result;
}
