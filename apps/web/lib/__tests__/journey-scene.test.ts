import { describe, expect, it } from 'vitest';
import {
  dayIndexOf,
  foundVillage,
  type ExpeditionView,
  type ExpeditionVisitor,
  type PartyView,
  type WarSceneBattle,
} from '@bohemia/game';
import {
  caravanRaidsKey,
  homeCellOf,
  sceneFightOf,
  sceneFightSeatsOf,
  fightSeatsOf,
  sceneHuntOf,
  sceneJourneyKey,
  sceneJourneysOf,
} from '../journey-view';
import { selectedPartyKeys } from '../scene/journey-marker';
import { journeyFormation, selectedCaptive, selectedRider } from '../scene/journey-riders';
import { sceneLabor } from '../village-view-scene';
import { dayRoster } from '../scene/villager-plan';

// Výjezd ve scéně vsi (lord-control.md – Ve scéně, Soused; journey.md – Scéna vsi): vlastní výjezd
// z pohledu `JourneyView`, cizí z návštěvníků; muži na výjezdu nejsou v dni rodiny.

const HOME = { x: 3, y: 4 };

const person = (personId: number, group: number, over = {}): PartyView['people'][number] => ({
  personId,
  group,
  lord: false,
  rider: false,
  mounted: false,
  horse: null,
  horseId: null,
  wounded: false,
  strength: 1,
  female: false,
  child: false,
  ...over,
});

function view(over: Partial<ExpeditionView> = {}): ExpeditionView {
  return {
    journeyId: 'j1',
    villageId: 'v1',
    tick: 50,
    day: 10,
    home: HOME,
    homePos: { x: 5, z: 5 },
    seen: {},
    hunt: null,
    fights: [],
    parties: [
      {
        id: 0,
        phase: 'out',
        controllable: true,
        leaderId: 7,
        waitDaysLeft: null,
        horseWork: null,
        groups: [
          {
            id: 0,
            cell: HOME,
            pos: { x: 5, z: 6 },
            goal: { cell: HOME, pos: { x: 40, z: 6 } },
            arrived: false,
          },
        ],
        people: [person(7, 0, { lord: true, mounted: true }), person(9, 0, { wounded: true })],
      },
    ],
    ...over,
  };
}

function visitor(over: Partial<ExpeditionVisitor> = {}): ExpeditionVisitor {
  return {
    journeyId: 'j2',
    partyId: 0,
    own: false,
    villageId: null,
    leaderName: 'Vratislav',
    houseName: 'Lučané',
    atWar: false,
    tick: 48,
    groups: [{ id: 0, pos: { x: -20, z: 30 }, goal: null }],
    people: [
      { personId: 1, group: 0, lord: true, mounted: true, led: false, female: false, child: false },
    ],
    ...over,
  };
}

