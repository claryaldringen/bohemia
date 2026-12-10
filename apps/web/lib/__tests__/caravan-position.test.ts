import { describe, expect, it } from 'vitest';
import { caravanPosition } from '../caravan-position';

const base = {
  cell: { x: 10, y: 4 },
  from: { x: 8, y: 4 },
  departMilliDay: 1000,
  arriveMilliDay: 1400,
};

describe('caravanPosition', () => {
  it('před odjezdem stojí ve středu předchozí mapy', () => {
    expect(caravanPosition(base, 900)).toEqual({ x: 8, y: 4 });
    expect(caravanPosition(base, 1000)).toEqual({ x: 8, y: 4 });
  });

  it('mezi odjezdem a příjezdem se lineárně posouvá', () => {
    expect(caravanPosition(base, 1100)).toEqual({ x: 8.5, y: 4 });
    expect(caravanPosition(base, 1200)).toEqual({ x: 9, y: 4 });
  });

  it('po příjezdu stojí ve středu cílové mapy', () => {
    expect(caravanPosition(base, 1400)).toEqual({ x: 10, y: 4 });
    expect(caravanPosition(base, 5000)).toEqual({ x: 10, y: 4 });
  });

  it('bez předchozí mapy stojí v cíli, bez cíle nemá polohu', () => {
    expect(caravanPosition({ ...base, from: null }, 0)).toEqual({ x: 10, y: 4 });
    expect(caravanPosition({ ...base, cell: null }, 1100)).toBeNull();
  });

  it('nulový či záporný pohyb nedělí nulou', () => {
    expect(caravanPosition({ ...base, arriveMilliDay: 1000 }, 999)).toEqual({ x: 8, y: 4 });
  });
});
