import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { NO_HELP, restingCarpenters, workCarpenters } from '../carpentry';
import { missingBoat } from '../boats';
import { craftCoverage, newWorkshop, workshopLabor } from '../crafts';
import { missingCart } from '../../livestock/draft';
import { carpenterWorkFactor } from '../../core/productivity';
import { advanceVillage } from '../../core/simulate';
import { BOATS, CRAFT_BASE } from '../../rules';
import type { Pier, VillageState, Workshop } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Tesař dělá monoxyly (boats.md – Pravidla, Zbytek podle vozů): ves s hotovým molem chce člun,
// tesař ho vydlabe z jedné klády po voze a před dřevěným nářadím; ves bez mola jako dřív.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const YEAR = 365.25;
const DAY = at(600, 10, 1);
const CARPENTER_ID = 50;

function person(id: number, years: number, dwellingId: number, day: number) {
  return { id, bornDay: day - Math.ceil(years * YEAR), dwellingId };
}

/** Ves s hotovou zemnicí (id 1), plnou domácností, hromadou klád a dílnou tesaře. */
function village(day = DAY): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.people = [
    person(2, 25, 1, day),
    person(3, 25, 1, day),
    person(4, 20, 1, day),
    person(5, 19, 1, day),
    person(6, 5, 1, day),
    person(60, 24, CARPENTER_ID, day),
    person(61, 22, CARPENTER_ID, day),
  ];
  s.dwellings.push({
    id: CARPENTER_ID,
    type: CRAFT_BASE.carpenter,
    builtDay: day,
    condition: 1,
    position: { x: 40, z: 0, rotation: 0 },
    workshop: newWorkshop('carpenter'),
  });
  s.constructions = [];
  s.storesKg = 50_000;
  s.woodLogs = 10;
  s.lastDay = day;
  s.nextId = 100;
  return s;
}

/** Hotové molo (id 700) – postavené před 10 dny. */
function pier(patch: Partial<Pier> = {}): Pier {
  return { id: 700, position: { x: 0, z: 30, rotation: 0 }, builtDay: DAY - 10, ...patch };
}

function withPier(s: VillageState, patch: Partial<Pier> = {}): VillageState {
  s.piers = [pier(patch)];
  return s;
}

/** Přidá hotovou ohradu s vycvičeným spřežením a loňský rok vozů, podle něhož chce dvoukolák. */
function withCartWanted(s: VillageState): VillageState {
  s.pens = [
    {
      id: 900,
      cell: { x: 3, y: 4 },
      x: 50,
      z: 60,
      builtDay: s.lastDay - 800,
      team: { readyDay: s.lastDay - 10 },
      training: null,
    },
  ];
  s.draft = {
    lastYear: {
      from: s.lastDay - 365,
      'two-wheel': [100],
      'four-wheel': [],
      plough: [],
      oxCost: 12,
    },
  };
  // ves bez kováře má hotové kování od kováře jiné vsi (wagons.md – Kování vozů; hřivny bez
  // kováře vůz nedokončí – Martin 4. 12. 2026)
  s.crafts = { charcoalKg: 0, potteryKg: 0, cartIronKg: 20 };
  return s;
}

function workshopOf(s: VillageState): Workshop {
  return s.dwellings.find((d) => d.id === CARPENTER_ID)!.workshop!;
}

/** Jeden den tesaře přímo (bez zbytku simulace) – plné nástroje vsi z `craftCoverage`. */
function carpenterDay(s: VillageState, day: number) {
  const coverage = craftCoverage(s, day);
  const resting = restingCarpenters(s, day, null);
  return { coverage, days: workCarpenters(s, day, null, coverage, 1, resting, NO_HELP) };
}

