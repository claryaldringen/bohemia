import { describe, expect, it } from 'vitest';
import type { ExpeditionView, PartyView } from '@bohemia/game';
import { badgeHit, forestBadgesOf, type ForestBadge } from '../forest-garrison';

// Odznak lesa s ukrytými lidmi (groups.md, řádky 44–46 – garrison v 0 A.D.; Úloha 11 plánu
// 2026-12-08-captives-forest-herds): u dveří lesa ikona s počtem lidí uvnitř, klik vybere lidi.

const HOME = { x: 3, y: 4 };
const DOOR = { x: -120, z: 4 };

const person = (personId: number, group: number): PartyView['people'][number] => ({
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
});

const group = (id: number, forest?: number): PartyView['groups'][number] => ({
  id,
  cell: HOME,
  pos: DOOR,
  goal: null,
  arrived: true,
  ...(forest === undefined ? {} : { forest }),
});

/** Výprava vsi `villageId`: skupina 0 v lese 5 (hloučky 0 a 1), skupina 1 venku (hlouček 2). */
function view(villageId = 'v1'): ExpeditionView {
  return {
    journeyId: 'j1',
    villageId,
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
        groups: [group(0, 5), group(1, 5)],
        people: [person(7, 0), person(8, 0), person(9, 1)],
      },
      {
        id: 1,
        phase: 'out',
        controllable: true,
        leaderId: 11,
        waitDaysLeft: null,
        horseWork: null,
        groups: [group(2)],
        people: [person(11, 2)],
      },
    ],
    forests: [{ cell: HOME, forestId: 5, door: DOOR, people: 3, animals: 0 }],
  };
}

describe('forestBadgesOf', () => {
  it('les s ukrytými lidmi na mapě scény – odznak u dveří se součtem lidí a jejich výběrem', () => {
    expect(forestBadgesOf([view()], HOME, 'v1')).toEqual([
      {
        key: 'j1:5',
        door: DOOR,
        people: 3,
        target: { kind: 'people', ids: [7, 8, 9] },
      },
    ]);
  });

  it('lidé jiné vsi hráče – výběr nese jejich ves; jeden člověk je `person`', () => {
    const v = view('v2');
    v.parties[0]!.people = [person(7, 0)];
    v.forests = [{ cell: HOME, forestId: 5, door: DOOR, people: 1, animals: 0 }];
    expect(forestBadgesOf([v], HOME, 'v1')[0]!.target).toEqual({
      kind: 'person',
      id: 7,
      villageId: 'v2',
    });
  });

  it('les jiné mapy a výprava bez lesů – žádný odznak', () => {
    expect(forestBadgesOf([view()], { x: 0, y: 0 }, 'v1')).toEqual([]);
    const v = view();
    delete v.forests;
    expect(forestBadgesOf([v], HOME, 'v1')).toEqual([]);
    expect(forestBadgesOf([view()], null, 'v1')).toEqual([]);
  });
});

describe('badgeHit', () => {
  const badges: ForestBadge[] = [
    { key: 'a', door: { x: 0, z: 0 }, people: 2, target: { kind: 'person', id: 1 } },
    { key: 'b', door: { x: 100, z: 0 }, people: 4, target: { kind: 'person', id: 2 } },
  ];
  // průmět: x → obrazovka 1:1, výška nad zemí posouvá nahoru
  const project = (x: number, y: number, z: number): { x: number; y: number } => ({
    x,
    y: z - y,
  });
  const ground = (): number => 0;

  it('klik na odznak vrátí jeho výběr a vzdálenost; bližší vyhraje; mimo – null', () => {
    const hit = badgeHit(badges, 1, -5, project, ground);
    expect(hit?.target).toEqual({ kind: 'person', id: 1 });
    expect(badgeHit(badges, 99, -5, project, ground)?.target).toEqual({ kind: 'person', id: 2 });
    expect(badgeHit(badges, 50, -5, project, ground)).toBeNull();
  });
});
