import { describe, expect, it } from 'vitest';
import { SERVICE_ESTIMATE } from '../rules-vassalage';
import { serviceEstimate } from '../service-estimate';

// Odhad mužů schopných služby (groups.md – 12j): pán vidí rozpětí, skutečnost uvnitř nebo těsně mimo.

const key = (i: number, year = 520): { viewerHouseId: string; houseId: string; year: number } => ({
  viewerHouseId: 'pan',
  houseId: `vazal-${i}`,
  year,
});

describe('serviceEstimate', () => {
  it('stálý pro pána, rod a rok – jiný rok smí ukázat jiné rozpětí', () => {
    expect(serviceEstimate(7, key(1))).toEqual(serviceEstimate(7, key(1)));
    const years = new Set(
      Array.from({ length: 20 }, (_, y) => JSON.stringify(serviceEstimate(7, key(1, 500 + y)))),
    );
    expect(years.size).toBeGreaterThan(1);
  });

  it('skutečnost je uvnitř rozpětí, nebo o jednoho mimo – většinou uvnitř („6–8“, ukáže se 9)', () => {
    let inside = 0;
    let above = 0;
    let below = 0;
    for (let i = 0; i < 400; i++) {
      const e = serviceEstimate(9, key(i));
      expect(e.high - e.low).toBe(2);
      expect(e.low).toBeGreaterThanOrEqual(9 - 1 - 2);
      expect(e.high).toBeLessThanOrEqual(9 + 1 + 2);
      if (9 > e.high) above++;
      else if (9 < e.low) below++;
      else inside++;
    }
    expect(above).toBeGreaterThan(0);
    expect(below).toBeGreaterThan(0);
    expect(inside / 400).toBeGreaterThan(1 - SERVICE_ESTIMATE.outside - 0.08);
  });

  it('šířka roste s počtem; dolní kraj nikdy pod nulou', () => {
    expect(serviceEstimate(40, key(3)).high - serviceEstimate(40, key(3)).low).toBe(10);
    for (let i = 0; i < 50; i++) {
      const e = serviceEstimate(0, key(i));
      expect(e.low).toBeGreaterThanOrEqual(0);
      expect(e.high).toBe(e.low + 2);
    }
  });
});
