import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import type { GridCell } from '../../village/people/world-grid';
import type { VillageMail, VillageState } from '../../village/types';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { TIDINGS } from '../../world/rules-tidings';
import type { Tiding, TidingFact } from '../../world/tidings';
import type { CampaignMap, CampaignWorld, RaidTraceSpot } from '../campaign-types';
import { newJourney, stepJourney } from '../journey';
import { newMessengerJourney } from '../journey-messenger';
import type { JourneyIntent, JourneyState } from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { msOfTick } from '../ticks';
import { flat, LAUNCH, SUMMER, world as clock } from './campaign-fixtures';

// Skupiny nesou zprávy (news.md – Pravidla 1–2; plán zpráv 2026-12-08 – Úloha 7, Rozhodnutí
// plánu 3): výprava vymění zprávy s každou vsí, na jejíž mapě stojí hlouček, nejvýš jednou za den
// a ves; domů je přinese s lidmi; kdo projde do 150 m od místa přepadení, zprávu zná. Cesta jako
// `journey-plague.test.ts` – přes okraj na východní mapu Kněžic, tam 3 dny čekání a sama domů.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const EAST: GridCell = { x: 1, y: 0 };
const FAR: Pos = { x: -655, z: 5 };
const TRIP: JourneyIntent[] = [
  { tick: LAUNCH + 300, seq: 1, byPlayer: 'p1', body: { kind: 'cross', cell: EAST } },
  { tick: LAUNCH + 1000, seq: 2, byPlayer: 'p1', body: { kind: 'go', pos: FAR } },
];
const TRIP_END = LAUNCH + 3600;

const VINE: TidingFact = { kind: 'discovery', discovery: 'vineyard' };
const RAID: TidingFact = { kind: 'raid', cell: { x: 3, y: 2 }, day: SUMMER - 5 };

/** Výprava Bořivoje a jednoho muže na koních (jako `journey-plague.test.ts`). */
function journey(): JourneyState {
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
      order: { kind: 'go', pos: { x: 305, z: 5 } },
    },
    clock,
  );
  for (const m of state.members) Object.assign(m, { mounted: true, horse: 'ridden' as const });
  return state;
}

interface Setup {
  lhota?: Tiding[];
  /** null – Kněžice mimo zprávy (bez `tidings`). */
  knezice?: Tiding[] | null;
  traces?: RaidTraceSpot[];
}

/** Lhota na domovské mapě, Kněžice na východní; stopy přepadení na mapách. */
function worldWith(setup: Setup = {}): CampaignWorld {
  const lhota = village([1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male' })));
  lhota.tidings = setup.lhota ?? [{ fact: VINE, since: SUMMER - 10 }];
  const knezice = village([kin({ id: 1, age: 30, sex: 'male' })]);
  const known = setup.knezice === undefined ? [{ fact: RAID, since: SUMMER - 4 }] : setup.knezice;
  if (known !== null) knezice.tidings = known;
  const villages: Record<string, VillageState> = { lhota, knezice };
  const map = (id: string): CampaignMap => ({
    landscape: flat(),
    obstacles: null,
    villageIds: [id],
  });
  const maps = { home: map('lhota'), east: map('knezice') };
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 ? maps.east : maps.home),
    villageAt: (id) => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    villageNameOf: (id) => (id === 'knezice' ? 'Kněžice' : null),
    grids: new MarchGridMemo(),
    partiesOn: () => [],
    raidTracesOn: (cell) => (setup.traces ?? []).filter((t) => t.cell.x === cell.x),
  };
}

function tidingEvents(events: readonly NewVillageEvent[], villageId: string): NewVillageEvent[] {
  return events.filter((e) => e.villageId === villageId && e.body.kind === 'tidings');
}

function factsOf(events: readonly NewVillageEvent[]): TidingFact[] {
  return events.flatMap((e) => (e.body.kind === 'tidings' ? e.body.tidings : []));
}

