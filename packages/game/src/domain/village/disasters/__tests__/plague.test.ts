import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { isYoungster } from '../../livestock/herding';
import { foodNeedPerDay, isInjured, laborPerDay } from '../../people/people';
import { PLAGUE } from '../../rules/rules-contagion';
import type { ChronicleEvent, Dwelling, Person, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { catchPlague, plagueDay, plagueHostDwelling } from '../plague';

// Mor ve vsi (disasters.md – Mor; plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 7): domácnost
// onemocní den po nákaze, 14 dní nepracuje, každý zemře s šancí 35 %, přeskok do 30 m 50 %, dál 10 %.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });

const FOUNDED = at(500, 1, 1);
const DAY = at(560, 5, 1);

/** Obydlí bez dílny (natočení 0). */
function house(id: number, x: number, z: number): Dwelling {
  return {
    id,
    type: 'polozemnice',
    builtDay: FOUNDED,
    condition: 1,
    position: { x, z, rotation: 0 },
  };
}

/** Domácnost: muž a žena (30 let), děti 12, 8 a 3 roky. */
function family(dwellingId: number, firstId: number, day: number): Person[] {
  const born = (years: number): number => day - Math.round(years * 365.25) - 10;
  return [
    { id: firstId, bornDay: born(30), dwellingId, sex: 'male' },
    { id: firstId + 1, bornDay: born(30), dwellingId, sex: 'female' },
    { id: firstId + 2, bornDay: born(12), dwellingId, sex: 'male' },
    { id: firstId + 3, bornDay: born(8), dwellingId, sex: 'female' },
    { id: firstId + 4, bornDay: born(3), dwellingId, sex: 'male' },
  ];
}

/** Ves (založená roku 500 – po hájení) s obydlími na `positions` a pětičlennou domácností v každém. */
function village(positions: readonly (readonly [number, number])[], seed = 7): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed, day: FOUNDED, dwellingPosition: { x: -500, z: 0, rotation: 0 } }),
  );
  s.dwellings = positions.map(([x, z], i) => house(101 + i, x, z));
  s.people = s.dwellings.flatMap((d, i) => family(d.id, 1000 + 10 * i, DAY));
  s.nextId = 2000;
  s.chronicle = [];
  return s;
}

/** Den po dni jen krok moru (kronika do stavu jako v simulaci). */
function run(s: VillageState, from: number, to: number): ChronicleEvent[] {
  const events: ChronicleEvent[] = [];
  for (let d = from; d <= to; d++) {
    const today = plagueDay(s, d);
    s.chronicle.push(...today);
    events.push(...today);
  }
  return events;
}

const deaths = (events: readonly ChronicleEvent[]): ChronicleEvent[] =>
  events.filter((e) => e.kind === 'death');

