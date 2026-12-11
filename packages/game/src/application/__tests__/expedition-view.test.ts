import { describe, expect, it } from 'vitest';
import {
  addHunters,
  dropHunters,
  msOfTick,
  newJourney,
  openBattle,
  releaseQuarry,
  type HuntStart,
  type JourneyRecruit,
  type JourneyState,
  type NewHunter,
} from '../../domain/war';
import { DAY, land, palisade } from '../../domain/war/__tests__/battle-fixtures';
import { LAUNCH, world } from '../../domain/war/__tests__/campaign-fixtures';
import { village } from '../../domain/village/__tests__/kin-fixtures';
import { expeditionViewsFor, huntRunning, huntRunningIn } from '../expedition-view';
import type { Person } from '../../domain/village/types';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemoryVillages } from './in-memory-villages';

// Pohled hráče na výpravy (plán 2026-11-14 – Úloha 6): jeden pohled na výpravu domovské vsi,
// skupiny, hloučky a lidé s koňmi a silou.

const bornDay = (age: number): number => Math.floor(400 * 365 - age * 365) + 400 * 365 * 0;

function person(personId: number, extra: Partial<JourneyRecruit> = {}): JourneyRecruit {
  return {
    ref: { villageId: 'lhota', personId },
    lord: personId === 1,
    strength: 2,
    fight: 50,
    bornDay: bornDay(30),
    ...(personId === 1 ? { name: 'Bořivoj' } : {}),
    ...extra,
  };
}

function expedition(
  id: string,
  villageId: string,
  recruits: JourneyRecruit[],
  playerId = 'pa',
): JourneyState {
  return newJourney(
    {
      id,
      seed: 5,
      playerId,
      houseId: `h-${playerId}`,
      home: { villageId, name: villageId, cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } },
      recruits,
      startMs: msOfTick(LAUNCH, world),
      order: { kind: 'go', pos: { x: 305, z: 5 } },
    },
    world,
  );
}

function deps(journeys: InMemoryJourneys, knowledge?: InMemoryKnowledge) {
  return { journeys, world, ...(knowledge ? { knowledge } : {}) };
}

