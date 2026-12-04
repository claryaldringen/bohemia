import type { SkeletonSlice } from '../../landscape/skeleton/types';
import type { GridCell } from '../../village/people/world-grid';
import { cellCaravanFlow } from '../caravans/flow';
import { insideWorld, isBorderGate } from './border';
import { SKELETON } from './rules-skeleton';
import { isRiverBend, seatSlot, type SeatSlot } from './sites';
import { trailPath, trailStops, type TrailConnection } from './trail-stops';
import { trailEdgeExists } from './trails';

// Objížďka úseku stezky (premium-landscapes.md – Kalibrace, Obchod; markets.md – Mýto a cesty
// karavan, Martin 2. 12. 2026: karavana zaplatí nejvýš cenu objížďky): o kolik map je nejkratší
// cesta sítí stezek kostry mezi uzly spojení delší, když se spojení zavře. Čistá funkce seedu
// světa a spojení – graf kostry se jen čte (`trails.ts`, `trail-stops.ts`), s mezipamětí.

/**
 * Okno sítě kolem zavřeného spojení (bloky na každou stranu) – objížďka delší než okno se
 * nehledá (návrh Clauda, měření T1 2. 12. 2026: ≈ 7 % spojení objížďku v okně nemá).
 */
export const TRAIL_DETOUR_WINDOW_BLOCKS = 8;

interface Edge {
  readonly a: string;
  readonly b: string;
  readonly len: number;
}

/** Mezipaměť spojení a objížděk – po seedech světa (spojení se nemění, okna se překrývají). */
const edgeCache = new Map<string, Edge | null>();
const detourCache = new Map<string, number | null>();
/** Strop mezipamětí (spojení) – pak se vyprázdní, ať server neroste bez meze. */
const CACHE_LIMIT = 200_000;

function edgeOf(worldSeed: number, bx: number, by: number, dir: 'E' | 'N'): Edge | null {
  const key = `${worldSeed}:${bx},${by},${dir}`;
  const cached = edgeCache.get(key);
  if (cached !== undefined) return cached;
  let edge: Edge | null = null;
  if (trailEdgeExists(worldSeed, { x: bx, y: by }, dir)) {
    const path = trailPath(worldSeed, { block: { x: bx, y: by }, dir })!;
    const b = dir === 'E' ? `${bx + 1},${by}` : `${bx},${by + 1}`;
    edge = { a: `${bx},${by}`, b, len: path.length - 1 };
  }
  if (edgeCache.size >= CACHE_LIMIT) edgeCache.clear();
  edgeCache.set(key, edge);
  return edge;
}

/**
 * Objížďka spojení v mapách: o kolik je nejkratší cesta mezi jeho uzly delší bez něj (Dijkstra po
 * spojeních v okně ± `TRAIL_DETOUR_WINDOW_BLOCKS` bloků; délka spojení = počet map jeho cesty).
 * null = spojení neexistuje, nebo objížďka v okně není. Deterministické, s mezipamětí.
 */
export function trailDetour(worldSeed: number, connection: TrailConnection): number | null {
  const { block, dir } = connection;
  const key = `${worldSeed}:${block.x},${block.y},${dir}`;
  const cached = detourCache.get(key);
  if (cached !== undefined) return cached;
  const closed = edgeOf(worldSeed, block.x, block.y, dir);
  const detour = closed ? shortestDetour(worldSeed, block, dir, closed) : null;
  if (detourCache.size >= CACHE_LIMIT) detourCache.clear();
  detourCache.set(key, detour);
  return detour;
}

function shortestDetour(
  worldSeed: number,
  block: GridCell,
  dir: 'E' | 'N',
  closed: Edge,
): number | null {
  const R = TRAIL_DETOUR_WINDOW_BLOCKS;
  const adj = new Map<string, { to: string; len: number }[]>();
  const link = (from: string, to: string, len: number): void => {
    const list = adj.get(from);
    if (list) list.push({ to, len });
    else adj.set(from, [{ to, len }]);
  };
  for (let x = block.x - R; x <= block.x + R; x++) {
    for (let y = block.y - R; y <= block.y + R; y++) {
      for (const d of ['E', 'N'] as const) {
        if (x === block.x && y === block.y && d === dir) continue;
        const e = edgeOf(worldSeed, x, y, d);
        if (!e) continue;
        link(e.a, e.b, e.len);
        link(e.b, e.a, e.len);
      }
    }
  }
  // Dijkstra – uzlů v okně je nejvýš (2R + 2)², stačí lineární výběr minima
  const dist = new Map<string, number>([[closed.a, 0]]);
  const done = new Set<string>();
  for (;;) {
    let u: string | null = null;
    let best = Infinity;
    for (const [node, d] of dist) {
      if (!done.has(node) && (d < best || (d === best && u !== null && node < u))) {
        u = node;
        best = d;
      }
    }
    if (u === null) return null;
    if (u === closed.b) return best - closed.len;
    done.add(u);
    for (const { to, len } of adj.get(u) ?? []) {
      const nd = best + len;
      if (nd < (dist.get(to) ?? Infinity)) dist.set(to, nd);
    }
  }
}