describe('sceneJourneysOf', () => {
  it('vlastní hlouček na mapě vsi z pohledu, cizí z návštěvníků', () => {
    const own = visitor({
      journeyId: 'j1',
      own: true,
      villageId: 'v1',
      leaderName: 'Bořivoj',
      houseName: 'Kněžičtí',
    });
    const list = sceneJourneysOf({
      own: [view()],
      visitors: [own, visitor()],
      cell: HOME,
      villageId: 'v1',
    });
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      journeyId: 'j1:0',
      partyId: 0,
      own: true,
      leader: 'Bořivoj',
      house: 'Kněžičtí',
      tick: 50,
      pos: { x: 5, z: 6 },
      goal: { x: 40, z: 6 },
      arrived: false,
      phase: 'out',
      // domov výpravy ze serveru (dvorec) – odjezd a příjezd se měří od něj
      home: { x: 5, z: 5 },
    });
    expect(list[0]!.men).toEqual([
      {
        key: 'j1:7',
        personId: 7,
        lord: true,
        mounted: true,
        wounded: false,
        look: 'line',
        led: false,
      },
      {
        key: 'j1:9',
        personId: 9,
        lord: false,
        mounted: false,
        wounded: true,
        look: 'man',
        led: false,
      },
    ]);
    expect(list[1]).toMatchObject({
      journeyId: 'j2:0',
      own: false,
      leader: 'Vratislav',
      house: 'Lučané',
      arrived: null,
      phase: null,
      waitDaysLeft: null,
      home: null,
    });
    expect(list[1]!.men).toEqual([
      {
        key: '0',
        personId: null,
        lord: true,
        mounted: true,
        wounded: false,
        look: 'line',
        led: false,
      },
    ]);
  });

  it('dva hloučky jedné skupiny jsou dva SceneJourney se stejným partyId', () => {
    const two = view();
    const party = two.parties[0]!;
    party.groups.push({ id: 1, cell: HOME, pos: { x: 9, z: 9 }, goal: null, arrived: true });
    party.people = [person(7, 0), person(8, 1), person(9, 1)];
    const list = sceneJourneysOf({ own: [two], visitors: [], cell: HOME, villageId: 'v1' });
    expect(list.map((j) => j.journeyId)).toEqual(['j1:0', 'j1:1']);
    expect(list.map((j) => j.partyId)).toEqual([0, 0]);
    expect(list.map((j) => j.men.length)).toEqual([1, 2]);
  });

  it('vozy s jídlem jedou se svým hloučkem (Úloha B2); hlouček bez vozu je nemá', () => {
    const carted = view();
    const party = carted.parties[0]!;
    party.groups.push({ id: 1, cell: HOME, pos: { x: 9, z: 9 }, goal: null, arrived: true });
    party.people = [person(7, 0), person(8, 1)];
    party.carts = [{ cartId: 4, kind: 'four-wheel', group: 1, foodKg: 640 }];
    const list = sceneJourneysOf({ own: [carted], visitors: [], cell: HOME, villageId: 'v1' });
    expect(list[0]!.carts).toBeUndefined();
    expect(list[1]!.carts).toEqual([{ cartId: 4, kind: 'four-wheel', foodKg: 640 }]);
  });

  it('hlouček, který vyrazil, nese, kde a kdy naposledy stál (setOut); stojící ne', () => {
    const going = view();
    const party = going.parties[0]!;
    party.groups[0]!.setOut = { tick: 46, pos: { x: 5, z: 5 } };
    party.groups.push({ id: 1, cell: HOME, pos: { x: 9, z: 9 }, goal: null, arrived: true });
    party.people = [person(7, 0), person(8, 1)];
    const list = sceneJourneysOf({ own: [going], visitors: [], cell: HOME, villageId: 'v1' });
    expect(list[0]!.setOut).toEqual({ tick: 46, pos: { x: 5, z: 5 } });
    expect(list[1]!.setOut).toBeUndefined();
  });

  it('vzhled lidí: dítě, žena, vesničan, muž rodu a vedený kůň', () => {
    const v = view();
    v.parties[0]!.people = [
      person(1, 0, { female: true }),
      person(2, 0, { child: true, female: true }),
      person(3, 0),
      person(4, 0, { rider: true, horse: 'led' }),
    ];
    const men = sceneJourneysOf({ own: [v], visitors: [], cell: HOME, villageId: 'v1' })[0]!.men;
    expect(men.map((m) => m.look)).toEqual(['woman', 'child', 'man', 'line']);
    expect(men.map((m) => m.led)).toEqual([false, false, false, true]);
  });

  it('dvě vsi hráče, stejné id osoby: skupina jiné vsi nese svou ves, klíče mužů se nepletou', () => {
    const other = view({ journeyId: 'j3', villageId: 'v2' });
    const list = sceneJourneysOf({
      own: [view(), other],
      visitors: [],
      cell: HOME,
      villageId: 'v1',
    });
    expect(list.map((j) => [j.journeyId, j.villageId])).toEqual([
      ['j1:0', undefined],
      ['j3:0', 'v2'],
    ]);
    expect(list[0]!.men.map((m) => m.key)).toEqual(['j1:7', 'j1:9']);
    expect(list[1]!.men.map((m) => m.key)).toEqual(['j3:7', 'j3:9']);
    // odjezd a příjezd s postavami vsi jen u skupiny vsi scény
    expect(list.map((j) => j.home)).toEqual([{ x: 5, z: 5 }, null]);
    // kroužek a praporek jen u skupiny vybrané vsi
    const poses = list.flatMap((j) => journeyFormation(j, { x: 1, z: 0 }));
    expect(selectedRider(poses, 7)?.journeyId).toBe('j1:0');
    expect(selectedRider(poses, 7, 'v2')?.journeyId).toBe('j3:0');
    expect([...selectedPartyKeys(list, [7])]).toEqual(['j1:0']);
    expect([...selectedPartyKeys(list, [7], 'v2')]).toEqual(['j3:0']);
  });

  it('stojící hlouček hlídky nese bod hlídky (závory) – vlastní i cizí; ostatní ne', () => {
    const spot = { target: { x: 5, z: 60 }, inward: true, outward: false };
    const guard = view();
    guard.parties[0]!.groups[0]!.patrol = spot;
    guard.parties[0]!.groups.push({
      id: 1,
      cell: HOME,
      pos: { x: 9, z: 9 },
      goal: null,
      arrived: true,
    });
    guard.parties[0]!.people.push(person(8, 1));
    const foreign = visitor();
    foreign.groups[0]!.patrol = { ...spot, outward: true };
    const list = sceneJourneysOf({
      own: [guard],
      visitors: [foreign],
      cell: HOME,
      villageId: 'v1',
    });
    expect(list.map((j) => [j.journeyId, j.patrol])).toEqual([
      ['j1:0', spot],
      ['j1:1', undefined],
      ['j2:0', { ...spot, outward: true }],
    ]);
    // kopie – scéna nesdílí objekt pohledu
    expect(list[0]!.patrol).not.toBe(spot);
  });

  it('hlouček u pilíře mostu nese místo sekání – vlastní i cizí; ostatní ne (bridges.md)', () => {
    const pier = { x: 40, z: 12 };
    const own = view();
    own.parties[0]!.groups[0]!.cutting = pier;
    const foreign = visitor();
    foreign.groups[0]!.cutting = { x: 41, z: 12 };
    const list = sceneJourneysOf({
      own: [own],
      visitors: [foreign, visitor({ journeyId: 'j3' })],
      cell: HOME,
      villageId: 'v1',
    });
    expect(list.map((j) => [j.journeyId, j.cutting])).toEqual([
      ['j1:0', { pos: pier }],
      ['j2:0', { pos: { x: 41, z: 12 } }],
      ['j3:0', undefined],
    ]);
    expect(list[0]!.cutting!.pos).not.toBe(pier);
  });

  it('hlouček na jiné mapě se nekreslí, cíl na jiné mapě je null', () => {
    const away = view();
    away.parties[0]!.groups[0]!.cell = { x: 4, y: 4 };
    expect(sceneJourneysOf({ own: [away], visitors: [], cell: HOME, villageId: 'v1' })).toEqual([]);
    const crossing = view();
    crossing.parties[0]!.groups[0]!.goal = { cell: { x: 4, y: 4 }, pos: { x: 0, z: 0 } };
    expect(
      sceneJourneysOf({ own: [crossing], visitors: [], cell: HOME, villageId: 'v1' })[0]!.goal,
    ).toBeNull();
    expect(
      sceneJourneysOf({ own: [], visitors: [visitor()], cell: null, villageId: 'v1' }),
    ).toEqual([]);
  });
});

