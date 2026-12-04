import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { deriveSeed } from '../../../landscape/random';
import { WORLD_BORDER } from '../../../world/rules-world';
import type { GridCell } from '../../people/world-grid';
import { CATTLE_PLAGUE, LOCUSTS, PLAGUE } from '../../rules/rules-contagion';
import type { CattlePlagueWave } from '../../types/types-contagion';
import {
  cattlePlagueAt,
  cattlePlagueNear,
  cattlePlagueWaves,
  cattleWaveWindow,
  isPlagueCaravan,
  locustLanding,
  locustSwarm,
  plagueWaveYear,
} from '../contagion-waves';

// Vlny nákaz přes svět (disasters.md – Nákazy a sarančata; plán 2026-12-04-plagues.md – Úloha 1,
// Rozhodnutí plánu, body 3, 4 a 13). Svět běží 1000 let (500–1499), proto „10⁴ let“ = víc seedů
// nákaz po 1000 letech.

const R = WORLD_BORDER.radiusMaps;
const FIRST_YEAR = 500;
const LAST_YEAR = 1499;
const seeds = (count: number, label: string): number[] =>
  Array.from({ length: count }, (_, i) => deriveSeed(1, `${label}:${i}`));

function isqrt(n: number): number {
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

/** Políček uvnitř hranice. */
const WORLD_CELLS = (() => {
  let n = 0;
  for (let x = -R; x <= R; x++) n += 2 * isqrt(R * R - x * x) + 1;
  return n;
})();

/** Kolik políček uvnitř hranice vlna zamoří – po sloupcích (průnik kruhu vlny a světa). */
function coveredCells(wave: CattlePlagueWave): number {
  const { entry, radius } = wave;
  let count = 0;
  for (let x = Math.max(-R, entry.x - radius); x <= Math.min(R, entry.x + radius); x++) {
    const world = isqrt(R * R - x * x);
    const reach = isqrt(radius * radius - (x - entry.x) * (x - entry.x));
    const lo = Math.max(-world, entry.y - reach);
    const hi = Math.min(world, entry.y + reach);
    if (hi >= lo) count += hi - lo + 1;
  }
  return count;
}

/** Střed, polovina a okraj ve 4 směrech. */
const SAMPLE_CELLS: GridCell[] = [
  { x: 0, y: 0 },
  { x: R / 2, y: 0 },
  { x: -R / 2, y: 0 },
  { x: 0, y: R / 2 },
  { x: 0, y: -R / 2 },
  { x: R, y: 0 },
  { x: -R, y: 0 },
  { x: 0, y: R },
  { x: 0, y: -R },
];

const allWaves = (seed: number): CattlePlagueWave[] => {
  const out: CattlePlagueWave[] = [];
  for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) out.push(...cattlePlagueWaves(seed, year));
  return out;
};

describe('dobytčí mor – četnost', () => {
  const cattleSeeds = seeds(40, 'cattle');
  const years = cattleSeeds.length * (LAST_YEAR - FIRST_YEAR + 1);
  const waves = cattleSeeds.flatMap(allWaves);

  it('průměr přes všechna políčka uvnitř hranice 1 : 40 let ± 10 %', () => {
    const cells = waves.reduce((sum, wave) => sum + coveredCells(wave), 0);
    const mapYears = (years * WORLD_CELLS) / cells;
    expect(mapYears).toBeGreaterThan(CATTLE_PLAGUE.mapYears * 0.9);
    expect(mapYears).toBeLessThan(CATTLE_PLAGUE.mapYears * 1.1);
  });

  it('každé vzorové políčko (střed, polovina, okraj) mezi 1 : 27 a 1 : 60 let', () => {
    for (const cell of SAMPLE_CELLS) {
      const hits = waves.filter((wave) => cattleWaveWindow(wave, cell) !== null).length;
      const mapYears = years / hits;
      expect(mapYears, `${cell.x},${cell.y}`).toBeGreaterThan(27);
      expect(mapYears, `${cell.x},${cell.y}`).toBeLessThan(60);
    }
  });

  it('jsou vlny místní i přes celý svět; vstup leží u hranice', () => {
    expect(waves.some((wave) => wave.radius < 40)).toBe(true);
    expect(waves.some((wave) => wave.radius >= 2 * R)).toBe(true);
    for (const wave of waves) {
      const d2 = wave.entry.x ** 2 + wave.entry.y ** 2;
      expect(d2).toBeLessThanOrEqual(R * R);
      expect(d2).toBeGreaterThan((R - 2) ** 2);
    }
  });
});

