import { enclosureAreaM2, type FortEnclosure } from '../../war/fort-enclosure';
import { FORTIFICATIONS } from '../rules/rules-fortifications';
import type { GridGeometry } from '../placement/square-grid';
import { fortOutlineOf, type FortShapeSource } from './convert';

// Útočiště (fortifications.md – Útočiště): kdo stihne doběhnout, schová se i s dobytkem, dokud
// je místo; plocha z nakresleného obvodu. Čistá doména pro válku.

/**
 * Plocha útočiště v m² – uvnitř vnitřní hrany pásu; bez platné plochy 0. Otevřená čára
 * (Opevnění opřené o terén – Útočiště): průchozí zem, kterou uzavírá s terénem – s uzávěrou
 * `enclosure` opevnění vsi (`villageEnclosure`) plocha hradby s pořadím `index` v ní
 * (`enclosureAreaM2` – společnou plochu víc hradeb má jen první); bez uzávěry 0.
 */
export function refugeCapacity(
  geo: GridGeometry,
  fort: FortShapeSource,
  enclosure: FortEnclosure | null = null,
  index = -1,
): number {
  if (fort.open) return enclosure && index >= 0 ? enclosureAreaM2(enclosure, index) : 0;
  return fortOutlineOf(geo, fort)?.innerAreaM2 ?? 0;
}

/** Kdo přichází do útočiště. */
export type ArrivalKind = 'adult' | 'child' | 'horse' | 'ox' | 'cow' | 'sheep' | 'goat' | 'pig';

/** Skupina příchozích téhož druhu, která doběhla v taktu `tick`. */
export interface Arrival {
  kind: ArrivalKind;
  count: number;
  /**
   * Takt příchodu; od taktu, kdy je útočník u brány (do 30 m – `refugeAttackerAtGateM`; boj sám
   * bránu nezavře – fortifications.md, Kdo zavírá bránu), se dovnitř nikdo nedostane.
   */
  tick: number;
  /** Lidé z domů uvnitř obvodu – zásoby jejich domů jsou v bezpečí a nic nenesou. */
  homeInside?: boolean;
}

export interface RefugeResult {
  admitted: Arrival[];
  /** Kdo zůstal venku – útočník byl u brány dřív, nebo bez místa. */
  outside: Arrival[];
  capacityM2: number;
  usedM2: number;
  /** Zásoby přinesené zvenku (kg): dospělý 25, dítě 10. */
  carriedKg: number;
}

/** Přednost při nedostatku místa: lidé, koně a voli, skot, drobný dobytek. */
function priority(kind: ArrivalKind): number {
  if (kind === 'adult' || kind === 'child') return 0;
  if (kind === 'horse' || kind === 'ox') return 1;
  if (kind === 'cow') return 2;
  return 3;
}

/** Plocha jednoho kusu v m². */
function spaceOf(kind: ArrivalKind): number {
  const r = FORTIFICATIONS.refuge;
  if (priority(kind) === 0) return r.m2PerPerson;
  return priority(kind) === 3 ? r.m2PerHead * r.smallStockHead : r.m2PerHead;
}

/**
 * Kdo se do útočiště vejde (Útočiště – Upřesnění): příchozí po `gateCloseTick` zůstanou venku,
 * zbytek se řadí podle přednosti (lidé → koně a voli → skot → drobný dobytek), uvnitř skupiny
 * podle příchodu, a plní se do vyčerpání místa. Zásoby: lidé zvenku nesou 25 / 10 kg, domácí nic.
 */
export function refugeAdmit(
  capacityM2: number,
  arrivals: readonly Arrival[],
  gateCloseTick: number,
): RefugeResult {
  const admitted: Arrival[] = [];
  const outside: Arrival[] = [];
  const open: Arrival[] = [];
  for (const a of arrivals) (a.tick > gateCloseTick ? outside : open).push({ ...a });
  open.sort((a, b) => priority(a.kind) - priority(b.kind) || a.tick - b.tick);
  let left = capacityM2;
  let carriedKg = 0;
  for (const a of open) {
    const each = spaceOf(a.kind);
    const fit = Math.min(a.count, Math.max(0, Math.floor(left / each + 1e-9)));
    left -= fit * each;
    if (fit > 0) admitted.push({ ...a, count: fit });
    if (fit < a.count) outside.push({ ...a, count: a.count - fit });
    if (!a.homeInside) {
      if (a.kind === 'adult') carriedKg += fit * FORTIFICATIONS.refuge.carryKgAdult;
      if (a.kind === 'child') carriedKg += fit * FORTIFICATIONS.refuge.carryKgChild;
    }
  }
  return { admitted, outside, capacityM2, usedM2: capacityM2 - left, carriedKg };
}
