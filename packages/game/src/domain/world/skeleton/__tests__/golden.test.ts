import { describe, expect, it } from 'vitest';
import { deriveSeed } from '../../../landscape/random';
import { skeletonKey, type SkeletonSlice } from '../../../landscape/skeleton/types';
import { createSkeletonCache, seatSlot, skeletonSlice } from '..';

// Zlatý otisk kostry světa – po ostrém spuštění se nesmí změnit (world-skeleton.md – Uložení).
// Změna odvodnění, bodů na okraji nebo čísel SKELETON = nová verze grafu kostry (`world`); do
// nasazení se graf mění na místě a otisk přepíše (Hranice po horách – Rozhodnutí plánu 5).

const WORLD_SEED = 20270101;
const HALF = 16;

/** Otisk okna 32 × 32 map se středem (0, 0): `deriveSeed` přes klíče výřezů po řádcích od severu. */
function fingerprint(keyOf: (slice: SkeletonSlice | null) => string): number {
  const cache = createSkeletonCache(WORLD_SEED);
  let hash = 0;
  for (let y = HALF - 1; y >= -HALF; y--) {
    const row: string[] = [];
    for (let x = -HALF; x < HALF; x++) row.push(keyOf(skeletonSlice(WORLD_SEED, { x, y }, cache)));
    hash = deriveSeed(hash, `${y}:${row.join('|')}`);
  }
  return hash;
}

/** Klíč jen řek výřezu – otisk řek se nezmění, až výřez dostane i stezky. */
function riverKey(slice: SkeletonSlice | null): string {
  if (slice === null || slice.rivers.length === 0) return '';
  return skeletonKey({ ...slice, trails: [] });
}

describe('zlatý otisk kostry', () => {
  it('řeky (okno 32 × 32, seed 20270101)', () => {
    // v okně je 76 map s řekou; 9. 12. 2026 (před spuštěním) nový otisk – odvodnění nad maskou
    // světa (řeky tečou kotlinou k průlomům v horách, povodí bez stropu, nové prahy šířek;
    // world-skeleton.md – Hranice po horách, Rozhodnutí plánu 4)
    expect(fingerprint(riverKey)).toBe(2469234230);
  });

  it('celá kostra – řeky, stezky a místa (okno 32 × 32, seed 20270101)', () => {
    // klíč výřezu (řeky i stezky) a místo sídla; po ostrém spuštění se nesmí změnit
    // (9. 12. 2026 nový otisk s odvodněním nad maskou – proti dřívějšímu otisku se změnily jen
    // body řek, body stezek na stranách s řekou a místa sídel map, kde se změnily řeky)
    const keyOf = (slice: SkeletonSlice | null): string =>
      `${skeletonKey(slice)}#${seatSlot(slice)}`;
    expect(fingerprint(keyOf)).toBe(1556340813);
  });
});
