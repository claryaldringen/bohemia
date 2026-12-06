import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD, dayIndexOf, realTimeOfMilliDay } from '../../domain/calendar';
import type { GridCell } from '../../domain/village/people/world-grid';
import type { TravelLegMap, TravelParty } from '../../domain/world';
import type { MerchantCaravan } from '../caravans';
import { caravansOnCell } from '../caravans-on-cell';
import type { TravelLegRecord } from '../travel-legs';
import {
  travellersOnCell,
  travellersOnPlayerVillage,
  type TravellersOnCellDeps,
} from '../travellers-on-cell';
import type { VillageStamp } from '../villages';
import { caravanOnMiddleMap } from './caravan-on-map';
import { InMemoryCaravans } from './in-memory-caravans';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryTravel } from './in-memory-travel';

// Kdo právě jde mapou (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo – Úloha 8):
// karavany kupců světa karavan a nohy registru cest na mapě ve skutečném okamžiku (hodiny světa).

const SEED = 1;
const WORLD = OFFICIAL_WORLD;
const START = dayIndexOf({ year: 600, month: 1, day: 1 });
const M = (START + 10) * 1000;
const at = (milliDay: number): number => realTimeOfMilliDay(milliDay, WORLD);
const PARTY: TravelParty = { people: 4, carts: 1, cattle: 2, horses: 1 };

function leg(key: string, maps: TravelLegMap[], expeditionId?: number): TravelLegRecord {
  return {
    key,
    kind: 'market',
    homeVillageId: 'v-home',
    ...(expeditionId !== undefined ? { expeditionId } : {}),
    maps,
    party: { ...PARTY },
  };
}

function deps(
  caravans: readonly MerchantCaravan[],
  legs: readonly TravelLegRecord[],
): TravellersOnCellDeps {
  const store = new InMemoryCaravans();
  for (const c of caravans) store.caravans.set(c.key, structuredClone(c));
  const travel = new InMemoryTravel();
  for (const l of legs) travel.legs.set(l.key, structuredClone(l));
  return { caravans: store, travel, worldSeed: SEED, world: WORLD };
}

describe('travellersOnCell', () => {
  const { cells, k, caravan } = caravanOnMiddleMap(SEED);
  const a = cells[k - 2]!;
  const b = cells[k - 1]!;
  const c = cells[k]!;

  it('karavana i výprava registru na téže mapě', async () => {
    const trip = leg(
      'trip:7:there',
      [
        { cell: a, enter: M - 3000, exit: M - 1000 },
        { cell: b, enter: M - 1000, exit: M + 4000 },
        { cell: c, enter: M + 4000, exit: M + 6000 },
      ],
      7,
    );
    const d = deps([caravan(M)], [trip]);
    const now = at(M - 500);
    const [merchant] = await caravansOnCell(d, b, now);
    expect(merchant).toBeDefined();
    expect(await travellersOnCell(d, b, now)).toEqual([
      { kind: 'caravan', ...merchant },
      {
        key: 'trip:7:there',
        kind: 'market',
        prev: a,
        next: c,
        enterMs: at(M - 1000),
        exitMs: at(M + 4000),
        waiting: false,
        party: PARTY,
        homeVillageId: 'v-home',
        expeditionId: 7,
      },
    ]);
  });

  it('noha mimo okno ani objetá mapa nejsou', async () => {
    const past = leg('past:there', [
      { cell: a, enter: M - 3000, exit: M - 2000 },
      { cell: b, enter: M - 2000, exit: M - 600 },
    ]);
    const detour = leg('toll:there', [
      { cell: a, enter: M - 3000, exit: M - 1000 },
      { cell: b, enter: M - 1000, exit: M + 4000, detour: true },
      { cell: c, enter: M + 4000, exit: M + 6000 },
    ]);
    const d = deps([], [past, detour]);
    expect(await travellersOnCell(d, b, at(M - 500))).toEqual([]);
    // na mapě před objížďkou noha je – dalším krokem jde na objetou mapu
    const [before] = await travellersOnCell(d, a, at(M - 1500));
    expect(before).toMatchObject({ key: 'toll:there', prev: null, next: b });
    // svět neběží – nic
    expect(await travellersOnCell(d, b, WORLD.endMs)).toEqual([]);
  });

  it('čeká u brodu – waiting do enterMs', async () => {
    const ford = leg('ford:there', [
      { cell: a, enter: M - 3000, exit: M - 1000 },
      { cell: b, enter: M + 200, exit: M + 3000, waitFrom: M - 1000 },
    ]);
    const d = deps([], [ford]);
    const [waiting] = await travellersOnCell(d, b, at(M - 500));
    expect(waiting).toMatchObject({ waiting: true, enterMs: at(M + 200), prev: a, next: null });
    const [walking] = await travellersOnCell(d, b, at(M + 300));
    expect(walking?.waiting).toBe(false);
  });

  it('výprava končící u nás – next null, vycházející od nás – prev null', async () => {
    const coming = leg('in:there', [
      { cell: a, enter: M - 3000, exit: M - 1000 },
      { cell: b, enter: M - 1000, exit: M + 1000 },
    ]);
    const going = leg('out:back', [
      { cell: b, enter: M - 800, exit: M + 1500 },
      { cell: c, enter: M + 1500, exit: M + 3000 },
    ]);
    const list = await travellersOnCell(deps([], [coming, going]), b, at(M - 500));
    expect(list.map((t) => [t.key, t.prev, t.next])).toEqual([
      ['in:there', a, null],
      ['out:back', null, c],
    ]);
  });
});