describe('muži na výjezdu nejsou v dni rodiny', () => {
  const DAY = dayIndexOf({ year: 600, month: 5, day: 5 });
  const people = { children: 0, adults: 2, elders: 0 };

  it('vojvoda na výjezdu necvičí na dvorku (jako muž pryč)', () => {
    const s = foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } });
    s.lord = { trains: true };
    s.labor = { day: DAY, shares: [], lord: { training: 4, field: 0, household: 4 } };
    const home = sceneLabor(s, people)!.lord!;
    const lordId = home.trainees[0]!.id;
    expect(lordId).toBeDefined();
    const lord = s.people.find((p) => p.id === lordId)!;
    lord.away = { kind: 'journey', refId: 'j1' };
    const away = sceneLabor(s, people)?.lord;
    expect(away?.trainees.some((t) => t.id === lordId) ?? false).toBe(false);
  });
  it('muž na tažení se v dni rodiny nekreslí, muž doma ano', () => {
    const s = foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } });
    s.lord = { trains: true };
    s.labor = { day: DAY, shares: [], lord: { training: 4, field: 0, household: 4 } };
    const home = sceneLabor(s, people)!.lord!;
    const [away, stays] = [home.trainees[0]!.id, home.trainees[1]?.id];
    s.people.find((p) => p.id === away)!.away = { kind: 'campaign', untilDay: DAY + 30 };
    const out = sceneLabor(s, people)?.lord;
    expect(out?.trainees.some((t) => t.id === away) ?? false).toBe(false);
    if (stays !== undefined) expect(out?.trainees.some((t) => t.id === stays)).toBe(true);
  });

  it('kdo je pryč (tažení), je v lidech dne označen a roster ho doma nevydá', () => {
    const s = foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: 0 } });
    s.labor = { day: DAY, shares: [] };
    const all = sceneLabor(s, people)!.persons!;
    const id = all[0]!.id;
    s.people.find((p) => p.id === id)!.away = { kind: 'campaign', untilDay: DAY + 30 };
    const out = sceneLabor(s, people)!;
    expect(out.persons!.find((p) => p.id === id)?.away).toBe(true);
    expect(out.persons!.filter((p) => p.away).length).toBe(1);
    const roster = dayRoster(out, 5);
    expect(roster.takeId(id)).toBeNull();
    const taken = new Set<number>();
    for (let p = roster.take({ from: 0, to: 200 }); p; p = roster.take({ from: 0, to: 200 })) {
      taken.add(p.id);
    }
    expect(taken.has(id)).toBe(false);
    expect(taken.size).toBe(all.length - 1);
  });
});

