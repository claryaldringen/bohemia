import { describe, expect, it } from 'vitest';
import type { GridCell } from '../../../village/people/world-grid';
import { insideWorld, isMountain } from '../../skeleton/world-mask';
import {
  cellsAlongRiver,
  cellsToward,
  mergeCellReport,
  mergeCellReports,
  surroundingCells,
  type CellGist,
  type CellReport,
  type CellSnapshot,
  type ReportSource,
} from '../report';

const CELL: GridCell = { x: 3, y: -2 };
/** Seed světa – hranice světa (maska) okolí vsí. */
const SEED = 1;

const hrusov = (lordName: string, asleep = false): CellSnapshot => ({
  villages: [{ id: 'v1', name: 'Hrušov', asleep }],
  houseId: 'h1',
  lordName,
});

const FOREST_HILLS: CellGist = { forest: 'dense', relief: 'hills' };
const MEADOW_FLAT: CellGist = { forest: 'open', relief: 'flat' };

function report(
  day: number,
  source: ReportSource,
  settlement: CellSnapshot | null,
  gist?: CellGist,
  cell: GridCell = CELL,
): CellReport {
  return gist === undefined
    ? { cell, day, source, settlement }
    : { cell, day, source, settlement, gist };
}

/** Všechna pořadí pole – sloučení nesmí záviset na pořadí zpráv. */
function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]),
  );
}

/** Sloučí zprávy postupně zleva, jak by přicházely do úložiště. */
function fold(reports: readonly CellReport[]): CellReport | null {
  return reports.reduce<CellReport | null>((acc, r) => mergeCellReport(acc, r), null);
}

