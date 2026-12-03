import { describe, expect, it } from 'vitest';
import { hasOakForest, PREMIUM_CATALOG, PREMIUM_TYPES, premiumTypeOf } from '../catalog';

describe('katalog prémiových krajin', () => {
  it('má 4 typy (Martin 2. 12. 2026: „Považujme za prémiové ty 4 typy“), všechny na kostře, s kotvami', () => {
    expect([...PREMIUM_TYPES].sort()).toEqual(
      ['confluence', 'meander-spur', 'mountain-pass', 'river-floodplain'].sort(),
    );
    expect(Object.keys(PREMIUM_CATALOG).sort()).toEqual([...PREMIUM_TYPES].sort());
    for (const type of PREMIUM_TYPES) {
      expect(PREMIUM_CATALOG[type].skeleton, type).toBe(true);
      expect(PREMIUM_CATALOG[type].immediate, type).toBe(true);
      expect(PREMIUM_CATALOG[type].name.length).toBeGreaterThan(0);
      expect(PREMIUM_CATALOG[type].anchor.length).toBeGreaterThan(0);
    }
  });
});

describe('premiumTypeOf – uložený typ', () => {
  it('4 typy projdou, zaniklé typy a prázdná hodnota → null', () => {
    for (const type of PREMIUM_TYPES) expect(premiumTypeOf(type)).toBe(type);
    for (const gone of ['ford-hill', 'fertile', 'sacred-spring', 'sacred-mountain', 'deep-gold']) {
      expect(premiumTypeOf(gone), gone).toBeNull();
    }
    expect(premiumTypeOf(null)).toBeNull();
    expect(premiumTypeOf(undefined)).toBeNull();
    expect(premiumTypeOf('')).toBeNull();
  });
});

describe('hasOakForest – lužní les jen na nivě', () => {
  it('niva ano, ostatní typy a průměrná krajina ne', () => {
    for (const type of PREMIUM_TYPES) {
      expect(hasOakForest({ premium: type }), type).toBe(type === 'river-floodplain');
    }
    expect(hasOakForest({})).toBe(false);
  });
});
