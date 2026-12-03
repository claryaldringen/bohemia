import { detCos, detSin, length2, smoothstep } from '../det-math';
import { distanceToMask, MinHeap } from '../grid';
import { createRandom, type Random } from '../random';
import {
  arcLengths,
  heightAt,
  rasterize,
  SAMPLE_STEP,
  smoothPolyline,
  type ChannelSample,
} from '../stream';
import type { Terrain } from '../terrain';
import { CELL_SIZE_M, type Promontory, type StreamPoint } from '../types';

// Řeka prémiových krajin (premium-landscapes.md – Typy krajin, Kostra světa):
// vyvýšenina nad brodem a soutok. V prémiovém průchodu 1 je řeka nový tok vedle potoka, který
// vstupuje a vystupuje na náhodných okrajích (vývojová verze); v průchodu 2 (prémie na kostře)
// je řeka z výřezu kostry (`skeleton/terrain.ts`) a průchod přidá jen prvky typu. Terén řeky počítá jen
// server při generování (výšky, voda a osa řeky jdou do prohlížeče hotové). Soubor hlídá ESLint
// jako deterministickou vrstvu (jen det-math), ale pomocné funkce osy potoka ze `stream.ts`
// (`arcLengths`, `smoothPolyline`, `rasterize`) používají `Math.hypot` – smí, protože je volá
// jen server při generování terénu. Čísla jsou návrh Clauda, doladí je kalibrace.

/** Řeka (spec: širší a hlubší než potok, brody jen na 1–2 místech). */
export const RIVER = {
  /**
   * Šířka vody mezi břehy (m): aspoň `streamFactor` × medián šířky potoka téže mapy, nikdy pod
   * `minM` ani nad `maxM` (ani v brodu); v tomto rozsahu ji určí seed řeky a podél toku se mění.
   */
  width: { streamFactor: 1.5, minM: 25, maxM: 45 },
  /** Počet brodů. */
  fords: [1, 2],
  /**
   * V brodu je řeka širší (násobek šířky, nejvýš `width.maxM`), mělký úsek ± tolik políček podél
   * toku.
   */
  fordWiden: 1.4,
  fordHalfCells: 1.5,
  /** Brody leží v této části délky toku, dva brody aspoň `fordSpacing` délky od sebe. */
  fordSpan: [0.2, 0.8],
  fordSpacing: 0.3,
  /** Osa řeky nejblíž k místu pro vesnici (políčka) – louky a les vsi zůstanou. */
  villageMinCells: 20,
  /** Od vody potoka (políčka) – řeka vede vlastním údolím a s potokem se nespojí. */
  streamGapCells: 9,
  /** Konce řeky aspoň takový podíl strany mapy od sebe. */
  minSpan: 0.6,
  /** Hladina nad dnem (m) – řeka je hlubší než potok (0,6 m). */
  depthM: 1.2,
  /** Meandry: dlouhá a krátká vlna (políčka), podíl krátké vlny, amplituda (políčka). */
  wave: [28, 40],
  shortWave: [11, 15],
  shortShare: 0.3,
  amplitude: [1.5, 3],
  /** Údolí: rovná niva podél vody (políčka) a její výška nad hladinou (m), dál svah jako potok. */
  floodplainCells: 2,
  floodplainM: 0.4,
  valleySlope: 0.9,
  /** Údolí ani ostrožna nezmění rovinu kolem místa pro vesnici (políčka), plně od druhé meze. */
  villageKeep: [17, 27],
} as const;

/**
 * Ostrožna nad brodem a nad soutokem (Martin 28. 11. 2026: plošina pro velké hradiště, šíje pro
 * předhradí). Plošina nahoře je rovná elipsa – poloosa podél ostrožny (od vody do vnitrozemí)
 * a napříč (políčka), ≈ 285 × 225 m, ≈ 5 ha. Za plošinou šíje do vnitrozemí: předhradí široké
 * `2 × neckHalfWidth` a dlouhé `neckLength` s mírným spádem `neckFallM`, pak hřbet `ridgeFallM`.
 * Svahy `fallM` (m na políčko).
 */
export const SPUR = {
  halfLength: 9.5,
  halfWidth: 7.5,
  neckHalfWidth: 2.5,
  neckLength: 8,
  neckFallM: 0.25,
  fallM: 3.5,
  ridgeFallM: 1.2,
  /** Plocha ostrožny začíná tolik políček za okrajem vody (svah ke břehu). */
  bankGap: 1.2,
  /**
   * Kontrola typu: plošina – místa nejvýš `plateauDropM` pod a nad výškou plochy, k šíji jen po
   * konec elipsy – aspoň `minPlateauHa`, jinak pokus neprojde.
   */
  plateauDropM: 1,
  minPlateauHa: 4,
  /** Potok a jiné části řeky aspoň tolik políček od plošiny (vyvýšenina nad brodem). */
  otherWaterCells: 4,
  /**
   * Plošina aspoň tolik políček od místa pro vesnici a předhradí aspoň `neckVillageCells` – kus
   * smí do kraje roviny vsi (`RIVER.villageKeep`), místo celé za ní má přednost.
   */
  villageCells: 20,
  neckVillageCells: 22,
} as const;

/**
 * Soutok: ostrožna mezi řekou a potokem nad soutokem, soutok za vsí (po proudu). Ostrožna je
 * 30–80 m nad hladinou řeky v soutoku (Martin 29. 11. 2026: „Ať je to od 30 do 80“) – výběžek
 * vyšší krajiny mezi dvěma zaříznutými údolími (`upland`), čelo ke vodě strmé a skalní.
 */
export const CONFLUENCE = {
  heightM: [30, 80],
  /** Rameno řeky přitéká k potoku pod úhlem (stupně od směru proti proudu potoka). */
  angleDeg: [25, 80],
  /** Ústí ramene – v tomto okolí soutoku se řeka k potoku smí přiblížit (políčka). */
  funnelCells: 16,
  /** Délka ramene řeky aspoň (políčka). */
  minBranchCells: 25,
  /** Střed ostrožny nejvýš tolik políček od soutoku (na ose klínu mezi toky). */
  maxCells: 42,
  /** Průchod 1: kolik míst soutoku na potoce zkusit (velká ostrožna se ke vsi nevejde všude). */
  junctionTries: 12,
  /**
   * Čelo ostrožny: svah od okraje plošiny (m na políčko – ≈ 43°, skála) a stěna u vody nejvýš
   * `bankWallM` – plošina je od vody `SPUR.bankGap` + (výška − `bankWallM`) / `faceFallM`.
   */
  faceFallM: 14,
  bankWallM: 10,
  /**
   * Vyšší krajina kolem ostrožny (návrh Clauda): terén se zvedne k výšce plošiny – plně do
   * `spreadCells[0]` od bodu `backCells` za středem ostrožny (k šíji), dál pozvolna do
   * `spreadCells[1]` – ostrožna je výběžek vyšší krajiny za ní. Řeka i potok tečou
   * zaříznutými údolími – dno `floorCells` od vody, dál stěna `wallFallM` (m na políčko). Ke vsi
   * krajina klesá – od místa pro vesnici stoupá pozvolna mezi `villageCells` (rovina a louky vsi
   * zůstanou).
   */
  upland: {
    backCells: 16,
    spreadCells: [20, 52],
    floorCells: 2,
    wallFallM: 10,
    villageCells: [22, 40],
  },
} as const;

/** Odstup plošiny ostrožny soutoku od vody (políčka) pro výšku `heightM` – čelo se vejde. */
export function confluenceGap(heightM: number): number {
  return SPUR.bankGap + Math.max(0, heightM - CONFLUENCE.bankWallM) / CONFLUENCE.faceFallM;
}

/** Trasa řeky: přirážka za blízkost okraje mapy (pás políček a cena na políčko pásu). */
const RIVER_ROUTE = {
  edgeCells: 14,
  edgeCost: 0.4,
} as const;