describe('tesař dělá monoxyly (boats.md – Pravidla)', () => {
  it('ves bez hotového mola člun nechce ani nedělá – stav bez stopy člunů', () => {
    for (const s of [village(), withPier(village(), { builtDay: null })]) {
      const next = advanceVillage(s, DAY + 60, null);
      expect(next.boats).toBeUndefined();
      expect(next.boatDemand).toBeUndefined();
      expect('boat' in workshopOf(next)).toBe(false);
      expect(next.chronicle.some((e) => e.kind === 'boat-made')).toBe(false);
    }
  });

  it('s molem vydlabe člun z jedné klády za BOATS.carveManDays práce (÷ nástroje a praxe), kronika', () => {
    const s = withPier(village());
    // dřevěného nářadí dost – práce jde jen do člunu
    s.crafts = { charcoalKg: 0, potteryKg: 0, woodToolsKg: 1e6 };
    expect(missingBoat(s)).toBe(true);
    let making = 0;
    let day = DAY;
    let factor = 0;
    while (!s.boats && day < DAY + 200) {
      day++;
      const { coverage, days } = carpenterDay(s, day);
      const skill = workshopLabor(s, day, CARPENTER_ID, coverage.pottery, 1).skill;
      factor = carpenterWorkFactor(coverage.tools) / skill;
      making += days[0]!.making;
      if (!s.boats) expect(workshopOf(s).boat!.startedDay).toBe(DAY + 1);
    }
    expect(s.boats).toEqual([{ id: 1, builtDay: day }]);
    expect(making).toBeCloseTo(BOATS.carveManDays * factor, 6);
    expect(workshopOf(s).boat).toBeNull();
    // jedna kláda z hromady
    expect(s.woodLogs).toBeCloseTo(10 - BOATS.logs, 9);
    expect(s.chronicle.filter((e) => e.kind === 'boat-made')).toEqual([{ day, kind: 'boat-made' }]);
    expect(missingBoat(s)).toBe(false);
  });

  it('bez klády si skácí strom sám', () => {
    const s = withPier(village());
    s.woodLogs = 0;
    s.crafts = { charcoalKg: 0, potteryKg: 0, woodToolsKg: 1e6 };
    const { days } = carpenterDay(s, DAY + 1);
    expect(days[0]!.felling).toBeGreaterThan(0);
    expect(workshopOf(s).activity).toBe('felling');
    const next = advanceVillage(s, DAY + 90, null);
    expect(next.boats).toHaveLength(1);
  });

  it('vůz má přednost před člunem, člun před dřevěným nářadím', () => {
    const s = withPier(withCartWanted(village()));
    expect(missingCart(s)).toBe('two-wheel');
    expect(missingBoat(s)).toBe(true);
    carpenterDay(s, DAY + 1);
    expect(workshopOf(s).cart).toBeTruthy();
    expect(workshopOf(s).boat).toBeUndefined();
    const next = advanceVillage(s, DAY + 120, null);
    const made = next.chronicle.filter((e) => e.kind === 'cart-made' || e.kind === 'boat-made');
    expect(made.map((e) => e.kind)).toEqual(['cart-made', 'boat-made']);

    // bez vozu: člun dřív než nářadí do zásoby
    const t = withPier(village());
    t.crafts = { charcoalKg: 0, potteryKg: 0, woodToolsKg: 0 };
    carpenterDay(t, DAY + 1);
    expect(workshopOf(t).boat).toBeTruthy();
    expect(t.crafts.woodToolsKg).toBe(0);
  });

  it('dopočet najednou = po kouscích (s molem, vozem a člunem přes 1. 11.)', () => {
    const s = withPier(withCartWanted(village()));
    const whole = advanceVillage(s, DAY + 200, null);
    let pieces = s;
    for (const to of [DAY + 23, DAY + 31, DAY + 32, DAY + 120, DAY + 200]) {
      pieces = advanceVillage(pieces, to, null);
    }
    expect(pieces).toEqual(whole);
    expect(whole.boats).toHaveLength(1);
    expect(whole.boatDemand!.demand!.from).toBeLessThanOrEqual(DAY + 1);
  });
});
