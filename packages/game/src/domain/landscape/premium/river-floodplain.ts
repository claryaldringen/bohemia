import { detCos, detSin, length2 } from '../det-math';
import { heightAboveStream } from '../floodplain';
import { distanceToMask } from '../grid';
import { createRandom } from '../random';
import type { Terrain } from '../terrain';
import {
  addSkeletonSpur,
  describeSpur,
  nearPlateau,
  sculptSpur,
  SPUR,
  spurFit,
  type SpurPlan,
} from './river';

// Říční niva (premium-landscapes.md – Říční niva, Martin 30. 11. 2026; vzor Libice nad Cidlinou
// a Mikulčice): řeka kostry v široké rovné nivě se stáčí do meandrů (terén mapy z kostry
// s `floodplain` – `skeleton/meanders.ts`) a v jádru meandru stojí nízká terasa s plošinou
// ≈ 5 ha (`SPUR`) a šíjí – ze tří stran voda, svah k vodě mírný, plošina nad nejvyšší vodou
// povodně kraje. Terén počítá jen server při generování; prvky typu hledá `water.ts` z hotové
// krajiny. Čísla jsou návrh Clauda, doladí je kalibrace.

/** Terasa v jádru meandru (návrh Clauda, 30. 11. 2026). */
export const FLOODPLAIN_TERRACE = {
  /** Plošina nad hladinou řeky u terasy (m) – i nad tisíciletou vodou s rezervou (`floodClearM`). */
  heightM: [4.5, 6],
  /** Svah od okraje plošiny k nivě (m na políčko – ≈ 8°, mírný, ne skalní stěna). */
  faceFallM: 2,
  /** Spád šíje za předhradím do nivy (m na políčko). */
  ridgeFallM: 1,
  /**
   * Plošina celá aspoň tolik metrů nad dnem nejbližší vody (`heightAboveStream` – tatáž výška,
   * kterou měří povodeň kraje): tisíciletá voda 3,5 m (disasters.md – Povodeň) + 0,5 m.
   */
  floodClearM: 4,
  /**
   * Jádro meandru: z políčka aspoň `minWaterCells` od vody vede `rays` paprsků a aspoň `minHits`
   * z nich narazí na vodu do `reachCells` – voda ze tří stran; šíje míří, kam paprsky vodu nemají.
   */
  core: { rays: 16, reachCells: 26, minHits: 10, minWaterCells: 9 },
  /** Kolik nejlepších jader zkusit a o kolik stupňů natočit šíji od směru ven z meandru. */
  tries: 40,
  turnDeg: [0, 20, -20, 40, -40],
} as const;

type Cell = { x: number; y: number };

interface CoreSpot {
  readonly center: Cell;
  readonly dir: Cell;
  readonly score: number;
}

/** Jádra meandrů – políčka s vodou ze tří stran, nejdál od vody první. */
export function meanderCores(terrain: Terrain, waterDistance: Float32Array): CoreSpot[] {
  const { size, water } = terrain;
  const C = FLOODPLAIN_TERRACE.core;
  const rays = Array.from({ length: C.rays }, (_, j) => {
    const a = (2 * Math.PI * j) / C.rays;
    return { x: detCos(a), y: detSin(a) };
  });
  const spots: CoreSpot[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (water[i] || waterDistance[i]! < C.minWaterCells) continue;
      let hits = 0;
      let ox = 0;
      let oy = 0;
      for (const r of rays) {
        let hit = false;
        for (let d = 1; d <= C.reachCells; d++) {
          const px = Math.round(x + r.x * d);
          const py = Math.round(y + r.y * d);
          if (px < 0 || py < 0 || px >= size || py >= size) break;
          if (water[py * size + px]) {
            hit = true;
            break;
          }
        }
        if (hit) {
          hits++;
        } else {
          ox += r.x;
          oy += r.y;
        }
      }
      const open = length2(ox, oy);
      if (hits < C.minHits || open < 0.5) continue;
      spots.push({
        center: { x, y },
        dir: { x: ox / open, y: oy / open },
        score: waterDistance[i]!,
      });
    }
  }
  return spots.sort(
    (a, b) => b.score - a.score || a.center.y - b.center.y || a.center.x - b.center.x,
  );
}