const M = { maxBedDrop: 0.7 * RIVER.valleySlope, mapMargin: 4 } as const;

/**
 * Meandr smí od trasy do zakázaného okolí (ves, potok) nejvýš o tolik políček minus poloviční
 * šířka řeky – břeh pak zůstane, kde dovolí kontrola vodních políček (`riverWaterOk`).
 */
const MEANDER_SLACK_CELLS = 2.7;

type Cell = { x: number; y: number };

// ── Pomocné ──────────────────────────────────────────────────────────────────────────────────

function range(random: Random, [min, max]: readonly [number, number]): number {
  return min + random.next() * (max - min);
}

function cellDistance(a: Cell, b: Cell): number {
  return length2(a.x - b.x, a.y - b.y);
}

function clampCell(v: number, size: number): number {
  return Math.min(size - 1, Math.max(0, Math.round(v)));
}

function cellIndex(p: Cell, size: number): number {
  return clampCell(p.y, size) * size + clampCell(p.x, size);
}

/** Strany okraje mapy, na kterých políčko leží (bity: 1 nahoře, 2 dole, 4 vlevo, 8 vpravo). */
function borderSides(i: number, size: number): number {
  const x = i % size;
  const y = Math.floor(i / size);
  return (
    (y === 0 ? 1 : 0) | (y === size - 1 ? 2 : 0) | (x === 0 ? 4 : 0) | (x === size - 1 ? 8 : 0)
  );
}

/** Vzdálenost políčka od okraje mapy (políčka). */
export function borderDistance(i: number, size: number): number {
  const x = i % size;
  const y = Math.floor(i / size);
  return Math.min(x, y, size - 1 - x, size - 1 - y);
}

/**
 * Trasa toku se drží dál od okraje mapy (od okraje odbočí, ne aby vedla podél něj) – přirážka
 * k ceně kroku v pásu `RIVER_ROUTE.edgeCells` u okraje.
 */
export function edgePenalty(i: number, size: number): number {
  return Math.max(0, RIVER_ROUTE.edgeCells - borderDistance(i, size)) * RIVER_ROUTE.edgeCost;
}

/** Políčka souše dosažitelná z bodu po souši (4-sousedství) – strana vody s tímto bodem. */
export function landRegion(water: Uint8Array, size: number, from: Cell): Uint8Array {
  const region = new Uint8Array(size * size);
  const start = cellIndex(from, size);
  if (water[start]) return region;
  const queue = [start];
  region[start] = 1;
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k]!;
    const x = i % size;
    const y = Math.floor(i / size);
    if (x > 0) visit(i - 1);
    if (x < size - 1) visit(i + 1);
    if (y > 0) visit(i - size);
    if (y < size - 1) visit(i + size);
  }
  return region;

  function visit(n: number): void {
    if (region[n] || water[n]) return;
    region[n] = 1;
    queue.push(n);
  }
}

/**
 * Nejlevnější cesta po políčkách (Dijkstra, 8 směrů) z některého startu k prvnímu cíli. Cena
 * kroku Infinity = tudy nejde. Vrací políčka od startu k cíli, nebo null.
 */
export function cheapestPath(
  size: number,
  starts: readonly number[],
  stepCost: (from: number, to: number, length: number) => number,
  isGoal: (i: number) => boolean,
): number[] | null {
  const cost = new Float64Array(size * size).fill(Infinity);
  const previous = new Int32Array(size * size).fill(-1);
  const heap = new MinHeap();
  for (const s of starts) {
    cost[s] = 0;
    heap.push(s, 0);
  }
  while (heap.size > 0) {
    const i = heap.pop();
    if (isGoal(i)) {
      const path: number[] = [];
      for (let j = i; j !== -1; j = previous[j]!) path.push(j);
      return path.reverse();
    }
    const x = i % size;
    const y = Math.floor(i / size);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const n = ny * size + nx;
        const step = stepCost(i, n, dx !== 0 && dy !== 0 ? Math.SQRT2 : 1);
        if (step === Infinity) continue;
        const next = cost[i]! + step;
        if (next < cost[n]!) {
          cost[n] = next;
          previous[n] = i;
          heap.push(n, next);
        }
      }
    }
  }
  return null;
}

export function reliefOf(heights: Float32Array): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const h of heights) {
    min = Math.min(min, h);
    max = Math.max(max, h);
  }
  return { min, max };
}

