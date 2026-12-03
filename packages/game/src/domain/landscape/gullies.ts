import { length2 } from './det-math';
import { distanceToMask, smoothstep } from './grid';
import type { Random } from './random';
import { CELL_SIZE_M } from './types';

// Rokle a strže (landscape.md – Tvary krajiny a drobné dekorace podle 0 A.D. – Rokle a strže):
// zářezy po dešťové vodě na delších svazích. Strž jde po spádnici svahu – hlava pod hřbetem, ke dnu
// údolí se prohlubuje a na úpatí končí malým náplavovým kuželem. Dno stále klesá (voda z něj
// odteče) a voda krajiny se nemění – dno je suché. Drží se dál od místa pro vesnici, od vody (brody
// jsou na vodě), od okraje mapy a od ostrožen.

/** Čísla strží (návrh Clauda, landscape.md – Rokle a strže). */
export const GULLIES = {
  /** Počet strží na mapu – los v rozsahu; méně, když mapa nemá dost vhodných svahů. */
  count: [2, 6],
  /** Svah po spádu (od hřbetu k úpatí) aspoň tolik políček dlouhý (150 m). */
  minSlopeCells: 10,
  /**
   * Průměrný spád svahu od hřbetu k úpatí (m/m). Návrh měl 10–35 %, krajina je ale mírná
   * (převýšení 18–28 m) – spád aspoň 10 % po celých 150 m nemá žádná z 20 změřených map,
   * průměrný spád 6 % na 150 m mají všechny.
   */
  slopeGrade: [0.06, 0.35],
  /** Hřbet a úpatí: spád pod touto mezí (m/m) spádnici ukončí. */
  footGrade: 0.03,
  /** Krok spádnice musí klesnout aspoň o tolik (m) – jinak je úpatí. */
  minStepDropM: 0.05,
  /** Hlava strže aspoň tolik políček pod hřbetem. */
  headBelowRidgeCells: 2,
  /** Délka strže v políčkách (100–350 m). */
  lengthCells: [7, 23],
  /** Největší hloubka zářezu (m) – los v rozsahu; strž mělčí než dolní mez se nevytvoří. */
  depthM: [3, 8],
  /** Nejhlubší místo od tohoto podílu délky; k ústí se strž vynoří podle spádu svahu. */
  deepestFrom: 0.5,
  /** Dno klesá aspoň o tolik metrů na políčko osy i tam, kde se strž k ústí vynořuje. */
  bedDropM: 0.15,
  /** Dno 1 políčko – do této vzdálenosti od osy (políčka) je celá hloubka. */
  bottomHalfCells: 0.5,
  /** Stěna nad dnem: šířka (políčka) = základ + hloubka × přírůstek. */
  wallCells: 0.75,
  wallCellsPerM: 0.15,
  /**
   * Stěna nejvýš tolik metrů na políčko (17 %; sesypané svahy krajiny mají nejvýš 2,4 m) – kde
   * by byla strmější (strž napříč svahem), stěna ustoupí. Strmější by scéna (bikubicky po 3,75 m)
   * kreslila jako schod.
   */
  wallStepM: 2.6,
  /** Náplavový kužel za ústím: střed tolik políček za ústím, poloměr a výška (m, los). */
  fanOffsetCells: 1,
  fanRadiusCells: 2.5,
  fanHeightM: [0.5, 1.2],
  /** Strž i kužel nejméně 150 m od místa pro vesnici (políčka). */
  siteDistanceCells: 10,
  /** Strž i kužel nejméně tolik políček od vody; spádnice končí, než se k vodě přiblíží víc. */
  waterDistanceCells: 2,
  mouthWaterCells: 6,
  /** Odstup od okraje mapy (políčka). */
  edgeCells: 3,
  /** Ostrožna (obrys) zakázaná i s tímto okrajem (políčka). */
  promontoryMarginCells: 3,
  /** Odstup dvou strží (políčka mezi jejich zářezy). */
  spacingCells: 6,
  /** Nejvýš tolik kroků spádnice nahoru i dolů. */
  maxTraceCells: 48,
  /**
   * Les (≈ 80 % strží): svahy údolí – ústí do tolika políček od vody – les mají skoro vždy, vršky
   * dál od vody bývají i suché louky (`vegetation.ts`). Strž jinde se přijme jen s touto
   * pravděpodobností.
   */
  valleyWaterCells: 22,
  uplandChance: 0.15,
  /** Pokusů o výběr svahu na mapu. */
  attempts: 500,
} as const;

