import { length2 } from '../det-math';
import { heightAboveStream } from '../floodplain';
import { distanceToMask, maxStep } from '../grid';
import { patches, removeSmallForestPatches, removeSmallMeadowPatches } from '../patches';
import { transferHeights } from '../quantize';
import { buildRelief, type Relief } from '../relief';
import type { Terrain } from '../terrain';
import { tileCenterWorld } from '../world';
import { CELL_SIZE_M, SURFACE_CODES, type Landscape } from '../types';
import type { PremiumPass } from './generate';
import { spurPlateauMask } from './route';
import { cellsOutline, streamPointWorld, tileDistance, type WorldPoint } from './geometry';
import { beeTreeSites } from './trees';
import type { PremiumSite } from './types';

// Půda a les prémiových map (premium-landscapes.md – Kalibrace, Typy krajin): černozem podle tvaru
// mapy a assety honitba a brtě. Hodnoty jsou návrh Clauda – doladí je kalibrace (krok 4 návrhu).
// Brtě mění jen vrstvu překážek (`premium/trees.ts` – čtou ji rozmisťovače), honitba vegetaci.

const { water: WATER, forest: FOREST, meadow: MEADOW } = SURFACE_CODES;

/**
 * Okolí vsi, kde hospodaří – 600 m (40 políček) od místa pro vesnici, stejné jako
 * `NEAR_SITE_RADIUS_CELLS` v pásmu (hlídá test – import z `band.ts` by udělal cyklus).
 */
export const NEAR_CELLS = 40;
const M2_PER_CELL = CELL_SIZE_M * CELL_SIZE_M;

/**
 * Hojná zvěř a kožešiny: honitba je souvislý les ≥ 60 ha za dosahem polí (dál než 600 m od vsi)
 * u potoka, s mokřadem – úsek potoka podél honitby, kde je rovina u vody loukou (rákosí).
 * Menší paseky uvnitř honitby zarostou.
 */
const GAME_FURS = {
  minAreaM2: 600_000,
  /** Honitba sahá k potoku – její les je do tolika políček od vody. */
  waterReachCells: 5,
  /** Paseka uvnitř honitby, která zaroste (políčka – ≈ 1 ha). */
  clearingMaxCells: 45,
  /** Mokřad: nízká rovina u vody podél honitby (políčka od vody, m nad potokem, krok terénu). */
  wetlandCells: 3,
  wetlandAboveM: 1,
  wetlandStepM: 0.6,
  /** Úsek potoka podél honitby, aby byl mokřad (m). */
  minWetlandM: 200,
} as const;

function largest(groups: readonly number[][]): number[] | null {
  let best: number[] | null = null;
  for (const group of groups) if (!best || group.length > best.length) best = group;
  return best;
}

// ── Černozem ─────────────────────────────────────────────────────────────────────────────────

/**
 * Černozem (premium-landscapes.md – Kalibrace, Černozem; Martin 2. 12. 2026: „Průsmyk by podle mě
 * černozem vůbec mít neměl. Niva by napak měla stát celá na černozemi. U sklaního meandru
 * a soutoku může být trocha černozemě v nějakých plošších částech“): `bonus` bodů přirozené
 * úrodnosti jako dřívější Velmi úrodná krajina – niva na celé souši, Skalní meandr a soutok jen
 * na plochých místech (sklon nejvýš `flatSlope` – rovina u vody a ploché části vrchoviny) mimo
 * plošinu ostrožny (návrh Clauda); průsmyk žádnou.
 */
export const CHERNOZEM = { bonus: 15, flatSlope: 0.05 } as const;

/** Černozem na celé souši (říční niva). */
export function chernozemEverywhere(fertility: Uint8Array, surface: Uint8Array): Uint8Array {
  const out = fertility.slice();
  for (let i = 0; i < out.length; i++) {
    if (surface[i] === WATER) continue;
    out[i] = Math.min(100, out[i]! + CHERNOZEM.bonus);
  }
  return out;
}