/** Body lomené čáry znovu po krocích `step` (políčka). */
function resampleLine(points: readonly Cell[], step: number): Cell[] {
  const along = arcLengths(points);
  const total = along.at(-1)!;
  const count = Math.max(2, Math.round(total / step) + 1);
  const out: Cell[] = [];
  let segment = 0;
  for (let k = 0; k < count; k++) {
    const s = (total * k) / (count - 1);
    while (segment < points.length - 2 && along[segment + 1]! < s) segment++;
    const a = points[segment]!;
    const b = points[segment + 1]!;
    const length = along[segment + 1]! - along[segment]!;
    const t = length > 0 ? (s - along[segment]!) / length : 0;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

function tangentAt(points: readonly Cell[], k: number): { tx: number; ty: number } {
  const a = points[Math.max(0, k - 1)]!;
  const b = points[Math.min(points.length - 1, k + 1)]!;
  const length = length2(b.x - a.x, b.y - a.y) || 1;
  return { tx: (b.x - a.x) / length, ty: (b.y - a.y) / length };
}

// ── Tvar toku ────────────────────────────────────────────────────────────────────────────────

/** Vylosované vlastnosti řeky – vlny meandrů a šířky. */
export interface RiverLook {
  readonly wave: number;
  readonly shortWave: number;
  readonly phase: number;
  readonly shortPhase: number;
  readonly amplitude: number;
  readonly widthPhase: number;
  readonly widthPhase2: number;
  readonly bankPhase: number;
  /** Nejmenší šířka řeky (m) – podle potoka téže mapy – a rozpětí nad ní až do `width.maxM`. */
  readonly minWidthM: number;
  readonly spanM: number;
  /** Střed šířky řeky v rozpětí (0,2–0,7) – ze seedu. */
  readonly widthShare: number;
}

/** Medián šířky vody potoka (m) z bodů osy. */
export function streamMedianWidthM(stream: readonly StreamPoint[]): number {
  const widths = stream
    .map((p) => (p.halfWidthLeft + p.halfWidthRight) * CELL_SIZE_M)
    .sort((a, b) => a - b);
  if (widths.length === 0) return 0;
  const mid = Math.floor(widths.length / 2);
  return widths.length % 2 === 1 ? widths[mid]! : (widths[mid - 1]! + widths[mid]!) / 2;
}

/** Nejmenší šířka řeky (m) na mapě s tímto potokem – `RIVER.width`. */
export function riverMinWidthM(stream: readonly StreamPoint[]): number {
  const { streamFactor, minM, maxM } = RIVER.width;
  return Math.min(maxM, Math.max(minM, streamFactor * streamMedianWidthM(stream)));
}

export function riverLook(random: Random, stream: readonly StreamPoint[]): RiverLook {
  const minWidthM = riverMinWidthM(stream);
  return {
    wave: range(random, RIVER.wave),
    shortWave: range(random, RIVER.shortWave),
    phase: random.next() * Math.PI * 2,
    shortPhase: random.next() * Math.PI * 2,
    amplitude: range(random, RIVER.amplitude),
    widthPhase: random.next() * Math.PI * 2,
    widthPhase2: random.next() * Math.PI * 2,
    bankPhase: random.next() * Math.PI * 2,
    minWidthM,
    spanM: RIVER.width.maxM - minWidthM,
    widthShare: 0.2 + 0.5 * random.next(),
  };
}

/** Vlna šířky řeky ve vzdálenosti `s` (políčka) podél toku, v [−1, 1]. */
function widthWave(look: RiverLook, s: number): number {
  return (
    0.65 * detSin((2 * Math.PI * s) / 31 + look.widthPhase) +
    0.35 * detSin((2 * Math.PI * s) / 13 + look.widthPhase2)
  );
}

/**
 * Šířka vody (m) a podíl levého břehu ve vzdálenosti `s` (políčka) podél toku – v rozpětí
 * nejmenší šířky a `width.maxM` (střed ze seedu ± pětina rozpětí).
 */
function widthAt(look: RiverLook, s: number): { width: number; leftShare: number } {
  const wave = widthWave(look, s);
  return {
    width: look.minWidthM + look.spanM * (look.widthShare + 0.2 * wave),
    leftShare: 0.5 + 0.08 * detSin((2 * Math.PI * s) / 17 + look.bankPhase),
  };
}

/** Největší poloviční šířka řeky (políčka) – místo kolem osy pro meandr. */
function maxHalfCells(look: RiverLook): number {
  return (look.minWidthM + look.spanM * (look.widthShare + 0.2)) / 2 / CELL_SIZE_M;
}

/**
 * Profil šířky toku (koryta z kostry – `landscape/skeleton/rivers.ts`): šířka vody (m) ve
 * vzdálenosti `s` podél toku délky `length` (políčka); `wave` je vlna šířky řeky v [−1, 1].
 */
export type WidthProfile = (s: number, length: number, wave: number) => number;

/**
 * Osa řeky nad trasou po políčkách: vyhlazená trasa, mírné meandry (kde je místo – `room`
 * v políčkách od zakázaných míst), šířka podle `widthAt` (nebo profilu `profile`), každý břeh
 * vlastní odchylkou. Konce zůstanou na trase (u okrajů mapy, u soutoku) a meandry k nim utichnou.
 */
export function shapeChannel(
  base: readonly Cell[],
  look: RiverLook,
  size: number,
  room: (p: Cell) => number,
  s0 = 0,
  profile?: WidthProfile,
): ChannelSample[] {
  const along = arcLengths(base);
  const total = along.at(-1)!;
  const raw = base.map((p) => Math.min(look.amplitude, Math.max(0, room(p) - 0.5)));
  // Amplituda se podél toku mění plynule a nikde nepřesáhne místo kolem.
  const window = 16;
  const amp = raw.map((_, k) => {
    let low = Infinity;
    for (let j = Math.max(0, k - window); j <= Math.min(raw.length - 1, k + window); j++) {
      low = Math.min(low, raw[j]!);
    }
    return low;
  });
  const axis = base.map((p, k) => {
    const s = along[k]!;
    const taper = smoothstep(0, 8, s) * smoothstep(0, 8, total - s);
    const offset =
      (amp[k]! *
        taper *
        (detSin((2 * Math.PI * s) / look.wave + look.phase) +
          RIVER.shortShare * detSin((2 * Math.PI * s) / look.shortWave + look.shortPhase))) /
      (1 + RIVER.shortShare);
    const { tx, ty } = tangentAt(base, k);
    return {
      x: Math.min(size - 1, Math.max(0, p.x - ty * offset)),
      y: Math.min(size - 1, Math.max(0, p.y + tx * offset)),
    };
  });
  const points = resampleLine(axis, SAMPLE_STEP);
  const length = arcLengths(points).at(-1)!;
  return points.map((p, k) => {
    const s = (length * k) / (points.length - 1);
    const shaped = widthAt(look, s0 + s);
    const width = profile ? profile(s, length, widthWave(look, s0 + s)) : shaped.width;
    const { leftShare } = shaped;
    const { tx, ty } = tangentAt(points, k);
    return {
      x: p.x,
      y: p.y,
      s,
      tx,
      ty,
      left: (width * leftShare) / CELL_SIZE_M,
      right: (width * (1 - leftShare)) / CELL_SIZE_M,
      shallow: false,
      pool: false,
    };
  });
}

/** Dvě části toku daleko od sebe podél osy, ale blízko vzdušně (meandr by se spojil)? */
export function selfTouching(samples: readonly ChannelSample[]): boolean {
  for (let a = 0; a < samples.length; a += 2) {
    for (let b = a + 2; b < samples.length; b += 2) {
      const pa = samples[a]!;
      const pb = samples[b]!;
      const gap = pa.left + pa.right + pb.left + pb.right + 2;
      if (pb.s - pa.s < gap * 3) continue;
      if (length2(pa.x - pb.x, pa.y - pb.y) < gap) return true;
    }
  }
  return false;
}

/** Brody v daných bodech osy: mělký a širší úsek ± `fordHalfCells` podél toku. */
export function placeFords(samples: ChannelSample[], centers: readonly number[]): void {
  for (const c of centers) {
    const sc = samples[c]!.s;
    for (const p of samples) {
      const t = Math.abs(p.s - sc) / RIVER.fordHalfCells;
      if (t > 1) continue;
      p.shallow = true;
      const wanted = 1 + (RIVER.fordWiden - 1) * (0.5 + 0.5 * detCos(Math.PI * t));
      const width = (p.left + p.right) * CELL_SIZE_M;
      const widen = Math.max(1, Math.min(wanted, RIVER.width.maxM / width));
      p.left *= widen;
      p.right *= widen;
    }
  }
}

/**
 * Body osy pro brody: 1–2 v prostřední části toku (`fordSpan`), druhý aspoň `fordSpacing` délky
 * od prvního, mimo zakázané úseky (`allowed`). První může být předem dán (brod pod vyvýšeninou).
 * `maxCount` 1 = jediný brod (los počtu proběhne stejně, první brod vyjde jako se dvěma).
 */
export function chooseFords(
  samples: readonly ChannelSample[],
  random: Random,
  allowed: (k: number) => boolean,
  first: number | null = null,
  maxCount: 1 | 2 = 2,
): number[] {
  const total = samples.at(-1)!.s;
  const count = Math.min(maxCount, random.next() < 0.5 ? 1 : 2);
  const candidates = samples
    .map((p, k) => ({ k, s: p.s }))
    .filter(
      ({ k, s }) => s >= RIVER.fordSpan[0] * total && s <= RIVER.fordSpan[1] * total && allowed(k),
    );
  const fords: number[] = first === null ? [] : [first];
  for (let attempt = 0; fords.length < count && attempt < 24 && candidates.length > 0; attempt++) {
    const pick = candidates[Math.floor(random.next() * candidates.length)]!;
    if (fords.every((f) => Math.abs(samples[f]!.s - pick.s) >= RIVER.fordSpacing * total)) {
      fords.push(pick.k);
    }
  }
  return fords.sort((a, b) => a - b);
}

// ── Vyhloubení údolí ─────────────────────────────────────────────────────────────────────────

/** Nejnižší výška políček v kruhu (políčka) kolem bodu. */
function lowestAround(heights: Float32Array, size: number, p: Cell, radius: number): number {
  let lowest = heightAt(heights, size, p);
  for (
    let y = Math.max(0, Math.floor(p.y - radius));
    y <= Math.min(size - 1, Math.ceil(p.y + radius));
    y++
  ) {
    for (
      let x = Math.max(0, Math.floor(p.x - radius));
      x <= Math.min(size - 1, Math.ceil(p.x + radius));
      x++
    ) {
      if (length2(x - p.x, y - p.y) <= radius) lowest = Math.min(lowest, heights[y * size + x]!);
    }
  }
  return lowest;
}

/**
 * Voda teče z kopce i po políčkách: od nejvyššího vodního políčka řeky na okraji mapy (nebo od
 * daného políčka `from` – pramen uvnitř mapy) nemá žádné políčko dno výš než soused blíž prameni
 * (jako u potoka).
 */
function enforceDownhill(
  tileBed: Float32Array,
  water: Uint8Array,
  size: number,
  from?: number,
): void {
  let source = from !== undefined && water[from] ? from : -1;
  if (source === -1) {
    for (let i = 0; i < water.length; i++) {
      if (
        water[i] &&
        borderSides(i, size) !== 0 &&
        (source === -1 || tileBed[i]! > tileBed[source]!)
      ) {
        source = i;
      }
    }
  }
  if (source === -1) return;
  const hops = new Int32Array(water.length).fill(-1);
  hops[source] = 0;
  const queue = [source];
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k]!;
    const x = i % size;
    const y = Math.floor(i / size);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const n = ny * size + nx;
        if (!water[n]) continue;
        if (hops[n] === -1) {
          hops[n] = hops[i]! + 1;
          queue.push(n);
        }
        if (hops[n] === hops[i]! + 1) tileBed[n] = Math.min(tileBed[n]!, tileBed[i]! - 1e-4);
      }
    }
  }
}

