import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { unarmedOf } from '../alarm-forest';
import { stewardDefends } from '../flight';
import { SUMMER } from './campaign-fixtures';

// Správce za nepřítomného hráče (groups.md, řádek 53; plán 2026-12-08-captives-forest-herds –
// Úloha 12): brání se s 1,5× silou, jinak utíká; při obraně jdou do lesa jen neozbrojení.

describe('síla vsi proti nepříteli (groups.md, řádek 53)', () => {
  const men = (...s: number[]): { strength: number }[] => s.map((strength) => ({ strength }));

  it('aspoň 1,5× síla nepřítele (`outmatches` jako NPC velitel); bez nepřítele ano', () => {
    // dva vesničani (2 × 0,4) proti pěšímu muži rodu (1) – počtem 2 ≥ 1,5, silou 0,8 < 1,5
    expect(stewardDefends(men(1), men(0.4, 0.4))).toBe(false);
    expect(stewardDefends(men(1), men(1, 0.4, 0.4))).toBe(true);
    // jezdec (síla s koněm 1,95) proti dvěma mužům rodu (2 × 1,5): 3 ≥ 2,925
    expect(stewardDefends(men(1.95), men(1.5, 1.5))).toBe(true);
    expect(stewardDefends(men(2.1), men(1.5, 1.5))).toBe(false);
    expect(stewardDefends([], [])).toBe(true);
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
