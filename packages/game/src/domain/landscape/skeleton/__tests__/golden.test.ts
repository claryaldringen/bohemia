// Zlatý otisk map s řekou kostry (world-skeleton.md – Uložení, verze vrstev): po ostrém spuštění
// se terén `skeleton: 1` nesmí změnit – jen nová verze vrstvy. Suché mapy hlídá `generate.test.ts`,
// okrajové mapy u hor (suché, masiv na straně k horám) a průsmyk brány u hor tady.
// Otisky přepočítané 8. 11. 2026 před ostrým spuštěním kostry (meandry, soutok po proudu, šířka
// u pramene – oprava vad z náhledu scény); otisky krajiny 29. 11. 2026 – rokle a strže v terénu 2
// (`gullies.ts`), pak mokřady v nivě a prameniště (`wetlands.ts` – ohyb seedu 42 přijat až
// pokusem 44), osy řek zůstaly. 17. 12. 2026 – slepá ramena a ostrůvky (`side-arms.ts`): krajina
// i osy řek (ramena jsou za řekami); soutok seedu 1 přijat už pokusem 1.
import { describe, expect, it } from 'vitest';
import { generateAcceptedLandscape, generateLandscapeAttempt } from '../../generate';
import { landscapeHash } from '../../__tests__/landscape-checks';
import { PREMIUM_LAYER_VERSION } from '../../premium/generate';
import { CURRENT_LAYER_VERSIONS, type LayerVersions, type StreamPoint } from '../../types';
import { SKELETON_BAND_CASES, type SkeletonBandCase } from './skeleton-band';

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };

/** Otisk os řek – souřadnice, šířky, hladina a brody každého bodu. */
function riversHash(rivers: readonly (readonly StreamPoint[])[]): string {
  let h = 0x811c9dc5;
  for (const course of rivers) {
    const values = new Float64Array(course.length * 6);
    course.forEach((p, k) => {
      values.set([p.x, p.y, p.halfWidthLeft, p.halfWidthRight, p.level, p.shallow ? 1 : 0], k * 6);
    });
    const bytes = new Uint8Array(values.buffer);
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i]!, 0x01000193);
    h = Math.imul(h ^ course.length, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

describe('mapa z kostry – zlatý otisk (skeleton: 1)', () => {
  it.each([
    ['rovně', 1, 1, 'efcbad3a', '1aeab1a1'],
    ['rovně', 42, 42, '71f52883', '8dd8a523'],
    ['ohyb', 1, 1, '3713a94a', 'f841c62f'],
    ['ohyb', 42, 44, 'b76eb7cd', 'a7abac7e'],
    ['soutok', 1, 1, '0b939c48', '0d7571f7'],
    ['soutok', 42, 42, 'eb60644e', '8cbceadd'],
    ['pramen', 1, 1, '1ddb799b', '208a368f'],
    ['pramen', 42, 42, '21e72878', '5077d2f8'],
    // Okrajové mapy u hor (Úloha 10 – masiv na straně k horám, 9. 12. 2026).
    ['hory-strana', 1, 1, '818ad89f', '811c9dc5'],
    ['hory-strana', 42, 42, 'c980cef6', '811c9dc5'],
    ['hory-roh', 1, 1, '532759bb', '811c9dc5'],
    ['hory-roh', 42, 42, 'e947401f', '811c9dc5'],
    // Brána u hor (Úloha 11 – stezka k horám mezerou ve stěně, 9. 12. 2026).
    ['brána-hory', 1, 1, 'e98c9343', '811c9dc5'],
    ['brána-hory', 42, 42, 'c7b91824', '811c9dc5'],
  ] as const)('%s, seed %i (přijatý pokus %i)', (name, seed, acceptedSeed, land, rivers) => {
    const s = SKELETON_BAND_CASES[name as SkeletonBandCase];
    const accepted = generateAcceptedLandscape(seed, SKELETON, undefined, s);
    expect(accepted.seed).toBe(acceptedSeed);
    expect(landscapeHash(accepted.landscape)).toBe(land);
    expect(riversHash(accepted.landscape.rivers ?? [])).toBe(rivers);
    // Uložené sídlo (jen pokus) dá stejnou krajinu.
    expect(generateLandscapeAttempt(accepted.seed, SKELETON, undefined, s)).toEqual(
      accepted.landscape,
    );
  });
});

describe('průsmyk brány u hor – zlatý otisk (skeleton: 1, premium: 2)', () => {
  const PREMIUM: LayerVersions = { ...SKELETON, premium: PREMIUM_LAYER_VERSION };
  // Masivy průsmyku na straně hor místo stěny (Úloha 11, 9. 12. 2026).
  it.each([
    [1, 1, '80498a80'],
    [42, 42, 'ae1474f2'],
  ] as const)('brána-hory, seed %i (přijatý pokus %i)', (seed, acceptedSeed, land) => {
    const s = SKELETON_BAND_CASES['brána-hory'];
    const accepted = generateAcceptedLandscape(seed, PREMIUM, 'mountain-pass', s);
    expect(accepted.seed).toBe(acceptedSeed);
    expect(accepted.landscape.premium).toBe('mountain-pass');
    expect(landscapeHash(accepted.landscape)).toBe(land);
    expect(generateLandscapeAttempt(accepted.seed, PREMIUM, 'mountain-pass', s)).toEqual(
      accepted.landscape,
    );
  });
});
