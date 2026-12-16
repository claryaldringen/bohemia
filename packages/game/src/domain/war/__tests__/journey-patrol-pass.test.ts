import { describe, expect, it } from 'vitest';
import { length2 } from '../../landscape/det-math';
import { applyInboxDay, type VillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { sameCell } from '../../village/people/world-grid';
import type { VillageState } from '../../village/types';
import type { CampaignWorld } from '../war-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type {
  JourneyGroup,
  JourneyIntent,
  JourneyOrder,
  JourneyRecruit,
  JourneyState,
  JourneyStep,
} from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import {
  OPEN_DIRECTION,
  patrolKey,
  tollPlaceOf,
  type PatrolDirection,
  type PatrolPoint,
  type PatrolSettings,
} from '../patrol-types';
import { JOURNEY, WAR } from '../rules-war';
import { dayOfTick, hoursPerTick, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, world as clock } from './war-fixtures';

// Výprava pěšky u hlídky (patrols.md – Rozhodnutí plánu 8; plán 2026-12-05-patrols – Úloha 11):
// hlouček, který vstoupí do dohledu hlídky v blokovaném směru, zaplatí z mincí domovské vsi, nebo
// zastaví na posledním místě mimo dohled. Svět v paměti jako `journey-patrol.test.ts`; hlídky dává
// `patrolsOn` (v kole workeru registr – `computeWithLoads`).

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
/** Cíl za hlídkou – skupina jde od dvorce po přímce na východ. */
const GOAL: Pos = { x: 605, z: 5 };
/** Hlídka na cestě – dohled 150 m začíná 150 m od domova. */
const SPOT: Pos = { x: 300, z: 5 };
/** Čekání na místě v taktech (3 herní dny). */
const WAIT = Math.round((JOURNEY.waitDays * 24) / hoursPerTick(clock));

const dir = (blocked: boolean, feeCoins = 0, ownPass = true): PatrolDirection => ({
  blocked,
  feeCoins,
  ownPass,
});
/** Mýto 5 mincí ven (od dvorce), dovnitř volno. */
const TOLL_OUT: PatrolSettings = { inward: OPEN_DIRECTION, outward: dir(true, 5) };
/** Úplné uzavření – vlastní neprojdou ani jedním směrem. */
const SHUT: PatrolSettings = { inward: dir(true, 9, false), outward: dir(true, 9, false) };

/** Hlídka (hlouček 1 výpravy `journeyId`) vsi `homeVillageId` v SPOT, cíl směru dvorec Lhoty. */
function patrolAt(journeyId: string, homeVillageId: string, settings: PatrolSettings): PatrolPoint {
  return {
    key: patrolKey(journeyId, 1),
    journeyId,
    homeVillageId,
    houseId: `h:${homeVillageId}`,
    playerId: `p:${homeVillageId}`,
    partyId: 0,
    groupId: 1,
    cell: { ...HOME.cell },
    pos: { ...SPOT },
    sightM: WAR.sight.openM,
    target: { ...HOME.pos },
    settings,
  };
}

/** Cizí hlídka Brodu s mýtem ven. */
const BROD_TOLL = patrolAt('j9', 'brod', TOLL_OUT);
/** Hlídka Lhoty (jiná výprava vsi) s úplným uzavřením. */
const OWN_SHUT = patrolAt('j8', 'lhota', SHUT);

const GRIDS = new MarchGridMemo();

