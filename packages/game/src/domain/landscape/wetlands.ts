import { length2 } from './det-math';
import { distanceToMask } from './grid';
import { gullyBlockedCells, gullyFootprint, type Gully } from './gullies';
import type { Random } from './random';
import { CELL_SIZE_M, type Landscape } from './types';

// Mokřady v nivě a prameniště (landscape.md – Tvary krajiny a drobné dekorace podle 0 A.D. –
// Jezírka, mokřady a prameniště). Mokřad leží na rovném dně údolí kousek nad hladinou: mokrá louka
// s 1–3 tůňkami. Prameniště je na úpatí svahu nad dnem údolí: tůňka a stružka po spádu k potoku.
// Tůňky jsou voda krajiny (políčko vody s vyhloubeným dnem), mokrá louka a stružka ne – mokrou
// louku kreslí scéna s rákosím, stružku jako stružku posvátného pramene. Drží se dál od místa pro
// vesnici, brodů, okraje mapy, ostrožen a strží.

/** Čísla mokřadů a pramenišť (návrh Clauda, landscape.md – Jezírka, mokřady a prameniště). */
export const WETLANDS = {
  /** Mokřadů na mapu s vodou – los v rozsahu; méně, když mapa nemá dost rovného dna údolí. */
  wetlandCount: [1, 2],
  /** Mokrá louka i s tůňkami 0,2–1 ha (políčko 15 × 15 m = 0,0225 ha). */
  meadowCells: [9, 44],
  /** Tůněk v mokřadu (po 1 políčku vody). */
  poolCount: [1, 3],
  /** Rovné dno údolí: nejvýš tolik metrů nad hladinou nejbližší vody a spád nejvýš tolik (m/m). */
  floorAboveWaterM: 2,
  floorGrade: 0.06,
  /** Mokrá louka nejvýš tolik políček od vody (niva). */
  floorWaterCells: 10,
  /** Tůňka aspoň tolik políček od vody potoka – nespojí se s korytem ani s jeho břehem ve scéně. */
  poolWaterCells: 2,
  /** Dno tůňky tolik metrů pod nejnižším sousedním políčkem. */
  poolDepthM: 0.8,
  /** Mokřad 150–600 m od místa pro vesnici (políčka). */
  wetlandSiteCells: [10, 40],
  /** Pramenišť na mapu s vodou – los v rozsahu; méně, když mapa nemá vhodná úpatí. */
  springCount: [1, 3],
  /** Prameniště nad dnem údolí potoka: tolik políček od vody a tolik metrů nad její hladinou. */
  springWaterCells: [3, 14],
  springAboveWaterM: [0.8, 10],
  /**
   * Úpatí svahu: svah nad pramenem (nejprudší směr, průměr na `footProbeCells` políček) aspoň
   * `footSlopeGrade`, u pramene spád nejvýš `footGrade` (m/m).
   */
  footSlopeGrade: 0.06,
  footGrade: 0.06,
  footProbeCells: 3,
  /** Dno tůňky prameniště tolik metrů pod nejnižším sousedním políčkem. */
  springPoolDepthM: 0.5,
  /** Stružka k vodě nejvýš tolik políček (360 m). */
  rivuletMaxCells: 24,
  /** Mokřad, tůňka i stružka nejméně 150 m od místa pro vesnici (políčka). */
  siteDistanceCells: 10,
  /** Odstup od brodů (mělčin potoka a řeky, políčka). */
  fordDistanceCells: 6,
  /** Odstup od okraje mapy (políčka). */
  edgeCells: 3,
  /** Odstup dvou mokřadů a pramenišť (políčka). */
  spacingCells: 6,
  /** Pokusů o výběr místa na mapu (zvlášť mokřady a prameniště). */
  attempts: 300,
} as const;

/** Políčko krajiny (celé souřadnice jako `villageSite`). */
export interface WetlandCell {
  readonly x: number;
  readonly y: number;
}

/** Mokřad v nivě – mokrá louka (políčka louky, bez tůněk) a tůňky (políčka vody). */
export interface Wetland {
  readonly meadow: readonly WetlandCell[];
  readonly pools: readonly WetlandCell[];
}