/**
 * Černozem v plošších částech (Skalní meandr, soutok): souš se sklonem nejvýš `flatSlope` (z výšek
 * s přesností prohlížeče) mimo plošiny ostrožen (`spurPlateauMask`).
 */
export function chernozemFlat(
  fertility: Uint8Array,
  terrain: Terrain,
  surface: Uint8Array,
): Uint8Array {
  const { size } = terrain;
  const relief = terrainRelief(terrain);
  const plateau = spurPlateauMask(terrain);
  const half = (size * CELL_SIZE_M) / 2;
  const out = fertility.slice();
  for (let i = 0; i < out.length; i++) {
    if (surface[i] === WATER || plateau[i]) continue;
    const wx = -half + ((i % size) + 0.5) * CELL_SIZE_M;
    const wz = -half + (Math.floor(i / size) + 0.5) * CELL_SIZE_M;
    if (relief.slopeAt(wx, wz) > CHERNOZEM.flatSlope) continue;
    out[i] = Math.min(100, out[i]! + CHERNOZEM.bonus);
  }
  return out;
}

/**
 * Políčka černozemě assetu velikosti `ha` (dorovnání průměrné mapy odříznutého nováčka – Martin
 * 2. 12. 2026: „Jinak v tomto případě mezi assety patří i úrodná černozem“): rovina (sklon nejvýš
 * `flatSlope`) mimo vodu a les – louka, kde budou pole –, od místa pro vesnici dál, dokud není
 * `ha` hektarů (návrh Clauda). Méně roviny – méně černozemě.
 */
export function chernozemPatchCells(
  terrain: Pick<Terrain, 'size' | 'heights' | 'villageSite'>,
  surface: Uint8Array,
  ha: number,
): number[] {
  const { size, villageSite } = terrain;
  const relief = terrainRelief(terrain);
  const half = (size * CELL_SIZE_M) / 2;
  const cells: { i: number; d: number }[] = [];
  for (let i = 0; i < size * size; i++) {
    if (surface[i] !== MEADOW) continue;
    const wx = -half + ((i % size) + 0.5) * CELL_SIZE_M;
    const wz = -half + (Math.floor(i / size) + 0.5) * CELL_SIZE_M;
    if (relief.slopeAt(wx, wz) > CHERNOZEM.flatSlope) continue;
    cells.push({ i, d: tileDistance(i % size, Math.floor(i / size), villageSite) });
  }
  cells.sort((a, b) => a.d - b.d || a.i - b.i);
  const count = Math.round((ha * 10_000) / M2_PER_CELL);
  return cells.slice(0, count).map((c) => c.i);
}

/** Hektary roviny pro černozem assetu (`chernozemPatchCells` bez meze velikosti). */
export function chernozemRoomHa(l: Landscape): number {
  return (chernozemPatchCells(l, l.surface, Infinity).length * M2_PER_CELL) / 10_000;
}

/** Tvar terénu z výšek s přesností prohlížeče – při generování stejný jako ze hotové krajiny. */
function terrainRelief(terrain: Pick<Terrain, 'size' | 'heights'>): Relief {
  return buildRelief({
    size: terrain.size,
    cellSizeM: CELL_SIZE_M,
    heights: transferHeights(terrain.heights),
  });
}

function centralCell(cells: readonly number[], l: Landscape): WorldPoint {
  let sx = 0;
  let sy = 0;
  for (const i of cells) {
    sx += i % l.size;
    sy += Math.floor(i / l.size);
  }
  const cx = sx / cells.length;
  const cy = sy / cells.length;
  let best = cells[0]!;
  for (const i of cells) {
    const d = length2((i % l.size) - cx, Math.floor(i / l.size) - cy);
    if (d < length2((best % l.size) - cx, Math.floor(best / l.size) - cy)) best = i;
  }
  const c = tileCenterWorld(l, best % l.size, Math.floor(best / l.size));
  return [c.x, c.z];
}

// ── Hojná zvěř a kožešiny ─────────────────────────────────────────────────────────────────────

