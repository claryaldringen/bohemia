import { springsOf, tileCenterWorld, wetlandsOf, type Landscape } from '@bohemia/game';
import { HEIGHT_SCALE } from './constants';
import { hash01 } from './smoke-schedule';

// Tůňky mokřadů a pramenišť ve scéně (landscape.md – Jezírka, mokřady a prameniště): tůňka je
// nepravidelná prohlubeň v terénu výškové sítě (`carveWetlands`) s hladinou ze stejného materiálu
// jako voda potoka (water.ts přidá `wetlandWaterPatch` do své sítě), stružka prameniště je tenká
// vodní blána kopírující terén. Jen vzhled – herní data krajiny se nemění.

/** Čísla vzhledu: poloměr tůňky (m), hloubka (jednotky výšky jako koryto potoka), břeh. */
export const WETLAND_WATER = {
  radiusM: 10,
  /** Okruh kolem středu, na kterém se hledá nejnižší místo pro hladinu (m). */
  ringM: 9,
  /** Nejhlubší místo pod hladinou (jednotky výšky, ×3 = metry). */
  depth: 0.45,
  /** Hladina pod okolním terénem (jednotky výšky, ≈ 0,3 m). */
  below: 0.1,
  /** Nejvíc, o kolik se terén v jednom bodě sklopí (jednotky výšky) – mísa je široká, žádná stěna. */
  maxCut: 0.8,
  /** Břeh – násobek poloměru, ve kterém terén plynule stoupá z hladiny do okolí. */
  bankTo: 2.2,
  /** Šířka stružky na každou stranu od osy (m), krok vzorků (m) a výška blány nad terénem (m). */
  rivuletHalfM: 0.9,
  rivuletStepM: 1,
  rivuletLiftM: 0.1,
  /** Úhlová členitost obrysu: násobek poloměru. */
  wobble: [0.1, 0.07, 0.04],
} as const;

export interface WetlandPond {
  x: number;
  z: number;
  /** Hladina (jednotky výšky). */
  level: number;
  phase: readonly [number, number, number];
}

export interface WetlandWaters {
  ponds: readonly WetlandPond[];
  /** Osy stružek pramenišť (body světa). */
  rivulets: readonly (readonly [number, number][])[];
}

