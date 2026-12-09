import { createNoise2D } from 'simplex-noise';
import { smoothstep } from '../det-math';
import { distanceToMask } from '../grid';
import { footed, massProfile, reliefKeep, smoothMin, waveNoise } from '../premium/relief';
import type { Random } from '../random';
import type { Terrain } from '../terrain';
import { CELL_SIZE_M } from '../types';
import { MOUNTAIN_WALL } from './rules-map';
import type { MapSide, SkeletonSlice } from './types';

// Stěna hor na okrajové mapě (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 9): na každé
// straně k horám (`SkeletonSlice.mountains`) neprůchozí pás a stopa masivu, mezera u každého bodu
// řeky a stezky na té straně. Zóny čte mřížka pochodu (`marchTerrain` – pás jako sráz) a pásmo
// srovnatelnosti (stopu neměří); počítá je server i prohlížeč – jen celočíselně. Masiv do terénu
// (`sculptMountainWalls`) staví generátor krajiny – jen deterministická matematika.

/** Mimo stěnu. */
export const WALL_NONE = 0;
/** Stopa masivu – pásmo srovnatelnosti ji neměří. */
export const WALL_FOOTPRINT = 1;
/** Neprůchozí pás u okraje strany k horám. */
export const WALL_BAND = 2;

/**
 * Zóny stěny po políčkách (size × size, řádek = y): 0 nic, 1 stopa masivu, 2 neprůchozí pás.
 * Strana k horám: hloubka od okraje pod `bandCells` je pás, pod `footprintCells` stopa; políčka
 * do `gapCells` (podél strany) od bodu řeky nebo stezky na té straně mezera (0). V rohu dvou stran
 * větší zóna z obou. Výřez bez `mountains` (i uložený dřív) samé nuly.
 */
export function mountainWallZones(
  slice: SkeletonSlice | null | undefined,
  size: number,
): Uint8Array {
  const zones = new Uint8Array(size * size);
  const sides = slice?.mountains ?? [];
  if (!slice || sides.length === 0) return zones;
  const { bandCells, footprintCells, gapCells } = MOUNTAIN_WALL;
  const reach = Math.min(size, footprintCells);
  for (const side of sides) {
    const gaps = [...slice.rivers, ...slice.trails].filter((p) => p.side === side).map((p) => p.at);
    const alongX = side === 'N' || side === 'S';
    for (let along = 0; along < size; along++) {
      if (gaps.some((at) => Math.abs(along - at) <= gapCells)) continue;
      for (let depth = 0; depth < reach; depth++) {
        const zone = depth < bandCells ? WALL_BAND : WALL_FOOTPRINT;
        // políčko v hloubce `depth` od okraje strany a `along` podél ní
        const inward = side === 'N' || side === 'E' ? size - 1 - depth : depth;
        const x = alongX ? along : inward;
        const y = alongX ? inward : along;
        const i = y * size + x;
        if (zone > zones[i]!) zones[i] = zone;
      }
    }
  }
  return zones;
}

/** Souřadnice políčka podél strany `side` (`u` – jako `at` bodů výřezu) a hloubka od jejího okraje (`v`, okraj = 0). */
function sideCoordinates(
  side: MapSide,
  x: number,
  y: number,
  size: number,
): { u: number; v: number } {
  switch (side) {
    case 'N':
      return { u: x, v: size - 1 - y };
    case 'S':
      return { u: x, v: y };
    case 'E':
      return { u: y, v: size - 1 - x };
    case 'W':
      return { u: y, v: x };
  }
}

