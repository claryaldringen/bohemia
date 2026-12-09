import {
  borderGates,
  caravanFlow,
  createSkeletonCache,
  drainTarget,
  insideWorld,
  keptTrailPath,
  riverNameAt,
  riverNames,
  riverWidthM,
  trailFords,
  trailNode,
  trailPath,
  upstreamSize,
  worldBounds,
  worldDrainage,
  worldMask,
  type CellRect,
  type GridCell,
  type TrailConnection,
  type WorldMask,
} from '@bohemia/game';
import { encodePng, worldRelief } from './world-relief';

// Výkres kostry celého světa pro vývojovou mapu (world-description.md – Rozhodnutí plánu 14; Martin
// 4. 12. 2026: celý svět graficky vidí jen dev). Čistá funkce seedu světa; počítá se jednou na seed
// (mezipaměť, strop 4). Jen server – prohlížeč dostane hotové čáry v souřadnicích políček.

/** Strana mapy v políčkách (`SkeletonSlice.at` je 0–127). */
export const MAP_TILES = 128;

/** Bod na okraji mapy v souřadnicích políčka o straně `cellPx` (sever nahoře). */
export function portPoint(
  side: 'N' | 'E' | 'S' | 'W',
  at: number,
  cellPx: number,
): [number, number] {
  const along = ((at + 0.5) / MAP_TILES) * cellPx;
  switch (side) {
    case 'N':
      return [along, 0];
    case 'S':
      return [along, cellPx];
    case 'E':
      return [cellPx, cellPx - along];
    case 'W':
      return [0, cellPx - along];
  }
}

export interface WorldMapDrawing {
  /** Obdélník vnitřku i hor (`worldMask(seed).outer`) – velikost výkresu a výchozí výřez. */
  readonly bounds: CellRect;
  /** Horská políčka (pás hor kolem vnitřku) po řádcích: `[y, fromX, toX]`, meze včetně. */
  readonly mountains: readonly (readonly [y: number, fromX: number, toX: number])[];
  /**
   * Průlomy řek (`worldDrainage(seed).outlets`) – horská políčka, kudy voda odtéká z kotliny ven;
   * `river` = jméno řeky, která průlomem teče (null, kdyby jméno neměla).
   */
  readonly outlets: readonly { readonly cell: GridCell; readonly river: string | null }[];
  /**
   * Obrys vnitřku (hranice světa po horách) – uzavřená lomená čára po hranách políček (první bod =
   * poslední), rohy v souřadnicích světa (políčko x je čtverec x ± 0,5), vnitřek vlevo.
   */
  readonly border: readonly (readonly [number, number])[];
  /** Úsečky řek mezi středy map (po proudu) uvnitř i v horách, šířka v metrech. */
  readonly rivers: readonly {
    readonly from: [number, number];
    readonly to: [number, number];
    readonly widthM: number;
  }[];
  /** Stezky uvnitř hranice jako lomené čáry v rozích; tok = očekávané karavany za rok. */
  readonly trails: readonly {
    readonly points: readonly [number, number][];
    readonly caravansPerYear: number;
  }[];
  readonly nodes: readonly GridCell[];
  readonly fords: readonly GridCell[];
  readonly gates: readonly { readonly cell: GridCell; readonly index: number }[];
  /**
   * Jména řek (world-skeleton.md – Jména řek): jedno na tok, u prostřední mapy toku uvnitř hranice;
   * `angle` – natočení písma podél toku ve stupních SVG (sever nahoře), nikdy vzhůru nohama.
   */
  readonly riverNames: readonly {
    readonly name: string;
    readonly at: [number, number];
    readonly angle: number;
  }[];
  /**
   * Reliéf (`worldRelief` – výšková barva a stínování) jako PNG v data URL; políčko = pixel,
   * obdélník v souřadnicích SVG (x na východ, y = −sever), políčko (x, y) je čtverec x ± 0,5.
   */
  readonly relief: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly href: string;
  };
}

const CACHE_LIMIT = 4;
const cache = new Map<number, WorldMapDrawing>();

/** Políčka toku na každou stranu od prostředního, podle kterých se natočí písmo jména. */
const LABEL_SPAN = 3;

