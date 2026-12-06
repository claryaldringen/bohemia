import { describe, expect, it } from 'vitest';
import { CELL_SIZE_M, LANDSCAPE_SIZE } from '../../landscape/types';
import { landscapeTrailLines } from '../../village/trade/premium-route';
import { caravanMapPath, mapEdgePoint, straightMapPath, travelMapPath } from '../patrol-path';
import { port, withRoute } from './continuation-fixtures';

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

describe('travelMapPath', () => {
  // stezka kostry od jižní a severní strany k místu vsi (plán 2026-12-05-travel-tempo – Úloha 10)
  const south = { x: CELL.x, y: CELL.y - 1 };
  const north = { x: CELL.x, y: CELL.y + 1 };

  it('travelMapPath – od branky po stezce ke straně', () => {
    const l = withRoute([port('S', 64), port('N', 64)]);
    const lines = landscapeTrailLines(l);
    const site = lines[0]!.at(-1)!;
    const gate = { x: site.x + 30, z: site.z + 12 };
    const path = travelMapPath(l, CELL, gate, south);
    expect(path.length).toBeGreaterThan(2);
    // od branky na stezku u vsi a po ní ke straně k jižní mapě
    expect(path[0]).toEqual(gate);
    expect(Math.abs(path.at(-1)!.z + H)).toBeLessThan(0.5);
    const axis = new Set(lines.flatMap((line) => line.map((p) => `${p.x},${p.z}`)));
    for (const p of path.slice(1)) expect(axis.has(`${p.x},${p.z}`)).toBe(true);
    // ke vsi opačně – od strany po stezce k brance
    expect(travelMapPath(l, CELL, south, gate)).toEqual([...path].reverse());
  });

  it('dvě mapy jako karavana, bez krajiny, šikmo nebo bez stezky ke straně úsečka', () => {
    const l = withRoute([port('S', 64), port('N', 64)]);
    const gate = { x: 40, z: -30 };
    expect(travelMapPath(l, CELL, south, north)).toEqual(caravanMapPath(l, CELL, south, north));
    expect(travelMapPath(null, CELL, gate, south)).toEqual(straightMapPath(CELL, gate, south));
    const diagonal = { x: CELL.x + 1, y: CELL.y + 1 };
    expect(travelMapPath(l, CELL, gate, diagonal)).toEqual(straightMapPath(CELL, gate, diagonal));
    const east = { x: CELL.x + 1, y: CELL.y };
    expect(travelMapPath(l, CELL, east, gate)).toEqual(straightMapPath(CELL, east, gate));
    expect(travelMapPath(l, CELL, gate, { x: 9, z: 9 })).toEqual(
      straightMapPath(CELL, gate, { x: 9, z: 9 }),
    );
  });
});
