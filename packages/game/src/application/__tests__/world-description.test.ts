import { describe, expect, it } from 'vitest';
import { describeWorld, surroundingCells } from '../../domain/world';
import type { CellReport } from '../../domain/world';
import type { DirectoryEntry } from '../world-directory';
import { describeWorldFor, type WorldDescriptionDeps } from '../world-description';
import type { Landscape } from '../../domain/landscape';
import { InMemoryWorldReports } from './in-memory-world-reports';

// Use-case popisu světa a okolí vsí (plán 2026-12-04 – Úloha 5), porty v paměti.

const SEED = 20270101;
const TODAY = 500;
const HOME = { x: 0, y: 0 };

interface Setup {
  deps: WorldDescriptionDeps;
  reports: InMemoryWorldReports;
  /** Živá sídla hráče p1 (políčko, null = odříznuté). */
  settlements: { id: string; ownerId: string; worldCell: { x: number; y: number } | null }[];
}

function setup(): Setup {
  const reports = new InMemoryWorldReports();
  const settlements: Setup['settlements'] = [{ id: 's1', ownerId: 'p1', worldCell: HOME }];
  const villageOwner = new Map<string, string>([
    ['v1', 's1'],
    ['v2', 's2'],
    ['v3', 's3'],
  ]);
  const deps = {
    worldSeed: SEED,
    reports,
    worldDirectory: { entriesOf: async (): Promise<DirectoryEntry[]> => [] },
    houses: {
      activeOf: async (playerId: string) => (playerId === 'p1' ? { id: 'h1' } : null),
    },
    settlements: {
      find: async (id: string) => settlements.find((s) => s.id === id) ?? null,
      listActive: async (ownerId: string) => settlements.filter((s) => s.ownerId === ownerId),
    },
    villages: {
      find: async (id: string) => {
        const settlementId = villageOwner.get(id);
        return settlementId ? { id, settlementId } : null;
      },
    },
  } as unknown as WorldDescriptionDeps;
  return { deps, reports, settlements };
}

const input = { playerId: 'p1', villageId: 'v1', today: TODAY };