type Point = { x: number; y: number };

/** Strž – osa dna od hlavy k ústí (políčka, desetinné) a hloubka zářezu v jejích bodech (m). */
export interface Gully {
  readonly axis: readonly Point[];
  readonly depths: readonly number[];
}

/** Vstup kroku strží – výšky před zářezy, voda, místo pro vesnici a zakázaná políčka. */
export interface GullyInput {
  readonly heights: Float32Array;
  readonly water: Uint8Array;
  readonly size: number;
  readonly villageSite: Point;
  /** 1 = strž sem nesmí (ostrožny); null = nic navíc. */
  readonly blocked?: Uint8Array | null;
}

/**
 * Rokle a strže: na svazích dlouhých po spádu aspoň `minSlopeCells` se spádem v `slopeGrade`
 * vyhloubí 2–6 strží. Vrací nové výšky (vstup se nemění) a strže.
 */
export function carveGullies(
  input: GullyInput,
  random: Random,
): { heights: Float32Array; gullies: Gully[] } {
  const { size, water, villageSite } = input;
  const heights = input.heights.slice();
  const waterDistance = distanceToMask(water, size);
  const occupied = new Uint8Array(size * size);
  const target =
    GULLIES.count[0] + Math.floor(random.next() * (GULLIES.count[1] - GULLIES.count[0] + 1));
  const gullies: Gully[] = [];
  const free = (x: number, y: number): boolean => {
    if (x < GULLIES.edgeCells || y < GULLIES.edgeCells) return false;
    if (x > size - 1 - GULLIES.edgeCells || y > size - 1 - GULLIES.edgeCells) return false;
    const i = y * size + x;
    if (occupied[i] || input.blocked?.[i]) return false;
    if (waterDistance[i]! < GULLIES.waterDistanceCells) return false;
    return length2(x - villageSite.x, y - villageSite.y) >= GULLIES.siteDistanceCells;
  };
  for (let attempt = 0; attempt < GULLIES.attempts && gullies.length < target; attempt++) {
    const start = {
      x: Math.floor(random.next() * size),
      y: Math.floor(random.next() * size),
    };
    const lengthRoll = random.next();
    const depthRoll = random.next();
    const fanRoll = random.next();
    const uplandRoll = random.next();
    if (!free(start.x, start.y)) continue;
    const plan = planGully(heights, size, waterDistance, start, lengthRoll, depthRoll);
    if (!plan) continue;
    const mouth = plan.axis.at(-1)!;
    const mouthWater = waterDistance[Math.round(mouth.y) * size + Math.round(mouth.x)]!;
    if (mouthWater > GULLIES.valleyWaterCells && uplandRoll >= GULLIES.uplandChance) continue;
    const fanHeight =
      GULLIES.fanHeightM[0] + fanRoll * (GULLIES.fanHeightM[1] - GULLIES.fanHeightM[0]);
    const cells = gullyFootprint(plan, size);
    if (!cells.every((i) => free(i % size, Math.floor(i / size)))) continue;
    carve(heights, size, plan);
    depositFan(heights, size, waterDistance, plan, fanHeight);
    markOccupied(occupied, size, cells);
    gullies.push({ axis: plan.axis, depths: plan.depths });
  }
  return { heights, gullies };
}

/**
 * Políčka, kam strž nesmí: obdélník kolem obrysu ostrožny s okrajem (`promontoryMarginCells`).
 * Null = nic. Stezka kostry zakázaná být nemusí – trasa se hledá až z hotové krajiny a strmé stěny
 * strže obchází (přes strž jde po koncích).
 */
