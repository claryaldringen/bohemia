import { describe, expect, it } from 'vitest';
import type {
  JourneyCaravanRaid,
  JourneyFight,
  JourneyRaid,
  JourneyState,
} from '../../domain/war/journey-types';
import { caravanRoster, fightRoster, raidRoster } from '../fight-roster';

describe('fightRoster – kdo je který bojovník (Úloha B6, web)', () => {
  const owner = {
    id: 'j1',
    playerId: 'p1',
    home: { villageId: 'lhota' },
    groups: [
      { id: 3, party: 5 },
      { id: 4, party: 6 },
    ],
    members: [
      { ref: { personId: 1 }, group: 3 },
      { ref: { personId: 2 }, group: 4 },
    ],
  } as unknown as JourneyState;
  const fight = {
    target: { kind: 'party', journeyId: 'j2', partyId: 7, playerId: 'p2', villageId: 'brod' },
    guests: [{ journeyId: 'j3', partyId: 4, playerId: 'p3', villageId: 'kamen', side: 'defend' }],
    battle: {
      fighters: [
        { id: 'a:1', ref: 1 },
        { id: 'a:2', ref: 2 },
        { id: 'a:9', ref: 9 },
        { id: 'd:11', ref: 11 },
        { id: 'j:j3:21', ref: 21 },
      ],
    },
  } as unknown as JourneyFight;

  it('útočníci se skupinou z výpravy, cíl a host; ves jen u lidí hráče; neznámý útočník vynechán', () => {
    expect(fightRoster(owner, fight, 'p2')).toEqual({
      'a:1': { journeyId: 'j1', partyId: 5, personId: 1, villageId: null },
      'a:2': { journeyId: 'j1', partyId: 6, personId: 2, villageId: null },
      'd:11': { journeyId: 'j2', partyId: 7, personId: 11, villageId: 'brod' },
      'j:j3:21': { journeyId: 'j3', partyId: 4, personId: 21, villageId: null },
    });
    expect(fightRoster(owner, fight, 'p1')['a:1']!.villageId).toBe('lhota');
    expect(fightRoster(owner, fight, 'p3')['j:j3:21']!.villageId).toBe('kamen');
  });
});

describe('raidRoster – kdo je kdo v boji nájezdu (řízení mužů v nájezdu, groups.md – bod 7)', () => {
  const owner = {
    id: 'j1',
    playerId: 'p1',
    home: { villageId: 'lhota' },
    groups: [{ id: 3, party: 5 }],
    members: [{ ref: { personId: 7 }, group: 3 }],
  } as unknown as JourneyState;
  const raid = {
    target: { villageId: 'brod' },
    people: [8, 7],
    battle: {
      fighters: [
        { id: 'a:1', ref: 1 },
        { id: 'a:0', ref: 0 },
        { id: 'd:20', ref: 20 },
      ],
    },
  } as unknown as JourneyRaid;

  it('útočník vidí své muže (pořadí v nájezdu → osoba) a vesničany jako cíl Útoku na ves', () => {
    expect(raidRoster(owner, raid, 'p1', null)).toEqual({
      'a:1': { journeyId: 'j1', partyId: 5, personId: 7, villageId: 'lhota' },
      'd:20': {
        journeyId: 'j1',
        partyId: -1,
        personId: 20,
        villageId: null,
        raidVillageId: 'brod',
      },
    });
  });

  it('obránce (majitel vsi) vidí své vesničany jako vlastní, útočníky jako cizí', () => {
    const seats = raidRoster(owner, raid, 'p2', 'p2');
    expect(seats['d:20']!.villageId).toBe('brod');
    expect(seats['a:1']!.villageId).toBeNull();
  });
});

describe('caravanRoster – kdo je kdo v přepadení karavany (Úloha B14, web)', () => {
  const owner = {
    id: 'j1',
    playerId: 'p1',
    home: { villageId: 'lhota' },
    groups: [{ id: 3, party: 5 }],
    members: [{ ref: { personId: 7 }, group: 3 }],
  } as unknown as JourneyState;
  const raid = {
    key: 'caravan:501:3',
    battle: {
      fighters: [
        { id: 'a:7', ref: 7 },
        { id: 'a:9', ref: 9 },
        { id: 'd:2', ref: 2 },
      ],
    },
  } as unknown as JourneyCaravanRaid;

  it('útočníci se skupinou a vsí u hráče výpravy, kupci s klíčem karavany; neznámý vynechán', () => {
    expect(caravanRoster(owner, raid, 'p1')).toEqual({
      'a:7': { journeyId: 'j1', partyId: 5, personId: 7, villageId: 'lhota' },
      'd:2': {
        journeyId: 'j1',
        partyId: -1,
        personId: 2,
        villageId: null,
        caravanKey: 'caravan:501:3',
      },
    });
    expect(caravanRoster(owner, raid, 'p2')['a:7']!.villageId).toBeNull();
  });
});
