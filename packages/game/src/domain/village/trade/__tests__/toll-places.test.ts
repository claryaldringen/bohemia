import { describe, expect, it } from 'vitest';
import { dayIndexOf, dateOfDayIndex } from '../../../calendar';
import { tollPlaceOf } from '../../../war/patrol-types';
import { caravanTurned, tollPaid } from '../merchants';
import { marketVillage } from './market-fixtures';

// Mýto u cesty (patrols.md – Rozhraní hlídky; Martin 6. 12. 2026: „Ty mýtné statistiky patří
// k cestě, ne k hlídce.“): mýto roku se kromě vsi sčítá i po místech, kde hlídky stály – souhrn
// přes všechny hlídky na místě, s koncem hlídky nezmizí.

const DAY = dayIndexOf({ year: 600, month: 5, day: 1 });
const CELL = { x: 2, y: -1 };
const AT = tollPlaceOf({ cell: CELL, pos: { x: 412.5, z: 380 } });

describe('mýto po místech hlídek (VillageToll.places)', () => {
  it('místo hlídky = mapa a bod, kde hlouček stál', () => {
    expect(AT).toEqual({ cell: { x: 2, y: -1 }, x: 412.5, z: 380 });
  });

  it('zaplacené i otočené mýto se přičte místu; další hlídka na témž místě do stejného souhrnu', () => {
    const s = marketVillage();
    const other = tollPlaceOf({ cell: CELL, pos: { x: 100, z: 380 } });
    tollPaid(s, DAY, 3, AT);
    tollPaid(s, DAY + 1, 4, AT);
    caravanTurned(s, DAY + 2, 9, AT);
    tollPaid(s, DAY + 3, 2, other);
    const { year } = dateOfDayIndex(DAY);
    expect(s.toll).toEqual({
      year,
      coins: 9,
      paid: 3,
      turned: 1,
      places: [
        { ...AT, coins: 7, paid: 2, turned: 1 },
        { ...other, coins: 2, paid: 1, turned: 0 },
      ],
    });
  });

  it('zápis bez místa (starší schránka) jde jen do mýta vsi; nový rok začne bez míst', () => {
    const s = marketVillage();
    tollPaid(s, DAY, 3);
    expect(s.toll?.places).toBeUndefined();
    tollPaid(s, DAY + 1, 1, AT);
    const nextYear = dayIndexOf({ year: 601, month: 1, day: 1 });
    caravanTurned(s, nextYear, 5);
    expect(s.toll).toEqual({ year: 601, coins: 0, paid: 0, turned: 1 });
  });
});
