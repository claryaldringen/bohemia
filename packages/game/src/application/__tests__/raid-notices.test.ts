import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import type { Dwelling, VillageState } from '../../domain/village';
import { DAY, trackedVillage, type KinSpec } from '../../domain/village/__tests__/kin-fixtures';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import type { GridCell } from '../../domain/village/people/world-grid';
import type { TidingFact } from '../../domain/world/tidings';
import { advanceWorldStep, type WorldStepDeps } from '../advance-world';
import type { LandscapeSource } from '../settlements';
import { updateVillage } from '../update-village';
import { InMemoryPlayerLock } from './in-memory-locks';
import { InMemoryNotices } from './in-memory-notices';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryTimeOffsets } from './in-memory-time-offsets';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWorldQueue } from './in-memory-world-queue';

// Upozornění o přepadení karavany (news.md – Co hráč vidí; Martin 8. 12. 2026: „Chci upozornění -
// to že někdo přepadl karavanu je důležitá věc, která se musí řešit“): trvalé v Upozorněních,
// jednou za přepadení na hráče – píše ho dopočet vsi, kde ves zprávu poprvé uslyší.

const landscape = makeLandscape({ size: 48 });
const landscapes: LandscapeSource = { landscapeOf: () => landscape };
const house = (id: number, x: number, z: number): Dwelling => ({
  id,
  type: 'zemnice',
  builtDay: 0,
  condition: 1,
  position: { x, z, rotation: 0 },
});
const FAMILY: KinSpec[] = [
  { id: 10, age: 40, sex: 'male', spouse: 11 },
  { id: 11, age: 36, sex: 'female', spouse: 10 },
];
const fresh = (): VillageState => ({
  ...trackedVillage(FAMILY, [house(1, -200, -200)], { storesKg: 2000 }),
  lastDay: DAY,
});
const RAID: GridCell = { x: 7, y: 10 };
const raidFact = (day = DAY - 3): TidingFact => ({ kind: 'raid', cell: RAID, day });

class World {
  readonly settlements = new InMemorySettlements();
  readonly villages = new InMemoryVillages();
  readonly notices = new InMemoryNotices();
  private seeds = 0;

  constructor() {
    this.villages.raidNotices = { settlements: this.settlements, notices: this.notices };
  }

  /** Ves hráče na vlastní mapě světa `cell`. */
  async village(playerId: string, name: string, cell: GridCell): Promise<string> {
    const settlement = (await this.settlements.create({
      ownerId: playerId,
      landscapeSeed: 11 + this.seeds++,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: cell,
    }))!;
    return (await this.villages.add(settlement.id, name, fresh())).id;
  }

  /** Zpráva o přepadení do schránky vsi na den `day` (kupci, uprchlík…). */
  async hear(villageId: string, day: number, fact = raidFact()): Promise<void> {
    await this.villages.inbox.post({
      villageId,
      day,
      ref: `tiding:${villageId}:${day}`,
      body: { kind: 'tidings', tidings: [fact], source: 'merchants' },
    });
  }

  async load(villageId: string, day: number): Promise<void> {
    const result = await updateVillage(this.villages, villageId, day, landscape, (state) => ({
      ok: true,
      state,
    }));
    if (!result.ok) throw new Error(result.reason);
  }

  of(playerId: string): InMemoryNotices['notices'] {
    return this.notices.notices.filter((n) => n.playerId === playerId);
  }
}

describe('upozornění o přepadení karavany', () => {
  it('první slyšení – jedno trvalé upozornění se vsí, místem a dnem, kdy ji zpráva došla', async () => {
    const w = new World();
    const lipnice = await w.village('p1', 'Lipnice', { x: 10, y: 10 });
    await w.hear(lipnice, DAY + 2);
    await w.load(lipnice, DAY + 5);
    expect(w.of('p1')).toEqual([
      expect.objectContaining({
        playerId: 'p1',
        kind: 'caravan-raid',
        gameDay: DAY + 2,
        payload: {
          villageId: lipnice,
          name: 'Lipnice',
          cell: RAID,
          day: DAY - 3,
          home: { x: 10, y: 10 },
        },
      }),
    ]);
  });

  it('opakované slyšení – další den i jiná ves téhož hráče nic nepřidá', async () => {
    const w = new World();
    const lipnice = await w.village('p1', 'Lipnice', { x: 10, y: 10 });
    const dub = await w.village('p1', 'Dub', { x: 11, y: 10 });
    await w.hear(lipnice, DAY + 2);
    await w.load(lipnice, DAY + 3);
    await w.hear(lipnice, DAY + 4);
    await w.load(lipnice, DAY + 6);
    await w.hear(dub, DAY + 5);
    await w.load(dub, DAY + 6);
    expect(w.of('p1').map((n) => n.payload.villageId)).toEqual([lipnice]);
    // jiné přepadení je nové upozornění
    await w.hear(dub, DAY + 7, { kind: 'raid', cell: { x: 12, y: 9 }, day: DAY + 1 });
    await w.load(dub, DAY + 8);
    expect(w.of('p1').map((n) => n.payload.name)).toEqual(['Lipnice', 'Dub']);
  });

  it('dva hráči – každý jedno', async () => {
    const w = new World();
    const lipnice = await w.village('p1', 'Lipnice', { x: 10, y: 10 });
    const kamyk = await w.village('p2', 'Kamýk', { x: 4, y: 10 });
    await w.hear(lipnice, DAY + 2);
    await w.hear(kamyk, DAY + 3);
    await w.load(lipnice, DAY + 5);
    await w.load(kamyk, DAY + 5);
    await w.load(kamyk, DAY + 6);
    expect(w.of('p1')).toHaveLength(1);
    expect(w.of('p2')).toHaveLength(1);
    expect(w.of('p2')[0]!.payload).toMatchObject({ name: 'Kamýk', home: { x: 4, y: 10 } });
  });

  it('ves bez nové zprávy – nic; úložiště bez upozornění (kalibrace) dopočítá jako dřív', async () => {
    const w = new World();
    const lipnice = await w.village('p1', 'Lipnice', { x: 10, y: 10 });
    await w.load(lipnice, DAY + 5);
    expect(w.notices.notices).toEqual([]);
    delete w.villages.raidNotices;
    await w.hear(lipnice, DAY + 6);
    await w.load(lipnice, DAY + 8);
    expect(w.notices.notices).toEqual([]);
  });

  it('hráč offline – worker dopočítá ves, zpráva dojde a upozornění čeká nepřečtené', async () => {
    const w = new World();
    const lipnice = await w.village('p1', 'Lipnice', { x: 10, y: 10 });
    await w.hear(lipnice, DAY + 2);
    const deps: WorldStepDeps = {
      settlements: w.settlements,
      villages: w.villages,
      landscapes,
      worldSeed: 4242,
      locks: new InMemoryPlayerLock(),
      queue: new InMemoryWorldQueue(w.settlements, w.villages, new InMemoryTimeOffsets()),
    };
    await advanceWorldStep(deps, { worldDay: DAY + 5, stepDays: 10, limit: 10 });
    expect(w.villages.records.get(lipnice)!.state.lastDay).toBe(DAY + 5);
    const unread = await w.notices.takeUnread('p1', 20);
    expect(unread.map((n) => [n.kind, n.payload.name])).toEqual([['caravan-raid', 'Lipnice']]);
  });
});