export function gullyBlockedCells(
  size: number,
  promontories: readonly { readonly outline: readonly Point[] }[] | undefined,
): Uint8Array | null {
  if (!promontories?.length) return null;
  const blocked = new Uint8Array(size * size);
  for (const { outline } of promontories) {
    const m = GULLIES.promontoryMarginCells;
    const xs = outline.map((p) => p.x);
    const ys = outline.map((p) => p.y);
    const x0 = Math.max(0, Math.floor(Math.min(...xs) - m));
    const x1 = Math.min(size - 1, Math.ceil(Math.max(...xs) + m));
    const y0 = Math.max(0, Math.floor(Math.min(...ys) - m));
    const y1 = Math.min(size - 1, Math.ceil(Math.max(...ys) + m));
    for (let y = y0; y <= y1; y++) blocked.fill(1, y * size + x0, y * size + x1 + 1);
  }
  return blocked;
}

/** Strž před vyhloubením – osa, hloubky a výška dna v bodech osy. */
interface GullyPlan {
  readonly axis: Point[];
  readonly depths: number[];
  readonly bed: number[];
}

/**
 * Spádnice přes `start` od hřbetu k úpatí; strž leží na jejím spodním konci (ústí na úpatí),
 * hlava aspoň `headBelowRidgeCells` pod hřbetem. Null = svah nevyhovuje.
 */
function planGully(
  heights: Float32Array,
  size: number,
  waterDistance: Float32Array,
  start: Point,
  lengthRoll: number,
  depthRoll: number,
): GullyPlan | null {
  const up = trace(heights, size, waterDistance, start, 1);
  const down = trace(heights, size, waterDistance, start, -1);
  const line = [...up.reverse(), start, ...down];
  const steps = line.length - 1;
  if (steps < GULLIES.minSlopeCells) return null;
  const surface = line.map((p) => sample(heights, size, p.x, p.y));
  const grade = (surface[0]! - surface[steps]!) / (steps * CELL_SIZE_M);
  if (grade < GULLIES.slopeGrade[0] || grade > GULLIES.slopeGrade[1]) return null;
  const [minLength, maxLength] = GULLIES.lengthCells;
  const length = Math.min(
    minLength + Math.floor(lengthRoll * (maxLength - minLength + 1)),
    steps - GULLIES.headBelowRidgeCells,
  );
  if (length < minLength) return null;
  const axis = line.slice(steps - length);
  const surf = surface.slice(steps - length);
  const peak = GULLIES.depthM[0] + depthRoll * (GULLIES.depthM[1] - GULLIES.depthM[0]);
  // Největší hloubka, ze které se dno k ústí ještě vynoří a pořád klesá (od ústí nahoru).
  const limit = new Array<number>(axis.length).fill(0);
  for (let k = axis.length - 2; k >= 0; k--) {
    limit[k] = Math.max(0, limit[k + 1]! + (surf[k]! - surf[k + 1]!) - GULLIES.bedDropM);
  }
  const deepest = GULLIES.deepestFrom * length;
  const depths = axis.map((_, k) => Math.min(peak * Math.min(1, k / deepest), limit[k]!));
  if (Math.max(...depths) < GULLIES.depthM[0]) return null;
  return { axis, depths, bed: surf.map((h, k) => h - depths[k]!) };
}

/**
 * Spádnice z bodu po krocích 1 políčka – `sign` −1 dolů, +1 nahoru (bez bodu startu). Končí na
 * hřbetu nebo úpatí (spád pod `footGrade`), u okraje mapy a dolů i u vody (`mouthWaterCells`).
 */
function trace(
  heights: Float32Array,
  size: number,
  waterDistance: Float32Array,
  start: Point,
  sign: 1 | -1,
): Point[] {
  const points: Point[] = [];
  const minGradient = GULLIES.footGrade * CELL_SIZE_M;
  let { x, y } = start;
  let h = sample(heights, size, x, y);
  for (let k = 0; k < GULLIES.maxTraceCells; k++) {
    const gx = (sample(heights, size, x + 1, y) - sample(heights, size, x - 1, y)) / 2;
    const gy = (sample(heights, size, x, y + 1) - sample(heights, size, x, y - 1)) / 2;
    const g = length2(gx, gy);
    if (g < minGradient) break;
    const nx = x + (sign * gx) / g;
    const ny = y + (sign * gy) / g;
    if (nx < 1 || ny < 1 || nx > size - 2 || ny > size - 2) break;
    const nh = sample(heights, size, nx, ny);
    if (sign * (nh - h) < GULLIES.minStepDropM) break;
    if (
      sign < 0 &&
      waterDistance[Math.round(ny) * size + Math.round(nx)]! < GULLIES.mouthWaterCells
    ) {
      break;
    }
    points.push({ x: nx, y: ny });
    x = nx;
    y = ny;
    h = nh;
  }
  return points;
}

