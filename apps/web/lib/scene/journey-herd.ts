// Dobytek výpravy po kusech ve scéně (groups.md, řádky 47–49; plán 2026-12-08-captives-forest-herds
// – Úloha 15): kusy nemají vlastní polohu (cesta se hledá jednou pro hlouček – journey.md, Dobytek
// po kusech), scéna je staví v šiku za pasákem (`herdFormation`) – za lidmi hloučku, jak jsou
// nakreslení; stádo bez pasáka stojí na místě hloučku. Klik na kus ho vybere (`pickHerdPiece`),
// dvojklik všechny vlastní kusy téhož druhu v záběru (`herdPiecesInView`). Bez Babylonu – kus kreslí
// army-renderer.ts jako instanci meshe dobytka.
import type { HerdSpecies, Pos } from '@bohemia/game';
import { journeyOfKey } from '../journey-view';
import { HUDDLE_SPACING_M, STAND_M_S } from './army';
import { segmentDistance, type RiderPose, type SceneJourney } from './journey-riders';
import type { Project } from './villager-pick';

/** Šik stáda: první řada tolik m za pasákem, rozestup kusů v řadě i mezi řadami (návrh Clauda). */
export const HERD_PIECE_M = { behind: 3, spacing: 1.8 } as const;

/** Výška kusu pro výběr klikem (m) – od kopyt po hřbet (návrh Clauda). */
const PIECE_HEIGHT_M: Record<HerdSpecies, number> = { sheep: 1, goat: 1, pig: 0.9, cow: 1.5 };

/** Klik do tolika CSS px od průmětu kusu ho vybere (jako člověk výpravy). */
export const HERD_PICK_PX = 14;

/**
 * Šik stáda za pasákem na `pos` jdoucím směrem `heading` (groups.md, řádek 47 – kusy jdou v šiku):
 * řady nejméně po třech (√ kusů), každá o rozestup dál, řada na střed za pasákem. Čistá
 * deterministická funkce – pořadí kusu je jeho místo.
 */
export function herdFormation(pos: Pos, heading: Pos, count: number): Pos[] {
  const len = Math.hypot(heading.x, heading.z);
  const hx = len > 0 ? heading.x / len : 0;
  const hz = len > 0 ? heading.z / len : 1;
  const width = Math.max(3, Math.ceil(Math.sqrt(count)));
  const out: Pos[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / width);
    const inRow = Math.min(width, count - row * width);
    const side = ((i % width) - (inRow - 1) / 2) * HERD_PIECE_M.spacing;
    const back = HERD_PIECE_M.behind + row * HERD_PIECE_M.spacing;
    out.push({ x: pos.x - hx * back + hz * side, z: pos.z - hz * back - hx * side });
  }
  return out;
}

/** Kus dobytka výpravy nakreslený ve scéně. */
export interface HerdPiece {
  /** Klíč instance (`ja:<hlouček>:<id>`). */
  key: string;
  /** Klíč hloučku (`SceneJourney.journeyId` – `${journeyId}:${groupId}`). */
  journeyId: string;
  /** Id kusu (`JourneyAnimal`) – jen u vlastní výpravy; cizí kus null. */
  id: number | null;
  species: HerdSpecies;
  own: boolean;
  x: number;
  z: number;
  hx: number;
  hz: number;
  /** Rychlost (m/s) – krok nohou; stojí 0. */
  speed: number;
}

/**
 * Kusy dobytka hloučků (`SceneJourney.animals`) v šiku za jejich lidmi, jak jsou nakreslení: střed
 * lidí hloučku posunutý dozadu o poloměr hloučku, směr podle prvního člověka, krok jen při pohybu
 * hloučku. Stádo bez lidí (stádo bez pasáka) stojí na místě hloučku, hledí k cíli.
 */
