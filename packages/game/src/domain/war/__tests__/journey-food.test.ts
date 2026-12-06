import { describe, expect, it } from 'vitest';
import type { GridCell } from '../../village/people/world-grid';
import type { VillageState } from '../../village/types';
import { DAY, kin, village } from '../../village/__tests__/kin-fixtures';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { takeTravelFood, travelFoodKg } from '../journey-food';
import type { JourneyIntent, JourneyRecruit, JourneyState, JourneyStep } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { GROUP, WAR } from '../rules-war';
import { dayOfTick, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, world as clock } from './campaign-fixtures';

// Jídlo skupiny na cestu (groups.md – body 4, 10, 21–23; plán 2026-12-06-groups – Úloha B1): odběr
// na 10 dní ze zásob vsi (poměrně, nemá-li ves dost), jídlo na cestě, doplnění doma, dezerce z hladu
// po vyjedení (vojvoda nikdy), dezertér jde domů a neposlouchá, zbytek jídla zpět do vsi.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const EAST: GridCell = { x: 1, y: 0 };
/** Denní potřeba dospělého (kg obilí) – člen bez dne narození je dospělý. */
const ADULT = 180 / 365;

function recruit(personId: number, foodKg?: number): JourneyRecruit {
  return {
    ref: { villageId: 'lhota', personId },
    lord: personId === 1,
    strength: 1,
    fight: 50,
    ...(foodKg === undefined ? {} : { foodKg }),
  };
}

function worldOf(villages: Record<string, VillageState>): CampaignWorld {
  return {
    clock,
    landscapeOf: (): CampaignMap => MEADOW,
    villageAt: (id): VillageState | null => villages[id] ?? null,
    villageGone: (id) => !(id in villages),
    grids: new MarchGridMemo(),
  };
}

/** Ves s lidmi `ids` (všichni ve stavu – nikdo nepadne) a zásobami `storesKg`. */
function lhota(ids: readonly number[], storesKg = 0): VillageState {
  const v = village(ids.map((id) => kin({ id, age: 30, sex: 'male' })));
  v.storesKg = storesKg;
  return v;
}

/** Výprava s lidmi `recruits`; bez `cell` stojí doma, s `cell` jde na sousední mapu. */
function party(recruits: JourneyRecruit[], cell?: GridCell): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits,
      startMs: msOfTick(LAUNCH, clock),
      ...(cell ? { order: { kind: 'go', pos: { x: 150, z: 150 }, cell } } : {}),
    },
    clock,
  );
}

/** První takt herního dne `day`. */
function firstTickOf(day: number): number {
  let tick = LAUNCH;
  while (dayOfTick(tick, clock) < day) tick++;
  return tick;
}

/** Rozkaz „Jdi sem“ na mapu `cell` každý druhý den – skupina nečeká a nejde sama domů. */
function keepOut(days: number, cell: GridCell): JourneyIntent[] {
  const start = dayOfTick(LAUNCH, clock);
  const out: JourneyIntent[] = [];
  for (let d = 2; d <= days; d += 2) {
    out.push({
      tick: firstTickOf(start + d) + 1,
      seq: d,
      byPlayer: 'p1',
      body: { kind: 'go', pos: { x: 150 + d, z: 150 }, cell },
    });
  }
  return out;
}

