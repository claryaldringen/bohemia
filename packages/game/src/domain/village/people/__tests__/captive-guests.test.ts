import { describe, expect, it } from 'vitest';
import { applyCaptiveHoused, releasePrisoner, type CaptiveHoused } from '../../../war/captives';
import { isFull } from '../../buildings/dwellings';
import { withPrisonerDwellings } from '../../core/migrations';
import { LABOR_PER_DAY } from '../../rules';
import type { Prisoner, VillageState } from '../../types';
import {
  DAY,
  LINE_LORD_ID as LORD,
  YEAR,
  couple,
  kin,
  trackedVillage,
  village,
} from '../../__tests__/kin-fixtures';
import { dwellingResidents, occupyEmptyDwellings } from '../households';
import { guestLaborToday } from '../people';

// Zajatec v domě (groups.md, řádek 42 – Martin 8. 12. 2026; plán 2026-12-08-captives-forest-herds –
// Úloha 7): jí ze zásob vsi, jeho práce se připočte k práci vsi, v domě zabírá místo jako obyvatel.

const housed = (over: Partial<CaptiveHoused> = {}): CaptiveHoused => ({
  prisonerId: 'journey:j1:brod:2',
  journeyId: 'j1',
  dwellingId: 1,
  ref: { villageId: 'brod', personId: 2 },
  name: 'Vlasta',
  pagan: true,
  bornDay: DAY - 30 * YEAR,
  sinceDay: DAY - 5,
  ...over,
});

const prisoner = (dwellingId?: number): Prisoner => ({
  id: 'campaign:c1:7',
  ref: { villageId: 'brod', personId: 7 },
  sinceDay: DAY - 100,
  ...(dwellingId === undefined ? {} : { dwellingId }),
});

describe('captive-housed – zajatec vešel do domu vsi věznitele', () => {
  it('ves ho vede s domem a hostí ho bez data odchodu; opakování nic, jiný dům jen změní dům', () => {
    const s = village([kin({ id: 1, age: 30, sex: 'male' })]);
    applyCaptiveHoused(s, DAY, housed());
    applyCaptiveHoused(s, DAY, housed());
    expect(s.prisoners).toEqual([
      {
        id: 'journey:j1:brod:2',
        ref: { villageId: 'brod', personId: 2 },
        name: 'Vlasta',
        sinceDay: DAY - 5,
        dwellingId: 1,
        journeyId: 'j1',
        pagan: true,
      },
    ]);
    expect(s.guests).toEqual([
      {
        ref: { villageId: 'brod', personId: 2 },
        kind: 'captive',
        untilDay: 1_000_000_000,
        adult: true,
        bornDay: DAY - 30 * YEAR,
      },
    ]);
    applyCaptiveHoused(s, DAY + 1, housed({ dwellingId: 2 }));
    expect(s.prisoners?.map((p) => p.dwellingId)).toEqual([2]);
    expect(s.guests).toHaveLength(1);
    releasePrisoner(s, 'journey:j1:brod:2');
    expect(s.prisoners).toBeUndefined();
    expect(s.guests).toBeUndefined();
  });
});

describe('práce a místo zajatce', () => {
  it('dospělý zajatec pracuje pro ves (z výpravy i z tažení), dítě ne (groups.md, řádek 42)', () => {
    const s = village([]);
    applyCaptiveHoused(s, DAY, housed());
    applyCaptiveHoused(
      s,
      DAY,
      housed({ prisonerId: 'journey:j1:brod:3', ref: { villageId: 'brod', personId: 3 } }),
    );
    applyCaptiveHoused(
      s,
      DAY,
      housed({
        prisonerId: 'journey:j1:brod:4',
        ref: { villageId: 'brod', personId: 4 },
        bornDay: DAY - 5 * YEAR,
      }),
    );
    expect(guestLaborToday(s, DAY)).toBe(2 * LABOR_PER_DAY.adult);
    // starší zajatec z tažení (bez výpravy) pracuje taky – každý zajatec ve vsi (rozhodnutí plánu 11)
    s.prisoners!.push(prisoner(1));
    s.guests!.push({
      ref: { villageId: 'brod', personId: 7 },
      kind: 'captive',
      untilDay: 1e9,
      adult: true,
    });
    expect(guestLaborToday(s, DAY)).toBe(3 * LABOR_PER_DAY.adult);
  });

  it('zajatec zabírá místo v domě – počítá se do obyvatel a plnosti', () => {
    const people = [1, 2, 3, 4, 5].map((id) => kin({ id, age: 30, sex: 'male' }));
    const s: VillageState = village(people);
    expect(dwellingResidents(s, 1)).toBe(5);
    expect(isFull(s, 1, DAY)).toBe(false);
    s.prisoners = [prisoner(1)];
    expect(dwellingResidents(s, 1)).toBe(6);
    expect(isFull(s, 1, DAY)).toBe(true);
  });

  it('dům se zajatcem není prázdný – rodina se do něj nenastěhuje', () => {
    const specs = [
      ...couple({ id: LORD, age: 50 }, { id: 11, age: 45 }),
      ...couple({ id: 20, age: 25, mother: 11, father: LORD }, { id: 21, age: 23 }),
      ...couple({ id: 22, age: 22, mother: 11, father: LORD }, { id: 23, age: 20 }),
    ];
    const free = trackedVillage(specs);
    occupyEmptyDwellings(free, DAY);
    expect(free.people.filter((p) => p.dwellingId === 2).map((p) => p.id)).toEqual([20, 21]);
    const s = trackedVillage(specs);
    s.prisoners = [prisoner(2)];
    occupyEmptyDwellings(s, DAY);
    expect(s.people.filter((p) => p.dwellingId === 2)).toEqual([]);
  });
});

describe('převod prisoner-dwelling – starší zajatci bydlí ve dvorci', () => {
  it('zajatec bez domu dostane dvorec, podruhé nic', () => {
    const s = village([kin({ id: 1, age: 30, sex: 'male' })]);
    s.prisoners = [prisoner(), { ...prisoner(1), id: 'campaign:c1:8' }];
    const once = withPrisonerDwellings(s);
    expect(once.prisoners?.map((p) => p.dwellingId)).toEqual([1, 1]);
    expect(withPrisonerDwellings(once)).toBe(once);
  });
});
