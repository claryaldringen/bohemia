import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { dwelling, kin, village } from '../../domain/village/__tests__/kin-fixtures';
import type { VillageState } from '../../domain/village/types';
import type { GridCell } from '../../domain/village/people/world-grid';
import { msOfTick, tickOfMs } from '../../domain/war';
import { land, palisade } from '../../domain/war/__tests__/battle-fixtures';
import { raidHost, SUMMER, world } from '../../domain/war/__tests__/war-fixtures';
import {
  alarmAwaitsPlayer,
  commandAlarm,
  villageAlarmView,
  type CommandAlarmDeps,
} from '../alarm-view';
import { newJourney } from '../../domain/war/journey';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryHouses } from './in-memory-houses';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';

// Pohled na varování a příkazy obránce (war.md – Varování, poslové a útěk do hradiště; plán
// 2026-11-09 – Úloha 12). Ves A hráče p2 (políčko 1, 0) má dům u východního okraje mapy
// (x = 800 m) a hájek severně od něj; hradiště C pána p3 (2, 0) s palisádou, ves D (2, 1) v doméně
// C. Vojsko p1 viděli na mapě A – daleko na západě (stihnou), nebo u domu (nestihnou).

const A: GridCell = { x: 1, y: 0 };
const C: GridCell = { x: 2, y: 0 };
const D: GridCell = { x: 2, y: 1 };
const HOME = { x: 800, z: 0 };
const NO_HERD = { sheep: 0, goat: 0, pig: 0, cow: 0 };
const grove = (tx: number, ty: number): boolean => tx >= 114 && tx <= 117 && ty >= 66 && ty <= 69;

/** Ves A: vesničan 30 let (výchozí posel), muž rodu Bořek, ženy a děti, zásoby a stádo. */
function villageA(): VillageState {
  return village(
    [
      kin({ id: 1, age: 30, sex: 'male' }, SUMMER),
      { ...kin({ id: 2, age: 35, sex: 'male' }, SUMMER), line: true, name: 'Bořek' },
      kin({ id: 3, age: 30, sex: 'female' }, SUMMER),
      kin({ id: 4, age: 10, sex: 'male' }, SUMMER),
    ],
    [{ ...dwelling(1), position: { ...HOME, rotation: 0 } }],
    {
      lastDay: SUMMER - 1,
      storesKg: 300,
      livestock: { herds: { ...NO_HERD, sheep: 10 }, young: { ...NO_HERD } },
    },
  );
}

const villageC = (): VillageState =>
  village(
    [kin({ id: 1, age: 20, sex: 'male' }, SUMMER), kin({ id: 2, age: 25, sex: 'male' }, SUMMER)],
    [dwelling(1)],
    { lastDay: SUMMER - 1, fortifications: [palisade(true)] },
  );

interface World {
  deps: CommandAlarmDeps;
  villages: InMemoryVillages;
  a: string;
  c: string;
  d: string;
}

interface Setup {
  /** Kde vojsko viděli (x na mapě A). */
  seenX?: number;
  /** Kandidáti hradišť zapsaní tažením (bez – žádné). */
  hosts?: boolean;
  /** Ves A o vojsku ví (jinak vesničan ještě běží). */
  warned?: boolean;
  /** Stav A navíc (útěk). */
  a?: (state: VillageState) => VillageState;
  /** Hradiště C od západu (od vsi A) odřízne hustý les – pás 600 m (cesta do hradiště nevede). */
  cut?: boolean;
}

async function setup(o: Setup = {}): Promise<World> {
  const houses = new InMemoryHouses();
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  for (const playerId of ['p1', 'p2', 'p3', 'p7']) {
    await houses.create({ playerId, kind: 'player', createdAt: new Date(0) });
  }
  const seat = async (ownerId: string, cell: GridCell): Promise<string> =>
    (await settlements.create({
      ownerId,
      landscapeSeed: 1,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: cell,
    }))!.id;
  const stateA = (o.a ?? ((s: VillageState) => s))(villageA());
  const a = (await villages.add(await seat('p2', A), 'Vlkov', stateA)).id;
  const c = (await villages.add(await seat('p3', C), 'Hradec', villageC())).id;
  const d = (
    await villages.add(
      await seat('p3', D),
      'Dub',
      village([kin({ id: 1, age: 40, sex: 'female' }, SUMMER)], [dwelling(1)]),
    )
  ).id;
  const maps: Record<string, string[]> = { '1,0': [a], '2,0': [c], '2,1': [d] };
  const deps: CommandAlarmDeps = {
    houses,
    settlements,
    villages,
    cells: {
      mapOf: (cell) =>
        Promise.resolve({
          landscape: land(
            cell.x === A.x && cell.y === A.y
              ? grove
              : o.cut && cell.x === C.x && cell.y === C.y
                ? (tx) => tx < 40
                : undefined,
          ),
          obstacles: null,
          villageIds: maps[`${cell.x},${cell.y}`] ?? [],
        }),
    },
    world,
    alarmOwners: {
      domainOf: (villageId) => Promise.resolve(villageId === c ? [{ villageId: d, cell: D }] : []),
    },
  };
  return { deps, villages, a, c, d };
}