describe('expeditionViewsFor', () => {
  it('dvě výpravy hráče (dvě vsi) = dva pohledy; cizí hráč a hráč bez výprav prázdno', async () => {
    const journeys = new InMemoryJourneys();
    await journeys.create(expedition('j1', 'lhota', [person(1), person(2)]));
    await journeys.create(expedition('j2', 'brod', [person(3, { lord: true })]));
    const views = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(views.map((v) => [v.journeyId, v.villageId])).toEqual([
      ['j1', 'lhota'],
      ['j2', 'brod'],
    ]);
    expect(views[0]).toMatchObject({ home: { x: 0, y: 0 }, homePos: { x: 5, z: 5 } });
    expect(views[0]!.parties).toHaveLength(1);
    expect(views[0]!.parties[0]).toMatchObject({
      phase: 'out',
      controllable: true,
      leaderId: 1,
      horseWork: null,
    });
    expect(await expeditionViewsFor(deps(journeys), { playerId: 'pb' })).toEqual([]);
    expect(await expeditionViewsFor(deps(journeys), { playerId: 'nikdo' })).toEqual([]);
  });

  it('svolaní ve skupině (groups.md – 12k): konec služby, na srazu nečeká 3 dny', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [person(1), person(2), person(3)]);
    state.parties[0]!.arrivedTick = state.tick;
    state.members[1]!.serviceUntil = state.day + 9;
    state.members[2]!.serviceUntil = state.day + 6;
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(view!.parties[0]).toMatchObject({ serviceUntil: state.day + 6, waitDaysLeft: null });
    // bez služby obvyklé čekání a bez konce služby
    const plain = expedition('j2', 'brod', [person(4)]);
    plain.parties[0]!.arrivedTick = plain.tick;
    await journeys.create(plain);
    const [, other] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(other!.parties[0]!.serviceUntil).toBeUndefined();
    expect(other!.parties[0]!.waitDaysLeft).toBe(3);
  });

  it('skupina se dvěma hloučky – groups 2, lidé nesou hlouček', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [person(1), person(2)]);
    const second = structuredClone(state.groups[0]!);
    second.id = 7;
    second.pos = { x: 90, z: 9 };
    state.groups.push(second);
    state.members[1]!.group = 7;
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    const party = view!.parties[0]!;
    expect(party.groups.map((g) => g.id)).toEqual([state.groups[0]!.id, 7]);
    expect(party.people.map((p) => [p.personId, p.group])).toEqual([
      [1, state.groups[0]!.id],
      [2, 7],
    ]);
  });

  it('člen výpravy s lukem nese toulec; bez luku a s plným toulcem se pole nezapisují (archery.md)', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [
      person(1, { hasBow: true, quiver: 16 }),
      person(2, { hasBow: true }),
      person(3, { hasBow: false }),
    ]);
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    const by = (id: number) => view!.parties[0]!.people.find((p) => p.personId === id)!;
    expect(by(1)).toMatchObject({ bow: true, quiver: 16 });
    expect(by(2)).toMatchObject({ bow: true, quiver: 24 });
    expect(by(3).bow).toBeUndefined();
    expect(by(3).quiver).toBeUndefined();
  });

  it('jezdec na koni má sílu na koni; pěšky základní; dítě a žena příznaky', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [
      person(1, { horseId: 4, strengthMounted: 5 }),
      person(2, { horseId: 6, strengthMounted: 5 }),
      person(3, { female: true, strength: 0, bornDay: bornDay(12) }),
    ]);
    // osoba 1 už sedí na koni (po osedlání), osoba 2 jde pěšky
    Object.assign(state.members[0]!, { mounted: true, horse: 'ridden' as const });
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    const [rider, walker, girl] = view!.parties[0]!.people;
    expect(rider).toMatchObject({
      mounted: true,
      rider: true,
      horse: 'ridden',
      horseId: 4,
      strength: 5,
    });
    expect(walker).toMatchObject({ mounted: false, rider: true, horse: null, strength: 2 });
    expect(girl).toMatchObject({ female: true, child: true, rider: false, strength: 0 });
  });

  it('seen – znalost rodu sloučená s výpravou na cizí mapě hloučku; domovská mapa nic', async () => {
    const journeys = new InMemoryJourneys();
    const knowledge = new InMemoryKnowledge();
    const state = expedition('j1', 'lhota', [person(1), person(2)]);
    const second = structuredClone(state.groups[0]!);
    second.id = 7;
    second.cell = { x: 2, y: 0 };
    state.groups[0]!.cell = { x: 1, y: 0 };
    state.groups.push(second);
    state.members[1]!.group = 7;
    state.seen = { '1,0': { trail: [[-900, 0]], parts: [] } };
    await journeys.create(state);
    await knowledge.merge(state.houseId, { x: 1, y: 0 }, { trail: [[-940, 0]], parts: [] });
    await knowledge.merge(state.houseId, { x: 2, y: 0 }, { trail: [[0, 7]], parts: [] });
    await knowledge.merge(state.houseId, { x: 3, y: 0 }, { trail: [[0, 9]], parts: [] });
    const [view] = await expeditionViewsFor(deps(journeys, knowledge), { playerId: 'pa' });
    expect(Object.keys(view!.seen).sort()).toEqual(['1,0', '2,0']);
    expect(view!.seen['1,0']!.trail).toEqual([
      [-940, 0],
      [-900, 0],
    ]);
    expect(view!.seen['2,0']!.trail).toEqual([[0, 7]]);
    // výprava bez cizích map
    const home = expedition('j2', 'brod', [person(3, { lord: true })]);
    await journeys.create(home);
    const views = await expeditionViewsFor(deps(journeys, knowledge), { playerId: 'pa' });
    expect(views[1]!.seen).toEqual({});
  });
});