/**
 * Prameniště – tůňka (políčko vody) a stružka po spádu k vodě: políčka od tůňky po první políčko
 * vody potoka nebo řeky (to je poslední). Stružka není voda krajiny.
 */
export interface Spring {
  readonly pool: WetlandCell;
  readonly rivulet: readonly WetlandCell[];
}

/** Vstup kroku mokřadů – výšky a voda po stržích, místo pro vesnici, brody a zakázaná políčka. */
export interface WetlandInput {
  readonly heights: Float32Array;
  readonly water: Uint8Array;
  readonly size: number;
  readonly villageSite: WetlandCell;
  /** Hloubka vody v ose toku (m) – hladina = dno nejbližšího políčka vody + tolik. */
  readonly waterDepthM: number;
  /** Dno tůňky nejníž sem (nejnižší políčko krajiny). */
  readonly floorM: number;
  /** Body os toků v mělčinách (brody, políčka, desetinné). */
  readonly fords: readonly { readonly x: number; readonly y: number }[];
  /** 1 = mokřad ani prameniště sem nesmí (ostrožny, strže); null = nic navíc. */
  readonly blocked?: Uint8Array | null;
}

/** Výsledek – nové výšky a voda (vstup se nemění), mokřady a prameniště. */
export interface WetlandResult {
  readonly heights: Float32Array;
  readonly water: Uint8Array;
  readonly wetlands: Wetland[];
  readonly springs: Spring[];
}

const NEIGHBOURS_8 = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
] as const;

/**
 * Mokřady v nivě a prameniště: 1–2 mokřady na rovném dně údolí (mokrá louka s 1–3 tůňkami)
 * a 1–3 prameniště na úpatí svahu nad dnem údolí (tůňka a stružka po spádu k vodě). Mapa bez
 * vody nemá nic.
 */
export function placeWetlands(input: WetlandInput, random: Random): WetlandResult {
  const { size } = input;
  const heights = input.heights.slice();
  const water = input.water.slice();
  const wetlands: Wetland[] = [];
  const springs: Spring[] = [];
  if (!input.water.some((v) => v)) return { heights, water, wetlands, springs };
  const ctx = contextOf(input);
  const occupied = new Uint8Array(size * size);

  const wetlandTarget = rollCount(random, WETLANDS.wetlandCount);
  const floor = ctx.candidates(isFloor);
  for (let a = 0; a < WETLANDS.attempts && wetlands.length < wetlandTarget; a++) {
    if (floor.length === 0) break;
    const start = floor[Math.floor(random.next() * floor.length)]!;
    const sizeRoll = random.next();
    const poolRoll = random.next();
    const pickRoll = random.next();
    if (occupied[start]) continue;
    const wetland = growWetland(ctx, occupied, start, sizeRoll, poolRoll, pickRoll);
    if (!wetland) continue;
    for (const p of wetland.pools) dig(heights, water, ctx, p, WETLANDS.poolDepthM);
    markOccupied(occupied, size, [...wetland.meadow, ...wetland.pools]);
    wetlands.push(wetland);
  }

  const springTarget = rollCount(random, WETLANDS.springCount);
  const feet = ctx.candidates(isFoot);
  for (let a = 0; a < WETLANDS.attempts && springs.length < springTarget; a++) {
    if (feet.length === 0) break;
    const start = feet[Math.floor(random.next() * feet.length)]!;
    if (occupied[start]) continue;
    const rivulet = traceRivulet(ctx, occupied, start, water);
    if (!rivulet) continue;
    const pool = rivulet[0]!;
    dig(heights, water, ctx, pool, WETLANDS.springPoolDepthM);
    markOccupied(occupied, size, rivulet.slice(0, -1));
    springs.push({ pool, rivulet });
  }
  return { heights, water, wetlands, springs };
}

/** Políčka, kam mokřad ani prameniště nesmí: ostrožny s okrajem (jako u strží) a strže. */
export function wetlandBlockedCells(
  size: number,
  promontories: readonly { readonly outline: readonly WetlandCell[] }[] | undefined,
  gullies: readonly Gully[] | undefined,
): Uint8Array | null {
  const blocked = gullyBlockedCells(size, promontories);
  if (!gullies?.length) return blocked;
  const out = blocked ?? new Uint8Array(size * size);
  for (const gully of gullies) for (const i of gullyFootprint(gully, size)) out[i] = 1;
  return out;
}

