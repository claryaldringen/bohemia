import { describe, expect, it } from 'vitest';
import { doorForest, forestDoorFor, forestExit, forestRegionAt } from '../forest-regions';
import {
  MARCH_FOREST,
  MARCH_ROAD,
  marchCellAt,
  marchCellCenter,
  type MarchGrid,
  type Pos,
} from '../march-grid';

// Les jako budova – oblasti hustého lesa a dveře (plán 2026-12-08-captives-forest-herds – Úloha 10;
// groups.md – Zajetí, les a dobytek – rozhodnutí plánu 12).

const W = 40;
const H = 20;

/** Louka W × H po 2,5 m; `dense` – neprůchodný hustý les, `wet` – neprůchodná voda. */
function gridOf(
  dense: (i: number, j: number) => boolean,
  wet: (i: number, j: number) => boolean = () => false,
): MarchGrid {
  const pace = new Float32Array(W * H).fill(1);
  const flags = new Uint16Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const c = j * W + i;
      if (dense(i, j)) {
        pace[c] = 0;
        flags[c] = MARCH_FOREST;
      } else if (wet(i, j)) pace[c] = 0;
    }
  }
  return { width: W, height: H, originX: 0, originZ: 0, cellM: 2.5, pace, flags };
}

const at = (i: number, j: number): Pos => ({ x: i * 2.5, z: j * 2.5 });

/** Dva lesy: vlevo sloupce 5–9, vpravo 25–29, řádky 5–14. */
const twoForests = (i: number, j: number): boolean =>
  j >= 5 && j <= 14 && ((i >= 5 && i <= 9) || (i >= 25 && i <= 29));

describe('forestRegionAt', () => {
  it('dva oddělené lesy mají různá id (nejnižší index buňky), mimo les null', () => {
    const grid = gridOf(twoForests);
    const left = forestRegionAt(grid, at(7, 10));
    const right = forestRegionAt(grid, at(27, 10));
    expect(left).toBe(5 * W + 5);
    expect(right).toBe(5 * W + 25);
    expect(forestRegionAt(grid, at(9, 14))).toBe(left);
    expect(forestRegionAt(grid, at(15, 10))).toBeNull();
  });

  it('stejné id po přestavbě mřížky', () => {
    expect(forestRegionAt(gridOf(twoForests), at(28, 6))).toBe(
      forestRegionAt(gridOf(twoForests), at(28, 6)),
    );
  });

  it('les dotýkající se rohem je týž les; průsek (cesta) les dělí', () => {
    const diagonal = gridOf((i, j) => (i <= 5 && j <= 5) || (i >= 6 && i <= 10 && j >= 6));
    expect(forestRegionAt(diagonal, at(10, 10))).toBe(forestRegionAt(diagonal, at(0, 0)));
    const cut = gridOf((i, j) => j >= 5 && j <= 14 && i >= 5 && i <= 20);
    for (let j = 5; j <= 14; j++) {
      const c = j * W + 12;
      cut.pace[c] = 1;
      cut.flags[c] = MARCH_FOREST | MARCH_ROAD;
    }
    expect(forestRegionAt(cut, at(6, 10))).not.toBe(forestRegionAt(cut, at(18, 10)));
    expect(forestRegionAt(cut, at(12, 10))).toBeNull();
  });
});

describe('forestDoorFor', () => {
  it('dveře lesa nejblíž kliknutí – průchodná buňka u téhož lesa', () => {
    const grid = gridOf(twoForests);
    const left = forestRegionAt(grid, at(7, 10))!;
    const door = forestDoorFor(grid, left, at(17, 10), at(7, 14))!;
    const c = marchCellAt(grid, door);
    expect(grid.pace[c]).toBeGreaterThan(0);
    expect(doorForest(grid, door)).toBe(left);
    // klik u spodního okraje – dveře pod lesem, ne na boku blíž skupině
    expect(door.z).toBe(at(0, 15).z);
    // klik na pravý les – dveře pravého lesa
    const right = forestRegionAt(grid, at(27, 10))!;
    expect(doorForest(grid, forestDoorFor(grid, right, at(17, 10), at(27, 10))!)).toBe(right);
  });

  it('les jen za řekou bez brodu – null; jiné dveře téhož lesa na naší straně ano', () => {
    // řeka ve sloupci 20 přes celou mapu, les vpravo za ní
    const river = gridOf(
      (i, j) => j >= 5 && j <= 14 && i >= 25 && i <= 29,
      (i) => i === 20,
    );
    const id = forestRegionAt(river, at(27, 10))!;
    expect(forestDoorFor(river, id, at(5, 10), at(27, 10))).toBeNull();
    expect(forestDoorFor(river, id, at(35, 10), at(27, 10))).not.toBeNull();
  });
});

describe('doorForest a forestExit', () => {
  it('dveře u lesa – id (přednost žádanému), jinde null; neprůchodné dveře – null', () => {
    const grid = gridOf((i, j) => j >= 5 && j <= 14 && (i === 10 || i === 12));
    const a = forestRegionAt(grid, at(10, 10))!;
    const b = forestRegionAt(grid, at(12, 10))!;
    // buňka mezi dvěma lesy sousedí s oběma
    expect(doorForest(grid, at(11, 10))).toBe(Math.min(a, b));
    expect(doorForest(grid, at(11, 10), b)).toBe(b);
    expect(doorForest(grid, at(30, 10))).toBeNull();
    expect(doorForest(grid, at(10, 10))).toBeNull();
  });

  it('vyjít z lesa: dveře, jsou-li průchodné, jinak nejbližší průchodná buňka', () => {
    const grid = gridOf((i, j) => j >= 5 && j <= 14 && i >= 5 && i <= 9);
    expect(forestExit(grid, at(10, 10))).toEqual(at(10, 10));
    const out = forestExit(grid, at(9, 10));
    expect(out).toEqual(marchCellCenter(grid, 10 * W + 10));
  });
});
