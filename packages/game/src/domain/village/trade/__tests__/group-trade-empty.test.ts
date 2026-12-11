import { describe, expect, it, vi } from 'vitest';
import { START, horseVillage } from '../../__tests__/horse-fixtures';
import { quoteGroupTrade } from '../group-trade';

// Ves, která na trhu nic nenabízí ani neshání (Rozhodnutí plánu 6: „Ves nic nenabízí.“).
vi.mock('../market-stance', () => ({ marketStance: () => ({ offer: {}, wants: {} }) }));

describe('quoteGroupTrade – prázdná nabídka', () => {
  it('ves nic neprodává ani neshání (nothing-offered)', () => {
    const s = horseVillage([]);
    expect(quoteGroupTrade(s, START, { give: {}, wants: { grain: 1 } }, {})).toEqual({
      ok: false,
      reason: 'nothing-offered',
    });
  });
});