describe('mor ve vsi', () => {
  it('nakažená domácnost onemocní zítra na 14 dní – nepracuje, ale jí', () => {
    const s = village([
      [0, 0],
      [500, 0],
    ]);
    const events = catchPlague(s, DAY, [101], 'caravan', 'Kupci');
    expect(events).toEqual([{ day: DAY, kind: 'plague', source: 'caravan', fromName: 'Kupci' }]);
    expect(s.plague).toMatchObject({ since: DAY, source: 'caravan', sick: { 101: DAY + 15 } });
    run(s, DAY, DAY);
    const man = s.people.find((p) => p.id === 1000)!;
    expect(man.plagueUntil).toBeUndefined();
    expect(laborPerDay(man, DAY)).toBeGreaterThan(0);
    run(s, DAY + 1, DAY + 1);
    const sick = s.people.filter((p) => p.dwellingId === 101);
    for (const p of sick) expect(p.plagueUntil).toBe(DAY + 1 + PLAGUE.sickDays);
    expect(isInjured(man, DAY + 1)).toBe(true);
    expect(laborPerDay(man, DAY + 1)).toBe(0);
    expect(foodNeedPerDay(man, DAY + 1)).toBeGreaterThan(0);
    const youngster = s.people.find((p) => p.id === 1002)!;
    expect(isYoungster(youngster, DAY + 1)).toBe(false);
    // poslední den nemoci ještě nepracuje, den nato ano
    expect(laborPerDay(man, DAY + PLAGUE.sickDays)).toBe(0);
    expect(laborPerDay(man, DAY + 1 + PLAGUE.sickDays)).toBeGreaterThan(0);
  });

  it('každý nemocný zemře s šancí 35 % v den uvnitř nemoci – kronika `death` s morem', () => {
    let people = 0;
    let dead = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const s = village([[0, 0]], seed);
      catchPlague(s, DAY, [101], 'market');
      const onset = DAY + 1;
      run(s, DAY, onset);
      for (const p of s.people) {
        if (p.plagueDeathDay === undefined) continue;
        expect(p.plagueDeathDay).toBeGreaterThan(onset);
        expect(p.plagueDeathDay).toBeLessThan(onset + PLAGUE.sickDays);
      }
      const events = run(s, onset + 1, onset + PLAGUE.sickDays + 1);
      people += 5;
      dead += deaths(events).length;
      for (const e of deaths(events)) expect(e).toMatchObject({ kind: 'death', cause: 'plague' });
      expect(s.people).toHaveLength(5 - deaths(events).length);
    }
    expect(dead / people).toBeGreaterThan(0.3);
    expect(dead / people).toBeLessThan(0.4);
  });

  it('přeskok – do 30 m s šancí 50 %, dál s šancí `farChance`', () => {
    const rate = (gapM: number): number => {
      let hits = 0;
      const runs = 1000;
      for (let seed = 1; seed <= runs; seed++) {
        const s = village(
          [
            [0, 0],
            [gapM, 0],
          ],
          seed,
        );
        catchPlague(s, DAY, [101], 'caravan');
        run(s, DAY, DAY + 1);
        if (s.plague?.sick[102] !== undefined) hits++;
      }
      return hits / runs;
    };
    expect(rate(25)).toBeGreaterThan(0.45);
    expect(rate(25)).toBeLessThan(0.55);
    expect(rate(30)).toBeGreaterThan(0.45);
    expect(rate(31)).toBeLessThan(PLAGUE.farChance + 0.03);
    expect(rate(200)).toBeGreaterThan(PLAGUE.farChance - 0.03);
    expect(rate(200)).toBeLessThan(PLAGUE.farChance + 0.03);
  });

  it('sousedé se nakazí druhý den po onemocnění a rozstonají se den nato', () => {
    // hledá seed, ve kterém soused do 30 m chytí mor
    for (let seed = 1; seed < 50; seed++) {
      const s = village(
        [
          [0, 0],
          [15, 0],
        ],
        seed,
      );
      catchPlague(s, DAY, [101], 'caravan');
      run(s, DAY, DAY + 1);
      if (s.plague?.sick[102] === undefined) continue;
      expect(s.plague.sick[102]).toBe(DAY + 2 + PLAGUE.sickDays);
      expect(s.people.filter((p) => p.dwellingId === 102 && p.plagueUntil)).toHaveLength(0);
      run(s, DAY + 2, DAY + 2);
      const sick = s.people.filter((p) => p.dwellingId === 102);
      expect(sick.every((p) => p.plagueUntil === DAY + 2 + PLAGUE.sickDays)).toBe(true);
      return;
    }
    throw new Error('žádný seed nepřenesl mor na souseda');
  });

  it('uzdravená domácnost se v tomtéž moru znovu nenakazí; konec moru – kronika s mrtvými', () => {
    const s = village([
      [0, 0],
      [500, 0],
    ]);
    catchPlague(s, DAY, [101], 'caravan');
    // druhá domácnost ať se nenakazí – vzdálená, ale los ji může chytit; vyřadí ji z moru dopředu
    s.plague!.done.push(102);
    const events = run(s, DAY, DAY + 20);
    const end = events.find((e) => e.kind === 'plague-ended');
    expect(end).toEqual({
      day: DAY + 1 + PLAGUE.sickDays,
      kind: 'plague-ended',
      dead: deaths(events).length,
    });
    expect(s.plague).toBeUndefined();
    expect(
      s.people.some((p) => p.plagueUntil !== undefined || p.plagueDeathDay !== undefined),
    ).toBe(false);
    // nový mor zas začíná od nuly; uzdravená domácnost nákazu v běžícím moru ignoruje
    catchPlague(s, DAY + 30, [101], 'smith');
    s.plague!.sick = {};
    s.plague!.done = [101];
    catchPlague(s, DAY + 30, [101], 'smith');
    expect(s.plague!.sick[101]).toBeUndefined();
  });

  it('zavřená ves mor nechytí; vynucený mor dnes onemocní i tak', () => {
    const s = village([[0, 0]]);
    s.closed = { since: DAY - 10, by: 'lord', patrol: true };
    expect(catchPlague(s, DAY, [101], 'caravan')).toEqual([]);
    expect(s.plague).toBeUndefined();
    s.disasters = {
      ...s.disasters,
      override: { plague: { [DAY]: 101 } },
    } as VillageState['disasters'];
    const events = run(s, DAY, DAY);
    expect(events[0]).toEqual({ day: DAY, kind: 'plague', source: 'forced' });
    expect(s.people.every((p) => p.plagueUntil === DAY + PLAGUE.sickDays)).toBe(true);
  });

  it('hájení – dospělí a starší přežijí, děti umírají s poloviční šancí', () => {
    let children = 0;
    let deadChildren = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const s = village([[0, 0]], seed);
      s.foundedDay = DAY - 10 * 365;
      catchPlague(s, DAY, [101], 'caravan');
      const events = run(s, DAY, DAY + 20);
      for (const e of deaths(events)) {
        if (e.kind !== 'death') continue;
        expect(e.group).toBe('child');
        deadChildren++;
      }
      children += 3;
    }
    expect(deadChildren / children).toBeGreaterThan(0.13);
    expect(deadChildren / children).toBeLessThan(0.22);
  });

  it('kdo je pryč, mor nechytí; hostitel tržního dne je domácnost, kde je někdo doma', () => {
    const s = village([
      [0, 0],
      [500, 0],
    ]);
    for (const p of s.people.filter((x) => x.dwellingId === 102)) {
      p.away = { kind: 'labor', untilDay: DAY + 100 };
    }
    for (let d = DAY; d < DAY + 20; d++) expect(plagueHostDwelling(s, d)).toBe(101);
    const man = s.people.find((p) => p.id === 1000)!;
    man.away = { kind: 'labor', untilDay: DAY + 100 };
    catchPlague(s, DAY, [101], 'caravan');
    run(s, DAY, DAY + 1);
    expect(man.plagueUntil).toBeUndefined();
    expect(s.people.filter((p) => p.dwellingId === 101 && p.plagueUntil)).toHaveLength(4);
    expect(s.plague?.sick[102]).toBeUndefined();
  });

  it('dopočet po kouscích přes nákazu a dny úmrtí = vcelku', () => {
    const k = at(600, 5, 1);
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 11, day: k - 1, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
    );
    // mimo hájení, ať umírají i dospělí
    s.foundedDay = k - 40 * 366;
    const home = s.people[0]!.dwellingId;
    s.disasters = {
      ...s.disasters,
      override: { plague: { [k]: home } },
    } as VillageState['disasters'];
    const whole = advanceVillage(s, k + 25, null);
    const first = advanceVillage(s, k + 3, null);
    const second = advanceVillage(first, k + 8, null);
    const pieces = advanceVillage(second, k + 25, null);
    expect(JSON.stringify(pieces)).toBe(JSON.stringify(whole));
    expect(whole.chronicle.some((e) => e.kind === 'plague')).toBe(true);
    expect(whole.chronicle.some((e) => e.kind === 'plague-ended')).toBe(true);
    expect(whole.plague).toBeUndefined();
  });

  it('ves bez moru – krok moru stav nemění a nic nezapíše', () => {
    const s = advanceVillage(
      withBuiltFirstDwelling(
        foundVillage({
          seed: 5,
          day: at(600, 1, 1),
          dwellingPosition: { x: 0, z: 0, rotation: 0 },
        }),
      ),
      at(600, 12, 31),
      null,
    );
    expect(s.plague).toBeUndefined();
    expect(s.people.some((p) => p.plagueUntil !== undefined)).toBe(false);
    const before = JSON.stringify(s);
    for (let d = at(601, 1, 1); d < at(601, 1, 15); d++) expect(plagueDay(s, d)).toEqual([]);
    expect(JSON.stringify(s)).toBe(before);
  });
});
