import {
  CARAVANS,
  caravanMapPath,
  type CaravanOnCell,
  type GridCell,
  type Landscape,
} from '@bohemia/game';
import { ARMY_LOOKS, STAND_M_S, WALK_M_S, type ArmyAnimal, type ArmyFigure } from './army';
import { LED_HORSE_SIDE_M } from './journey-riders';

// Karavany kupců ve scéně vsi (docs/code/scene-village.md – Karavany kupců ve scéně; Martin
// 5. 12. 2026: „čekal bych, že v průsmyku uvidím chodit karavany“): dálková karavana světa karavan
// jde po ose zemské stezky mapy (`caravanMapPath` – stejná funkce jako server) od strany
// předchozí mapy ke straně další. Čelo je na podílu (teď − vjezd) / (výjezd − vjezd) délky osy;
// za ním v řadě kupci (`CARAVANS.people`) a každý vede soumara – koně (`CARAVANS.animals`) vpravo
// vedle sebe (návrh Clauda). Kdo je ještě za krajem mapy nebo už za ním, se nekreslí. Karavana
// u zatopeného brodu stojí celá na kraji mapy. Bez Babylonu; kreslí army-renderer.ts.

/** Karavana kupců pro scénu – ze serveru a osa stezky na mapě scény. */
export interface SceneMerchantCaravan extends CaravanOnCell {
  /** Osa cesty po mapě (m, střed mapy 0,0). */
  path: readonly { x: number; z: number }[];
}

/** Rozestup kupců v řadě (m) – kupec s koněm vedle sebe (návrh Clauda). */
export const MERCHANT_GAP_M = 4;
/** Nad tuto rychlost (m/s) se krok nohou a klip chůze nezrychlují – časosběr mapy je rychlý. */
const MAX_STEP_M_S = 3;

/** Osy stezky karavan na mapě `cell` krajiny scény. */
export function sceneMerchantCaravans(
  list: readonly CaravanOnCell[],
  landscape: Landscape | null,
  cell: GridCell,
): SceneMerchantCaravan[] {
  return list.map((c) => ({ ...c, path: caravanMapPath(landscape, cell, c.prev, c.next) }));
}

/** Délka řady karavany (m) – od čela po posledního. */
export function merchantColumnLength(): number {
  return (Math.max(CARAVANS.people, CARAVANS.animals) - 1) * MERCHANT_GAP_M;
}

/** Délky úseků osy a celková délka. */
function lengths(path: readonly { x: number; z: number }[]): { segs: number[]; total: number } {
  const segs: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.z - path[i - 1]!.z);
    segs.push(d);
    total += d;
  }
  return { segs, total };
}

/** Bod osy ve vzdálenosti `s` od začátku a směr (jednotkový). */
export function pointAlong(
  path: readonly { x: number; z: number }[],
  segs: readonly number[],
  s: number,
): { x: number; z: number; hx: number; hz: number } {
  let rest = s;
  for (let i = 0; i < segs.length; i++) {
    const d = segs[i]!;
    if (rest <= d || i === segs.length - 1) {
      const a = path[i]!;
      const b = path[i + 1]!;
      const f = d > 0 ? Math.min(1, Math.max(0, rest / d)) : 0;
      const hx = d > 0 ? (b.x - a.x) / d : 1;
      const hz = d > 0 ? (b.z - a.z) / d : 0;
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, hx, hz };
    }
    rest -= d;
  }
  const p = path[0] ?? { x: 0, z: 0 };
  return { x: p.x, z: p.z, hx: 1, hz: 0 };
}

/**
 * Čelo karavany v okamžiku `nowMs`: vzdálenost po ose (m; může být za koncem – řada dojde ven)
 * a rychlost (m/s). U brodu stojí s celou řadou uvnitř mapy.
 */
export function merchantHead(
  c: Pick<CaravanOnCell, 'enterMs' | 'exitMs' | 'waiting'>,
  total: number,
  nowMs: number,
): { s: number; speed: number } {
  const span = Math.max(1, c.exitMs - c.enterMs);
  const speed = (total / span) * 1000;
  const s = (total * (nowMs - c.enterMs)) / span;
  if (nowMs < c.enterMs) {
    // čeká u brodu na kraji mapy; jinak ještě nevjela
    return c.waiting ? { s: Math.min(total, merchantColumnLength()), speed: 0 } : { s, speed };
  }
  return { s, speed };
}

/**
 * Lidé a koně karavan v okamžiku `nowMs` (army-renderer.ts): kupci v řadě po ose, kůň vedle
 * každého. `moving` – některá karavana je na mapě a jde; `shown` – je co kreslit.
 */
export function merchantFigures(
  list: readonly SceneMerchantCaravan[],
  nowMs: number,
): { figures: ArmyFigure[]; animals: ArmyAnimal[]; moving: boolean } {
  const figures: ArmyFigure[] = [];
  const animals: ArmyAnimal[] = [];
  let moving = false;
  const count = Math.max(CARAVANS.people, CARAVANS.animals);
  for (const c of list) {
    if (c.path.length < 2) continue;
    const { segs, total } = lengths(c.path);
    const head = merchantHead(c, total, nowMs);
    const walking = head.speed > STAND_M_S;
    const step = Math.min(MAX_STEP_M_S, head.speed);
    for (let i = 0; i < count; i++) {
      const s = head.s - i * MERCHANT_GAP_M;
      if (s < 0 || s > total) continue;
      const p = pointAlong(c.path, segs, s);
      if (walking) moving = true;
      if (i < CARAVANS.people) {
        figures.push({
          key: `mc:${c.key}:${i}`,
          kind: 'man',
          x: p.x,
          z: p.z,
          hx: p.hx,
          hz: p.hz,
          clip: walking ? 'walk' : 'idle',
          pace: walking ? Math.min(2, Math.max(0.5, step / WALK_M_S)) : 1,
          lift: 0,
          lying: false,
          side: 'folk',
          look: ARMY_LOOKS.folk,
        });
      }
      if (i < CARAVANS.animals) {
        // soumar vpravo vedle kupce (jako vedený kůň výjezdu – journey-riders.ts)
        animals.push({
          key: `mh:${c.key}:${i}`,
          species: 'horse',
          x: p.x + p.hz * LED_HORSE_SIDE_M,
          z: p.z - p.hx * LED_HORSE_SIDE_M,
          hx: p.hx,
          hz: p.hz,
          speed: walking ? step : 0,
        });
      }
    }
  }
  return { figures, animals, moving };
}
