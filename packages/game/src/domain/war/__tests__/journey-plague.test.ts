import { describe, expect, it } from 'vitest';
import type { GridCell } from '../../village/people/world-grid';
import { PLAGUE } from '../../village/rules/rules-contagion';
import type { VillageState } from '../../village/types';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { newJourney, stepJourney } from '../journey';
import type { JourneyIntent, JourneyOrder, JourneyState } from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { msOfTick } from '../ticks';
import { flat, LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Výjezd vojvody a mor (disasters.md – Mor; plán 2026-12-04-plagues.md – Úloha 11): pobyt na mapě
// vsi s morem – výjezd ho nese 30 dní a přinese domů (`away-ends` s `plague`). Cesta jako
// `journey.test.ts` – přes okraj na východní mapu Kněžic, tam 3 dny čekání a sama domů.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const EAST: GridCell = { x: 1, y: 0 };
const FAR: Pos = { x: -655, z: 5 };
const TRIP: JourneyIntent[] = [
  { tick: LAUNCH + 300, seq: 1, byPlayer: 'p1', body: { kind: 'cross', cell: EAST } },
  { tick: LAUNCH + 1000, seq: 2, byPlayer: 'p1', body: { kind: 'go', pos: FAR } },
];
const TRIP_END = LAUNCH + 3600;

function journey(order: JourneyOrder = { kind: 'go', pos: { x: 305, z: 5 } }): JourneyState {
  const state = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: [1, 2].map((personId) => ({
        ref: { villageId: 'lhota', personId },
        lord: personId === 1,
        strength: 2,
        fight: 50,
        ...(personId === 1 ? { name: 'Bořivoj' } : {}),
      })),
      startMs: msOfTick(LAUNCH, clock),
      order,
    },
    clock,
  );
  for (const m of state.members) Object.assign(m, { mounted: true, horse: 'ridden' as const });
  return state;
}

/** Kněžice na východní mapě (dům u cesty k FAR); s morem, je-li `plague`. */
function worldWith(plague: boolean): CampaignWorld {
  const knezice = village(
    [kin({ id: 1, age: 30, sex: 'male' })],
    [{ ...dwelling(7), position: { x: -700, z: 80, rotation: 0 } }],
  );
  if (plague)
    knezice.plague = {
      since: SUMMER,
      source: 'caravan',
      sick: { 7: SUMMER + 40 },
      done: [],
      dead: 0,
    };
  const villages: Record<string, VillageState> = {
    lhota: village([1, 2].map((id) => kin({ id, age: 30, sex: 'male' }))),
    knezice,
  };
  const foreign: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 ? foreign : MEADOW),
    villageAt: (id) => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    grids: new MarchGridMemo(),
  };
}

describe('výjezd vojvody a mor', () => {
  it('pobyt ve vsi s morem – výjezd ho nese domů 30 dní od posledního dne pobytu', () => {
    const step = stepJourney(journey(), TRIP_END, TRIP, worldWith(true));
    expect(step.state.phase).toBe('done');
    const home = step.villageEvents.filter((e) => e.body.kind === 'away-ends');
    expect(home).toHaveLength(1);
    const end = home[0]!;
    expect(end.body).toMatchObject({ kind: 'away-ends', refId: 'j1', plague: true });
    // poslední den pobytu: dojetí domů trvá den, mor nese ještě skoro celý měsíc
    expect(step.state.plagueUntil).toBeGreaterThan(end.day);
    expect(step.state.plagueUntil).toBeLessThanOrEqual(end.day + PLAGUE.carryDays);
  });

  it('ves bez moru – výjezd beze změny', () => {
    const step = stepJourney(journey(), TRIP_END, TRIP, worldWith(false));
    expect(step.state.plagueUntil).toBeUndefined();
    const end = step.villageEvents.find((e) => e.body.kind === 'away-ends');
    expect(end?.body).toEqual({ kind: 'away-ends', refId: 'j1', untilDay: end?.day });
  });

  it('za pochodu mapou vsi mor nechytí – až když na ní stojí', () => {
    const start = journey({ kind: 'go', pos: FAR, cell: EAST });
    const world = worldWith(true);
    let tick = LAUNCH + 10;
    let state = stepJourney(start, tick, [], world).state;
    while (!(state.groups[0]!.cell.x === 1 && !state.groups[0]!.arrived)) {
      tick += 10;
      state = stepJourney(start, tick, [], world).state;
      expect(tick).toBeLessThan(TRIP_END);
    }
    expect(state.plagueUntil).toBeUndefined();
    while (!state.groups[0]!.arrived) {
      tick += 10;
      state = stepJourney(start, tick, [], world).state;
      expect(tick).toBeLessThan(TRIP_END);
    }
    expect(state.plagueUntil).toBe(state.day + PLAGUE.carryDays);
  });

  it('nesl-li mor déle než 30 dní, domů ho nepřinese', () => {
    const start = { ...journey(), plagueUntil: SUMMER };
    const step = stepJourney(start, TRIP_END, TRIP, worldWith(false));
    const end = step.villageEvents.find((e) => e.body.kind === 'away-ends');
    expect(end?.body).not.toHaveProperty('plague');
  });
});