/** Výška v bodě (políčka, desetinné) – bilineárně mezi středy políček, na okraji přichycená. */
function sample(heights: Float32Array, size: number, x: number, y: number): number {
  const cx = Math.min(size - 1, Math.max(0, x));
  const cy = Math.min(size - 1, Math.max(0, y));
  const x0 = Math.min(size - 2, Math.floor(cx));
  const y0 = Math.min(size - 2, Math.floor(cy));
  const fx = cx - x0;
  const fy = cy - y0;
  const i = y0 * size + x0;
  const top = heights[i]! * (1 - fx) + heights[i + 1]! * fx;
  const bottom = heights[i + size]! * (1 - fx) + heights[i + size + 1]! * fx;
  return top * (1 - fy) + bottom * fy;
}

/** Nejbližší bod osy k bodu – vzdálenost a podíl hloubky a dna (index úseku a poloha na něm). */
function nearest(
  axis: readonly Point[],
  x: number,
  y: number,
): { distance: number; k: number; t: number } {
  let best = { distance: Infinity, k: 0, t: 0 };
  for (let k = 0; k < axis.length - 1; k++) {
    const a = axis[k]!;
    const b = axis[k + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const span = dx * dx + dy * dy;
    const t = span > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / span)) : 0;
    const distance = length2(x - a.x - t * dx, y - a.y - t * dy);
    if (distance < best.distance) best = { distance, k, t };
  }
  return best;
}

/** Šířka zářezu od osy (políčka) – dno a stěna při dané hloubce. */
function reachAt(depth: number): number {
  const wall = GULLIES.wallCells + depth * GULLIES.wallCellsPerM;
  // ustoupená stěna (`wallStepM`) sahá dál – svah pod ní až o hloubku výš
  return GULLIES.bottomHalfCells + Math.max(wall, (2 * depth) / GULLIES.wallStepM) + 1;
}

/** Střed náplavového kuželu – kousek za ústím po směru posledního úseku osy. */
function fanCenter(axis: readonly Point[]): Point {
  const mouth = axis.at(-1)!;
  const before = axis.at(-2)!;
  const dx = mouth.x - before.x;
  const dy = mouth.y - before.y;
  const d = length2(dx, dy) || 1;
  return {
    x: mouth.x + (dx / d) * GULLIES.fanOffsetCells,
    y: mouth.y + (dy / d) * GULLIES.fanOffsetCells,
  };
}

/** Políčka, kterých se strž s kuželem může dotknout (odstupy, testy terénu kolem strží). */
export function gullyFootprint(plan: Gully, size: number): number[] {
  const reach = reachAt(Math.max(...plan.depths));
  const fan = fanCenter(plan.axis);
  const cells: number[] = [];
  const xs = [...plan.axis.map((p) => p.x), fan.x];
  const ys = [...plan.axis.map((p) => p.y), fan.y];
  const margin = Math.max(reach, GULLIES.fanRadiusCells) + 1;
  const x0 = Math.max(0, Math.floor(Math.min(...xs) - margin));
  const x1 = Math.min(size - 1, Math.ceil(Math.max(...xs) + margin));
  const y0 = Math.max(0, Math.floor(Math.min(...ys) - margin));
  const y1 = Math.min(size - 1, Math.ceil(Math.max(...ys) + margin));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const inGully = nearest(plan.axis, x, y).distance <= reach;
      if (inGully || length2(x - fan.x, y - fan.y) <= GULLIES.fanRadiusCells) {
        cells.push(y * size + x);
      }
    }
  }
  return cells;
}

