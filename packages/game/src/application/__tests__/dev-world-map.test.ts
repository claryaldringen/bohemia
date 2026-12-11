import { describe, expect, it } from 'vitest';
import {
  CARAVAN_MAP_MILLI_DAYS,
  caravanGatePoint,
  caravanPointCell,
  mapEnterBefore,
  mapMilliDaysAt,
  type CaravanPoint,
  type CellReport,
} from '../../domain/world';
import type { House } from '../houses';
import type { DirectoryEntry } from '../world-directory';
import { devWorldMap, WORLD_MAP_DEV_ONLY, type DevWorldMapDeps } from '../dev-world-map';
import { InMemoryCaravans } from './in-memory-caravans';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryWars } from './in-memory-wars';
import { InMemoryWorldReports } from './in-memory-world-reports';

// Mapa světa pro vývojový režim (plán 2026-12-04 – Úloha 11).

const SEED = 20270101;
const OWN = { id: 'own', kind: 'player', lord: null } as unknown as House;
const NPC = { id: 'npc1', kind: 'npc', lord: null } as unknown as House;

function setup(): {
  deps: DevWorldMapDeps;
  vassalages: InMemoryVassalages;
  wars: InMemoryWars;
  caravans: InMemoryCaravans;
  reports: InMemoryWorldReports;
} {
  const caravans = new InMemoryCaravans();
  caravans.rows = [
    { cell: { x: 1, y: 2 }, settlementId: 's1', weatherSeed: null, villages: [] },
    { cell: { x: 4, y: 5 }, settlementId: 's2', weatherSeed: null, villages: [] },
  ];
  caravans.tolls.set('1,2', 3);
  const reports = new InMemoryWorldReports();
  reports.settlements.push(
    {
      cell: { x: 1, y: 2 },
      houseId: 'own',
      villages: [{ id: 'v1', name: 'Hrušov', asleep: false }],
    },
    {
      cell: { x: 4, y: 5 },
      houseId: 'npc1',
      villages: [{ id: 'v2', name: 'Lhota', asleep: true }],
    },
  );
  const houses = [OWN, NPC];
  const deps: DevWorldMapDeps = {
    caravans,
    vassalages: new InMemoryVassalages(),
    wars: new InMemoryWars(),
    worldReports: reports,
    houses: {
      activeOf: async (playerId) => (playerId === 'p1' ? OWN : null),
      byId: async (id) => houses.find((h) => h.id === id) ?? null,
    },
    worldDirectory: {
      entriesOf: async (ids) =>
        ids.map(
          (id) =>
            ({
              house: { id, lord: { villageId: 'v1', personId: 7 } },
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
            }) as unknown as DirectoryEntry,
        ),
    },
  };
  return {
    deps,
    caravans,
    reports,
    vassalages: deps.vassalages as InMemoryVassalages,
    wars: deps.wars as InMemoryWars,
  };
}

