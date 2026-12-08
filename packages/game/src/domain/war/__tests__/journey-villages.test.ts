import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { sameCell } from '../../village/people/world-grid';
import type { Person, VillageState } from '../../village/types';
import type { CampaignWorld } from '../campaign-types';
import { newJourney, stepJourney } from '../journey';
import type { JourneyCommand, JourneyIntent, JourneyRecruit, JourneyState } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Lidé z víc vsí ve skupině (groups.md – bod 12b; Martin 6. 12. 2026: „jedna skupina smí mít lidi
// z víc vsí rodu – sejdou se, kam je hráč pošle“): výprava hráče je jedna, ves člověka je
// `ref.villageId`, domov vsi z `homes`. Domů jde každý do své vsi, ztráty dostane jeho ves.

const LHOTA = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const BROD = { villageId: 'brod', name: 'Brod', cell: { x: 1, y: 0 }, pos: { x: -300, z: 5 } };
/** Sraz na mapě Lhoty. */
const MEET = { x: 300, z: 5 };

const man = (id: number, age = 25): Person => kin({ id, age, sex: 'male' }, SUMMER);

function villages(): Record<string, VillageState> {
  return { lhota: village([man(1, 40), man(2)]), brod: village([man(11), man(12)]) };
}

function worldOf(vs: Record<string, VillageState> = villages()): CampaignWorld {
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

function command(tick: number, seq: number, body: JourneyCommand): JourneyIntent {
  return { tick, seq, byPlayer: 'p1', body };
}

const GO_MEET = { kind: 'go', cell: LHOTA.cell, pos: MEET } as const;

/** Lidé Lhoty jdou na sraz; o dva takty později lidé Brodu (rozkaz s domovem Brodu). */
function mustered(): { start: JourneyState; intents: JourneyIntent[] } {
  const start = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: LHOTA,
      recruits: [recruit('lhota', 1), recruit('lhota', 2)],
      startMs: msOfTick(LAUNCH, clock),
      order: GO_MEET,
    },
    clock,
  );
  const intents = [
    command(LAUNCH + 2, 1, {
      kind: 'order',
      order: GO_MEET,
      recruits: [recruit('brod', 11), recruit('brod', 12)],
      home: BROD,
    }),
  ];
  return { start, intents };
}

/** Krok po kouscích, dokud neplatí `done` (nejvýš `limit` taktů). */
function stepUntil(
  start: JourneyState,
  intents: readonly JourneyIntent[],
  done: (s: JourneyState) => boolean,
  world: CampaignWorld = worldOf(),
  limit = 3000,
): { state: JourneyState; events: { villageId: string; kind: string; personId?: number }[] } {
  let state = start;
  const events: { villageId: string; kind: string; personId?: number }[] = [];
  while (!done(state) && state.tick < start.tick + limit) {
    const step = stepJourney(state, state.tick + 20, intents, world);
    expect(step.waiting).toBeNull();
    for (const e of step.villageEvents) {
      const body = e.body as { kind: string; personId?: number };
      events.push({
        villageId: e.villageId,
        kind: body.kind,
        ...(body.personId !== undefined ? { personId: body.personId } : {}),
      });
    }
    state = step.state;
  }
  return { state, events };
}

const atMeet = (s: JourneyState): boolean =>
  s.members.length === 4 &&
  s.groups.every((g) => g.arrived && sameCell(g.cell, LHOTA.cell) && g.pos.x === MEET.x);

describe('skupina z lidí víc vsí (Úloha B9)', () => {
  it('lidé dvou vsí se sejdou, kam je hráč pošle – lidé Brodu vyjdou od svého dvorce', () => {
    const { start, intents } = mustered();
    // hned po rozkazu stojí lidé Brodu doma v Brodu
    const early = stepJourney(start, LAUNCH + 2, intents, worldOf()).state;
    expect(early.homes).toEqual({ brod: BROD });
    const brodGroup = early.groups.find((g) =>
      early.members.some((m) => m.group === g.id && m.ref.villageId === 'brod'),
    )!;
    expect(brodGroup.cell).toEqual(BROD.cell);
    const { state } = stepUntil(start, intents, atMeet);
    expect(atMeet(state)).toBe(true);
  });

  it('Domů skupinu rozdělí podle vsí – každý dojde do své vsi a ta ho dostane zpět', () => {
    const { start, intents } = mustered();
    const met = stepUntil(start, intents, atMeet).state;
    // hráč vybere všechny čtyři a dá jim jeden rozkaz – jedna skupina
    const tick = met.tick + 1;
    const joined = stepJourney(
      met,
      tick,
      [command(tick, 2, { kind: 'order', order: GO_MEET, people: [1, 2, 11, 12] })],
      worldOf(),
    ).state;
    expect(joined.parties).toHaveLength(1);
    // Domů – hloučky podle vsí, každý se svým dvorcem jako cílem
    const home = [command(tick + 1, 3, { kind: 'order', order: { kind: 'home' } })];
    const split = stepJourney(joined, tick + 1, home, worldOf()).state;
    expect(split.parties).toHaveLength(1);
    const goals = split.groups.map((g) => {
      const ids = split.members.filter((m) => m.group === g.id).map((m) => m.ref.villageId);
      return { villages: [...new Set(ids)], goal: g.goal };
    });
    expect(goals).toEqual(
      expect.arrayContaining([
        { villages: ['lhota'], goal: { cell: LHOTA.cell, pos: LHOTA.pos } },
        { villages: ['brod'], goal: { cell: BROD.cell, pos: BROD.pos } },
      ]),
    );
    const { state, events } = stepUntil(split, home, (s) => s.phase === 'done');
    expect(state.phase).toBe('done');
    const ends = events.filter((e) => e.kind === 'away-ends').map((e) => e.villageId);
    expect(new Set(ends)).toEqual(new Set(['lhota', 'brod']));
  });

  it('ztráty jdou do vsi padlého; kdo doma zemřel, je padlý podle své vsi', () => {
    const { start, intents } = mustered();
    const met = stepUntil(start, intents, atMeet).state;
    const party = met.groups.find((g) =>
      met.members.some((m) => m.group === g.id && m.ref.personId === 11),
    )!.party;
    const tick = met.tick + 1;
    const losses = stepJourney(
      met,
      tick,
      [
        command(tick, 2, {
          kind: 'army-losses',
          party,
          fallen: [11],
          wounded: [],
          turnHome: false,
        }),
      ],
      worldOf(),
    );
    const casualty = losses.villageEvents.find((e) => e.body.kind === 'journey-casualty');
    expect(casualty?.villageId).toBe('brod');
    // muži 2 a 12 zemřeli doma – každý padlý podle své vsi (číslo 12 ve Lhotě má jiný člověk)
    const vs = { lhota: village([man(1, 40), man(12)]), brod: village([man(11)]) };
    const day = stepUntil(losses.state, [], (s) => s.day > losses.state.day, worldOf(vs)).state;
    const alive = day.members.filter((m) => m.status === 'active').map((m) => m.ref.personId);
    expect(alive).toEqual([1]);
  });
});
