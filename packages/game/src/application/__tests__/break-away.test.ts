import { describe, expect, it } from 'vitest';
import { extinctNobleHouse } from '../../domain/vassalage';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import { msOfTick, newJourney, type CampaignOutbox } from '../../domain/war';
import { LAUNCH, world } from '../../domain/war/__tests__/war-fixtures';
import { deliverFightOutbox, type FightDeliveryDeps } from '../fight-delivery';
import { InMemoryDisputes } from './in-memory-disputes';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryStewardships } from './in-memory-stewardships';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Odtržení (plán 2026-12-11-peace-pledge – Úloha 5; groups.md – Rozhodnutí 19): hlava rodu napadne
// vojvodu jiné vsi rodu – ten se s vsí odtrhne jako nový NPC rod a je mezi nimi válka.

const DAY_MS = 86_400_000;
const NOW = msOfTick(LAUNCH + 100, world);

async function setup(farState?: ReturnType<typeof village>) {
  const houses = new InMemoryHouses();
  const villages = new InMemoryVillages();
  const vassalages = new InMemoryVassalages();
  const stewardships = new InMemoryStewardships();
  const notices = new InMemoryNotices();
  const wars = new InMemoryWars();
  const old = new Date(NOW - 60 * DAY_MS);
  const a = await houses.create({ playerId: 'p1', kind: 'player', createdAt: old });
  const mk = (id: number, name: string): ReturnType<typeof village> =>
    village([{ ...kin({ id, age: 30, sex: 'male' }), name }], undefined, {
      dynasty: { lordId: id, lords: [] },
    });
  const home = await villages.add('s1', 'Domov', mk(1, 'Bořivoj'));
  const far = await villages.add('s2', 'Daleko', farState ?? mk(7, 'Svatoslav'));
  await houses.setLord(a.id, { villageId: home.id, personId: 1 });
  const journeys = new InMemoryJourneys();
  await journeys.create(
    newJourney(
      {
        id: 'j2',
        seed: 1,
        playerId: 'p2',
        houseId: 'x',
        home: { villageId: 'brod', name: 'Brod', cell: { x: 0, y: 0 }, pos: { x: 85, z: 5 } },
        recruits: [],
        startMs: NOW,
      },
      world,
    ),
  );
  const deps: FightDeliveryDeps = {
    journeys,
    war: { houses, wars, notices, villages, disputes: new InMemoryDisputes(), vassalages },
    breakAway: { houses, villages, stewardships, vassalages, notices },
  };
  const hit = async (villageId: string, day = 400): Promise<void> => {
    const box: CampaignOutbox = {
      villageEvents: [],
      notices: [],
      journeyCommands: [],
      attacks: [{ defenderHouseId: a.id, defenderVillageId: villageId, day }],
    };
    await deliverFightOutbox(deps, box, a.id, NOW);
  };
  return { a, home, far, houses, villages, vassalages, stewardships, notices, wars, hit };
}