/**
 * Vyhloubí strž: dno (do `bottomHalfCells` od osy) na výšku dna osy, stěna plynule k povrchu.
 * Terén se jen snižuje – políčko pod úrovní dna (pod ústím) zůstane.
 */
function carve(heights: Float32Array, size: number, plan: GullyPlan): void {
  const reach = reachAt(Math.max(...plan.depths));
  const xs = plan.axis.map((p) => p.x);
  const ys = plan.axis.map((p) => p.y);
  const x0 = Math.max(1, Math.floor(Math.min(...xs) - reach));
  const x1 = Math.min(size - 2, Math.ceil(Math.max(...xs) + reach));
  const y0 = Math.max(1, Math.floor(Math.min(...ys) - reach));
  const y1 = Math.min(size - 2, Math.ceil(Math.max(...ys) + reach));
  const within = new Uint8Array(size * size);
  const touched = new Uint8Array(size * size);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const { distance, k, t } = nearest(plan.axis, x, y);
      if (distance > reach) continue;
      const i = y * size + x;
      within[i] = 1;
      const next = Math.min(k + 1, plan.axis.length - 1);
      const depth = plan.depths[k]! + t * (plan.depths[next]! - plan.depths[k]!);
      const bed = plan.bed[k]! + t * (plan.bed[next]! - plan.bed[k]!);
      const wall = GULLIES.wallCells + depth * GULLIES.wallCellsPerM;
      const share = 1 - smoothstep((distance - GULLIES.bottomHalfCells) / wall);
      if (share <= 0) continue;
      const h = heights[i]!;
      // o hloubku zářezu níž, ale ne pod dno – příčný sklon svahu zůstane
      const lowered = Math.max(bed, h - share * depth);
      if (lowered < h) {
        heights[i] = lowered;
        touched[i] = 1;
      }
    }
  }
  // Stěna ustoupí na `wallStepM`: políčko nejvýš o tolik nad sousedem, kterého se strž dotkla.
  // Jen snižuje a jen v dosahu strže – skály a svahy mimo ni zůstanou.
  const neighbours = [-1, 1, -size, size];
  for (let pass = 0, changed = true; changed && pass < 32; pass++) {
    changed = false;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * size + x;
        if (!within[i]) continue;
        let cap = Infinity;
        for (const d of neighbours) {
          if (touched[i + d]) cap = Math.min(cap, heights[i + d]! + GULLIES.wallStepM);
        }
        if (heights[i]! > cap) {
          heights[i] = cap;
          touched[i] = 1;
          changed = true;
        }
      }
    }
  }
}

/**
 * Náplavový kužel za ústím: terén se zvedne nejvýš o `height` (kužel), ale ne nad dno ústí –
 * voda z dna dál odteče. Do vody a k ní (`waterDistanceCells`) se nesype.
 */
function depositFan(
  heights: Float32Array,
  size: number,
  waterDistance: Float32Array,
  plan: GullyPlan,
  height: number,
): void {
  const fan = fanCenter(plan.axis);
  const top = plan.bed.at(-1)! - GULLIES.bedDropM;
  const r = GULLIES.fanRadiusCells;
  for (let y = Math.floor(fan.y - r); y <= Math.ceil(fan.y + r); y++) {
    for (let x = Math.floor(fan.x - r); x <= Math.ceil(fan.x + r); x++) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const i = y * size + x;
      if (waterDistance[i]! < GULLIES.waterDistanceCells) continue;
      const d = length2(x - fan.x, y - fan.y);
      if (d >= r) continue;
      const h = heights[i]!;
      if (h >= top) continue;
      heights[i] = Math.min(top, h + height * (1 - d / r));
    }
  }
}

/** Označí okolí strže (`spacingCells`) – další strž se k ní nepřiblíží. */
function markOccupied(occupied: Uint8Array, size: number, cells: readonly number[]): void {
  const s = GULLIES.spacingCells;
  for (const i of cells) {
    const cx = i % size;
    const cy = Math.floor(i / size);
    for (let y = Math.max(0, cy - s); y <= Math.min(size - 1, cy + s); y++) {
      for (let x = Math.max(0, cx - s); x <= Math.min(size - 1, cx + s); x++) {
        occupied[y * size + x] = 1;
      }
    }
  }
}
