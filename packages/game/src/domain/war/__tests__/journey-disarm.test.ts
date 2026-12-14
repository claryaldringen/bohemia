import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Person } from '../../village/types';
import { memberFightStrength, memberArmed } from '../fight-strength';
import { marchGrid } from '../march-grid';
import { partyDefenders } from '../patrol-fight';
import { isArcher } from '../journey-arrows';
import { newJourney } from '../journey';
import { applyCommand } from '../journey-parties';
import type { TickContext, TickOut } from '../tick-context';
import { isDisarmable } from '../journey-disarm';
import { archersOfMembers, attackerBow, quiversHome } from '../journey-quiver';
import type { JourneyRecruit, JourneyState } from '../journey-types';
import { WAR } from '../rules-war';
import { msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './war-fixtures';

// Odzbrojit (village-conquest.md – Odzbrojit a nastěhovat se; N3): vybraní muži odloží zbraně
// a bojují jako neozbrojení. Luk a toulec si člen nechá u sebe, do zásob vsi přejdou až při
// nastěhování. Jde všude, bez události do vsi.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const DAY = SUMMER;
const DAYS_PER_YEAR = 365.25;
const bornYearsAgo = (years: number): number => DAY - years * DAYS_PER_YEAR;

function recruit(id: number, extra: Partial<JourneyRecruit> = {}): JourneyRecruit {
  return {
    ref: { villageId: 'lhota', personId: id },
    lord: false,
    strength: 1,
    fight: 50,
    bornDay: bornYearsAgo(30),
    ...extra,
  };
}

function journeyOf(recruits: JourneyRecruit[]): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits,
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
}

/** Příkaz `disarm` (nepotřebuje svět taktu); události do `out`. */
function disarmRun(
  s: JourneyState,
  people?: number[],
  out: TickOut = { events: [], notices: [] },
): JourneyState {
  const command = { kind: 'disarm' as const, ...(people === undefined ? {} : { people }) };
  applyCommand(s, command, {} as TickContext, out);
  return s;
}

describe('isDefenderMan a memberArmed', () => {
  it('ozbrojený je muž rodu a muž v letech obránce; žena, chlapec, stařec, odzbrojený a zajatec ne', () => {
    const arm = (m: Parameters<typeof memberArmed>[0]): boolean => memberArmed(m, DAY);
    expect(arm({ line: true })).toBe(true);
    expect(arm({ bornDay: bornYearsAgo(30) })).toBe(true);
    expect(arm({ bornDay: bornYearsAgo(30), female: true })).toBe(false);
    expect(arm({ bornDay: bornYearsAgo(10) })).toBe(false);
    expect(arm({ bornDay: bornYearsAgo(60) })).toBe(false);
    expect(arm({ bornDay: bornYearsAgo(30), disarmed: true })).toBe(false);
    expect(arm({ line: true, disarmed: true })).toBe(false);
  });
});

describe('isDisarmable – jedna odpověď pro krok, ověření i pohled (Minor 10)', () => {
  it('ozbrojený muž a kdokoli s lukem ano; muž rodu, zajatec (i s lukem) a odzbrojený ne', () => {
    const can = (m: Parameters<typeof isDisarmable>[0]): boolean => isDisarmable(m, DAY);
    expect(can({ bornDay: bornYearsAgo(30) })).toBe(true);
    expect(can({ bornDay: bornYearsAgo(30), female: true, hasBow: true })).toBe(true);
    expect(can({ bornDay: bornYearsAgo(30), female: true })).toBe(false);
    expect(can({ line: true })).toBe(false);
    expect(can({ bornDay: bornYearsAgo(30), hasBow: true, captive: {} as never })).toBe(false);
    expect(can({ bornDay: bornYearsAgo(30), disarmed: true })).toBe(false);
  });
});

describe('memberFightStrength', () => {
  const adultMan: Person = kin({ id: 7, age: 30, sex: 'male' }, DAY);
  const home = village([adultMan], []);
  it('odzbrojený má sílu WAR.strength.defenderOther, není ozbrojený a nemá luk', () => {
    const bowman = { ...adultMan, hasBow: true as const };
    const f = memberFightStrength({ disarmed: true }, home, bowman, DAY, null);
    expect(f).toEqual({ strength: WAR.strength.defenderOther, line: false });
  });
  it('neodzbrojený – jako fightStrength (muž v letech obránce je ozbrojený)', () => {
    const f = memberFightStrength({}, home, adultMan, DAY, null);
    expect(f.armed).toBe(true);
    expect(f.strength).toBeGreaterThan(WAR.strength.defenderOther);
  });
});