/** Lhota s mincemi `coins`. */
function lhota(coins: number): VillageState {
  return village(
    [1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male' })),
    undefined,
    {
      ...(coins > 0 ? { coins } : {}),
    },
  );
}

/** Svět z louky; hlídky `points` (null = svět bez hlídek – `patrolsOn` chybí). */
function worldOf(points: readonly PatrolPoint[] | null, coins = 20): CampaignWorld {
  const villages: Record<string, VillageState> = { lhota: lhota(coins) };
  return {
    clock,
    grids: GRIDS,
    landscapeOf: () => MEADOW,
    villageAt: (id): VillageState | null => villages[id] ?? null,
    villageGone: (id) => villages[id] === undefined,
    ...(points === null
      ? {}
      : { patrolsOn: (cell) => points.filter((p) => sameCell(p.cell, cell)) }),
  };
}

function person(personId: number): JourneyRecruit {
  return {
    ref: { villageId: 'lhota', personId },
    lord: personId === 1,
    strength: 2,
    fight: 50,
    ...(personId === 1 ? { name: 'Bořivoj' } : {}),
  };
}

function start(order: JourneyOrder = { kind: 'go', pos: GOAL }, id = 'j1'): JourneyState {
  return newJourney(
    {
      id,
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: [person(1), person(2)],
      startMs: msOfTick(LAUNCH, clock),
      order,
    },
    clock,
  );
}

function homeOrder(tick: number): JourneyIntent {
  return { tick, seq: 1, byPlayer: 'p1', body: { kind: 'order', order: { kind: 'home' } } };
}

const only = (s: JourneyState): JourneyGroup => {
  expect(s.groups).toHaveLength(1);
  return s.groups[0]!;
};
const fromSpot = (p: Pos): number => length2(p.x - SPOT.x, p.z - SPOT.z);
const tolls = (step: JourneyStep): unknown[] =>
  step.villageEvents
    .filter((e) => e.body.kind === 'toll-paid' || e.body.kind === 'toll-spent')
    .map((e) => ({ villageId: e.villageId, body: e.body }));
const stopped = (step: JourneyStep): unknown[] =>
  step.notices.filter((n) => n.kind === 'patrol-stopped').map((n) => n.payload);

/** První takt dne po dni taktu `tick`. */
function nextDayTick(tick: number): number {
  const day = dayOfTick(tick, clock);
  let t = tick;
  while (dayOfTick(t, clock) === day) t++;
  return t;
}

/** Dopočet po kouscích `chunk` taktů – stav a sloučené události a upozornění. */
function inChunks(
  s: JourneyState,
  toTick: number,
  chunk: number,
  w: CampaignWorld,
  intents: readonly JourneyIntent[] = [],
): Pick<JourneyStep, 'state' | 'villageEvents' | 'notices'> {
  let state = s;
  const villageEvents: JourneyStep['villageEvents'] = [];
  const notices: JourneyStep['notices'] = [];
  while (state.tick < toTick && !journeyFinished(state)) {
    const step = stepJourney(state, Math.min(toTick, state.tick + chunk), intents, w);
    expect(step.waiting).toBeNull();
    state = step.state;
    villageEvents.push(...step.villageEvents);
    notices.push(...step.notices);
  }
  return { state, villageEvents, notices };
}

describe('výprava pěšky u hlídky', () => {
  it('hlouček zaplatí cizí hlídce jednou', () => {
    const step = stepJourney(start(), LAUNCH + 900, [], worldOf([BROD_TOLL]));
    expect(only(step.state)).toMatchObject({ pos: GOAL, arrived: true });
    expect(only(step.state).paidPatrols).toBeUndefined();
    expect(tolls(step)).toEqual([
      // vsi hlídky pošle mince Lhota sama, až je zapíše (odchozí schránka – jen skutečně ubrané)
      {
        villageId: 'lhota',
        body: {
          kind: 'toll-spent',
          key: BROD_TOLL.key,
          coins: 5,
          to: {
            villageId: 'brod',
            ref: expect.stringMatching(/^journey:j1:\d+:paid:/),
            key: 'journey:j1',
            at: tollPlaceOf(BROD_TOLL),
          },
        },
      },
    ]);
    expect(stopped(step)).toEqual([]);
    // v dohledu má zaplaceno – další krok neplatí znovu
    const inSight = stepJourney(start(), LAUNCH + 300, [], worldOf([BROD_TOLL]));
    expect(fromSpot(only(inSight.state).pos)).toBeLessThan(WAR.sight.openM);
    expect(only(inSight.state).paidPatrols).toEqual([BROD_TOLL.key]);
    expect(inSight.state.tollSpent).toEqual({ day: dayOfTick(LAUNCH + 300, clock), coins: 5 });
  });

  it('dvě výpravy téže vsi zaplatí týž den nejvýš mince vsi – mince nevzniknou', () => {
    // Lhota má 5 mincí, každá výprava vidí stav vsi ke konci včerejška a zaplatí 5
    const world = worldOf([BROD_TOLL], 5);
    const events = [
      ...stepJourney(start(), LAUNCH + 900, [], world).villageEvents,
      ...stepJourney(start({ kind: 'go', pos: GOAL }, 'j2'), LAUNCH + 900, [], world).villageEvents,
    ];
    const villages: Record<string, VillageState> = {
      lhota: structuredClone(world.villageAt('lhota', 0)!),
      brod: village([kin({ id: 9, age: 30, sex: 'male' })]),
    };
    const coins = (): number => (villages.lhota!.coins ?? 0) + (villages.brod!.coins ?? 0);
    const before = coins();
    let seq = 0;
    const asEvent = (e: {
      villageId: string;
      day: number;
      ref: string;
      body: unknown;
    }): VillageEvent =>
      ({ id: e.ref, villageId: e.villageId, day: e.day, seq: seq++, body: e.body }) as VillageEvent;
    for (const day of [...new Set(events.map((e) => e.day))].sort((a, b) => a - b)) {
      for (const id of ['lhota', 'brod']) {
        const today = events.filter((e) => e.villageId === id && e.day === day).map(asEvent);
        applyInboxDay(villages[id]!, day, today);
      }
      // pošta Lhoty (odchozí schránka) do Brodu – druhý zápis téhož `ref` se zahodí
      const mail = (villages.lhota!.outbox ?? []).filter((m) => m.villageId === 'brod');
      delete villages.lhota!.outbox;
      const refs = new Set<string>();
      const once = mail.filter((m) => !refs.has(m.ref) && refs.add(m.ref));
      for (const m of once) applyInboxDay(villages.brod!, m.day, [asEvent(m)]);
    }
    expect(coins()).toBe(before);
    expect(villages.brod!.coins).toBe(5);
    expect(villages.lhota!.coins).toBeUndefined();
  });

  it('bez mincí zastaví mimo dohled a stojí', () => {
    const step = stepJourney(start(), LAUNCH + 900, [], worldOf([BROD_TOLL], 4));
    const g = only(step.state);
    expect(g.arrived).toBe(true);
    expect(fromSpot(g.pos)).toBeGreaterThan(WAR.sight.openM);
    expect(fromSpot(g.pos)).toBeLessThan(WAR.sight.openM + 2);
    expect(step.state.parties[0]).toMatchObject({ phase: 'out' });
    expect(tolls(step)).toEqual([]);
    expect(stopped(step)).toEqual([{ journeyId: 'j1', leader: 'Bořivoj', reason: 'toll' }]);
  });

  it('po zastavení a waitDays jde domů', () => {
    const w = worldOf([BROD_TOLL], 4);
    const held = stepJourney(start(), LAUNCH + 300, [], w).state;
    const at = held.parties[0]!.arrivedTick!;
    expect(at).toBeGreaterThan(LAUNCH);
    const waiting = stepJourney(held, at + WAIT, [], w).state;
    expect(waiting.parties[0]).toMatchObject({ phase: 'out' });
    const back = stepJourney(held, at + WAIT + 400, [], w);
    expect(journeyFinished(back.state)).toBe(true);
    expect(tolls(back)).toEqual([]);
  });

  it('vlastní lidé u vlastní hlídky s ownPass false stojí a zkoušejí to dál', () => {
    const w = worldOf([OWN_SHUT]);
    const first = stepJourney(start(), LAUNCH + 300, [], w);
    const g = only(first.state);
    expect(g).toMatchObject({ arrived: false, patrolHeld: dayOfTick(LAUNCH + 300, clock) });
    expect(fromSpot(g.pos)).toBeGreaterThan(WAR.sight.openM);
    expect(fromSpot(g.pos)).toBeLessThan(WAR.sight.openM + 2);
    expect(stopped(first)).toEqual([{ journeyId: 'j1', leader: 'Bořivoj', reason: 'blocked' }]);
    // čeká jako stojící skupina (waitDays běží)
    expect(first.state.parties[0]!.arrivedTick).not.toBeNull();
    // další den to zkusí znovu – hlídka stojí dál, hlouček taky (upozornění už ne)
    const day1 = nextDayTick(LAUNCH + 300);
    const again = stepJourney(first.state, day1 + 5, [], w);
    expect(only(again.state)).toMatchObject({ pos: g.pos, patrolHeld: dayOfTick(day1, clock) });
    expect(stopped(again)).toEqual([]);
    // hlídka odešla – další den projde a dojde do cíle
    const open = stepJourney(again.state, day1 + 900, [], worldOf([]));
    expect(only(open.state)).toMatchObject({ pos: GOAL, arrived: true });
    expect(only(open.state).patrolHeld).toBeUndefined();
    expect(open.state.parties[0]).toMatchObject({ phase: 'out' });
    expect(tolls(open)).toEqual([]);
  });

  it('vracející se skupina u vlastní hlídky nečeká waitDays – po otevření dojde domů', () => {
    const there = stepJourney(start(), LAUNCH + 800, [], worldOf([])).state;
    expect(only(there)).toMatchObject({ pos: GOAL, arrived: true });
    const w = worldOf([OWN_SHUT]);
    const order = [homeOrder(LAUNCH + 801)];
    const held = stepJourney(there, LAUNCH + 801 + WAIT + 400, order, w);
    const g = only(held.state);
    expect(held.state.parties[0]).toMatchObject({ phase: 'returning' });
    expect(g.arrived).toBe(false);
    expect(g.patrolHeld).toBeDefined();
    expect(fromSpot(g.pos)).toBeGreaterThan(WAR.sight.openM);
    expect(fromSpot(g.pos)).toBeLessThan(WAR.sight.openM + 2);
    expect(stopped(held)).toHaveLength(1);
    const home = stepJourney(held.state, held.state.tick + 1200, order, worldOf([]));
    expect(journeyFinished(home.state)).toBe(true);
  });

  it('vlastní hlídka se skupinou téže výpravy nepočítá', () => {
    const mine = patrolAt('j1', 'lhota', SHUT);
    const step = stepJourney(start(), LAUNCH + 900, [], worldOf([mine], 0));
    expect(only(step.state)).toMatchObject({ pos: GOAL, arrived: true });
    expect(tolls(step)).toEqual([]);
    expect(stopped(step)).toEqual([]);
  });

  it('bez hlídek beze změny – svět bez registru i prázdný registr', () => {
    const order = [homeOrder(LAUNCH + 1000)];
    const plain = stepJourney(start(), LAUNCH + 2000, order, worldOf(null));
    const empty = stepJourney(start(), LAUNCH + 2000, order, worldOf([]));
    expect(empty).toEqual(plain);
    expect(journeyFinished(plain.state)).toBe(true);
  });

  it('po kouscích = vcelku', () => {
    const cases: { w: CampaignWorld; to: number; intents?: JourneyIntent[] }[] = [
      { w: worldOf([BROD_TOLL]), to: LAUNCH + 900 },
      { w: worldOf([BROD_TOLL], 4), to: LAUNCH + 300 + WAIT + 400 },
      { w: worldOf([OWN_SHUT]), to: LAUNCH + 1200 },
    ];
    for (const { w, to } of cases) {
      const whole = stepJourney(start(), to, [], w);
      const parts = inChunks(start(), to, 37, w);
      expect(parts.state).toEqual(whole.state);
      expect(parts.villageEvents).toEqual(whole.villageEvents);
      expect(parts.notices).toEqual(whole.notices);
    }
  });
});
