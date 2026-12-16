import { describe, expect, it } from 'vitest';
import { STEWARD } from '../../domain/village/rules/rules-steward';
import { dayIndexOf } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { TRAVEL_MAP_MILLI_DAYS, skeletonSlice, trailStops } from '../../domain/world';
import {
  departWithSon,
  isVillageTravelling,
  newSteward,
  failStewardDeparture,
  pendingStewardDepartures,
  stewardDepartureOrigin,
  type Dwelling,
  type Position,
  type StewardDeparture,
  type VillageState,
} from '../../domain/village';
import { trackedVillage } from '../../domain/village/__tests__/kin-fixtures';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { settlementLandscape } from '../enter-game';
import { loadVillage } from '../load-village';
import {
  settleStewardDepartures,
  settleStewardDeparturesSafely,
} from '../settle-steward-departures';
import type { LandscapeSource, SeedSource, WorldCell } from '../settlements';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryTravel } from './in-memory-travel';
import { InMemorySettlements } from './in-memory-settlements';
import { merchantStopsFromSkeleton } from './merchant-stops';
import { InMemoryVillages } from './in-memory-villages';

const PLAYER = 'hrac-1';
const DAY = dayIndexOf({ year: 600, month: 8, day: 31 });
const landscape = makeLandscape({ size: 48 });
const landscapes: LandscapeSource = { landscapeOf: () => landscape };
const at = (x: number, z: number): Position => ({ x, z, rotation: 0 });
const seeds = (): SeedSource => {
  let next = 4242;
  return { nextSeed: () => next++ };
};
const house = (id: number, x: number, z: number): Dwelling => ({
  id,
  type: 'zemnice',
  builtDay: 0,
  condition: 1,
  position: at(x, z),
});

/**
 * Mateřská ves se správcem na políčku `home`, ze které 31. 8. odešel syn Bořivoj (30) – záznam
 * schránky s cílem `dwelling` (tady), jinak nová mapa na sever.
 */
async function world(
  dwelling?: Position,
  home: WorldCell = { x: 0, y: 0 },
): Promise<{
  deps: {
    settlements: InMemorySettlements;
    villages: InMemoryVillages;
    seeds: SeedSource;
    worldSeed: number;
    landscapes: LandscapeSource;
  };
  villageId: string;
  seatId: string;
}> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const seat = (await settlements.createSeat({
    ownerId: PLAYER,
    landscapeSeed: 11,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: home,
  }))!;
  const s = trackedVillage(
    [
      { id: 10, age: 60, sex: 'male', spouse: 11 },
      { id: 11, age: 55, sex: 'female', spouse: 10 },
      { id: 20, age: 30, sex: 'male', spouse: 21, father: 10, mother: 11, home: 2 },
      { id: 21, age: 28, sex: 'female', spouse: 20, home: 2 },
      { id: 30, age: 24, sex: 'male', spouse: 31, father: 10, mother: 11, home: 3 },
      { id: 31, age: 22, sex: 'female', spouse: 30, home: 3 },
    ],
    [house(1, -200, -200), house(2, -160, -200), house(3, -200, -160)],
    { storesKg: 2000, steward: newSteward(DAY, true) },
  );
  for (const p of s.people) {
    if (p.id === 20) p.mainWifeSon = true;
    if (p.id === 20) p.name = 'Bořek';
    if (p.id === 30) p.name = 'Bořivoj';
  }
  s.lastDay = DAY;
  const departed = departWithSon(s, DAY, 30, { villageName: 'Lhota' });
  const record: StewardDeparture = {
    id: DAY,
    sonId: 30,
    seed: 99,
    name: 'Lhota',
    // starší záznam (před pravidlem jedna ves, jedna mapa) nesl místo na téže mapě
    ...(dwelling ? ({ dwelling } as Partial<StewardDeparture>) : {}),
    directions: [{ direction: 'N', travelDays: 2 }],
    settlers: departed.settlers,
  };
  const mother: VillageState = {
    ...departed.state,
    steward: { ...departed.state.steward!, departures: [record] },
  };
  const added = await villages.add(seat.id, 'Libice', mother);
  return {
    deps: { settlements, villages, seeds: seeds(), worldSeed: 4242, landscapes },
    villageId: added.id,
    seatId: seat.id,
  };
}