describe('ves odříznutého nováčka – lov ve výpravě místní mřížky rodu (hunting.md)', () => {
  /** Ves syna v místní mřížce – políčko se stejnými čísly ve světě je cizí mapa. */
  const LOCAL = { x: 1, y: 0 };

  it('homeCellOf: políčko světa, v odříznuté krajině místní políčko, jinak null', () => {
    expect(homeCellOf({ worldCell: HOME, localCell: null })).toEqual(HOME);
    expect(homeCellOf({ worldCell: null, localCell: LOCAL })).toEqual(LOCAL);
    expect(homeCellOf({ worldCell: null })).toBeNull();
  });

  it('scéna vsi ukáže útočníky a lov výpravy na místním políčku (rozkazy míří na místní políčko)', () => {
    const base = view();
    const party = base.parties[0]!;
    const local = view({
      localGrid: true,
      home: LOCAL,
      parties: [
        {
          ...party,
          groups: party.groups.map((g) => ({
            ...g,
            cell: LOCAL,
            goal: { cell: LOCAL, pos: { x: 40, z: 6 } },
          })),
        },
      ],
      hunt: {
        quarry: null,
        beaters: {
          from: { x: 5, z: 5 },
          door: { x: -95, z: 5 },
          startTick: 40,
          end: null,
        },
        dogs: 2,
        strikers: [7],
        outcome: null,
        tick: 50,
      } as unknown as NonNullable<ExpeditionView['hunt']>,
    });
    const cell = homeCellOf({ worldCell: null, localCell: LOCAL });
    const list = sceneJourneysOf({ own: [local], visitors: [], cell, villageId: 'v1' });
    expect(list.map((j) => j.men.length)).toEqual([2]);
    expect(sceneHuntOf([local], 'v1')).toMatchObject({ journeyId: 'j1', dogs: 2 });
    // dřív: odříznutá ves bez políčka světa (`homeCell` null) hloučky nekreslila
    expect(sceneJourneysOf({ own: [local], visitors: [], cell: null, villageId: 'v1' })).toEqual(
      [],
    );
  });
});

