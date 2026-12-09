import { describe, expect, it } from 'vitest';
import {
  borderGates,
  caravanFlow,
  createSkeletonCache,
  insideWorld,
  riverCrossings,
  riverNameAt,
  riverNames,
  seatSlot,
  skeletonSlice,
  WORLD_BORDER,
} from '@bohemia/game';
import { worldMapDrawing } from '../world-map';

// Výkres kostry celého světa pro vývojovou mapu (plán 2026-12-04 – Úloha 11).

const SEED = 20270101;

describe('worldMapDrawing', () => {
  const drawing = worldMapDrawing(SEED);

  it('stejný seed vrátí týž objekt z mezipaměti', () => {
    expect(worldMapDrawing(SEED)).toBe(drawing);
    expect(drawing.radiusMaps).toBe(WORLD_BORDER.radiusMaps);
  });

  it('každá brána z borderGates je ve výkresu', () => {
    expect(drawing.gates).toEqual(borderGates(SEED).map((g) => ({ cell: g.cell, index: g.index })));
  });

  it('brody jsou políčka s řekou na stezce a leží uvnitř hranice', () => {
    expect(drawing.fords.length).toBeGreaterThan(0);
    const cache = createSkeletonCache(SEED);
    for (const f of drawing.fords) {
      expect(insideWorld(SEED, f)).toBe(true);
      const slice = skeletonSlice(SEED, f, cache);
      expect(slice === null ? 0 : riverCrossings(slice)).toBeGreaterThanOrEqual(1);
    }
    // každý brod typu seatSlot ford (dvě stezky a řeka) na stezce je mezi nimi
    const keys = new Set(drawing.fords.map((f) => `${f.x},${f.y}`));
    const typed = drawing.fords.filter((f) => seatSlot(skeletonSlice(SEED, f, cache)) === 'ford');
    expect(typed.length).toBeGreaterThan(0);
    for (const f of typed) expect(keys.has(`${f.x},${f.y}`)).toBe(true);
  });

  it('brod na políčku je jen jednou, i když přes něj vedou dvě stezky', () => {
    const keys = drawing.fords.map((f) => `${f.x},${f.y}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('stezky leží uvnitř hranice a nesou tok z caravanFlow', () => {
    expect(drawing.trails.length).toBeGreaterThan(20);
    for (const t of drawing.trails) {
      expect(t.points.length).toBeGreaterThanOrEqual(2);
      for (const [x, y] of t.points) expect(insideWorld(SEED, { x, y })).toBe(true);
    }
    const total = drawing.trails.reduce((sum, t) => sum + t.caravansPerYear, 0);
    expect(total).toBeGreaterThan(0);
    const flow = caravanFlow(SEED);
    expect(Math.max(...drawing.trails.map((t) => t.caravansPerYear))).toBeLessThanOrEqual(
      Math.max(...[...flow.values()].map((f) => f.caravansPerYear)),
    );
  });

  it('řeky mají šířku 25–45 m a začínají uvnitř hranice', () => {
    expect(drawing.rivers.length).toBeGreaterThan(100);
    for (const r of drawing.rivers) {
      expect(r.widthM).toBeGreaterThanOrEqual(25);
      expect(r.widthM).toBeLessThanOrEqual(45);
      expect(insideWorld(SEED, { x: r.from[0], y: r.from[1] })).toBe(true);
    }
  });
  it('jména řek – každý tok uvnitř hranice jednou, u políčka své řeky, písmo nikdy vzhůru nohama', () => {
    const expected = riverNames(SEED)
      .courses.filter((c) => c.cells.some((cell) => insideWorld(SEED, cell)))
      .map((c) => c.name)
      .sort();
    expect(drawing.riverNames.map((r) => r.name).sort()).toEqual(expected);
    expect(expected.length).toBeGreaterThan(100);
    for (const label of drawing.riverNames) {
      const cell = { x: label.at[0], y: label.at[1] };
      expect(insideWorld(SEED, cell)).toBe(true);
      expect(riverNameAt(SEED, cell)).toBe(label.name);
      expect(label.angle).toBeGreaterThan(-90);
      expect(label.angle).toBeLessThanOrEqual(90);
    }
  });
});
