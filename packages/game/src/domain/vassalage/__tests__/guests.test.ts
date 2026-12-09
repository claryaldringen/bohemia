import { describe, expect, it } from 'vitest';
import { daylightFactor } from '../../village/core/daylight';
import { dayIndexOf } from '../../calendar';
import { packObstacles } from '../../landscape';
import { foundVillage } from '../../village/core/actions';
import { startFortification } from '../../village/fortification/state/fortifications';
import { squarePoints } from '../../village/fortification/convert';
import { block, makeLandscape } from '../../village/__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../village/__tests__/village-fixtures';
import { villageFoodNeed } from '../../village/core/diet';
import type { VillageEvent } from '../../village/core/inbox';
import { guestLaborToday, laborPerDay } from '../../village/people/people';
import { advanceVillage } from '../../village/core/simulate';
import type { Guest, VillageState } from '../../village/types';
import type { TidingFact } from '../../world/tidings';
import {
  CORVEE_NO_HANDS,
  corveeGuests,
  corveeStints,
  corveeWorkers,
  dispatchCorvee,
  endAway,
  hostGuests,
  returnHome,
  sendAway,
  type CorveeInput,
} from '../guests';
import { DAY, receiver, sender } from './shipment-fixtures';

// Lidé a robota (vassalage.md – Lidé a robota; plán 2026-11-03 – rozhodnutí 11): lidé zůstávají
// ve stavu domovské vsi s `away`, hostitel je vede jako hosty, návrat v pevný den.

const TRAVEL = 2;
const corvee = (laborDays: number, refId = 'levy:d:v'): CorveeInput => ({
  laborDays,
  travelDays: TRAVEL,
  homeVillageId: 'v-home',
  hostVillageId: 'v-host',
  hostName: 'Lhota',
  refId,
});

function sent(state: VillageState, laborDays: number): { state: VillageState; guests: Guest[] } {
  const result = dispatchCorvee(state, DAY, corvee(laborDays));
  if (!result.ok) throw new Error(result.reason);
  return result;
}

const homeLabor = (s: VillageState, day: number): number =>
  s.people.reduce((sum, p) => sum + laborPerDay(p, day), 0);

const arrival = (guests: Guest[]): VillageEvent => ({
  id: 'g1',
  villageId: 'v-host',
  day: DAY + TRAVEL,
  seq: 1,
  body: { kind: 'guests-arrive', fromVillageId: 'v-home', fromName: 'Dub', guests },
});