describe('mergeCellReport', () => {
  it('první zpráva o mapě se převezme', () => {
    const fresh = report(10, 'near', hrusov('Bořivoj'), FOREST_HILLS);
    expect(mergeCellReport(null, fresh)).toEqual(fresh);
  });

  it('novější den vyhraje celou zprávu i se slabším zdrojem', () => {
    const old = report(10, 'travel', hrusov('Bořivoj'));
    const fresh = report(11, 'merchants', null);
    expect(mergeCellReport(old, fresh)).toEqual(fresh);
    expect(mergeCellReport(fresh, old)).toEqual(fresh);
  });

  it('starší zpráva novější nepřepíše', () => {
    const newer = report(20, 'merchants', hrusov('Vratislav'));
    const older = report(5, 'travel', hrusov('Bořivoj'));
    expect(mergeCellReport(newer, older)).toEqual(newer);
  });

  it('při shodě dne vyhraje vlastní cesta, pak okolí, pak kupci', () => {
    const travel = report(10, 'travel', hrusov('Bořivoj'));
    const near = report(10, 'near', hrusov('Vratislav'));
    const merchants = report(10, 'merchants', null);
    expect(mergeCellReport(merchants, near)).toEqual(near);
    expect(mergeCellReport(near, merchants)).toEqual(near);
    expect(mergeCellReport(near, travel)).toEqual(travel);
    expect(mergeCellReport(travel, merchants)).toEqual(travel);
  });

  it('ráz zůstane ze starší zprávy, když novější ho nemá', () => {
    const old = report(10, 'travel', null, FOREST_HILLS);
    const fresh = report(30, 'merchants', hrusov('Bořivoj'));
    const merged = mergeCellReport(old, fresh);
    expect(merged.day).toBe(30);
    expect(merged.source).toBe('merchants');
    expect(merged.settlement).toEqual(hrusov('Bořivoj'));
    expect(merged.gist).toEqual(FOREST_HILLS);
    expect(merged.gistDay).toBe(10);
    expect(mergeCellReport(fresh, old)).toEqual(merged);
  });

  it('novější ráz přepíše starší', () => {
    const old = report(10, 'travel', null, FOREST_HILLS);
    const fresh = report(30, 'near', hrusov('Bořivoj'), MEADOW_FLAT);
    expect(mergeCellReport(old, fresh)).toEqual(fresh);
    expect(mergeCellReport(fresh, old)).toEqual(fresh);
  });

  it('ráz se bere z nejnovější zprávy, která ho má, bez ohledu na pořadí příchodu', () => {
    // kupci ráz nevyprávějí – nejnovější ráz je z cesty dne 15, ne z okolí dne 10
    const reports = [
      report(10, 'near', null, FOREST_HILLS),
      report(20, 'merchants', hrusov('Bořivoj')),
      report(15, 'travel', null, MEADOW_FLAT),
    ];
    for (const order of permutations(reports)) {
      const merged = fold(order);
      expect(merged?.day).toBe(20);
      expect(merged?.gist).toEqual(MEADOW_FLAT);
      expect(merged?.gistDay).toBe(15);
    }
  });

  it('merge(a, b) = merge(b, a) i při shodě dne a zdroje', () => {
    const a = report(10, 'merchants', hrusov('Bořivoj'));
    const b = report(10, 'merchants', hrusov('Vratislav'));
    expect(mergeCellReport(a, b)).toEqual(mergeCellReport(b, a));
    const c = report(10, 'near', null, FOREST_HILLS);
    const d = report(10, 'near', null, MEADOW_FLAT);
    expect(mergeCellReport(c, d)).toEqual(mergeCellReport(d, c));
    const e = report(10, 'near', null);
    expect(mergeCellReport(c, e)).toEqual(mergeCellReport(e, c));
    expect(mergeCellReport(c, e)).toEqual(c);
  });

  it('sloučit totéž podruhé nic nezmění', () => {
    const reports = [
      report(10, 'travel', hrusov('Bořivoj'), FOREST_HILLS),
      report(12, 'merchants', hrusov('Vratislav', true)),
      report(12, 'near', null),
    ];
    const once = fold(reports);
    expect(once).not.toBeNull();
    if (once === null) return;
    expect(mergeCellReport(once, once)).toEqual(once);
    for (const r of reports) expect(mergeCellReport(once, r)).toEqual(once);
    expect(fold([...reports, ...reports])).toEqual(once);
  });

  it('výsledek je zmrazený a nesdílí objekty vstupu', () => {
    const fresh = report(10, 'near', hrusov('Bořivoj'), FOREST_HILLS);
    const merged = mergeCellReport(null, fresh);
    expect(Object.isFrozen(merged)).toBe(true);
    expect(Object.isFrozen(merged.cell)).toBe(true);
    expect(Object.isFrozen(merged.settlement)).toBe(true);
    expect(Object.isFrozen(merged.settlement?.villages)).toBe(true);
    expect(Object.isFrozen(merged.settlement?.villages[0])).toBe(true);
    expect(Object.isFrozen(merged.gist)).toBe(true);
    expect(merged.cell).not.toBe(fresh.cell);
  });

  it('zprávy o různých mapách se neslučují', () => {
    const a = report(10, 'near', null);
    const b = report(10, 'near', null, undefined, { x: 0, y: 0 });
    expect(() => mergeCellReport(a, b)).toThrow();
  });
});

