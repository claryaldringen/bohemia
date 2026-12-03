import {
  cliffClearingOf,
  cliffQueryOf,
  cliffWallsOf,
  cliffFaceHalfM,
  cliffFaceHeight,
} from '../cliff-walls';
import { CLEARED_KINDS } from './premium-rocks';
import { isSteepAt } from '../steep';
import { streamStations } from '../stream-geometry';
import { hashFor, nearVillageSite, onLandAwayFromVillage, type ScatterContext } from './context';
import {
  obstacleId,
  type DecorObstacleLook,
  type ObstacleKind,
  type ObstaclePlacement,
} from './types';
import { tileOfWorldPoint } from '../world';

// Skály a suť na stěnách u potoka (vrstva překážek 2 nad terénem 2 – landscape.md, Skály
// u potoka). Jen deterministická matematika (det-math) – stejně na serveru i v prohlížeči.

/** Krok podél osy potoka (m) pro skály na horní hraně stěny a suť pod ní. */
const STEP_M = 9;
/** Od této výšky stěny (m) je to skála, plně od `full`; nižší nárazový břeh je hlinitý. */
const ROCK_FROM_M = 2.5;
const ROCK_FULL_M = 5;
/**
 * Šířka čela stěny (m) – podíl výšky v mezích, na vnitřní straně oblouku širší; dole suťový svah
 * (podíl šířky čela) – jako scéna (`cliffFaceM` v render-surface.ts).
 */
const FACE = { share: 0.8, min: 1.5, max: 9, innerWiden: 2, apron: 0.3 };
/** Suť na suťovém svahu pod stěnou: nejvýš kusů na stanici. */
const SCREE_MAX = 2;

/**
 * Skalní výchozy na horní hraně skalních stěn a ostrohů u potoka a pod nimi suť (balvany,
 * mechem porostlé kameny) – jen u stěn vyšších než ≈ 2,5 m; nízký hlinitý břeh nemá nic. Id podle
 * stanice na ose (zdroj `cliffRock`), vzestupně.
 */
export function cliffRockPlacements(ctx: ScatterContext): ObstaclePlacement[] {
  const l = ctx.landscape;
  const { stream } = ctx;
  const hash = hashFor(ctx, 'cliff-rocks');
  const result: ObstaclePlacement[] = [];
  const inMap = (x: number, z: number): boolean => tileOfWorldPoint(l, x, z) !== null;
  for (const station of streamStations(stream, STEP_M)) {
    for (const side of [-1, 1]) {
      const cell = station.index * 2 + (side > 0 ? 1 : 0);
      const here = stream.nearest(
        station.x + station.nx * side * 0.5,
        station.z + station.nz * side * 0.5,
      );
      if (here.bank < ROCK_FROM_M) continue;
      const rock = Math.min(1, (here.bank - ROCK_FROM_M) / (ROCK_FULL_M - ROCK_FROM_M));
      const face =
        Math.min(FACE.max, Math.max(FACE.min, FACE.share * here.bank)) *
        (1 + FACE.innerWiden * Math.max(0, here.innerBend));
      const apron = face * FACE.apron;
      const at = (offset: number, along: number): { x: number; z: number } => {
        const d = here.halfWidth + offset;
        return {
          x: station.x + station.nx * side * d - station.nz * along,
          z: station.z + station.nz * side * d + station.nx * along,
        };
      };
      const fits = (x: number, z: number, from: number, to: number): boolean => {
        if (!inMap(x, z) || nearVillageSite(l, x, z)) return false;
        const d = stream.nearest(x, z).bankDistance;
        return d >= from && d <= to;
      };
      // Výchoz na horní hraně stěny – skála vystupuje z hrany a čela.
      if (hash(cell, 1, 151) < 0.12 + 0.3 * rock) {
        const offset = face * (0.85 + 0.4 * hash(cell, 2, 151));
        const p = at(offset, (hash(cell, 3, 151) - 0.5) * STEP_M);
        if (fits(p.x, p.z, face * 0.7, face + 4)) {
          const pick = hash(cell, 4, 151);
          const look: DecorObstacleLook =
            here.bank > 6 && pick < 0.3
              ? 'rock-tower'
              : pick < 0.65
                ? 'rock-ridge'
                : 'rock-boulder';
          result.push({
            id: obstacleId('cliffRock', cell, 0),
            kind: 'outcrop',
            look,
            x: p.x,
            z: p.z,
            rotation: hash(cell, 5, 151) * Math.PI * 2,
            scale: 0.9 + hash(cell, 6, 151) * 0.5 + 0.05 * Math.min(8, here.bank),
          });
        }
      }
      // Suť pod stěnou – balvany a kameny, které ze stěny spadly.
      const count = Math.floor(hash(cell, 7, 151) * (SCREE_MAX + 0.6) * rock);
      for (let i = 0; i < count; i++) {
        const offset = 0.4 + hash(cell, 10 + i, 151) * Math.max(0.2, apron - 0.4);
        const p = at(offset, (hash(cell, 20 + i, 151) - 0.5) * STEP_M);
        if (!fits(p.x, p.z, 0.25, apron + 0.5)) continue;
        const pick = hash(cell, 30 + i, 151);
        const look: DecorObstacleLook =
          pick < 0.35
            ? 'rock-moss-1'
            : pick < 0.6
              ? 'rock-moss-2'
              : pick < 0.85
                ? 'boulder'
                : 'stone-1';
        result.push({
          id: obstacleId('cliffRock', cell, 1 + i),
          kind: screeKind(look),
          look,
          x: p.x,
          z: p.z,
          rotation: hash(cell, 40 + i, 151) * Math.PI * 2,
          scale: 0.7 + hash(cell, 50 + i, 151) * 0.7,
        });
      }
    }
  }
  return [...result, ...cliffWallRockPlacements(ctx)];
}

