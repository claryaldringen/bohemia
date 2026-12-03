import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import {
  addBoat,
  addBoatDemand,
  boatCondition,
  boatYearCost,
  boatsAway,
  boatsHad,
  boatsWanted,
  closeBoatYear,
  missingBoat,
  retireBoats,
} from '../boats';
import { newWorkshop } from '../crafts';
import { BOATS, BOAT_DEMAND, CRAFT_BASE, FELLING_MAN_DAYS_PER_TREE } from '../../rules';
import type { Pier, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Monoxyly vsi (boats.md – Zbytek podle vozů): kolik jich ves chce (rok člunů jako rok vozů),
// doba služby, čluny na výpravě.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const DAY = at(600, 10, 1);

/** Ves s hotovou zemnicí (id 1), bez člunů a mol. */
function village(day = DAY): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.lastDay = day;
  return s;
}

/** Hotové molo (id 700) – postavené před 10 dny. */
function pier(patch: Partial<Pier> = {}): Pier {
  return { id: 700, position: { x: 0, z: 30, rotation: 0 }, builtDay: DAY - 10, ...patch };
}

/** Loňský rok člunů – co ušetřil k-tý člun (čd za rok). */
function withBoatYear(s: VillageState, saved: number[]): VillageState {
  s.boatDemand = { lastYear: { from: DAY - 365, saved } };
  return s;
}

describe('kolik člunů ves chce (boats.md – Zbytek podle vozů)', () => {
  it('člun stojí za rok vydlabání a kládu na 10 let služby', () => {
    expect(BOATS.lifespanYears).toBe(10);
    expect(boatYearCost()).toBeCloseTo((20 + FELLING_MAN_DAYS_PER_TREE) / 10, 9);
  });

  it('ves bez hotového mola člun nechce – ani s úsporami loňského roku', () => {
    const s = withBoatYear(village(), [100, 50]);
    expect(boatsWanted(s)).toBe(0);
    expect(missingBoat(s)).toBe(false);
    // rozestavěné molo, opuštěné molo
    s.piers = [pier({ builtDay: null })];
    expect(boatsWanted(s)).toBe(0);
    s.piers = [pier({ disusedDay: DAY - 1 })];
    expect(boatsWanted(s)).toBe(0);
    s.piers = [pier()];
    expect(boatsWanted(s)).toBe(2);
  });

  it('nová ves s molem a bez roku člunů chce první člun; další jen podle úspor', () => {
    const s = village();
    s.piers = [pier()];
    expect(boatsWanted(s)).toBe(1);
    expect(missingBoat(s)).toBe(true);
    addBoat(s, DAY);
    expect(missingBoat(s)).toBe(false);
    // bez roku člunů jen ty, které má
    addBoat(s, DAY);
    expect(boatsWanted(s)).toBe(2);
  });

  it('rok člunů chce druhý člun, jen když ušetří víc, než stojí', () => {
    const cost = boatYearCost();
    const s = village();
    s.piers = [pier()];
    withBoatYear(s, [30, cost + 0.5, cost - 0.1]);
    expect(boatsWanted(s)).toBe(2);
    withBoatYear(s, [30, cost]);
    expect(boatsWanted(s)).toBe(1);
    withBoatYear(s, [cost - 0.1]);
    expect(boatsWanted(s)).toBe(0);
    withBoatYear(s, new Array<number>(20).fill(100));
    expect(boatsWanted(s)).toBe(BOAT_DEMAND.maxBoats);
  });

  it('člun, který se dělá v dílně tesaře, se počítá – tesař nezačne druhý', () => {
    const s = village();
    s.piers = [pier()];
    s.dwellings.push({
      id: 50,
      type: CRAFT_BASE.carpenter,
      builtDay: DAY,
      condition: 1,
      position: { x: 40, z: 0, rotation: 0 },
      workshop: { ...newWorkshop('carpenter'), boat: { startedDay: DAY, doneManDays: 3 } },
    });
    expect(boatsHad(s)).toBe(1);
    expect(missingBoat(s)).toBe(false);
  });

  it('den provozu: k-tý člun dostane k-tou největší úsporu dne; rok se uzavře přepočtený na rok', () => {
    const s = village();
    addBoatDemand(s, DAY, { jobs: [1, 4, 0, 2.504] });
    addBoatDemand(s, DAY + 1, { jobs: [3] });
    // den bez práce rok nezmění
    addBoatDemand(s, DAY + 2, { jobs: [] });
    expect(s.boatDemand!.demand).toEqual({ from: DAY, saved: [7, 2.5, 1] });
    // kratší rok než BOAT_DEMAND.minDays se neuzavře
    closeBoatYear(s, DAY + BOAT_DEMAND.minDays - 1);
    expect(s.boatDemand!.lastYear).toBeUndefined();
    const end = DAY + 730;
    closeBoatYear(s, end);
    expect(s.boatDemand).toEqual({
      lastYear: { from: DAY, saved: [3.5, 1.25, 0.5] },
      demand: { from: end, saved: [] },
    });
  });

  it('úspory nad strop člunů se nezapisují', () => {
    const s = village();
    addBoatDemand(s, DAY, { jobs: new Array<number>(30).fill(1) });
    expect(s.boatDemand!.demand!.saved).toHaveLength(BOAT_DEMAND.maxBoats);
  });
});

describe('doba služby a čluny na výpravě (boats.md – Zbytek podle vozů)', () => {
  it('člun po 10 letech doslouží (kronika), na výpravě až po návratu', () => {
    const s = village();
    s.boats = [
      { id: 1, builtDay: DAY - 3700 },
      { id: 2, builtDay: DAY - 100 },
      { id: 3, builtDay: DAY - 3700 },
    ];
    expect(boatCondition({ builtDay: DAY - 100 }, DAY)).toBeGreaterThan(0.9);
    s.trade = {
      nextId: 2,
      expeditions: [
        {
          id: 1,
          kind: 'market',
          direction: 'S',
          trailId: 1,
          startedDay: DAY + 1,
          give: {},
          get: {},
          porters: 2,
          days: 3,
          cost: 6,
          done: 0,
          boats: [3],
        },
      ],
    };
    // výprava na trh vyráží zítra – dnes člun ještě vozí doma
    expect([...boatsAway(s, DAY)]).toEqual([]);
    expect([...boatsAway(s)]).toEqual([3]);
    const events = retireBoats(s, DAY);
    expect(events).toEqual([{ day: DAY, kind: 'boat-worn-out' }]);
    expect(s.boats.map((b) => b.id)).toEqual([2, 3]);
  });

  it('nový člun dostane id o jedno vyšší než největší', () => {
    const s = village();
    expect(addBoat(s, DAY)).toEqual({ id: 1, builtDay: DAY });
    s.boats!.push({ id: 7, builtDay: DAY });
    expect(addBoat(s, DAY + 1).id).toBe(8);
  });
});
