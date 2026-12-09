import { describe, expect, it } from 'vitest';
import { createRandom } from '../../../landscape/random';
import type { MapSide, SkeletonRiverPort, SkeletonSlice } from '../../../landscape/skeleton/types';
import { skeletonKey } from '../../../landscape/skeleton/types';
import {
  createSkeletonCache,
  isDry,
  mountainSides,
  riverPortAt,
  seatSlot,
  sideTowards,
  skeletonSlice,
  worldMask,
} from '..';

const SEED = 7;
const OPPOSITE: Record<MapSide, MapSide> = { N: 'S', E: 'W', S: 'N', W: 'E' };

/** Výřezy okna `size` × `size` (x, y od 0) – od severu k jihu, se sdílenou mezipamětí. */
function windowSlices(seed: number, size: number): (SkeletonSlice | null)[][] {
  const cache = createSkeletonCache(seed);
  const rows: (SkeletonSlice | null)[][] = [];
  for (let y = size - 1; y >= 0; y--) {
    const row: (SkeletonSlice | null)[] = [];
    for (let x = 0; x < size; x++) row.push(skeletonSlice(seed, { x, y }, cache));
    rows[y] = row;
  }
  return rows;
}

function portOn(slice: SkeletonSlice | null, side: MapSide): SkeletonRiverPort | undefined {
  return slice?.rivers.find((p) => p.side === side);
}

describe('skeletonSlice – řeky', () => {
  const size = 64;
  const slices = windowSlices(SEED, size);
  const sliceAt = (x: number, y: number) => slices[y]?.[x] ?? null;

  it('na společné hraně výtok jedné mapy = vtok druhé (protější strana, stejné at a šířka)', () => {
    let edges = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
        ] as const) {
          if (x + dx >= size || y + dy >= size) continue;
          const a = { x, y };
          const b = { x: x + dx, y: y + dy };
          const side = sideTowards(a, b);
          const fromA = portOn(sliceAt(a.x, a.y), side);
          const fromB = portOn(sliceAt(b.x, b.y), OPPOSITE[side]);
          expect(fromA === undefined).toBe(fromB === undefined);
          if (fromA === undefined || fromB === undefined) continue;
          edges++;
          expect(fromA.flow).not.toBe(fromB.flow);
          expect(fromA.at).toBe(fromB.at);
          expect(fromA.widthM).toBe(fromB.widthM);
          expect(fromA.at).toBe(riverPortAt(SEED, b, a));
        }
      }
    }
    expect(edges).toBeGreaterThan(100);
  });

  it('bod řeky vždy 24–103, porty seřazené N, E, S, W', () => {
    const order: MapSide[] = ['N', 'E', 'S', 'W'];
    for (const row of slices) {
      for (const slice of row) {
        if (slice === null || slice.rivers.length === 0) continue;
        expect(slice.world).toBe(1);
        expect(slice.rivers.length).toBeGreaterThan(0);
        for (const port of slice.rivers) {
          expect(port.at).toBeGreaterThanOrEqual(24);
          expect(port.at).toBeLessThanOrEqual(103);
        }
        const sides = slice.rivers.map((p) => order.indexOf(p.side));
        expect(sides).toEqual([...sides].sort((p, q) => p - q));
      }
    }
  });

  it('výtok nejvýš jeden, vtoků nejvýš tři, výtok aspoň tak široký jako každý vtok', () => {
    for (const row of slices) {
      for (const slice of row) {
        if (slice === null || slice.rivers.length === 0) continue;
        const outs = slice.rivers.filter((p) => p.flow === 'out');
        const ins = slice.rivers.filter((p) => p.flow === 'in');
        expect(outs.length).toBe(1);
        expect(ins.length).toBeLessThanOrEqual(3);
        for (const inflow of ins) {
          expect(outs[0]?.widthM).toBeGreaterThanOrEqual(inflow.widthM);
        }
      }
    }
  });

  it('výřez sám = výřez po 4000 jiných dotazech v náhodném pořadí se sdílenou mezipamětí', () => {
    const probes = [
      { x: 0, y: 0 },
      { x: 17, y: -40 },
      { x: -300, y: 250 },
    ];
    // políčka s řekou z okna – aby test hlídal i neprázdné výřezy
    for (let y = 0; y < size && probes.length < 13; y += 7) {
      for (let x = 0; x < size && probes.length < 13; x++) {
        if (sliceAt(x, y) !== null) probes.push({ x, y });
      }
    }
    const random = createRandom(11);
    const shared = createSkeletonCache(SEED);
    for (let i = 0; i < 4000; i++) {
      const cell = {
        x: Math.floor(random.next() * 400) - 200,
        y: Math.floor(random.next() * 400) - 200,
      };
      skeletonSlice(SEED, cell, shared);
    }
    for (const probe of probes) {
      const alone = skeletonSlice(SEED, probe, createSkeletonCache(SEED));
      expect(skeletonSlice(SEED, probe, shared)).toEqual(alone);
      expect(skeletonSlice(SEED, probe)).toEqual(alone);
    }
    expect(probes.length).toBe(13);
  });

  it('mezipaměť jiného seedu světa odmítne', () => {
    expect(() => skeletonSlice(8, { x: 0, y: 0 }, createSkeletonCache(7))).toThrow(RangeError);
  });

  it('skeletonKey – suchá mapa prázdná, stejný výřez stejný klíč i v jiném pořadí bodů', () => {
    expect(skeletonKey(null)).toBe('');
    const slice: SkeletonSlice = {
      world: 1,
      rivers: [
        { side: 'N', at: 40, widthM: 25, flow: 'in' },
        { side: 'S', at: 80, widthM: 30, flow: 'out' },
      ],
      trails: [],
    };
    const reversed: SkeletonSlice = { ...slice, rivers: [...slice.rivers].reverse() };
    expect(skeletonKey(reversed)).toBe(skeletonKey(slice));
    expect(skeletonKey(slice)).toBe('w1;rN40:25<,S80:30>;t');
  });
});

