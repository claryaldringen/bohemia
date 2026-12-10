import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { sameCell } from '../../village/people/world-grid';
import type { Person, VillageState } from '../../village/types';
import type { AdoptBody, CampaignWorld } from '../campaign-types';
import { newJourney, stepJourney } from '../journey';
import { adoptUnits } from '../journey-adopt';
import type {
  JourneyIntent,
  JourneyRecruit,
  JourneyState,
  JourneyStep,
  PartyTarget,
} from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Předání jednotek výpravě jiného hráče (plán 2026-12-08-captives-forest-herds – Úloha 2): záměr
// `adopt` postaví předané lidi v nové skupině na místě předání; stejné `adoptId` podruhé nic;
// uprchlý zajatec (`escapee`) dostane doma `captive-returns` místo `away-ends`.

const LHOTA = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const BROD = { villageId: 'brod', name: 'Brod', cell: { x: 1, y: 0 }, pos: { x: -300, z: 5 } };

const man = (id: number, age = 25): Person => kin({ id, age, sex: 'male' }, SUMMER);

function worldOf(): CampaignWorld {
  const vs: Record<string, VillageState> = {
    lhota: village([man(1, 40), man(2)]),
    brod: village([man(11, 40), man(12), man(13)]),
  };
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
    partiesOn: () => [],
  };
}

function recruit(villageId: string, personId: number): JourneyRecruit {
  return { ref: { villageId, personId }, lord: false, strength: 0.4, fight: 0 };
}

/** Výprava hráče p1 z Lhoty – muž 1 stojí doma (čeká 3 dny). */
function lhotaJourney(): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: LHOTA,
      startMs: msOfTick(LAUNCH, clock),
      recruits: [recruit('lhota', 1)],
    },
    clock,
  );
}

const SPOT = { cell: { x: 1, y: 0 }, pos: { x: 0, z: 0 } };

function adopt(extra: Partial<AdoptBody> = {}): AdoptBody {
  return {
    kind: 'adopt',
    adoptId: 'a1',
    ...SPOT,
    people: [{ recruit: recruit('brod', 11), home: BROD }],
    ...extra,
  };
}

function intent(tick: number, seq: number, body: AdoptBody, byPlayer = 'p1'): JourneyIntent {
  return { tick, seq, byPlayer, body };
}

const groupOf = (s: JourneyState, personId: number): JourneyState['groups'][number] | undefined => {
  const m = s.members.find((x) => x.ref.personId === personId);
  return s.groups.find((g) => g.id === m?.group);
};

function walk(
  start: JourneyState,
  until: number,
  intents: readonly JourneyIntent[],
  step: number,
): { state: JourneyState; events: JourneyStep['villageEvents'] } {
  let state = start;
  const events: JourneyStep['villageEvents'] = [];
  for (let t = state.tick + step; t <= until; t += step) {
    const r = stepJourney(
      state,
      t,
      intents.filter((i) => i.tick > state.tick && i.tick <= t),
      worldOf(),
    );
    events.push(...r.villageEvents);
    state = JSON.parse(JSON.stringify(r.state)) as JourneyState;
  }
  return { state, events };
}

