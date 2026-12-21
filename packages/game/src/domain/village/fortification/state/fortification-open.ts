import type { Landscape } from '../../../landscape';
import { enclosedSide, enclosurePassages, fortEnclosure } from '../../../war/fort-enclosure';
import { villageSeat } from '../../people/seat';
import type { Point } from '../../placement/polygon';
import type { FortKind, VillageState } from '../../types';
import { fortificationOutline } from '../outline';

// Strana otevřené hradby při založení (fortifications.md – Opevnění opřené o terén, Návrh hradby
// přes šíji): hráč kreslí čáru libovolným směrem, vnitřek ale musí ležet vpravo ve směru bodů
// (`Fortification.open`) – pořadí bodů proto určí server. Jen det-math (počítá i prohlížeč).

/** Na které straně lomené čáry `line` leží bod `p` – podle její nejbližší úsečky; na čáře null. */
function sideOfLine(line: readonly Point[], p: { x: number; z: number }): 'right' | 'left' | null {
  let best = Infinity;
  let cross = 0;
  for (let k = 0; k + 1 < line.length; k++) {
    const a = line[k]!;
    const b = line[k + 1]!;
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const len2 = ex * ex + ez * ez;
    if (!(len2 > 0)) continue;
    const t = Math.min(1, Math.max(0, ((p.x - a[0]) * ex + (p.z - a[1]) * ez) / len2));
    const dx = p.x - (a[0] + ex * t);
    const dz = p.z - (a[1] + ez * t);
    const d = dx * dx + dz * dz;
    if (d < best) {
      best = d;
      // vpravo ve směru bodů (x východ, z sever) je (ez, −ex)
      cross = (p.x - a[0]) * ez - (p.z - a[1]) * ex;
    }
  }
  return cross > 0 ? 'right' : cross < 0 ? 'left' : null;
}

/**
 * Body otevřené hradby druhu `kind` v pořadí, při kterém je vnitřek vpravo ve směru bodů: strana,
 * kterou čára spolu s terénem a ostatními opevněními vsi uzavírá (`fortEnclosure` s průchody dne
 * `day`, `enclosedSide`); neuzavírá-li nic, strana ke dvorci vojvody (sídlu vsi). Bez sídla, nebo
 * když sídlo leží na čáře, pořadí zůstane. Neplatné body vrací beze změny (odmítne je kontrola
 * umístění). Vstup nemění.
 */
export function orientOpenFort(
  state: VillageState,
  day: number,
  landscape: Landscape,
  points: readonly Point[],
  kind: FortKind,
): Point[] {
  const kept = points.map((p): Point => [p[0], p[1]]);
  const outline = fortificationOutline(points, kind, true);
  if (!outline) return kept;
  const flipped = (): Point[] => [...kept].reverse();
  const enc = fortEnclosure(
    landscape,
    [
      ...(state.fortifications ?? []),
      { id: -1, points: kept, open: true, kind, segments: [], gates: [] },
    ],
    enclosurePassages(state, day),
  );
  const side = enclosedSide(
    enc,
    outline.polyline.map((p) => ({ x: p[0], z: p[1] })),
  );
  if (side !== null) return side === 'left' ? flipped() : kept;
  const seat = villageSeat(state);
  if (!seat) return kept;
  return sideOfLine(outline.polyline, seat.position) === 'left' ? flipped() : kept;
}
