import { length2, smoothstep } from '../det-math';
import { distanceToMask } from '../grid';
import { carveRiver, placeFords, RIVER, shapeChannel, type RiverLook } from '../premium/river';
import { createRandom, type Random } from '../random';
import { rasterize, smoothPolyline, type ChannelSample } from '../stream';
import type { Terrain } from '../terrain';
import { CELL_SIZE_M, type RiverArm, type StreamPoint } from '../types';
import type { Wetland, WetlandCell } from '../wetlands';

// Slepá ramena a ostrůvky map s řekou kostry (landscape.md – Slepá ramena a ostrůvky; Martin
// 17. 12. 2026). Vznikají až na hotové mapě – řeka, potok, brody i místo pro vesnici zůstanou, jak
// jsou – a losují se z vlastního seedu. Slepé rameno je srpek stojaté vody v nivě, s řekou
// nespojený; ostrůvek vznikne užším ramenem vedle rovného úseku řeky. Říční niva a skalní meandr
// mají vlastní tvary (`meanders.ts`), tady se nevolají.

/** Čísla slepých ramen a ostrůvků (návrh Clauda; landscape.md). Políčko = 15 m. */
export const SIDE_ARMS = {
  /** Podíl map se dvěma slepými rameny (jinak jedno). */
  twoOxbowsShare: 0.5,
  /**
   * Délka osy slepého ramene před vyhlazením, které konce zkrátí (políčka – hotové 150–350 m),
   * a jak moc se srpek prohne (podíl délky).
   */
  oxbowLengthCells: [13, 25],
  oxbowBulge: [0.26, 0.4],
  /** Voda slepého ramene 1 políčko široká (m). */
  oxbowWidthM: 14,
  /** Slepé rameno 30–120 m od vody řeky: mezi břehy 2–8 políček souše. */
  oxbowWaterCells: [3, 9],
  /**
   * Terén pod ramenem nejvýš tolik metrů nad hladinou řeky (a tolik pod ní) – rameno si kolem sebe
   * vyryje nivu jako řeka, takže mezi ním a řekou zůstane rovná louka.
   */
  oxbowAboveWaterM: 7,
  oxbowBelowWaterM: 0.5,
  /** Ostrůvků na mapu – los v rozsahu. */
  islandCount: [0, 2],
  /** Souš ostrůvku: šířka v ose (políčka) a délka s náběhy ramene (políčka osy řeky). */
  islandWidthCells: [1.6, 2.6],
  islandReachCells: [13, 17],
  /** Na takovém podílu délky se rameno odkloní od řeky (u obou konců). */
  islandTipShare: 0.36,
  /** Užší rameno kolem ostrůvku (m). */
  islandArmWidthM: [16, 20],
  /** Ostrůvek z políček souše a výška nad hladinou (m). */
  islandCells: [3, 14],
  islandAboveWaterM: [0.5, 1.5],
  /** Řeka teče rovně: směr na koncích úseku se liší nejvýš o tolik (kosinus). */
  straightCos: 0.92,
  /** Klidný úsek: hladina řeky podél ramene klesne nejvýš o tolik metrů (ne v prudkém spádu). */
  calmDropM: 0.5,
  /** Rameno od místa pro vesnici, od brodů a soutoků, od potoka, od okraje (políčka). */
  villageCells: 10,
  fordCells: 8,
  streamCells: 4,
  edgeCells: 6,
  /** Dvě ramena od sebe (políčka). */
  spacingCells: 8,
  /** Pokusů o umístění na mapu (zvlášť slepá ramena a ostrůvky). */
  attempts: 700,
} as const;

type Cell = { x: number; y: number };

