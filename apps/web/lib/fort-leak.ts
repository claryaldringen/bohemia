// Cesta ven kolem otevřené hradby, která ves neuzavírá (fortifications.md – Opevnění opřené
// o terén, Návrh hradby přes šíji; Martin 21. 12. 2026: hra při kreslení i potom ukáže, kudy se dá
// projít). Uzávěru počítá jádro (`fortEnclosure`), tady jen výběr kusu cesty, který se zvýrazní –
// stejně na serveru (pohled stojící hradby) i v prohlížeči (náhled při kreslení).

import { leakPath, type FortEnclosure } from '@bohemia/game';

type Pos = { x: number; z: number };
export type LeakPoint = readonly [number, number];

/** Text varování u kurzoru a v panelu hradby, která ves neuzavírá. */
export const FORT_NOT_ENCLOSED = 'Hradba ves neuzavírá – dá se obejít.';

/** Jak dlouhý kus cesty ven se zvýrazní (m). */
export const LEAK_SHOWN_M = 60;
/** Cesta, která mine konec hradby do této vzdálenosti (m), se ukáže kolem toho konce. */
const LEAK_END_NEAR_M = 30;

function distance(a: Pos, b: Pos): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Na které straně lomené čáry `line` (ve směru bodů) leží bod `p` – podle nejbližší úsečky. */
export function sideOfLine(line: readonly Pos[], p: Pos): 'right' | 'left' | null {
  let best = Infinity;
  let cross = 0;
  for (let k = 0; k + 1 < line.length; k++) {
    const a = line[k]!;
    const b = line[k + 1]!;
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len2 = ex * ex + ez * ez;
    if (!(len2 > 0)) continue;
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.z - a.z) * ez) / len2));
    const d = Math.hypot(p.x - (a.x + ex * t), p.z - (a.z + ez * t));
    if (d < best) {
      best = d;
      // vpravo ve směru bodů (x východ, z sever) je (ez, −ex)
      cross = (p.x - a.x) * ez - (p.z - a.z) * ex;
    }
  }
  return cross > 0 ? 'right' : cross < 0 ? 'left' : null;
}

/**
 * Kus cesty ven od vnitřní strany `side` čáry hradby `line` (m): bod 1,5 buňky od čáry na vnitřní
 * straně (od středu čáry ke koncům, první, ze kterého se dá ujít) a z jeho cesty na okraj mapy
 * (`leakPath`) kus ≈ `LEAK_SHOWN_M` kolem místa, kde mine konec hradby; nemine-li žádný konec
 * zblízka (ves je otevřená i jinudy), prvních `LEAK_SHOWN_M` od hradby. Uvnitř uzavřené plochy null.
 */
export function fortLeakLine(
  enc: FortEnclosure,
  line: readonly Pos[],
  side: 'right' | 'left',
): LeakPoint[] | null {
  if (line.length < 2) return null;
  const off = enc.geo.cellM * 1.5 * (side === 'right' ? 1 : -1);
  const mids: Pos[] = [];
  for (let k = 0; k + 1 < line.length; k++) {
    const a = line[k]!;
    const b = line[k + 1]!;
    const len = distance(a, b);
    if (!(len > 0)) continue;
    // vpravo ve směru bodů je (ez, −ex)
    mids.push({
      x: (a.x + b.x) / 2 + ((b.z - a.z) / len) * off,
      z: (a.z + b.z) / 2 - ((b.x - a.x) / len) * off,
    });
  }
  const center = (mids.length - 1) / 2;
  const order = mids.map((_, k) => k).sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
  let path: Pos[] | null = null;
  for (const k of order) {
    path = leakPath(enc, mids[k]!);
    if (path && path.length > 1) break;
    path = null;
  }
  if (!path) return null;
  const ends = [line[0]!, line[line.length - 1]!];
  let near = 0;
  let nearD = Infinity;
  path.forEach((p, k) => {
    const d = Math.min(distance(p, ends[0]!), distance(p, ends[1]!));
    if (d < nearD) {
      nearD = d;
      near = k;
    }
  });
  let from = 0;
  let to = 0;
  if (nearD <= LEAK_END_NEAR_M) {
    from = near;
    to = near;
    for (let d = 0; from > 0 && d < LEAK_SHOWN_M / 2; from--)
      d += distance(path[from]!, path[from - 1]!);
    for (let d = 0; to < path.length - 1 && d < LEAK_SHOWN_M / 2; to++)
      d += distance(path[to]!, path[to + 1]!);
  } else {
    for (let d = 0; to < path.length - 1 && d < LEAK_SHOWN_M; to++)
      d += distance(path[to]!, path[to + 1]!);
  }
  const shown = path.slice(from, to + 1);
  return shown.length > 1 ? shown.map((p): LeakPoint => [p.x, p.z]) : null;
}
