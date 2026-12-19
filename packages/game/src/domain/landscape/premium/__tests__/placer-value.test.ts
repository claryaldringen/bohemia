import { describe, expect, it } from 'vitest';
import { PANNING } from '../../../village/rules/rules-gold';
import { ASSET_VALUE, assetValue, GOLD_GRAM_KG, KG_PER_MAN_DAY } from '../value';

// Hodnota náplavu zlatonosného potoka (premium-landscapes.md – Otevřené otázky, přepočet 19. 12. 2026).

describe('hodnota náplavu podle klesajícího výnosu rýžování', () => {
  it('sezóna rýžování má tolik dní, kolik dávají měsíce pravidla', () => {
    const monthDays = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const days = monthDays
      .slice(PANNING.months.from - 1, PANNING.months.to)
      .reduce((sum, d) => sum + d, 0);
    expect(ASSET_VALUE.placerSeasonDays).toBe(days);
  });

  it('náplav má 199 kg obilí za rok – méně než celé zlato bez práce hned', () => {
    const one = assetValue('gold-placers', 1);
    expect(one).toBeGreaterThan(195);
    expect(one).toBeLessThan(203);
    expect(assetValue('gold-placers', 6)).toBeCloseTo(6 * one, 6);
    // Strop: všechno zlato náplavu hned a s prací gramu z plného náplavu, bez váhy času.
    const all = PANNING.placerG * (GOLD_GRAM_KG - KG_PER_MAN_DAY / PANNING.gPerManDay);
    expect(one * 200).toBeLessThan(all);
  });
});
