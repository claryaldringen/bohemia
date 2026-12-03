import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { vineyardYearReason } from '../vineyard-year';

describe('rok vinice (wine.md – od roku 850)', () => {
  it('31. 12. 849 vinice ještě nejde', () => {
    expect(vineyardYearReason(dayIndexOf({ year: 849, month: 12, day: 31 }))).toBe('Od roku 850');
  });

  it('1. 1. 850 jde', () => {
    expect(vineyardYearReason(dayIndexOf({ year: 850, month: 1, day: 1 }))).toBeNull();
  });
});
