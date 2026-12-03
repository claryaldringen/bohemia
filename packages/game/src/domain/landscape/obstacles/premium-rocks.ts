import { detCos, detSin, length2, type ScatterHash } from '../det-math';
import {
  axisCoordinatesOfWorld,
  axisWorld,
  GOLD_DEPOSIT,
  goldDepositOf,
  inClearingWorld,
  passClearingsOf,
  QUARRY,
  quarryPlanOf,
  type AxisPlan,
} from '../premium/deposits';
import { cellPointWorld } from '../premium/relief';
import { CELL_SIZE_M } from '../types';
import { hashFor, onLandAwayFromVillage, type ScatterContext } from './context';
import {
  obstacleId,
  ORE_FIELD_STONE_MEMBER,
  type DecorObstacleLook,
  type ObstacleKind,
  type ObstaclePlacement,
} from './types';

// Skály prémiových nalezišť (premium-landscapes.md – Typy krajin, návrh Clauda): skalní výchozy
// na čele lomu a suť pod ním (stavební kámen), shluk zlatých výchozů a kameny na paseče kolem
// (hluboká ložiska zlata). Kde stěna a ložisko leží, je čistá funkce krajiny s přesností
// prohlížeče (`quarryPlanOf`, `goldDepositOf` – stejně jako při generování terénu a povrchu), takže
// skály vyjdou stejně na serveru i v prohlížeči. Má je krajina s assetem lomu či zlata (typ
// Stavební kámen, Hluboká ložiska zlata, horský průsmyk – `premium/assets.ts`), jiná ne.

/** Výchoz podle losu: skalní hřbet, věž, nebo skalní blok. */
function outcropLook(r: number): DecorObstacleLook {
  return r < 0.4 ? 'rock-ridge' : r < 0.75 ? 'rock-tower' : 'rock-boulder';
}

/** Lom krajiny (null bez assetu lomu). */
function quarryOf(ctx: ScatterContext): AxisPlan | null {
  return quarryPlanOf(ctx.landscape);
}

/** Střed ložiska zlata ve světě a podíl výchozů (null bez assetu zlata). */
function goldOf(ctx: ScatterContext): { x: number; z: number; share: number } | null {
  const deposit = goldDepositOf(ctx.landscape);
  if (!deposit) return null;
  const [x, z] = cellPointWorld(ctx.landscape, deposit.x, deposit.y);
  return { x, z, share: deposit.share };
}

/**
 * Lom (prémiová krajina „Stavební kámen a vápenec“): na čele stěny skalní výchozy po
 * `QUARRY.rockStepM`, pod čelem suť – balvany a kameny.
 */
export function quarryRockPlacements(ctx: ScatterContext): ObstaclePlacement[] {
  const plan = quarryOf(ctx);
  if (!plan) return [];
  const hash = hashFor(ctx, 'quarry-rocks');
  const half = QUARRY.halfLengthM / CELL_SIZE_M;
  const step = QUARRY.rockStepM / CELL_SIZE_M;
  const count = Math.floor((2 * half) / step) + 1;
  const rocks: ObstaclePlacement[] = [];
  const l = ctx.landscape;
  for (let k = 0; k < count; k++) {
    const v = -half + k * step;
    const [x, z] = axisWorld(l, plan, 0.2 + hash(k, 0, 1) * 0.2, v + (hash(k, 0, 2) - 0.5) * 0.2);
    if (onLandAwayFromVillage(l, x, z)) {
      rocks.push({
        id: obstacleId('quarryRock', k, 0),
        kind: 'outcrop',
        look: outcropLook(hash(k, 0, 3)),
        x,
        z,
        rotation: hash(k, 0, 4) * Math.PI * 2,
        scale: 1.1 + hash(k, 0, 5) * 0.6,
      });
    }
    // Suť pod čelem.
    if (hash(k, 1, 1) < 0.7) {
      const [tx, tz] = axisWorld(l, plan, 1 + hash(k, 1, 2) * 0.5, v + (hash(k, 1, 3) - 0.5) * 0.4);
      if (onLandAwayFromVillage(l, tx, tz)) {
        const r = hash(k, 1, 4);
        const look: DecorObstacleLook = r < 0.5 ? 'boulder' : r < 0.75 ? 'stone-1' : 'stone-2';
        rocks.push({
          id: obstacleId('quarryRock', k, 1),
          kind: look === 'boulder' ? 'boulder' : 'stone',
          look,
          x: tx,
          z: tz,
          rotation: hash(k, 1, 5) * Math.PI * 2,
          scale: 0.7 + hash(k, 1, 6) * 0.6,
        });
      }
    }
  }
  return rocks;
}

/** Bod `distanceM` od středu ve směru `angle`. */
function around(
  center: { x: number; z: number },
  angle: number,
  distanceM: number,
): [number, number] {
  return [center.x + detCos(angle) * distanceM, center.z + detSin(angle) * distanceM];
}

/** Kruh kamenů kolem středu: `count` míst po obvodu (s odchylkou) ve vzdálenosti `[min, max]`. */
function ringSpots(
  hash: ScatterHash,
  row: number,
  count: number,
  [min, max]: readonly [number, number],
): { k: number; angle: number; distanceM: number }[] {
  return Array.from({ length: count }, (_, k) => ({
    k,
    angle: ((k + 0.5 * hash(row, k, 1)) / count) * 2 * Math.PI,
    distanceM: min + hash(row, k, 2) * (max - min),
  }));
}

