import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, type VillageState } from '@bohemia/game';
import { TOLL_NO_COLLECTOR, tollView } from '../village-view-roads';

// Mýto v panelu úseku zemské stezky (markets.md – Mýto a cesty karavan): čísla letošního roku.

const DAY = 400;
const year = dateOfDayIndex(DAY).year;
const state = (over: Partial<VillageState> = {}): VillageState => over as VillageState;

describe('tollView', () => {
  it('letošní platby a otočení z VillageState.toll', () => {
    const toll = { year, coins: 12, paid: 4, turned: 1 };
    expect(tollView(state({ toll }), DAY, 3)).toEqual({
      coins: 3,
      blocked: null,
      paid: 4,
      turned: 1,
      collected: 12,
    });
  });

  it('minulý rok nebo žádné mýto = nuly', () => {
    const old = { year: year - 1, coins: 12, paid: 4, turned: 1 };
    expect(tollView(state({ toll: old }), DAY, 0)).toMatchObject({
      paid: 0,
      turned: 0,
      collected: 0,
    });
    expect(tollView(state(), DAY, 0)).toMatchObject({ paid: 0, collected: 0 });
  });

  it('mapa bez živé vsi (vymřelá, opuštěná): mýto nejde měnit, s důvodem', () => {
    expect(tollView(state({ extinctDay: 10 }), DAY, 2).blocked).toBe(TOLL_NO_COLLECTOR);
    expect(tollView(state({ abandonedDay: 10 }), DAY, 2).blocked).toBe(TOLL_NO_COLLECTOR);
    expect(TOLL_NO_COLLECTOR).toBe('Mýto vybírá jen ves na mapě.');
  });
});