describe('skeletonSlice – řeky nad maskou světa', () => {
  it('sousedé v D mají na společné hraně stejný bod řeky – i vtok z jihu a výtok na sever', () => {
    const mask = worldMask(1);
    const cache = createSkeletonCache(1);
    const inD = (c: { x: number; y: number }): boolean => mask.inside(c) || mask.mountain(c);
    const { minX, maxX, minY, maxY } = mask.outer;
    let edges = 0;
    let north = 0;
    const fails: string[] = [];
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const a = { x, y };
        if (!inD(a)) continue;
        for (const b of [
          { x: x + 1, y },
          { x, y: y + 1 },
        ]) {
          if (!inD(b)) continue;
          const side = sideTowards(a, b);
          const fromA = portOn(skeletonSlice(1, a, cache), side);
          const fromB = portOn(skeletonSlice(1, b, cache), OPPOSITE[side]);
          if (fromA === undefined && fromB === undefined) continue;
          if (
            fromA === undefined ||
            fromB === undefined ||
            fromA.flow === fromB.flow ||
            fromA.at !== fromB.at ||
            fromA.widthM !== fromB.widthM
          ) {
            fails.push(`${x},${y} ${side}`);
            continue;
          }
          edges++;
          if (side === 'N' && fromA.flow === 'out') north++;
        }
      }
    }
    expect(fails.slice(0, 5)).toEqual([]);
    expect(edges).toBeGreaterThan(1000);
    // řeka tekoucí na sever – dřív (odtok jen na J, V, Z) neexistovala
    expect(north).toBeGreaterThan(50);
  });
});

describe('skeletonSlice – strany k horám (world-skeleton.md – Hranice po horách)', () => {
  const seed = 1;
  const mask = worldMask(seed);
  const cache = createSkeletonCache(seed);
  /** Políčka obdélníku masky (vnitřek, hory i venku). */
  function* outerCells(): Generator<{ x: number; y: number }> {
    const { minX, maxX, minY, maxY } = mask.outer;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) yield { x, y };
  }

  it('suchá mapa u hor má výřez s mountains a prázdnými řekami i stezkami; isDry = true, seatSlot = dry', () => {
    let dry = 0;
    for (const cell of outerCells()) {
      const sides = mountainSides(seed, cell);
      if (sides.length === 0) continue;
      const slice = skeletonSlice(seed, cell, cache);
      expect(slice).not.toBeNull();
      expect(slice!.mountains).toEqual(sides);
      if (slice!.rivers.length > 0 || slice!.trails.length > 0) continue;
      dry++;
      expect(slice).toEqual({ world: 1, rivers: [], trails: [], mountains: sides });
      expect(isDry(slice)).toBe(true);
      expect(seatSlot(slice)).toBe('dry');
      expect(skeletonKey(slice)).toBe(`w1;r;t;m${sides.join('')}`);
    }
    expect(dry).toBeGreaterThan(200);
  });

  it('mapa uvnitř bez hor v sousedství výřez bez položky mountains (skeletonKey jako dřív)', () => {
    let inner = 0;
    for (const cell of outerCells()) {
      if (mountainSides(seed, cell).length > 0) continue;
      const slice = skeletonSlice(seed, cell, cache);
      // hory a venku: mapa bez stran k horám (nikdo ji nedostane) – jen řeky průlomu
      if (slice === null) continue;
      if (mask.inside(cell)) inner++;
      expect('mountains' in slice).toBe(false);
      expect(skeletonKey(slice)).not.toContain(';m');
    }
    expect(inner).toBeGreaterThan(1000);
  });
});

describe('hustota řek', () => {
  it('uvnitř světa teče řeka 10–12 % map (seedy 1–3)', () => {
    for (const seed of [1, 2, 3]) {
      const mask = worldMask(seed);
      const cache = createSkeletonCache(seed);
      let inside = 0;
      let withRiver = 0;
      for (let y = mask.bounds.minY; y <= mask.bounds.maxY; y++) {
        for (let x = mask.bounds.minX; x <= mask.bounds.maxX; x++) {
          if (!mask.inside({ x, y })) continue;
          inside++;
          const slice = skeletonSlice(seed, { x, y }, cache);
          if (slice !== null && slice.rivers.length > 0) withRiver++;
        }
      }
      expect(withRiver / inside).toBeGreaterThanOrEqual(0.1);
      expect(withRiver / inside).toBeLessThanOrEqual(0.12);
    }
  });
});
