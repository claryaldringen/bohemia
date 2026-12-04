import { FLOODED_FORDS } from '../../village/rules/rules-disasters';
import { createSkeletonCache } from './drainage';
import { riverCrossings } from './sites';
import { skeletonSlice } from './slice';
import { trailPath, type TrailConnection } from './trail-stops';

// Brody stezky (markets.md – Mýto a cesty karavan; plán mostů – Rozhodnutí plánu 6): na kterých
// mapách spojení přechází řeku kostry – tam za povodně stojí karavana (`fordsClosedOn`). Svět
// zná jen řeky kostry; brod přes potok prázdné mapy nezná, dokud mapu negeneruje
// (`FLOODED_FORDS.caravanStreams`). Čistá funkce seedu světa a spojení, s mezipamětí.

/** Mezipaměť brodů spojení – po seedech světa (spojení se nemění). */
const fordCache = new Map<string, readonly number[]>();
/** Strop mezipaměti (spojení) – pak se vyprázdní, ať server neroste bez meze. */
const CACHE_LIMIT = 200_000;

const NONE: readonly number[] = Object.freeze([]);

/**
 * Indexy políček `trailPath(connection)`, kde stezka přechází řeku kostry (`riverCrossings`
 * výřezu ≥ 1), vzestupně; spojení, které není, a spojení bez řeky `[]`. S
 * `FLOODED_FORDS.caravanStreams` každé políčko cesty. Vrácené pole je zmrazené a sdílené.
 * Deterministické, s mezipamětí po seedech světa (strop 200 000 spojení).
 */
export function trailFords(worldSeed: number, connection: TrailConnection): readonly number[] {
  const { block, dir } = connection;
  const key = `${worldSeed}:${block.x},${block.y},${dir}`;
  const cached = fordCache.get(key);
  if (cached !== undefined) return cached;
  const path = trailPath(worldSeed, connection);
  let fords = NONE;
  if (path !== null) {
    const cache = createSkeletonCache(worldSeed);
    const found: number[] = [];
    path.forEach((cell, i) => {
      if (FLOODED_FORDS.caravanStreams) found.push(i);
      else {
        const slice = skeletonSlice(worldSeed, cell, cache);
        if (slice !== null && riverCrossings(slice) >= 1) found.push(i);
      }
    });
    if (found.length > 0) fords = Object.freeze(found);
  }
  if (fordCache.size >= CACHE_LIMIT) fordCache.clear();
  fordCache.set(key, fords);
  return fords;
}