export interface CarveInput {
  readonly terrain: Terrain;
  readonly samples: readonly ChannelSample[];
  /** Vodní políčka řeky. */
  readonly water: Uint8Array;
  /** Vodní políčka řeky, od kterých se vyhloubí údolí (u soutoku jen rameno). */
  readonly valleyFrom: Uint8Array;
  /** Dno bodu osy daného předem (dolní tok soutoku = koryto potoka), jinak null. */
  readonly fixedBed: (k: number) => number | null;
  /** Dno ramene nesmí klesnout pod tuto mez (soutok – dno pod soutokem). */
  readonly bedFloor: number;
  readonly floodplainCells: number;
  /**
   * Políčko, od kterého voda teče (koryta z kostry – vtok nebo pramen uvnitř mapy); jinak
   * nejvyšší vodní políčko na okraji mapy.
   */
  readonly source?: number;
  /** Údolí smí měnit i rovinu kolem místa pro vesnici (koryta z kostry vznikají dřív než ves). */
  readonly ignoreVillage?: boolean;
}

/**
 * Koryto a údolí řeky: dno podél osy jako klesající minimum terénu (prořízne sedla), vodní
 * políčka dostanou dno nejbližšího bodu osy, souš kolem se ke korytu svažuje – rovná niva
 * podél vody, pak svah jako u potoka. Rovinu kolem místa pro vesnici údolí nemění a voda potoka
 * zůstane. Vrací hladinu v bodech osy (m).
 */
export function carveRiver(input: CarveInput): number[] {
  const { terrain, samples, water, valleyFrom } = input;
  const { size, heights } = terrain;
  const bed: number[] = [];
  let level = Infinity;
  samples.forEach((p, k) => {
    const fixed = input.fixedBed(k);
    if (fixed !== null) {
      level = Math.min(level, fixed);
      bed.push(fixed);
      return;
    }
    level = Math.min(
      level,
      lowestAround(heights, size, p, Math.max(p.left, p.right) + 1.5) - RIVER.depthM,
    );
    bed.push(Math.max(level, input.bedFloor));
  });
  for (let k = bed.length - 2; k >= 0; k--) {
    if (input.fixedBed(k) !== null) continue;
    bed[k] = Math.min(bed[k]!, bed[k + 1]! + M.maxBedDrop * SAMPLE_STEP);
  }

  const tileBed = new Float32Array(size * size).fill(Infinity);
  const nearest = new Float32Array(size * size).fill(Infinity);
  samples.forEach((p, k) => {
    const reach = Math.ceil(Math.max(p.left, p.right)) + 2;
    for (
      let y = Math.max(0, Math.floor(p.y) - reach);
      y <= Math.min(size - 1, Math.ceil(p.y) + reach);
      y++
    ) {
      for (
        let x = Math.max(0, Math.floor(p.x) - reach);
        x <= Math.min(size - 1, Math.ceil(p.x) + reach);
        x++
      ) {
        const i = y * size + x;
        const d = length2(x - p.x, y - p.y);
        if (!water[i] || d >= nearest[i]!) continue;
        nearest[i] = d;
        tileBed[i] = bed[k]!;
      }
    }
  });
  enforceDownhill(tileBed, water, size, input.source);

  // Údolí: vzdálenost od vody ramene po mřížce a hladina nejbližšího vodního políčka.
  const distance = new Float64Array(size * size).fill(Infinity);
  const near = new Float32Array(size * size);
  const heap = new MinHeap();
  for (let i = 0; i < water.length; i++) {
    if (!valleyFrom[i]) continue;
    distance[i] = 0;
    near[i] = tileBed[i]! + RIVER.depthM;
    heap.push(i, 0);
  }
  const { max } = reliefOf(heights);
  while (heap.size > 0) {
    const i = heap.pop();
    const x = i % size;
    const y = Math.floor(i / size);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const n = ny * size + nx;
        const d = distance[i]! + (dx && dy ? Math.SQRT2 : 1);
        if (d >= distance[n]!) continue;
        // Dál, než kam svah údolí sahá nad nejvyšší terén, se nehledá.
        if (near[i]! + RIVER.valleySlope * (d - input.floodplainCells) > max + 1) continue;
        distance[n] = d;
        near[n] = near[i]!;
        heap.push(n, d);
      }
    }
  }
  const village = terrain.villageSite;
  for (let i = 0; i < heights.length; i++) {
    if (water[i]) {
      heights[i] = tileBed[i]!;
      continue;
    }
    if (terrain.water[i] || distance[i] === Infinity) continue;
    const top =
      near[i]! +
      RIVER.floodplainM +
      RIVER.valleySlope * Math.max(0, distance[i]! - input.floodplainCells);
    const h = heights[i]!;
    if (top >= h) continue;
    const keep = input.ignoreVillage ? 1 : villageKeep(i % size, Math.floor(i / size), village);
    heights[i] = h + (top - h) * keep;
  }
  return bed.map((b) => b + RIVER.depthM);
}

/** Jak moc smí úpravy řeky měnit terén políčka (0 = rovina kolem vsi zůstane). */
function villageKeep(x: number, y: number, village: Cell): number {
  return smoothstep(
    RIVER.villageKeep[0],
    RIVER.villageKeep[1],
    length2(x - village.x, y - village.y),
  );
}

// ── Ostrožna ─────────────────────────────────────────────────────────────────────────────────

/**
 * Naplánovaná ostrožna nad vodou – plocha nahoře, šíje a hřbet do vnitrozemí. Druh jako
 * `Promontory.kind`: vyvýšenina nad brodem, soutok, nebo ostrožna v ústí horského průsmyku
 * (`relief.ts` – `addPassHill`).
 */
export interface SpurPlan {
  readonly kind: Exclude<Promontory['kind'], 'meander' | 'stream-confluence'>;
  readonly center: Cell;
  /** Jednotkový směr od vody do vnitrozemí (k šíji). */
  readonly dir: Cell;
  /** Výška plochy (m) a hladina, nad kterou se měří. */
  readonly top: number;
  readonly reference: number;
  /** Svah od okraje plošiny (m na políčko); chybí = `SPUR.fallM`. */
  readonly faceFallM?: number;
  /** Spád hřbetu za šíjí (m na políčko); chybí = `SPUR.ridgeFallM`. */
  readonly ridgeFallM?: number;
  /**
   * Poloosy plošiny podél a napříč (políčka); chybí = `SPUR.halfLength` / `halfWidth` (větší
   * plošina skalní ostrožny podoby Loket – `meander-spur.ts`).
   */
  readonly halfLength?: number;
  readonly halfWidth?: number;
  /**
   * Tvar terénu už dal průchod typu (skalní ostrožna v meandru – `meander-spur.ts`, `sculptMassif`):
   * `addSkeletonSpur` terén nemění, jen přidá stěny u vody a popis ostrožny.
   */
  readonly sculpted?: boolean;
}

/** Rozměry plošiny ostrožny (poloosy, políčka) – volitelné, jinak `SPUR`. */
export type SpurSize = Pick<SpurPlan, 'halfLength' | 'halfWidth'>;