describe('pohled na lov (plán 2026-11-22-hunting, Úloha 9)', () => {
  const START: HuntStart = {
    quarry: 'stag',
    day: 7,
    door: { x: -95, z: 5 },
    out: { x: -55, z: 5 },
    dogs: 2,
  };

  function hunting(): JourneyState {
    return newJourney(
      {
        id: 'j1',
        seed: 5,
        playerId: 'pa',
        houseId: 'h-pa',
        home: { villageId: 'lhota', name: 'lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } },
        recruits: [person(1), person(2)],
        startMs: msOfTick(LAUNCH, world),
        hunt: START,
      },
      world,
    );
  }

  function striker(personId: number): NewHunter {
    return {
      personId,
      pos: { x: 5, z: 5 },
      mounted: false,
      strength: 2,
      footStrength: 2,
      skills: { bow: 0, combat: 50, riding: 0 },
      lineMan: false,
      health: 100,
    };
  }

  it('výprava bez lovu – hunt null; zvíře ještě v lese – quarry null, honci a psi', async () => {
    const journeys = new InMemoryJourneys();
    await journeys.create(expedition('j0', 'brod', [person(3, { lord: true })]));
    const state = hunting();
    await journeys.create(state);
    const [plain, view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(plain!.hunt).toBeNull();
    expect(view!.hunt).toEqual({
      quarry: null,
      beaters: state.hunt!.beaters,
      dogs: 2,
      strikers: [],
      outcome: 'ongoing',
      tick: LAUNCH,
    });
  });

  it('zvíře venku s polohou, směrem, stavem a ranami; útočníci jen ti, kdo v souboji jednají', async () => {
    const journeys = new InMemoryJourneys();
    const state = hunting();
    const f = state.hunt!.fight;
    releaseQuarry(f, state.hunt!.out, LAUNCH + 3);
    f.quarry.pos = { x: -80, z: 5 };
    f.quarry.hits = 1;
    addHunters(f, [striker(1), striker(2)], LAUNCH + 3);
    dropHunters(f, [2]);
    f.tick = LAUNCH + 3;
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(view!.hunt).toMatchObject({
      quarry: {
        kind: 'stag',
        pos: { x: -80, z: 5 },
        heading: f.quarry.heading,
        state: 'flee',
        hits: 1,
      },
      strikers: [1],
      outcome: 'ongoing',
      tick: LAUNCH + 3,
    });
    // zmizelé zvíře (utekl do lesa) – quarry null, výsledek „escaped“
    f.quarry.state = 'gone';
    f.outcome = 'escaped';
    const gone = new InMemoryJourneys();
    await gone.create(state);
    const [after] = await expeditionViewsFor(deps(gone), { playerId: 'pa' });
    expect(after!.hunt).toMatchObject({ quarry: null, outcome: 'escaped' });
  });

  it('huntRunning – jen běžící výprava s lovem', () => {
    expect(huntRunning(null)).toBe(false);
    expect(huntRunning(expedition('j0', 'brod', [person(3)]))).toBe(false);
    const state = hunting();
    expect(huntRunning(state)).toBe(true);
    expect(huntRunning({ ...state, phase: 'done' })).toBe(false);
  });

  it('huntRunningIn – lov v bodu výpravy, nebo čekající záměr „hunt“ za bodem; jinak ne', async () => {
    const journeys = new InMemoryJourneys();
    const running = (playerId: string, villageId: string): Promise<boolean> =>
      huntRunningIn({ journeys }, playerId, villageId);
    expect(await running('pa', 'brod')).toBe(false);
    // lidé venku, lov vyhlášený záměrem, který worker ještě neuplatnil
    const out = expedition('j0', 'brod', [person(3)]);
    await journeys.create(out);
    expect(await running('pa', 'brod')).toBe(false);
    const body = { kind: 'hunt', start: START } as const;
    await journeys.addIntent('j0', { tick: out.tick + 2, byPlayer: 'pa', body });
    expect(await running('pa', 'brod')).toBe(true);
    expect(await running('pb', 'brod')).toBe(false);
    // lov v kontrolním bodu
    await journeys.create(hunting());
    expect(await running('pa', 'lhota')).toBe(true);
    // skončená výprava – záměr už neplatí
    await journeys.end('j0');
    // lov je jeden na hráče (Úloha B9) – běží ve výpravě hráče, Brod druhý nevyhlásí
    expect(await running('pa', 'brod')).toBe(true);
  });
});

describe('boj skupin v pohledu (plán 2026-12-06-groups – Úloha A4)', () => {
  const TARGET = {
    kind: 'party' as const,
    journeyId: 'jb',
    partyId: 0,
    playerId: 'pb',
    houseId: 'h-pb',
    villageId: 'brod',
  };

  /** Výprava `j1` se skupinou v útoku a bojem `id` 3 (jeden útočník, bez obránců). */
  function fighting(): JourneyState {
    const state = expedition('j1', 'lhota', [person(1), person(2)]);
    const party = state.parties[0]!;
    party.attack = { ...TARGET, personId: 7 };
    const g = state.groups[0]!;
    const battle = openBattle({
      attackers: [
        {
          member: 1,
          group: g.id,
          line: true,
          mounted: false,
          strength: 2,
          health: 100,
          pos: { x: 40, z: 5 },
        },
      ],
      defenders: [],
      groups: [{ id: g.id, order: 'attack-all', holdAt: null }],
      commander: null,
      deputy: null,
      liveCommand: false,
    });
    state.fights = [
      { id: 3, target: TARGET, cell: { x: 1, y: 0 }, battle, parties: [party.id], openedTick: 9 },
    ];
    return state;
  }

  it('běžící boj – fights s polem, cílem, skupinami a bojem pro scénu; skupina nese útok', async () => {
    const journeys = new InMemoryJourneys();
    await journeys.create(fighting());
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(view!.fights).toHaveLength(1);
    const fight = view!.fights[0]!;
    expect(fight).toMatchObject({ id: 3, cell: { x: 1, y: 0 }, target: TARGET, parties: [0] });
    expect(fight.battle.outcome).toBe('ongoing');
    expect(fight.battle.fighters).toHaveLength(1);
    // vlastní bojovník nese zdraví (strana útočníka)
    expect(fight.battle.fighters[0]).toMatchObject({ side: 'attack', health: 100 });
    expect(view!.parties[0]!.attack).toEqual({ ...TARGET, personId: 7 });
    expect(view!.parties[0]!.engaged).toBeUndefined();
  });

  it('výprava bez boje – fights prázdné, skupina bez útoku', async () => {
    const journeys = new InMemoryJourneys();
    await journeys.create(expedition('j1', 'lhota', [person(1)]));
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(view!.fights).toEqual([]);
    expect(view!.parties[0]!.attack).toBeUndefined();
  });

  it('napadená skupina – engaged s odkazem na boj, hráč ji řídí jako útočník (Úloha B6)', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [person(1)]);
    state.parties[0]!.engaged = { journeyId: 'jb', fightId: 4 };
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(view!.parties[0]).toMatchObject({
      engaged: { journeyId: 'jb', fightId: 4 },
      controllable: true,
    });
  });
});