/** Leží bod (políčka) uvnitř mnohoúhelníku? */
function insidePolygon(poly: readonly Cell[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * Leží celá plošina terasy nad nejvyšší vodou – zkusmo na kopii terénu? Každé políčko uvnitř
 * obrysu plošiny (`describeSpur` – i okraj obrysu na svahu) aspoň `floodClearM` nad dnem nejbližší
 * vody.
 */
function aboveFloods(terrain: Terrain, spur: SpurPlan): boolean {
  const trial: Terrain = { ...terrain, heights: terrain.heights.slice() };
  sculptSpur(trial, trial.water, spur);
  const above = heightAboveStream(trial.water, trial.heights, trial.size);
  const { outline } = describeSpur(trial, spur);
  const { size } = trial;
  const reach = Math.max(SPUR.halfLength, SPUR.halfWidth) + 3;
  for (let y = Math.floor(spur.center.y - reach); y <= Math.ceil(spur.center.y + reach); y++) {
    for (let x = Math.floor(spur.center.x - reach); x <= Math.ceil(spur.center.x + reach); x++) {
      if (x < 0 || y < 0 || x >= size || y >= size || !insidePolygon(outline, x, y)) continue;
      if (above[y * size + x]! < FLOODPLAIN_TERRACE.floodClearM) return false;
    }
  }
  return true;
}

/**
 * Terasa v jádru meandru řeky kostry s pásem meandrů (mapa má ramena pásu – `riverArms`):
 * nejhlubší jádro meandru (voda ze tří stran), kde se vejde
 * plošina `SPUR` se šíjí ven z meandru (`spurFit` – souš, okraj mapy, rovina vsi, jiné ostrožny),
 * potok aspoň `SPUR.otherWaterCells` od plošiny a plošina nad nejvyšší vodou. Výška
 * `FLOODPLAIN_TERRACE.heightM` nad hladinou řeky u terasy, svah k nivě mírný. Mění terén na místě
 * (`addSkeletonSpur`); když se terasa nevejde, vrací terén beze změny (pokus neprojde kontrolou
 * typu).
 */
export function addFloodplainTerrace(terrain: Terrain, seed: number): Terrain {
  const river = terrain.rivers?.[0];
  if (!river || river.length < 2) return terrain;
  // Pás meandrů se nevešel (`meanderBelt` – bez ramen pásu): terasa se nedělá (pokus neprojde
  // kontrolou typu).
  if (!terrain.riverArms?.length) return terrain;
  const T = FLOODPLAIN_TERRACE;
  const random = createRandom(seed);
  const heightM = T.heightM[0] + (T.heightM[1] - T.heightM[0]) * random.next();
  const waterGap = SPUR.bankGap + heightM / T.faceFallM;
  const waterDistance = distanceToMask(terrain.water, terrain.size);
  const streamClear = (spur: Pick<SpurPlan, 'center' | 'dir'>): boolean =>
    !terrain.stream.some((q) =>
      nearPlateau(spur, q, SPUR.otherWaterCells + Math.max(q.halfWidthLeft, q.halfWidthRight)),
    );
  for (const core of meanderCores(terrain, waterDistance).slice(0, T.tries)) {
    for (const turn of T.turnDeg) {
      const a = (turn * Math.PI) / 180;
      const c = detCos(a);
      const s = detSin(a);
      const dir = { x: core.dir.x * c - core.dir.y * s, y: core.dir.x * s + core.dir.y * c };
      if (!spurFit(terrain, waterDistance, core.center, dir, waterGap)) continue;
      if (!streamClear({ center: core.center, dir })) continue;
      let nearest = river[0]!;
      for (const p of river) {
        if (
          length2(p.x - core.center.x, p.y - core.center.y) <
          length2(nearest.x - core.center.x, nearest.y - core.center.y)
        ) {
          nearest = p;
        }
      }
      const spur: SpurPlan = {
        kind: 'floodplain-terrace',
        center: core.center,
        dir,
        top: nearest.level + heightM,
        reference: nearest.level,
        faceFallM: T.faceFallM,
        ridgeFallM: T.ridgeFallM,
      };
      if (!aboveFloods(terrain, spur)) continue;
      return addSkeletonSpur(terrain, spur);
    }
  }
  return terrain;
}

/**
 * Ostrov říční nivy (premium-landscapes.md – Říční niva, Víc meandrů, slepá ramena a ostrov;
 * návrh Clauda, 30. 11. 2026): řeka teče hrdlem smyčky i smyčkou (`skeleton/meanders.ts`), souš
 * mezi rameny je ostrov a jeho jádro je písečný přesyp nad povodní kraje jako plošina terasy
 * (vzor Mikulčice).
 */
export const FLOODPLAIN_ISLAND = {
  /** Jádro nad hladinou ramen u ostrova (m) – nad tisíciletou vodou jako plošina terasy. */
  heightM: [4.5, 5.5],
  /** Svah od břehu k jádru (m na políčko – ≈ 15°; úzký ostrov tak má jádro aspoň 2 ha). */
  faceFallM: 4,
  /** Svah začíná tolik políček od vody (břeh v úrovni nivy). */
  bankGap: 0.5,
  /** Jádro: aspoň tolik metrů nad hladinou ramen (jako `FLOODPLAIN_TERRACE.floodClearM`). */
  coreAboveM: 4,
  /** Ostrov 3–6 ha, jádro aspoň 2 ha (políčko 15 × 15 m = 0,0225 ha) – kontrola typu. */
  areaHa: [3, 6],
  minCoreHa: 2,
} as const;

/** Plocha políčka (ha). */
const CELL_HA = 0.0225;

/**
 * Ostrovy – souš (4-sousedství) obklopená vodou, nedosažitelná od okraje mapy; každý ostrov jako
 * seznam políček, největší první. Políčka spojená s okolím jen rohem patří k okolí (voda, která se
 * dotýká jen rohem, ostrov neuzavře).
 */
export function islandCells(water: Uint8Array, size: number): number[][] {
  const seen = new Uint8Array(size * size);
  const stack: number[] = [];
  const visit = (i: number): void => {
    if (water[i] || seen[i]) return;
    seen[i] = 1;
    stack.push(i);
  };
  const flood = (): number[] => {
    const cells: number[] = [];
    while (stack.length > 0) {
      const i = stack.pop()!;
      cells.push(i);
      const x = i % size;
      const y = (i - x) / size;
      if (x > 0) visit(i - 1);
      if (x < size - 1) visit(i + 1);
      if (y > 0) visit(i - size);
      if (y < size - 1) visit(i + size);
    }
    return cells;
  };
  for (let k = 0; k < size; k++) {
    visit(k);
    visit((size - 1) * size + k);
    visit(k * size);
    visit(k * size + size - 1);
  }
  flood();
  const islands: number[][] = [];
  for (let i = 0; i < size * size; i++) {
    if (water[i] || seen[i]) continue;
    visit(i);
    islands.push(flood().sort((a, b) => a - b));
  }
  return islands.sort((a, b) => b.length - a.length || a[0]! - b[0]!);
}

/** Hladina vody u ostrova – nejvyšší hladina os řek do 3 políček od jeho souše. */
function islandWaterLevel(terrain: Terrain, cells: readonly number[]): number | null {
  const { size } = terrain;
  const member = new Uint8Array(size * size);
  for (const i of cells) member[i] = 1;
  let level: number | null = null;
  for (const course of terrain.rivers ?? []) {
    for (const p of course) {
      const near = [-3, 0, 3].some((dy) =>
        [-3, 0, 3].some((dx) => {
          const x = Math.round(p.x + dx);
          const y = Math.round(p.y + dy);
          return x >= 0 && y >= 0 && x < size && y < size && member[y * size + x] === 1;
        }),
      );
      if (near) level = Math.max(level ?? -Infinity, p.level);
    }
  }
  return level;
}

/**
 * Ostrov říční nivy: mapa s ramenem kolem ostrova (`riverArms` – `island`) dostane na největším
 * ostrově písečný přesyp – jádro `FLOODPLAIN_ISLAND.heightM` nad hladinou ramen, od břehu svah
 * `faceFallM`. Mění terén na místě; mapa bez ostrova beze změny.
 */
export function addFloodplainIsland(terrain: Terrain, seed: number): Terrain {
  if (!terrain.riverArms?.some((a) => a.kind === 'island')) return terrain;
  const island = islandCells(terrain.water, terrain.size)[0];
  if (!island) return terrain;
  const level = islandWaterLevel(terrain, island);
  if (level === null) return terrain;
  const I = FLOODPLAIN_ISLAND;
  const random = createRandom(seed);
  const top = level + I.heightM[0] + (I.heightM[1] - I.heightM[0]) * random.next();
  const toWater = distanceToMask(terrain.water, terrain.size);
  const { heights } = terrain;
  for (const i of island) {
    const raised = level + Math.max(0, toWater[i]! - I.bankGap) * I.faceFallM;
    heights[i] = Math.max(heights[i]!, Math.min(top, raised));
  }
  return terrain;
}

/**
 * Ostrov hotové krajiny: největší souš obklopená vodou (`islandCells`) s plochou a jádrem – políčka
 * aspoň `coreAboveM` nad hladinou vody u ostrova (dno nejbližší vody + hloubka řeky). Bez ostrova
 * null.
 */
export function floodplainIsland(
  water: Uint8Array,
  heights: Float32Array,
  size: number,
  depthM: number,
): { cells: number[]; areaHa: number; coreHa: number } | null {
  const cells = islandCells(water, size)[0];
  if (!cells) return null;
  const above = heightAboveStream(water, heights, size);
  const core = cells.filter((i) => above[i]! - depthM >= FLOODPLAIN_ISLAND.coreAboveM).length;
  return { cells, areaHa: cells.length * CELL_HA, coreHa: core * CELL_HA };
}
