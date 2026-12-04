import { describe, expect, it, vi } from 'vitest';
import {
  riverCrossings,
  seatSlot,
  skeletonSlice,
  trailEdgeExists,
  trailFords,
  trailPath,
  type TrailConnection,
} from '..';

// Brody stezky (markets.md – Mýto a cesty karavan; plán mostů – Rozhodnutí plánu 6): políčka
// spojení, kde stezka přechází řeku kostry – čistá funkce seedu světa a spojení.

const WORLD = 500_001;

/** Spojení, která existují, v okně bloků kolem (0, 0). */
function connections(): TrailConnection[] {
  const out: TrailConnection[] = [];
  for (let x = -2; x <= 2; x++) {
    for (let y = -2; y <= 2; y++) {
      for (const dir of ['E', 'N'] as const) {
        if (trailEdgeExists(WORLD, { x, y }, dir)) out.push({ block: { x, y }, dir });
      }
    }
  }
  return out;
}

describe('trailFords', () => {
  it('na spojení přes brod (seatSlot ford) vrátí jeho index', () => {
    let fords = 0;
    for (const c of connections()) {
      trailPath(WORLD, c)!.forEach((cell, i) => {
        if (seatSlot(skeletonSlice(WORLD, cell)) !== 'ford') return;
        fords++;
        expect(trailFords(WORLD, c)).toContain(i);
      });
    }
    expect(fords).toBeGreaterThan(10);
  });

  it('vrátí právě políčka, kde stezka mapy přechází řeku, vzestupně', () => {
    for (const c of connections()) {
      const expected: number[] = [];
      trailPath(WORLD, c)!.forEach((cell, i) => {
        const slice = skeletonSlice(WORLD, cell);
        if (slice !== null && riverCrossings(slice) >= 1) expected.push(i);
      });
      expect(trailFords(WORLD, c)).toEqual(expected);
    }
  });

  it('spojení bez řeky a spojení, které není, vrátí []', () => {
    let dry = 0;
    for (const c of connections()) {
      const path = trailPath(WORLD, c)!;
      if (path.some((cell) => (skeletonSlice(WORLD, cell)?.rivers.length ?? 0) > 0)) continue;
      dry++;
      expect(trailFords(WORLD, c)).toEqual([]);
    }
    expect(dry).toBeGreaterThan(0);
    for (let x = -5; x <= 5; x++) {
      if (!trailEdgeExists(WORLD, { x, y: 0 }, 'E')) {
        expect(trailFords(WORLD, { block: { x, y: 0 }, dir: 'E' })).toEqual([]);
        return;
      }
    }
  });

  it('výsledek nezávisí na pořadí dotazů a mezipaměť se nedá změnit zvenku', async () => {
    const list = connections();
    const forward = list.map((c) => trailFords(WORLD, c));
    // čerstvý modul = prázdná mezipaměť; dotazy pozpátku
    vi.resetModules();
    const fresh = await import('../trail-fords');
    const backward = [...list].reverse().map((c) => fresh.trailFords(WORLD, c));
    expect(backward.reverse()).toEqual(forward);
    for (const [i, c] of list.entries()) {
      expect(Object.isFrozen(forward[i])).toBe(true);
      expect(trailFords(WORLD, { block: { ...c.block }, dir: c.dir })).toBe(forward[i]);
    }
  });
});
