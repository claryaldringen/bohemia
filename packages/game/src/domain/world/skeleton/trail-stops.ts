import { deriveSeed } from '../../landscape/random';
import type { SkeletonSlice } from '../../landscape/skeleton/types';
import type { GridCell } from '../../village/people/world-grid';
import type { MerchantStop } from '../../village/types';
import { SKELETON } from './rules-skeleton';
import { keptTrailPath, trailConnectionKind } from './trail-mask';
import { trailPathRaw, type TrailConnection } from './trails';

// Zastávky na dálkových stezkách (markets.md – Rozhodnutí plánu 4, bod 5): která spojení políčkem
// vedou a kolikáté na jejich cestě je. Graf kostry se jen čte – tříděná síť (`trail-mask.ts`:
// zrušené spojení cestu ani zastávky nemá, brána jen po první horu) – bez stavu, bez databáze
// a bez nové soli.

export type { TrailConnection } from './trails';

/**
 * Políčka spojení od uzlu bloku k druhému uzlu v pořadí cesty, každé jednou – celá syrová cesta
 * (`trailPathRaw`; u brány i kus za první horou – karavany jedou po indexech této cesty); null =
 * spojení v tříděné síti není (`trailConnectionKind` `cut`).
 */
export function trailPath(worldSeed: number, connection: TrailConnection): GridCell[] | null {
  if (trailConnectionKind(worldSeed, connection) === 'cut') return null;
  return trailPathRaw(worldSeed, connection);
}

/**
 * Zastávky políčka – jedna na každé spojení, které jím vede (jen ponechaná část – u brány po první
 * horu), seřazené podle `key`; bez stezky []. `index` a `length` jsou na celé cestě `trailPath`.
 */
export function trailStops(worldSeed: number, cell: GridCell): MerchantStop[] {
  const bx = Math.floor(cell.x / SKELETON.trail.block);
  const by = Math.floor(cell.y / SKELETON.trail.block);
  const stops: MerchantStop[] = [];
  for (let x = bx - 1; x <= bx + 1; x++) {
    for (let y = by - 1; y <= by + 1; y++) {
      for (const dir of ['E', 'N'] as const) {
        const path = trailPath(worldSeed, { block: { x, y }, dir });
        if (path === null) continue;
        const index = path.findIndex((c) => c.x === cell.x && c.y === cell.y);
        if (index < 0) continue;
        const kept = keptTrailPath(worldSeed, { block: { x, y }, dir });
        if (!kept.some((c) => c.x === cell.x && c.y === cell.y)) continue;
        const key = `${x},${y},${dir}`;
        const seed = deriveSeed(worldSeed, 'merchants:' + key);
        stops.push({ key, seed, index, length: path.length });
      }
    }
  }
  return stops.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/**
 * Zastávky kupců sídla (markets.md – Rozhodnutí plánu 4, bod 5): krajina je z uloženého výřezu, ne
 * z políčka (world-skeleton.md – Uložení), takže mapa bez výřezu `skeleton` nebo bez stezky v něm
 * kupce nemá, i když jejím políčkem stezka kostry vede; odříznuté sídlo bez políčka světa (`cell`
 * null) také ne. Jinak `trailStops` políčka.
 */
export function settlementMerchantStops(
  worldSeed: number,
  cell: GridCell | null,
  skeleton: SkeletonSlice | null,
): MerchantStop[] {
  if (cell === null || skeleton === null || skeleton.trails.length === 0) return [];
  return trailStops(worldSeed, cell);
}
