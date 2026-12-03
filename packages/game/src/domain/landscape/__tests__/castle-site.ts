import { CLIMB_SLOPE, SLOPE_GRID_PER_TILE, slopeGrid } from '../steep';
import type { Landscape, Promontory } from '../types';

// Místo pro hrad (landscape.md – Místa pro hrad v průměrné krajině – Změřeno): plošinu ostrožny
// uzavře neprůchodný svah a krátká hradba přes šíji.

/**
 * Nejkratší hradba přes šíji (m), která s neprůchodným svahem (mřížka sklonu, aspoň `CLIMB_SLOPE`)
 * uzavře plošinu – úsečka mezi body šíje prodloužená o 0–`maxExtCells` políček na obě strany.
 * Voda je průchozí (počítá se jen svah). Uzavřeno = z plošiny se po průchozích bodech mřížky
 * nedojde dál než 5 políček za obrys. null = neuzavře ani nejdelší hradba.
 */
export function neckWallM(l: Landscape, p: Promontory, maxExtCells = 4): number | null {
  const per = SLOPE_GRID_PER_TILE;
  const n = (l.size - 1) * per + 1;
  const slope = slopeGrid(l);
  const [a, b] = p.neck;
  const neck = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / neck;
  const uy = (b.y - a.y) / neck;
  const span = Math.max(...p.outline.map((q) => Math.hypot(q.x - p.center.x, q.y - p.center.y)));
  const closes = (ext: number): boolean => {
    const from = { x: a.x - ux * ext, y: a.y - uy * ext };
    const length = neck + 2 * ext;
    const wall = (x: number, y: number): boolean => {
      const t = Math.max(0, Math.min(length, (x - from.x) * ux + (y - from.y) * uy));
      return Math.hypot(x - (from.x + ux * t), y - (from.y + uy * t)) < 0.3;
    };
    const start = Math.round(p.center.y * per) * n + Math.round(p.center.x * per);
    const seen = new Uint8Array(n * n);
    const queue = [start];
    seen[start] = 1;
    for (let q = 0; q < queue.length; q++) {
      const g = queue[q]!;
      const gi = g % n;
      const gj = Math.floor(g / n);
      if (Math.hypot(gi / per - p.center.x, gj / per - p.center.y) > span + 5) return false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const i = gi + dx;
          const j = gj + dy;
          if (i < 0 || j < 0 || i >= n || j >= n) continue;
          const m = j * n + i;
          if (seen[m]) continue;
          seen[m] = 1;
          if (slope[m]! >= CLIMB_SLOPE || wall(i / per, j / per)) continue;
          queue.push(m);
        }
      }
    }
    return true;
  };
  for (let ext = 0; ext <= maxExtCells; ext += 0.5) {
    if (closes(ext)) return (neck + 2 * ext) * l.cellSizeM;
  }
  return null;
}