describe('skupiny nesou zprávy', () => {
  it('výprava vezme zprávy Lhoty, Kněžicím řekne vinici a domů přinese jejich přepadení', () => {
    const step = stepJourney(journey(), TRIP_END, TRIP, worldWith());
    expect(step.state.phase).toBe('done');
    const there = tidingEvents(step.villageEvents, 'knezice');
    expect(there.length).toBeGreaterThan(0);
    for (const e of there) {
      expect(e.ref).toBe(`journey:j1:knezice:${e.day}`);
      expect(e.body).toEqual({ kind: 'tidings', tidings: [VINE], source: 'group' });
    }
    // nejvýš jednou za den a ves
    expect(new Set(there.map((e) => e.day)).size).toBe(there.length);
    const home = tidingEvents(step.villageEvents, 'lhota');
    expect(factsOf(home)).toContainEqual(RAID);
    expect(home.every((e) => e.body.kind === 'tidings' && e.body.source === 'group')).toBe(true);
    // návrat – hlouček, který došel domů, přinese zprávy s lidmi (den po dojetí jako `away-ends`)
    const back = step.villageEvents.find((e) => e.body.kind === 'away-ends')!;
    expect(home.some((e) => e.day === back.day)).toBe(true);
  });

  it('Kněžice mimo zprávy nic neslyší a výprava od nich nic nemá', () => {
    const step = stepJourney(journey(), TRIP_END, TRIP, worldWith({ knezice: null }));
    expect(tidingEvents(step.villageEvents, 'knezice')).toEqual([]);
    // domů jen zprávy, které výprava vzala doma (návrat nese všechny – ves je sloučí)
    expect(factsOf(tidingEvents(step.villageEvents, 'lhota'))).toEqual([VINE]);
  });

  it('výprava bez zpráv (z doby před změnou) nic nenese', () => {
    const start = journey();
    delete start.tidings;
    const step = stepJourney(start, TRIP_END, TRIP, worldWith());
    expect(step.villageEvents.filter((e) => e.body.kind === 'tidings')).toEqual([]);
    expect(step.state.tidings).toBeUndefined();
    expect(step.state.talked).toBeUndefined();
  });

  it('stopy přepadení – zná jen ten, kdo prošel do 150 m od místa, a jen platné', () => {
    const near: RaidTraceSpot = { cell: EAST, day: SUMMER - 2, at: { x: FAR.x + 60, z: FAR.z } };
    const far: RaidTraceSpot = { cell: EAST, day: SUMMER - 3, at: { x: 600, z: 600 } };
    const old: RaidTraceSpot = { cell: EAST, day: SUMMER - TIDINGS.raidDays - 1 };
    const anywhere: RaidTraceSpot = { cell: EAST, day: SUMMER - 1 };
    const traces = [near, far, old, anywhere];
    const step = stepJourney(journey(), TRIP_END, TRIP, worldWith({ knezice: null, traces }));
    const facts = factsOf(tidingEvents(step.villageEvents, 'lhota'));
    const raid = (t: RaidTraceSpot): TidingFact => ({ kind: 'raid', cell: EAST, day: t.day });
    expect(facts).toContainEqual(raid(near));
    expect(facts).toContainEqual(raid(anywhere));
    expect(facts).not.toContainEqual(raid(far));
    expect(facts).not.toContainEqual(raid(old));
  });

  it('nenačtené stopy krok zastaví, dokud je svět nedodá', () => {
    const world = { ...worldWith(), raidTracesOn: (): null => null };
    const step = stepJourney(journey(), LAUNCH + 10, [], world);
    expect(step.waiting?.cells).toEqual([HOME.cell]);
  });

  it('výprava po kouscích = vcelku', () => {
    const traces: RaidTraceSpot[] = [{ cell: EAST, day: SUMMER - 1 }];
    const world = worldWith({ traces });
    const whole = stepJourney(journey(), TRIP_END, TRIP, world);
    let state = journey();
    const events: NewVillageEvent[] = [];
    for (let t = LAUNCH + 97; state.phase !== 'done'; t += 97) {
      const r = stepJourney(
        state,
        Math.min(t, TRIP_END),
        TRIP.filter((i) => i.tick > state.tick && i.tick <= t),
        world,
      );
      events.push(...r.villageEvents);
      state = JSON.parse(JSON.stringify(r.state)) as JourneyState;
      expect(t).toBeLessThan(TRIP_END + 97);
    }
    expect(state).toEqual(JSON.parse(JSON.stringify(whole.state)));
    expect(events).toEqual(whole.villageEvents);
  }, 60_000);

  it('posel se po doručení vrátí se zprávami cílové vsi', () => {
    const mail: VillageMail = {
      villageId: 'knezice',
      day: 0,
      ref: 'order:lhota:knezice:tools:1',
      body: {
        kind: 'order-ready',
        ready: { villageId: 'lhota', name: 'Lhota', good: 'tools', amount: 5 },
      },
    };
    const knezice = { villageId: 'knezice', name: 'Kněžice', cell: EAST, pos: { x: -800, z: 5 } };
    let state = newMessengerJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: HOME,
        startMs: msOfTick(LAUNCH, clock),
      },
      {
        recruit: { ref: { villageId: 'lhota', personId: 2 }, lord: false, strength: 0.4, fight: 0 },
        to: knezice,
        mail,
      },
      clock,
    );
    const events: NewVillageEvent[] = [];
    for (let t = LAUNCH + 50; state.phase !== 'done'; t += 50) {
      const r = stepJourney(state, t, [], worldWith());
      events.push(...r.villageEvents);
      state = r.state;
      expect(t).toBeLessThan(LAUNCH + 6000);
    }
    expect(events.some((e) => e.ref === mail.ref)).toBe(true);
    expect(factsOf(tidingEvents(events, 'knezice'))).toContainEqual(VINE);
    expect(factsOf(tidingEvents(events, 'lhota'))).toContainEqual(RAID);
  });
});
