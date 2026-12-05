import { describe, expect, it } from 'vitest';
import { applyInboxDay, type VillageEventBody } from '../../village/core/inbox';
import { PLAGUE } from '../../village/rules/rules-contagion';
import type { PlagueState } from '../../village/types/types-contagion';
import type { VillageState } from '../../village/types';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import { applyCaptiveReturns } from '../captives';
import { stepCampaign } from '../campaign';
import type { CampaignMap, CampaignState, CampaignWorld } from '../campaign-types';
import { applyCampaignReturn, applyRaidResult, type CampaignReturn } from '../raid-apply';
import { campaign, flat, LAUNCH, SET_OUT, SUMMER, world } from './campaign-fixtures';

// Mor s vojskem a zajatci (disasters.md – Mor; plán 2026-12-04-plagues.md – Úloha 11): vojsko se
// nakazí ve vsi s morem a nese ho 30 dní, vyplenenou ves nakazí i zavřenou, domů přinese mor do
// domácností svých mužů; propuštěný zajatec z vsi s morem; zavřená ves – návrat za vsí.

const TARGET: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };

/** Mor ve vsi – nemocná domácnost `dwellingId` do dne `until`. */
function plagueIn(dwellingId: number, until: number): PlagueState {
  return { since: until - 20, source: 'caravan', sick: { [dwellingId]: until }, done: [], dead: 0 };
}

/** Kněžice (jako `raid-campaign.test.ts`): rodina u cíle tažení, při přesile se vzdá. */
function knezice(plague = false): VillageState {
  const people = [
    kin({ id: 1, age: 30, sex: 'male', spouse: 2 }, SUMMER),
    kin({ id: 2, age: 28, sex: 'female', spouse: 1 }, SUMMER),
    kin({ id: 3, age: 5, sex: 'male', mother: 2, father: 1 }, SUMMER),
  ];
  const v = village(people, undefined, {
    lastDay: SUMMER,
    storesKg: 1000,
    defense: { stance: 'flee' },
    livestock: {
      herds: { sheep: 6, goat: 0, pig: 0, cow: 0 },
      young: { sheep: 0, goat: 0, pig: 0, cow: 0 },
    },
  });
  v.dwellings[0]!.position = { x: -860, z: 30, rotation: 0 };
  if (plague) v.plague = plagueIn(v.dwellings[0]!.id, SUMMER + 20);
  return v;
}

function raidWorld(target: VillageState): CampaignWorld {
  return {
    clock: world,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? TARGET : MEADOW),
    villageAt: (id) => (id === 'knezice' ? target : null),
  };
}

const START = campaign({
  assembly: { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } },
  target: { villageId: 'knezice', name: 'Kněžice', cell: { x: 1, y: 0 }, pos: { x: -880, z: 30 } },
  ambush: true,
});
const END = LAUNCH + 3000;

function run(start: CampaignState, target: VillageState): ReturnType<typeof stepCampaign> {
  return stepCampaign(start, END, SET_OUT, raidWorld(target));
}