/**
 * Ložisko zlata (prémiová krajina „Hluboká ložiska zlata“, po vzoru 0 A.D.): uprostřed velký
 * zlatý výchoz, kolem menší výchozy a zlaté kameny (pořadí ve skupině 0 – scéna je odstíní
 * zlatě) a po paseče obyčejné kameny a balvany (`ORE_FIELD_STONE_MEMBER` – bez odstínu). Malé
 * ložisko (průsmyk – `GoldDeposit.share`) má jen podíl menších výchozů a kamenů (aspoň jeden).
 */
export function oreRockPlacements(ctx: ScatterContext): ObstaclePlacement[] {
  const center = goldOf(ctx);
  if (!center) return [];
  const G = GOLD_DEPOSIT;
  const hash = hashFor(ctx, 'ore-rocks');
  const l = ctx.landscape;
  const rocks: ObstaclePlacement[] = [];
  const place = (
    cell: number,
    member: number,
    [x, z]: [number, number],
    kind: ObstacleKind,
    look: DecorObstacleLook,
    scale: number,
  ): void => {
    if (!onLandAwayFromVillage(l, x, z)) return;
    const rotation = hash(cell, member, 9) * Math.PI * 2;
    rocks.push({ id: obstacleId('oreRock', cell, member), kind, look, x, z, rotation, scale });
  };
  const [mainMin, mainMax] = G.mainScale;
  place(
    0,
    0,
    [center.x, center.z],
    'outcrop',
    'rock-boulder',
    mainMin + hash(0, 0, 3) * (mainMax - mainMin),
  );
  const count = (n: number): number => Math.max(1, Math.round(n * center.share));
  for (const s of ringSpots(hash, 1, count(G.smallOutcrops), G.smallOutcropM)) {
    const look: DecorObstacleLook = hash(1, s.k, 3) < 0.6 ? 'rock-boulder' : 'rock-ridge';
    const at = around(center, s.angle, s.distanceM);
    place(1 + s.k, 0, at, 'outcrop', look, 0.9 + hash(1, s.k, 4) * 0.5);
  }
  for (const s of ringSpots(hash, 2, count(G.goldStones), G.goldStoneM)) {
    const r = hash(2, s.k, 3);
    const look: DecorObstacleLook = r < 0.4 ? 'boulder' : r < 0.7 ? 'stone-1' : 'stone-2';
    const at = around(center, s.angle + 0.3, s.distanceM);
    place(
      16 + s.k,
      0,
      at,
      look === 'boulder' ? 'boulder' : 'stone',
      look,
      1 + hash(2, s.k, 4) * 0.5,
    );
  }
  for (const s of ringSpots(hash, 3, count(G.fieldStones), G.fieldStoneM)) {
    const r = hash(3, s.k, 3);
    const look: DecorObstacleLook = r < 0.35 ? 'boulder' : r < 0.7 ? 'stone-1' : 'stone-2';
    const at = around(center, s.angle + 0.7, s.distanceM);
    const kind = look === 'boulder' ? 'boulder' : 'stone';
    place(32 + s.k, ORE_FIELD_STONE_MEMBER, at, kind, look, 0.8 + hash(3, s.k, 4) * 0.6);
  }
  return rocks;
}

/** Kolem skal lomu a ložiska nic jiného nestojí (m). */
const ROCK_CLEARANCE_M = 2.5;
/**
 * Na paseče ložiska (i lomu – `clearCliffFaces`) nestojí stromy, keře ani pařezy – kameny ano
 * (mírně kamenité místo).
 */
export const CLEARED_KINDS: ReadonlySet<ObstacleKind> = new Set([
  'tree',
  'youngTree',
  'snag',
  'fallenTree',
  'stump',
  'shrub',
]);

/**
 * Výběr překážek mimo čelo lomu (pás `QUARRY.stripM` podél stěny) a paseku ložiska zlata (stromy
 * a keře do `GOLD_DEPOSIT.treeFreeM` od středu; průsmyk i paseku rudiště a před lomem –
 * `passClearingsOf`) a dál než `ROCK_CLEARANCE_M` od skal – na stěně
 * nic neroste a les drží od shluku odstup.
 */
export function premiumRockClearing(
  ctx: ScatterContext,
  rocks: readonly ObstaclePlacement[],
): (placements: ObstaclePlacement[]) => ObstaclePlacement[] {
  const quarry = quarryOf(ctx);
  const gold = goldOf(ctx);
  const clearings = passClearingsOf(ctx.landscape);
  const strip = QUARRY.stripM.map((m) => m / CELL_SIZE_M) as [number, number];
  const quarryHalf = QUARRY.halfLengthM / CELL_SIZE_M + 0.3;
  const keep = (p: ObstaclePlacement): boolean => {
    if (quarry) {
      const { u, v } = axisCoordinatesOfWorld(ctx.landscape, quarry, p.x, p.z);
      if (u >= strip[0] && u <= strip[1] && Math.abs(v) <= quarryHalf) return false;
    }
    if (gold && CLEARED_KINDS.has(p.kind)) {
      if (length2(p.x - gold.x, p.z - gold.z) <= GOLD_DEPOSIT.treeFreeM) return false;
    }
    if (
      CLEARED_KINDS.has(p.kind) &&
      clearings.some((c) => inClearingWorld(ctx.landscape, c, p.x, p.z))
    ) {
      return false;
    }
    return rocks.every((r) => length2(p.x - r.x, p.z - r.z) >= ROCK_CLEARANCE_M);
  };
  return (placements) => placements.filter(keep);
}
