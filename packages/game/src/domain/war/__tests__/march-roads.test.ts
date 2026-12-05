import { describe, expect, it } from 'vitest';
import { marchPath, marchPathToEdge, type MarchPath } from '../march';
import {
  MARCH_BRIDGE,
  MARCH_ROAD,
  MARCH_WATER,
  marchCellAt,
  type MarchGrid,
  type Pos,
} from '../march-grid';
import { roadNet, roadSearch } from '../march-roads';
import { gridSearch, octileCost } from '../march-search';
import { lineOfSight, pathAlong, smoothCells } from '../march-smooth';

// Cesta jako zkratka (war.md – Pohyb – Trasa; Martin 5. 12. 2026: „Zkusme cestu jako zkratku“):
// k přímé trasě druhá kandidátní přes síť cest, platí ta s menším součtem metrů louky.

/** Otevřená mřížka w × h, buňka 1 m se středem (i, j) – tempo 1, bez příznaků. */
function openGrid(w: number, h: number): MarchGrid {
  return {
    width: w,
    height: h,
    originX: 0,
    originZ: 0,
    cellM: 1,
    pace: new Float32Array(w * h).fill(1),
    flags: new Uint16Array(w * h),
  };
}

const at = (g: MarchGrid, i: number, j: number): number => j * g.width + i;

/** Průsek tempem `pace` po buňkách (i, j) pro i z [i0; i1] a j z [j0; j1]. */
function road(
  g: MarchGrid,
  i0: number,
  i1: number,
  j0: number,
  j1: number,
  pace: number,
  extra = 0,
): void {
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      g.pace[at(g, i, j)] = pace;
      g.flags[at(g, i, j)] = g.flags[at(g, i, j)]! | MARCH_ROAD | extra;
    }
  }
}

const meadow = (p: MarchPath): number => p.meadowM[p.meadowM.length - 1]!;

/** Přímá trasa jako dřív – hledání, vyhlazení na dohled, úseky podle tempa (bez úniku a stavby). */
function directPath(g: MarchGrid, from: Pos, to: Pos): MarchPath {
  const target = marchCellAt(g, to);
  const ti = target % g.width;
  const tj = (target - ti) / g.width;
  const cells = gridSearch(
    g,
    marchCellAt(g, from),
    (c) => c === target,
    (i, j) => octileCost(i - ti, j - tj),
  )!;
  return pathAlong(g, smoothCells(g, cells, from, to));
}

/** Každý úsek trasy vede jen průchodnými buňkami – pohyb ji projde. */
function walkable(g: MarchGrid, p: MarchPath): boolean {
  return p.points.every((q, k) => k === 0 || lineOfSight(g, p.points[k - 1]!, q));
}