describe('travellersOnPlayerVillage', () => {
  const CELL: GridCell = { x: 3, y: 4 };
  const trip = leg('trip:1:there', [{ cell: CELL, enter: M - 1000, exit: M + 1000 }]);
  const stamp = (settlementId: string): VillageStamp => ({
    id: 'v1',
    settlementId,
    name: 'Ves',
    version: 1,
    lastDay: START,
    asleep: false,
  });

  async function setup(
    place: { worldCell: GridCell } | { localCell: GridCell },
    ownerId = 'p1',
  ): Promise<Parameters<typeof travellersOnPlayerVillage>[0]> {
    const settlements = new InMemorySettlements();
    const s = await settlements.createSeat({
      ownerId,
      landscapeSeed: 1,
      layerVersions: {} as never,
      ...place,
    });
    return {
      ...deps([], [trip]),
      settlements,
      villages: { stampsOfVillages: async () => Promise.resolve([stamp(s!.id)]) },
    };
  }

  const input = { playerId: 'p1', villageId: 'v1', nowMs: at(M) };

  it('vlastní ves na mapě světa – kdo jde její mapou', async () => {
    const list = await travellersOnPlayerVillage(await setup({ worldCell: CELL }), input);
    expect(list.map((t) => t.key)).toEqual(['trip:1:there']);
  });

  it('panel karavany – jména domovské vsi a vsi se zastávkou, noha domů', async () => {
    const d = await setup({ worldCell: CELL });
    const home = leg('trip:2:back', [{ cell: CELL, enter: M - 1000, exit: M + 1000 }]);
    const stamps = new Map([
      ['v1', 'Ves'],
      ['v-home', 'Lhota'],
    ]);
    const settlementId = (await d.villages.stampsOfVillages(['v1']))[0]!.settlementId;
    const list = await travellersOnPlayerVillage(
      {
        ...d,
        travel: deps([], [trip, home]).travel,
        villages: {
          stampsOfVillages: async (ids) =>
            Promise.resolve(
              ids.flatMap((id) => {
                const name = stamps.get(id);
                return name ? [{ ...stamp(settlementId), id, name }] : [];
              }),
            ),
        },
      },
      input,
    );
    expect(list.map((t) => [t.key, t.homeName, t.back])).toEqual([
      ['trip:1:there', 'Lhota', undefined],
      ['trip:2:back', 'Lhota', true],
    ]);
  });

  it('cizí ves a odříznutý rod – prázdno', async () => {
    expect(await travellersOnPlayerVillage(await setup({ worldCell: CELL }, 'p2'), input)).toEqual(
      [],
    );
    expect(await travellersOnPlayerVillage(await setup({ localCell: CELL }), input)).toEqual([]);
  });
});
