import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../calendar';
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

// Sníh i cestou zpět (travel.md – Pravidla 1, sníh; Martin 7. 12. 2026: sníh zpomalí všechny cesty
// mezi vsemi): mapa, na kterou cesta zpět vstoupí v zimě, se jde ÷ `TRAVEL.snowPace` – ušlý kus
// mapy, na kterou tam vstoupila bez sněhu, zpět v zimě déle, a naopak.
describe('turnLegMaps – sníh cestou zpět', () => {
  it('tam v listopadu bez sněhu, zpět v prosinci sněhem – každá mapa ÷ 0,75', () => {
    const dec1 = dayIndexOf({ year: 500, month: 12, day: 1 }) * 1000;
    const there: TravelLegMap[] = [
      { cell: { x: 0, y: 0 }, enter: dec1 - 3000, exit: dec1 - 1500 },
      { cell: { x: 1, y: 0 }, enter: dec1 - 1500, exit: dec1 + 1000 },
    ];
    const { back } = turnLegMaps(there, dec1);
    expect(back.map((m) => [m.enter - dec1, m.exit - dec1])).toEqual([
      [0, 2000],
      [2000, 4000],
    ]);
  });

  it('tam v únoru sněhem, zpět v březnu bez sněhu – každá mapa × 0,75', () => {
    const mar1 = dayIndexOf({ year: 501, month: 3, day: 1 }) * 1000;
    const there: TravelLegMap[] = [
      { cell: { x: 0, y: 0 }, enter: mar1 - 3000, exit: mar1 - 1500 },
      { cell: { x: 1, y: 0 }, enter: mar1 - 1500, exit: mar1 + 1000 },
    ];
    const { back } = turnLegMaps(there, mar1);
    expect(back.map((m) => [m.enter - mar1, m.exit - mar1])).toEqual([
      [0, 1125],
      [1125, 2250],
    ]);
  });
});