describe('describeWorldFor', () => {
  it('první otevření zapíše okolí vsi (9 políček) a popis ho zná', async () => {
    const { deps, reports } = setup();
    const result = await describeWorldFor(deps, input);
    expect(result.ok).toBe(true);
    const stored = await reports.ofHouse('h1');
    expect(stored).toHaveLength(surroundingCells(SEED, [HOME]).length);
    expect(stored.every((r) => r.source === 'near' && r.day === TODAY)).toBe(true);
    if (result.ok) {
      expect(result.description).toEqual(
        describeWorld({ worldSeed: SEED, home: HOME, today: TODAY, reports: stored }),
      );
    }
  });

  it('okolí všech živých vsí rodu a ráz jen tam, kde ho zprávy mají', async () => {
    const { deps, reports, settlements } = setup();
    settlements.push({ id: 's2', ownerId: 'p1', worldCell: { x: 10, y: 10 } });
    settlements.push({ id: 's3', ownerId: 'p1', worldCell: null });
    const gist: CellReport = {
      cell: { x: 1, y: 0 },
      day: TODAY - 5,
      source: 'travel',
      settlement: null,
      gist: { forest: 'dense', relief: 'hills' },
    };
    await reports.merge('h1', [gist]);
    await describeWorldFor(deps, input);
    const stored = await reports.ofHouse('h1');
    expect(stored).toHaveLength(surroundingCells(SEED, [HOME, { x: 10, y: 10 }]).length);
    // novější zpráva okolí vyhrála den, ráz zůstal ze starší zprávy
    const east = stored.find((r) => r.cell.x === 1 && r.cell.y === 0);
    expect(east?.day).toBe(TODAY);
    expect(east?.gist).toEqual(gist.gist);
  });

  it('po zániku vsi zůstane její okolí ze dne posledního otevření', async () => {
    const { deps, reports, settlements } = setup();
    settlements.push({ id: 's2', ownerId: 'p1', worldCell: { x: 10, y: 10 } });
    await describeWorldFor(deps, input);
    settlements.splice(1, 1);
    await describeWorldFor(deps, { ...input, today: TODAY + 30 });
    const stored = await reports.ofHouse('h1');
    const far = stored.find((r) => r.cell.x === 10 && r.cell.y === 10);
    expect(far?.day).toBe(TODAY);
    expect(stored.find((r) => r.cell.x === 0 && r.cell.y === 0)?.day).toBe(TODAY + 30);
  });

  it('cizí ves, správce cizí vsi i hráč bez rodu dostanou not-house', async () => {
    const { deps, reports, settlements } = setup();
    settlements.push({ id: 's2', ownerId: 'p2', worldCell: { x: 3, y: 3 } });
    expect(await describeWorldFor(deps, { ...input, villageId: 'v2' })).toEqual({
      ok: false,
      reason: 'not-house',
    });
    expect(await describeWorldFor(deps, { ...input, actorId: 'steward' })).toEqual({
      ok: false,
      reason: 'not-house',
    });
    expect(await describeWorldFor(deps, { ...input, villageId: 'nic' })).toEqual({
      ok: false,
      reason: 'not-house',
    });
    expect(await describeWorldFor(deps, { ...input, playerId: 'p2', villageId: 'v2' })).toEqual({
      ok: false,
      reason: 'not-house',
    });
    expect(await reports.ofHouse('h1')).toEqual([]);
  });

  it('ves v odříznuté krajině je isolated a nic se nezapíše', async () => {
    const { deps, reports, settlements } = setup();
    settlements[0] = { id: 's1', ownerId: 'p1', worldCell: null };
    expect(await describeWorldFor(deps, input)).toEqual({ ok: false, reason: 'isolated' });
    expect(await reports.ofHouse('h1')).toEqual([]);
  });

  it('popis nezná ves cizího rodu mimo okolí a dvě otevření týž den nic nezmění', async () => {
    const { deps, reports } = setup();
    // ves cizího rodu na sousedním políčku okolí je ve snímku, jinde ne
    reports.settlements.push({
      cell: { x: 50, y: 50 },
      houseId: 'h9',
      villages: [{ id: 'cizi', name: 'Cizí', asleep: false }],
    });
    const first = await describeWorldFor(deps, input);
    const stored = await reports.ofHouse('h1');
    const second = await describeWorldFor(deps, input);
    expect(await reports.ofHouse('h1')).toEqual(stored);
    expect(second).toEqual(first);
    expect(JSON.stringify(first)).not.toContain('Cizí');
  });

  it('ráz krajiny sousedů se zjistí jednou – druhé otevření krajinu negeneruje', async () => {
    const { deps, reports } = setup();
    const asked: string[] = [];
    // sousední mapy: hustý les a hory; vlastní mapa se nezjišťuje
    const landscape = {
      size: 2,
      surface: new Uint8Array([1, 1, 1, 1]),
      heights: new Float32Array([0, 0, 100, 100]),
    } as unknown as Landscape;
    const withLookup = {
      ...deps,
      cellLandscape: async (cell: { x: number; y: number }) => {
        asked.push(`${cell.x},${cell.y}`);
        return landscape;
      },
    };
    await describeWorldFor(withLookup, input);
    const stored = await reports.ofHouse('h1');
    expect(asked).toHaveLength(8);
    expect(asked).not.toContain('0,0');
    expect(stored.find((r) => r.cell.x === 0 && r.cell.y === 0)?.gist).toBeUndefined();
    expect(stored.find((r) => r.cell.x === 1 && r.cell.y === 0)?.gist).toEqual({
      forest: 'dense',
      relief: 'mountains',
    });
    await describeWorldFor(withLookup, { ...input, today: TODAY + 1 });
    expect(asked).toHaveLength(8);
  });

  it('bez portu krajiny okolí ráz nenese', async () => {
    const { deps, reports } = setup();
    await describeWorldFor(deps, input);
    expect((await reports.ofHouse('h1')).every((r) => r.gist === undefined)).toBe(true);
  });
});