describe('boj skupin ve scéně (plán 2026-12-06-groups – Úloha A4)', () => {
  const BATTLE: WarSceneBattle = {
    ticks: 3,
    outcome: 'ongoing',
    fighters: [],
    groups: [],
    closedGates: [],
    breaches: [],
    ladders: [],
    walls: [],
  };
  const TARGET = {
    kind: 'party' as const,
    journeyId: 'j2',
    partyId: 0,
    playerId: 'pb',
    houseId: 'hb',
    villageId: 'vb',
  };
  const ROSTER = {
    'a:1': { journeyId: 'j1', partyId: 0, personId: 1, villageId: 'v1' },
    'a:2': { journeyId: 'j1', partyId: 0, personId: 2, villageId: 'v2' },
    'd:5': { journeyId: 'j2', partyId: 7, personId: 5, villageId: null },
  };
  const fight = {
    id: 3,
    cell: HOME,
    target: TARGET,
    parties: [0],
    guests: [],
    battle: BATTLE,
    roster: ROSTER,
  };

  it('sceneFightSeatsOf – kdo je který bojovník: vlastní s vsí mimo ves scény, cizí; bez boje nikdo (Úloha B6)', () => {
    const own = sceneFightSeatsOf({
      own: [view({ fights: [fight] })],
      visitors: [],
      cell: HOME,
      villageId: 'v1',
    });
    expect(own).toEqual({
      'a:1': { journeyId: 'j1', partyId: 0, personId: 1, own: true },
      'a:2': { journeyId: 'j1', partyId: 0, personId: 2, own: true, villageId: 'v2' },
      'd:5': { journeyId: 'j2', partyId: 7, personId: 5, own: false },
    });
    const theirs = sceneFightSeatsOf({
      own: [view()],
      visitors: [visitor({ fight: BATTLE, fightRoster: ROSTER })],
      cell: HOME,
      villageId: 'v2',
    });
    expect(theirs['a:2']).toEqual({ journeyId: 'j1', partyId: 0, personId: 2, own: true });
    expect(
      sceneFightSeatsOf({ own: [view()], visitors: [visitor()], cell: HOME, villageId: 'v1' }),
    ).toEqual({});
  });

  it('rod ve válce – hlouček nese atWar (pravé tlačítko na něj je Útok)', () => {
    const [own, enemy] = sceneJourneysOf({
      own: [view()],
      visitors: [visitor({ atWar: true })],
      cell: HOME,
      villageId: 'v1',
    });
    expect(own?.atWar).toBeUndefined();
    expect(enemy?.atWar).toBe(true);
  });

  it('lidi v boji kreslí boj: útočící skupina, její cíl, napadená skupina ani útočník na nás se nekreslí', () => {
    const attacking = sceneJourneysOf({
      own: [view({ fights: [fight] })],
      visitors: [visitor()],
      cell: HOME,
      villageId: 'v1',
    });
    expect(attacking).toEqual([]);
    const own = view();
    own.parties[0]!.engaged = { journeyId: 'j2', fightId: 1 };
    const attacked = sceneJourneysOf({
      own: [own],
      visitors: [visitor({ fight: BATTLE })],
      cell: HOME,
      villageId: 'v1',
    });
    expect(attacked).toEqual([]);
  });

  it('host vlastního boje (skupina jiné výpravy přidaná k boji) se nekreslí – kreslí ho boj', () => {
    const guests = [{ journeyId: 'j3', partyId: 4 }];
    const drawn = sceneJourneysOf({
      own: [view({ fights: [{ ...fight, guests }] })],
      visitors: [visitor(), visitor({ journeyId: 'j3', partyId: 4 }), visitor({ journeyId: 'j4' })],
      cell: HOME,
      villageId: 'v1',
    });
    expect(drawn.map((j) => j.journeyId.split(':')[0])).toEqual(['j4']);
  });

  it('nájezd – kdo je kdo v boji nájezdu: vlastní muži a vesničané jako cíl Útoku na ves (bod 7)', () => {
    const roster = {
      'a:0': { journeyId: 'j1', partyId: 0, personId: 2, villageId: 'v1' },
      'd:5': { journeyId: 'j1', partyId: -1, personId: 5, villageId: null, raidVillageId: 'vb' },
    };
    const seats = sceneFightSeatsOf({
      own: [view({ raids: [{ ...raid, roster }] })],
      visitors: [],
      cell: HOME,
      villageId: 'vb',
    });
    expect(seats).toEqual({
      'a:0': { journeyId: 'j1', partyId: 0, personId: 2, own: true, villageId: 'v1' },
      'd:5': { journeyId: 'j1', partyId: -1, personId: 5, own: false, raidVillageId: 'vb' },
    });
    // obránce ve své vsi (`WarSceneView.roster` – vesničané vlastní, bez vsi scény)
    const mine = { ...roster['d:5'], villageId: 'vb' };
    expect(fightSeatsOf({ 'd:5': mine }, 'vb')['d:5']).toEqual({
      journeyId: 'j1',
      partyId: -1,
      personId: 5,
      own: true,
      raidVillageId: 'vb',
    });
  });

  it('sceneFightOf – vlastní boj na této mapě, nebo boj cizí skupiny s našimi lidmi; jinak null', () => {
    expect(sceneFightOf({ own: [view({ fights: [fight] })], visitors: [], cell: HOME })).toBe(
      BATTLE,
    );
    expect(
      sceneFightOf({ own: [view({ fights: [fight] })], visitors: [], cell: { x: 9, y: 9 } }),
    ).toBeNull();
    const theirs = { ...BATTLE, ticks: 7 };
    expect(
      sceneFightOf({ own: [view()], visitors: [visitor({ fight: theirs })], cell: HOME }),
    ).toBe(theirs);
    expect(sceneFightOf({ own: [view()], visitors: [visitor()], cell: HOME })).toBeNull();
  });

  // nájezd skupiny na ves (plán 2026-12-06-groups – Úloha B4c)
  const raid = { id: 9, cell: HOME, villageId: 'vb', parties: [0], battle: BATTLE };

  it('nájezd – boj nájezdu na této mapě je boj scény, skupiny nájezdu kreslí boj, ne hloučky', () => {
    expect(sceneFightOf({ own: [view({ raids: [raid] })], visitors: [], cell: HOME })).toBe(BATTLE);
    expect(
      sceneFightOf({ own: [view({ raids: [raid] })], visitors: [], cell: { x: 9, y: 9 } }),
    ).toBeNull();
    const drawn = sceneJourneysOf({
      own: [view({ raids: [raid] })],
      visitors: [visitor({ journeyId: 'j1', partyId: 0, own: true }), visitor({ journeyId: 'j4' })],
      cell: HOME,
      villageId: 'v1',
    });
    expect(drawn.map((j) => j.journeyId.split(':')[0])).toEqual(['j4']);
  });

  // přepadení karavany kupců (plán 2026-12-06-groups – Úloha B14)
  const caravanRaid = {
    id: 11,
    cell: HOME,
    key: 'caravan:501:3',
    parties: [0],
    battle: BATTLE,
    roster: {
      'a:2': { journeyId: 'j1', partyId: 0, personId: 2, villageId: 'v1' },
      'd:1': {
        journeyId: 'j1',
        partyId: -1,
        personId: 1,
        villageId: null,
        caravanKey: 'caravan:501:3',
      },
    },
  };

  it('přepadení karavany – boj scény, skupiny kreslí boj; kupci jako cíl Útoku na karavanu', () => {
    const own = [view({ caravanRaids: [caravanRaid] })];
    expect(sceneFightOf({ own, visitors: [], cell: HOME })).toBe(BATTLE);
    expect(sceneFightOf({ own, visitors: [], cell: { x: 9, y: 9 } })).toBeNull();
    const drawn = sceneJourneysOf({
      own,
      visitors: [visitor({ journeyId: 'j1', partyId: 0, own: true }), visitor({ journeyId: 'j4' })],
      cell: HOME,
      villageId: 'v1',
    });
    expect(drawn.map((j) => j.journeyId.split(':')[0])).toEqual(['j4']);
    // začátek a konec přepadení na mapě scény znovu načte karavany (`caravanRaidsKey`)
    expect(caravanRaidsKey(own, HOME)).toBe('j1:11');
    expect(caravanRaidsKey(own, { x: 9, y: 9 })).toBe('');
    expect(caravanRaidsKey([view()], HOME)).toBe('');
    expect(sceneFightSeatsOf({ own, visitors: [], cell: HOME, villageId: 'v1' })).toEqual({
      'a:2': { journeyId: 'j1', partyId: 0, personId: 2, own: true },
      'd:1': {
        journeyId: 'j1',
        partyId: -1,
        personId: 1,
        own: false,
        caravanKey: 'caravan:501:3',
      },
    });
  });

  it('stádo a odvedení jdou za hloučkem `herd.group`; jiný hlouček ani cizí skupina je nemají', () => {
    const [own, enemy] = sceneJourneysOf({
      own: [view({ herd: { group: 0, livestock: 7, led: 2 } })],
      visitors: [visitor()],
      cell: HOME,
      villageId: 'v1',
    });
    expect(own?.herd).toEqual({ livestock: 7, led: 2 });
    expect(enemy?.herd).toBeUndefined();
    const [other] = sceneJourneysOf({
      own: [view({ herd: { group: 5, livestock: 7, led: 2 } })],
      visitors: [],
      cell: HOME,
      villageId: 'v1',
    });
    expect(other?.herd).toBeUndefined();
  });
});