/** Hotová mapa s řekou kostry před mokřady. */
export interface SideArmInput {
  readonly size: number;
  /** Výšky – mění se na místě. */
  readonly heights: Float32Array;
  /** Voda řek a potoka – mění se na místě. */
  readonly water: Uint8Array;
  readonly rivers: readonly (readonly StreamPoint[])[];
  readonly stream: readonly StreamPoint[];
  readonly villageSite: Cell;
  /** Ústí potoka drží ramena dál (políčka – ostrožna soutoku); chybí = `SIDE_ARMS.fordCells`. */
  readonly mouthCells?: number;
  /** 1 = sem rameno nesmí (ostrožny, strže, stěna hor); null = nic navíc. */
  readonly blocked: Uint8Array | null;
}

export interface SideArms {
  /** Osy ramen – za řeky mapy v pořadí `arms`. */
  readonly courses: StreamPoint[][];
  readonly arms: RiverArm[];
  /** Mokrá louka kolem slepých ramen. */
  readonly wetlands: Wetland[];
}

/** Osa bez meandrů a bez vln břehů. */
const PLAIN_LOOK: RiverLook = {
  wave: 1,
  shortWave: 1,
  phase: 0,
  shortPhase: 0,
  amplitude: 0,
  widthPhase: 0,
  widthPhase2: 0,
  bankPhase: 0,
  minWidthM: SIDE_ARMS.oxbowWidthM,
  spanM: 0,
  widthShare: 0,
};

const range = (random: Random, [min, max]: readonly [number, number]): number =>
  min + (max - min) * random.next();

const tileOf = (p: Cell, size: number): number => Math.round(p.y) * size + Math.round(p.x);

/** Délky podél osy řeky (políčka). */
function alongOf(course: readonly StreamPoint[]): number[] {
  const along = [0];
  for (let k = 1; k < course.length; k++) {
    const a = course[k - 1]!;
    const b = course[k]!;
    along.push(along[k - 1]! + length2(b.x - a.x, b.y - a.y));
  }
  return along;
}

/** Směr toku v bodě `k` z bodů ± `reach` kolem něj. */
function directionAt(course: readonly StreamPoint[], k: number, reach: number): Cell {
  const a = course[Math.max(0, k - reach)]!;
  const b = course[Math.min(course.length - 1, k + reach)]!;
  const d = Math.max(1e-9, length2(b.x - a.x, b.y - a.y));
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
}

/** Odstupy, které platí pro obě podoby: ves, brody, soutoky, potok, okraj a zakázaná políčka. */
interface Keepouts {
  readonly clear: (x: number, y: number) => boolean;
}

function keepoutsOf(input: SideArmInput): Keepouts {
  const { size, rivers, stream, villageSite, blocked } = input;
  const S = SIDE_ARMS;
  const streamMask = new Uint8Array(size * size);
  for (const p of stream) streamMask[tileOf(p, size)] = 1;
  const streamDistance = distanceToMask(streamMask, size);
  const points: Cell[] = [
    ...[stream, ...rivers].flatMap((course) => course.filter((p) => p.shallow)),
    // soutoky přítoků
    ...rivers.slice(1).map((course) => course.at(-1)!),
  ];
  const mouth = stream.at(-1);
  const mouthCells = input.mouthCells ?? S.fordCells;
  return {
    clear: (x, y) =>
      Math.min(x, y, size - 1 - x, size - 1 - y) >= S.edgeCells &&
      length2(x - villageSite.x, y - villageSite.y) >= S.villageCells + 1 &&
      (stream.length === 0 ||
        streamDistance[Math.round(y) * size + Math.round(x)]! >= S.streamCells) &&
      !blocked?.[Math.round(y) * size + Math.round(x)] &&
      (!mouth || length2(x - mouth.x, y - mouth.y) >= mouthCells) &&
      points.every((p) => length2(x - p.x, y - p.y) >= S.fordCells),
  };
}

/** Políčka vody ramene navíc k vodě mapy. */
function ownWater(
  samples: readonly ChannelSample[],
  heights: Float32Array,
  water: Uint8Array,
  size: number,
): Uint8Array {
  const own = rasterize(samples, heights, size);
  for (let i = 0; i < own.length; i++) if (water[i]) own[i] = 0;
  return own;
}