/**
 * Honitba: největší celek lesa dál než 600 m od vsi, který splní `reaches` (typ Hojná zvěř – sahá
 * k potoku, průsmyk – sahá na kopce).
 */
function huntingGround(
  surface: Uint8Array,
  size: number,
  villageSite: { x: number; y: number },
  reaches: (i: number) => boolean,
): number[] | null {
  const far = new Uint8Array(size * size);
  for (let i = 0; i < far.length; i++) {
    far[i] =
      surface[i] === FOREST &&
      tileDistance(i % size, Math.floor(i / size), villageSite) > NEAR_CELLS
        ? 1
        : 0;
  }
  return largest(patches(far, size, 1).filter((patch) => patch.some(reaches)));
}

/** Honitba typu Hojná zvěř: les sahá k potoku (`waterReachCells`). */
function streamHuntingGround(
  surface: Uint8Array,
  size: number,
  villageSite: { x: number; y: number },
): number[] | null {
  const waterDistance = waterDistanceOf(surface, size);
  return huntingGround(
    surface,
    size,
    villageSite,
    (i) => waterDistance[i]! <= GAME_FURS.waterReachCells,
  );
}

/**
 * Honitba průsmyku (návrh Clauda – premium-landscapes.md, Horské assety průsmyku): největší celek
 * lesa dál než 600 m od vsi, který sahá na kopce průsmyku (`highland` – na obou stranách potoka;
 * na straně vsi se 60 ha lesa nevejde), aspoň `GAME_FURS.minAreaM2`, bez podmínky mokřadu.
 */
export function passHuntingSite(l: Landscape, highland: Uint8Array): PremiumSite | null {
  const hunt = huntingGround(l.surface, l.size, l.villageSite, (i) => highland[i] === 1);
  if (!hunt || hunt.length * M2_PER_CELL < GAME_FURS.minAreaM2) return null;
  const [x, z] = centralCell(hunt, l);
  return { kind: 'hunting-ground', x, z, outline: cellsOutline(hunt, l) };
}

function waterDistanceOf(surface: Uint8Array, size: number): Float32Array {
  return distanceToMask(
    surface.map((v) => (v === WATER ? 1 : 0)),
    size,
  );
}

const gameFurs = {
  vegetation(surface: Uint8Array, terrain: Terrain): Uint8Array {
    const { size, villageSite, water, heights } = terrain;
    const waterDistance = waterDistanceOf(surface, size);
    const hunt = streamHuntingGround(surface, size, villageSite);
    if (!hunt) return surface;
    const out = surface.slice();
    const inHunt = new Uint8Array(size * size);
    for (const i of hunt) inHunt[i] = 1;

    // Paseky uvnitř honitby (celky, kam se od okraje mapy nejde jinudy než přes honitbu).
    const outside = new Uint8Array(size * size);
    const queue: number[] = [];
    for (let i = 0; i < out.length; i++) {
      const x = i % size;
      const y = Math.floor(i / size);
      if ((x === 0 || y === 0 || x === size - 1 || y === size - 1) && !inHunt[i]) {
        outside[i] = 1;
        queue.push(i);
      }
    }
    for (let k = 0; k < queue.length; k++) {
      const i = queue[k]!;
      const x = i % size;
      const y = Math.floor(i / size);
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const) {
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const n = ny * size + nx;
        if (!inHunt[n] && !outside[n]) {
          outside[n] = 1;
          queue.push(n);
        }
      }
    }
    const enclosed = new Uint8Array(size * size);
    for (let i = 0; i < out.length; i++) enclosed[i] = !inHunt[i] && !outside[i] ? 1 : 0;
    for (const clearing of patches(enclosed, size, 1)) {
      if (clearing.length > GAME_FURS.clearingMaxCells) continue;
      if (clearing.some((i) => out[i] !== MEADOW)) continue;
      for (const i of clearing) out[i] = FOREST;
    }

    // Mokřad: nízká rovina u vody podél honitby je louka (rákosí, ostřice).
    const above = heightAboveStream(water, heights, size);
    const nearHunt = distanceToMask(inHunt, size);
    for (let i = 0; i < out.length; i++) {
      if (out[i] !== FOREST || waterDistance[i]! > GAME_FURS.wetlandCells) continue;
      if (nearHunt[i]! > 1 || above[i]! > GAME_FURS.wetlandAboveM) continue;
      if (maxStep(heights, size, i % size, Math.floor(i / size)) > GAME_FURS.wetlandStepM) continue;
      out[i] = MEADOW;
    }
    removeSmallMeadowPatches(out, size);
    removeSmallForestPatches(out, size);
    return out;
  },
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    const { size, surface, villageSite } = landscape;
    const hunt = streamHuntingGround(surface, size, villageSite);
    if (!hunt || hunt.length * M2_PER_CELL < GAME_FURS.minAreaM2) return null;
    const line = wetlandLine(landscape, hunt);
    if (!line) return null;
    const middle = line[Math.floor(line.length / 2)]!;
    return [
      {
        kind: 'hunting-ground',
        x: middle[0],
        z: middle[1],
        outline: cellsOutline(hunt, landscape),
        line,
      },
    ];
  },
} satisfies PremiumPass;

