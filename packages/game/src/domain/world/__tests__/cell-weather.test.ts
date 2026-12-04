import { describe, expect, it } from 'vitest';
import { cellLandscapeSeed, cellWeatherSeed } from '..';

// Seed počasí mapy bez sídla (plán mostů – Rozhodnutí plánu 9): čistá funkce seedu světa a políčka.

describe('cellWeatherSeed', () => {
  it('stejné políčko a seed světa dají stejný seed', () => {
    expect(cellWeatherSeed(20270101, { x: 3, y: -7 })).toBe(
      cellWeatherSeed(20270101, { x: 3, y: -7 }),
    );
  });

  it('sousední políčka mají různý seed', () => {
    const seeds = new Set<number>();
    for (let x = -2; x <= 2; x++) {
      for (let y = -2; y <= 2; y++) seeds.add(cellWeatherSeed(20270101, { x, y }));
    }
    expect(seeds.size).toBe(25);
  });

  it('jiný seed světa dá jiný seed a seed počasí není seed krajiny', () => {
    const cell = { x: 4, y: 9 };
    expect(cellWeatherSeed(1, cell)).not.toBe(cellWeatherSeed(2, cell));
    expect(cellWeatherSeed(1, cell)).not.toBe(cellLandscapeSeed(1, cell));
  });
});
