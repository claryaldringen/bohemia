import { length2 } from '../landscape/det-math';
import type { GridCell } from '../village/people/world-grid';
import type { Pos } from './march-grid';
import type { PatrolPoint, PatrolWay } from './patrol-types';
import { ROAD_PATROL } from './rules-war';

// Setkání poutníka s hlídkou (docs/design/patrols.md – Pravidla 4–6, Rozhodnutí plánu 4 a 5; plán
// 2026-12-05-patrols – Úloha 3). Poutník jde po mapě lomenou čarou; potká hlídku, má-li cesta bod
// nejvýš `sightM` od ní. Směr se pozná v bodě cesty nejblíž hlídce: blíží-li se poutník k cíli
// směru (`target` – branka dvorce vsi mapy, bez vsi střed mapy) nebo je vzdálenost stejná,
// jde dovnitř, jinak ven. Bod nejblíž je přesný průmět na úsečky cesty, ne vzorek – u vzorků by
// výrok u hlídky stojící přímo na cíli závisel na tom, kam vzorek padne (návrh Clauda). Bez
// krajiny a I/O; volají ho karavany, výpravy bez chůze i chůze výprav. Jen det-math.

/** Hlídka, kterou cesta potká. */
export interface PatrolPass {
  point: PatrolPoint;
  way: PatrolWay;
  /** Délka cesty od začátku k bodu nejblíž hlídce (m). */
  at: number;
}

/** Výrok hlídky nad poutníkem: projde, zaplatí, nebo je zastaven. */
export type PatrolVerdict = { kind: 'free' } | { kind: 'fee'; coins: number } | { kind: 'blocked' };

/** Shoda vzdáleností k cíli směru – rozdíl pod zaokrouhlením (m). */
const TIE_M = 1e-6;

/**
 * Hlídky z `points` na mapě `cell`, které cesta `path` potká (bod cesty nejblíž hlídce nejvýš
 * `sightM` od ní), se směrem a délkou cesty k bodu nejblíž; v pořadí cesty (`at`, při shodě
 * `key`). Každá hlídka nejvýš jednou – v bodě nejblíž (při shodě první po cestě).
 */
export function patrolPasses(
  points: readonly PatrolPoint[],
  cell: GridCell,
  path: readonly Pos[],
): PatrolPass[] {
  if (path.length === 0) return [];
  const along = cumulative(path);
  const passes: PatrolPass[] = [];
  for (const point of points) {
    if (point.cell.x !== cell.x || point.cell.y !== cell.y) continue;
    const near = nearest(path, along, point.pos);
    if (near.dist > point.sightM) continue;
    passes.push({ point, way: wayAt(path, along, near.at, point.target), at: near.at });
  }
  return passes.sort(
    (a, b) => a.at - b.at || (a.point.key < b.point.key ? -1 : a.point.key > b.point.key ? 1 : 0),
  );
}

/**
 * Výrok hlídky (Rozhodnutí plánu 5): neblokovaný směr pustí; vlastní lidé (poutník domovské vsi
 * hlídky) projdou s `ownPass`, jinak jsou zastaveni; cizí – i karavana (`null`) – zaplatí
 * poplatek, poplatek 0 je volno.
 */
export function patrolVerdict(pass: PatrolPass, travellerVillageId: string | null): PatrolVerdict {
  const direction = pass.point.settings[pass.way];
  if (!direction.blocked) return { kind: 'free' };
  if (travellerVillageId !== null && travellerVillageId === pass.point.homeVillageId) {
    return direction.ownPass ? { kind: 'free' } : { kind: 'blocked' };
  }
  return direction.feeCoins > 0 ? { kind: 'fee', coins: direction.feeCoins } : { kind: 'free' };
}

/** Délka cesty od začátku ke každému bodu `path` (m). */
function cumulative(path: readonly Pos[]): number[] {
  const out = [0];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    out.push(out[i - 1]! + length2(b.x - a.x, b.z - a.z));
  }
  return out;
}

/** Bod cesty nejblíž `p`: délka cesty k němu a vzdálenost od `p` (při shodě první po cestě). */
function nearest(
  path: readonly Pos[],
  along: readonly number[],
  p: Pos,
): { at: number; dist: number } {
  const first = path[0]!;
  let best = { at: 0, dist: length2(p.x - first.x, p.z - first.z) };
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    if (len2 === 0) continue;
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
    const dist = length2(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
    if (dist < best.dist) best = { at: along[i - 1]! + t * (along[i]! - along[i - 1]!), dist };
  }
  return best;
}

/** Bod cesty ve vzdálenosti `s` od začátku (mimo cestu její konec). */
function pointAt(path: readonly Pos[], along: readonly number[], s: number): Pos {
  for (let i = 1; i < path.length; i++) {
    const from = along[i - 1]!;
    const to = along[i]!;
    if (s > to || to === from) continue;
    const a = path[i - 1]!;
    const b = path[i]!;
    const t = Math.max(0, (s - from) / (to - from));
    return { x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) };
  }
  const last = path[path.length - 1]!;
  return { x: last.x, z: last.z };
}

/**
 * Směr v bodě cesty `at` (Rozhodnutí plánu 4): vzdálenost k `target` v bodech `ROAD_PATROL.sampleM`
 * před a za (na koncích cesty konec sám) – klesá nebo je stejná → dovnitř, jinak ven.
 */
function wayAt(path: readonly Pos[], along: readonly number[], at: number, target: Pos): PatrolWay {
  const before = pointAt(path, along, Math.max(0, at - ROAD_PATROL.sampleM));
  const after = pointAt(path, along, at + ROAD_PATROL.sampleM);
  const dBefore = length2(before.x - target.x, before.z - target.z);
  const dAfter = length2(after.x - target.x, after.z - target.z);
  return dAfter <= dBefore + TIE_M ? 'inward' : 'outward';
}