/** Vyryje rameno do terénu (`levelAt` – hladina v bodech osy) a vrátí jeho osu. */
function carveArm(
  input: SideArmInput,
  samples: ChannelSample[],
  own: Uint8Array,
  levelAt: (k: number) => number,
): StreamPoint[] {
  const { size, heights, water } = input;
  const terrain: Terrain = {
    size,
    heights,
    water,
    villageSite: input.villageSite,
    stream: [],
  };
  const levels = carveRiver({
    terrain,
    samples,
    water: own,
    valleyFrom: own,
    fixedBed: (k) => levelAt(k) - RIVER.depthM,
    bedFloor: -Infinity,
    floodplainCells: RIVER.floodplainCells,
    source: tileOf(samples[0]!, size),
    // niva i blízko vsi – jinak by u ramene zůstal sráz; k rovině vsi (150 m) svah údolí nedosáhne
    ignoreVillage: true,
  });
  for (let i = 0; i < own.length; i++) if (own[i]) water[i] = 1;
  return samples.map((p, k) => ({
    x: p.x,
    y: p.y,
    halfWidthLeft: p.left,
    halfWidthRight: p.right,
    level: levels[k]!,
    shallow: p.shallow,
    bankLeft: 0,
    bankRight: 0,
  }));
}

/** Osa srpku: od řeky prohnutá, konci k ní. */
function crescent(center: Cell, dir: Cell, side: number, length: number, bulge: number): Cell[] {
  const chord = length * 0.78;
  const points: Cell[] = [];
  const steps = Math.ceil(length * 2);
  for (let k = 0; k <= steps; k++) {
    const u = (2 * k) / steps - 1;
    const along = (u * chord) / 2;
    const off = bulge * length * (0.5 - u * u);
    points.push({
      x: center.x + dir.x * along - dir.y * side * off,
      y: center.y + dir.y * along + dir.x * side * off,
    });
  }
  return points;
}

interface Placed {
  readonly course: StreamPoint[];
  readonly kind: RiverArm['kind'];
  readonly own: Uint8Array;
}

function tryOxbow(
  input: SideArmInput,
  river: readonly StreamPoint[],
  riverDistance: Float32Array,
  keep: Keepouts,
  apart: (p: Cell) => boolean,
  random: Random,
): Placed | null {
  const S = SIDE_ARMS;
  const { size, heights, water } = input;
  // los proběhne vždy celý – pokusy na sobě nezávisí
  const k = Math.floor(random.next() * river.length);
  const side = random.next() < 0.5 ? 1 : -1;
  const length = range(random, S.oxbowLengthCells);
  const bulge = range(random, S.oxbowBulge);
  const offset = range(random, S.oxbowWaterCells);
  const p = river[k]!;
  // body osy jsou po půl políčku – úsek dlouhý jako rameno
  const half = Math.round(length);
  const above = river[Math.max(0, k - half)]!;
  const below = river[Math.min(river.length - 1, k + half)]!;
  if (above.level - below.level > S.calmDropM) return null;
  const dir = directionAt(river, k, 12);
  const reach = offset + (p.halfWidthLeft + p.halfWidthRight) / 2;
  const center = { x: p.x - dir.y * side * reach, y: p.y + dir.x * side * reach };
  const line = crescent(center, dir, side, length, bulge);
  if (!line.every((q) => keep.clear(q.x, q.y) && apart(q))) return null;
  const samples = shapeChannel(
    smoothPolyline(line, size),
    PLAIN_LOOK,
    size,
    () => 0,
    0,
    () => S.oxbowWidthM,
  );
  const own = ownWater(samples, heights, water, size);
  const level = p.level;
  const waterDistance = distanceToMask(water, size);
  for (let i = 0; i < own.length; i++) {
    if (!own[i]) continue;
    const ground = heights[i]! - level;
    if (ground > S.oxbowAboveWaterM || ground < -S.oxbowBelowWaterM) return null;
    if (waterDistance[i]! < S.oxbowWaterCells[0] || riverDistance[i]! > S.oxbowWaterCells[1]) {
      return null;
    }
  }
  return { course: carveArm(input, samples, own, () => level), kind: 'cutoff', own };
}