describe('mergeCellReports', () => {
  const other: GridCell = { x: -1, y: 4 };
  const reports = [
    report(10, 'travel', hrusov('Bořivoj'), FOREST_HILLS),
    report(14, 'merchants', null, undefined, other),
    report(20, 'merchants', hrusov('Vratislav')),
    report(14, 'near', hrusov('Spytihněv'), MEADOW_FLAT, other),
    report(9, 'travel', null, undefined, { x: 3, y: -5 }),
  ];

  it('nezávisí na pořadí vstupu ani na rozdělení na staré a nové', () => {
    const expected = mergeCellReports([], reports);
    for (const order of permutations(reports)) {
      for (let split = 0; split <= order.length; split++) {
        expect(mergeCellReports(order.slice(0, split), order.slice(split))).toEqual(expected);
      }
    }
  });

  it('jedna zpráva na mapu, seřazené podle (x, y), zmrazené', () => {
    const merged = mergeCellReports(reports.slice(0, 2), reports.slice(2));
    expect(merged.map((r) => r.cell)).toEqual([other, { x: 3, y: -5 }, CELL]);
    expect(merged[0]?.source).toBe('near');
    expect(merged[2]?.day).toBe(20);
    expect(merged[2]?.gist).toEqual(FOREST_HILLS);
    expect(Object.isFrozen(merged)).toBe(true);
  });

  it('sloučit totéž podruhé nic nezmění', () => {
    const merged = mergeCellReports([], reports);
    expect(mergeCellReports(merged, reports)).toEqual(merged);
    expect(mergeCellReports(merged, merged)).toEqual(merged);
  });
});

describe('surroundingCells', () => {
  it('jedna ves – její mapa a 8 sousedů', () => {
    const cells = surroundingCells(SEED, [{ x: 0, y: 0 }]);
    expect(cells).toHaveLength(9);
    expect(cells[0]).toEqual({ x: -1, y: -1 });
    expect(cells[8]).toEqual({ x: 1, y: 1 });
  });

  it('dvě sousední vsi bez opakování, pořadí pevné', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 1, y: 0 };
    const cells = surroundingCells(SEED, [a, b]);
    expect(cells).toHaveLength(12);
    expect(new Set(cells.map((c) => `${c.x},${c.y}`)).size).toBe(12);
    expect(surroundingCells(SEED, [b, a])).toEqual(cells);
    const sorted = [...cells].sort((p, q) => p.x - q.x || p.y - q.y);
    expect(cells).toEqual(sorted);
  });

  it('políčka za hranicí světa (hory) se nezapisují', () => {
    let x = 0;
    while (insideWorld(SEED, { x: x + 1, y: 0 })) x++;
    const edge = { x, y: 0 };
    const cells = surroundingCells(SEED, [edge]);
    expect(cells.every((c) => insideWorld(SEED, c))).toBe(true);
    expect(cells).toContainEqual(edge);
    expect(isMountain(SEED, { x: x + 1, y: 0 })).toBe(true);
    expect(cells).not.toContainEqual({ x: x + 1, y: 0 });
  });
});

describe('cellsToward', () => {
  it('řetěz kroků k cíli bez výchozí mapy, s cílem (jako stepToward – znaménko rozdílu)', () => {
    expect(cellsToward({ x: 0, y: 0 }, { x: 3, y: 1 })).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
    ]);
    expect(cellsToward({ x: 2, y: 2 }, { x: -1, y: 0 })).toEqual([
      { x: 1, y: 1 },
      { x: 0, y: 0 },
      { x: -1, y: 0 },
    ]);
  });

  it('stejná mapa nic; souvislá úsečka i za hranicí (zprávy o ní vynechá zápis zpráv)', () => {
    expect(cellsToward({ x: 1, y: 1 }, { x: 1, y: 1 })).toEqual([]);
    expect(cellsToward({ x: 200, y: 0 }, { x: 202, y: 0 })).toEqual([
      { x: 201, y: 0 },
      { x: 202, y: 0 },
    ]);
  });
});

describe('cellsAlongRiver', () => {
  it('po proudu a proti proudu tytéž mapy opačně; bez výchozí mapy, s cílem', () => {
    // svět 106: z (0,3) teče řeka kostry po proudu přes (1,3)
    const down = cellsAlongRiver(
      106,
      { x: 0, y: 3 },
      { x: 1, y: 3 },
      { direction: 'down', cells: 1 },
    );
    expect(down).toEqual([{ x: 1, y: 3 }]);
    const up = cellsAlongRiver(106, { x: 1, y: 3 }, { x: 0, y: 3 }, { direction: 'up', cells: 1 });
    expect(up).toEqual([{ x: 0, y: 3 }]);
  });
});
