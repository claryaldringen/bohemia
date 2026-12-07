import { length2 } from '../det-math';
import { SHALLOW_LENGTH } from '../stream';
import type { Landscape, StreamPoint } from '../types';
import { tileCenterWorld } from '../world';
import { shareSkeletonFeatures, skeletonFeaturesOf } from './features';

// Brod stezky (landscape.md – Brod na každé mapě s potokem, Brod stezky; návrh Clauda 7. 12. 2026):
// stezka kostry potok mapy přebrodí tam, kudy vede (`SKELETON_ROUTE.streamPenalty`), a tudy
// „chodí karavany od nepaměti“ (Martin 4. 12. 2026) – v tom místě je tedy brod. Body osy potoka
// (i přítoku) do SHALLOW_LENGTH políček podél toku od přechodu stezky jsou mělčina jako brod
// `withStreamFord` – šířky, voda a terén zůstanou. Bez toho vedla vyšlapaná cesta stezky po dně
// metr hlubokého koryta, chodci ji obcházeli brodem a karavana ve scéně zmizela pod hladinou.
// Trasa na mělčinách potoka nezávisí (jen na terénu, vodě řek a vsi), proto se nezmění. Jen
// det-math (krajinu počítá server i prohlížeč).

type P = { x: number; z: number };

/** Podíl délky úsečky a–b, kde ji protne úsečka c–d; neprotnou-li se, null. */
function crossingShare(a: P, b: P, c: P, d: P): number | null {
  const rx = b.x - a.x;
  const rz = b.z - a.z;
  const sx = d.x - c.x;
  const sz = d.z - c.z;
  const den = rx * sz - rz * sx;
  if (den === 0) return null;
  const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / den;
  const u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

/**
 * Osa toku s brodem v každém přechodu úseků stezky `legs` (svět – x, z): body do SHALLOW_LENGTH
 * políček podél toku od místa, kde úsek stezky protne osu, jsou mělčina. Bez přechodu tentýž
 * seznam, jinak nový (vstup se nemění).
 */
export function withFordsAtCrossings(
  l: Landscape,
  course: readonly StreamPoint[],
  legs: readonly (readonly (readonly [number, number])[])[],
): readonly StreamPoint[] {
  if (course.length < 2) return course;
  const axis = course.map((p) => tileCenterWorld(l, p.x, p.y));
  const along = [0];
  for (let k = 1; k < course.length; k++) {
    const a = course[k - 1]!;
    const b = course[k]!;
    along.push(along[k - 1]! + length2(b.x - a.x, b.y - a.y));
  }
  const crossings: number[] = [];
  for (const leg of legs) {
    for (let i = 1; i < leg.length; i++) {
      const c = { x: leg[i - 1]![0], z: leg[i - 1]![1] };
      const d = { x: leg[i]![0], z: leg[i]![1] };
      for (let k = 1; k < axis.length; k++) {
        const t = crossingShare(axis[k - 1]!, axis[k]!, c, d);
        if (t !== null) crossings.push(along[k - 1]! + (along[k]! - along[k - 1]!) * t);
      }
    }
  }
  if (crossings.length === 0) return course;
  const ford = (k: number): boolean =>
    crossings.some((at) => Math.abs(along[k]! - at) <= SHALLOW_LENGTH);
  if (course.every((p, k) => p.shallow || !ford(k))) return course;
  return course.map((p, k) => (!p.shallow && ford(k) ? { ...p, shallow: true } : p));
}

/**
 * Krajina s brodem stezky na potoce mapy a přítoku (mapa z kostry se stezkou, bez prémiového
 * typu – prémiová stezka je osa prvku `route`). Bez přechodu tatáž krajina; jinak nová se
 * stejnými prvky kostry (trasa se nezmění, nepočítá se znovu).
 */
export function withTrailFords(l: Landscape): Landscape {
  if (l.premium !== undefined || !l.skeleton || l.skeleton.trails.length === 0) return l;
  const legs = skeletonFeaturesOf(l)?.route?.legs ?? [];
  if (legs.length === 0) return l;
  const stream = withFordsAtCrossings(l, l.stream, legs);
  const tributary = l.tributary ? withFordsAtCrossings(l, l.tributary, legs) : undefined;
  if (stream === l.stream && tributary === l.tributary) return l;
  const out: Landscape = { ...l, stream, ...(tributary ? { tributary } : {}) };
  shareSkeletonFeatures(l, out);
  return out;
}