/** Jméno toku u jeho prostřední mapy uvnitř hranice, natočené podél toku (sever nahoře). */
function riverLabels(seed: number): WorldMapDrawing['riverNames'][number][] {
  const labels: WorldMapDrawing['riverNames'][number][] = [];
  for (const course of riverNames(seed).courses) {
    const cells = course.cells.filter((c) => insideWorld(seed, c));
    const mid = Math.floor(cells.length / 2);
    const at = cells[mid];
    if (at === undefined) continue;
    const a = cells[Math.max(0, mid - LABEL_SPAN)]!;
    const b = cells[Math.min(cells.length - 1, mid + LABEL_SPAN)]!;
    // osa y v SVG míří dolů (−y); písmo nikdy vzhůru nohama – úhel v (−90°, 90°]
    let angle = Math.round((Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI);
    if (angle > 90) angle -= 180;
    if (angle <= -90) angle += 180;
    labels.push({ name: course.name, at: [at.x, at.y], angle });
  }
  return labels;
}

/** Horská políčka masky po řádcích (souvislé úseky) – SVG je kreslí jako obdélníky. */
function mountainRows(mask: WorldMask): WorldMapDrawing['mountains'][number][] {
  const rows: WorldMapDrawing['mountains'][number][] = [];
  const { minX, maxX, minY, maxY } = mask.outer;
  for (let y = minY; y <= maxY; y++) {
    let from: number | null = null;
    for (let x = minX; x <= maxX + 1; x++) {
      const mountain = x <= maxX && mask.mountain({ x, y });
      if (mountain && from === null) from = x;
      if (!mountain && from !== null) {
        rows.push([y, from, x - 1]);
        from = null;
      }
    }
  }
  return rows;
}

/** Jednotkové kroky po hraně políčka ve směru V, S, Z, J (vnitřek vlevo). */
const STEPS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

/**
 * Obrys vnitřku masky – hrany mezi políčkem uvnitř a políčkem mimo, spojené do uzavřené čáry proti
 * směru hodinových ručiček (vnitřek vlevo). Rohy jsou v mřížce `2x`, `2y` (celá čísla – políčko x
 * je čtverec x ± 0,5). Vnitřek je souvislý a bez děr (world-mask.ts), takže vyjde jediná smyčka;
 * v rohu, kde se dvě políčka vnitřku dotýkají jen úhlopříčně, čára zahne doprava (políčka spojí).
 */
export function borderOutline(mask: WorldMask): WorldMapDrawing['border'][number][] {
  const { minX, maxX, minY, maxY } = mask.outer;
  // hrana z rohu (2x, 2y) směrem d; klíč rohu a směr
  const out = new Map<string, number[]>();
  const key = (x2: number, y2: number): string => `${x2},${y2}`;
  const add = (x2: number, y2: number, d: number): void => {
    const k = key(x2, y2);
    const list = out.get(k);
    if (list === undefined) out.set(k, [d]);
    else list.push(d);
  };
  let start: [number, number, number] | null = null;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!mask.inside({ x, y })) continue;
      const x2 = 2 * x;
      const y2 = 2 * y;
      // jih: na východ po spodní hraně; východ: na sever; sever: na západ; západ: na jih
      if (!mask.inside({ x, y: y - 1 })) {
        add(x2 - 1, y2 - 1, 0);
        start ??= [x2 - 1, y2 - 1, 0];
      }
      if (!mask.inside({ x: x + 1, y })) {
        add(x2 + 1, y2 - 1, 1);
      }
      if (!mask.inside({ x, y: y + 1 })) {
        add(x2 + 1, y2 + 1, 2);
      }
      if (!mask.inside({ x: x - 1, y })) {
        add(x2 - 1, y2 + 1, 3);
      }
    }
  }
  if (start === null) return [];
  const points: [number, number][] = [];
  const [sx, sy, sd] = start;
  let x2 = sx;
  let y2 = sy;
  let prev = -1;
  // každý roh má stejně příchodů jako odchodů – cesta skončí ve výchozím rohu, až hrany dojdou
  for (;;) {
    const list = out.get(key(x2, y2));
    if (list === undefined || list.length === 0) break;
    // dva odchody z jednoho rohu = úhlopříčný dotyk: přednost má zatočení doprava
    const d =
      prev < 0
        ? sd
        : list.length === 1
          ? list[0]!
          : (list.find((c) => c === (prev + 3) % 4) ?? list[0]!);
    list.splice(list.indexOf(d), 1);
    if (d !== prev) points.push([x2 / 2, y2 / 2]);
    const [dx, dy] = STEPS[d]!;
    x2 += 2 * dx;
    y2 += 2 * dy;
    prev = d;
  }
  points.push([sx / 2, sy / 2]);
  return points;
}

/** Výchozí výřez mapy světa – čtverec kolem obdélníku vnitřku i hor s okrajem 3 mapy. */
export function fullWorldView(bounds: CellRect): { x: number; y: number; size: number } {
  const width = bounds.maxX - bounds.minX + 1;
  const height = bounds.maxY - bounds.minY + 1;
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
    size: Math.max(width, height) + 6,
  };
}

