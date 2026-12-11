import { RIDER_LIFT_M } from './army';
import { JOURNEY_PICK_PX, segmentDistance } from './journey-riders';
import { FIGURE_HEIGHT_M, type Project } from './villager-pick';

// Bojovníci boje skupin pod kurzorem a v obdélníku tažení (plán 2026-12-06-groups – Úloha B6, web):
// hráč vybírá své lidi v boji jako jednotky v 0 A.D. – klikem, se Shiftem / Ctrl a tažením.

/** Bojovník, jak stojí ve scéně (id bojovníka, místo, na koni, strana boje). */
export interface FighterSpot {
  id: string;
  x: number;
  z: number;
  hx: number;
  hz: number;
  mounted: boolean;
  side: 'attack' | 'defend';
}

/**
 * Bojovník pod pixelem (CSS px) – nejbližší průmět postavy (od nohou po hlavu, jezdec výš) do
 * `maxPx`; `allowed` vybere, koho jde trefit. Nikdo – null.
 */
export function pickFighter(
  spots: readonly FighterSpot[],
  x: number,
  y: number,
  project: Project,
  groundHeight: (x: number, z: number) => number,
  allowed: (id: string) => boolean,
  maxPx = JOURNEY_PICK_PX,
): { spot: FighterSpot; distance: number } | null {
  let best: FighterSpot | null = null;
  let bestD = maxPx;
  for (const s of spots) {
    if (!allowed(s.id)) continue;
    const gy = groundHeight(s.x, s.z);
    const foot = project(s.x, gy, s.z);
    const head = project(s.x, gy + FIGURE_HEIGHT_M + (s.mounted ? RIDER_LIFT_M : 0), s.z);
    if (!foot || !head) continue;
    const d = segmentDistance(x, y, foot, head);
    if (d <= bestD) {
      bestD = d;
      best = s;
    }
  }
  return best ? { spot: best, distance: bestD } : null;
}

/**
 * Vyhraje vlastní bojovník nad mužem výjezdu pod kurzorem? Cizí postava (`personId` null – host,
 * třeba útočníci stojící u napadené vsi vedle nájezdu) vlastního bojovníka nepřebije ani při
 * shodné vzdálenosti – klik na vlastního muže v boji vybere jeho, ne cizí skupinu; vlastní muž
 * výjezdu vyhraje, je-li blíž nebo stejně blízko (dřívější chování).
 */
export function fighterWins(
  rider: { pose: { personId: number | null }; distance: number } | null,
  fighter: { distance: number },
): boolean {
  if (!rider) return true;
  return rider.pose.personId === null ? true : fighter.distance < rider.distance;
}

/** Obdélník na plátně (CSS px) – dva rohy v libovolném pořadí. */
export interface ScreenRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Bojovníci, jejichž nohy leží v obdélníku `rect` (výběr tažením); `allowed` jako u `pickFighter`. */
export function fightersInRect(
  spots: readonly FighterSpot[],
  rect: ScreenRect,
  project: Project,
  groundHeight: (x: number, z: number) => number,
  allowed: (id: string) => boolean,
): FighterSpot[] {
  return standingInRect(
    spots.filter((s) => allowed(s.id)),
    rect,
    project,
    groundHeight,
  );
}

/** Postavy (bojovníci, lidé výjezdů), jejichž nohy leží v obdélníku `rect` (výběr tažením). */
export function standingInRect<T extends { x: number; z: number }>(
  spots: readonly T[],
  rect: ScreenRect,
  project: Project,
  groundHeight: (x: number, z: number) => number,
): T[] {
  const left = Math.min(rect.x0, rect.x1);
  const right = Math.max(rect.x0, rect.x1);
  const top = Math.min(rect.y0, rect.y1);
  const bottom = Math.max(rect.y0, rect.y1);
  return spots.filter((s) => {
    const at = project(s.x, groundHeight(s.x, s.z), s.z);
    return at !== null && at.x >= left && at.x <= right && at.y >= top && at.y <= bottom;
  });
}
