import { describe, expect, it } from 'vitest';
import type { JourneyFight, JourneyState } from '../../domain/war/journey-types';
import { fightRoster } from '../fight-roster';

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