/** Předpočítané vrstvy pro výběr míst. */
interface Context {
  readonly input: WetlandInput;
  readonly size: number;
  /** Vzdálenost od vody (políčka). */
  readonly waterDistance: Float32Array;
  /** Výška nad hladinou nejbližší vody (m). */
  readonly above: Float32Array;
  /** Spád v políčku (m/m, středové diference). */
  readonly grade: Float32Array;
  /** Vzdálenost od nejbližšího brodu (políčka). */
  readonly fordDistance: Float32Array;
  /** Políčko je mimo okraj, zakázaná místa, vodu a blízko vsi. */
  readonly free: (x: number, y: number) => boolean;
  readonly candidates: (test: (ctx: Context, i: number) => boolean) => number[];
}

function contextOf(input: WetlandInput): Context {
  const { size, heights, water, villageSite } = input;
  const waterDistance = distanceToMask(water, size);
  const level = nearestWaterLevel(heights, water, size, input.waterDepthM);
  const above = new Float32Array(size * size);
  const grade = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      above[i] = heights[i]! - level[i]!;
      const gx = heightOf(heights, size, x + 1, y) - heightOf(heights, size, x - 1, y);
      const gy = heightOf(heights, size, x, y + 1) - heightOf(heights, size, x, y - 1);
      grade[i] = length2(gx, gy) / (2 * CELL_SIZE_M);
    }
  }
  const fordMask = new Uint8Array(size * size);
  for (const f of input.fords) {
    const x = Math.min(size - 1, Math.max(0, Math.round(f.x)));
    const y = Math.min(size - 1, Math.max(0, Math.round(f.y)));
    fordMask[y * size + x] = 1;
  }
  const fordDistance = distanceToMask(fordMask, size);
  const free = (x: number, y: number): boolean => {
    const e = WETLANDS.edgeCells;
    if (x < e || y < e || x > size - 1 - e || y > size - 1 - e) return false;
    const i = y * size + x;
    if (water[i] || input.blocked?.[i]) return false;
    if (fordDistance[i]! < WETLANDS.fordDistanceCells) return false;
    return length2(x - villageSite.x, y - villageSite.y) >= WETLANDS.siteDistanceCells;
  };
  const ctx: Context = {
    input,
    size,
    waterDistance,
    above,
    grade,
    fordDistance,
    free,
    candidates: (test) => {
      const out: number[] = [];
      for (let i = 0; i < size * size; i++) {
        if (free(i % size, Math.floor(i / size)) && test(ctx, i)) out.push(i);
      }
      return out;
    },
  };
  return ctx;
}

/** Hladina nejbližší vody (po krocích na 8 sousedů od políček vody) – dno vody + hloubka. */
function nearestWaterLevel(
  heights: Float32Array,
  water: Uint8Array,
  size: number,
  depthM: number,
): Float32Array {
  const level = new Float32Array(size * size).fill(Number.NaN);
  const queue = new Int32Array(size * size);
  let tail = 0;
  for (let i = 0; i < water.length; i++) {
    if (!water[i]) continue;
    level[i] = heights[i]! + depthM;
    queue[tail++] = i;
  }
  for (let head = 0; head < tail; head++) {
    const i = queue[head]!;
    const x = i % size;
    const y = Math.floor(i / size);
    for (const [dx, dy] of NEIGHBOURS_8) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const n = ny * size + nx;
      if (!Number.isNaN(level[n]!)) continue;
      level[n] = level[i]!;
      queue[tail++] = n;
    }
  }
  return level;
}

function heightOf(heights: Float32Array, size: number, x: number, y: number): number {
  const cx = Math.min(size - 1, Math.max(0, x));
  const cy = Math.min(size - 1, Math.max(0, y));
  return heights[cy * size + cx]!;
}

