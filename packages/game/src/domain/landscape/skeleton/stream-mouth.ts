import { length2 } from '../det-math';
import type { StreamPoint } from '../types';

// Ústí potoka mapy do řeky kostry (landscape.md – Mapa z kostry, potok mapy). Trasa potoka končí
// na souši u vody řeky (`planMapStream`) a osa vod ji prodlouží o políčko ve směru posledního
// úseku (`extendToEdges`, `stream-geometry.ts`). Kde poslední úsek vede šikmo k břehu nebo k
// počátku řeky u pramene, prodloužení do vody řeky nedosáhlo a mezi potokem a řekou zůstal pruh
// souše (změřeno 19. 12. 2026: většina map s pramenem řeky 2–10 m, část map se dvěma řekami
// 6–9 m). Potok proto dostane poslední bod na břehu řeky směrem k její ose – prodloužení pak
// míří do vody.

/** Nejbližší místo osy řek k bodu: bod osy a poloviční šířka vody na straně bodu (políčka). */
interface AxisSpot {
  readonly x: number;
  readonly y: number;
  readonly distance: number;
  readonly half: number;
}

function nearestAxisSpot(
  rivers: readonly (readonly StreamPoint[])[],
  x: number,
  y: number,
): AxisSpot | null {
  let best: AxisSpot | null = null;
  for (const course of rivers) {
    for (let s = 0; s + 1 < course.length; s++) {
      const a = course[s]!;
      const b = course[s + 1]!;
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const length = length2(abx, aby) || 1;
      const t = Math.min(1, Math.max(0, ((x - a.x) * abx + (y - a.y) * aby) / (length * length)));
      const px = a.x + abx * t;
      const py = a.y + aby * t;
      const distance = length2(x - px, y - py);
      if (best && distance >= best.distance) continue;
      // Levá strana leží ve směru (−ty, tx) – jako `sampleOn` osy vod.
      const left = -(x - px) * aby + (y - py) * abx >= 0;
      const half = left
        ? a.halfWidthLeft + (b.halfWidthLeft - a.halfWidthLeft) * t
        : a.halfWidthRight + (b.halfWidthRight - a.halfWidthRight) * t;
      best = { x: px, y: py, distance, half };
    }
  }
  return best;
}

/**
 * Potok dovedený do vody řeky: když konec osy prodloužený o políčko (jako ho prodlouží osa vod)
 * neleží ve vodě řeky, přidá poslední bod na břehu řeky směrem k nejbližšímu místu její osy –
 * šířky, hladina a břehy jako poslední bod potoka. Potok, který do vody dosáhne, vrací beze změny.
 */
export function joinStreamMouth(
  stream: StreamPoint[],
  rivers: readonly (readonly StreamPoint[])[],
): StreamPoint[] {
  if (stream.length < 2) return stream;
  const last = stream.at(-1)!;
  const inner = stream.at(-2)!;
  const dx = last.x - inner.x;
  const dy = last.y - inner.y;
  const length = length2(dx, dy) || 1;
  const reached = nearestAxisSpot(rivers, last.x + dx / length, last.y + dy / length);
  if (!reached || reached.distance <= reached.half) return stream;
  const spot = nearestAxisSpot(rivers, last.x, last.y)!;
  if (spot.distance <= spot.half) return stream;
  const share = spot.half / spot.distance;
  return [
    ...stream,
    { ...last, x: spot.x + (last.x - spot.x) * share, y: spot.y + (last.y - spot.y) * share },
  ];
}
