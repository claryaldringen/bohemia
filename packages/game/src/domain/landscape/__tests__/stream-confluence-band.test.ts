import { describe, expect, it } from 'vitest';
import { checkBand } from '../band';
import { generateLandscapeAttempt } from '../generate';
import { deriveSeed } from '../random';
import { generateTerrain } from '../terrain';
import { CURRENT_LAYER_VERSIONS } from '../types';

// Místa pro hrad v průměrné krajině (landscape.md, Martin 2. 12. 2026): smyčka i soutok potoků
// zhruba na každé sedmé až osmé mapě – místo pro hrad zhruba na každé čtvrté (pomalý test).

describe('místa pro hrad – podíl průměrných map (200 seedů)', () => {
  const seeds = Array.from({ length: 200 }, (_, i) => i + 1);
  const kinds = seeds.map((seed) => {
    const t = generateTerrain(deriveSeed(seed, 'terrain'), 2);
    return { seed, kinds: (t.promontories ?? []).map((p) => p.kind), tributary: !!t.tributary };
  });

  it('smyčka i soutok každý na ≈ 1 z 7–8 map, nikdy oba na téže mapě', () => {
    const meander = kinds.filter((k) => k.kinds.includes('meander')).length / seeds.length;
    const confluence =
      kinds.filter((k) => k.kinds.includes('stream-confluence')).length / seeds.length;
    expect(meander).toBeGreaterThan(0.08);
    expect(meander).toBeLessThan(0.2);
    expect(confluence).toBeGreaterThan(0.1);
    expect(confluence).toBeLessThan(0.25);
    for (const k of kinds) {
      expect(k.kinds.length, `seed ${k.seed}`).toBeLessThanOrEqual(1);
      expect(k.tributary, `seed ${k.seed}`).toBe(k.kinds.includes('stream-confluence'));
    }
  });

  it('mapy se soutokem většinou v pásmu – pokusů jen o málo víc', () => {
    const withConfluence = kinds.filter((k) => k.tributary).map((k) => k.seed);
    const ok = withConfluence.filter(
      (seed) =>
        checkBand(generateLandscapeAttempt(seed, CURRENT_LAYER_VERSIONS), CURRENT_LAYER_VERSIONS)
          .ok,
    );
    expect(ok.length / withConfluence.length).toBeGreaterThan(0.65);
    // pokusy navíc kvůli soutoku: nejvýš ≈ 6 % map
    expect((withConfluence.length - ok.length) / seeds.length).toBeLessThan(0.06);
  });
});
