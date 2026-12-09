import { LANDSCAPE_SIZE } from '../../landscape/types';
import type { MapSide } from '../../landscape/skeleton/types';
import type { GridCell } from '../../village/people/world-grid';
import { cellUnit, SKELETON_SALT, skeletonBase } from './hash';
import { SKELETON } from './rules-skeleton';

// Body na okraji mapy (world-skeleton.md – Body na okraji): poloha bodu na hraně mezi dvěma
// políčky je z hashe hrany – obě mapy počítají stejnou hranu, proto stejný bod. Políčko podél
// strany se počítá od západu (strany N, S) a od jihu (E, W).

/** Strana mapy `from`, za kterou leží sousední políčko `to` (sever = +y mřížky světa). */
export function sideTowards(from: GridCell, to: GridCell): MapSide {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 1) return 'N';
  if (dx === 1 && dy === 0) return 'E';
  if (dx === 0 && dy === -1) return 'S';
  if (dx === -1 && dy === 0) return 'W';
  throw new RangeError(`Políčka ${from.x},${from.y} a ${to.x},${to.y} nesousedí stranou.`);
}

/**
 * Hash hrany mezi sousedními políčky v [0, 1) – stejný pro (a, b) i (b, a). Hrana ve sloupci
 * (sever–jih) a v řádku (východ–západ) mají vlastní sůl.
 */
export function edgeUnit(
  base: number,
  salts: { readonly ns: number; readonly ew: number },
  a: GridCell,
  b: GridCell,
): number {
  const side = sideTowards(a, b);
  if (side === 'N' || side === 'S') return cellUnit(base, salts.ns, a.x, Math.min(a.y, b.y));
  return cellUnit(base, salts.ew, Math.min(a.x, b.x), a.y);
}

/** Políčko podél strany z čísla v [0, 1): `margin` … `LANDSCAPE_SIZE` − 1 − `margin`. */
export function portFromUnit(unit: number): number {
  const { margin } = SKELETON.port;
  return margin + Math.floor(unit * (LANDSCAPE_SIZE - 2 * margin));
}

/** Rozsah políček podél strany, kam smí bod padnout (`first` … `last`). */
export type PortRange = readonly [first: number, last: number];

const RIVER_PORT_SALTS = { ns: SKELETON_SALT.riverPortNS, ew: SKELETON_SALT.riverPortEW };

/** Bod řeky na hraně mezi políčky – základ hashů už spočítaný (`skeletonBase`). */
export function riverPortAtBase(base: number, a: GridCell, b: GridCell): number {
  return portFromUnit(edgeUnit(base, RIVER_PORT_SALTS, a, b));
}

/** Bod řeky na hraně mezi sousedními políčky a a b (24–103), stejný z obou stran. */
export function riverPortAt(worldSeed: number, a: GridCell, b: GridCell): number {
  return riverPortAtBase(skeletonBase(worldSeed), a, b);
}

const TRAIL_PORT_SALTS = { ns: SKELETON_SALT.trailPortNS, ew: SKELETON_SALT.trailPortEW };

/**
 * Políčko z čísla v [0, 1) v rozsahu `first` … `last`; na hraně s řekou (`riverAt`) jen z políček
 * aspoň `trailGap` od bodu řeky – undefined, když tam žádné není.
 */
function portInRange(
  unit: number,
  [first, last]: PortRange,
  riverAt: number | null,
): number | undefined {
  if (riverAt === null) return first + Math.floor(unit * (last - first + 1));
  const allowed: number[] = [];
  for (let at = first; at <= last; at++) {
    if (Math.abs(at - riverAt) >= SKELETON.port.trailGap) allowed.push(at);
  }
  return allowed[Math.floor(unit * allowed.length)];
}

/**
 * Bod stezky na hraně mezi sousedními políčky a a b (24–103), stejný z obou stran. Na hraně
 * s řekou (`riverAt` = bod řeky) leží aspoň `trailGap` políček od něj (world-skeleton.md – Body
 * na okraji): los vybírá jen z dovolených políček. `range` – užší rozsah hrany na hranici světa
 * (`gatePortRange` v `slice.ts` – přechod brány a první hora): bod, který v něm už leží, zůstane;
 * jinak los z rozsahu stejným číslem hrany (když v něm u řeky místo není, bod zůstane).
 */
export function trailPortAt(
  worldSeed: number,
  a: GridCell,
  b: GridCell,
  riverAt: number | null,
  range?: PortRange,
): number {
  const unit = edgeUnit(skeletonBase(worldSeed), TRAIL_PORT_SALTS, a, b);
  const { margin } = SKELETON.port;
  const at = portInRange(unit, [margin, LANDSCAPE_SIZE - 1 - margin], riverAt);
  if (at === undefined) throw new RangeError('Bod stezky nemá kam na hranu s řekou.');
  if (!range || (at >= range[0] && at <= range[1])) return at;
  return portInRange(unit, range, riverAt) ?? at;
}