/** Rovné dno údolí v nivě do 600 m od vsi (mokrá louka). */
function isFloor(ctx: Context, i: number): boolean {
  const { size, input } = ctx;
  const d = length2((i % size) - input.villageSite.x, Math.floor(i / size) - input.villageSite.y);
  return (
    d <= WETLANDS.wetlandSiteCells[1] &&
    ctx.waterDistance[i]! <= WETLANDS.floorWaterCells &&
    ctx.above[i]! <= WETLANDS.floorAboveWaterM &&
    ctx.grade[i]! <= WETLANDS.floorGrade
  );
}

/** Úpatí svahu nad dnem údolí – mírné políčko, nad kterým stoupá svah. */
function isFoot(ctx: Context, i: number): boolean {
  const wd = ctx.waterDistance[i]!;
  const above = ctx.above[i]!;
  if (wd < WETLANDS.springWaterCells[0] || wd > WETLANDS.springWaterCells[1]) return false;
  if (above < WETLANDS.springAboveWaterM[0] || above > WETLANDS.springAboveWaterM[1]) return false;
  if (ctx.grade[i]! > WETLANDS.footGrade) return false;
  return slopeAbove(ctx, i) >= WETLANDS.footSlopeGrade;
}

/** Nejprudší průměrný spád svahu nad políčkem (8 směrů, `footProbeCells` daleko, m/m). */
function slopeAbove(ctx: Context, i: number): number {
  const { size } = ctx;
  const heights = ctx.input.heights;
  const x = i % size;
  const y = Math.floor(i / size);
  const k = WETLANDS.footProbeCells;
  let best = 0;
  for (const [dx, dy] of NEIGHBOURS_8) {
    const rise = heightOf(heights, size, x + dx * k, y + dy * k) - heights[i]!;
    best = Math.max(best, rise / (k * length2(dx, dy) * CELL_SIZE_M));
  }
  return best;
}

/**
 * Mokřad kolem políčka: souvislá (4-sousedé) mokrá louka z políček dna údolí, nejbližší první,
 * dokud nemá losovanou velikost; tůňky jen uvnitř louky (všichni 4 sousedé v ní) a dost daleko
 * od vody, navzájem nesousedí. Null = málo dna nebo žádné místo pro tůňku.
 */
function growWetland(
  ctx: Context,
  occupied: Uint8Array,
  start: number,
  sizeRoll: number,
  poolRoll: number,
  pickRoll: number,
): Wetland | null {
  const { size } = ctx;
  const [minCells, maxCells] = WETLANDS.meadowCells;
  const target = minCells + Math.floor(sizeRoll * (maxCells - minCells + 1));
  const inside = new Uint8Array(size * size);
  const region: number[] = [start];
  inside[start] = 1;
  for (let head = 0; head < region.length && region.length < target; head++) {
    const i = region[head]!;
    const x = i % size;
    const y = Math.floor(i / size);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      const n = ny * size + nx;
      if (region.length >= target) break;
      if (!ctx.free(nx, ny) || inside[n] || occupied[n] || !isFloor(ctx, n)) continue;
      inside[n] = 1;
      region.push(n);
    }
  }
  if (region.length < minCells) return null;
  const sites = region.filter(
    (i) =>
      ctx.waterDistance[i]! >= WETLANDS.poolWaterCells &&
      inside[i - 1] &&
      inside[i + 1] &&
      inside[i - size] &&
      inside[i + size],
  );
  if (sites.length === 0) return null;
  const poolTarget =
    WETLANDS.poolCount[0] +
    Math.floor(poolRoll * (WETLANDS.poolCount[1] - WETLANDS.poolCount[0] + 1));
  const pools: number[] = [];
  const offset = Math.floor(pickRoll * sites.length);
  for (let k = 0; k < sites.length && pools.length < poolTarget; k++) {
    const i = sites[(offset + k * 7) % sites.length]!;
    const apart = pools.every(
      (p) =>
        Math.max(
          Math.abs((p % size) - (i % size)),
          Math.abs(Math.floor(p / size) - Math.floor(i / size)),
        ) >= 2,
    );
    if (apart && !pools.includes(i)) pools.push(i);
  }
  const cell = (i: number): WetlandCell => ({ x: i % size, y: Math.floor(i / size) });
  return {
    meadow: region.filter((i) => !pools.includes(i)).map(cell),
    pools: pools.map(cell),
  };
}

