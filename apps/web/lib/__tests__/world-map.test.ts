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
  riverWidthM,
  seatSlot,
  skeletonSlice,
  upstreamSize,
  WORLD_BORDER,
  worldBounds,
  worldDrainage,
  worldMask,
  type WorldMask,
} from '@bohemia/game';
import { borderOutline, fullWorldView, worldMapDrawing } from '../world-map';
import { encodePng, worldRelief } from '../world-relief';

// Výkres kostry celého světa pro vývojovou mapu (plán 2026-12-04 – Úloha 11).

const SEED = 20270101;

/**
 * Obrys je uzavřená lomená čára po hranách políček: každá jednotková hrana odděluje políčko uvnitř
 * od políčka mimo, žádná dvakrát, a prošel všechny takové hrany (jediná smyčka kolem vnitřku).
 */
function expectOutline(mask: WorldMask, border: readonly (readonly [number, number])[]): void {
  expect(border.length).toBeGreaterThan(4);
  expect(border[0]).toEqual(border.at(-1));
  // hrany políček leží na polovinách (políčko x je čtverec x ± 0,5)
  const half = (v: number): boolean => Math.abs(v - Math.floor(v) - 0.5) < 1e-9;
  const edges = new Set<string>();
  for (let i = 1; i < border.length; i++) {
    const [ax, ay] = border[i - 1]!;
    const [bx, by] = border[i]!;
    expect(half(ax) && half(ay) && half(bx) && half(by)).toBe(true);
    // jen vodorovně nebo svisle, žádný nulový úsek
    expect((ax === bx) !== (ay === by)).toBe(true);
    const steps = Math.abs(bx - ax) + Math.abs(by - ay);
    const sx = Math.sign(bx - ax);
    const sy = Math.sign(by - ay);
    for (let k = 0; k < steps; k++) {
      const x0 = ax + sx * k;
      const y0 = ay + sy * k;
      // jednotková hrana mezi dvěma políčky – jedno uvnitř, druhé ne
      const [c1, c2] =
        sx !== 0
          ? [
              { x: x0 + sx / 2, y: y0 + 0.5 },
              { x: x0 + sx / 2, y: y0 - 0.5 },
            ]
          : [
              { x: x0 + 0.5, y: y0 + sy / 2 },
              { x: x0 - 0.5, y: y0 + sy / 2 },
            ];
      expect(mask.inside(c1)).not.toBe(mask.inside(c2));
      const key = sx !== 0 ? `h${x0 + sx / 2},${y0}` : `v${x0},${y0 + sy / 2}`;
      expect(edges.has(key)).toBe(false);
      edges.add(key);
    }
  }
  // obrys prošel všechny hrany mezi vnitřkem a zbytkem – jediná smyčka kolem celého vnitřku
  let boundary = 0;
  for (let y = mask.outer.minY; y <= mask.outer.maxY; y++) {
    for (let x = mask.outer.minX; x <= mask.outer.maxX; x++) {
      if (!mask.inside({ x, y })) continue;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        if (!mask.inside({ x: x + dx, y: y + dy })) boundary++;
      }
    }
  }
  expect(edges.size).toBe(boundary);
}

describe('worldMapDrawing', () => {
  const drawing = worldMapDrawing(SEED);

  it('stejný seed vrátí týž objekt z mezipaměti', () => {
    expect(worldMapDrawing(SEED)).toBe(drawing);
  });

  it('kruhová hranice zanikla – výkres i pravidla jen podle masky', () => {
    expect('radiusMaps' in drawing).toBe(false);
    expect('radiusMaps' in WORLD_BORDER).toBe(false);
    expect(drawing.bounds).toEqual(worldMask(SEED).outer);
  });

  it('hory – řádky pokrývají přesně horská políčka masky', () => {
    const mask = worldMask(SEED);
    const drawn = new Set<string>();
    for (const [y, fromX, toX] of drawing.mountains) {
      expect(fromX).toBeLessThanOrEqual(toX);
      for (let x = fromX; x <= toX; x++) {
        expect(drawn.has(`${x},${y}`)).toBe(false);
        drawn.add(`${x},${y}`);
      }
    }
    let count = 0;
    for (let y = mask.outer.minY; y <= mask.outer.maxY; y++) {
      for (let x = mask.outer.minX; x <= mask.outer.maxX; x++) {
        if (!mask.mountain({ x, y })) continue;
        count++;
        expect(drawn.has(`${x},${y}`)).toBe(true);
      }
    }
    expect(drawn.size).toBe(count);
    expect(count).toBeGreaterThan(1000);
  });

  it('průlomy (1–3) leží na horách, teče jimi řeka a nesou její jméno', () => {
    const outlets = worldDrainage(SEED).outlets;
    expect(drawing.outlets.map((o) => o.cell)).toEqual(outlets);
    expect(outlets.length).toBeGreaterThanOrEqual(1);
    expect(outlets.length).toBeLessThanOrEqual(3);
    for (const o of drawing.outlets) {
      expect(isMountain(SEED, o.cell)).toBe(true);
      expect(riverWidthM(upstreamSize(SEED, o.cell))).not.toBeNull();
      expect(o.river).toBe(riverNameAt(SEED, o.cell));
      expect(o.river).not.toBeNull();
      // řeka průlomem odtéká ven – úsečka z průlomu je ve výkresu
      expect(drawing.rivers.some((r) => r.from[0] === o.cell.x && r.from[1] === o.cell.y)).toBe(
        true,
      );
    }
  });

  it('obrys hranice je uzavřená lomená čára po hranách políček vnitřku kolem celého vnitřku', () => {
    expectOutline(worldMask(SEED), drawing.border);
  });

  it('obrys je jediná smyčka i v jiných světech', () => {
    for (const seed of [1, 2, 3, 500001]) {
      const mask = worldMask(seed);
      expectOutline(mask, borderOutline(mask));
    }
  });

  it('výchozí výřez pokryje celý svět i s horami', () => {
    const view = fullWorldView(drawing.bounds);
    const { minX, maxX, minY, maxY } = drawing.bounds;
    expect(view.x - view.size / 2).toBeLessThanOrEqual(minX - 0.5);
    expect(view.x + view.size / 2).toBeGreaterThanOrEqual(maxX + 0.5);
    expect(view.y - view.size / 2).toBeLessThanOrEqual(minY - 0.5);
    expect(view.y + view.size / 2).toBeGreaterThanOrEqual(maxY + 0.5);
    expect(Number.isInteger(view.size)).toBe(true);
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

  it('řeky mají šířku 25–45 m a začínají uvnitř hranice nebo v horách (soutěska průlomu)', () => {
    expect(drawing.rivers.length).toBeGreaterThan(100);
    let inMountains = 0;
    for (const r of drawing.rivers) {
      expect(r.widthM).toBeGreaterThanOrEqual(25);
      expect(r.widthM).toBeLessThanOrEqual(45);
      const from = { x: r.from[0], y: r.from[1] };
      if (isMountain(SEED, from)) inMountains++;
      else expect(insideWorld(SEED, from)).toBe(true);
    }
    expect(inMountains).toBeGreaterThan(0);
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