/** Body stružky prameniště ve světě (středy políček), dvakrát zjemněné (Chaikin). */
export function springRivulet(
  l: Landscape,
  rivulet: readonly { x: number; y: number }[],
): [number, number][] {
  let points: [number, number][] = rivulet.map((c) => {
    const w = tileCenterWorld(l, c.x, c.y);
    return [w.x, w.z];
  });
  for (let pass = 0; pass < 2 && points.length > 2; pass++) {
    const next: [number, number][] = [points[0]!];
    for (let k = 0; k < points.length - 1; k++) {
      const [ax, az] = points[k]!;
      const [bx, bz] = points[k + 1]!;
      next.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25]);
      next.push([ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    next.push(points.at(-1)!);
    points = next;
  }
  return points;
}

/** Středy tůněk krajiny (mokřady i prameniště) ve světě; tůňky jednoho mokřadu mají společnou skupinu. */
export function pondCenters(l: Landscape): { x: number; z: number; group: number }[] {
  const out: { x: number; z: number; group: number }[] = [];
  wetlandsOf(l).forEach((w, k) => {
    for (const c of w.pools) out.push({ ...tileCenterWorld(l, c.x, c.y), group: k });
  });
  const base = wetlandsOf(l).length;
  springsOf(l).forEach((s, k) => {
    out.push({ ...tileCenterWorld(l, s.pool.x, s.pool.y), group: base + k });
  });
  return out;
}

/** Poloměr obrysu tůňky ve směru `angle` (m). */
export function pondRadius(pond: Pick<WetlandPond, 'phase'>, angle: number): number {
  const [a, b, c] = WETLAND_WATER.wobble;
  const [p, q, r] = pond.phase;
  return (
    WETLAND_WATER.radiusM *
    (1 + a * Math.sin(2 * angle + p) + b * Math.sin(3 * angle + q) + c * Math.sin(5 * angle + r))
  );
}

/**
 * Tůňky a stružky krajiny; `base(x, z)` je výška sítě terénu před úpravou. Hladina tůňky je
 * nejnižší místo kruhu kolem prohlubně (jedna pro celý mokřad – tůňky se slévají).
 */
export function wetlandWaters(l: Landscape, base: (x: number, z: number) => number): WetlandWaters {
  const centers = pondCenters(l);
  const levels = new Map<number, number>();
  const rings = centers.map((c) => {
    const heights: number[] = [];
    for (let s = 0; s < 24; s++) {
      const a = (s / 24) * Math.PI * 2;
      heights.push(
        base(c.x + Math.cos(a) * WETLAND_WATER.ringM, c.z + Math.sin(a) * WETLAND_WATER.ringM),
      );
    }
    const mean = heights.reduce((sum, h) => sum + h, 0) / heights.length;
    return Math.max(Math.min(...heights), mean - 0.4) - WETLAND_WATER.below;
  });
  centers.forEach((c, k) => {
    levels.set(c.group, Math.min(levels.get(c.group) ?? Infinity, rings[k]!));
  });
  const ponds = centers.map((c, k): WetlandPond => ({
    x: c.x,
    z: c.z,
    level: levels.get(c.group)!,
    phase: [
      hash01(k, 1, 1401) * Math.PI * 2,
      hash01(k, 2, 1401) * Math.PI * 2,
      hash01(k, 3, 1401) * Math.PI * 2,
    ],
  }));
  const rivulets = springsOf(l).map((s) => springRivulet(l, s.rivulet));
  return { ponds, rivulets };
}

/** Normalizovaná vzdálenost bodu od středu tůňky (1 = okraj hladiny). */
function pondDistance(pond: WetlandPond, x: number, z: number): number {
  const dx = x - pond.x;
  const dz = z - pond.z;
  return Math.hypot(dx, dz) / pondRadius(pond, Math.atan2(dz, dx));
}

/**
 * Sklopí terén výškové sítě do tůněk (mutuje `heights`): dno pod hladinou, na břehu terén
 * plynule stoupá do okolí. Nikdy nezvedá.
 */
export function carveWetlands(
  waters: WetlandWaters,
  heights: Float32Array,
  resolution: number,
  origin: { x: number; z: number },
  step: number,
): void {
  const reach = WETLAND_WATER.radiusM * 1.25 * WETLAND_WATER.bankTo;
  for (const pond of waters.ponds) {
    const i0 = Math.max(0, Math.floor((pond.x - reach - origin.x) / step));
    const i1 = Math.min(resolution - 1, Math.ceil((pond.x + reach - origin.x) / step));
    const j0 = Math.max(0, Math.floor((pond.z - reach - origin.z) / step));
    const j1 = Math.min(resolution - 1, Math.ceil((pond.z + reach - origin.z) / step));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = pondDistance(pond, origin.x + i * step, origin.z + j * step);
        if (d >= WETLAND_WATER.bankTo) continue;
        const v = j * resolution + i;
        const base = heights[v]!;
        let target: number;
        if (d < 1) target = pond.level - WETLAND_WATER.depth * (1 - d * d);
        else {
          const t = (d - 1) / (WETLAND_WATER.bankTo - 1);
          target = pond.level + (base - pond.level) * (t * t * (3 - 2 * t));
        }
        // na svahu se terén nesklápí do stěny: nejvýš o `maxCut` pod původní výšku
        heights[v] = Math.fround(Math.max(base - WETLAND_WATER.maxCut, Math.min(base, target)));
      }
    }
  }
}

/** Geometrie vody pro síť hladiny (water.ts): atributy jako u potoka, skupiny pro led. */
export interface WetlandWaterPatch {
  positions: number[];
  /** Čtveřice (směr x, směr z, rychlost 0–1, průzračnost) na vrchol. */
  flow: number[];
  /** Čtveřice (hloubka, okraj 0–1, nejmenší krytí, vzdálenost od břehu) na vrchol. */
  info: number[];
  indices: number[];
  /** Obal a rychlost proudu každé tůňky či stružky (pro zamrzání po čtvercích). */
  chunks: { min: [number, number, number]; max: [number, number, number]; speed: number }[];
}

const POND_RINGS = [0, 0.3, 0.55, 0.75, 0.88, 0.97] as const;
const POND_SEGMENTS = 28;
const POND_SPEED = 0.02;
const POND_CLARITY = 0.05;
const RIVULET_SPEED = 0.3;
const RIVULET_CLARITY = 0.35;
const RIVULET_DEPTH = 0.2;
const MIN_ALPHA_STILL = 0.55;
const MIN_ALPHA_RIVULET = 0.75;

/**
 * Hladiny tůněk (plochý vějíř nad dnem) a blány stružek; `terrainY(x, z)` je výška vykresleného
 * terénu ve scéně (m) – blána stružky ji následuje po malých krocích, takže je souvislá.
 */