describe('cesta jako zkratka', () => {
  it('oklika po cestě je rychlejší – trasa vede po ní', () => {
    const g = openGrid(200, 60);
    road(g, 0, 199, 49, 51, 1.7);
    const from = { x: 5, z: 40 };
    const to = { x: 195, z: 40 };
    const path = marchPath(g, from, to)!;
    // přímo 190 m louky; po cestě 10 + 190 ÷ 1,7 + 10 ≈ 132
    expect(meadow(directPath(g, from, to))).toBeCloseTo(190, 3);
    expect(meadow(path)).toBeLessThan(140);
    expect(path.points[0]).toEqual(from);
    expect(path.points[path.points.length - 1]).toEqual(to);
    // dlouhý úsek po cestě (řádky 49–51 – středy z 49 až 51)
    const onRoad = path.points.some((q, k) => {
      const p = path.points[k - 1];
      return p !== undefined && p.z >= 48.5 && q.z >= 48.5 && Math.abs(q.x - p.x) > 150;
    });
    expect(onRoad).toBe(true);
    expect(walkable(g, path)).toBe(true);
    // metry louky sedí s tempem bodů – `pathAlong` nad body trasy dá totéž
    expect(pathAlong(g, path.points).meadowM).toEqual(path.meadowM);
  });

  it('přímá je rychlejší – trasa jako bez cesty', () => {
    const g = openGrid(200, 60);
    const bare = openGrid(200, 60);
    road(g, 0, 199, 49, 51, 1.7);
    const from = { x: 5, z: 5 };
    const to = { x: 195, z: 5 };
    // po cestě 45 + 190 ÷ 1,7 + 45 ≈ 202 > 190
    expect(marchPath(g, from, to)).toEqual(marchPath(bare, from, to));
    expect(meadow(marchPath(g, from, to)!)).toBeCloseTo(190, 3);
  });

  it('mapa bez cest – přesně přímá trasa (bit po bitu)', () => {
    const g = openGrid(80, 80);
    for (let j = 10; j < 70; j++) g.pace[at(g, 40, j)] = 0;
    const from = { x: 20.3, z: 40.6 };
    const to = { x: 61.2, z: 39.1 };
    expect(roadNet(g).cells).toHaveLength(0);
    expect(marchPath(g, from, to)).toEqual(directPath(g, from, to));
  });

  it('remíza – přímá', () => {
    // cesta tempem 1 v ose přímky: po cestě 8 + 20 = 28 m louky jako přímo, ale s bodem navíc
    const g = openGrid(40, 10);
    road(g, 10, 30, 5, 5, 1);
    const from = { x: 2, z: 5 };
    const to = { x: 30, z: 5 };
    const path = marchPath(g, from, to)!;
    expect(meadow(path)).toBe(28);
    expect(path.points).toEqual([from, to]);
    // stejná cesta rychlejší – trasa vede po ní (vstup na síť je bod navíc)
    road(g, 10, 30, 5, 5, 1.5);
    const faster = marchPath(g, from, to)!;
    expect(faster.points).toHaveLength(3);
    // louka do kraje buňky 10 (7,5 m), pak 20,5 m cestou
    expect(meadow(faster)).toBeCloseTo(7.5 + 20.5 / 1.5, 2);
  });

  it('most – trasa jde po cestě přes most místo louky k mostu', () => {
    // řeka v řádku 30, jediný přechod most v sloupci 40; cesty k mostu po obou březích
    const g = openGrid(60, 60);
    for (let i = 0; i < 60; i++) {
      g.pace[at(g, i, 30)] = 0;
      g.flags[at(g, i, 30)] = MARCH_WATER;
    }
    road(g, 10, 40, 12, 12, 1.7);
    road(g, 40, 40, 12, 29, 1.7);
    road(g, 40, 40, 30, 30, 1.7, MARCH_BRIDGE);
    road(g, 40, 40, 31, 48, 1.7);
    road(g, 10, 40, 48, 48, 1.7);
    const from = { x: 10, z: 10 };
    const to = { x: 10, z: 50 };
    const bare = directPath(g, from, to);
    const path = marchPath(g, from, to)!;
    expect(meadow(path)).toBeLessThan(meadow(bare));
    expect(path.points.some((q) => q.x === 40 && q.z === 12)).toBe(true);
    expect(walkable(g, path)).toBe(true);
    // most je v síti – po cestě se dojde přes řeku
    const net = roadNet(g);
    const k = (i: number, j: number): number => net.cells.indexOf(at(g, i, j));
    expect(roadSearch(g, net, k(10, 12), k(10, 48))).toContain(at(g, 40, 30));
  });

  it('k okraji – po cestě, když je rychlejší, konec ve středu okrajové buňky', () => {
    const g = openGrid(60, 40);
    road(g, 0, 59, 5, 5, 1.7);
    const from = { x: 5, z: 20 };
    const path = marchPathToEdge(g, from, 'E')!;
    // přímo 54 m louky; po cestě 15 + 54 ÷ 1,7 ≈ 47
    expect(meadow(path)).toBeLessThan(50);
    expect(path.points[path.points.length - 1]!.x).toBe(59);
    expect(walkable(g, path)).toBe(true);
    // cesta daleko – přímo
    const far = openGrid(60, 40);
    const bare = openGrid(60, 40);
    road(far, 0, 59, 38, 38, 1.7);
    expect(marchPathToEdge(far, { x: 5, z: 5 }, 'E')).toEqual(
      marchPathToEdge(bare, { x: 5, z: 5 }, 'E'),
    );
  });

  it('dvě části sítě – výstup nejblíž cíli z jiné části se zkusí s vlastním vstupem', () => {
    // kousek cesty u startu vede jinam; rychlá cesta podél trasy je o kus dál
    const g = openGrid(200, 60);
    road(g, 3, 3, 30, 36, 1.5);
    road(g, 8, 199, 45, 46, 1.7);
    const from = { x: 5, z: 38 };
    const to = { x: 195, z: 40 };
    const path = marchPath(g, from, to)!;
    expect(meadow(path)).toBeLessThan(140);
    expect(walkable(g, path)).toBe(true);
  });

  it('stejný vstup – stejná trasa (determinismus)', () => {
    const make = (): MarchGrid => {
      const g = openGrid(120, 80);
      road(g, 0, 119, 40, 42, 1.5);
      road(g, 60, 62, 0, 79, 1.7);
      return g;
    };
    const a = marchPath(make(), { x: 3, z: 3 }, { x: 115, z: 75 });
    const b = marchPath(make(), { x: 3, z: 3 }, { x: 115, z: 75 });
    expect(a).toEqual(b);
  });
});
