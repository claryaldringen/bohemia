import type { GridCell } from '../../village/people/world-grid';
import { createSkeletonCache, type SkeletonCache } from './drainage';
import { SKELETON } from './rules-skeleton';
import { seatSlot } from './sites';
import { skeletonSlice } from './slice';
import { trailEdgeRaw, trailPathRaw, type TrailConnection } from './trails';
import { worldMask, type WorldMask } from './world-mask';

// Hranice světa a brány (world-skeleton.md – Hranice světa; Martin 4. 12. 2026: „Zatím a“;
// Hranice po horách, Martin 9. 12. 2026): hráči bydlí ve vnitřku masky světa (`insideWorld`),
// za ním jsou hory a za nimi cizí země. Brána (hraniční průsmyk) je na každém spojení stezek
// kostry s jedním uzlem uvnitř a druhým mimo vnitřek; přechod je hraniční mapa pod horami
// (Rozhodnutí plánu 7). Čisté funkce seedu světa a souřadnic nad syrovou sítí stezek
// (`trailEdgeRaw`, `trailPathRaw` – tříděná síť `trail-mask.ts` brány nepotřebuje) a maskou. Jen
// celá čísla (bez odmocniny a úhlů), výsledek nezávisí na pořadí dotazů.

/** Brána světa – hraniční průsmyk na spojení stezky, které hranici přechází. */
export interface BorderGate {
  /**
   * Brána – poslední políčko spojení uvnitř hranice (od vnitřního uzlu); padla-li by na mapu
   * s řekou, posune se po spojení dovnitř na první mapu jen se stezkou (průchod – `seatSlot`
   * `'trail'`; průsmyk má jen stezku – návrh Clauda, world-skeleton.md – Hranice světa). Bez ní
   * až k vnitřnímu uzlu zůstane na přechodu a místo průsmyku tam není (stejně jako na uzlu
   * – křižovatce – u hranice).
   */
  readonly cell: GridCell;
  /** Hraniční políčko, kde stezka hranici přejde (poslední uvnitř, bez posunu) – poloha na obvodu. */
  readonly crossing: GridCell;
  readonly connection: TrailConnection;
  /** Uzel spojení uvnitř hranice. */
  readonly inner: GridCell;
  /** Pořadí kolem hranice (proti směru hodin od východu); sousední brány `index ± 1` (mod n). */
  readonly index: number;
  /**
   * Mapy po hranici k bráně `index + 1` – počet hraničních políček mezi jejich přechody; součet
   * přes brány = obvod hranice. Objížďka brány: karavana, které je mýto brány drahé, vjede
   * sousední branou a cesta za hranicí trvá den na mapu (Martin 4. 12. 2026: „Ano“ – plán mostů,
   * Rozhodnutí 21).
   */
  readonly mapsToNext: number;
}

/** Hraniční mapy – uvnitř se sousedem (N, E, S, W) mimo vnitřek (v horách) – v pořadí kolem hranice. */
interface BorderRing {
  /** Poloha hraničního políčka na obvodu podle klíče `x,y`. */
  readonly position: ReadonlyMap<string, number>;
  /** Obvod – počet hraničních políček. */
  readonly length: number;
}

const cellKey = (c: GridCell): string => `${c.x},${c.y}`;

/** Polorovina úhlu kolem středu: 0 = úhel [0, π) od východu, 1 = [π, 2π). */
function half(c: GridCell): number {
  return c.y > 0 || (c.y === 0 && c.x > 0) ? 0 : 1;
}

/**
 * Pořadí políček kolem středu proti směru hodin od východu – celočíselně (polorovina, pak znaménko
 * vektorového součinu); na stejném paprsku blíž středu dřív.
 */
function compareAround(a: GridCell, b: GridCell): number {
  const h = half(a) - half(b);
  if (h !== 0) return h;
  const cross = a.x * b.y - a.y * b.x;
  if (cross !== 0) return cross > 0 ? -1 : 1;
  return a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y);
}

/**
 * Obvod hranice – hraniční mapy masky seřazené kolem středu (obchůzka hranice; vnitřek je
 * hvězdicovitý kolem (0, 0) – Rozhodnutí plánu 1). Počítá se jen s branami (`computeGates`), ty
 * mají vlastní mezipaměť.
 */
function borderRing(mask: WorldMask): BorderRing {
  const inside = (x: number, y: number): boolean => mask.inside({ x, y });
  const { minX, maxX, minY, maxY } = mask.bounds;
  const cells: GridCell[] = [];
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      if (!inside(x, y)) continue;
      if (inside(x + 1, y) && inside(x - 1, y) && inside(x, y + 1) && inside(x, y - 1)) continue;
      cells.push({ x, y });
    }
  }
  cells.sort(compareAround);
  return {
    position: new Map(cells.map((c, i) => [cellKey(c), i])),
    length: cells.length,
  };
}

/** Brány světa a jejich políčka (`isBorderGate`). */
interface Gates {
  readonly list: readonly BorderGate[];
  readonly cells: ReadonlySet<string>;
}