const withOrigin = (villages: InMemoryVillages): VillageState[] =>
  [...villages.records.values()].map((r) => r.state).filter((s) => s.origin !== undefined);

describe('settleStewardDepartures – hráčův muž', () => {
  it('odejde-li hráčův muž se synem na novou mapu, jeho ves je nová ves', async () => {
    const { deps, villageId } = await world();
    const houses = new InMemoryHouses();
    const house = await houses.create({ playerId: PLAYER, kind: 'player', createdAt: new Date(0) });
    await houses.setLord(house.id, { villageId, personId: 30 });
    const settled = await settleStewardDepartures(
      { ...deps, houses },
      { playerId: PLAYER, villageId },
    );
    expect((await houses.activeOf(PLAYER))?.lord).toEqual({
      villageId: settled[0]!.id,
      personId: 30,
    });
  });

  it('hráčův muž zůstal v mateřské vsi: beze změny', async () => {
    const { deps, villageId } = await world();
    const houses = new InMemoryHouses();
    const house = await houses.create({ playerId: PLAYER, kind: 'player', createdAt: new Date(0) });
    await houses.setLord(house.id, { villageId, personId: 10 });
    await settleStewardDepartures({ ...deps, houses }, { playerId: PLAYER, villageId });
    expect((await houses.activeOf(PLAYER))?.lord).toEqual({ villageId, personId: 10 });
  });
});

describe('settleStewardDepartures – noha syna v registru cest', () => {
  it('syn jde starou mapou za milli směru, mapa ve směru bez času', async () => {
    const { deps, villageId } = await world();
    deps.villages.edit(villageId, (state: VillageState) => {
      state.steward!.departures![0]!.directions = [{ direction: 'N', travelDays: 3, milli: 2400 }];
    });
    const travel = new InMemoryTravel();
    const settled = await settleStewardDepartures(
      { ...deps, travel },
      { playerId: PLAYER, villageId },
    );
    const village = settled[0]!;
    expect(village.state.journey).toMatchObject({ departedDay: DAY, arrivalDay: DAY + 3 });
    const leg = travel.legs.get(`migration:${village.id}:there`);
    expect(leg).toMatchObject({ kind: 'migration', homeVillageId: villageId });
    expect(leg!.party.people).toBe(village.state.people.length);
    expect(leg!.maps).toEqual([
      { cell: { x: 0, y: 0 }, enter: DAY * 1000, exit: DAY * 1000 + 2400 },
      { cell: { x: 0, y: 1 }, enter: DAY * 1000 + 2400, exit: DAY * 1000 + 2400 },
    ]);
  });

  it('řeka ve směru, ves o políčko dál: noha končí na políčku vsi, mapa mezi nimi celá', async () => {
    // seed světa 4242: severně od (−5, 1) vede políčkem (−5, 2) řeka kostry a vedle výchozí mapy
    // není políčko bez ní – ves syna vznikne na (−5, 3) (`sonCellNear`)
    const { deps, villageId } = await world(undefined, { x: -5, y: 1 });
    deps.villages.edit(villageId, (state: VillageState) => {
      state.steward!.departures![0]!.directions = [{ direction: 'N', travelDays: 3, milli: 2400 }];
    });
    const travel = new InMemoryTravel();
    const village = (
      await settleStewardDepartures({ ...deps, travel }, { playerId: PLAYER, villageId })
    )[0]!;
    expect((await deps.settlements.find(village.settlementId))!.worldCell).toEqual({ x: -5, y: 3 });
    const start = DAY * 1000;
    const across = start + 2400 + TRAVEL_MAP_MILLI_DAYS;
    expect(travel.legs.get(`migration:${village.id}:there`)!.maps).toEqual([
      { cell: { x: -5, y: 1 }, enter: start, exit: start + 2400 },
      { cell: { x: -5, y: 2 }, enter: start + 2400, exit: across },
      { cell: { x: -5, y: 3 }, enter: across, exit: across },
    ]);
    // 31. 8. bez sněhu: dny = tisíciny celé cesty nahoru
    expect(village.state.journey).toMatchObject({
      direction: 'N',
      departedDay: DAY,
      arrivalDay: DAY + Math.ceil((2400 + TRAVEL_MAP_MILLI_DAYS) / 1000),
    });
  });

  it('řeka ve směru, ves vedle jiným směrem: cesta, dny a směr toho směru ze záznamu', async () => {
    // seed světa 4242: severně od (−6, 0) vede políčkem (−6, 1) řeka kostry – ves syna vznikne
    // na (−5, 1), severovýchodně
    const { deps, villageId } = await world(undefined, { x: -6, y: 0 });
    deps.villages.edit(villageId, (state: VillageState) => {
      state.steward!.departures![0]!.directions = [
        { direction: 'N', travelDays: 3, milli: 2400 },
        { direction: 'NE', travelDays: 4, milli: 3500 },
      ];
    });
    const travel = new InMemoryTravel();
    const village = (
      await settleStewardDepartures({ ...deps, travel }, { playerId: PLAYER, villageId })
    )[0]!;
    expect((await deps.settlements.find(village.settlementId))!.worldCell).toEqual({ x: -5, y: 1 });
    const start = DAY * 1000;
    expect(travel.legs.get(`migration:${village.id}:there`)!.maps).toEqual([
      { cell: { x: -6, y: 0 }, enter: start, exit: start + 3500 },
      { cell: { x: -5, y: 1 }, enter: start + 3500, exit: start + 3500 },
    ]);
    expect(village.state.journey).toMatchObject({ direction: 'NE', arrivalDay: DAY + 4 });
  });

  it('starší záznam bez milli – dojede podle dnů, do registru se nezapíše', async () => {
    const { deps, villageId } = await world();
    const travel = new InMemoryTravel();
    const settled = await settleStewardDepartures(
      { ...deps, travel },
      { playerId: PLAYER, villageId },
    );
    expect(settled[0]!.state.journey).toMatchObject({ arrivalDay: DAY + 2 });
    expect(travel.legs.size).toBe(0);
  });
});