describe('kusy dobytka v pohledu (plán 2026-12-08-captives-forest-herds – Úloha 15)', () => {
  it('hlouček nese své kusy s id a druhem; bez staršího stáda herd chybí', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [person(1)]);
    const g = state.groups[0]!;
    state.animals = [
      { id: 4, species: 'sheep', villageId: 'lhota', group: g.id },
      { id: 7, species: 'pig', villageId: 'lhota', group: g.id },
    ];
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(view!.parties[0]!.groups[0]!.animals).toEqual([
      { id: 4, species: 'sheep' },
      { id: 7, species: 'pig' },
    ]);
    expect(view!.herd).toBeUndefined();
  });
});

describe('nájezd a kořist skupiny v pohledu (plán 2026-12-06-groups – Úloha B4b)', () => {
  it('skupina vede nájezd – ves, volba ke vzdaným, kořist lidí a vozů, stádo za hloučkem', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [person(1), person(2)]);
    const party = state.parties[0]!;
    const g = state.groups[0]!;
    const cell = { x: 1, y: 0 };
    party.attack = {
      kind: 'village',
      villageId: 'knezice',
      cell,
      pos: { x: 5, z: 5 },
      houseId: 'h2',
    };
    party.surrendered = 'kill';
    state.raids = [
      {
        id: 9,
        target: { villageId: 'knezice', cell, pos: { x: 5, z: 5 } },
        houseId: 'h2',
        parties: [party.id],
        people: [1, 2],
        openedTick: 3,
        loot: { foodKg: 0, herd: 0 },
        captives: [],
        discovered: [],
      },
    ];
    state.members[0]!.lootKg = 12.4;
    state.members[1]!.lootKg = 8;
    state.carts = [{ cartId: 4, kind: 'two-wheel', group: g.id, foodKg: 0, lootKg: 30.3 }];
    state.herd = {
      group: g.id,
      livestock: { sheep: 6, goat: 0, pig: 1, cow: 0 },
      people: [{ id: 7 } as Person],
    };
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(view!.parties[0]!.raid).toEqual({
      target: 'knezice',
      surrendered: 'kill',
      foodKg: 51,
      livestock: 7,
      led: 1,
    });
  });

  it('bez útoku na ves a bez kořisti – raid chybí; jde k vsi – cíl; jen kořist – cíl null', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [person(1)]);
    await journeys.create(state);
    const [quiet] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(quiet!.parties[0]!.raid).toBeUndefined();
    const going = expedition('j2', 'brod', [person(1)]);
    going.parties[0]!.attack = {
      kind: 'village',
      villageId: 'knezice',
      cell: { x: 1, y: 0 },
      pos: { x: 5, z: 5 },
      houseId: 'h2',
    };
    await journeys.create(going);
    const views = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(views.find((v) => v.journeyId === 'j2')!.parties[0]!.raid).toEqual({
      target: 'knezice',
      surrendered: 'lead',
      foodKg: 0,
      livestock: 0,
      led: 0,
    });
    const back = expedition('j3', 'zdar', [person(1)]);
    back.members[0]!.lootKg = 3.6;
    await journeys.create(back);
    const all = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(all.find((v) => v.journeyId === 'j3')!.parties[0]!.raid).toMatchObject({
      target: null,
      foodKg: 4,
    });
  });
});

