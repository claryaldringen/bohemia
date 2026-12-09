import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { unarmedOf } from '../alarm-forest';
import { stewardDefends } from '../flight';
import { SUMMER } from './campaign-fixtures';

// Správce za nepřítomného hráče (groups.md, řádek 53; plán 2026-12-08-captives-forest-herds –
// Úloha 12): brání se s 1,5× silou, jinak utíká; při obraně jdou do lesa jen neozbrojení.

describe('síla vsi proti nepříteli (groups.md, řádek 53)', () => {
  const foot = { mounted: false };
  const rider = { mounted: true };

  it('aspoň 1,5× – jezdec za dva; bez nepřítele ano', () => {
    expect(stewardDefends([foot, foot], 3)).toBe(true);
    expect(stewardDefends([foot, foot], 2)).toBe(false);
    expect(stewardDefends([rider, foot], 4)).toBe(false);
    expect(stewardDefends([rider, foot], 5)).toBe(true);
    expect(stewardDefends([], 0)).toBe(true);
  });

  it('neozbrojení: ženy, děti a staří – muži v letech obránce ne', () => {
    const v = village(
      [
        { ...kin({ id: 1, age: 35, sex: 'male' }, SUMMER), line: true },
        kin({ id: 2, age: 30, sex: 'female' }, SUMMER),
        kin({ id: 3, age: 6, sex: 'male' }, SUMMER),
        kin({ id: 4, age: 25, sex: 'male' }, SUMMER),
        kin({ id: 5, age: 70, sex: 'male' }, SUMMER),
      ],
      undefined,
      { lastDay: SUMMER },
    );
    expect([...unarmedOf(v, SUMMER)].sort()).toEqual([2, 3, 5]);
  });
});