/**
 * Stružka z prameniště po spádu (nejnižší z 8 sousedů, dolů) k první vodě. Null = spád se
 * zastaví, stružka je moc dlouhá, vede přes zakázané nebo obsazené políčko či k brodu.
 */
function traceRivulet(
  ctx: Context,
  occupied: Uint8Array,
  start: number,
  water: Uint8Array,
): WetlandCell[] | null {
  const { size } = ctx;
  const heights = ctx.input.heights;
  const path: WetlandCell[] = [{ x: start % size, y: Math.floor(start / size) }];
  let i = start;
  for (let k = 0; k < WETLANDS.rivuletMaxCells; k++) {
    const x = i % size;
    const y = Math.floor(i / size);
    let next = -1;
    let best = 0;
    for (const [dx, dy] of NEIGHBOURS_8) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const n = ny * size + nx;
      const drop = (heights[i]! - heights[n]!) / length2(dx, dy);
      if (drop > best) {
        best = drop;
        next = n;
      }
    }
    if (next < 0) return null;
    const cell = { x: next % size, y: Math.floor(next / size) };
    path.push(cell);
    // Konec ve vodě toku (tůňky mokřadů do `water` už patří, ale leží dál od vody než stružka).
    if (water[next]) return ctx.fordDistance[next]! < WETLANDS.fordDistanceCells ? null : path;
    if (!ctx.free(cell.x, cell.y) || occupied[next]) return null;
    i = next;
  }
  return null;
}

/** Vyhloubí tůňku: políčko vody, dno pod nejnižším sousedem (ne pod nejnižší políčko krajiny). */
function dig(
  heights: Float32Array,
  water: Uint8Array,
  ctx: Context,
  cell: WetlandCell,
  depthM: number,
): void {
  const { size } = ctx;
  let rim = Infinity;
  for (const [dx, dy] of NEIGHBOURS_8)
    rim = Math.min(rim, heightOf(heights, size, cell.x + dx, cell.y + dy));
  const i = cell.y * size + cell.x;
  heights[i] = Math.max(ctx.input.floorM, Math.min(heights[i]!, rim - depthM));
  water[i] = 1;
}

function rollCount(random: Random, [min, max]: readonly [number, number]): number {
  return min + Math.floor(random.next() * (max - min + 1));
}

/** Označí okolí políček (`spacingCells`) – další mokřad ani prameniště se nepřiblíží. */
function markOccupied(occupied: Uint8Array, size: number, cells: readonly WetlandCell[]): void {
  const s = WETLANDS.spacingCells;
  for (const c of cells) {
    for (let y = Math.max(0, c.y - s); y <= Math.min(size - 1, c.y + s); y++) {
      for (let x = Math.max(0, c.x - s); x <= Math.min(size - 1, c.x + s); x++) {
        occupied[y * size + x] = 1;
      }
    }
  }
}

/** Mokřady krajiny – u krajin bez nich (terén 1, mapy bez vody) prázdný seznam. */
export function wetlandsOf(landscape: Landscape): readonly Wetland[] {
  return landscape.wetlands ?? [];
}

/** Prameniště krajiny – u krajin bez nich prázdný seznam. */
export function springsOf(landscape: Landscape): readonly Spring[] {
  return landscape.springs ?? [];
}

const pondCache = new WeakMap<Landscape, Uint8Array>();

/**
 * Tůňky mokřadů a pramenišť (1 = políčko tůňky) – voda krajiny mimo osu potoka a řeky (síť pěšin
 * je bere jako vodu bez brodu). V mezipaměti podle krajiny.
 */
export function pondMaskOf(landscape: Landscape): Uint8Array {
  const cached = pondCache.get(landscape);
  if (cached) return cached;
  const { size } = landscape;
  const mask = new Uint8Array(size * size);
  for (const w of wetlandsOf(landscape)) for (const p of w.pools) mask[p.y * size + p.x] = 1;
  for (const s of springsOf(landscape)) mask[s.pool.y * size + s.pool.x] = 1;
  pondCache.set(landscape, mask);
  return mask;
}

