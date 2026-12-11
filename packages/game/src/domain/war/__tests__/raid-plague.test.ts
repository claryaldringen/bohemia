import { describe, expect, it } from 'vitest';
import { applyInboxDay, type VillageEventBody } from '../../village/core/inbox';
import { PLAGUE } from '../../village/rules/rules-contagion';
import type { VillageState } from '../../village/types';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import { applyCaptiveReturns } from '../captives';
import { applyCampaignReturn, type CampaignReturn } from '../raid-apply';
import { SUMMER } from './war-fixtures';

/** Lhota – muž 1 (dům 1) a muž 2 (dům 2) na tažení c1, žena 3 doma v domě 3 (daleko). */
function lhota(): VillageState {
  const v = village(
    [
      kin({ id: 1, age: 30, sex: 'male', home: 1 }, SUMMER),
      kin({ id: 2, age: 25, sex: 'male', home: 2 }, SUMMER),
      kin({ id: 3, age: 40, sex: 'female', home: 3 }, SUMMER),
    ],
    [1, 2, 3].map((id) => ({
      ...dwelling(id),
      position: { x: id * 200, z: 0, rotation: 0 },
    })),
    { lastDay: SUMMER, nextId: 500 },
  );
  for (const p of v.people.slice(0, 2)) p.away = { kind: 'campaign', refId: 'c1' };
  return v;
}

const RETURN: CampaignReturn = { campaignId: 'c1', back: [1, 2], wounded: [], fallen: [] };

describe('vojsko a mor', () => {
  it('návrat s morem nakazí jen domácnosti vrácených mužů', () => {
    const home = lhota();
    const day = SUMMER + 8;
    applyCampaignReturn(home, day, { ...RETURN, plague: true });
    expect(home.plague?.sick).toEqual({
      1: day + 1 + PLAGUE.sickDays,
      2: day + 1 + PLAGUE.sickDays,
    });
  });

  it('návrat bez moru do otevřené vsi stav nemoru nemění', () => {
    const home = lhota();
    applyCampaignReturn(home, SUMMER + 8, RETURN);
    expect(home.plague).toBeUndefined();
    expect(home.people.every((p) => p.away === undefined)).toBe(true);
  });

  it('zavřená ves: muži čekají 30 dní za vsí – bez moru i s ním, kronika až po karanténě', () => {
    const home = lhota();
    home.closed = { since: SUMMER, by: 'steward' };
    const day = SUMMER + 8;
    const chronicle = applyCampaignReturn(home, day, { ...RETURN, plague: true });
    expect(home.plague).toBeUndefined();
    expect(chronicle.filter((e) => e.kind === 'people-back')).toEqual([]);
    for (const p of home.people.slice(0, 2)) {
      expect(p.away).toEqual({ kind: 'quarantine' });
    }
    expect(home.people[2]!.away).toBeUndefined();
  });
});

describe('zajatci a mor', () => {
  /** Lhota se zajatým vojvodou 1 v cizí vsi. */
  function captiveHome(): VillageState {
    const v = lhota();
    for (const p of v.people) delete p.away;
    v.people[0]!.away = { kind: 'captive', hostVillageId: 'knezice', refId: 'c9:1' };
    return v;
  }
  const BACK = { role: 'home' as const, prisonerId: 'c9:1', personId: 1 };

  it('propuštěný z vsi s morem nakazí svou domácnost', () => {
    const home = captiveHome();
    const day = SUMMER + 10;
    const chronicle = applyCaptiveReturns(home, day, { ...BACK, plague: true });
    expect(home.people[0]!.away).toBeUndefined();
    expect(home.plague).toMatchObject({
      source: 'captives',
      sick: { 1: day + 1 + PLAGUE.sickDays },
    });
    expect(chronicle.map((e) => e.kind)).toEqual(['people-back', 'plague']);
    const healthy = captiveHome();
    applyCaptiveReturns(healthy, day, BACK);
    expect(healthy.plague).toBeUndefined();
  });

  it('do zavřené vsi čeká za vsí – mor nepřinese', () => {
    const home = captiveHome();
    home.closed = { since: SUMMER, by: 'lord', patrol: true };
    const day = SUMMER + 10;
    expect(applyCaptiveReturns(home, day, { ...BACK, plague: true })).toEqual([]);
    expect(home.plague).toBeUndefined();
    expect(home.people[0]!.away).toEqual({ kind: 'quarantine' });
  });
});