describe('nájezd ve scéně (plán 2026-12-06-groups – Úloha B4c)', () => {
  const cell = { x: 1, y: 0 };

  /** Výprava `j1` vede nájezd na ves `villageId` (boj s jedním útočníkem) a za hloučkem jde stádo. */
  function raiding(villageId: string, ongoing = true): JourneyState {
    const state = expedition('j1', 'lhota', [person(1), person(2)]);
    const party = state.parties[0]!;
    const g = state.groups[0]!;
    const battle = openBattle({
      attackers: [
        {
          member: 1,
          group: g.id,
          line: true,
          mounted: false,
          strength: 2,
          health: 100,
          pos: { x: 40, z: 5 },
        },
      ],
      defenders: [],
      groups: [{ id: g.id, order: 'attack-all', holdAt: null }],
      commander: null,
      deputy: null,
      liveCommand: false,
    });
    if (!ongoing) battle.outcome = 'attackers';
    state.raids = [
      {
        id: 9,
        target: { villageId, cell, pos: { x: 5, z: 5 } },
        houseId: 'h2',
        parties: [party.id],
        people: [1, 2],
        openedTick: 3,
        battle,
        loot: { foodKg: 0, herd: 0 },
        captives: [],
        discovered: [],
      },
    ];
    state.herd = {
      group: g.id,
      livestock: { sheep: 6, goat: 0, pig: 1, cow: 0 },
      people: [{ id: 7 } as Person],
    };
    return state;
  }

  it('běžící nájezd – raids s polem, vsí, skupinami a bojem s hradbami vsi; stádo za hloučkem', async () => {
    const journeys = new InMemoryJourneys();
    const villages = new InMemoryVillages();
    const fortified = village([], [], { fortifications: [palisade(true)], lastDay: DAY });
    const record = await villages.add('s1', 'Kněžice', fortified);
    const state = raiding(record.id);
    await journeys.create(state);
    const cells = {
      mapOf: () => Promise.resolve({ landscape: land(), obstacles: null, villageIds: [] }),
    };
    const [view] = await expeditionViewsFor(
      { ...deps(journeys), villages, cells },
      { playerId: 'pa' },
    );
    expect(view!.raids).toHaveLength(1);
    const raid = view!.raids![0]!;
    expect(raid).toMatchObject({ id: 9, cell, villageId: record.id, parties: [0] });
    expect(raid.battle.fighters).toHaveLength(1);
    expect(raid.battle.fighters[0]).toMatchObject({ side: 'attack', health: 100 });
    // hradby vsi jako u boje tažení (`battleWallsOf`)
    expect(raid.battle.walls.length).toBeGreaterThan(0);
    // stádo a odvedení za hloučkem prvního nosiče
    expect(view!.herd).toEqual({ group: state.groups[0]!.id, livestock: 7, led: 1 });
  });

  it('bez úložiště vsí boj bez hradeb; rozhodnutý boj – raids prázdné; bez stáda herd chybí', async () => {
    const journeys = new InMemoryJourneys();
    await journeys.create(raiding('knezice'));
    const [plain] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(plain!.raids![0]!.battle.walls).toEqual([]);
    const done = new InMemoryJourneys();
    const over = raiding('knezice', false);
    delete over.herd;
    await done.create(over);
    const [after] = await expeditionViewsFor(deps(done), { playerId: 'pa' });
    expect(after!.raids).toEqual([]);
    expect(after!.herd).toBeUndefined();
  });
});