export function herdPieces(
  poses: readonly RiderPose[],
  list: readonly SceneJourney[],
): HerdPiece[] {
  const out: HerdPiece[] = [];
  for (const j of list) {
    const animals = j.animals;
    if (!animals || animals.length === 0) continue;
    const mine = poses.filter((p) => p.journeyId === j.journeyId);
    const head = mine[0];
    let lead: Pos;
    let heading: Pos;
    let speed = 0;
    if (head) {
      heading = { x: head.hx, z: head.hz };
      const back = mine.length > 1 ? (Math.sqrt(mine.length) * HUDDLE_SPACING_M.foot) / 2 : 0;
      lead = {
        x: mine.reduce((sum, p) => sum + p.x, 0) / mine.length - heading.x * back,
        z: mine.reduce((sum, p) => sum + p.z, 0) / mine.length - heading.z * back,
      };
      const top = mine.reduce((max, p) => Math.max(max, p.speed), 0);
      speed = top > STAND_M_S ? top : 0;
    } else {
      lead = { x: j.pos.x, z: j.pos.z };
      const to = j.goal ? { x: j.goal.x - j.pos.x, z: j.goal.z - j.pos.z } : null;
      const len = to ? Math.hypot(to.x, to.z) : 0;
      heading = to && len > 1e-6 ? { x: to.x / len, z: to.z / len } : { x: 0, z: 1 };
      // na stádo stojí místo hloučku – kusy kolem něj, ne za ním
      lead = {
        x: lead.x + heading.x * HERD_PIECE_M.behind,
        z: lead.z + heading.z * HERD_PIECE_M.behind,
      };
    }
    herdFormation(lead, heading, animals.length).forEach((p, i) => {
      const a = animals[i]!;
      out.push({
        key: `ja:${j.journeyId}:${a.id ?? `#${i}`}`,
        journeyId: j.journeyId,
        id: a.id,
        species: a.species,
        own: j.own,
        x: p.x,
        z: p.z,
        hx: heading.x,
        hz: heading.z,
        speed,
      });
    });
  }
  return out;
}

/** Vlastní kus, který jde vybrat – vlastní výprava a známé id. */
const selectable = (p: HerdPiece): p is HerdPiece & { id: number } => p.own && p.id !== null;

/**
 * Vlastní kus pod kurzorem (x, y) – nejbližší průmět od kopyt po hřbet nejvýš `maxPx` od kurzoru;
 * cizí kusy se nevybírají (hráč k nim pošle člověka – groups.md, řádek 49). Nic – null.
 */
export function pickHerdPiece(
  pieces: readonly HerdPiece[],
  x: number,
  y: number,
  project: Project,
  groundHeight: (x: number, z: number) => number,
  maxPx = HERD_PICK_PX,
): { piece: HerdPiece & { id: number }; distance: number } | null {
  let best: (HerdPiece & { id: number }) | null = null;
  let bestD = maxPx;
  for (const p of pieces) {
    if (!selectable(p)) continue;
    const gy = groundHeight(p.x, p.z);
    const foot = project(p.x, gy, p.z);
    const top = project(p.x, gy + PIECE_HEIGHT_M[p.species], p.z);
    if (!foot || !top) continue;
    const d = segmentDistance(x, y, foot, top);
    if (d <= bestD) {
      bestD = d;
      best = p;
    }
  }
  return best ? { piece: best, distance: bestD } : null;
}

/**
 * Id vlastních kusů druhu `species` výpravy `journeyId` (bez hloučku), které jsou v záběru – průmět
 * kopyt na plátně `width` × `height` (CSS px); dvojklik na kus (groups.md, řádek 47 – jako 0 A.D.).
 */
export function herdPiecesInView(
  pieces: readonly HerdPiece[],
  species: HerdSpecies,
  journeyId: string,
  project: Project,
  groundHeight: (x: number, z: number) => number,
  width: number,
  height: number,
): number[] {
  const out: number[] = [];
  for (const p of pieces) {
    if (!selectable(p) || p.species !== species || journeyOfKey(p.journeyId) !== journeyId) {
      continue;
    }
    const at = project(p.x, groundHeight(p.x, p.z), p.z);
    if (at && at.x >= 0 && at.y >= 0 && at.x <= width && at.y <= height) out.push(p.id);
  }
  return out;
}