/**
 * Objížďka místa kostry `cell` (mapy, kterou vede stezka): nejkratší z objížděk spojení, která
 * políčkem vedou (karavana objede to nejsnáz objízdné); null = políčkem stezka nevede. Spojení
 * bez objížďky v okně dá `none` – pro hodnotu mapy `TRAIL_DETOUR_NONE`, pro místo průsmyku
 * `Infinity` (`isPassSite`).
 */
export function cellTrailDetour(
  worldSeed: number,
  cell: GridCell,
  none: number = TRAIL_DETOUR_NONE,
): number | null {
  const stops = trailStops(worldSeed, cell);
  if (stops.length === 0) return null;
  let best = Infinity;
  for (const stop of stops) {
    const [x, y, dir] = stop.key.split(',') as [string, string, 'E' | 'N'];
    const detour = trailDetour(worldSeed, { block: { x: Number(x), y: Number(y) }, dir });
    best = Math.min(best, detour ?? none);
  }
  return best;
}

/**
 * Smí na místo stezky `cell` horský průsmyk (world-skeleton.md – Hustota a stejné podmínky;
 * Martin 2. 12. 2026: průsmyk na úsek stezky, kde je nejbližší jiná cesta daleko nebo žádná)?
 * Objížďka aspoň `SKELETON.seat.passDetourMaps` map; spojení bez objížďky v okně je nekonečně
 * dlouhé. Jen pro umístění nového sídla – uložená sídla a výřez (`seatSlot`) beze změny.
 */
export function isPassSite(worldSeed: number, cell: GridCell): boolean {
  const detour = cellTrailDetour(worldSeed, cell, Infinity);
  return detour !== null && detour >= SKELETON.seat.passDetourMaps;
}

/**
 * Místo sídla hráče na políčku světa: `seatSlot` výřezu, jen stezka s krátkou objížďkou
 * (`isPassSite` ne) sídlo hráče nedostane – průsmyk je její jediný typ; na bráně světa
 * (`isBorderGate`) stojí průsmyk bez meze objížďky a za hranicí světa (`insideWorld`) místo není
 * (world-skeleton.md – Hranice světa; Martin 4. 12. 2026: „ale prémiová krajina průsmyk je
 * přesně o tomhle. Proto byla navržena“). Řeka v ohybu
 * (`isRiverBend`) je ohyb (`'bend'` – jen soutok) a brod v ohybu sídlo nedostane: tvar nivy
 * a Skalního meandru se do ohybu často nevejde a hra by to zjistila až po všech oknech seedů
 * (`seatOnWorld`, návrh Clauda 3. 12. 2026). Jen pro umístění nového sídla – uložená sídla
 * a výřez (`seatSlot`) beze změny.
 */
export function worldSeatSlot(
  worldSeed: number,
  cell: GridCell,
  slice: SkeletonSlice | null,
): SeatSlot | null {
  if (!insideWorld(cell)) return null;
  const slot = seatSlot(slice);
  if (slot === 'trail') {
    return isBorderGate(worldSeed, cell) || isPassSite(worldSeed, cell) ? slot : null;
  }
  if (!isRiverBend(slice)) return slot;
  if (slot === 'river') return 'bend';
  return slot === 'ford' ? null : slot;
}

/**
 * Spojení bez objížďky v okně: karavana se otočí – mýto nejvýš jako objížďka tolika map (návrh
 * Clauda 2. 12. 2026; markets.md – Mýto a cesty karavan). Jiná cesta je daleko nebo žádná, proto
 * jako nejdelší běžně nalezené objížďky – 98. percentil objížďek míst stezky (měření
 * `measure-skeleton` 2. 12. 2026: 200 map); dřív 40 map (T1), méně než medián 48.
 */
export const TRAIL_DETOUR_NONE = 200;

/**
 * Výřez sídla s objížďkou jeho stezky (`SkeletonSlice.trailDetourMaps`) – generátor z ní odhadne
 * mýto v hodnotě mapy (premium-landscapes.md – Kalibrace) – a s tokem dálkových karavan mapy
 * (`caravansPerYear`, `caravanDetourMaps` – `cellCaravanFlow`, plán mostů – Rozhodnutí plánu 22:
 * obchod v hodnotě mapy z toku karavan; mapa za hranicí je nemá). Ukládá se s výřezem sídla, takže
 * krajina uloženého sídla vyjde stejně i po změně okolní sítě. Výřez bez stezky beze změny.
 */
export function withTrailDetour(
  slice: SkeletonSlice | null,
  worldSeed: number,
  cell: GridCell,
): SkeletonSlice | null {
  if (slice === null || slice.trails.length === 0) return slice;
  const detour = cellTrailDetour(worldSeed, cell);
  if (detour === null) return slice;
  const flow = cellCaravanFlow(worldSeed, cell);
  return flow === null
    ? { ...slice, trailDetourMaps: detour }
    : {
        ...slice,
        trailDetourMaps: detour,
        caravansPerYear: flow.caravansPerYear,
        caravanDetourMaps: flow.detourMaps,
      };
}