describe('zajatci v pohledu (plán 2026-12-08-captives-forest-herds – Úloha 6)', () => {
  it('zajatec jde do captives s vsí a číslem, ne do people; vůdce jen z vlastních', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [person(1), person(2)]);
    // zajatá žena z Kněžic má stejné číslo jako vlastní člověk 2
    const captive = structuredClone(state.members[1]!);
    captive.ref = { villageId: 'knezice', personId: 2 };
    captive.lord = false;
    captive.female = true;
    delete captive.bornDay;
    captive.captive = {
      prisonerId: 'journey:j1:knezice:2',
      home: null,
      captorVillageId: 'lhota',
      sinceDay: 17,
      person: {} as Person,
    };
    state.members.push(captive);
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    const party = view!.parties[0]!;
    expect(party.people.map((p) => p.personId)).toEqual([1, 2]);
    expect(party.leaderId).toBe(1);
    expect(party.captives).toEqual([
      {
        villageId: 'knezice',
        personId: 2,
        group: state.groups[0]!.id,
        female: true,
        child: false,
        wounded: false,
        homeVillageId: null,
        sinceDay: 17,
      },
    ]);
  });

  it('zajatec v domě – inside s vsí a domem (groups.md, řádky 41–45)', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [person(1)]);
    const captive = structuredClone(state.members[0]!);
    captive.ref = { villageId: 'knezice', personId: 2 };
    captive.lord = false;
    captive.captive = {
      prisonerId: 'journey:j1:knezice:2',
      home: null,
      captorVillageId: 'lhota',
      sinceDay: 17,
      person: {} as Person,
    };
    state.members.push(captive);
    state.groups[0]!.inside = {
      kind: 'house',
      villageId: 'lhota',
      dwellingId: 4,
      door: { x: 1, z: 2 },
      enteredTick: 0,
    };
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    const [held] = view!.parties[0]!.captives!;
    expect(held!.inside).toEqual({ villageId: 'lhota', dwellingId: 4 });
  });

  it('skupina bez zajatců – captives chybí', async () => {
    const journeys = new InMemoryJourneys();
    await journeys.create(expedition('j1', 'lhota', [person(1)]));
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(view!.parties[0]!.captives).toBeUndefined();
  });
});