export function wetlandWaterPatch(
  waters: WetlandWaters,
  terrainY: (x: number, z: number) => number,
): WetlandWaterPatch {
  const out: WetlandWaterPatch = { positions: [], flow: [], info: [], indices: [], chunks: [] };
  for (const pond of waters.ponds) addPondWater(out, pond);
  for (const line of waters.rivulets) addRivuletWater(out, line, terrainY);
  return out;
}

function addPondWater(out: WetlandWaterPatch, pond: WetlandPond): void {
  const start = out.positions.length / 3;
  const y = pond.level * HEIGHT_SCALE;
  let reach = 0;
  for (const f of POND_RINGS) {
    const count = f === 0 ? 1 : POND_SEGMENTS;
    for (let s = 0; s < count; s++) {
      const a = (s / POND_SEGMENTS) * Math.PI * 2;
      const r = pondRadius(pond, a) * f;
      reach = Math.max(reach, r);
      // hloubka v metrech jako u tůně potoka: uprostřed ≈ 1,4 m, tmavá a nepropustná voda
      const depth = 0.15 + WETLAND_WATER.depth * HEIGHT_SCALE * (1 - f * f);
      const edge = 1 - smooth(0.9, 0.99, f);
      out.positions.push(pond.x + Math.cos(a) * r, y, pond.z + Math.sin(a) * r);
      out.flow.push(0, 0, POND_SPEED, POND_CLARITY);
      out.info.push(depth, edge, MIN_ALPHA_STILL, (f - 1) * WETLAND_WATER.radiusM);
    }
  }
  // střed + první kruh jako vějíř, další kruhy jako pásy
  for (let s = 0; s < POND_SEGMENTS; s++) {
    out.indices.push(start, start + 1 + s, start + 1 + ((s + 1) % POND_SEGMENTS));
  }
  for (let ring = 1; ring < POND_RINGS.length - 1; ring++) {
    const a = start + 1 + (ring - 1) * POND_SEGMENTS;
    const b = a + POND_SEGMENTS;
    for (let s = 0; s < POND_SEGMENTS; s++) {
      const n = (s + 1) % POND_SEGMENTS;
      out.indices.push(a + s, b + s, a + n, a + n, b + s, b + n);
    }
  }
  out.chunks.push({
    min: [pond.x - reach, y - 0.1, pond.z - reach],
    max: [pond.x + reach, y + 0.1, pond.z + reach],
    speed: POND_SPEED,
  });
}

function addRivuletWater(
  out: WetlandWaterPatch,
  line: readonly [number, number][],
  terrainY: (x: number, z: number) => number,
): void {
  // rovnoměrné vzorky po ose
  const samples: { x: number; z: number; dx: number; dz: number }[] = [];
  for (let k = 0; k < line.length - 1; k++) {
    const [ax, az] = line[k]!;
    const [bx, bz] = line[k + 1]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 1e-6) continue;
    const dx = (bx - ax) / length;
    const dz = (bz - az) / length;
    for (let t = 0; t < length; t += WETLAND_WATER.rivuletStepM) {
      samples.push({ x: ax + dx * t, z: az + dz * t, dx, dz });
    }
  }
  if (samples.length < 2) return;
  const last = line.at(-1)!;
  const tail = samples.at(-1)!;
  samples.push({ x: last[0], z: last[1], dx: tail.dx, dz: tail.dz });
  const start = out.positions.length / 3;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const s of samples) {
    for (const side of [-1, 0, 1]) {
      const x = s.x - s.dz * side * WETLAND_WATER.rivuletHalfM;
      const z = s.z + s.dx * side * WETLAND_WATER.rivuletHalfM;
      const y = terrainY(x, z) + WETLAND_WATER.rivuletLiftM;
      out.positions.push(x, y, z);
      out.flow.push(s.dx, s.dz, RIVULET_SPEED, RIVULET_CLARITY);
      out.info.push(RIVULET_DEPTH, side === 0 ? 1 : 0, MIN_ALPHA_RIVULET, side === 0 ? -1.5 : 0.5);
      min[0] = Math.min(min[0], x);
      min[1] = Math.min(min[1], y);
      min[2] = Math.min(min[2], z);
      max[0] = Math.max(max[0], x);
      max[1] = Math.max(max[1], y);
      max[2] = Math.max(max[2], z);
    }
  }
  for (let k = 0; k < samples.length - 1; k++) {
    const a = start + k * 3;
    const b = a + 3;
    for (let side = 0; side < 2; side++) {
      out.indices.push(a + side, b + side, a + side + 1, a + side + 1, b + side, b + side + 1);
    }
  }
  out.chunks.push({ min, max, speed: RIVULET_SPEED });
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