describe('odtržení vojvody vsi rodu', () => {
  it('útok na vojvodu jiné vsi: nový NPC rod, správa breakaway, válka', async () => {
    const s = await setup();
    await s.hit(s.far.id);
    const npc = s.houses.houses.find((h) => h.kind === 'npc');
    expect(npc).toBeDefined();
    expect(npc?.lord).toEqual({ villageId: s.far.id, personId: 7 });
    expect(await s.stewardships.of(s.far.id)).toMatchObject({
      stewardHouseId: npc?.id,
      holderHouseId: s.a.id,
      kind: 'breakaway',
    });
    expect(await s.stewardships.of(s.home.id)).toBeNull();
    // ves řídí NPC rod (senior rodu ji nepočítá), domovská ves beze změny
    expect((await s.villages.find(s.far.id))?.state.nobles).toEqual({
      houseId: npc?.id,
      headId: 7,
    });
    expect((await s.villages.find(s.home.id))?.state.nobles).toBeUndefined();
    const wars = await s.wars.listActive();
    expect(wars).toHaveLength(1);
    expect([...wars[0]!.houses].sort()).toEqual([s.a.id, npc!.id].sort());
    expect(s.notices.notices.map((n) => [n.playerId, n.kind])).toContainEqual(['p1', 'breakaway']);
  });

  it('vojvoda s rodinou a muži rodu vsi jsou šlechtici nového rodu – rod hned nevymře', async () => {
    const far = village(
      [
        { ...kin({ id: 7, age: 40, sex: 'male', spouse: 8 }), name: 'Svatoslav', line: true },
        kin({ id: 8, age: 38, sex: 'female', spouse: 7 }),
        { ...kin({ id: 9, age: 12, sex: 'male', father: 7, mother: 8 }), line: true },
        kin({ id: 10, age: 10, sex: 'female', father: 7, mother: 8 }),
        { ...kin({ id: 11, age: 35, sex: 'male' }), line: true },
        kin({ id: 12, age: 30, sex: 'male' }),
      ],
      undefined,
      { dynasty: { lordId: 7, lords: [{ id: 7, fromDay: 0 }] } },
    );
    const s = await setup(far);
    await s.hit(s.far.id);
    const npc = s.houses.houses.find((h) => h.kind === 'npc')!;
    const state = (await s.villages.find(s.far.id))!.state;
    const nobles = state.people.filter((p) => p.noble?.houseId === npc.id).map((p) => p.id);
    expect(nobles.sort((a, b) => a - b)).toEqual([7, 8, 9, 10, 11]);
    expect(extinctNobleHouse(state)).toBeNull();
  });

  it('doručení podruhé nezdvojí rod, správu, válku ani upozornění', async () => {
    const s = await setup();
    await s.hit(s.far.id);
    await s.hit(s.far.id);
    expect(s.houses.houses.filter((h) => h.kind === 'npc')).toHaveLength(1);
    expect(s.stewardships.all).toHaveLength(1);
    expect(await s.wars.listActive()).toHaveLength(1);
    expect(s.notices.notices.filter((n) => n.kind === 'breakaway')).toHaveLength(1);
  });

  it('po skončení války další útok začne novou válku, rod se neodtrhne podruhé', async () => {
    const s = await setup();
    await s.hit(s.far.id);
    const [war] = await s.wars.listActive();
    await s.wars.end(war!.id, 'peace', new Date(NOW));
    await s.hit(s.far.id, 450);
    expect(s.houses.houses.filter((h) => h.kind === 'npc')).toHaveLength(1);
    expect((await s.wars.listActive()).map((w) => w.startedDay)).toEqual([450]);
  });

  it('útok na vlastní ves hráčova muže se neodtrhne nikdy ani nezačne válku', async () => {
    const s = await setup();
    await s.hit(s.home.id);
    expect(s.houses.houses.filter((h) => h.kind === 'npc')).toHaveLength(0);
    expect(s.stewardships.all).toHaveLength(0);
    expect(await s.wars.listActive()).toEqual([]);
  });

  it('ves, kterou už spravuje někdo jiný, se neodtrhne (boj bez války jako dřív)', async () => {
    const s = await setup();
    const other = await s.houses.create({ playerId: 'p9', kind: 'player', createdAt: new Date(0) });
    await s.stewardships.start({
      villageId: s.far.id,
      stewardHouseId: other.id,
      holderHouseId: s.a.id,
      kind: 'player',
      vassalageId: null,
      since: new Date(0),
    });
    await s.hit(s.far.id);
    expect(s.houses.houses.filter((h) => h.kind === 'npc')).toHaveLength(0);
    expect(await s.wars.listActive()).toEqual([]);
  });

  it('povýšený šlechtic žijící v odtržené vsi přejde k novému rodu, jiný zůstane', async () => {
    const s = await setup();
    const mkNpc = async (lordVillage: string): Promise<string> => {
      const npc = await s.houses.create({ playerId: null, kind: 'npc', createdAt: new Date(0) });
      await s.houses.setLord(npc.id, { villageId: lordVillage, personId: 3 });
      const v = await s.vassalages.create({
        lordHouseId: s.a.id,
        vassalHouseId: npc.id,
        terms: {},
        origin: 'ennoble',
        sinceAt: new Date(0),
        sinceDay: 1,
      });
      return v.id;
    };
    const inFar = await mkNpc(s.far.id);
    const inHome = await mkNpc(s.home.id);
    await s.hit(s.far.id);
    const npc = s.houses.houses.find((h) => h.kind === 'npc' && h.lord?.personId === 7);
    expect((await s.vassalages.byId(inFar))?.lordHouseId).toBe(npc?.id);
    expect((await s.vassalages.byId(inHome))?.lordHouseId).toBe(s.a.id);
  });
});
