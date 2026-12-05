import { describe, expect, it } from 'vitest';
import { applyInboxDay } from '../../village/core/inbox';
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

// Výjezd vojvody a mor (disasters.md – Mor; plán 2026-12-04-plagues.md – Úloha 11 a Dluhy): pobyt
// na mapě vsi s morem – výjezd ho nese 30 dní a přinese domů (`away-ends` s `plague`), z domova
// s morem ho vynese a cizí ves, na jejíž mapě stojí, nakazí (`journey-plague`). Cesta jako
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

/** Mor ve vsi od léta – domácnost 7 nemocná. */
const PLAGUE_STATE = {
  since: SUMMER,
  source: 'caravan' as const,
  sick: { 7: SUMMER + 40 },
  done: [],
  dead: 0,
};

/** Kněžice na východní mapě (dům u cesty k FAR); s morem, je-li `plague`, Lhota s `homePlague`. */
function worldWith(plague: boolean, homePlague = false): CampaignWorld {
  const knezice = village(
    [kin({ id: 1, age: 30, sex: 'male' })],
    [{ ...dwelling(7), position: { x: -700, z: 80, rotation: 0 } }],
  );
  if (plague) knezice.plague = structuredClone(PLAGUE_STATE);
  const lhota = village([1, 2].map((id) => kin({ id, age: 30, sex: 'male' })));
  if (homePlague) lhota.plague = structuredClone(PLAGUE_STATE);
  const villages: Record<string, VillageState> = { lhota, knezice };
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
    expect(step.state.plagueTo).toBeUndefined();
    expect(step.villageEvents.filter((e) => e.villageId === 'knezice')).toEqual([]);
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
    expect(step.villageEvents.filter((e) => e.villageId === 'knezice')).toEqual([]);
  });

  // plán nákaz 2026-12-04 – Dluhy (návrh Clauda): výjezd vynese mor z domova a přinese ho cizí vsi
  it('z domova s morem – výjezd mor vynese a ves bez moru, na jejíž mapě stojí, jednou nakazí', () => {
    const step = stepJourney(journey(), TRIP_END, TRIP, worldWith(false, true));
    expect(step.state.plagueUntil).toBeDefined();
    const brought = step.villageEvents.filter((e) => e.body.kind === 'journey-plague');
    expect(brought).toHaveLength(1);
    expect(brought[0]).toMatchObject({
      villageId: 'knezice',
      ref: 'journey:j1:plague:knezice',
      body: { kind: 'journey-plague', journeyId: 'j1', fromName: 'Lhota' },
    });
    expect(step.state.plagueTo).toEqual(['knezice']);
    // domů ho nese dál (vyšel s ním před pár dny)
    const end = step.villageEvents.find((e) => e.body.kind === 'away-ends');
    expect(end?.body).toMatchObject({ plague: true });
  });

  it('z domova s morem – mor nese od dne, kdy hlouček opustil domovskou mapu', () => {
    const start = journey({ kind: 'go', pos: FAR, cell: EAST });
    const world = worldWith(false, true);
    let tick = LAUNCH + 10;
    let state = stepJourney(start, tick, [], world).state;
    while (state.groups[0]!.cell.x === 0) {
      expect(state.plagueUntil).toBeUndefined();
      tick += 10;
      state = stepJourney(start, tick, [], world).state;
      expect(tick).toBeLessThan(TRIP_END);
    }
    expect(state.plagueUntil).toBeGreaterThan(state.day);
    expect(state.plagueUntil).toBeLessThanOrEqual(state.day + PLAGUE.carryDays);
  });

  it('ves s morem výjezd s morem nenakazí – jen ho chytí', () => {
    const start = { ...journey(), plagueUntil: SUMMER + 100 };
    const step = stepJourney(start, TRIP_END, TRIP, worldWith(true));
    expect(step.villageEvents.filter((e) => e.body.kind === 'journey-plague')).toEqual([]);
  });

  it('`journey-plague` nakazí domácnost vsi, zavřenou ves ne', () => {
    const day = SUMMER + 6;
    const apply = (closed: boolean): VillageState => {
      const v = village(
        [kin({ id: 1, age: 30, sex: 'male' })],
        [{ ...dwelling(7), position: { x: -700, z: 80, rotation: 0 } }],
      );
      if (closed) v.closed = { since: SUMMER, by: 'steward' };
      applyInboxDay(v, day, [
        {
          id: 'e1',
          villageId: 'knezice',
          day,
          seq: 1,
          body: { kind: 'journey-plague', journeyId: 'j1', fromName: 'Lhota' },
        },
      ]);
      return v;
    };
    const open = apply(false);
    expect(open.plague).toMatchObject({ source: 'journey', fromName: 'Lhota' });
    expect(Object.keys(open.plague!.sick)).toHaveLength(1);
    expect(apply(true).plague).toBeUndefined();
  });
});