describe('příkaz disarm', () => {
  it('vybraný muž je odzbrojený, luk a toulec si nechá u sebe, žádná událost do vsi', () => {
    const s = journeyOf([recruit(7, { hasBow: true, quiver: 10 }), recruit(8)]);
    const out: TickOut = { events: [], notices: [] };
    disarmRun(s, [7], out);
    const [a, b] = s.members;
    expect(a).toMatchObject({ disarmed: true, hasBow: true, quiver: 10 });
    expect(b!.disarmed).toBeUndefined();
    expect(out.events).toEqual([]);
  });
  it('bez čísel odzbrojí všechny ozbrojené; muž rodu, žena, chlapec a stařec zůstanou', () => {
    const s = disarmRun(
      journeyOf([
        recruit(1, { line: true }),
        recruit(2),
        recruit(3, { female: true }),
        recruit(4, { bornDay: bornYearsAgo(10) }),
        recruit(5, { bornDay: bornYearsAgo(60) }),
      ]),
    );
    expect(s.members.filter((m) => m.disarmed).map((m) => m.ref.personId)).toEqual([2]);
  });
  it('odzbrojený lukař nestřílí – attackerBow bez luku, archersOfMembers ho vynechá', () => {
    const s = disarmRun(
      journeyOf([recruit(7, { hasBow: true }), recruit(8, { hasBow: true })]),
      [7],
    );
    const [a, b] = s.members;
    expect(attackerBow(a!)).toEqual({});
    expect(archersOfMembers([a!, b!])).toEqual([{ personId: 8, quiver: WAR.archery.quiver }]);
  });
  it('návrat domů vrátí toulec i odzbrojenému (luk v zásobách vsi je až po nastěhování)', () => {
    const s = disarmRun(journeyOf([recruit(7, { hasBow: true, quiver: 5 })]), [7]);
    expect(quiversHome(s.members)).toEqual({ '7': 5 });
  });
});

describe('odzbrojený – další místa, kde se střílí', () => {
  it('nestřílí zápalné šípy (isArcher)', () => {
    const s = disarmRun(
      journeyOf([recruit(7, { hasBow: true }), recruit(8, { hasBow: true })]),
      [7],
    );
    expect(s.members.map((m) => isArcher(m))).toEqual([false, true]);
  });
  it('odzbrojí i chlapce a starce s lukem, ale ne bez zbraně a ne muže rodu s lukem', () => {
    const s = disarmRun(
      journeyOf([
        recruit(1, { bornDay: bornYearsAgo(10), hasBow: true }),
        recruit(2, { bornDay: bornYearsAgo(60), hasBow: true }),
        recruit(3, { bornDay: bornYearsAgo(10) }),
        recruit(4, { female: true, hasBow: true }),
        recruit(5, { line: true, hasBow: true }),
      ]),
    );
    expect(s.members.filter((m) => m.disarmed).map((m) => m.ref.personId)).toEqual([1, 2, 4]);
  });
  it('disarmed přežije JSON a hlouček o něm nese fakt', () => {
    const s = disarmRun(journeyOf([recruit(7), recruit(8)]), [7]);
    const back = JSON.parse(JSON.stringify(s)) as JourneyState;
    expect(back.members.map((m) => m.disarmed)).toEqual([true, undefined]);
  });
  it('partyDefenders – odzbrojený bojuje jako neozbrojený, ozbrojený soused ne', () => {
    const adult = (id: number): Person => ({
      ...kin({ id, age: 30, sex: 'male' }, DAY),
      hasBow: true,
    });
    const home = village([adult(7), adult(8)], []);
    const grid = marchGrid(MEADOW.landscape, null, home, { day: DAY });
    const pos = { x: 20, z: 20 };
    const [a, b] = partyDefenders(home, [{ pos, members: [7, 8], disarmed: [7] }], DAY, grid);
    expect(a).toMatchObject({ personId: 7, strength: WAR.strength.defenderOther, bow: false });
    expect(a!.armed).toBeUndefined();
    expect(b!.armed).toBe(true);
  });
});