describe('dobytčí mor – vlna přes mapy', () => {
  const seed = seeds(1, 'walk')[0]!;
  const waves = allWaves(seed);
  const wave = waves.find((w) => w.radius >= 30 && w.radius < 150)!;
  /** Krok od vstupu ke středu podél delší osy. */
  const toCenter: GridCell =
    Math.abs(wave.entry.x) >= Math.abs(wave.entry.y)
      ? { x: -Math.sign(wave.entry.x), y: 0 }
      : { x: 0, y: -Math.sign(wave.entry.y) };
  const along = (k: number): GridCell => ({
    x: wave.entry.x + k * toCenter.x,
    y: wave.entry.y + k * toCenter.y,
  });

  it('jde mapu za den – sousední políčka po sobě o 1 den, zamoření 60 dní', () => {
    for (let k = 0; k <= wave.radius; k++) {
      const window = cattleWaveWindow(wave, along(k))!;
      expect(window.from).toBe(wave.start + k);
      expect(window.until - window.from).toBe(CATTLE_PLAGUE.infestedDays);
    }
    expect(cattleWaveWindow(wave, along(wave.radius + 1))).toBeNull();
    // Sousedé vodorovně i svisle kdekoli ve vlně – nejvýš den rozdílu.
    for (let dx = -wave.radius; dx <= wave.radius; dx += 7) {
      for (let dy = -wave.radius; dy <= wave.radius; dy += 7) {
        const cell = { x: wave.entry.x + dx, y: wave.entry.y + dy };
        const here = cattleWaveWindow(wave, cell);
        if (!here) continue;
        for (const next of [
          { x: cell.x + 1, y: cell.y },
          { x: cell.x, y: cell.y + 1 },
        ]) {
          const there = cattleWaveWindow(wave, next);
          if (there) expect(Math.abs(there.from - here.from)).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('cattlePlagueAt – zamořeno od příchodu do konce, jinak null', () => {
    const cell = along(10);
    const window = cattleWaveWindow(wave, cell)!;
    expect(cattlePlagueAt(seed, cell, window.from)).toEqual(window);
    expect(cattlePlagueAt(seed, cell, window.until - 1)).toEqual(window);
    expect(cattlePlagueAt(seed, cell, window.from - 1)).toBeNull();
    expect(cattlePlagueAt(seed, cell, window.until)).toBeNull();
  });

  it('cattlePlagueNear – den před příchodem; okraj vlny jen podle sousední mapy', () => {
    const cell = along(10);
    const window = cattleWaveWindow(wave, cell)!;
    const warned = { from: window.from - CATTLE_PLAGUE.warnDays, until: window.until };
    expect(cattlePlagueNear(seed, cell, window.from - 1)).toEqual(warned);
    expect(cattlePlagueAt(seed, cell, window.from - 1)).toBeNull();
    expect(cattlePlagueNear(seed, cell, window.from - 2)).toBeNull();
    expect(cattlePlagueNear(seed, cell, window.until - 1)).toEqual(warned);
    expect(cattlePlagueNear(seed, cell, window.until)).toBeNull();

    const outside = along(wave.radius + 1);
    const neighbour = cattleWaveWindow(wave, along(wave.radius))!;
    expect(cattlePlagueAt(seed, outside, neighbour.from)).toBeNull();
    expect(cattlePlagueNear(seed, outside, neighbour.from)).not.toBeNull();
  });

  it('políčko za hranicí nic nedostane', () => {
    const beyond = { x: R, y: 1 };
    const big: CattlePlagueWave = { start: 1000, entry: { x: R, y: 0 }, radius: 50 };
    expect(cattleWaveWindow(big, beyond)).toBeNull();
    for (
      let day = dayIndexOf({ year: 700, month: 1, day: 1 });
      day <= dayIndexOf({ year: LAST_YEAR, month: 12, day: 31 });
      day += 97
    ) {
      expect(cattlePlagueAt(seed, beyond, day)).toBeNull();
      expect(cattlePlagueNear(seed, beyond, day)).toBeNull();
    }
    for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) {
      expect(locustLanding(seed, beyond, year)).toBeNull();
    }
  });
});

describe('mor – vlny a karavany', () => {
  it('vlna moru do světa 1 : 100 let ± 10 %', () => {
    let waves = 0;
    let years = 0;
    for (const seed of seeds(1000, 'plague')) {
      for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) {
        years++;
        if (plagueWaveYear(seed, year)) waves++;
      }
    }
    expect(years / waves).toBeGreaterThan(90);
    expect(years / waves).toBeLessThan(110);
  });

  it('v roce vlny nese mor čtvrtina karavan (± 2 %), jindy žádná', () => {
    let caravans = 0;
    let sick = 0;
    for (const seed of seeds(30, 'caravan')) {
      for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) {
        const wave = plagueWaveYear(seed, year);
        for (let i = 0; i < (wave ? 100 : 3); i++) {
          const plague = isPlagueCaravan(seed, `caravan:${year}:${i}`, year);
          if (!wave) expect(plague).toBe(false);
          else {
            caravans++;
            if (plague) sick++;
          }
        }
      }
    }
    expect(sick / caravans).toBeGreaterThan(PLAGUE.caravanShare - 0.02);
    expect(sick / caravans).toBeLessThan(PLAGUE.caravanShare + 0.02);
  });
});

describe('sarančata – nálety', () => {
  const locustSeeds = seeds(1000, 'locusts');
  const swarms = locustSeeds.flatMap((seed) => {
    const out: { seed: number; year: number }[] = [];
    for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) {
      if (locustSwarm(seed, year)) out.push({ seed, year });
    }
    return out;
  });
  const years = locustSeeds.length * (LAST_YEAR - FIRST_YEAR + 1);

  it('do světa 1 : 50 let ± 10 %', () => {
    expect(years / swarms.length).toBeGreaterThan(45);
    expect(years / swarms.length).toBeLessThan(55);
  });

  it('na mapu 1 : 150 let ± 15 % – každé vzorové políčko', () => {
    for (const cell of SAMPLE_CELLS) {
      const landings = swarms.filter(({ seed, year }) => locustLanding(seed, cell, year) !== null);
      const mapYears = years / landings.length;
      expect(mapYears, `${cell.x},${cell.y}`).toBeGreaterThan(150 * 0.85);
      expect(mapYears, `${cell.x},${cell.y}`).toBeLessThan(150 * 1.15);
    }
  });

  it('přílet každé mapy v okně 15. 7. – 15. 9., čelo táhne 10 map za den', () => {
    const extremes: GridCell[] = [...SAMPLE_CELLS, { x: 70, y: 70 }, { x: -70, y: -70 }];
    let checked = 0;
    for (const { seed, year } of swarms.slice(0, 2000)) {
      const swarm = locustSwarm(seed, year)!;
      const from = dayIndexOf({ year, ...LOCUSTS.arrival.from });
      const to = dayIndexOf({ year, ...LOCUSTS.arrival.to });
      expect(swarm.start).toBeGreaterThanOrEqual(from);
      expect(swarm.start + (2 * R) / LOCUSTS.mapsPerDay).toBeLessThanOrEqual(to);
      for (const cell of extremes) {
        const day = locustLanding(seed, cell, year);
        if (day === null) continue;
        checked++;
        expect(day).toBeGreaterThanOrEqual(from);
        expect(day).toBeLessThanOrEqual(to);
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('roj ze strany hranice – mapa o 10 dál od strany sedne o den později', () => {
    const { seed, year } = swarms[0]!;
    const swarm = locustSwarm(seed, year)!;
    const step: GridCell = {
      N: { x: 0, y: -1 },
      S: { x: 0, y: 1 },
      E: { x: -1, y: 0 },
      W: { x: 1, y: 0 },
    }[swarm.side];
    const edge = { x: -step.x * R, y: -step.y * R };
    for (let k = 0; k <= 2 * R; k += 10) {
      const cell = { x: edge.x + k * step.x, y: edge.y + k * step.y };
      const day = locustLanding(seed, cell, year);
      if (day !== null) expect(day).toBe(swarm.start + k / LOCUSTS.mapsPerDay);
    }
  });
});

describe('determinismus', () => {
  it('stejný seed dá stejné vlny i po vyprázdnění paměti, jiný seed jiné', () => {
    const [seed, other] = seeds(2, 'same');
    const snapshot = (s: number): unknown =>
      JSON.parse(
        JSON.stringify({
          cattle: allWaves(s),
          locusts: Array.from({ length: 1000 }, (_, i) => locustSwarm(s, FIRST_YEAR + i)),
          plague: Array.from({ length: 1000 }, (_, i) => plagueWaveYear(s, FIRST_YEAR + i)),
        }),
      );
    const before = snapshot(seed!);
    // Víc než 4096 dalších klíčů – paměť vln se vyprázdní.
    for (const s of seeds(6, 'flush')) snapshot(s);
    expect(snapshot(seed!)).toEqual(before);
    expect(snapshot(other!)).not.toEqual(before);
  });
});
