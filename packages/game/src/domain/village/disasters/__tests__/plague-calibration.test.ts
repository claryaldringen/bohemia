import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import type { Dwelling, Person, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { catchPlague, plagueDay, plagueHostDwelling } from '../plague';

// Kalibrace moru (disasters.md – Mor, Cíl tvrdosti; Martin 4. 12. 2026 – Otázka 3: „ok“; plán
// 2026-12-04-plagues.md – Rozhodnutí plánu, bod 8): ves se 45 lidmi (9 domácností po 5) – domy
// u sebe (mřížka po 15 m) ≈ 15 mrtvých, rozptýlené dvorce (mřížka po 60 m) ≈ 5; průměr přes 200
// seedů, knoflík je jen `farChance`.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });

const FOUNDED = at(500, 1, 1);
const DAY = at(560, 6, 1);
const SEEDS = 200;

/** Ves po hájení: 9 obydlí v mřížce 3 × 3 po `spacingM`, v každém muž, žena a tři děti. */
function village(spacingM: number): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 1, day: FOUNDED, dwellingPosition: { x: -900, z: 0, rotation: 0 } }),
  );
  const born = (years: number): number => DAY - Math.round(years * 365.25) - 10;
  s.dwellings = Array.from({ length: 9 }, (_, i): Dwelling => ({
    id: 101 + i,
    type: 'polozemnice',
    builtDay: FOUNDED,
    condition: 1,
    position: { x: (i % 3) * spacingM, z: Math.floor(i / 3) * spacingM, rotation: 0 },
  }));
  s.people = s.dwellings.flatMap((d, i): Person[] =>
    [30, 28, 12, 8, 3].map((age, k) => ({
      id: 1000 + 10 * i + k,
      bornDay: born(age),
      dwellingId: d.id,
      sex: k % 2 === 0 ? 'male' : 'female',
    })),
  );
  s.nextId = 2000;
  s.chronicle = [];
  return s;
}

/** Průměr mrtvých moru přes `SEEDS` seedů – nákaza v hostitelské domácnosti tržního dne. */
function meanDeaths(spacingM: number): number {
  const base = village(spacingM);
  expect(base.people).toHaveLength(45);
  let dead = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const s = structuredClone(base);
    s.seed = seed;
    catchPlague(s, DAY, [plagueHostDwelling(s, DAY)!], 'caravan');
    for (let d = DAY; s.plague && d < DAY + 365; d++) plagueDay(s, d);
    expect(s.plague).toBeUndefined();
    dead += 45 - s.people.length;
  }
  return dead / SEEDS;
}

describe('kalibrace moru – ves se 45 lidmi', () => {
  it('domy u sebe ≈ 15 mrtvých, rozptýlené dvorce ≈ 5', () => {
    const close = meanDeaths(15);
    const scattered = meanDeaths(60);
    expect(close).toBeGreaterThan(13);
    expect(close).toBeLessThan(17);
    expect(scattered).toBeGreaterThan(3);
    expect(scattered).toBeLessThan(7);
  });
});
