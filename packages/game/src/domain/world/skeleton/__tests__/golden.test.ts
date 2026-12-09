import { describe, expect, it } from 'vitest';
import { deriveSeed } from '../../../landscape/random';
import { skeletonKey, type SkeletonSlice } from '../../../landscape/skeleton/types';
import { borderGates, createSkeletonCache, seatSlot, skeletonSlice, worldDrainage } from '..';

// Zlatý otisk kostry světa – po ostrém spuštění se nesmí změnit (world-skeleton.md – Uložení).
// Změna odvodnění, bodů na okraji nebo čísel SKELETON = nová verze grafu kostry (`world`); do
// nasazení se graf mění na místě a otisk přepíše (Hranice po horách – Rozhodnutí plánu 5).

const WORLD_SEED = 20270101;
const HALF = 16;

/** Otisk okna 32 × 32 map se středem `center`: `deriveSeed` přes klíče výřezů po řádcích od severu. */
function fingerprint(
  keyOf: (slice: SkeletonSlice | null) => string,
  center: { x: number; y: number } = { x: 0, y: 0 },
): number {
  const cache = createSkeletonCache(WORLD_SEED);
  let hash = 0;
  for (let y = center.y + HALF - 1; y >= center.y - HALF; y--) {
    const row: string[] = [];
    for (let x = center.x - HALF; x < center.x + HALF; x++) {
      row.push(keyOf(skeletonSlice(WORLD_SEED, { x, y }, cache)));
    }
    hash = deriveSeed(hash, `${y}:${row.join('|')}`);
  }
  return hash;
}

/** Klíč výřezu (řeky, stezky, strany k horám) a místo sídla. */
const fullKey = (slice: SkeletonSlice | null): string => `${skeletonKey(slice)}#${seatSlot(slice)}`;

/** Klíč jen řek výřezu – otisk řek se nezmění, až výřez dostane i stezky. */
function riverKey(slice: SkeletonSlice | null): string {
  if (slice === null || slice.rivers.length === 0) return '';
  return skeletonKey({ ...slice, trails: [] });
}

describe('zlatý otisk kostry', () => {
  it('řeky (okno 32 × 32, seed 20270101)', () => {
    // 9. 12. 2026 (před spuštěním) nový otisk – odvodnění nad maskou světa (řeky tečou kotlinou
    // k průlomům v horách, povodí bez stropu; world-skeleton.md – Hranice po horách, Rozhodnutí
    // plánu 4); týž den znovu po doladění (Úloha 8 – výška rychlým pochodem, odtok losem po spádu,
    // šum údolí otočený, cena 1–16, nové prahy šířek – řeky už nevedou desítky map rovně po řádku
    // nebo sloupci; world-skeleton.md – Výsledky měření hranice)
    expect(fingerprint(riverKey)).toBe(1158717371);
  });

  it('celá kostra – řeky, stezky a místa (okno 32 × 32, seed 20270101)', () => {
    // klíč výřezu (řeky i stezky) a místo sídla; po ostrém spuštění se nesmí změnit
    // (9. 12. 2026 nový otisk s odvodněním nad maskou a znovu po doladění řek v Úloze 8 – proti
    // dřívějšímu otisku se mění jen body řek, body stezek na stranách s řekou a místa sídel map,
    // kde se změnily řeky)
    expect(fingerprint(fullKey)).toBe(3568482832);
  });

  it('okno přes hranici – průlom a brána (seed 20270101)', () => {
    // okno 32 × 32 se středem (76, −76): průlom (76, −80), brány s přechodem (69, −78)
    // a (82, −68), pás hor a mapy venku (výřez null); po ostrém spuštění se nesmí změnit
    const d = worldDrainage(WORLD_SEED);
    expect(d.outlets).toContainEqual({ x: 76, y: -80 });
    const crossings = borderGates(WORLD_SEED).map((g) => g.crossing);
    expect(crossings).toContainEqual({ x: 69, y: -78 });
    expect(crossings).toContainEqual({ x: 82, y: -68 });
    expect(fingerprint(fullKey, { x: 76, y: -76 })).toBe(915945468);
  });
});
