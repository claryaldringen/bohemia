import { describe, expect, it } from 'vitest';
import { villageManorId } from '../../village/people/manor';
import { MANOR as MANOR_RULES } from '../../village/rules/rules-people';
import type { VillageState } from '../../village/types';
import { stepJourney } from '../journey';
import type { JourneyFight, JourneyState } from '../journey-types';
import { hoursPerTick } from '../ticks';
import {
  buildingTarget,
  chunksAgree,
  enemyVillage,
  NEAR,
  party,
  presenceIn,
  run,
  worldOf,
} from './capture-fixtures';
import { world as clock } from './war-fixtures';

// Dveře dvorce (plán Dvorec jako samostatná budova – Úloha 10; manor.md – Druhy dvorce, Dveře;
// Martin 13. 12. 2026): dvorec s lidmi jiného rodu uvnitř mají útočníci napřed vyrazit (dřevěný
// 4 mužohodiny, kamenný 12 jako brána palisády, nejvýš 4 muži), teprve pak boj u dveří obydlí.

const HPT = hoursPerTick(clock);
const ticksFor = (h: number, men: number): number => Math.ceil(h / (men * HPT) - 1e-9);

const MANOR_ID = villageManorId(enemyVillage())!;
const inManor = presenceIn({ kind: 'dwelling', dwellingId: MANOR_ID }, 'h-knezice', 3);
const enter = { attack: buildingTarget(MANOR_ID, { mode: 'enter', raided: true }) };

/** Ves s kamenným dvorcem (srubový dvorec s příznakem `stone`). */
function withStone(v: VillageState, dwellingId: number): VillageState {
  const d = v.dwellings.find((x) => x.id === dwellingId)!;
  d.type = 'dvorec-srub';
  d.stone = true;
  return v;
}

/** Obyčejné obydlí vsi (ne dvorec, ne dílna). */
function otherDwellingId(v: VillageState): number {
  return v.dwellings.find((d) => d.id !== villageManorId(v) && !d.workshop)!.id;
}

/** Takty po jednom, dokud dveře dvorce nejsou vyražené; boje do té doby a takty práce. */
function untilDoorBroken(
  world: ReturnType<typeof worldOf>,
  from: JourneyState,
  max: number,
): { state: JourneyState; workTicks: number; fightsBefore: JourneyFight[] } {
  let state = from;
  let workTicks = 0;
  const fightsBefore: JourneyFight[] = [];
  for (let i = 0; i < max; i++) {
    const before = state.doors?.[0]?.doorManHours ?? 0;
    const step = stepJourney(state, state.tick + 1, [], world);
    expect(step.waiting).toBeNull();
    state = step.state;
    if ((state.doors?.[0]?.doorManHours ?? 0) > before) workTicks++;
    if (state.doors?.[0]?.doorBroken) return { state, workTicks, fightsBefore };
    fightsBefore.push(...structuredClone(state.fights ?? []));
  }
  throw new Error('dveře dvorce se nevyrazily');
}

function fightsEachTick(
  world: ReturnType<typeof worldOf>,
  from: JourneyState,
  ticks: number,
): JourneyFight[] {
  const found: JourneyFight[] = [];
  let state = from;
  for (let i = 0; i < ticks; i++) {
    const step = stepJourney(state, state.tick + 1, [], world);
    expect(step.waiting).toBeNull();
    state = step.state;
    found.push(...structuredClone(state.fights ?? []));
  }
  return found;
}

describe('dveře dvorce', () => {
  it('dřevěný dvorec s lidmi – 4 muži vyrazí dveře za 1 h, do té doby žádný boj, pak boj u dveří', () => {
    const world = worldOf(enemyVillage(), { facts: [inManor] });
    const d = untilDoorBroken(world, party(4, NEAR, enter), 400);
    expect(d.workTicks).toBe(ticksFor(MANOR_RULES.doorManHours, 4));
    expect(d.fightsBefore).toEqual([]);
    expect(d.state.doors?.[0]).toMatchObject({
      villageId: 'knezice',
      dwellingId: MANOR_ID,
      doorManHours: expect.closeTo(4, 9),
      doorBroken: true,
    });
    const r = run(world, d.state, 1);
    expect(r.state.fights?.[0]?.door).toMatchObject({
      villageId: 'knezice',
      dwellingId: MANOR_ID,
    });
  });

  it('kamenný dvorec – 12 mužohodin (4 muži 3 h); 6 mužů jako 4', () => {
    const world = worldOf(withStone(enemyVillage(), MANOR_ID), { facts: [inManor] });
    expect(untilDoorBroken(world, party(4, NEAR, enter), 800).workTicks).toBe(ticksFor(12, 4));
    expect(untilDoorBroken(world, party(6, NEAR, enter), 800).workTicks).toBe(ticksFor(12, 4));
  });

  it('prázdný dvorec – dveře se nevyrážejí, útok skončí u dveří', () => {
    const r = run(worldOf(enemyVillage()), party(4, NEAR, enter), 80);
    expect(r.state.doors ?? []).toEqual([]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('obyčejné obydlí s lidmi – rovnou boj u dveří (beze změny)', () => {
    const house = otherDwellingId(enemyVillage());
    const inHouse = presenceIn({ kind: 'dwelling', dwellingId: house }, 'h-knezice', 3);
    const fights = fightsEachTick(
      worldOf(enemyVillage(), { facts: [inHouse] }),
      party(6, NEAR, { attack: buildingTarget(house, { mode: 'enter', raided: true }) }),
      60,
    );
    expect(fights.length).toBeGreaterThan(0);
  });

  it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () => {
    expect(
      chunksAgree(() => worldOf(enemyVillage(), { facts: [inManor] }), party(4, NEAR, enter), 200),
    ).toBe(true);
  });
});