describe('zajatci ve scéně (plán 2026-12-08-captives-forest-herds – Úloha 6)', () => {
  it('zajatec je postava hloučku s pouty, vlastním klíčem a vsí; výběr vlastního čísla ho nevezme', () => {
    const own = view();
    own.parties[0]!.captives = [
      {
        villageId: 'vk',
        personId: 9,
        group: 0,
        female: true,
        child: false,
        wounded: false,
        homeVillageId: 'vk',
        sinceDay: 3,
      },
    ];
    const [hlouček] = sceneJourneysOf({ own: [own], visitors: [], cell: HOME, villageId: 'v1' });
    const captive = hlouček!.men.find((m) => m.captive)!;
    expect(captive).toMatchObject({ personId: 9, look: 'woman', captive: { villageId: 'vk' } });
    expect(captive.key).not.toBe(hlouček!.men.find((m) => m.personId === 9 && !m.captive)!.key);
    const poses = journeyFormation(hlouček!, { x: 1, z: 0 });
    expect(poses.find((p) => p.captive)).toMatchObject({ personId: 9, villageId: 'vk' });
    // vlastní člověk 9 (ves scény) je jiná postava než zajatá žena 9 z Kněžic
    expect(selectedRider(poses, 9)?.captive).toBeUndefined();
    expect(selectedCaptive(poses, { villageId: 'vk', personId: 9 })?.captive).toBe(true);
    expect(selectedCaptive(poses, { villageId: 'v1', personId: 9 })).toBeNull();
  });

  it('zajatci v domě (groups.md, řádky 41–45) – jejich hlouček ve scéně není', () => {
    const own = view();
    const party = own.parties[0]!;
    party.groups.push({ ...structuredClone(party.groups[0]!), id: 1 });
    const captive = {
      villageId: 'vk',
      personId: 9,
      group: 1,
      female: true,
      child: false,
      wounded: false,
      homeVillageId: 'vk',
      sinceDay: 3,
    };
    party.captives = [{ ...captive, inside: { villageId: 'v1', dwellingId: 4 } }];
    const scene = sceneJourneysOf({ own: [own], visitors: [], cell: HOME, villageId: 'v1' });
    expect(scene.map((j) => j.journeyId)).toEqual([sceneJourneyKey(own.journeyId, 0)]);
    expect(scene[0]!.men.some((m) => m.captive)).toBe(false);
    party.captives = [captive];
    const outside = sceneJourneysOf({ own: [own], visitors: [], cell: HOME, villageId: 'v1' });
    expect(outside).toHaveLength(2);
  });
  it('hlouček ukrytý v hustém lese (Úloha 11 plánu) – ve scéně není', () => {
    const own = view();
    const party = own.parties[0]!;
    party.groups.push({ ...structuredClone(party.groups[0]!), id: 1, forest: 5 });
    const scene = sceneJourneysOf({ own: [own], visitors: [], cell: HOME, villageId: 'v1' });
    expect(scene.map((j) => j.journeyId)).toEqual([sceneJourneyKey(own.journeyId, 0)]);
  });
  it('hlouček v kostele (plán 2026-12-10-church-attack – Úloha 10) – ve scéně není', () => {
    const own = view();
    const party = own.parties[0]!;
    party.groups.push({
      ...structuredClone(party.groups[0]!),
      id: 1,
      church: { villageId: 'v1', churchId: 50 },
    });
    const scene = sceneJourneysOf({ own: [own], visitors: [], cell: HOME, villageId: 'v1' });
    expect(scene.map((j) => j.journeyId)).toEqual([sceneJourneyKey(own.journeyId, 0)]);
  });
});