function bodyOf<K extends VillageEventBody['kind']>(
  step: ReturnType<typeof stepCampaign>,
  villageId: string,
  kind: K,
): Extract<VillageEventBody, { kind: K }> {
  const found = step.villageEvents.find((e) => e.villageId === villageId && e.body.kind === kind);
  if (!found) throw new Error(`chybí ${kind} do ${villageId}`);
  return found.body as Extract<VillageEventBody, { kind: K }>;
}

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
  it('nájezd na ves s morem: vojsko ho nese 30 dní od nájezdu a přinese domů', () => {
    const step = run(START, knezice(true));
    expect(step.state.phase).toBe('done');
    const raidDay = step.state.raidDay!;
    expect(step.state.plagueUntil).toBe(raidDay + PLAGUE.carryDays);
    // vojsko bylo zdravé – vyplenenou ves nenakazí (mor tam už je)
    expect(bodyOf(step, 'knezice', 'raid-result').result.plague).toBeUndefined();
    const back = bodyOf(step, 'lhota', 'campaign-return').result;
    expect(back.plague).toBe(true);
    // odvedení jdou s vojskem – usadí se a jejich domácnosti se nakazí taky
    const home = lhota();
    const day = SUMMER + 8;
    applyCampaignReturn(home, day, { ...back, back: [1, 2] });
    expect(home.plague?.source).toBe('army');
    expect(home.plague?.sick[1]).toBe(day + 1 + PLAGUE.sickDays);
    expect(home.plague?.sick[2]).toBe(day + 1 + PLAGUE.sickDays);
    const led = home.people.filter((p) => p.id >= 500).map((p) => p.dwellingId);
    expect(led.length).toBeGreaterThan(0);
    for (const id of led) expect(home.plague?.sick[id]).toBe(day + 1 + PLAGUE.sickDays);
  });

  it('návrat s morem nakazí jen domácnosti vrácených mužů', () => {
    const home = lhota();
    const day = SUMMER + 8;
    applyCampaignReturn(home, day, { ...RETURN, plague: true });
    expect(home.plague?.sick).toEqual({
      1: day + 1 + PLAGUE.sickDays,
      2: day + 1 + PLAGUE.sickDays,
    });
  });

  it('nakažené vojsko nakazí napadenou ves – i zavřenou', () => {
    const start: CampaignState = { ...START, plagueUntil: SUMMER + 25 };
    const step = run(start, knezice());
    const raid = bodyOf(step, 'knezice', 'raid-result').result;
    expect(raid.plague).toBe(true);
    expect(bodyOf(step, 'lhota', 'campaign-return').result.plague).toBe(true);
    const target = knezice();
    target.closed = { since: SUMMER - 3, by: 'lord' };
    const day = SUMMER + 4;
    const chronicle = applyRaidResult(target, day, { ...raid, led: [], fallen: [], wounded: [] });
    expect(target.plague).toMatchObject({ source: 'army', fromName: 'Lhota', since: day });
    expect(Object.values(target.plague!.sick)).toEqual([day + 1 + PLAGUE.sickDays]);
    expect(chronicle).toContainEqual({ day, kind: 'plague', source: 'army', fromName: 'Lhota' });
  });

  it('po 30 dnech vojsko mor nenese – tažení beze změny', () => {
    const clean = run(START, knezice());
    expect(clean.state.plagueUntil).toBeUndefined();
    const expired = run({ ...START, plagueUntil: SUMMER }, knezice());
    expect(bodyOf(expired, 'knezice', 'raid-result').result.plague).toBeUndefined();
    expect(bodyOf(expired, 'lhota', 'campaign-return').result.plague).toBeUndefined();
    const { plagueUntil, ...rest } = expired.state;
    expect(plagueUntil).toBe(SUMMER);
    expect(JSON.stringify(rest)).toBe(JSON.stringify(clean.state));
    expect(JSON.stringify(expired.villageEvents)).toBe(JSON.stringify(clean.villageEvents));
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
      expect(p.away).toEqual({ kind: 'quarantine', untilDay: day + PLAGUE.quarantineDays });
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
    home.closed = { since: SUMMER, by: 'lord' };
    const day = SUMMER + 10;
    expect(applyCaptiveReturns(home, day, { ...BACK, plague: true })).toEqual([]);
    expect(home.plague).toBeUndefined();
    expect(home.people[0]!.away).toEqual({
      kind: 'quarantine',
      untilDay: day + PLAGUE.quarantineDays,
    });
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
    home.closed = { since: SUMMER, by: 'lord' };
    const day = SUMMER + 6;
    inbox(home, day, event(day, { plague: true } as Partial<VillageEventBody>));
    expect(home.plague).toBeUndefined();
    for (const p of home.people.slice(0, 2)) {
      expect(p.away).toEqual({ kind: 'quarantine', untilDay: day + PLAGUE.quarantineDays });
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
      expect(p.away).toEqual({ kind: 'quarantine', untilDay: day + PLAGUE.quarantineDays });
    }
    const open = setup(false);
    expect(apply(open)).toEqual([
      { day, kind: 'people-back', away: 'refuge', people: 2 },
      { day, kind: 'people-back', away: 'messenger', people: 1 },
    ]);
    expect(open.people.every((p) => p.away === undefined)).toBe(true);
  });
});
