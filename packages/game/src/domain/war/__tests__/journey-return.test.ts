import { describe, expect, it } from 'vitest';
import { ERRANDS_KEPT, noteErrand, returnPayload } from '../journey-return';
import type { JourneyGroup, JourneyMember, JourneyState } from '../journey-types';

// Payload upozornění `journey-returned` (Martin 11. 12. 2026): odkud, s kolika lidmi, s čím.

const member = (id: number, extra: Partial<JourneyMember> = {}): JourneyMember =>
  ({
    ref: { villageId: 'lhota', personId: id },
    lord: false,
    status: 'active',
    group: 0,
    wounded: false,
    ...extra,
  }) as JourneyMember;

const stateOf = (members: JourneyMember[]): JourneyState =>
  ({
    id: 'j1',
    day: 14,
    startDay: 10,
    members,
    parties: [],
    groups: [],
  }) as unknown as JourneyState;

const group = { id: 0, party: 3 } as JourneyGroup;

describe('noteErrand', () => {
  it('zapíše čin jednou a hlídá strop', () => {
    const s = stateOf([]);
    noteErrand(s, 3, 'raid', 'Lhota');
    noteErrand(s, 3, 'raid', 'Lhota');
    noteErrand(s, 3, 'trade');
    expect(s.errands).toEqual([
      { party: 3, kind: 'raid', name: 'Lhota' },
      { party: 3, kind: 'trade' },
    ]);
    for (let i = 0; i < ERRANDS_KEPT + 5; i++) noteErrand(s, 3, 'raid', `V${i}`);
    expect(s.errands).toHaveLength(ERRANDS_KEPT);
  });
});

describe('returnPayload', () => {
  it('počty, ztráty, činy skupiny, kořist a délka cesty', () => {
    const lord = member(1, { name: 'Krok' });
    const hurt = member(2, { wounded: true });
    const dead = member(3, { status: 'fallen' });
    const other = member(4, { group: 9, status: 'fallen' });
    const s = stateOf([lord, hurt, dead, other]);
    noteErrand(s, 3, 'raid', 'Lhota');
    noteErrand(s, 7, 'trade');
    const payload = returnPayload(
      s,
      group,
      [lord, hurt],
      lord,
      {
        loot: {
          grainKg: 120,
          legumesKg: 0,
          meatKg: 0,
          cheeseKg: 0,
          livestock: { sheep: 0, goat: 0, pig: 0, cow: 3 },
        },
        animals: [{ id: 1, species: 'pig', villageId: 'lhota', group: 0 }],
        prisoners: 1,
        carts: 2,
      },
      2,
    );
    expect(payload).toEqual({
      journeyId: 'j1',
      leader: 'Krok',
      sent: 3,
      back: 2,
      fallen: 1,
      wounded: 1,
      captives: 3,
      days: 4,
      errands: [{ kind: 'raid', name: 'Lhota' }],
      loot: expect.objectContaining({ grainKg: 120 }),
      animals: { pig: 1 },
      carts: 2,
    });
  });

  it('bez ztrát a kořisti jen počty; bez dne vyslání bez délky cesty', () => {
    const lord = member(1);
    const s = stateOf([lord]);
    delete s.startDay;
    expect(
      returnPayload(s, group, [lord], lord, { loot: null, animals: [], prisoners: 0, carts: 0 }, 0),
    ).toEqual({ journeyId: 'j1', sent: 1, back: 1 });
  });
});