/**
 * Masiv stěny hor do terénu (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 9): podél
 * každé strany k horám (kromě `skipSide` – strana průsmyku brány) profil jako masiv průsmyku
 * (`massProfile`) – u okraje `edgeRiseM` nad terénem (vlna podél okraje `waveCells`), do mapy klesá
 * na hloubku `depthCellsPerM` na metr výšky (nejvýš `footprintCells`), úpatí zvlní šum
 * `warpCells`, svahy drsnost `roughM`. V mezeře u bodu řeky a stezky na straně k horám údolí kolmo
 * k okraji přes celou stopu a kolem vody (řeka, potok) údolí podél ní: dno ± `valleyFloorCells`
 * v úrovni okolí, stěny nejvýš `valleyWallSlope`. V rohu dvou stran vyšší z obou masivů. Staví se
 * na hotový terén (jako masivy průsmyku – koryta by masiv jinak srovnala svahy údolí); vodu, okolí
 * vody a rovinu vsi nemění (`reliefKeep`). Potok a ves se stopě vyhnuly už při výběru
 * (`TerrainOptions.mountainWall`). Náhoda `random` z vlastního seedu.
 */
export function sculptMountainWalls(
  terrain: Pick<Terrain, 'size' | 'heights' | 'water' | 'villageSite'>,
  slice: SkeletonSlice,
  random: Random,
  skipSide?: MapSide,
): void {
  const W = MOUNTAIN_WALL;
  const { size, heights, villageSite } = terrain;
  const mountains = slice.mountains ?? [];
  const sides = mountains.filter((side) => side !== skipSide);
  if (sides.length === 0) return;
  const gaps = [...slice.rivers, ...slice.trails].filter((p) => mountains.includes(p.side));
  const waves = sides.map((side) => ({ side, rise: waveNoise(random, size, W.waveCells) }));
  const noise = createNoise2D(() => random.next());
  const waterDistance = distanceToMask(terrain.water, size);
  const [low, high] = W.edgeRiseM;
  const [floorEdge, floorFoot] = W.valleyFloorCells;
  // Strop stěn údolí ve vzdálenosti `d` od osy (políčka) v hloubce `v` od okraje.
  const valley = (d: number, v: number): number => {
    const half = floorEdge + (floorFoot - floorEdge) * smoothstep(0, W.footprintCells, v);
    return W.valleyWallSlope * CELL_SIZE_M * footed(d - half, W.valleyFootCells);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (terrain.water[i]) continue;
      let added = 0;
      let edge: number = W.footprintCells;
      for (const wave of waves) {
        const { u, v } = sideCoordinates(wave.side, x, y, size);
        if (v >= W.footprintCells) continue;
        edge = Math.min(edge, v);
        const wv =
          noise(x / W.warpWaveCells + 31.7, y / W.warpWaveCells - 17.3) *
          W.warpCells *
          smoothstep(0, 10, v);
        const rise = low + (high - low) * wave.rise(u);
        const depth = Math.min(W.footprintCells, rise * W.depthCellsPerM);
        added = Math.max(added, rise * massProfile(Math.max(0, v + wv) / depth));
      }
      if (added <= 0) continue;
      const keep = reliefKeep(x, y, villageSite, waterDistance[i]!);
      if (keep <= 0) continue;
      // Údolí kolem vody a v mezerách (osu mezery zvlní šum, u okraje nic).
      added = Math.max(0, smoothMin(added, valley(waterDistance[i]!, edge), 4));
      for (const gap of gaps) {
        const { u, v } = sideCoordinates(gap.side, x, y, size);
        if (v >= W.footprintCells) continue;
        const wu =
          noise(x / W.warpWaveCells, y / W.warpWaveCells) * W.warpCells * smoothstep(0, 10, v);
        added = Math.max(0, smoothMin(added, valley(Math.abs(u + wu - gap.at), v), 4));
      }
      if (added <= 0) continue;
      // Drsnost svahů – u okraje nic.
      const rough =
        0.65 * noise(x / W.roughCells + 50, y / W.roughCells) +
        0.35 * noise(x / (W.roughCells * 0.45) - 40, y / (W.roughCells * 0.45));
      const weight = Math.min(1, added / 30) * smoothstep(2, 12, edge);
      heights[i] = heights[i]! + Math.max(0, added + W.roughM * rough * weight) * keep;
    }
  }
}