describe('robota (dispatchCorvee, returnHome, hostGuests)', () => {
  it('robota 30 člověkodní: doma o člověka méně práce i jídla, u pána víc práce i jídla', () => {
    const home = sender();
    const { state, guests } = sent(home, 30);
    expect(guests).toHaveLength(1);
    const day = DAY + 1;
    expect(homeLabor(home, day) - homeLabor(state, day)).toBe(1);
    // na cestě jí ze zásob domova (Otázka 3 plánu cest), u pána ne
    expect(villageFoodNeed(state, day)).toBeCloseTo(villageFoodNeed(home, day), 9);
    const atHost = DAY + TRAVEL;
    expect(villageFoodNeed(home, atHost) - villageFoodNeed(state, atHost)).toBeCloseTo(
      180 / 365,
      9,
    );
    // vstupní stav se nemění
    expect(home.people.some((p) => p.away)).toBe(false);

    const host = receiver();
    const before = villageFoodNeed(host, DAY + TRAVEL);
    hostGuests(host, DAY + TRAVEL, guests);
    expect(guestLaborToday(host, DAY + TRAVEL)).toBe(1);
    expect(villageFoodNeed(host, DAY + TRAVEL) - before).toBeCloseTo(180 / 365, 9);
  });

  it('cesta se do dní nepočítá: u pána přesně dny roboty, doma pryč i s cestou tam a zpět', () => {
    const { state, guests } = sent(sender(), 70);
    // 70 člověkodní po nejvýš 30 dnech = 3 lidé: 24, 23 a 23 dní
    expect(guests.map((g) => g.untilDay - (DAY + TRAVEL))).toEqual([24, 23, 23]);
    const away = state.people.filter((p) => p.away);
    expect(away.map((p) => p.away!.untilDay! - DAY).sort()).toEqual(
      [24, 23, 23].map((d) => d + 2 * TRAVEL).sort(),
    );
    expect(away.every((p) => p.away!.kind === 'labor' && p.away!.hostVillageId === 'v-host')).toBe(
      true,
    );
    expect(state.chronicle.at(-1)).toMatchObject({
      kind: 'people-away',
      people: 3,
      villageName: 'Lhota',
      untilDay: DAY + 24 + 2 * TRAVEL,
    });
  });

  it('návrat v pevný den – doma i u hostitele, bez události schránky', () => {
    const { state, guests } = sent(sender(), 30);
    const until = state.people.find((p) => p.away)!.away!.untilDay!;
    const before = advanceVillage(state, until - 1, null, null);
    expect(before.people.some((p) => p.away)).toBe(true);
    const back = advanceVillage(before, until, null, null);
    expect(back.people.some((p) => p.away)).toBe(false);
    expect(back.chronicle.filter((e) => e.kind === 'people-back')).toEqual([
      { day: until, kind: 'people-back', away: 'labor', people: 1 },
    ]);

    const host = advanceVillage(receiver(), DAY + TRAVEL + 29, null, null, [arrival(guests)]);
    expect(host.guests).toHaveLength(1);
    expect(host.chronicle.filter((e) => e.kind === 'guests-came')).toHaveLength(1);
    const left = advanceVillage(host, DAY + TRAVEL + 30, null, null);
    expect(left.guests).toBeUndefined();
  });

  it('po kouscích (obě vsi): 1, 7 i celé dny dají totéž', () => {
    const { state, guests } = sent(sender(), 60);
    const events = [arrival(guests)];
    const run = (start: VillageState, chunks: number[], inbox: VillageEvent[]): VillageState => {
      let s = start;
      let day = DAY;
      for (const n of chunks) {
        day += n;
        s = advanceVillage(s, day, null, null, inbox);
      }
      return s;
    };
    const ones = Array.from({ length: 40 }, () => 1);
    const home = run(state, [40], []);
    expect(run(state, ones, [])).toEqual(home);
    expect(run(state, [7, 13, 20], [])).toEqual(home);
    const host = run(receiver(), [40], events);
    expect(run(receiver(), ones, events)).toEqual(host);
    expect(run(receiver(), [1, 1, 5, 33], events)).toEqual(host);
    expect(home.people.some((p) => p.away)).toBe(false);
    expect(host.guests).toBeUndefined();
  });

  it('muži rodu ani jejich ženy na robotu nejdou; dům si nechá pracujícího dospělého', () => {
    const s = sender();
    s.dynasty = { lordId: 38, lords: [{ id: 38, fromDay: DAY - 100 }] };
    for (const p of s.people) if (p.id === 38 || p.id === 34) p.line = true;
    const workers = corveeWorkers(s, DAY).map((p) => p.id);
    expect(workers).not.toContain(38);
    expect(workers).not.toContain(39);
    expect(workers).not.toContain(34);
    // děti a starší nejdou
    for (const id of [32, 33, 36, 37]) expect(workers).not.toContain(id);
    expect(workers.length).toBeGreaterThan(0);
  });

  it('bez lidí na robotu – důvod, ves beze změny; opakování pozná už odeslanou robotu', () => {
    const s = sender();
    s.people = s.people.filter((p) => laborPerDay(p, DAY) === 0);
    expect(dispatchCorvee(s, DAY, corvee(10))).toEqual({ ok: false, reason: CORVEE_NO_HANDS });
    const { state, guests } = sent(sender(), 45);
    const byId = (a: Guest, b: Guest): number => a.ref.personId - b.ref.personId;
    expect(corveeGuests(state, corvee(45)).sort(byId)).toEqual([...guests].sort(byId));
    expect(corveeGuests(state, corvee(45, 'jiny'))).toEqual([]);
  });

  it('rozdělení dní: součet přesně, nejvýš měsíc na člověka, málo lidí – déle', () => {
    expect(corveeStints(0, 5)).toEqual([]);
    expect(corveeStints(30, 5)).toEqual([30]);
    expect(corveeStints(61, 5)).toEqual([21, 20, 20]);
    expect(corveeStints(100, 2)).toEqual([50, 50]);
    expect(corveeStints(10, 0)).toEqual([]);
  });

  it('sendAway nepřepíše jinou nepřítomnost; hostGuests nezdvojí hosta; returnHome bez nikoho nic', () => {
    const s = sender();
    sendAway(s, DAY, [34], { kind: 'service', untilDay: DAY + 5 });
    sendAway(s, DAY, [34], { kind: 'labor', untilDay: DAY + 50 });
    expect(s.people.find((p) => p.id === 34)!.away).toEqual({ kind: 'service', untilDay: DAY + 5 });
    const host = receiver();
    const guest: Guest = {
      ref: { villageId: 'v', personId: 1 },
      kind: 'labor',
      untilDay: DAY + 9,
      adult: true,
    };
    hostGuests(host, DAY, [guest]);
    hostGuests(host, DAY, [guest]);
    hostGuests(host, DAY + 9, [{ ...guest, ref: { villageId: 'v', personId: 2 } }]);
    expect(host.guests).toHaveLength(1);
    const plain = receiver();
    expect(returnHome(plain, DAY)).toEqual([]);
    expect(plain.guests).toBeUndefined();
  });

  it('endAway s personIds vrátí jen vybrané; bez nich všechny se stejným refId', () => {
    const s = sender();
    sendAway(s, DAY, [34, 35, 36], { kind: 'journey', refId: 'j1' });
    endAway(s, 'j1', DAY + 10, [34]);
    const untilOf = (id: number): number | undefined =>
      s.people.find((p) => p.id === id)!.away?.untilDay;
    expect(untilOf(34)).toBe(DAY + 10);
    expect(untilOf(35)).toBeUndefined();
    expect(untilOf(36)).toBeUndefined();
    endAway(s, 'j1', DAY + 12);
    expect(untilOf(34)).toBe(DAY + 10);
    expect(untilOf(35)).toBe(DAY + 12);
    expect(untilOf(36)).toBe(DAY + 12);
  });

  // plán 2026-12-05-travel-tempo – Otázka 3 (Martin 6. 12. 2026: „Ano“): jídlo na cestu z domova
  it('robota zapíše dny u pána; jí doma ve dnech cesty tam i zpět', () => {
    const home = sender();
    const { state, guests } = sent(home, 30);
    const worker = state.people.find((p) => p.away)!;
    expect(worker.away).toMatchObject({
      atHostFrom: DAY + TRAVEL,
      atHostUntil: guests[0]!.untilDay,
    });
    const back = guests[0]!.untilDay;
    expect(villageFoodNeed(state, back)).toBeCloseTo(villageFoodNeed(home, back), 9);
    expect(villageFoodNeed(state, back - 1)).toBeLessThan(villageFoodNeed(home, back - 1));
  });

  it('ochrana – u pána do propuštění (away-ends), cestou domů jí doma', () => {
    const s = sender();
    sendAway(s, DAY, [34], {
      kind: 'protection',
      hostVillageId: 'v-host',
      refId: 'p1',
      atHostFrom: DAY + TRAVEL,
    });
    const release: VillageEvent = {
      id: 'e1',
      villageId: 'v-home',
      day: DAY + 10,
      seq: 1,
      body: { kind: 'away-ends', refId: 'p1', untilDay: DAY + 10 + TRAVEL },
    };
    const after = advanceVillage(s, DAY + 10, null, null, [release]);
    expect(after.people.find((p) => p.id === 34)!.away).toMatchObject({
      untilDay: DAY + 10 + TRAVEL,
      atHostFrom: DAY + TRAVEL,
      atHostUntil: DAY + 10,
    });
    // výprava bez pobytu u hostitele dny u pána nedostane
    sendAway(s, DAY, [35], { kind: 'journey', refId: 'j1' });
    endAway(s, 'j1', DAY + 12, undefined, undefined, DAY + 10);
    expect(s.people.find((p) => p.id === 35)!.away).not.toHaveProperty('atHostUntil');
  });

  it('starší ves bez hostů a nepřítomných se dopočítá bez nových částí stavu', () => {
    const s = advanceVillage(receiver(), DAY + 20, null, null);
    expect(s.guests).toBeUndefined();
    expect(s.people.some((p) => 'away' in p)).toBe(false);
  });

  it('práce hostů jde napřed do rozestavěného opevnění, zbytek do společné práce', () => {
    const day = dayIndexOf({ year: 600, month: 3, day: 15 });
    const empty = packObstacles([], 16, 15);
    const landscape = makeLandscape();
    const base = withBuiltFirstDwelling(
      foundVillage({ seed: 5, day, dwellingPosition: { x: -90, z: -90, rotation: 0 } }),
    );
    base.woodLogs = 200;
    const started = startFortification(base, base.lastDay, landscape, empty, {
      points: squarePoints(block(8, 8, 4, 4), null, landscape, 'rampart')!,
      kind: 'rampart',
    });
    if (!started.ok) throw new Error(started.reason);
    const fortDone = (s: VillageState): number =>
      s.constructions.find((c) => c.kind === 'fortification')?.done ?? 0;
    const guests: Guest[] = [5, 6, 7].map((personId) => ({
      ref: { villageId: 'v-home', personId },
      kind: 'labor',
      untilDay: started.state.lastDay + 100,
      adult: true,
    }));
    const hosted = structuredClone(started.state);
    hostGuests(hosted, hosted.lastDay, guests);
    const days = 5;
    const without = advanceVillage(started.state, started.state.lastDay + days, empty, landscape);
    const withGuests = advanceVillage(hosted, hosted.lastDay + days, empty, landscape);
    // 3 hosté × 5 dní venku podle délky dne (population.md – Skladba dne podle ročního období)
    // navíc přímo do valu
    let light = 0;
    for (let d = hosted.lastDay + 1; d <= hosted.lastDay + days; d++) light += daylightFactor(d);
    expect(fortDone(withGuests) - fortDone(without)).toBeCloseTo(3 * light, 2);
    // hosté jedí ze zásob hostitele
    expect(withGuests.storesKg).toBeLessThan(without.storesKg);
  });
});