/** Mezipaměť bran po seedech světa (graf kostry se nemění). */
const gateCache = new Map<number, Gates>();
/** Strop mezipaměti (seedy světa) – pak se vyprázdní; server zná jen jeden seed. */
const CACHE_LIMIT = 64;

/** Vede mapou na políčku jen stezka – průchod bez řeky (místo průsmyku)? */
function isPassage(worldSeed: number, cell: GridCell, cache: SkeletonCache): boolean {
  return seatSlot(skeletonSlice(worldSeed, cell, cache)) === 'trail';
}

interface Found {
  readonly cell: GridCell;
  readonly crossing: GridCell;
  readonly connection: TrailConnection;
  readonly inner: GridCell;
  readonly position: number;
  readonly key: string;
}

/**
 * Brána spojení: spojení s právě jedním uzlem uvnitř hranice, jinak null (spojení vnitřní – i to,
 * které hranici přejde jen ohybem, se ruší – nebo vnější). Cesta se čte od vnitřního uzlu k prvnímu políčku mimo
 * vnitřek – to je hora (každý soused vnitřku mimo něj je v pásu hor), přechod před ní hraniční mapa.
 */
function gateOf(
  worldSeed: number,
  connection: TrailConnection,
  mask: WorldMask,
  ring: BorderRing,
  cache: SkeletonCache,
): Found | null {
  const path = trailPathRaw(worldSeed, connection);
  if (path === null) return null;
  const firstInside = mask.inside(path[0]!);
  if (firstInside === mask.inside(path[path.length - 1]!)) return null;
  const fromInner = firstInside ? path : [...path].reverse();
  const exit = fromInner.findIndex((c) => !mask.inside(c));
  const crossing = fromInner[exit - 1]!;
  const position = ring.position.get(cellKey(crossing));
  if (position === undefined) {
    throw new Error(`Přechod stezky ${cellKey(crossing)} neleží na obvodu hranice.`);
  }
  // brána na mapě s řekou (brod) se posune dovnitř na první průchod; bez něj zůstane na přechodu
  let cell = crossing;
  if ((skeletonSlice(worldSeed, crossing, cache)?.rivers.length ?? 0) > 0) {
    for (let at = exit - 2; at >= 0; at--) {
      if (!isPassage(worldSeed, fromInner[at]!, cache)) continue;
      cell = fromInner[at]!;
      break;
    }
  }
  const { block, dir } = connection;
  return {
    cell,
    crossing,
    connection,
    inner: fromInner[0]!,
    position,
    key: `${block.x},${block.y},${dir}`,
  };
}

function computeGates(worldSeed: number): Gates {
  const mask = worldMask(worldSeed);
  const ring = borderRing(mask);
  const cache = createSkeletonCache(worldSeed);
  // bloky, jejichž uzel může ležet uvnitř (obdélník vnitřku), a jejich sousedé na západě a jihu
  // (spojení vede z bloku na východ či sever)
  const size = SKELETON.trail.block;
  const { minX, maxX, minY, maxY } = mask.bounds;
  const found: Found[] = [];
  for (let x = Math.floor(minX / size) - 1; x <= Math.floor(maxX / size); x++) {
    for (let y = Math.floor(minY / size) - 1; y <= Math.floor(maxY / size); y++) {
      for (const dir of ['E', 'N'] as const) {
        const block = { x, y };
        if (!trailEdgeRaw(worldSeed, block, dir)) continue;
        const gate = gateOf(worldSeed, { block, dir }, mask, ring, cache);
        if (gate !== null) found.push(gate);
      }
    }
  }
  found.sort((a, b) => a.position - b.position || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const n = found.length;
  const list = found.map((g, i): BorderGate => {
    const next = found[(i + 1) % n]!;
    const mapsToNext =
      n === 1 ? ring.length : (next.position - g.position + ring.length) % ring.length;
    return Object.freeze({
      cell: g.cell,
      crossing: g.crossing,
      connection: g.connection,
      inner: g.inner,
      index: i,
      mapsToNext,
    });
  });
  return { list: Object.freeze(list), cells: new Set(list.map((g) => cellKey(g.cell))) };
}

function gatesOf(worldSeed: number): Gates {
  const cached = gateCache.get(worldSeed);
  if (cached !== undefined) return cached;
  const gates = computeGates(worldSeed);
  if (gateCache.size >= CACHE_LIMIT) gateCache.clear();
  gateCache.set(worldSeed, gates);
  return gates;
}

/**
 * Brány světa v pořadí kolem hranice (proti směru hodin od východu) – s mezipamětí po seedu světa.
 * Vrácené pole je zmrazené a sdílené.
 */
export function borderGates(worldSeed: number): readonly BorderGate[] {
  return gatesOf(worldSeed).list;
}

/** Je na políčku brána světa (hraniční průsmyk)? */
export function isBorderGate(worldSeed: number, cell: GridCell): boolean {
  return gatesOf(worldSeed).cells.has(cellKey(cell));
}