describe('settleStewardDepartures – vybavení schránky', () => {
  it('starší záznam s místem na téže mapě jde taky na novou mapu – sídlo má jednu ves', async () => {
    const { deps, villageId, seatId } = await world(at(200, 200));
    const settled = await settleStewardDepartures(deps, { playerId: PLAYER, villageId });
    expect(settled).toHaveLength(1);
    const village = settled[0]!;
    expect(village.settlementId).not.toBe(seatId);
    expect(village.name).toBe('Lhota');
    expect(village.state.origin).toBe(stewardDepartureOrigin(villageId, DAY));
    // ves syna si pamatuje mateřskou ves (plán rodokmenu, Úloha 2)
    expect(village.state.foundedFrom?.villageId).toBe(villageId);
    const ids = village.state.people.map((p) => p.id);
    expect(Math.max(...ids)).toBeLessThan(village.state.foundedFrom!.firstId);
    expect(isVillageTravelling(village.state)).toBe(true);
    expect(await deps.villages.listBySettlement(seatId)).toHaveLength(1);
    const mother = (await deps.villages.find(villageId))!.state;
    expect(mother.steward?.departures?.[0]).toMatchObject({ id: DAY, villageId: village.id });
    expect(mother.steward?.departures?.[0]?.settlers).toBeUndefined();
    expect(pendingStewardDepartures(mother)).toHaveLength(0);
  });

  it('cizí mapa v prvním směru – správce zkusí další směr ze záznamu', async () => {
    const { deps, villageId } = await world();
    deps.villages.edit(villageId, (state) => {
      const record = state.steward!.departures![0]!;
      record.directions = [
        { direction: 'N', travelDays: 2 },
        { direction: 'E', travelDays: 3 },
      ];
    });
    await deps.settlements.create({
      ownerId: 'cizi-hrac',
      landscapeSeed: 99,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 0, y: 1 },
    });
    const [village] = await settleStewardDepartures(deps, { playerId: PLAYER, villageId });
    expect(village!.state.journey).toMatchObject({ direction: 'E', stewarded: true });
    const settlement = (await deps.settlements.listActive(PLAYER)).find(
      (s) => s.id === village!.settlementId,
    );
    expect(settlement!.worldCell).toEqual({ x: 1, y: 0 });
  });

  it('cizí mapa ve všech směrech – záznam čeká jako dnes', async () => {
    const { deps, villageId } = await world();
    await deps.settlements.create({
      ownerId: 'cizi-hrac',
      landscapeSeed: 99,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 0, y: 1 },
    });
    expect(await settleStewardDepartures(deps, { playerId: PLAYER, villageId })).toEqual([]);
    expect(withOrigin(deps.villages)).toHaveLength(0);
  });

  it('sídlo, které už ves má, ves syna nepřijme (jedna ves, jedna mapa)', async () => {
    const { deps, villageId, seatId } = await world();
    const mother = (await deps.villages.find(villageId))!.state;
    const origin = stewardDepartureOrigin(villageId, DAY);
    expect(await deps.villages.addOnce(seatId, 'Lhota', { ...mother, origin })).toBeNull();
    expect(await deps.villages.listBySettlement(seatId)).toHaveLength(1);
  });

  it('opakované i souběžné volání založí ves právě jednou', async () => {
    const { deps, villageId } = await world();
    const [a, b] = await Promise.all([
      settleStewardDepartures(deps, { playerId: PLAYER, villageId }),
      settleStewardDepartures(deps, { playerId: PLAYER, villageId }),
    ]);
    expect(withOrigin(deps.villages)).toHaveLength(1);
    expect(a[0]?.id ?? b[0]?.id).toBeDefined();
    if (a[0] && b[0]) expect(a[0].id).toBe(b[0].id);
    expect(await settleStewardDepartures(deps, { playerId: PLAYER, villageId })).toEqual([]);
    expect(withOrigin(deps.villages)).toHaveLength(1);
  });

  it('pád mezi založením vsi a značkou v mateřské vsi – ves se podruhé nezaloží', async () => {
    const { deps, villageId } = await world();
    const origin = stewardDepartureOrigin(villageId, DAY);
    const mother = (await deps.villages.find(villageId))!.state;
    const map = await deps.settlements.create({
      ownerId: PLAYER,
      landscapeSeed: 12,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 5, y: 5 },
    });
    const lost = await deps.villages.addOnce(map!.id, 'Lhota', { ...mother, origin });
    const settled = await settleStewardDepartures(deps, { playerId: PLAYER, villageId });
    expect(settled.map((v) => v.id)).toEqual([lost!.id]);
    expect(withOrigin(deps.villages)).toHaveLength(1);
    const marked = (await deps.villages.find(villageId))!.state;
    expect(marked.steward?.departures?.[0]?.villageId).toBe(lost!.id);
  });

  it('nová mapa: lidé na cestě, po příjezdu se ves založí sama', async () => {
    const { deps, villageId } = await world();
    // svět 4242: políčko (0, 1) na severu je suché – ves syna stojí přímo ve směru odchodu
    deps.villages.edit(villageId, (state: VillageState) => {
      state.steward!.departures![0]!.directions = [{ direction: 'N', travelDays: 2 }];
    });
    const [village] = await settleStewardDepartures(deps, { playerId: PLAYER, villageId });
    expect(village).toBeDefined();
    expect(isVillageTravelling(village!.state)).toBe(true);
    expect(village!.state.journey).toMatchObject({
      direction: 'N',
      arrivalDay: DAY + 2,
      stewarded: true,
    });
    const target = (await deps.settlements.listActive(PLAYER)).find(
      (s) => s.id === village!.settlementId,
    );
    expect(target?.worldCell).toEqual({ x: 0, y: 1 });
    const loaded = await loadVillage(deps, { villageId: village!.id, today: DAY + 4, landscape });
    expect(isVillageTravelling(loaded!.state)).toBe(false);
    expect(loaded!.state.dynasty?.lordId).toBe(30);
    expect(loaded!.state.steward?.on).toBe(true);
    expect(loaded!.state.foundedDay).toBe(DAY + 2);
    expect(loaded!.state.foundedFrom).toEqual(village!.state.foundedFrom);
    expect(loaded!.state.foundedFrom?.villageId).toBe(villageId);
  });

  it('nová mapa na stezce (markets.md, Rozhodnutí plánu 4, bod 11): po příjezdu hotová stezka a zastávky kupců', async () => {
    // seed světa 1: políčkem (7, −1) vede stezka bez řeky z jihu na sever (world.md – Kostra světa)
    const worldSeed = 1;
    const cell = { x: 7, y: -1 };
    const { deps, villageId } = await world(undefined, { x: 8, y: -1 });
    deps.villages.edit(villageId, (state) => {
      state.steward!.departures![0]!.directions = [{ direction: 'W', travelDays: 2 }];
    });
    deps.villages.merchantStopsOf = merchantStopsFromSkeleton(deps.settlements, worldSeed);
    const [village] = await settleStewardDepartures(
      { ...deps, worldSeed },
      { playerId: PLAYER, villageId },
    );
    const settlement = (await deps.settlements.listActive(PLAYER)).find(
      (s) => s.id === village!.settlementId,
    )!;
    expect(settlement.worldCell).toEqual(cell);
    expect(settlement.skeleton).toEqual(skeletonSlice(worldSeed, cell));
    const loaded = await loadVillage(deps, {
      villageId: village!.id,
      today: DAY + 4,
      landscape: settlementLandscape(settlement),
    });
    const { state } = loaded!;
    expect(isVillageTravelling(state)).toBe(false);
    expect(state.foundedDay).toBe(DAY + 2);
    expect(state.trails?.map((t) => [t.direction, t.builtDay])).toEqual([
      ['N', DAY + 2],
      ['S', DAY + 2],
    ]);
    expect(state.merchantStops).toEqual(trailStops(worldSeed, cell));
    expect(state.merchantStops).toMatchObject([{ key: '0,-1,N', index: 13, length: 30 }]);
    // čas: krajina s překážkami a založení (CPU) – pod zátěží stroje přes výchozí mez
  }, 60_000);

  it('chyba při vybavení se zaloguje a nezastaví načtení hry (Safely)', async () => {
    const { deps, villageId } = await world();
    const broken = {
      ...deps,
      villages: Object.assign(Object.create(deps.villages) as InMemoryVillages, {
        findByOrigin: (): Promise<never> => Promise.reject(new Error('DB spadla')),
      }),
    };
    const logged: string[] = [];
    const result = await settleStewardDeparturesSafely(
      broken,
      { playerId: PLAYER, villageId },
      (message) => logged.push(message),
    );
    expect(result).toEqual([]);
    expect(logged).toHaveLength(1);
    // schránka zůstala nevybavená a příště se vybaví
    expect(await settleStewardDepartures(deps, { playerId: PLAYER, villageId })).toHaveLength(1);
  });

  it('záznam, který nejde vybavit, se po několika pokusech přestane zkoušet a osadníci se vrátí domů', async () => {
    const { deps, villageId } = await world();
    let state = (await deps.villages.find(villageId))!.state;
    for (let i = 0; i < 4; i++) state = failStewardDeparture(state, DAY, DAY + 1);
    expect(state.steward?.departures?.[0]?.attempts).toBe(4);
    expect(pendingStewardDepartures(state)).toHaveLength(1);
    expect(failStewardDeparture(state, 12345, DAY + 1)).toBe(state);
    state = failStewardDeparture(state, DAY, DAY + 1);
    expect(pendingStewardDepartures(state)).toHaveLength(0);
    expect(state.steward?.departures).toEqual([]);
  });

  it('cizí mapa ve všech směrech – po posledním pokusu se syn vrátí se vším, co nesl (CR 2026-12-15)', async () => {
    const { deps, villageId } = await world();
    await deps.settlements.create({
      ownerId: 'cizi-hrac',
      landscapeSeed: 99,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 0, y: 1 },
    });
    const before = (await deps.villages.find(villageId))!.state;
    const settlers = before.steward!.departures![0]!.settlers!;
    const ids = (people: { id: number }[]): number[] => people.map((p) => p.id).sort();
    for (let i = 0; i < STEWARD.departureAttempts; i++) {
      expect(await settleStewardDepartures(deps, { playerId: PLAYER, villageId })).toEqual([]);
    }
    const after = (await deps.villages.find(villageId))!.state;
    expect(withOrigin(deps.villages)).toHaveLength(0);
    // nikdo se neztratil: lidé s původními id zpět, jídlo a osivo v zásobách
    expect(ids(after.people)).toEqual(ids([...before.people, ...settlers.people]));
    expect(after.people.find((p) => p.id === 30)).toMatchObject({ name: 'Bořivoj', dwellingId: 3 });
    expect(after.storesKg).toBeCloseTo(
      before.storesKg + settlers.food.grainKg + (settlers.seedKg ?? 0),
      6,
    );
    expect(after.emigrants?.some((e) => e.id === 30) ?? false).toBe(false);
    expect(after.steward?.departures).toEqual([]);
    expect(after.chronicle.at(-1)).toMatchObject({
      kind: 'son-returned',
      name: 'Bořivoj',
      people: settlers.people.length,
    });
  });
});