describe('hosté nesou zprávy (news.md – Pravidla 2; plán zpráv – Úloha 7)', () => {
  const mint: TidingFact = { kind: 'discovery', discovery: 'mint' };
  const guest = (personId: number, returnDays?: number): Guest => ({
    ref: { villageId: 'v', personId },
    kind: 'labor',
    untilDay: DAY + 9,
    adult: true,
    ...(returnDays === undefined ? {} : { returnDays }),
  });

  it('robota v cíli – hosté odnesou zprávy hostitele, domov je slyší v den návratu', () => {
    const host = receiver();
    host.tidings = [{ fact: mint, since: DAY - 3 }];
    hostGuests(host, DAY, [guest(1, 4), guest(2, 4), guest(3)]);
    returnHome(host, DAY + 9);
    expect(host.guests).toBeUndefined();
    // host 3 bez dnů cesty domů (z doby před zprávami) – nic
    expect(host.outbox).toEqual([
      {
        villageId: 'v',
        day: DAY + 13,
        ref: `guests-tidings:${DAY + 9}:v:1,2`,
        body: { kind: 'tidings', tidings: [mint], source: 'guests' },
        departDay: DAY + 9,
      },
    ]);
  });

  it('hostitel mimo zprávy nic', () => {
    const host = receiver();
    hostGuests(host, DAY, [guest(1, 4)]);
    returnHome(host, DAY + 9);
    expect(host.outbox).toBeUndefined();
  });

  it('robota z vsi – hosté dostanou dny cesty domů', () => {
    const input: CorveeInput = {
      laborDays: 20,
      travelDays: 3,
      returnDays: () => 5,
      homeVillageId: 'v',
      hostVillageId: 'pan',
      hostName: 'Pán',
      refId: 'corvee:1',
    };
    const sent = dispatchCorvee(sender(), DAY, input);
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.guests.length).toBeGreaterThan(0);
    expect(sent.guests.every((g) => g.returnDays === 5)).toBe(true);
    expect(corveeGuests(sent.state, input).every((g) => g.returnDays === 5)).toBe(true);
  });
});
