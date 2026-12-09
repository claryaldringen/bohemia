import { describe, expect, it } from 'vitest';
import {
  borderGates,
  caravanFlow,
  createSkeletonCache,
  insideWorld,
  isMountain,
  riverCrossings,
  riverNameAt,
  riverNames,
  seatSlot,
  skeletonSlice,
  WORLD_BORDER,
  worldBounds,
  worldDrainage,
  worldMask,
} from '@bohemia/game';
import { worldMapDrawing } from '../world-map';
import { encodePng, worldRelief } from '../world-relief';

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

  it('stezky leží uvnitř hranice (brána o mapu dál do hor) a nesou tok z caravanFlow', () => {
    expect(drawing.trails.length).toBeGreaterThan(20);
    for (const t of drawing.trails) {
      expect(t.points.length).toBeGreaterThanOrEqual(2);
      // tříděná síť: stezka brány končí na první hoře (mezera ve stěně), jinak jen uvnitř
      const ends = [t.points[0]!, t.points[t.points.length - 1]!];
      for (const [x, y] of t.points) {
        if (insideWorld(SEED, { x, y })) continue;
        expect(isMountain(SEED, { x, y })).toBe(true);
        expect(ends.some(([ex, ey]) => ex === x && ey === y)).toBe(true);
      }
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

describe('worldRelief', () => {
  const relief = worldRelief(SEED);
  const mask = worldMask(SEED);
  const { minX, maxY } = relief.rect;
  const pixel = (x: number, y: number): number => ((maxY - y) * relief.width + (x - minX)) * 4;
  /** Jas pixelu (vážený součet kanálů). */
  const luma = (o: number): number =>
    0.299 * relief.rgba[o]! + 0.587 * relief.rgba[o + 1]! + 0.114 * relief.rgba[o + 2]!;

  it('obrázek pokrývá vnitřek i hory, políčko = pixel, mimo ně průhledno', () => {
    expect(relief.rect).toEqual(mask.outer);
    const inner = worldBounds(SEED);
    expect(relief.rect.minX).toBeLessThan(inner.minX);
    expect(relief.rect.maxY).toBeGreaterThan(inner.maxY);
    expect(relief.width).toBe(relief.rect.maxX - relief.rect.minX + 1);
    expect(relief.height).toBe(relief.rect.maxY - relief.rect.minY + 1);
    expect(relief.rgba.length).toBe(relief.width * relief.height * 4);
    for (let y = relief.rect.minY; y <= relief.rect.maxY; y++) {
      for (let x = relief.rect.minX; x <= relief.rect.maxX; x++) {
        const cell = { x, y };
        const shown = mask.inside(cell) || mask.mountain(cell);
        expect(relief.rgba[pixel(x, y) + 3]).toBe(shown ? 255 : 0);
      }
    }
    // výkres nese obrázek ve stejném obdélníku (SVG: y = −sever, políčko x ± 0,5)
    const drawing = worldMapDrawing(SEED);
    expect(drawing.relief).toMatchObject({
      x: relief.rect.minX - 0.5,
      y: -relief.rect.maxY - 0.5,
      width: relief.width,
      height: relief.height,
    });
    expect(drawing.relief.href.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('hory jsou tmavší než nížiny u průlomů a nížiny zelenější než vrchoviny', () => {
    const drainage = worldDrainage(SEED);
    const interior: { o: number; h: number }[] = [];
    const mountains: number[] = [];
    for (let y = relief.rect.minY; y <= relief.rect.maxY; y++) {
      for (let x = relief.rect.minX; x <= relief.rect.maxX; x++) {
        const cell = { x, y };
        if (mask.inside(cell)) interior.push({ o: pixel(x, y), h: drainage.height(cell) });
        else if (mask.mountain(cell)) mountains.push(pixel(x, y));
      }
    }
    interior.sort((a, b) => a.h - b.h);
    const decile = Math.floor(interior.length / 10);
    const low = interior.slice(0, decile).map((c) => c.o);
    const high = interior.slice(-decile).map((c) => c.o);
    const mean = (os: readonly number[], f: (o: number) => number): number =>
      os.reduce((sum, o) => sum + f(o), 0) / os.length;
    expect(mean(mountains, luma)).toBeLessThan(mean(low, luma) - 20);
    // zelená převažuje nad červenou v nížinách, ve vrchovinách naopak (hnědá)
    const greenness = (o: number): number => relief.rgba[o + 1]! - relief.rgba[o]!;
    expect(mean(low, greenness)).toBeGreaterThan(20);
    expect(mean(high, greenness)).toBeLessThan(0);
  });

  it('je deterministický – stejný seed dá stejné pixely i stejné PNG', () => {
    const again = worldRelief(SEED);
    expect(again.rgba).toEqual(relief.rgba);
    const png = encodePng(relief.width, relief.height, relief.rgba);
    expect(encodePng(again.width, again.height, again.rgba).equals(png)).toBe(true);
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });
});