describe('výjezd – konec nepřítomnosti (`away-ends`)', () => {
  /** Lhota – muži 1 a 2 na výjezdu j1. */
  function journeyHome(): VillageState {
    const v = lhota();
    for (const p of v.people.slice(0, 2)) p.away = { kind: 'journey', refId: 'j1' };
    return v;
  }
  const event = (day: number, body: Partial<VillageEventBody> = {}): VillageEventBody =>
    ({ kind: 'away-ends', refId: 'j1', untilDay: day, ...body }) as VillageEventBody;
  const inbox = (state: VillageState, day: number, body: VillageEventBody): unknown =>
    applyInboxDay(state, day, [{ id: 'e1', villageId: 'lhota', day, seq: 1, body }]);

  it('výjezd s morem nakazí domácnosti těch, kdo se vracejí', () => {
    const home = journeyHome();
    const day = SUMMER + 6;
    inbox(home, day, event(day, { plague: true, personIds: [2] } as Partial<VillageEventBody>));
    expect(home.plague).toMatchObject({
      source: 'journey',
      sick: { 2: day + 1 + PLAGUE.sickDays },
    });
    expect(home.plague!.sick[1]).toBeUndefined();
    expect(home.people[1]!.away).toEqual({ kind: 'journey', refId: 'j1', untilDay: day });
    const healthy = journeyHome();
    inbox(healthy, day, event(day));
    expect(healthy.plague).toBeUndefined();
    expect(healthy.people[0]!.away).toEqual({ kind: 'journey', refId: 'j1', untilDay: day });
  });

  it('zavřená ves: výjezd čeká za vsí, mor nepřinese; ochrana jde přes `returnHome`', () => {
    const home = journeyHome();
    home.people[2]!.away = { kind: 'protection', refId: 'j1' };
    home.closed = { since: SUMMER, by: 'lord', patrol: true };
    const day = SUMMER + 6;
    inbox(home, day, event(day, { plague: true } as Partial<VillageEventBody>));
    expect(home.plague).toBeUndefined();
    for (const p of home.people.slice(0, 2)) {
      expect(p.away).toEqual({ kind: 'quarantine' });
    }
    expect(home.people[2]!.away).toEqual({ kind: 'protection', refId: 'j1', untilDay: day });
  });
});

describe('útočiště a posel k zavřené vsi', () => {
  it('uprchlíci a posel čekají za vsí, kronika až po karanténě; otevřená ves beze změny', () => {
    const day = SUMMER + 6;
    const herd = { sheep: 0, goat: 0, pig: 0, cow: 0 };
    const events = (refuge: string): VillageEventBody[] => [
      { kind: 'refuge-back', refId: refuge, foodKg: 0, herd },
      { kind: 'messenger-back', campaignId: 'c1', refId: 'm1', personId: 3 },
    ];
    const setup = (closed: boolean): VillageState => {
      const v = lhota();
      for (const p of v.people.slice(0, 2)) p.away = { kind: 'refuge', refId: 'r1' };
      v.people[2]!.away = { kind: 'messenger', hostVillageId: 'hradiste', refId: 'm1' };
      if (closed) v.closed = { since: SUMMER, by: 'steward' };
      return v;
    };
    const apply = (v: VillageState): unknown =>
      applyInboxDay(
        v,
        day,
        events('r1').map((body, seq) => ({ id: `e${seq}`, villageId: 'lhota', day, seq, body })),
      );
    const closed = setup(true);
    expect(apply(closed)).toEqual([]);
    for (const p of closed.people) {
      expect(p.away).toEqual({ kind: 'quarantine' });
    }
    const open = setup(false);
    expect(apply(open)).toEqual([
      { day, kind: 'people-back', away: 'refuge', people: 2 },
      { day, kind: 'people-back', away: 'messenger', people: 1 },
    ]);
    expect(open.people.every((p) => p.away === undefined)).toBe(true);
  });
});