/**
 * Mokřad honitby: nejdelší souvislý úsek osy potoka, u kterého je les honitby do
 * GAME_FURS.waterReachCells políček – ve světě. Kratší než GAME_FURS.minWetlandM = žádný.
 */
function wetlandLine(l: Landscape, hunt: readonly number[]): WorldPoint[] | null {
  const { size } = l;
  const inHunt = new Uint8Array(size * size);
  for (const i of hunt) inHunt[i] = 1;
  const nearHunt = distanceToMask(inHunt, size);
  let best: WorldPoint[] = [];
  let bestLength = 0;
  let run: WorldPoint[] = [];
  let runLength = 0;
  for (const p of l.stream) {
    const x = Math.min(size - 1, Math.max(0, Math.round(p.x)));
    const y = Math.min(size - 1, Math.max(0, Math.round(p.y)));
    if (nearHunt[y * size + x]! > GAME_FURS.waterReachCells) {
      run = [];
      runLength = 0;
      continue;
    }
    const point = streamPointWorld(l, p);
    const previous = run[run.length - 1];
    if (previous) runLength += length2(point[0] - previous[0], point[1] - previous[1]);
    run.push(point);
    if (runLength > bestLength) {
      best = run;
      bestLength = runLength;
    }
  }
  return bestLength >= GAME_FURS.minWetlandM ? [...best] : null;
}

// ── Brtě a lesní včely ────────────────────────────────────────────────────────────────────────

const wildBees = {
  sites({ landscape }: { landscape: Landscape }): readonly PremiumSite[] | null {
    return beeTreeSites(landscape);
  },
} satisfies PremiumPass;

// ── Úrodná černozem (asset odříznutého nováčka) ─────────────────────────────────────────────

const fertileSoil = {
  fertility(fertility: Uint8Array, terrain: Terrain, surface: Uint8Array, ctx): Uint8Array {
    const ha = ctx.assets.find((a) => a.asset === 'chernozem')?.size ?? 0;
    const out = fertility.slice();
    for (const i of chernozemPatchCells(terrain, surface, ha)) {
      out[i] = Math.min(100, out[i]! + CHERNOZEM.bonus);
    }
    return out;
  },
  // černozem nemá prvek – vejde se vždy (méně roviny = méně hektarů, hodnota je pak v půdě mapy)
  sites(): readonly PremiumSite[] {
    return [];
  },
} satisfies PremiumPass;

/**
 * Pravidla míst assetů půdy a lesa – dřívější typy Hojná zvěř a kožešiny, Brtě a lesní včely
 * a černozem odříznutého nováčka (registr `assetPassOf` v `asset-passes.ts`).
 */
export const SOIL_FOREST_ASSET_PASSES = {
  'hunting-ground': gameFurs,
  'bee-trees': wildBees,
  chernozem: fertileSoil,
};