const view = (w: World, playerId = 'p2', villageId = w.a) =>
  villageAlarmView(w.deps, { playerId, villageId, today: SUMMER });

describe('varování ve výpravě útočníka (plán 2026-12-06-groups – Úloha B5)', () => {
  /** Totéž varování vsi A jako u tažení, jen ve výpravě `j1` hráče p1 (skupina na mapě A). */
  async function withJourney(
    decided?: 'player' | 'steward',
  ): Promise<{ w: World; journeys: InMemoryJourneys; now: number }> {
    const w = await setup();
    const s = raidHost({ target: { villageId: w.a, cell: { ...A }, pos: { x: 700, z: 0 } } });
    const j = newJourney(
      {
        id: 'j1',
        seed: 7,
        playerId: 'p1',
        houseId: 'h1',
        home: { villageId: 'lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } },
        recruits: [
          { ref: { villageId: 'lhota', personId: 1 }, lord: true, strength: 1, fight: 50 },
        ],
        startMs: msOfTick(s.tick, world),
      },
      world,
    );
    for (const g of j.groups) g.cell = { ...A };
    j.alarm = {
      villages: [
        {
          villageId: w.a,
          owner: { playerId: 'p2', npc: false, houseId: 'h2' },
          seenTick: j.tick,
          seenAt: { cell: { ...A }, pos: { x: -900, z: 0 } },
          warnTick: j.tick,
          by: 'villager',
          hosts: [w.c],
          ...(decided ? { decided } : {}),
        },
      ],
      messengers: [],
      flights: [],
      nextRef: 0,
    };
    const journeys = new InMemoryJourneys();
    await journeys.create(j);
    w.deps = { ...w.deps, journeys };
    return { w, journeys, now: msOfTick(j.tick, world) + 10 };
  }

  it('pohled obránce čte varování z výpravy – volby jdou, bílá vlajka ne', async () => {
    const { w } = await withJourney();
    const v = await view(w);
    expect(v).toMatchObject({ campaignId: 'j1', warned: true });
    expect(v?.options.forest.blocked).toBeNull();
    expect(v?.yieldLord).toBeNull();
  });

  it('ves čeká na rozhodnutí, dokud za ni nikdo nerozhodl (záložka Upozornění)', async () => {
    const { w } = await withJourney();
    const input = { playerId: 'p2', villageId: w.a };
    expect(await alarmAwaitsPlayer(w.deps, input)).toBe(true);
    // cizí hráč ani ves bez varování nečekají
    expect(await alarmAwaitsPlayer(w.deps, { ...input, playerId: 'p1' })).toBe(false);
    expect(await alarmAwaitsPlayer(w.deps, { ...input, villageId: w.c })).toBe(false);
    for (const decided of ['player', 'steward'] as const) {
      const done = await withJourney(decided);
      expect(await alarmAwaitsPlayer(done.w.deps, { ...input, villageId: done.w.a })).toBe(false);
    }
  });

  it('příkaz obránce jde jako záměr do výpravy útočníka (takt teď + 2)', async () => {
    const { w, journeys, now } = await withJourney();
    const flee = await commandAlarm(w.deps, {
      playerId: 'p2',
      villageId: w.a,
      command: { kind: 'flee', mode: 'forest' },
      today: SUMMER,
      nowMs: now,
    });
    expect(flee).toEqual({ ok: true, campaignId: 'j1' });
    expect(journeys.intents).toEqual([
      expect.objectContaining({
        journeyId: 'j1',
        tick: tickOfMs(now, world) + 2,
        byPlayer: 'p2',
        body: { kind: 'alarm', alarm: { kind: 'alarm-flee', village: w.a, mode: 'forest' } },
      }),
    ]);
    const lord = await commandAlarm(w.deps, {
      playerId: 'p2',
      villageId: w.a,
      command: { kind: 'yield-lord' },
      today: SUMMER,
      nowMs: now,
    });
    expect(lord.ok).toBe(false);
    expect(journeys.intents).toHaveLength(1);
  });
});