describe('obránci mostu v pohledu (plán 2026-12-10-bridge-defence – Úloha 4)', () => {
  it('předaná skupina obránců – útok na sekáče, hráč ji řídí, čekání neběží', async () => {
    const cutters = {
      kind: 'party' as const,
      journeyId: 'ja',
      partyId: 3,
      playerId: 'pa',
      houseId: 'h-pa',
      villageId: 'brod',
    };
    const home = { villageId: 'lhota', name: 'lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
    const key = 'bridge-defence:ja:lhota:2';
    const state = newJourney(
      {
        id: 'jb',
        seed: 5,
        playerId: 'pb',
        houseId: 'h-pb',
        home,
        recruits: [],
        startMs: msOfTick(LAUNCH, world),
        adopt: {
          kind: 'adopt',
          adoptId: key,
          cell: home.cell,
          pos: home.pos,
          people: [2, 3].map((id) => ({ recruit: person(id), home, defence: key })),
          then: {
            kind: 'attack',
            target: cutters,
            defends: { villageId: 'lhota', bridgeId: 2, threat: 'h-pa' },
          },
        },
      },
      world,
    );
    const journeys = new InMemoryJourneys();
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pb' });
    expect(view!.parties).toHaveLength(1);
    expect(view!.parties[0]).toMatchObject({
      attack: cutters,
      controllable: true,
      waitDaysLeft: null,
    });
  });
});

describe('lidé v kostele a útok na kostel v pohledu (plán 2026-12-10-church-attack – Úloha 10)', () => {
  const door = { x: 12, z: 3 };
  const inChurch = {
    kind: 'church' as const,
    villageId: 'lhota',
    churchId: 50,
    door,
    enteredTick: 0,
  };

  it('kostel s lidmi hráče – ves, kostel, dveře a počet živých; hlouček nese kostel', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [person(1), person(2), person(3)]);
    const g = state.groups[0]!;
    // druhý hlouček (muž 3) stojí venku
    state.groups.push({ ...structuredClone(g), id: 7 });
    state.members[2]!.group = 7;
    state.groups[0]!.inside = { ...inChurch };
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(view!.churches).toEqual([
      { cell: { ...g.cell }, villageId: 'lhota', churchId: 50, door, people: 2 },
    ]);
    const groups = view!.parties[0]!.groups;
    expect(groups.find((x) => x.id === g.id)!.church).toEqual({ villageId: 'lhota', churchId: 50 });
    expect(groups.find((x) => x.id === 7)!.church).toBeUndefined();
    // cizí hráč výpravu (ani kostel s lidmi) v pohledu nemá
    expect(await expeditionViewsFor(deps(journeys), { playerId: 'pb' })).toEqual([]);
  });

  it('nikdo v kostele (padlí se nepočítají) – churches chybí', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [person(1)]);
    state.groups[0]!.inside = { ...inChurch };
    state.members[0]!.status = 'fallen';
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(view!.churches).toBeUndefined();
  });

  it('muži u zavřených dveří cizího kostela – práce na dveřích (`churchWorkAt`)', async () => {
    const journeys = new InMemoryJourneys();
    const state = expedition('j1', 'lhota', [person(1), person(2)]);
    const g = state.groups[0]!;
    const cell = { x: 1, y: 0 };
    g.cell = cell;
    g.pos = { x: door.x - 2, z: door.z };
    state.parties[0]!.attack = {
      kind: 'church',
      villageId: 'knezice',
      churchId: 50,
      houseId: 'h2',
      cell,
      pos: door,
      roof: { x: 12, z: -20 },
      way: 'door',
      raided: true,
    };
    state.churches = [{ villageId: 'knezice', churchId: 50, doorManHours: 3 }];
    await journeys.create(state);
    const [view] = await expeditionViewsFor(deps(journeys), { playerId: 'pa' });
    expect(view!.parties[0]!.groups[0]!.churchWork).toEqual({
      kind: 'door',
      at: door,
      roof: { x: 12, z: -20 },
    });
  });
});