describe('travelFoodKg a takeTravelFood – jídlo na cestu ze zásob vsi', () => {
  it('10 dní podle potřeby věkové skupiny (Martin 6. 12. 2026), nejvýš nosnost muže', () => {
    expect(GROUP.foodDays).toBe(10);
    const adult = kin({ id: 1, age: 30, sex: 'male' });
    const child = kin({ id: 2, age: 12, sex: 'male' });
    expect(travelFoodKg(adult.bornDay, DAY)).toBeCloseTo(10 * ADULT, 9);
    expect(travelFoodKg(child.bornDay, DAY)).toBeCloseTo((10 * 100) / 365, 9);
    expect(travelFoodKg(undefined, DAY)).toBeCloseTo(10 * ADULT, 9);
    expect(travelFoodKg(adult.bornDay, DAY)).toBeLessThanOrEqual(WAR.carryKg.man);
  });

  it('ves s dost obilím: každý dostane 10 dní, zásoby ubudou o součet; osivo zůstane', () => {
    const v = lhota([1, 2, 3], 500);
    v.reservedSeedKg = 100;
    const kg = takeTravelFood(v, [1, 2], DAY);
    expect(kg.get(1)).toBeCloseTo(10 * ADULT, 9);
    expect(kg.get(2)).toBeCloseTo(10 * ADULT, 9);
    expect(kg.has(3)).toBe(false);
    expect(v.storesKg).toBeCloseTo(500 - 20 * ADULT, 9);
  });

  it('„Ať ves dá co má“: volného obilí na polovinu – každý polovinu, osivo ves nedá', () => {
    const v = lhota([1, 2], 100 + 10 * ADULT);
    v.reservedSeedKg = 100;
    const kg = takeTravelFood(v, [1, 2], DAY);
    expect(kg.get(1)).toBeCloseTo(5 * ADULT, 9);
    expect(kg.get(2)).toBeCloseTo(5 * ADULT, 9);
    expect(v.storesKg).toBeCloseTo(100, 9);
    const empty = lhota([1], 0);
    expect(takeTravelFood(empty, [1], DAY).get(1)).toBe(0);
    expect(empty.storesKg).toBe(0);
  });
});

