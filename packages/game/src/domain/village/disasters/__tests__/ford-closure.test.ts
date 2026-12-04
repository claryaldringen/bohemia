import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { FLOOD } from '../../rules/rules-disasters';
import { floodWaterStands, fordsClosedOn, fordsOpenFrom } from '../ford-closure';
import { yearWeather } from '../weather';

// Zavřené brody za povodně (markets.md – Mýto a cesty karavan; plán mostů – Rozhodnutí plánu 9):
// brod je zavřený `FLOOD.standDays` dní od dne povodně kraje.

const SEED = 4242;

/** Roky 600–799 s povodní a bez ní. */
function years(): { flood: number[]; dry: number[] } {
  const flood: number[] = [];
  const dry: number[] = [];
  for (let year = 600; year < 800; year++) {
    (yearWeather(SEED, year).flood ? flood : dry).push(year);
  }
  return { flood, dry };
}

function floodStart(year: number): number {
  const flood = yearWeather(SEED, year).flood!;
  return dayIndexOf({ year, month: flood.month, day: flood.day });
}

describe('fordsClosedOn', () => {
  it('brod je zavřený přesně FLOOD.standDays dní od dne povodně', () => {
    const { flood } = years();
    expect(flood.length).toBeGreaterThan(50);
    for (const year of flood.slice(0, 20)) {
      const start = floodStart(year);
      expect(fordsClosedOn(SEED, start - 1)).toBe(false);
      for (let d = 0; d < FLOOD.standDays; d++) expect(fordsClosedOn(SEED, start + d)).toBe(true);
      expect(fordsClosedOn(SEED, start + FLOOD.standDays)).toBe(false);
    }
  });

  it('rok bez povodně má brody otevřené celý rok', () => {
    const { dry } = years();
    expect(dry.length).toBeGreaterThan(20);
    const year = dry[0]!;
    const first = dayIndexOf({ year, month: 1, day: 1 });
    for (let day = first; dateOfDayIndex(day).year === year; day++) {
      expect(fordsClosedOn(SEED, day)).toBe(false);
    }
  });

  it('za 200 let je zavřeno FLOOD.standDays dní na každou povodeň', () => {
    const { flood } = years();
    const from = dayIndexOf({ year: 600, month: 1, day: 1 });
    const to = dayIndexOf({ year: 800, month: 1, day: 1 });
    let closed = 0;
    for (let day = from; day < to; day++) if (fordsClosedOn(SEED, day)) closed++;
    expect(closed).toBe(flood.length * FLOOD.standDays);
  });

  it('mapa bez seedu počasí brod nezavře nikdy', () => {
    const start = floodStart(years().flood[0]!);
    expect(fordsClosedOn(null, start)).toBe(false);
    expect(fordsOpenFrom(null, start)).toBe(start);
  });
});

describe('floodWaterStands', () => {
  it('voda z konce roku stojí i v prvních dnech dalšího', () => {
    const floodOf = (year: number): { month: number; day: number } | null =>
      year === 600 ? { month: 12, day: 31 } : null;
    const start = dayIndexOf({ year: 600, month: 12, day: 31 });
    expect(floodWaterStands(floodOf, start - 1)).toBe(false);
    for (let d = 0; d < FLOOD.standDays; d++)
      expect(floodWaterStands(floodOf, start + d)).toBe(true);
    expect(dateOfDayIndex(start + FLOOD.standDays - 1).year).toBe(601);
    expect(floodWaterStands(floodOf, start + FLOOD.standDays)).toBe(false);
  });

  it('povodeň prvního dne světa', () => {
    const floodOf = (year: number): { month: number; day: number } | null =>
      year === 500 ? { month: 1, day: 1 } : null;
    expect(floodWaterStands(floodOf, 0)).toBe(true);
    expect(floodWaterStands(floodOf, FLOOD.standDays)).toBe(false);
  });
});

describe('fordsOpenFrom', () => {
  it('mimo povodeň vrátí týž den, za povodně první den po opadnutí vody', () => {
    const start = floodStart(years().flood[0]!);
    expect(fordsOpenFrom(SEED, start - 1)).toBe(start - 1);
    expect(fordsOpenFrom(SEED, start)).toBe(start + FLOOD.standDays);
    expect(fordsOpenFrom(SEED, start + FLOOD.standDays - 1)).toBe(start + FLOOD.standDays);
    expect(fordsOpenFrom(SEED, start + FLOOD.standDays)).toBe(start + FLOOD.standDays);
  });
});
