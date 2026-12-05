import { describe, expect, it } from 'vitest';
import type { Grid } from '../network-grid';
import { siteRoadAxis } from '../site-roads';

// Nejrychlejší chůze od vchodu k cestě (building-paths.md – Pravidlo 1; Martin 5. 12. 2026: „ano, od
// nejbližší cesty“ – kudy je to pěšky nejrychleji).

/** Mřížka 20 × 20 po metru, cena 1 všude. */
function grid(): Grid {
  const all = 20 * 20;
  return {
    width: 20,
    height: 20,
    originX: 0,
    originZ: 0,
    cellM: 1,
    base: new Float32Array(all).fill(1),
    flags: new Uint8Array(all),
    village: new Uint8Array(all),
    road: null,
    plain: null,
  };
}

const at = (i: number, j: number): number => j * 20 + i;

/** Maska cest – celé sloupce `columns`. */
function roads(...columns: number[]): Uint8Array {
  const mask = new Uint8Array(20 * 20);
  for (const i of columns) for (let j = 0; j < 20; j++) mask[at(i, j)] = 1;
  return mask;
}

describe('siteRoadAxis – cesta ke stavbě', () => {
  it('vede k nejbližší cestě po rovině', () => {
    const axis = siteRoadAxis(grid(), [at(10, 10)], roads(15))!;
    expect(axis[0]).toEqual({ x: 10, z: 10 });
    expect(axis[axis.length - 1]).toEqual({ x: 15, z: 10 });
    expect(axis).toHaveLength(6);
  });

  it('siteRoadAxis vede k nejrychlejší cestě, ne k nejbližší vzdušnou čarou', () => {
    const g = grid();
    // plot ve sloupci 4 s mezerou až v řádku 19 – k cestě ve sloupci 3 je to oklikou dál
    for (let j = 0; j < 19; j++) g.base[at(4, j)] = Infinity;
    const axis = siteRoadAxis(g, [at(6, 10)], roads(3, 15))!;
    expect(axis[axis.length - 1]).toEqual({ x: 15, z: 10 });
  });

  it('rozbahněná louka – obejde ji, když je to rychlejší', () => {
    const g = grid();
    // bahno přímo mezi vchodem a cestou (sloupce 11–14, řádky 8–12) čtyřikrát dražší
    for (let i = 11; i <= 14; i++) for (let j = 8; j <= 12; j++) g.base[at(i, j)] = 4;
    const axis = siteRoadAxis(g, [at(10, 10)], roads(15))!;
    expect(axis.every((p) => g.base[at(p.x, p.z)] === 1)).toBe(true);
  });

  it('remíza – nižší index buňky', () => {
    // cesty v řádcích 5 a 15, vchod uprostřed (10, 10) – stejně daleko nahoru i dolů
    const mask = new Uint8Array(20 * 20);
    for (let i = 0; i < 20; i++) {
      mask[at(i, 5)] = 1;
      mask[at(i, 15)] = 1;
    }
    const axis = siteRoadAxis(grid(), [at(10, 10)], mask)!;
    expect(axis[axis.length - 1]).toEqual({ x: 10, z: 5 });
  });

  it('nedosažitelný vchod → null', () => {
    const g = grid();
    for (let i = 8; i <= 12; i++) {
      g.base[at(i, 8)] = Infinity;
      g.base[at(i, 12)] = Infinity;
    }
    for (let j = 8; j <= 12; j++) {
      g.base[at(8, j)] = Infinity;
      g.base[at(12, j)] = Infinity;
    }
    expect(siteRoadAxis(g, [at(10, 10)], roads(15))).toBeNull();
    // ani úhlopříčně přes roh plotu
    expect(siteRoadAxis(g, [at(9, 9)], roads(15))).toBeNull();
  });
});