describe('jídlo na cestě a dezerce z hladu (homeDay)', () => {
  it('den cesty ubere denní potřebu; člen bez zásoby (starší bod) nejí z ní', () => {
    const world = worldOf({ lhota: lhota([1, 2, 3]) });
    const start = party([recruit(1, 10 * ADULT), recruit(2, 10 * ADULT), recruit(3)], EAST);
    const day0 = start.day;
    const s = stepJourney(start, firstTickOf(day0 + 3) + 1, keepOut(3, EAST), world).state;
    const m = new Map(s.members.map((x) => [x.ref.personId, x]));
    expect(m.get(1)!.foodKg).toBeCloseTo(7 * ADULT, 9);
    expect(m.get(2)!.foodKg).toBeCloseTo(7 * ADULT, 9);
    expect(m.get(3)!.foodKg).toBeUndefined();
  });

  it('po vyjedení dezertují ≈ 5 % denně; vojvoda zůstane; dezertér jde domů a neposlouchá', () => {
    const ids = Array.from({ length: 20 }, (_, i) => i + 1);
    const world = worldOf({ lhota: lhota(ids) });
    const start = party(
      ids.map((id) => recruit(id, ADULT)),
      EAST,
    );
    const day0 = start.day;
    const intents = keepOut(12, EAST);
    const before = stepJourney(start, firstTickOf(day0 + 1) + 1, intents, world).state;
    // první den snědli celý příděl – nikdo nehladoví, nikdo neutekl
    expect(before.members.every((m) => m.foodKg === 0)).toBe(true);
    expect(before.parties.some((p) => p.deserter)).toBe(false);

    const s = stepJourney(start, firstTickOf(day0 + 12) + 1, intents, world).state;
    const deserters = s.parties.filter((p) => p.deserter);
    expect(deserters.length).toBeGreaterThan(0);
    for (const p of deserters) expect(p.phase).toBe('returning');
    const fled = new Set(
      s.members
        .filter((m) =>
          deserters.some((p) => s.groups.find((g) => g.id === m.group)?.party === p.id),
        )
        .map((m) => m.ref.personId),
    );
    const homeEnds = stepJourney(start, firstTickOf(day0 + 12) + 1, intents, world).villageEvents;
    const back = homeEnds.flatMap((e) =>
      e.body.kind === 'away-ends' ? (e.body.personIds ?? []) : [],
    );
    expect(fled.size + back.length).toBeGreaterThan(0);
    expect(fled.has(1)).toBe(false);
    expect(back).not.toContain(1);
    const lord = s.members.find((m) => m.ref.personId === 1)!;
    expect(s.groups.find((g) => g.id === lord.group)!.cell).toEqual(EAST);

    // rozkaz všem: dezertéři dál jdou domů
    const order: JourneyIntent = {
      tick: s.tick + 1,
      seq: 99,
      byPlayer: 'p1',
      body: { kind: 'order', order: { kind: 'go', pos: { x: 100, z: 100 }, cell: EAST } },
    };
    const after = stepJourney(s, s.tick + 1, [order], world).state;
    for (const p of after.parties.filter((x) => x.deserter)) expect(p.phase).toBe('returning');
  });

  it('doma (na mapě domovské vsi) si lidé doplní jídlo ze zásob vsi; ves dostane journey-food', () => {
    const world = worldOf({ lhota: lhota([1, 2], 1000) });
    const start = party([recruit(1, ADULT), recruit(2, ADULT)]);
    const step = stepJourney(start, firstTickOf(start.day + 1) + 1, [], world);
    // doplnění na 10 dní, pak den jídla
    for (const m of step.state.members) expect(m.foodKg).toBeCloseTo(9 * ADULT, 9);
    const food = step.villageEvents.filter((e) => e.body.kind === 'journey-food');
    expect(food).toHaveLength(1);
    expect(food[0]!.villageId).toBe('lhota');
    expect(food[0]!.body).toEqual({
      kind: 'journey-food',
      journeyId: 'j1',
      kg: expect.any(Number),
    });
    const body = food[0]!.body as { kg: number };
    expect(body.kg).toBeCloseTo(2 * 9 * ADULT, 9);
  });

  it('doma s prázdnou sýpkou se nedoplní; ves bez volného obilí nic nedá', () => {
    const world = worldOf({ lhota: lhota([1, 2], 0) });
    const start = party([recruit(1, 2 * ADULT), recruit(2, 2 * ADULT)]);
    const step = stepJourney(start, firstTickOf(start.day + 1) + 1, [], world);
    for (const m of step.state.members) expect(m.foodKg).toBeCloseTo(ADULT, 9);
    expect(step.villageEvents.some((e) => e.body.kind === 'journey-food')).toBe(false);
  });

  it('návrat domů: zbytek jídla jde do vsi (journey-food se záporným kg)', () => {
    const world = worldOf({ lhota: lhota([1, 2], 0) });
    const start = party([recruit(1, 10 * ADULT), recruit(2, 10 * ADULT)], EAST);
    const home: JourneyIntent = {
      tick: LAUNCH + 1,
      seq: 1,
      byPlayer: 'p1',
      body: { kind: 'home' },
    };
    let s = start;
    const events: JourneyStep['villageEvents'] = [];
    while (!journeyFinished(s) && s.tick < LAUNCH + 20000) {
      const step = stepJourney(s, s.tick + 2000, [home], world);
      events.push(...step.villageEvents);
      s = step.state;
    }
    expect(journeyFinished(s)).toBe(true);
    const back = events.filter((e) => e.body.kind === 'journey-food');
    expect(back).toHaveLength(1);
    expect((back[0]!.body as { kg: number }).kg).toBeLessThan(0);
    expect((back[0]!.body as { kg: number }).kg).toBeGreaterThanOrEqual(-20 * ADULT - 1e-9);
  });

  it('vcelku = po kouscích přes JSON (hlad, dezerce, doplnění)', () => {
    const ids = Array.from({ length: 12 }, (_, i) => i + 1);
    const rich = lhota(ids, 30);
    const empty = lhota(ids, 0);
    const world: CampaignWorld = {
      ...worldOf({ lhota: rich }),
      // první dva dny má ves obilí (doplnění), pak nic (hlad a dezerce)
      villageAt: (id, day) => (id !== 'lhota' ? null : day < rich.lastDay + 2 ? rich : empty),
    };
    rich.lastDay = dayOfTick(LAUNCH, clock);
    const start = party(
      ids.map((id) => recruit(id, id % 2 === 0 ? ADULT : 3 * ADULT)),
      EAST,
    );
    const intents = keepOut(10, EAST);
    const toTick = firstTickOf(start.day + 10) + 5;
    const whole = stepJourney(start, toTick, intents, world);
    let current = start;
    const events: JourneyStep['villageEvents'] = [];
    while (current.tick < toTick && !journeyFinished(current)) {
      const step = stepJourney(current, Math.min(toTick, current.tick + 333), intents, world);
      expect(step.waiting).toBeNull();
      events.push(...step.villageEvents);
      current = JSON.parse(JSON.stringify(step.state)) as JourneyState;
    }
    expect(current).toEqual(JSON.parse(JSON.stringify(whole.state)));
    expect(events).toEqual(whole.villageEvents);
    expect(whole.state.parties.some((p) => p.deserter)).toBe(true);
  });
});
