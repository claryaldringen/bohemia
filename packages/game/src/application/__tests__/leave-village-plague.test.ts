import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS, obstaclesOf } from '../../domain/landscape';
import { stewardArrival } from '../../domain/village/steward/steward-son';
import { PLAGUE } from '../../domain/village/rules/rules-contagion';
import type { Person, Position, VillageState } from '../../domain/village';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../domain/village/__tests__/village-fixtures';
import { foundVillageForSettlement } from '../found-village';
import { leaveVillage, settleJourney } from '../leave-village';
import type { LandscapeSource, SeedSource } from '../settlements';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';

// Osadníci a mor (disasters.md – Mor; plán 2026-12-04-plagues.md – Úloha 11): odejdou-li z vsi
// s morem, nesou ho 30 dní a založená ves ho má ve všech domácnostech.

const TODAY = dayIndexOf({ year: 503, month: 4, day: 12 });
const YEAR = 365.25;
const PLAYER = 'hrac-1';
const landscape = makeLandscape({ size: 48 });
const landscapes: LandscapeSource = { landscapeOf: () => landscape };
const at = (x: number, z: number): Position => ({ x, z, rotation: 0 });

/** Zakladatelé rodu a rodina syna v druhé zemnici; s morem v domě zakladatelů, je-li `plague`. */
async function player(plague: boolean): Promise<{
  deps: {
    settlements: InMemorySettlements;
    villages: InMemoryVillages;
    seeds: SeedSource;
    worldSeed: number;
    landscapes: LandscapeSource;
  };
  villageId: string;
  sonHome: number;
}> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  let next = 4242;
  const seeds: SeedSource = { nextSeed: () => next++ };
  const seat = (await settlements.createSeat({
    ownerId: PLAYER,
    landscapeSeed: 11,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 0, y: 0 },
  }))!;
  const founded = await foundVillageForSettlement(
    { villages, seeds },
    { settlementId: seat.id, landscape, today: TODAY, name: 'Libice', dwelling: at(-200, -200) },
  );
  if (!founded.ok) throw new Error(founded.reason);
  let sonHome = 0;
  villages.edit(founded.village.id, (state: VillageState) => {
    Object.assign(state, withBuiltFirstDwelling(state));
    sonHome = state.nextId++;
    state.dwellings.push({
      id: sonHome,
      type: 'zemnice',
      builtDay: TODAY,
      condition: 1,
      position: at(-150, -200),
    });
    const father = state.people.find((p) => p.sex === 'male' && p.spouseId !== undefined)!;
    const son: Person = {
      id: state.nextId++,
      bornDay: TODAY - Math.ceil(22 * YEAR),
      dwellingId: sonHome,
      sex: 'male',
      fatherId: father.id,
      motherId: father.spouseId!,
    };
    const wife: Person = {
      id: state.nextId++,
      bornDay: TODAY - Math.ceil(21 * YEAR),
      dwellingId: sonHome,
      sex: 'female',
      spouseId: son.id,
    };
    son.spouseId = wife.id;
    state.people.push(son, wife);
    state.storesKg = 1500;
    // mor v domě zakladatelů – osadníci (rodina syna) sami nemocní nejsou
    if (plague) {
      const founders = state.dwellings[0]!.id;
      state.plague = {
        since: TODAY,
        source: 'caravan',
        sick: { [founders]: TODAY + 1 + PLAGUE.sickDays },
        done: [],
        dead: 0,
      };
    }
  });
  return {
    deps: { settlements, villages, seeds, worldSeed: 4242, landscapes },
    villageId: founded.village.id,
    sonHome,
  };
}

async function leave(
  plague: boolean,
): Promise<{ deps: Awaited<ReturnType<typeof player>>['deps']; id: string; state: VillageState }> {
  const { deps, villageId, sonHome } = await player(plague);
  const left = await leaveVillage(deps, {
    playerId: PLAYER,
    villageId,
    today: TODAY + 1,
    dwellingIds: [sonHome],
    destination: { kind: 'map', direction: 'N' },
  });
  if (!left.ok) throw new Error(left.reason);
  return { deps, id: left.to.id, state: left.to.state };
}

async function leaveAndSettle(
  plague: boolean,
  delay = 0,
): Promise<{ travelling: VillageState; settled: VillageState }> {
  const { deps, id, state } = await leave(plague);
  const journey = state.journey!;
  const settled = await settleJourney(deps, {
    playerId: PLAYER,
    villageId: id,
    today: journey.arrivalDay + delay,
    dwelling: at(0, 0),
  });
  if (!settled.ok) throw new Error(settled.reason);
  return { travelling: state, settled: settled.village.state };
}

describe('osadníci a mor', () => {
  it('odchod z vsi s morem – osadníci ho nesou a nová ves ho má ve všech domácnostech', async () => {
    const { travelling, settled } = await leaveAndSettle(true);
    const journey = travelling.journey!;
    expect(journey.plagueUntil).toBe(journey.departedDay + PLAGUE.carryDays);
    const day = settled.lastDay;
    expect(settled.plague).toMatchObject({ source: 'settlers', since: day });
    const homes = [...new Set(settled.people.map((p) => p.dwellingId))];
    expect(Object.keys(settled.plague!.sick).map(Number).sort()).toEqual(homes.sort());
    for (const id of homes) expect(settled.plague!.sick[id]).toBe(day + 1 + PLAGUE.sickDays);
    expect(settled.chronicle).toContainEqual({ day, kind: 'plague', source: 'settlers' });
  });

  it('ves založí správce po příjezdu – mor taky', async () => {
    const { state } = await leave(true);
    state.steward = { ...state.steward!, on: true };
    const day = state.journey!.arrivalDay;
    const founded = stewardArrival(state, day, landscape, obstaclesOf(landscape))!;
    expect(founded.plague).toMatchObject({ source: 'settlers', since: day });
    expect(Object.keys(founded.plague!.sick)).toHaveLength(1);
  });

  it('ves bez moru – osadníci nic nenesou', async () => {
    const { travelling, settled } = await leaveAndSettle(false);
    expect(travelling.journey).not.toHaveProperty('plagueUntil');
    expect(settled.plague).toBeUndefined();
  });

  it('založí-li ves až po 30 dnech od odchodu, mor nepřinesou', async () => {
    const { travelling, settled } = await leaveAndSettle(true, PLAGUE.carryDays);
    expect(travelling.journey!.plagueUntil).toBeDefined();
    expect(settled.plague).toBeUndefined();
  });
});
