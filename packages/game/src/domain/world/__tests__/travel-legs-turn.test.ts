import { describe, expect, it } from 'vitest';
import { turnLegMaps, type TravelLegMap } from '../travel-legs';

// Noha výpravy otočené domů (trade.md – Jak je postavené, Návrat výpravy – tlačítko Domů): tam končí
// v čase otočení, zpět je zrcadlo – stejnou cestou, každá mapa stejně dlouho.

const THERE: TravelLegMap[] = [
  { cell: { x: 0, y: 0 }, enter: 1000, exit: 2300 },
  { cell: { x: 1, y: 0 }, enter: 2600, exit: 4900, waitFrom: 2300, detour: true },
  { cell: { x: 2, y: 0 }, enter: 4900, exit: 6200 },
];

describe('turnLegMaps', () => {
  it('otočení uprostřed druhé mapy – tam zkrácená, zpět zrcadlo končící v 2 × otočení − začátek', () => {
    const { there, back } = turnLegMaps(THERE, 3000);
    expect(there).toEqual([
      { cell: { x: 0, y: 0 }, enter: 1000, exit: 2300 },
      { cell: { x: 1, y: 0 }, enter: 2600, exit: 3000, waitFrom: 2300, detour: true },
    ]);
    expect(back).toEqual([
      { cell: { x: 1, y: 0 }, enter: 3000, exit: 3700, detour: true },
      { cell: { x: 0, y: 0 }, enter: 3700, exit: 5000 },
    ]);
  });

  it('otočení při čekání na kraji mapy – čeká jen do otočení', () => {
    const { there, back } = turnLegMaps(THERE, 2500);
    expect(there.at(-1)).toEqual({
      cell: { x: 1, y: 0 },
      enter: 2500,
      exit: 2500,
      waitFrom: 2300,
      detour: true,
    });
    expect(back.map((m) => [m.enter, m.exit])).toEqual([
      [2500, 2700],
      [2700, 4000],
    ]);
  });

  it('noha, která ještě nezačala, nemá tam ani zpět; po konci nohy zrcadlo celé cesty', () => {
    expect(turnLegMaps(THERE, 1000)).toEqual({ there: [], back: [] });
    const late = turnLegMaps(THERE, 7000);
    expect(late.there).toEqual(THERE);
    expect(late.back.at(-1)).toEqual({ cell: { x: 0, y: 0 }, enter: 11700, exit: 13000 });
  });
});
