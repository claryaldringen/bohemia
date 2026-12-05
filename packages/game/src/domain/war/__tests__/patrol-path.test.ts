import { describe, expect, it } from 'vitest';
import { CELL_SIZE_M, LANDSCAPE_SIZE } from '../../landscape/types';
import { mapEdgePoint, straightMapPath } from '../patrol-path';

// Úsečky výprav bez chůze (plán 2026-12-05-patrols – Úloha 3, Rozhodnutí plánu 7).

const H = (LANDSCAPE_SIZE * CELL_SIZE_M) / 2;
const CELL = { x: 3, y: -2 };

describe('mapEdgePoint', () => {
  it('střed strany pro krok rovně, roh pro krok šikmo (sever = +y = +z)', () => {
    const cases: [number, number, number, number][] = [
      [0, 1, 0, H], // S → N
      [1, 1, H, H],
      [1, 0, H, 0],
      [1, -1, H, -H],
      [0, -1, 0, -H],
      [-1, -1, -H, -H],
      [-1, 0, -H, 0],
      [-1, 1, -H, H],
    ];
    for (const [dx, dy, x, z] of cases) {
      expect(mapEdgePoint(CELL, { x: CELL.x + dx, y: CELL.y + dy })).toEqual({ x, z });
    }
  });

  it('vzdálená mapa – krok k cíli podle znaménka rozdílu (cellsToward)', () => {
    expect(mapEdgePoint(CELL, { x: 10, y: -2 })).toEqual({ x: H, z: 0 });
    expect(mapEdgePoint(CELL, { x: -4, y: 5 })).toEqual({ x: -H, z: H });
  });

  it('táž mapa – střed mapy', () => {
    expect(mapEdgePoint(CELL, { ...CELL })).toEqual({ x: 0, z: 0 });
  });
});

describe('straightMapPath', () => {
  it('od branky dvorce k okraji ke další mapě', () => {
    const gate = { x: 120, z: -40 };
    const path = straightMapPath(CELL, gate, { x: 4, y: -2 });
    expect(path).toEqual([gate, { x: H, z: 0 }]);
    expect(path[0]).not.toBe(gate);
  });

  it('přes mapu od předchozí k další mapě a od okraje k brance hostitele', () => {
    expect(straightMapPath(CELL, { x: 2, y: -3 }, { x: 4, y: -1 })).toEqual([
      { x: -H, z: -H },
      { x: H, z: H },
    ]);
    expect(straightMapPath(CELL, { x: 3, y: -1 }, { x: 50, z: 70 })).toEqual([
      { x: 0, z: H },
      { x: 50, z: 70 },
    ]);
  });
});
