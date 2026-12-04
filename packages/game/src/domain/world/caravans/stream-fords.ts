import type { Landscape, StreamPoint } from '../../landscape/types';
import { tileCenterWorld, tileOfWorldPoint } from '../../landscape/world';
import { landscapeTrailLines } from '../../village/trade/premium-route';
import type { RoadPoint } from '../../village/types';

// Brody stezky přes potok (plán mostů – Martin 22.: „Vodní toky logicky překonává na brodech,
// pokud nemá možnost mostu“; markets.md – Mýto a cesty karavan): svět zná jen řeky kostry
// (`trailFords`), potok mapy zná až vygenerovaná krajina. Za povodně tam karavana stojí
// (`FLOODED_FORDS.caravanStreams`). Počítá jen server, když karavana na mapu vjede v den stojící
// vody (svět karavan) – nikdy celý svět předem.

/** Průsečík úseček p–q a r–s (svět, x a z), nebo null; rovnoběžné null. */
function crossing(p: RoadPoint, q: RoadPoint, r: RoadPoint, s: RoadPoint): RoadPoint | null {
  const dx = q.x - p.x;
  const dz = q.z - p.z;
  const ex = s.x - r.x;
  const ez = s.z - r.z;
  const det = dx * ez - dz * ex;
  if (det === 0) return null;
  const t = ((r.x - p.x) * ez - (r.z - p.z) * ex) / det;
  const u = ((r.x - p.x) * dz - (r.z - p.z) * dx) / det;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: p.x + t * dx, z: p.z + t * dz };
}

/** Osa toku ve světě. */
function courseLine(l: Landscape, course: readonly StreamPoint[]): RoadPoint[] {
  return course.map((p) => tileCenterWorld(l, p.x, p.y));
}

/**
 * Políčka mapy (`y × size + x`), kde osa stezky (`landscapeTrailLines` – trasa kostry nebo prvek
 * `route` prémiové krajiny) přechází potok mapy nebo jeho přítok – brody přes potok na cestě
 * karavany; vzestupně, bez opakování. Mapa bez stezky nebo bez přechodu potoka `[]`. Řeka kostry
 * se nepočítá – její brody zná svět z výřezu (`trailFords`).
 */
export function trailStreamFords(landscape: Landscape): readonly number[] {
  const lines = landscapeTrailLines(landscape);
  if (lines.length === 0) return [];
  const streams = [landscape.stream, landscape.tributary ?? []]
    .filter((course) => course.length >= 2)
    .map((course) => courseLine(landscape, course));
  const found = new Set<number>();
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      for (const stream of streams) {
        for (let k = 1; k < stream.length; k++) {
          const at = crossing(line[i - 1]!, line[i]!, stream[k - 1]!, stream[k]!);
          if (at === null) continue;
          const tile = tileOfWorldPoint(landscape, at.x, at.z);
          if (tile !== null) found.add(tile.y * landscape.size + tile.x);
        }
      }
    }
  }
  return [...found].sort((a, b) => a - b);
}