/** Poloosy plošiny ostrožny – podél (`a`) a napříč (`b`). */
function axesOf(size: SpurSize): { a: number; b: number } {
  return { a: size.halfLength ?? SPUR.halfLength, b: size.halfWidth ?? SPUR.halfWidth };
}

/** Souřadnice bodu vůči ostrožně (políčka): `u` podél osy (do vnitrozemí kladně), `v` napříč. */
function spurAxes(spur: Pick<SpurPlan, 'center' | 'dir'>, x: number, y: number): Cell {
  const dx = x - spur.center.x;
  const dy = y - spur.center.y;
  return { x: dx * spur.dir.x + dy * spur.dir.y, y: -dx * spur.dir.y + dy * spur.dir.x };
}

/** Leží bod na plošině (tam se terén srovná – i sníží)? */
function onPlateau(spur: SpurPlan, x: number, y: number): boolean {
  const { x: u, y: v } = spurAxes(spur, x, y);
  const { a, b } = axesOf(spur);
  return length2(u / a, v / b) <= 1;
}

/** Výška tvaru ostrožny v bodě (m) – rovná plošina, svahy, šíje s předhradím a hřbet. */
function spurHeight(spur: SpurPlan, x: number, y: number): number {
  const { x: u, y: v } = spurAxes(spur, x, y);
  const { a, b } = axesOf(spur);
  const e = length2(u / a, v / b);
  const outside = Math.max(0, e - 1) * Math.min(a, b);
  let shape = spur.top - (spur.faceFallM ?? SPUR.fallM) * outside;
  if (u > 0) {
    const du = Math.max(0, u - a);
    const fall =
      SPUR.neckFallM * Math.min(du, SPUR.neckLength) +
      (spur.ridgeFallM ?? SPUR.ridgeFallM) * Math.max(0, du - SPUR.neckLength);
    const dv = Math.max(0, Math.abs(v) - SPUR.neckHalfWidth);
    shape = Math.max(shape, spur.top - SPUR.fallM * dv - fall);
  }
  return shape;
}

/** Dosah tvaru ostrožny od středu (políčka) – dál terén nezvedá. */
function spurReach(spur: SpurPlan, ground: number): number {
  const rise = Math.max(0, spur.top - SPUR.neckFallM * SPUR.neckLength - ground);
  return axesOf(spur).a + SPUR.neckLength + rise / (spur.ridgeFallM ?? SPUR.ridgeFallM) + 1;
}

/**
 * Tvar ostrožny do terénu: plošinu srovná (vyšší terén sníží, nižší zvedne), jinde souš jen
 * zvedne – kde je vnitrozemí výš než plošina, šíje s předhradím navazuje na terén okolí. Vodu
 * nemění, rovinu vsi ne.
 */
export function sculptSpur(terrain: Terrain, water: Uint8Array, spur: SpurPlan): void {
  const { size, heights, villageSite } = terrain;
  const { min } = reliefOf(heights);
  const reach = Math.ceil(spurReach(spur, min));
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
      const shape = spurHeight(spur, x, y);
      const h = heights[i]!;
      if (shape <= h && !onPlateau(spur, x, y)) continue;
      heights[i] = h + (shape - h) * villageKeep(x, y, villageSite);
    }
  }
}

/**
 * Vyšší krajina kolem ostrožny soutoku (`CONFLUENCE.upland`): krajina kolem ostrožny stoupne jako
 * celek k výšce plošiny (o rozdíl plošiny a průměru terénu pod ní, ke vsi a do dálky méně) a řeka
 * i potok se do ní zaříznou – u vody souš stoupne jen po stěnu údolí. Ostrožna je tak výběžek
 * vyšší krajiny mezi dvěma údolími, šíje navazuje na terén za ní. Vodu nemění. Stoupnutí krajiny
 * jde do `Terrain.tilt` (úrodnost ho nepočítá, jako náběh průsmyku) – úrodnost vidí údolí jako
 * zářez do původního terénu.
 */
function raiseUpland(terrain: Terrain, spur: SpurPlan): void {
  const { size, heights, water, villageSite } = terrain;
  const U = CONFLUENCE.upland;
  const { plateau } = spurProbes(spur.center, spur.dir, spur);
  let ground = 0;
  for (const p of plateau) ground += heightAt(heights, size, p);
  const lift = spur.top - ground / plateau.length;
  if (lift <= 0) return;
  const waterDistance = distanceToMask(water, size);
  const tilt = terrain.tilt ?? new Float32Array(size * size);
  const core = {
    x: spur.center.x + spur.dir.x * U.backCells,
    y: spur.center.y + spur.dir.y * U.backCells,
  };
  for (let i = 0; i < heights.length; i++) {
    if (water[i]) continue;
    const p = { x: i % size, y: Math.floor(i / size) };
    const spread = 1 - smoothstep(U.spreadCells[0], U.spreadCells[1], cellDistance(p, core));
    if (spread <= 0) continue;
    const village = smoothstep(U.villageCells[0], U.villageCells[1], cellDistance(p, villageSite));
    const broad = lift * spread * village;
    const rise = Math.min(broad, U.wallFallM * Math.max(0, waterDistance[i]! - U.floorCells));
    heights[i] = heights[i]! + rise;
    // Úrodnost vidí krajinu bez stoupnutí, stěnu údolí jako svah (hřbítek výšky min(rise, broad − rise)).
    tilt[i] = tilt[i]! + Math.max(0, 2 * rise - broad);
  }
  terrain.tilt = tilt;
}

/** Body okraje plošiny (elipsa, 24 bodů) se středem a body předhradí (políčka). */
function spurProbes(
  center: Cell,
  dir: Cell,
  size: SpurSize = {},
): { plateau: Cell[]; neck: Cell[] } {
  const { a: halfLength, b: halfWidth } = axesOf(size);
  const at = (u: number, v: number): Cell => ({
    x: center.x + dir.x * u - dir.y * v,
    y: center.y + dir.y * u + dir.x * v,
  });
  const plateau = [center];
  const PROBES = 24;
  for (let j = 0; j < PROBES; j++) {
    const a = (2 * Math.PI * j) / PROBES;
    plateau.push(at(halfLength * detCos(a), halfWidth * detSin(a)));
  }
  const neck: Cell[] = [];
  for (const t of [0.5, 1]) {
    for (const side of [-1, 0, 1]) {
      neck.push(at(halfLength + t * SPUR.neckLength, side * SPUR.neckHalfWidth));
    }
  }
  return { plateau, neck };
}

/**
 * Vejde se ostrožna? Plošina celá na souši (aspoň `waterGap` od vody) aspoň `mapMargin` od okraje
 * mapy, předhradí na souši na mapě a obojí mimo jiné ostrožny krajiny. Rovina vsi: `'full'` =
 * plošina i předhradí za ní (úpravy terénu tam mění terén naplno, plošina celá rovná),
 * `'partial'` = plošina aspoň `SPUR.villageCells` a předhradí `SPUR.neckVillageCells` od vsi (kraj
 * plošiny u vsi vystoupá pozvolna, kolik zbude rovné, ohlídá kontrola typu); null = nevejde se.
 */
export function spurFit(
  terrain: Terrain,
  waterDistance: Float32Array,
  center: Cell,
  dir: Cell,
  waterGap: number,
  spurSize: SpurSize = {},
): 'full' | 'partial' | null {
  const { size, villageSite } = terrain;
  const { plateau, neck } = spurProbes(center, dir, spurSize);
  const keep = RIVER.villageKeep[1];
  const edge = (p: Cell): number => Math.min(p.x, p.y, size - 1 - p.x, size - 1 - p.y);
  let full = true;
  for (const p of plateau) {
    if (edge(p) < M.mapMargin || waterDistance[cellIndex(p, size)]! < waterGap) return null;
    const village = cellDistance(p, villageSite);
    if (village < SPUR.villageCells) return null;
    if (village < keep) full = false;
  }
  for (const p of neck) {
    if (edge(p) < 0 || waterDistance[cellIndex(p, size)]! < 1) return null;
    const village = cellDistance(p, villageSite);
    if (village < SPUR.neckVillageCells) return null;
    if (village < keep) full = false;
  }
  if (!clearOfPromontories(terrain, center, axesOf(spurSize).a)) return null;
  return full ? 'full' : 'partial';
}

