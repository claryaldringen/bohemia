import type { GridCell } from '../../village/people/world-grid';
import {
  drainTargetOf,
  riverWidthM,
  type SkeletonCache,
  skeletonContext,
  upstreamOf,
} from './drainage';

// Cesta člunu mezi mapami (boats.md – Pravidla, Martin 28. 11. 2026: „Jen řeka kostry“; plán
// Monoxyly a molo, Úloha 2): člun jede z mapy do mapy jen po řece kostry – po proudu sledem odtoků
// (`drainTargetOf`), nebo proti proudu (cíl leží nad výchozí mapou na sledu jejích odtoků). Cesta
// dolů k soutoku a nahoru jiným přítokem nevede (návrh Clauda – stačí na sousedy a trhy podél
// řeky). Jen deterministická matematika – počítá server i prohlížeč.

export interface RiverPath {
  /** Po proudu (cíl leží na sledu odtoků výchozí mapy), nebo proti proudu (naopak). */
  readonly direction: 'down' | 'up';
  /** Kolik kroků z mapy do mapy člun ujede; stejná mapa 0. */
  readonly cells: number;
}

/** Teče políčkem řeka kostry? */
function hasRiver(ctx: SkeletonCache, cell: GridCell): boolean {
  return riverWidthM(upstreamOf(ctx, cell.x, cell.y)) !== null;
}

/**
 * Kolik kroků sledu odtoků vede z `from` do `to` (nejvýš `maxCells`); null = `from` je bez řeky
 * nebo `to` na jeho sledu do `maxCells` kroků neleží (sled končí venku za průlomem). Povodí po
 * proudu jen roste, takže řeka z `from` teče celým sledem.
 */
function downstreamSteps(
  ctx: SkeletonCache,
  from: GridCell,
  to: GridCell,
  maxCells: number,
): number | null {
  if (!hasRiver(ctx, from)) return null;
  let cell: GridCell | null = from;
  for (let steps = 0; cell !== null; steps++) {
    if (cell.x === to.x && cell.y === to.y) return steps;
    if (steps >= maxCells) return null;
    cell = drainTargetOf(ctx, cell.x, cell.y);
  }
  // za průlomem (venku) řeka kostry nepokračuje
  return null;
}

/**
 * Vede z `from` do `to` řeka kostry (cíl je po proudu – sled `drainTargetOf` s řekou – nebo
 * proti proudu – `from` je po proudu `to`) do `maxCells` kroků? Jinak null. Stejná mapa s řekou
 * je `down` 0 kroků.
 */
export function riverPath(
  worldSeed: number,
  from: GridCell,
  to: GridCell,
  maxCells: number,
  cache?: SkeletonCache,
): RiverPath | null {
  const ctx = skeletonContext(worldSeed, cache);
  const down = downstreamSteps(ctx, from, to, maxCells);
  if (down !== null) return { direction: 'down', cells: down };
  const up = downstreamSteps(ctx, to, from, maxCells);
  if (up !== null) return { direction: 'up', cells: up };
  return null;
}