describe('devWorldMap', () => {
  it('bez devMode odmítne', async () => {
    const { deps } = setup();
    const result = await devWorldMap(deps, {
      devMode: false,
      playerId: 'p1',
      worldSeed: SEED,
      today: 100,
    });
    expect(result).toEqual({ ok: false, reason: WORLD_MAP_DEV_ONLY });
  });

  it('sídla nesou pána, mýto a rod NPC', async () => {
    const { deps } = setup();
    const result = await devWorldMap(deps, {
      devMode: true,
      playerId: 'p1',
      worldSeed: SEED,
      today: 100,
    });
    if (!result.ok) throw new Error(result.reason);
    const [a, b] = result.map.settlements;
    expect(a).toMatchObject({ houseId: 'own', npc: false, tollCoins: 3, lordName: 'Bořivoj' });
    expect(a?.villages).toEqual([{ id: 'v1', name: 'Hrušov', asleep: false }]);
    expect(b).toMatchObject({ houseId: 'npc1', npc: true, tollCoins: 0 });
  });

  it('sídla nesou vztah k vlastnímu rodu: vlastní, vazal, pán, nepřítel, hráč, NPC', async () => {
    const { deps, reports, vassalages, wars } = setup();
    const extra = ['vas', 'lrd', 'foe', 'oth'];
    extra.forEach((houseId, i) => {
      reports.settlements.push({
        cell: { x: 10 + i, y: 0 },
        houseId,
        villages: [{ id: `x${i}`, name: `Ves${i}`, asleep: false }],
      });
    });
    (deps.caravans as InMemoryCaravans).rows.push(
      ...extra.map((_, i) => ({
        cell: { x: 10 + i, y: 0 },
        settlementId: `sx${i}`,
        weatherSeed: null,
        villages: [],
      })),
    );
    const terms = {} as never;
    const base = { terms, origin: 'negotiation' as const, sinceAt: new Date(), sinceDay: 1 };
    await vassalages.create({ lordHouseId: 'own', vassalHouseId: 'vas', ...base });
    await vassalages.create({ lordHouseId: 'lrd', vassalHouseId: 'own', ...base });
    await wars.start({
      houses: ['own', 'foe'],
      startedAt: new Date(),
      startedDay: 1,
      how: 'declared',
    });
    const result = await devWorldMap(deps, {
      devMode: true,
      playerId: 'p1',
      worldSeed: SEED,
      today: 100,
    });
    if (!result.ok) throw new Error(result.reason);
    const byHouse = new Map(result.map.settlements.map((s) => [s.houseId, s.relation]));
    expect(byHouse.get('own')).toBe('own');
    expect(byHouse.get('vas')).toBe('vassal');
    expect(byHouse.get('lrd')).toBe('lord');
    expect(byHouse.get('foe')).toBe('enemy');
    expect(byHouse.get('npc1')).toBe('npc');
  });

  it('karavany mají políčko bodu', async () => {
    const { deps, caravans } = setup();
    const point = caravanGatePoint(SEED, 0);
    if (point === null) throw new Error('bez brány');
    caravans.caravans.set('c1', {
      key: 'c1',
      fromGate: 0,
      toGate: 1,
      plan: { legs: [] } as never,
      leg: 0,
      at: point,
      milliDay: 0,
    });
    const result = await devWorldMap(deps, {
      devMode: true,
      playerId: 'p1',
      worldSeed: SEED,
      today: 100,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.map.caravans).toMatchObject([{ key: 'c1', cell: caravanPointCell(SEED, point) }]);
    expect(result.map.caravans[0]?.cell).not.toBeNull();
  });

  it('karavana na stezce jede ze středu předchozí mapy do středu cílové', async () => {
    const { deps, caravans } = setup();
    const gate = caravanGatePoint(SEED, 0);
    if (gate?.kind !== 'trail') throw new Error('bez brány');
    const point: CaravanPoint = { ...gate, index: gate.index + (gate.forward ? 1 : -1) };
    const milliDay = 100_000;
    const row = {
      key: 'c1',
      fromGate: 0,
      toGate: 1,
      plan: { legs: [] } as never,
      leg: 0,
      at: point,
      milliDay,
    };
    caravans.caravans.set('c1', row);
    const input = { devMode: true, playerId: 'p1', worldSeed: SEED, today: 100 };
    const result = await devWorldMap(deps, input);
    if (!result.ok) throw new Error(result.reason);
    const [c] = result.map.caravans;
    expect(c?.from).toEqual(caravanPointCell(SEED, gate));
    expect(c?.cell).toEqual(caravanPointCell(SEED, point));
    const stay = CARAVAN_MAP_MILLI_DAYS;
    expect(c?.departMilliDay).toBe(Math.round((mapEnterBefore(stay, milliDay) + milliDay) / 2));
    expect(c?.arriveMilliDay).toBe(Math.round(milliDay + mapMilliDaysAt(stay, milliDay) / 2));
    expect(c!.departMilliDay).toBeLessThan(milliDay);
    expect(c!.arriveMilliDay).toBeGreaterThan(milliDay);
    // čeká u brodu: stojí na předchozí mapě
    caravans.caravans.set('c1', { ...row, waitUntil: 200 });
    const waiting = await devWorldMap(deps, input);
    if (!waiting.ok) throw new Error(waiting.reason);
    expect(waiting.map.caravans[0]).toMatchObject({
      from: null,
      cell: caravanPointCell(SEED, gate),
    });
  });

  it('znalost: vlastní rod, s houseId cizí, hráč bez rodu null', async () => {
    const { deps, reports } = setup();
    const report: CellReport = { cell: { x: 1, y: 2 }, day: 3, source: 'near', settlement: null };
    await reports.merge('own', [report]);
    await reports.merge('npc1', [{ ...report, day: 9 }]);
    const base = { devMode: true, worldSeed: SEED, today: 100 };
    const own = await devWorldMap(deps, { ...base, playerId: 'p1' });
    const other = await devWorldMap(deps, { ...base, playerId: 'p1', houseId: 'npc1' });
    const none = await devWorldMap(deps, { ...base, playerId: 'p2' });
    if (!own.ok || !other.ok || !none.ok) throw new Error('chyba');
    expect(own.map.knowledge).toEqual({ houseId: 'own', reports: [report] });
    expect(other.map.knowledge?.reports[0]?.day).toBe(9);
    expect(none.map.knowledge).toBeNull();
  });
});