describe('předání jednotek výpravě (adoptUnits)', () => {
  it('předané lidi postaví v nové skupině na pos a s then home je pošle domů', () => {
    const start = lhotaJourney();
    const r = stepJourney(
      start,
      start.tick + 1,
      [intent(start.tick + 1, 1, adopt({ then: { kind: 'home' } }))],
      worldOf(),
    );
    const s = r.state;
    const g = groupOf(s, 11);
    // vyšli z místa předání – za takt ujdou jen kousek
    expect(g?.cell).toEqual(SPOT.cell);
    expect(Math.abs(g!.pos.x - SPOT.pos.x) + Math.abs(g!.pos.z - SPOT.pos.z)).toBeLessThan(3);
    expect(s.parties.find((p) => p.id === g?.party)?.phase).toBe('returning');
    expect(s.homes).toEqual({ brod: BROD });
    expect(s.adopted).toEqual(['a1']);
    // muž 1 z Lhoty zůstal ve své skupině
    expect(groupOf(s, 1)?.party).toBe(0);
  });

  it('bez then stojí na místě a čeká jako každá skupina bez rozkazu', () => {
    const start = lhotaJourney();
    const r = stepJourney(start, start.tick + 1, [intent(start.tick + 1, 1, adopt())], worldOf());
    const party = r.state.parties.find((p) => p.id === groupOf(r.state, 11)?.party);
    expect(party?.phase).toBe('out');
    expect(party?.arrivedTick).toBe(start.tick + 1);
  });

  it('předání s Útokem – skupina útočí na sekáče a brání most, čekání neběží', () => {
    // obrana mostu správcem (plán 2026-12-10-bridge-defence – Úloha 4, Rozhodnutí plánu 6)
    const cutters: PartyTarget = {
      kind: 'party',
      journeyId: 'j9',
      partyId: 4,
      playerId: 'p9',
      houseId: 'h9',
      villageId: 'brod',
    };
    const key = 'bridge-defence:j9:lhota:2';
    const body = adopt({
      adoptId: key,
      people: [{ recruit: recruit('brod', 11), home: BROD, defence: key }],
      then: {
        kind: 'attack',
        target: cutters,
        defends: { villageId: 'lhota', bridgeId: 2, threat: 'h9' },
      },
    });
    const s = lhotaJourney();
    adoptUnits(s, body, s.tick + 1);
    const g = groupOf(s, 11)!;
    const party = s.parties.find((p) => p.id === g.party)!;
    expect(g).toMatchObject({ cell: SPOT.cell, pos: SPOT.pos, arrived: true });
    expect(party).toMatchObject({
      phase: 'out',
      arrivedTick: null,
      attack: cutters,
      defends: { villageId: 'lhota', bridgeId: 2, threat: 'h9', threatDay: s.day },
    });
    expect(s.members.find((m) => m.ref.personId === 11)?.defence).toBe(key);
    // totéž předání podruhé nic
    const before = structuredClone(s);
    adoptUnits(s, body, s.tick + 2);
    expect(s).toEqual(before);
  });

  it('stejné adoptId podruhé nic', () => {
    const start = lhotaJourney();
    const twice = [
      intent(start.tick + 1, 1, adopt()),
      intent(start.tick + 2, 2, adopt({ people: [{ recruit: recruit('brod', 12), home: BROD }] })),
    ];
    const s = stepJourney(start, start.tick + 2, twice, worldOf()).state;
    expect(s.members.map((m) => m.ref.personId)).toEqual([1, 11]);
    expect(s.parties).toHaveLength(2);
  });

  it('záměr adopt cizího hráče se zahodí', () => {
    const start = lhotaJourney();
    const s = stepJourney(
      start,
      start.tick + 1,
      [intent(start.tick + 1, 1, adopt(), 'p2')],
      worldOf(),
    ).state;
    expect(s.members.map((m) => m.ref.personId)).toEqual([1]);
  });

  it('escapee doma pošle captive-returns home, ne away-ends', () => {
    const start = lhotaJourney();
    const body = adopt({
      cell: BROD.cell,
      pos: { x: -200, z: 5 },
      people: [{ recruit: recruit('brod', 11), home: BROD, escapee: 'camp:c1:11' }],
      then: { kind: 'home' },
    });
    const { events } = walk(start, start.tick + 600, [intent(start.tick + 1, 1, body)], 50);
    expect(events).toContainEqual(
      expect.objectContaining({
        villageId: 'brod',
        body: { kind: 'captive-returns', role: 'home', prisonerId: 'camp:c1:11', personId: 11 },
      }),
    );
    const awayEnds = events.filter((e) => e.villageId === 'brod' && e.body.kind === 'away-ends');
    expect(awayEnds).toEqual([]);
  });

  it('nová výprava z předání – jedna skupina jen s předanými lidmi', () => {
    const s = newJourney(
      {
        id: 'j2',
        seed: 7,
        playerId: 'p2',
        houseId: 'h2',
        home: BROD,
        startMs: msOfTick(LAUNCH, clock),
        recruits: [],
        adopt: adopt({ then: { kind: 'home' } }),
      },
      clock,
    );
    expect(s.members.map((m) => m.ref.personId)).toEqual([11]);
    expect(s.parties).toHaveLength(1);
    expect(s.parties[0]!.phase).toBe('returning');
    expect(s.groups).toHaveLength(1);
    expect(sameCell(s.groups[0]!.cell, SPOT.cell)).toBe(true);
    expect(s.adopted).toEqual(['a1']);
  });

  it('výprava skončí dřív než záměr adopt – předání jde do schránky znovu', () => {
    const start = newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: LHOTA,
        startMs: msOfTick(LAUNCH, clock),
        recruits: [],
      },
      clock,
    );
    const end = stepJourney(start, LAUNCH + 5000, [], worldOf()).state.tick;
    const late = intent(end + 40, 1, adopt());
    const r = stepJourney(start, end, [late], worldOf());
    expect(r.state.phase).toBe('done');
    expect(r.adoptions).toEqual([
      { playerId: 'p1', villageId: 'lhota', tick: end + 40, body: adopt() },
    ]);
  });

  it('vcelku = po 1 / 7 / 40 taktech přes JSON', () => {
    const start = lhotaJourney();
    const intents = [intent(start.tick + 3, 1, adopt({ then: { kind: 'home' } }))];
    const until = start.tick + 400;
    const whole = stepJourney(start, until, intents, worldOf());
    for (const step of [1, 7, 40]) {
      const parts = walk(start, until, intents, step);
      const rest = stepJourney(parts.state, until, [], worldOf());
      expect(rest.state).toEqual(whole.state);
      expect([...parts.events, ...rest.villageEvents]).toEqual(whole.villageEvents);
    }
  });
});