/** Souš, kterou rameno a řeka uzavřely (4-sousedství, nedosažitelná kolem ramene); jinak []. */
function enclosedCells(
  water: Uint8Array,
  own: Uint8Array,
  size: number,
  center: Cell,
  reach: number,
): number[] {
  const x0 = Math.max(0, Math.floor(center.x - reach));
  const x1 = Math.min(size - 1, Math.ceil(center.x + reach));
  const y0 = Math.max(0, Math.floor(center.y - reach));
  const y1 = Math.min(size - 1, Math.ceil(center.y + reach));
  const wet = (i: number): boolean => water[i] === 1 || own[i] === 1;
  const seen = new Set<number>();
  const enclosed: number[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const start = y * size + x;
      if (wet(start) || seen.has(start)) continue;
      const queue = [start];
      seen.add(start);
      let open = false;
      for (let q = 0; q < queue.length; q++) {
        const i = queue[q]!;
        const cx = i % size;
        const cy = Math.floor(i / size);
        if (cx === x0 || cx === x1 || cy === y0 || cy === y1) {
          open = true;
          continue;
        }
        for (const n of [i - 1, i + 1, i - size, i + size]) {
          if (wet(n) || seen.has(n)) continue;
          seen.add(n);
          queue.push(n);
        }
      }
      if (!open) enclosed.push(...queue);
    }
  }
  return enclosed;
}

function tryIsland(
  input: SideArmInput,
  river: readonly StreamPoint[],
  along: readonly number[],
  keep: Keepouts,
  apart: (p: Cell) => boolean,
  random: Random,
): Placed | null {
  const S = SIDE_ARMS;
  const { size, heights, water } = input;
  const first = Math.floor(random.next() * river.length);
  const side = random.next() < 0.5 ? 1 : -1;
  const reach = range(random, S.islandReachCells);
  const width = range(random, S.islandWidthCells);
  const armWidthM = range(random, S.islandArmWidthM);
  const rise = range(random, S.islandAboveWaterM);
  let last = first;
  while (last + 1 < river.length && along[last]! - along[first]! < reach) last++;
  if (along[last]! - along[first]! < reach) return null;
  const from = directionAt(river, first, 4);
  const to = directionAt(river, last, 4);
  if (from.x * to.x + from.y * to.y < S.straightCos) return null;
  if (river[first]!.level - river[last]!.level > S.calmDropM) return null;
  const line: Cell[] = [];
  for (let k = first; k <= last; k++) {
    const p = river[k]!;
    const u = (along[k]! - along[first]!) / (along[last]! - along[first]!);
    const ease = smoothstep(0, S.islandTipShare, u) * smoothstep(0, S.islandTipShare, 1 - u);
    const t = directionAt(river, k, 4);
    // levý břeh leží ve směru (−ty, tx)
    const bank = side > 0 ? p.halfWidthLeft : p.halfWidthRight;
    const off = (bank + width + armWidthM / CELL_SIZE_M / 2) * ease;
    line.push({ x: p.x - t.y * side * off, y: p.y + t.x * side * off });
  }
  if (!line.every((q) => keep.clear(q.x, q.y) && apart(q))) return null;
  const samples = shapeChannel(
    smoothPolyline(line, size),
    PLAIN_LOOK,
    size,
    () => 0,
    0,
    () => armWidthM,
  );
  // užší rameno jde uprostřed přebrodit (jako ostrov říční nivy)
  placeFords(samples, [Math.floor(samples.length / 2)]);
  const own = ownWater(samples, heights, water, size);
  const middle = river[(first + last) >> 1]!;
  const island = enclosedCells(water, own, size, middle, reach);
  if (island.length < S.islandCells[0] || island.length > S.islandCells[1]) return null;
  // ostrůvek v celku – jinak by z něj zbyla osamělá políčka
  if (!connected(island, size)) return null;
  const total = samples.at(-1)!.s;
  const start = river[first]!.level;
  const end = river[last]!.level;
  const course = carveArm(
    input,
    samples,
    own,
    (k) => start + (end - start) * (total > 0 ? samples[k]!.s / total : 0),
  );
  for (const i of island) heights[i] = start + rise;
  return { course, kind: 'island', own };
}

