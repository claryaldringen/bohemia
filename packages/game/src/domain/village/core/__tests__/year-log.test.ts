import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { villageInventory } from '../../../vassalage/stock';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { foundVillage } from '../actions';
import { villageYearRow } from '../year-log';

// Deník vsí nese zásoby vsi na konci roku (záložka Doména – roční přírůstek, Martin 13. 12. 2026).

describe('villageYearRow – zásoby na konci roku', () => {
  it('uloží skutečné zásoby vsi všech 16 položek ke dni konce roku', () => {
    const end = dayIndexOf({ year: 601, month: 12, day: 31 });
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 5, day: end - 30, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
    );
    s.lastDay = end;
    s.storesKg = 2_500;
    s.woodLogs = 12;
    s.coins = 3;
    const row = villageYearRow(s);
    expect(row.year).toBe(601);
    expect(row.stock).toEqual(villageInventory(s, end));
    expect(row.stock.grainKg).toBe(2_500);
    expect(row.stock.logs).toBe(12);
    expect(row.stock.coins).toBe(3);
  });
});