/** Leží bod `q` na plošině rozšířené o `grow` políček? */
export function nearPlateau(
  spur: Pick<SpurPlan, 'center' | 'dir' | 'halfLength' | 'halfWidth'>,
  q: Cell,
  grow: number,
): boolean {
  const { x: u, y: v } = spurAxes(spur, q.x, q.y);
  const { a, b } = axesOf(spur);
  return length2(u / (a + grow), v / (b + grow)) < 1;
}

/**
 * Obrys plošiny ostrožny z upraveného terénu (32 paprsků od středu – místa nejvýš
 * `plateauDropM` pod a nad výškou plochy, k šíji jen po konec elipsy), šíje a plocha.
 */
export function describeSpur(terrain: Terrain, spur: SpurPlan): Promontory {
  const { heights, size } = terrain;
  const outline: Cell[] = [];
  const RAYS = 32;
  const { a: halfLength, b: halfWidth } = axesOf(spur);
  const limit = Math.max(halfLength, halfWidth) + 2;
  for (let j = 0; j < RAYS; j++) {
    const a = (2 * Math.PI * j) / RAYS;
    const cx = detCos(a);
    const cy = detSin(a);
    let r = 0;
    for (; r < limit; r += 0.1) {
      const p = { x: spur.center.x + cx * (r + 0.1), y: spur.center.y + cy * (r + 0.1) };
      const u = (p.x - spur.center.x) * spur.dir.x + (p.y - spur.center.y) * spur.dir.y;
      if (Math.abs(heightAt(heights, size, p) - spur.top) > SPUR.plateauDropM) break;
      if (u > halfLength) break;
    }
    outline.push({ x: spur.center.x + cx * r, y: spur.center.y + cy * r });
  }
  let area = 0;
  outline.forEach((p, j) => {
    const q = outline[(j + 1) % outline.length]!;
    area += p.x * q.y - q.x * p.y;
  });
  const neckAt = {
    x: spur.center.x + spur.dir.x * halfLength,
    y: spur.center.y + spur.dir.y * halfLength,
  };
  const across = { x: -spur.dir.y, y: spur.dir.x };
  return {
    kind: spur.kind,
    outline,
    neck: [
      {
        x: neckAt.x + across.x * SPUR.neckHalfWidth,
        y: neckAt.y + across.y * SPUR.neckHalfWidth,
      },
      {
        x: neckAt.x - across.x * SPUR.neckHalfWidth,
        y: neckAt.y - across.y * SPUR.neckHalfWidth,
      },
    ],
    center: { x: spur.center.x, y: spur.center.y },
    heightM: spur.top - spur.reference,
    areaHa: (Math.abs(area) / 2) * ((CELL_SIZE_M * CELL_SIZE_M) / 10_000),
  };
}

/**
 * Výšky stěn u bodů osy, kde ostrožna spadá k vodě – terén za okrajem vody (`SPUR.bankGap`)
 * nad hladinou, stěna od 1,5 m. Ostatní body beze stěny (0).
 */
function spurBanks(
  terrain: Terrain,
  points: readonly { x: number; y: number; left: number; right: number; tx: number; ty: number }[],
  levels: readonly number[],
  spurs: readonly SpurPlan[],
): { left: Float64Array; right: Float64Array } {
  const left = new Float64Array(points.length);
  const right = new Float64Array(points.length);
  points.forEach((p, k) => {
    if (
      !spurs.some((s) => {
        const { a, b } = axesOf(s);
        return cellDistance(p, s.center) <= a + b + 4;
      })
    ) {
      return;
    }
    for (const side of [1, -1] as const) {
      const half = side > 0 ? p.left : p.right;
      const probe = {
        x: p.x - p.ty * side * (half + SPUR.bankGap),
        y: p.y + p.tx * side * (half + SPUR.bankGap),
      };
      const wall = heightAt(terrain.heights, terrain.size, probe) - levels[k]!;
      if (wall > 1.5) (side > 0 ? left : right)[k] = wall;
    }
  });
  return { left, right };
}

// ── Řeka vedle potoka (vyvýšenina nad brodem) ─────────────────────────────────────

/** Zakázaná políčka a místo kolem pro trasu řeky. */
interface Constraints {
  readonly streamDistance: Float32Array;
  readonly side: Uint8Array;
}

function constraintsOf(terrain: Terrain): Constraints {
  return {
    streamDistance: distanceToMask(terrain.water, terrain.size),
    side: landRegion(terrain.water, terrain.size, terrain.villageSite),
  };
}

/** Místo kolem bodu pro meandr (políčka) – od vsi, od potoka a od ostrožny potoka. */
function roomAt(terrain: Terrain, c: Constraints, p: Cell): number {
  const i = cellIndex(p, terrain.size);
  let room = Math.min(
    cellDistance(p, terrain.villageSite) - RIVER.villageMinCells,
    c.streamDistance[i]! - RIVER.streamGapCells,
  );
  for (const promontory of terrain.promontories ?? []) {
    room = Math.min(room, cellDistance(p, promontory.center) - promontoryRadius(promontory) - 6);
  }
  return room;
}

function promontoryRadius(p: Promontory): number {
  let r = 0;
  for (const q of p.outline) r = Math.max(r, cellDistance(q, p.center));
  return r;
}

/**
 * Řeka se nedotkne potoka (kromě ústí u soutoku) a vsi se vyhne – vodní políčka i osa aspoň
 * `villageMinCells − 2` od místa pro vesnici (meandry a vyhlazení trasy smí kousek blíž).
 */
function riverWaterOk(
  terrain: Terrain,
  c: Constraints,
  water: Uint8Array,
  samples: readonly ChannelSample[],
  except: (i: number) => boolean = () => false,
): boolean {
  const { size, villageSite } = terrain;
  for (const p of samples) {
    if (cellDistance(p, villageSite) < RIVER.villageMinCells - 2) return false;
  }
  for (let i = 0; i < water.length; i++) {
    if (!water[i] || except(i)) continue;
    if (c.streamDistance[i]! < 3) return false;
    const p = { x: i % size, y: Math.floor(i / size) };
    if (cellDistance(p, villageSite) < RIVER.villageMinCells - 2) return false;
  }
  return true;
}

/**
 * Dokončení řeky: voda do terénu, ostrožny, stěny u vody, výšky znovu od nejnižšího políčka
 * (dno řeky bývá pod potokem) a ostrožny do dat krajiny.
 */