/** Buňky skal na skalních stěnách (`cliff-walls.ts`) začínají tady – za stanicemi potoka. */
const WALL_CELL_OFFSET = 100_000;
/** Výchoz na hraně stěny: pravděpodobnost na bod stěny; suť pod ní nejvýš kusů na bod. */
const WALL_ROCK = { chance: 0.8, scree: 2 } as const;

/**
 * Skalní stěny (landscape.md – Skalní stěny): na hraně nad čelem řada skalních výchozů
 * (`rock-ridge`, u vyšších stěn i `rock-tower`) a pod čelem suť. Stěna lomu má výchozy a suť
 * lomu (`quarryRockPlacements`), tady nic. Id podle stálého čísla bodu stěny (`CliffWallPoint.key`).
 */
function cliffWallRockPlacements(ctx: ScatterContext): ObstaclePlacement[] {
  const l = ctx.landscape;
  const hash = hashFor(ctx, 'cliff-walls');
  const result: ObstaclePlacement[] = [];
  cliffWallsOf(l).forEach((wall) => {
    if (wall.kind === 'quarry') return;
    wall.points.forEach((p, k) => {
      const cell = WALL_CELL_OFFSET + p.key;
      const face = cliffFaceHalfM(p.riseM);
      const height = cliffFaceHeight(p.riseM);
      // konce stěny dozní – skály jen tam, kde je stěna celá
      const end = Math.min(k, wall.points.length - 1 - k);
      const at = (offset: number, along: number): { x: number; z: number } => ({
        x: p.x + p.nx * offset - p.nz * along,
        z: p.z + p.nz * offset + p.nx * along,
      });
      if (end >= 1 && hash(cell, 1, 157) < WALL_ROCK.chance) {
        const q = at(-face - 0.6 - hash(cell, 2, 157) * 1.6, (hash(cell, 3, 157) - 0.5) * 5);
        if (onLandAwayFromVillage(l, q.x, q.z)) {
          const pick = hash(cell, 4, 157);
          const look: DecorObstacleLook =
            height > 7 && pick < 0.3 ? 'rock-tower' : pick < 0.8 ? 'rock-ridge' : 'rock-boulder';
          result.push({
            id: obstacleId('cliffRock', cell, 0),
            kind: 'outcrop',
            look,
            x: q.x,
            z: q.z,
            rotation: hash(cell, 5, 157) * Math.PI * 2,
            scale: 0.9 + hash(cell, 6, 157) * 0.5 + 0.05 * Math.min(12, height),
          });
        }
      }
      const count = end >= 1 ? Math.floor(hash(cell, 7, 157) * (WALL_ROCK.scree + 0.7)) : 0;
      const apron = Math.max(1, 0.4 * (p.halfBandM - face));
      for (let i = 0; i < count; i++) {
        const q = at(
          face + 0.6 + hash(cell, 10 + i, 157) * apron,
          (hash(cell, 20 + i, 157) - 0.5) * 7,
        );
        if (!onLandAwayFromVillage(l, q.x, q.z)) continue;
        const pick = hash(cell, 30 + i, 157);
        const look: DecorObstacleLook =
          pick < 0.3
            ? 'rock-moss-1'
            : pick < 0.55
              ? 'rock-moss-2'
              : pick < 0.85
                ? 'boulder'
                : 'stone-1';
        result.push({
          id: obstacleId('cliffRock', cell, 1 + i),
          kind: screeKind(look),
          look,
          x: q.x,
          z: q.z,
          rotation: hash(cell, 40 + i, 157) * Math.PI * 2,
          scale: 0.7 + hash(cell, 50 + i, 157) * 0.7,
        });
      }
    });
  });
  // id musí růst (`packObstacles`) – stěny jdou po tocích a stranách, ne podle čísla bodu
  return result.sort((a, b) => a.id - b.id);
}

