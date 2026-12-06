import { describe, expect, it } from 'vitest';
import { FENCE_CLEARANCE } from '../../rules/rules-roads';
import { fenceDistance, fenceOutline } from '../entrances';
import { villageFences } from '../fences';
import { cellX, cellZ, villageGrid } from '../network-grid';
import { computePathNetwork, type PathVillage } from '../network';
import { house, part, pathTestTerrain } from '../../__tests__/paths-fixtures';
import type { Building } from '../network-grid';

// Odstup od plotu (paths.md – Odstup od plotu): mřížka chodců.

const terrain = pathTestTerrain();

function village(extra: Partial<PathVillage> = {}): PathVillage {
  return {
    dwellings: [house(1, 0, 0)],
    fields: [],
    labor: { day: 4000, month: 6, people: { children: 4, adults: 8, elders: 2 }, shares: [] },
    ...extra,
  };
}

const cellAt = (g: ReturnType<typeof villageGrid>, x: number, z: number): number =>
  Math.round((z - g.originZ) / g.cellM) * g.width + Math.round((x - g.originX) / g.cellM);

describe('odstup od plotu', () => {
  it('plot čtverce: rovné úseky, oblouk rohu a vnitřek', () => {
    const fence = fenceOutline([{ cell: { x: 0, y: 0 }, x: 0, z: 0, size: 15 }], 1.5)!;
    // plot 1,5 m uvnitř čtverce: strana x = 6
    expect(fenceDistance(fence, 10, 0)).toBeCloseTo(4, 6);
    expect(fenceDistance(fence, 0, 0)).toBeCloseTo(6, 6);
    // roh – oblouk o poloměru 1,25 se středem (4,75; 4,75)
    expect(fenceDistance(fence, 7.5, 7.5)).toBeCloseTo(Math.hypot(2.75, 2.75) - 1.25, 6);
    expect(
      fenceDistance(fence, 6 - 1.25 + 1.25 * Math.SQRT1_2, 4.75 + 1.25 * Math.SQRT1_2),
    ).toBeCloseTo(0, 6);
    expect(fence.inside(0, 0)).toBe(true);
    expect(fence.inside(5.9, 0)).toBe(true);
    expect(fence.inside(6.1, 0)).toBe(false);
  });

  it('mřížka chodců: pruh u plotu neprůchodný, řada na hranici čtverců dražší, dál beze změny', () => {
    const pens = [{ ...part(0, 37.5), id: 4, built: true, stocked: false }];
    const open = villageGrid({ village: village(), terrain }, []);
    const grid = villageGrid({ village: village({ pens }), terrain }, []);
    const gate = villageFences(village({ pens }), false)[0]!.gate!;
    // řada na hranici čtverce (1,5 m od plotu) daleko od branky – dražší o `nearCost`
    for (const [x, z] of [
      [-7.5, 37.5],
      [7.5, 37.5],
      [0, 45],
      [0, 30],
    ] as const) {
      if (Math.hypot(x - gate.x, z - gate.z) < 5) continue;
      const c = cellAt(grid, x, z);
      expect(grid.base[c]! / open.base[c]!).toBeCloseTo(FENCE_CLEARANCE.nearCost, 5);
    }
    // o řadu dál beze změny
    const far = cellAt(grid, 11.25, 37.5);
    expect(grid.base[far]).toBe(open.base[far]);
  });

  it('natočená ohrada: střed buňky uvnitř plotu nebo do `axisM` od něj je neprůchodný (kromě branky)', () => {
    const pens = [{ ...part(0, 37.5), rotation: Math.PI / 12, id: 4, built: true }];
    const v = village({ pens });
    const grid = villageGrid({ village: v, terrain }, []);
    const { outline, gate } = villageFences(v, false)[0]!;
    let checked = 0;
    for (let c = 0; c < grid.width * grid.height; c++) {
      const x = cellX(grid, c);
      const z = cellZ(grid, c);
      if (Math.abs(x) > 15 || Math.abs(z - 37.5) > 15) continue;
      if (gate && Math.hypot(x - gate.x, z - gate.z) < 4) continue;
      if (outline.inside(x, z) || fenceDistance(outline, x, z) < FENCE_CLEARANCE.axisM) {
        expect(grid.base[c]).toBe(Infinity);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('ulička mezi dvěma ohradami zůstává průchodná (jen dražší)', () => {
    const pens = [
      { ...part(-7.5, 37.5), id: 4, built: true, stocked: false },
      { ...part(7.5, 37.5), id: 5, built: true, stocked: false },
    ];
    const grid = villageGrid({ village: village({ pens }), terrain }, []);
    for (const z of [33.75, 37.5, 41.25])
      expect(Number.isFinite(grid.base[cellAt(grid, 0, z)]!)).toBe(true);
  });

  it('trasa sítě vede nejvýš řadou na hranici čtverců – žádná buňka do `axisM` od plotu mimo branku', () => {
    const cemetery = { id: 7, squares: [part(-7.5, -37.5), part(7.5, -37.5)], built: true };
    const v = village({ cemeteries: [cemetery] });
    const network = computePathNetwork({ village: v, terrain, keepRoutes: true });
    const [{ outline, gate }] = villageFences(v, false) as [
      ReturnType<typeof villageFences>[number],
    ];
    const near = network.lines
      .flatMap((l) => l.points)
      .filter((p) => !gate || Math.hypot(p.x - gate.x, p.z - gate.z) > 4)
      .filter((p) => outline.inside(p.x, p.z));
    expect(near).toEqual([]);
  });

  it('úzký průchod mezi plotem a stavbou zůstane průchodný (pruh ho nezavře)', () => {
    // plot pozemku ohrady končí na x = 6,7; stavba od x = 10,5 – jediná řada buněk (x = 7,5)
    const pens = [{ ...part(0.7, 37.5), id: 4, built: true, stocked: false }];
    const wall: Building = {
      position: { x: 15.5, z: 37.5, rotation: 0 },
      box: { minX: -5, maxX: 5, minZ: -20, maxZ: 20 },
    };
    const gap = villageGrid({ village: village({ pens }), terrain }, [wall]);
    const open = villageGrid({ village: village({ pens }), terrain }, []);
    for (const z of [33.75, 37.5, 41.25]) {
      const c = cellAt(gap, 7.5, z);
      expect(Number.isFinite(gap.base[c]!)).toBe(true);
      expect(gap.base[c]).toBeGreaterThan(1);
      // na volném prostranství se tatáž buňka (0,8 m od plotu, soused dál) zablokuje
      expect(open.base[cellAt(open, 7.5, z)]).toBe(Infinity);
    }
  });

  it('buňky branky plotu A blíž než 1 m od plotu B zůstanou průchodné', () => {
    const a = { ...part(0, 37.5), id: 4, built: true, stocked: false };
    const gate = villageFences(village({ pens: [a] }), false)[0]!.gate!;
    // druhá ohrada těsně za brankou: její plot 0,7 m od středu buňky 1,5 m před brankou
    const cx = gate.x + gate.outX * 1.5;
    const cz = gate.z + gate.outZ * 1.5;
    const b = {
      ...part(cx + gate.outX * 6.7, cz + gate.outZ * 6.7),
      id: 5,
      built: true,
      stocked: false,
    };
    const v = village({ pens: [a, b] });
    const fences = villageFences(v, false);
    const grid = villageGrid({ village: v, terrain }, []);
    const cell = cellAt(grid, cx, cz);
    const d = Math.min(...fences.map((f) => fenceDistance(f.outline, cx, cz)));
    expect(d).toBeLessThan(FENCE_CLEARANCE.axisM);
    expect(Number.isFinite(grid.base[cell]!)).toBe(true);
  });

  it('výsledek nezávisí na pořadí plotů', () => {
    const pens = [
      { ...part(0, 37.5), id: 4, built: true, stocked: false },
      { ...part(3, 60), id: 5, built: true, stocked: false },
    ];
    const one = villageGrid({ village: village({ pens }), terrain }, []);
    const two = villageGrid({ village: village({ pens: [...pens].reverse() }), terrain }, []);
    expect(Array.from(two.base)).toEqual(Array.from(one.base));
  });

  it('vnitřní roh plotu je oblouk o poloměru 0,5 m', () => {
    const fence = fenceOutline(
      [
        { cell: { x: 0, y: 0 }, x: 0, z: 0, size: 15 },
        { cell: { x: 1, y: 0 }, x: 15, z: 0, size: 15 },
        { cell: { x: 0, y: 1 }, x: 0, z: 15, size: 15 },
      ],
      1.5,
    )!;
    // roh L: svislý plot x = 6 a vodorovný z = 6 se potkají v (6; 6), oblouk má střed (6,5; 6,5)
    expect(fenceDistance(fence, 6.5, 6.5)).toBeCloseTo(0.5, 6);
    expect(fenceDistance(fence, 6.2, 6.2)).toBeCloseTo(0.5 - Math.hypot(0.3, 0.3), 6);
    expect(fenceDistance(fence, 7.5, 7.5)).toBeCloseTo(1.5, 6);
    expect(fence.inside(6.5, 6.5)).toBe(false);
    expect(fence.inside(5, 5)).toBe(true);
  });

  it('ploty rozestavěných obydlí se neberou', () => {
    const plot = { cell: { x: 9, y: 9 }, x: -7.5, z: -7.5, size: 15 };
    const v = village({ dwellings: [house(1, 0, 0, 0, { built: false, plot })] });
    expect(villageFences(v, true)).toEqual([]);
    const done = village({ dwellings: [house(1, 0, 0, 0, { plot })] });
    expect(villageFences(done, true)).toHaveLength(1);
  });
});