function finishRiver(
  terrain: Terrain,
  samples: readonly ChannelSample[],
  water: Uint8Array,
  levels: number[],
  spurs: readonly SpurPlan[],
  stream: readonly StreamPoint[],
  baseBank: (k: number) => { left: number; right: number } = () => ({ left: 0, right: 0 }),
): Terrain {
  const { heights } = terrain;
  for (let i = 0; i < water.length; i++) if (water[i]) terrain.water[i] = 1;
  for (const spur of spurs) {
    if (spur.kind === 'confluence') raiseUpland(terrain, spur);
    sculptSpur(terrain, terrain.water, spur);
  }
  const banks = spurBanks(terrain, samples, levels, spurs);
  const streamSamples = stream.map((p, k) => ({
    x: p.x,
    y: p.y,
    left: p.halfWidthLeft,
    right: p.halfWidthRight,
    ...tangentAt(stream, k),
  }));
  const streamBanks = spurBanks(
    terrain,
    streamSamples,
    stream.map((p) => p.level),
    spurs,
  );
  const { min } = reliefOf(heights);
  const shift = Math.min(0, min);
  for (let i = 0; i < heights.length; i++) heights[i] = heights[i]! - shift;
  terrain.stream = stream.map((p, k) => {
    const point: StreamPoint = { ...p, level: p.level - shift };
    if (streamBanks.left[k]! === 0 && streamBanks.right[k]! === 0) return point;
    return {
      ...point,
      bankLeft: Math.max(p.bankLeft ?? 0, streamBanks.left[k]!),
      bankRight: Math.max(p.bankRight ?? 0, streamBanks.right[k]!),
    };
  });
  terrain.river = samples.map((p, k) => ({
    x: p.x,
    y: p.y,
    halfWidthLeft: p.left,
    halfWidthRight: p.right,
    level: levels[k]! - shift,
    shallow: p.shallow,
    bankLeft: Math.max(baseBank(k).left, banks.left[k]!),
    bankRight: Math.max(baseBank(k).right, banks.right[k]!),
  }));
  const described = spurs.map((spur) =>
    describeSpur(terrain, { ...spur, top: spur.top - shift, reference: spur.reference - shift }),
  );
  if (described.length > 0) {
    terrain.promontories = [...(terrain.promontories ?? []), ...described];
  }
  return terrain;
}

// ── Soutok ───────────────────────────────────────────────────────────────────────────────────

