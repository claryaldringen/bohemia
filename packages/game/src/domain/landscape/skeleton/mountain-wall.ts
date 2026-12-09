import { MOUNTAIN_WALL } from './rules-map';
import type { SkeletonSlice } from './types';

// Stěna hor na okrajové mapě (world-skeleton.md – Hranice po horách, Rozhodnutí plánu 9): na každé
// straně k horám (`SkeletonSlice.mountains`) neprůchozí pás a stopa masivu, mezera u každého bodu
// řeky a stezky na té straně. Zóny čte mřížka pochodu (`marchTerrain` – pás jako sráz) a terén
// stěny. Počítá server i prohlížeč – jen celočíselně.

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