function connected(cells: readonly number[], size: number): boolean {
  const left = new Set(cells);
  const queue = [cells[0]!];
  left.delete(cells[0]!);
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    for (const n of [i - 1, i + 1, i - size, i + size]) if (left.delete(n)) queue.push(n);
  }
  return left.size === 0;
}

/** Mokrá louka kolem slepého ramene: souš hned u jeho vody (i rohem). */
function wetMeadowOf(own: Uint8Array, water: Uint8Array, size: number): WetlandCell[] {
  const distance = distanceToMask(own, size);
  const meadow: WetlandCell[] = [];
  for (let i = 0; i < own.length; i++) {
    if (water[i] || distance[i]! >= 1.9) continue;
    meadow.push({ x: i % size, y: Math.floor(i / size) });
  }
  return meadow;
}

/**
 * Slepá ramena (1, na polovině map 2) a ostrůvky (0–2) na hlavním toku mapy s řekou kostry. Mění
 * výšky a vodu na místě; kde se tvar nevejde, mapa ho nemá (pokus o krajinu kvůli tomu nepadá).
 */
export function addSideArms(input: SideArmInput, seed: number): SideArms {
  const S = SIDE_ARMS;
  const random = createRandom(seed);
  const river = input.rivers[0];
  const result: SideArms = { courses: [], arms: [], wetlands: [] };
  if (!river || river.length < 2) return result;
  const { size } = input;
  const keep = keepoutsOf(input);
  const along = alongOf(river);
  const riverMask = new Uint8Array(size * size);
  const riverWater = input.water.slice();
  const axis = new Uint8Array(size * size);
  for (const p of river) axis[tileOf(p, size)] = 1;
  const axisDistance = distanceToMask(axis, size);
  for (let i = 0; i < riverMask.length; i++) {
    if (riverWater[i] && axisDistance[i]! <= 3) riverMask[i] = 1;
  }
  const riverDistance = distanceToMask(riverMask, size);
  const apart = (p: Cell): boolean =>
    result.courses.every((course) =>
      course.every((q) => length2(p.x - q.x, p.y - q.y) >= S.spacingCells),
    );
  const oxbows = random.next() < S.twoOxbowsShare ? 2 : 1;
  const [low, high] = S.islandCount;
  const islands = low + Math.floor(random.next() * (high - low + 1));
  const place = (count: number, attempt: () => Placed | null): void => {
    let left = count;
    for (let a = 0; a < S.attempts && left > 0; a++) {
      const placed = attempt();
      if (!placed) continue;
      left--;
      result.arms.push({ river: input.rivers.length + result.courses.length, kind: placed.kind });
      result.courses.push(placed.course);
      if (placed.kind === 'cutoff') {
        result.wetlands.push({ meadow: wetMeadowOf(placed.own, input.water, size), pools: [] });
      }
    }
  };
  // ostrůvky jako poslední – niva slepého ramene poblíž by souš snížila
  place(oxbows, () => tryOxbow(input, river, riverDistance, keep, apart, random));
  place(islands, () => tryIsland(input, river, along, keep, apart, random));
  return result;
}