/** Terén pro `keepWetlands` – výšky, voda, mokřady a prameniště (průchod typu je mění na místě). */
interface WetTerrain {
  readonly size: number;
  readonly heights: Float32Array;
  readonly water: Uint8Array;
  wetlands?: readonly Wetland[];
  springs?: readonly Spring[];
}

/**
 * Po průchodu prémiového typu, který mění terén (`before` – výšky a voda před ním): mokřad nebo
 * prameniště, kde průchod změnil výšku nebo přidal vodu (řeka, ostrožna, lom…), zmizí – tůňka se
 * zasype na nejnižšího souseda a přestane být vodou. Prvky typu tak mokřady nezasáhnou.
 */
export function keepWetlands(
  terrain: WetTerrain,
  before: { readonly heights: Float32Array; readonly water: Uint8Array },
): void {
  const { size, heights, water } = terrain;
  // Průchod řeky posune celou krajinu (nejnižší políčko je pak v řece) – posun všech políček
  // (medián změny) změnou není.
  const change = new Float32Array(heights.length);
  for (let i = 0; i < heights.length; i++) change[i] = heights[i]! - before.heights[i]!;
  const shift = change.slice().sort()[change.length >> 1]!;
  const touched = (cells: readonly WetlandCell[]): boolean =>
    cells.some(({ x, y }) => {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = Math.min(size - 1, Math.max(0, x + dx));
          const ny = Math.min(size - 1, Math.max(0, y + dy));
          const i = ny * size + nx;
          if (Math.abs(change[i]! - shift) > 0.01 || water[i] !== before.water[i]) return true;
        }
      }
      return false;
    });
  // Zasypaná tůňka dostane výšku nejnižšího souseda – nevznikne hrbol (svah průchodu typu dál
  // stále klesá).
  const fill = ({ x, y }: WetlandCell): void => {
    let low = Infinity;
    for (const [dx, dy] of NEIGHBOURS_8) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || water[ny * size + nx]) continue;
      low = Math.min(low, heights[ny * size + nx]!);
    }
    const i = y * size + x;
    if (low < Infinity) heights[i] = Math.max(heights[i]!, low);
    water[i] = 0;
  };
  if (terrain.wetlands) {
    terrain.wetlands = terrain.wetlands.filter((w) => {
      if (!touched([...w.meadow, ...w.pools])) return true;
      w.pools.forEach(fill);
      return false;
    });
  }
  if (terrain.springs) {
    terrain.springs = terrain.springs.filter((s) => {
      if (!touched(s.rivulet.slice(0, -1))) return true;
      fill(s.pool);
      return false;
    });
  }
}

const wetCache = new WeakMap<Landscape, Uint8Array>();

/**
 * Mokřady a prameniště krajiny (1 = mokrá louka, tůňka nebo stružka bez konce ve vodě) – sem
 * nevedou prvky prémiových typů (stezka přes brod). V mezipaměti podle krajiny.
 */
export function wetMaskOf(landscape: Landscape): Uint8Array {
  const cached = wetCache.get(landscape);
  if (cached) return cached;
  const { size } = landscape;
  const mask = new Uint8Array(size * size);
  for (const w of wetlandsOf(landscape)) {
    for (const c of [...w.meadow, ...w.pools]) mask[c.y * size + c.x] = 1;
  }
  for (const s of springsOf(landscape)) {
    for (const c of s.rivulet.slice(0, -1)) mask[c.y * size + c.x] = 1;
  }
  wetCache.set(landscape, mask);
  return mask;
}

/**
 * Voda toků – `water` bez tůněk mokřadů a pramenišť (nový seznam). Prvky prémiových typů (masivy,
 * lom, naleziště u břehu) se řídí jen potokem a řekou, tůňka pro ně údolím ani břehem není.
 */
export function flowingWater(
  water: Uint8Array,
  size: number,
  wetlands: readonly Wetland[] | undefined,
  springs: readonly Spring[] | undefined,
): Uint8Array {
  const out = water.slice();
  for (const w of wetlands ?? []) for (const p of w.pools) out[p.y * size + p.x] = 0;
  for (const s of springs ?? []) out[s.pool.y * size + s.pool.x] = 0;
  return out;
}
