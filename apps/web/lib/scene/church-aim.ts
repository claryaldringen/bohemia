import { churchFootprintWorld, churchParts, wallThickness, type ChurchPart } from '@bohemia/game';
import type { SceneChurch } from '../church-view';
import { FOUNDATION_LIFT_M } from './church-mesh';
import type { Ray } from './village-picking';

// Kostel pod kurzorem pro Útok a Vejít (plán 2026-12-10-church-attack – Úloha 11; Otázka 2 –
// Útok kliknutím na střechu = rovnou zapálit, na zeď či dveře = vyrazit dveře). Čistá geometrie bez
// Babylonu – paprsek z kamery dodá scéna jako čísla.

/** Kostel pod kurzorem: id a kam paprsek trefil – střecha (`roof`), nebo zeď či dveře (`door`). */
export interface ChurchAim {
  id: number;
  way: 'door' | 'roof';
}

interface Point2 {
  x: number;
  z: number;
}

/**
 * Jak vysoko nad korunou zdi sahá střecha části (m): sedlová a pultová do půl vnější šířky, kužel
 * a koncha do vnějšího poloměru (jako `roofOf` v `church-mesh.ts` se sklonem 45°); atrium bez
 * střechy nic. Pultová střecha se tím trochu nadsadí – klik nad ní je stejně „na střechu“.
 */
function roofRise(part: ChurchPart): number {
  if (part.roof === 'none') return 0;
  const t = wallThickness(part.height);
  const s = part.shape;
  return (s.kind === 'rect' ? s.width / 2 : s.r) + t;
}

/**
 * Parametr t, kde paprsek vejde do svislého hranolu nad konvexním půdorysem `outline` mezi výškami
 * `bottom` a `top` (Cyrus–Beck); null – mine ho (nebo je hranol za kamerou).
 */
function prismEntry(
  ray: Ray,
  outline: readonly Point2[],
  bottom: number,
  top: number,
): number | null {
  const { origin: o, direction: d } = ray;
  let t0 = 0;
  let t1 = Infinity;
  // výška: bottom ≤ o.y + t·d.y ≤ top
  if (Math.abs(d.y) < 1e-12) {
    if (o.y < bottom || o.y > top) return null;
  } else {
    const a = (bottom - o.y) / d.y;
    const b = (top - o.y) / d.y;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  // stěny: bod na vnitřní straně každé hrany (normála ven od těžiště)
  const n = outline.length;
  const cx = outline.reduce((sum, p) => sum + p.x, 0) / n;
  const cz = outline.reduce((sum, p) => sum + p.z, 0) / n;
  for (let i = 0; i < n; i++) {
    const p = outline[i]!;
    const q = outline[(i + 1) % n]!;
    let nx = q.z - p.z;
    let nz = p.x - q.x;
    if (nx * (cx - p.x) + nz * (cz - p.z) > 0) {
      nx = -nx;
      nz = -nz;
    }
    const start = nx * (o.x - p.x) + nz * (o.z - p.z);
    const along = nx * d.x + nz * d.z;
    if (Math.abs(along) < 1e-12) {
      if (start > 0) return null;
      continue;
    }
    const t = -start / along;
    if (along < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return t0 <= t1 ? t0 : null;
}

/**
 * Kostel, který paprsek `ray` trefí nejblíž kameře (jen dostavěný – `built`; vyhořelému stojí zdi),
 * a kudy: vejde-li paprsek do části nad korunou její zdi (podezdívka `FOUNDATION_LIFT_M` + výška
 * části nad patou kostela – nejvyšší zem pod půdorysem jako `ChurchRenderer`), je to střecha, níž zeď
 * či dveře. Části jsou svislé hranoly nad vnějším obrysem (`churchFootprintWorld`) od nejnižší země
 * pod půdorysem po hřeben (`roofRise`). Staveniště a prázdno null.
 */
export function churchAim(
  churches: readonly SceneChurch[],
  ray: Ray,
  groundHeight: (x: number, z: number) => number,
): ChurchAim | null {
  let best: { aim: ChurchAim; t: number } | null = null;
  for (const church of churches) {
    if (!church.built) continue;
    const parts = churchParts(church.type, church.dims);
    const outlines = churchFootprintWorld(church.type, church.dims, church.position);
    let base = -Infinity;
    let low = Infinity;
    for (const outline of outlines) {
      for (const p of outline) {
        const h = groundHeight(p.x, p.z);
        base = Math.max(base, h);
        low = Math.min(low, h);
      }
    }
    if (!Number.isFinite(base)) continue;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]!;
      const outline = outlines[i];
      if (!outline || outline.length < 3) continue;
      const crown = base + FOUNDATION_LIFT_M + part.height;
      const t = prismEntry(ray, outline, low, crown + roofRise(part));
      if (t === null || (best !== null && t >= best.t)) continue;
      const y = ray.origin.y + ray.direction.y * t;
      best = { aim: { id: church.id, way: y >= crown - 1e-9 ? 'roof' : 'door' }, t };
    }
  }
  return best?.aim ?? null;
}
