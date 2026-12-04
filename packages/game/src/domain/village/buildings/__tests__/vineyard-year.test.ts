import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { NOT_YET_KNOWN } from '../../core/discoveries';
import { vineyardYearReason } from '../vineyard-year';

describe('rok vinice (wine.md – prostřední rok 850; discoveries.md)', () => {
  it('31. 12. 849 vinice ještě nejde', () => {
    expect(vineyardYearReason(dayIndexOf({ year: 849, month: 12, day: 31 }), {})).toBe(
      NOT_YET_KNOWN,
    );
  });

  it('1. 1. 850 jde', () => {
    expect(vineyardYearReason(dayIndexOf({ year: 850, month: 1, day: 1 }), {})).toBeNull();
  });

  it('ves vinici zná podle své mapy', () => {
    const day = dayIndexOf({ year: 850, month: 1, day: 1 });
    expect(vineyardYearReason(day, { discoveries: { vineyard: 861 } })).toBe(NOT_YET_KNOWN);
    expect(vineyardYearReason(day - 400, { discoveries: { vineyard: 848 } })).toBeNull();
  });
});