/** Rohy cesty (zalomení a konce), ať SVG nenese každé políčko zvlášť. */
function corners(path: readonly GridCell[]): [number, number][] {
  const out: [number, number][] = [];
  path.forEach((c, i) => {
    const prev = path[i - 1];
    const next = path[i + 1];
    const straight =
      prev !== undefined &&
      next !== undefined &&
      next.x - c.x === c.x - prev.x &&
      next.y - c.y === c.y - prev.y;
    if (!straight) out.push([c.x, c.y]);
  });
  return out;
}

function compute(seed: number): WorldMapDrawing {
  const mask = worldMask(seed);
  const bounds = worldBounds(seed);
  const inside = (cell: GridCell): boolean => insideWorld(seed, cell);
  const skeleton = createSkeletonCache(seed);
  // řeky uvnitř i v horách (soutěska průlomu a odtok ven); mimo D voda neteče
  const rivers: WorldMapDrawing['rivers'][number][] = [];
  for (let x = mask.outer.minX; x <= mask.outer.maxX; x++) {
    for (let y = mask.outer.minY; y <= mask.outer.maxY; y++) {
      const cell = { x, y };
      if (!inside(cell) && !mask.mountain(cell)) continue;
      const widthM = riverWidthM(upstreamSize(seed, cell, skeleton));
      if (widthM === null) continue;
      const target = drainTarget(seed, cell);
      if (target === null) continue;
      rivers.push({ from: [x, y], to: [target.x, target.y], widthM });
    }
  }
  const flow = caravanFlow(seed);
  const trails: WorldMapDrawing['trails'][number][] = [];
  const nodes: GridCell[] = [];
  const fords: GridCell[] = [];
  // brod je políčko – přes jedno políčko s brodem smí vést dvě stezky, kreslí se jednou
  const fordKeys = new Set<string>();
  // bloky stezek kolem obdélníku vnitřku (o blok dál – spojení k sousednímu uzlu)
  const block = (c: number): number => Math.floor(c / 20);
  for (let bx = block(bounds.minX) - 1; bx <= block(bounds.maxX) + 1; bx++) {
    for (let by = block(bounds.minY) - 1; by <= block(bounds.maxY) + 1; by++) {
      const node = trailNode(seed, { x: bx, y: by });
      if (inside(node)) nodes.push(node);
      for (const dir of ['E', 'N'] as const) {
        const connection: TrailConnection = { block: { x: bx, y: by }, dir };
        // tříděná síť – vnitřní spojení celé, brána po první horu, zrušené nic
        const kept = keptTrailPath(seed, connection);
        if (kept.length < 2) continue;
        trails.push({
          points: corners(kept),
          caravansPerYear: flow.get(`${bx},${by},${dir}`)?.caravansPerYear ?? 0,
        });
        // brody jsou indexy celé cesty spojení (`trailPath`); za první horou brod není (bez stezky)
        const path = trailPath(seed, connection)!;
        for (const i of trailFords(seed, connection)) {
          const c = path[i];
          if (c === undefined || !inside(c)) continue;
          const key = `${c.x},${c.y}`;
          if (fordKeys.has(key)) continue;
          fordKeys.add(key);
          fords.push(c);
        }
      }
    }
  }
  const gates = borderGates(seed).map((g) => ({ cell: g.cell, index: g.index }));
  const relief = worldRelief(seed);
  const outlets = worldDrainage(seed).outlets.map((cell) => ({
    cell,
    river: riverNameAt(seed, cell),
  }));
  return {
    bounds: mask.outer,
    mountains: mountainRows(mask),
    outlets,
    border: borderOutline(mask),
    rivers,
    trails,
    nodes,
    fords,
    gates,
    riverNames: riverLabels(seed),
    relief: {
      x: relief.rect.minX - 0.5,
      y: -relief.rect.maxY - 0.5,
      width: relief.width,
      height: relief.height,
      href: `data:image/png;base64,${encodePng(relief.width, relief.height, relief.rgba).toString('base64')}`,
    },
  };
}

/** Výkres kostry světa seedu `worldSeed` – mezipaměť po seedu (strop 4). */
export function worldMapDrawing(worldSeed: number): WorldMapDrawing {
  const cached = cache.get(worldSeed);
  if (cached !== undefined) return cached;
  const drawing = compute(worldSeed);
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(worldSeed, drawing);
  return drawing;
}
