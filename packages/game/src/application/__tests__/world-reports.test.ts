import { describe, expect, it } from 'vitest';
import type { CellReport } from '../../domain/world';
import type { DirectoryEntry } from '../world-directory';
import { snapshotsOn } from '../world-reports';
import { InMemoryWorldReports } from './in-memory-world-reports';

// Úložiště zpráv v paměti a snímky políček (plán 2026-12-04 – Úloha 4).

const CELL = { x: 1, y: 2 };

function entry(houseId: string, lord: boolean): DirectoryEntry {
  return {
    house: { id: houseId, lord: lord ? { villageId: 'v1', personId: 7 } : null },
    seat: { x: 1, y: 2 },
    digests: [
      {
        id: 'v1',
        settlementId: 's',
        name: 'Hrušov',
        version: 1,
        digest: { publicLineMen: [{ id: 7, name: 'Bořivoj', bornDay: -9000 }] },
      },
    ],
  } as unknown as DirectoryEntry;
}

describe('InMemoryWorldReports', () => {
  it('sloučí zprávy a vrací jen zprávy daného rodu', async () => {
    const reports = new InMemoryWorldReports();
    const a: CellReport = { cell: CELL, day: 3, source: 'near', settlement: null };
    await reports.merge('h1', [a]);
    await reports.merge('h1', [{ ...a, day: 5, source: 'travel' }]);
    expect(await reports.ofHouse('h1')).toEqual([{ ...a, day: 5, source: 'travel' }]);
    expect(await reports.ofHouse('h2')).toEqual([]);
  });
});

describe('snapshotsOn', () => {
  it('prázdné políčko je null, ves nese jméno pána z adresáře', async () => {
    const reports = new InMemoryWorldReports();
    reports.settlements.push({
      cell: CELL,
      houseId: 'h1',
      villages: [{ id: 'v1', name: 'Hrušov', asleep: false }],
    });
    const worldDirectory = { entriesOf: async () => [entry('h1', true)] };
    const result = await snapshotsOn({ reports, worldDirectory }, [CELL, { x: 5, y: 5 }], 100);
    expect(result.get('1,2')).toEqual({
      villages: [{ id: 'v1', name: 'Hrušov', asleep: false }],
      houseId: 'h1',
      lordName: 'Bořivoj',
    });
    expect(result.get('5,5')).toBeNull();
  });

  it('rod bez hlavy rodu nebo sídlo bez rodu nese jméno pána null', async () => {
    const reports = new InMemoryWorldReports();
    reports.settlements.push(
      { cell: CELL, houseId: 'h1', villages: [{ id: 'v1', name: 'A', asleep: true }] },
      { cell: { x: 3, y: 3 }, houseId: null, villages: [{ id: 'v2', name: 'B', asleep: false }] },
    );
    const worldDirectory = { entriesOf: async () => [entry('h1', false)] };
    const result = await snapshotsOn({ reports, worldDirectory }, [CELL, { x: 3, y: 3 }], 100);
    expect(result.get('1,2')?.lordName).toBeNull();
    expect(result.get('3,3')).toEqual({
      villages: [{ id: 'v2', name: 'B', asleep: false }],
      houseId: null,
      lordName: null,
    });
  });
});
