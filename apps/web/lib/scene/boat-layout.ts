import { BOATS, PIER, detCos, detSin, type Position } from '@bohemia/game';
import type { SceneBoat } from '../village-view';
import { DUGOUT_SIZE } from './dugout-geometry';

// Čluny ve scéně (boats.md – Monoxyly; plán Monoxyly a molo, Úloha 11): kde člun kotví u mola
// a kde je na trase po řece v daný okamžik. Čisté funkce bez Babylonu (testy), kreslí
// `BoatRenderer`. Trasu spočítal server (`SceneBoat.route`), tady jen čas: po proudu rychlostí
// `BOATS.downMps`, proti proudu `BOATS.upMps` ve skutečném čase (jako vozy).

/** Jak dlouho člun na konci trasy stojí – naložit nebo složit (s; návrh Clauda). */
export const BOAT_DWELL_S = 20;
/** Jak dlouho je člun výpravy mimo mapu, než se objeví znovu (s; návrh Clauda). */
export const BOAT_AWAY_S = 90;
/** Mezera mezi člunem a palubou mola (m). */
const MOOR_GAP_M = 0.15;

/**
 * Kotviště `k`-tého člunu u mola: člun leží bokem k palubě těsně před špicí mola (po stranách
 * střídavě, další vedle prvních venku), natočený podél mola. `pier` je pevný konec s natočením k
 * vodě (`Pier.position`).
 */
export function boatSlot(pier: Position, k: number): { x: number; z: number; rotation: number } {
  const dx = detSin(pier.rotation);
  const dz = detCos(pier.rotation);
  const side = k % 2 === 0 ? 1 : -1;
  const ring = Math.floor(k / 2);
  const lateral =
    side *
    (PIER.widthM / 2 +
      DUGOUT_SIZE.widthM / 2 +
      MOOR_GAP_M +
      ring * (DUGOUT_SIZE.widthM + MOOR_GAP_M));
  const along = PIER.lengthM - DUGOUT_SIZE.lengthM / 2 - 0.2;
  return {
    x: pier.x + dx * along + dz * lateral,
    z: pier.z + dz * along - dx * lateral,
    rotation: pier.rotation,
  };
}

/** Poloha člunu v čase: střed, natočení (směr k přídi) a jestli se právě hýbe. */
export interface BoatPose {
  x: number;
  z: number;
  rotation: number;
  moving: boolean;
}

interface Leg {
  from: { x: number; z: number };
  to: { x: number; z: number };
  s: number;
}

/** Úseky trasy tam (`reverse` false) nebo zpět (po proudu ↔ proti proudu) s časem v s. */
function legs(boat: SceneBoat, reverse: boolean): Leg[] {
  const route = boat.route ?? [];
  const out: Leg[] = [];
  for (let i = 0; i + 1 < route.length; i++) {
    const a = route[i]!;
    const b = route[i + 1]!;
    const down = (boat.down?.[i] ?? true) !== reverse;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const s = length / (down ? BOATS.downMps : BOATS.upMps);
    out.push(reverse ? { from: b, to: a, s } : { from: a, to: b, s });
  }
  // zpátky se jede od konce trasy
  return reverse ? out.reverse() : out;
}

function along(list: readonly Leg[], t: number): BoatPose {
  let rest = t;
  for (const leg of list) {
    if (rest <= leg.s || leg === list[list.length - 1]) {
      const k = leg.s > 0 ? Math.min(1, rest / leg.s) : 1;
      return {
        x: leg.from.x + (leg.to.x - leg.from.x) * k,
        z: leg.from.z + (leg.to.z - leg.from.z) * k,
        rotation: Math.atan2(leg.to.x - leg.from.x, leg.to.z - leg.from.z),
        moving: true,
      };
    }
    rest -= leg.s;
  }
  return { x: 0, z: 0, rotation: 0, moving: false };
}

/**
 * Doba celého oběhu člunu (s): tam, stání, zpět, stání; člun výpravy tam a pryč z mapy, otočený
 * domů (`home`) pryč z mapy a zpět k molu.
 */
export function boatCycleS(boat: SceneBoat): number {
  const out = legs(boat, false).reduce((sum, l) => sum + l.s, 0);
  if (!boat.job || out <= 0) return 0;
  if (boat.job.activity === 'trade' && boat.job.home) {
    return BOAT_AWAY_S + legs(boat, true).reduce((sum, l) => sum + l.s, 0);
  }
  if (boat.job.activity === 'trade') return out + BOAT_AWAY_S;
  const back = legs(boat, true).reduce((sum, l) => sum + l.s, 0);
  return out + back + 2 * BOAT_DWELL_S;
}

/**
 * Kde člun je v čase `nowS` (s). Bez trasy, nebo bez dnešní jízdy stojí u mola; člun výpravy je
 * po doplutí za okrajem mapy (null – nekreslí se), otočený domů za okrajem, než připluje. Člun má vlastní posun oběhu podle `id`, ať
 * nejedou všechny najednou.
 */
export function boatAt(boat: SceneBoat, nowS: number): BoatPose | null {
  const still: BoatPose = { ...boat.moor, moving: false };
  const cycle = boatCycleS(boat);
  if (!boat.job || cycle <= 0) return still;
  const out = legs(boat, false);
  const outS = out.reduce((sum, l) => sum + l.s, 0);
  const t = (((nowS + boat.id * 7.3) % cycle) + cycle) % cycle;
  // otočený domů (tlačítko Domů – trade.md, Návrat výpravy): za okrajem mapy, pak proti proudu
  // od konce trasy k molu – zrcadlo cesty ven
  if (boat.job.activity === 'trade' && boat.job.home) {
    return t < BOAT_AWAY_S ? null : along(legs(boat, true), t - BOAT_AWAY_S);
  }
  if (t < outS) return along(out, t);
  if (boat.job.activity === 'trade') return null;
  const end = boat.route![boat.route!.length - 1]!;
  const back = legs(boat, true);
  const backS = back.reduce((sum, l) => sum + l.s, 0);
  const last = out[out.length - 1]!;
  const heading = Math.atan2(last.to.x - last.from.x, last.to.z - last.from.z);
  if (t < outS + BOAT_DWELL_S) return { x: end.x, z: end.z, rotation: heading, moving: false };
  if (t < outS + BOAT_DWELL_S + backS) return along(back, t - outS - BOAT_DWELL_S);
  return still;
}

/** Hýbe se některý člun (má trasu a dnešní jízdu)? Jen tehdy se scéna překresluje sama. */
export function boatsMove(boats: readonly SceneBoat[]): boolean {
  return boats.some((b) => b.job !== null && (b.route?.length ?? 0) >= 2);
}

/** Klíč čluny – překreslí se, jen když se změní, co je vidět (stav člunu ne). */
export function boatsKey(boats: readonly SceneBoat[]): string {
  return JSON.stringify(boats.map((b) => ({ ...b, condition: 0 })));
}
