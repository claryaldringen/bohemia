/** Stará (lineární) verze umístění – reference pro test rovnosti a měření; v produkci se nepoužívá. */
import type { GridCell } from '../../village/people/world-grid';
import { SEAT_CELL, sameCell } from '../../village/people/world-grid';
import type { OccupiedCell, PlacementRequest } from '../placement';
import { cellDistance, farTieKey, ringCells } from '../placement';
import { WORLD } from '../rules-world';
import type { WorldShape } from '../skeleton/world-mask';

/** Cílová políčka, od nichž se hledá po prstencích (pán; svobodný v prázdném světě střed). */
function placementTargets(request: PlacementRequest): readonly GridCell[] {
  return request.kind === 'invited' ? [request.lordSeat] : [SEAT_CELL];
}

/**
 * Nejbližší posun shluku vsí (místní souřadnice, první = sídlo), kde mají všechny buňky shluku
 * odstup aspoň `gap` od cizích políček. Hledá po prstencích kolem cílů (víc cílů = nejblíž
 * kterémukoli) a zachovává vzájemnou polohu buněk (newcomers.md – Odříznutá krajina).
 */
export function placeClusterReference(
  occupied: readonly OccupiedCell[],
  cluster: readonly GridCell[],
  request: PlacementRequest,
): { offset: GridCell; cells: GridCell[] } {
  const first = cluster[0];
  if (!first) throw new Error('Prázdný shluk vsí');
  const targets = placementTargets(request);
  const gap: number = request.kind === 'invited' ? WORLD.invitedGap : WORLD.independentGap;
  const local = cluster.map((c) => ({ x: c.x - first.x, y: c.y - first.y }));
  // Strop hledání: dost velký, aby prstenec vždy přesáhl všechna obsazená políčka + odstup.
  let limit = gap;
  for (const t of targets)
    for (const o of occupied) limit = Math.max(limit, cellDistance(t, o.cell) + gap);
  const extent = local.reduce((m, l) => Math.max(m, cellDistance(l, { x: 0, y: 0 })), 0);
  limit += extent;
  for (let radius = 0; radius <= limit; radius++) {
    for (const target of targets) {
      for (const seat of ringCells(target, radius)) {
        const cells = local.map((l) => ({ x: seat.x + l.x, y: seat.y + l.y }));
        const fits = cells.every(
          (cell) =>
            !occupied.some((o) => sameCell(o.cell, cell) || cellDistance(o.cell, cell) < gap),
        );
        if (fits) return { offset: seat, cells };
      }
    }
  }
  // Nedosažitelné: na prstenci `limit` je vždy volno.
  throw new Error('Nenalezeno volné políčko mřížky světa');
}

/**
 * Svobodný co nejdál od ostatních hrubou silou: každý posun uvnitř světa s odstupem po prstencích,
 * vzdálenost = nejmenší čtverec skutečné vzdálenosti buněk shluku ke kterékoli vsi; největší
 * vyhrává, shoda `farTieKey`, pak x a y.
 */
export function placeClusterFarthestReference(
  occupied: readonly OccupiedCell[],
  cluster: readonly GridCell[],
  world: WorldShape,
  seed = 0,
): { offset: GridCell; cells: GridCell[] } {
  const first = cluster[0];
  if (!first) throw new Error('Prázdný shluk vsí');
  const local = cluster.map((c) => ({ x: c.x - first.x, y: c.y - first.y }));
  let best: { offset: GridCell; d: number; key: number } | null = null;
  const { minX, maxX, minY, maxY } = world.bounds;
  for (let y = minY; y <= maxY; y++)
    for (let x = minX; x <= maxX; x++) {
      const cells = local.map((l) => ({ x: x + l.x, y: y + l.y }));
      if (!cells.every((c) => world.inside(c))) continue;
      let d = Infinity;
      let free = true;
      for (const c of cells)
        for (const o of occupied) {
          if (cellDistance(c, o.cell) < WORLD.independentGap) free = false;
          d = Math.min(d, (c.x - o.cell.x) ** 2 + (c.y - o.cell.y) ** 2);
        }
      if (!free) continue;
      const key = farTieKey(seed, { x, y });
      const better =
        best === null ||
        d > best.d ||
        (d === best.d &&
          (key < best.key ||
            (key === best.key &&
              (x < best.offset.x || (x === best.offset.x && y < best.offset.y)))));
      if (better) best = { offset: { x, y }, d, key };
    }
  if (!best) throw new Error('Nenalezeno volné políčko mřížky světa');
  const { offset } = best;
  return { offset, cells: local.map((l) => ({ x: offset.x + l.x, y: offset.y + l.y })) };
}