/**
 * Bez stromů, keřů a kamenů na čele skalní stěny – stály by na skoro svislé skále (scéna čelo
 * zostří, `render-surface.ts`). Plošina nad stěnou a suť pod ní zůstanou – vše stojí na
 * vykresleném povrchu. U lomu navíc paseka (`cliffClearingOf` – pruh za hranou, suť a plocha
 * lomu před čelem): bez stromů a keřů, kameny zůstanou.
 */
export function clearCliffFaces(
  ctx: ScatterContext,
): (list: ObstaclePlacement[]) => ObstaclePlacement[] {
  const query = cliffQueryOf(ctx.landscape);
  const clearing = cliffClearingOf(ctx.landscape);
  const hasQuarry = query.walls.some((w) => w.kind === 'quarry');
  return (list) =>
    list.filter((o) => {
      const hit = query.at(o.x, o.z);
      if (hit && hit.weight >= 0.2 && Math.abs(hit.across) <= hit.faceHalfM + 0.3) return false;
      if (!hasQuarry || !CLEARED_KINDS.has(o.kind)) return true;
      const bare = clearing.at(o.x, o.z);
      return !bare || !bare.quarry || bare.weight < 0.2 || bare.distanceM > 0;
    });
}

/**
 * Sráz je holá skála (landscape.md – Sráz je skála; Martin 1. 12. 2026: „pokud je tam takovýhle
 * sráz, měly by tam být skály“): bez stromů, mladých stromů, souší, padlých stromů, pařezů
 * a keřů tam, kde je svah prudší než `STEEP_SLOPE` – sklon v buňce mřížky pěšin jako cena chůze
 * (`slopeAtWorld`), takže strom nestojí, kudy pěšina kvůli srázu neprojde. Kameny, balvany
 * a výchozy zůstanou – patří ke skále.
 */
export function clearSteepSlopes(
  ctx: ScatterContext,
): (list: ObstaclePlacement[]) => ObstaclePlacement[] {
  const l = ctx.landscape;
  return (list) => list.filter((o) => !CLEARED_KINDS.has(o.kind) || !isSteepAt(l, o.x, o.z));
}

function screeKind(look: DecorObstacleLook): ObstacleKind {
  return look === 'stone-1' ? 'stone' : 'boulder';
}