/** Směr osy toku od bodu `k` o `cells` políček podél osy (dopředu kladně, dozadu záporně). */
export function directionAlong(points: readonly Cell[], k: number, cells: number): Cell {
  const steps = Math.round(Math.abs(cells) / SAMPLE_STEP);
  const j = Math.min(points.length - 1, Math.max(0, k + Math.sign(cells) * steps));
  const dx = points[j]!.x - points[k]!.x;
  const dy = points[j]!.y - points[k]!.y;
  const length = length2(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

/**
 * Střed ostrožny nad soutokem `j` na ose klínu `dir` (políčka) – nejblíž soutoku, kde se plošina
 * vejde mezi oba toky (`spurFit`, aspoň `SPUR.bankGap` od vody), nejvýš `CONFLUENCE.maxCells`
 * od soutoku; null = nevejde se.
 */
function confluenceSpot(
  terrain: Terrain,
  waterDistance: Float32Array,
  j: Cell,
  dir: Cell,
  gap: number,
): Cell | null {
  let partial: Cell | null = null;
  for (let d = SPUR.halfLength; d <= CONFLUENCE.maxCells; d += 0.5) {
    const p = { x: j.x + dir.x * d, y: j.y + dir.y * d };
    const fit = spurFit(terrain, waterDistance, p, dir, gap);
    if (fit === 'full') return p;
    if (fit === 'partial') partial ??= p;
  }
  return partial;
}

/**
 * Soutok: rameno řeky přitéká od okraje mapy k potoku pod vsí (po proudu) a řeka dál teče
 * dolním tokem potoka (koryto rozšířené na řeku). Potok nad soutokem zůstane jako přítok
 * a v úhlu mezi ním a ramenem vznikne ostrožna. Mění terén na místě; když se soutok nevejde,
 * vrací terén beze změny bez řeky.
 */
export function addConfluence(terrain: Terrain, seed: number): Terrain {
  const random = createRandom(seed);
  const look = riverLook(random, terrain.stream);
  const heightM = range(random, CONFLUENCE.heightM);
  const { size, villageSite } = terrain;
  const stream = terrain.stream;
  const c = constraintsOf(terrain);
  let nearestToVillage = 0;
  stream.forEach((p, k) => {
    if (cellDistance(p, villageSite) < cellDistance(stream[nearestToVillage]!, villageSite)) {
      nearestToVillage = k;
    }
  });
  const loopEnd = promontoryLoopEnd(terrain);
  const candidates: number[] = [];
  for (let k = nearestToVillage + 1; k < stream.length - 20; k += 2) {
    const p = stream[k]!;
    if (cellDistance(p, villageSite) < RIVER.villageMinCells + 4) continue;
    if (Math.min(p.x, p.y, size - 1 - p.x, size - 1 - p.y) < 14) continue;
    if (k <= loopEnd + 12) continue;
    let clear = true;
    for (let j = k; j < stream.length && clear; j++) {
      if (cellDistance(stream[j]!, villageSite) < RIVER.villageMinCells - 2) clear = false;
    }
    if (clear) candidates.push(k);
  }
  for (let attempt = 0; attempt < CONFLUENCE.junctionTries && candidates.length > 0; attempt++) {
    const pick = Math.floor(random.next() * candidates.length);
    const junction = candidates.splice(pick, 1)[0]!;
    const result = tryConfluence(terrain, c, junction, look, heightM, random);
    if (result) return result;
  }
  return terrain;
}

/**
 * Voda potoka pod soutokem mimo koryto řeky (tůně potoka širší než řeka – nad `width.maxM`) je
 * zase souš: břeh těsně nad hladinou (rovná niva). Voda potoka nad soutokem (přítok) zůstane.
 */
function narrowLowerCourse(
  terrain: Terrain,
  stream: readonly StreamPoint[],
  junction: number,
  riverWater: Uint8Array,
): void {
  const { size, heights, water } = terrain;
  for (let i = 0; i < water.length; i++) {
    if (!water[i] || riverWater[i]) continue;
    const p = { x: i % size, y: Math.floor(i / size) };
    let nearest = 0;
    let best = Infinity;
    stream.forEach((q, k) => {
      const d = cellDistance(p, q);
      if (d < best) {
        best = d;
        nearest = k;
      }
    });
    if (nearest < junction) continue;
    water[i] = 0;
    heights[i] = Math.max(heights[i]!, stream[nearest]!.level + RIVER.floodplainM);
  }
}

/** Poslední bod osy potoka u smyčky ostrožny (−1 = potok bez ostrožny). */
function promontoryLoopEnd(terrain: Terrain): number {
  let end = -1;
  for (const promontory of terrain.promontories ?? []) {
    const radius = promontoryRadius(promontory) + 4;
    terrain.stream.forEach((p, k) => {
      if (cellDistance(p, promontory.center) <= radius) end = Math.max(end, k);
    });
  }
  return end;
}

function tryConfluence(
  terrain: Terrain,
  c: Constraints,
  junction: number,
  look: RiverLook,
  heightM: number,
  random: Random,
): Terrain | null {
  const { size, heights, villageSite } = terrain;
  const stream = terrain.stream;
  const j = stream[junction]!;
  const start = cellIndex(j, size);
  // Řeka vtéká a vytéká na různých okrajích – rameno ne tam, kde potok mapu opouští.
  const exit = stream.at(-1)!;
  const exitSides = borderSides(cellIndex(exit, size), size);
  const up = directionAlong(stream, junction, -8);
  const [a0, a1] = CONFLUENCE.angleDeg;
  const cosMax = detCos((a0 * Math.PI) / 180);
  const cosMin = detCos((a1 * Math.PI) / 180);
  const { min, max } = reliefOf(heights);
  const relief = Math.max(1, max - min);
  // Ústí ramene: kolem soutoku se řeka k potoku smí přiblížit – v klínu od směru proti proudu.
  const funnel = (i: number): boolean => {
    const p = { x: i % size, y: Math.floor(i / size) };
    const d = cellDistance(p, j);
    if (d > CONFLUENCE.funnelCells) return false;
    if (d <= 1.5) return true;
    const cos = ((p.x - j.x) * up.x + (p.y - j.y) * up.y) / d;
    return cos >= cosMin && cos <= cosMax && c.streamDistance[i]! >= 0.3 * d;
  };
  const allowed = (i: number): boolean => {
    if (i === start) return true;
    if (!c.side[i]) return false;
    const p = { x: i % size, y: Math.floor(i / size) };
    if (cellDistance(p, villageSite) < RIVER.villageMinCells) return false;
    return roomAt(terrain, c, p) >= 0 || funnel(i);
  };
  const path = cheapestPath(
    size,
    [start],
    (from, to, length) => {
      if (!allowed(to)) return Infinity;
      // Od soutoku proti proudu ramene: terén má stoupat (voda teče k soutoku).
      return (
        length * (1 + (4 * (heights[to]! - min)) / relief + edgePenalty(to, size)) +
        6 * Math.max(0, heights[from]! - heights[to]!)
      );
    },
    (i) => {
      const sides = borderSides(i, size);
      if (sides === 0 || (sides & exitSides) !== 0 || !allowed(i)) return false;
      const p = { x: i % size, y: Math.floor(i / size) };
      return (
        cellDistance(p, j) >= CONFLUENCE.minBranchCells &&
        cellDistance(p, exit) >= RIVER.minSpan * size
      );
    },
  );
  if (!path) return null;
  // Rameno po proudu: od okraje k soutoku, poslední bod přesně v ose potoka.
  const cells = path.map((i) => ({ x: i % size, y: Math.floor(i / size) })).reverse();
  cells[cells.length - 1] = { x: j.x, y: j.y };
  const branchBase = smoothPolyline(cells, size);
  branchBase[branchBase.length - 1] = { x: j.x, y: j.y };
  const slack = MEANDER_SLACK_CELLS - maxHalfCells(look);
  const branch = shapeChannel(branchBase, look, size, (p) => {
    const room = roomAt(terrain, c, p);
    return (cellDistance(p, j) < CONFLUENCE.funnelCells ? Math.min(room, 0) : room) + slack;
  });
  const branchEnd = branch.at(-1)!.s;
  // Dolní tok: body potoka od soutoku, koryto na šířku řeky (širší tůně potoka se zúží).
  const lower: ChannelSample[] = [];
  for (let k = junction; k < stream.length; k++) {
    const p = stream[k]!;
    const s = branchEnd + (k - junction) * SAMPLE_STEP;
    const { width, leftShare } = widthAt(look, s);
    lower.push({
      x: p.x,
      y: p.y,
      s,
      ...tangentAt(stream, k),
      left: (width * leftShare) / CELL_SIZE_M,
      right: (width * (1 - leftShare)) / CELL_SIZE_M,
      shallow: false,
      pool: false,
    });
  }
  const samples = [...branch.slice(0, -1), ...lower];
  samples.forEach((p, k) => {
    const t = tangentAt(samples, k);
    p.tx = t.tx;
    p.ty = t.ty;
  });
  if (selfTouching(branch)) return null;
  const junctionIndex = branch.length - 1;
  const junctionS = samples[junctionIndex]!.s;
  const fords = chooseFords(samples, random, (k) => Math.abs(samples[k]!.s - junctionS) > 10);
  placeFords(samples, fords);
  const water = rasterize(samples, heights, size);
  const branchWater = rasterize(branch, heights, size);
  const nearJunction = (i: number): boolean =>
    cellDistance({ x: i % size, y: Math.floor(i / size) }, j) <= CONFLUENCE.funnelCells;
  // Rameno se potoka nad soutokem nedotkne (kromě ústí) a vsi se vyhne.
  const ownBranch = new Uint8Array(size * size);
  for (let i = 0; i < ownBranch.length; i++) {
    ownBranch[i] = branchWater[i] && !terrain.water[i] ? 1 : 0;
  }
  if (!riverWaterOk(terrain, c, ownBranch, branch, nearJunction)) return null;
  const lowerBed = (k: number): number | null =>
    k >= junctionIndex ? stream[junction + (k - junctionIndex)]!.level - RIVER.depthM : null;
  const bedFloor = stream[junction]!.level - RIVER.depthM;
  // Ostrožna v úhlu mezi potokem nad soutokem a ramenem řeky.
  const along = directionAlong(
    samples.map((p) => ({ x: p.x, y: p.y })),
    junctionIndex,
    -8,
  );
  const bisector = { x: up.x + along.x, y: up.y + along.y };
  const length = length2(bisector.x, bisector.y);
  if (length < 0.2) return null;
  const dir = { x: bisector.x / length, y: bisector.y / length };
  const allWater = new Uint8Array(size * size);
  for (let i = 0; i < allWater.length; i++) allWater[i] = terrain.water[i] || water[i] ? 1 : 0;
  const waterDistance = distanceToMask(allWater, size);
  const center = confluenceSpot(terrain, waterDistance, j, dir, confluenceGap(heightM));
  if (!center) return null;
  const spurPlan = {
    kind: 'confluence' as const,
    center,
    dir,
    faceFallM: CONFLUENCE.faceFallM,
  };
  narrowLowerCourse(terrain, stream, junction, water);
  const levels = carveRiver({
    terrain,
    samples,
    water,
    valleyFrom: ownBranch,
    fixedBed: lowerBed,
    bedFloor,
    floodplainCells: RIVER.floodplainCells,
  });
  const reference = levels[junctionIndex]!;
  const spur: SpurPlan = { ...spurPlan, top: reference + heightM, reference };
  // Potok končí v soutoku (přítok), řeka teče dál jeho dolním tokem i se stěnami u něj.
  const lowerBank = (k: number): { left: number; right: number } => {
    const p = k >= junctionIndex ? stream[junction + (k - junctionIndex)] : undefined;
    return { left: p?.bankLeft ?? 0, right: p?.bankRight ?? 0 };
  };
  return finishRiver(
    terrain,
    samples,
    water,
    levels,
    [spur],
    stream.slice(0, junction + 1),
    lowerBank,
  );
}

// ── Soutok na kostře (premium: 2) ────────────────────────────────────────────────────────────

/** Stěny u vody z ostrožny do bodů toku (jako `finishRiver` u potoka). */
function withSpurBanks(
  terrain: Terrain,
  course: readonly StreamPoint[],
  spurs: readonly SpurPlan[],
): StreamPoint[] {
  const banks = spurBanks(
    terrain,
    course.map((p, k) => ({
      x: p.x,
      y: p.y,
      left: p.halfWidthLeft,
      right: p.halfWidthRight,
      ...tangentAt(course, k),
    })),
    course.map((p) => p.level),
    spurs,
  );
  return course.map((p, k) => {
    if (banks.left[k]! === 0 && banks.right[k]! === 0) return p;
    return {
      ...p,
      bankLeft: Math.max(p.bankLeft ?? 0, banks.left[k]!),
      bankRight: Math.max(p.bankRight ?? 0, banks.right[k]!),
    };
  });
}

/**
 * Ostrožna na hotové mapě (z kostry, i průsmyk – `relief.ts`): tvar do terénu, stěny u řek
 * a potoka (osy se nemění) a popis do dat krajiny. Mění terén na místě.
 */
export function addSkeletonSpur(terrain: Terrain, spur: SpurPlan): Terrain {
  if (spur.kind === 'confluence' && !spur.sculpted) raiseUpland(terrain, spur);
  if (!spur.sculpted) sculptSpur(terrain, terrain.water, spur);
  if (terrain.rivers) {
    terrain.rivers = terrain.rivers.map((course) => withSpurBanks(terrain, course, [spur]));
  }
  terrain.stream = withSpurBanks(terrain, terrain.stream, [spur]);
  terrain.promontories = [...(terrain.promontories ?? []), describeSpur(terrain, spur)];
  return terrain;
}

/** Leží ostrožna `center` (políčka, poloosa plošiny `halfLength`) mimo jiné ostrožny krajiny? */
function clearOfPromontories(
  terrain: Terrain,
  center: Cell,
  halfLength: number = SPUR.halfLength,
): boolean {
  return (terrain.promontories ?? []).every(
    (q) => cellDistance(center, q.center) >= promontoryRadius(q) + halfLength + 4,
  );
}
