import { describe, expect, it } from 'vitest';
import type { VillageEvent } from '../../core/inbox';
import { advanceVillage } from '../../core/simulate';
import { departsWithPlague, receiveGuestsPlague } from '../../disasters/plague-trips';
import { PLAGUE } from '../../rules';
import type {
  ChronicleEvent,
  Guest,
  MarketArrival,
  MarketResult,
  PlagueState,
  VillageMail,
  VillageState,
} from '../../types';
import { marketResultRef } from '../market';
import { receiveStranded } from '../market-people';
import { departMarket, departMarketInPlace } from '../market-trip';
import {
  D,
  asEvents,
  homeVillage,
  marketVillage,
  target,
  withWorkshop,
  withoutOutbox,
} from './market-fixtures';

// Mor s výpravami na trh, kovářem souseda a hosty (disasters.md – Mor: „Skupina lidí … se nakazí ve
// vsi, kde je mor, a nese ho 30 dní. Kde skupina v té době stojí …, tam mor přinese.“; plán
// 2026-12-04-plagues.md – Úloha 9). Vlkov (H) posílá výpravu do Lhoty (M); zavřená domovská ves
// s výsledkem `plague` (karanténa místo nákazy) – village-closed.test.ts.

type Plague = Extract<ChronicleEvent, { kind: 'plague' }>;

/** Mor ve vsi – domácnost `dwellingId` nemocná do dne `until` (kopie stavu). */
function withPlague(s: VillageState, dwellingId: number, until: number): VillageState {
  const plague: PlagueState = {
    since: D - 3,
    source: 'forced',
    sick: { [dwellingId]: until },
    done: [],
    dead: 0,
  };
  return { ...s, plague };
}

/** Zápisy kroniky o začátku moru. */
function plagueStarts(s: VillageState): Plague[] {
  return s.chronicle.filter((e): e is Plague => e.kind === 'plague');
}

/** Příjezd výpravy v odchozí schránce domova. */
function arrivalMail(s: VillageState): VillageMail & { body: { arrival: MarketArrival } } {
  const mail = s.outbox!.find((m) => m.body.kind === 'market-arrive')!;
  return mail as VillageMail & { body: { arrival: MarketArrival } };
}

/** Výsledek výpravy `key` v odchozí schránce hostitele. */
function resultMail(
  s: VillageState,
  key: string,
): VillageMail & { body: { result: MarketResult } } {
  const mail = s.outbox!.find((m) => m.ref === marketResultRef(key))!;
  return mail as VillageMail & { body: { result: MarketResult } };
}

/** Výprava z Vlkova s obilím na den pobytu. */
function grainTrip(home: VillageState): Extract<ReturnType<typeof departMarket>, { ok: true }> {
  const sent = departMarket(home, D, { give: { grain: 600 }, wants: {}, stayDays: 1 }, target);
  if (!sent.ok) throw new Error(sent.reason);
  return sent;
}

describe('nositelé – 30 dní od nákazy', () => {
  it('departsWithPlague', () => {
    const sick = withPlague(homeVillage(), 1, D + 10);
    expect(departsWithPlague(sick, D, D + PLAGUE.carryDays - 1)).toBe(true);
    expect(departsWithPlague(sick, D, D + PLAGUE.carryDays)).toBe(false);
    expect(departsWithPlague(homeVillage(), D, D + 1)).toBe(false);
  });
});

describe('výprava na trh', () => {
  it('z vsi s morem nakazí hostitele – jednu domácnost, kronika odkud', () => {
    const sent = grainTrip(withPlague(homeVillage(), 1, D + 10));
    const { arriveDay } = sent.trip;
    expect(arrivalMail(sent.state).body.arrival.plague).toBe(true);
    const m1 = advanceVillage(marketVillage(), arriveDay, null, null, asEvents(sent.state.outbox!));
    expect(Object.keys(m1.plague!.sick)).toHaveLength(1);
    expect(m1.plague).toMatchObject({ since: arriveDay, source: 'market', fromName: 'Vlkov' });
    expect(plagueStarts(m1)).toEqual([
      { day: arriveDay, kind: 'plague', source: 'market', fromName: 'Vlkov' },
    ]);
  });

  it('u hostitele s morem ho přinese domů do domácností svých lidí', () => {
    const sent = grainTrip(homeVillage());
    const { arriveDay, key } = sent.trip;
    expect(arrivalMail(sent.state).body.arrival).not.toHaveProperty('plague');
    const host = withPlague(marketVillage(), 500, D + 40);
    const m1 = advanceVillage(host, arriveDay, null, null, asEvents(sent.state.outbox!));
    const mail = resultMail(m1, key);
    expect(mail.body.result.plague).toBe(true);
    const porters = sent.state.trade!.expeditions[0]!.porters;
    expect(porters).toBeGreaterThan(0);
    const h1 = advanceVillage(withoutOutbox(sent.state), mail.day, null, null, asEvents([mail]));
    expect(plagueStarts(h1)).toEqual([
      { day: mail.day, kind: 'plague', source: 'market', fromName: 'Lhota' },
    ]);
    // domácnosti nosičů (los ze seedu) – nejvýš tolik, kolik bylo nosičů
    const sick = Object.keys(h1.plague!.sick).map(Number);
    expect(sick.length).toBeGreaterThan(0);
    expect(sick.length).toBeLessThanOrEqual(porters);
    for (const id of sick) expect(h1.people.some((p) => p.dwellingId === id)).toBe(true);
  });

  it('po 30 dnech od nákazy u hostitele už domů nenese', () => {
    const host = withPlague(marketVillage(), 500, D + 40);
    for (const [travelDays, plague] of [
      [PLAGUE.carryDays - 2, true],
      [PLAGUE.carryDays - 1, false],
    ] as const) {
      const sent = grainTrip(homeVillage());
      const mail = arrivalMail(sent.state);
      const long = {
        ...mail,
        body: { ...mail.body, arrival: { ...mail.body.arrival, travelDays } },
      };
      const m1 = advanceVillage(host, sent.trip.arriveDay, null, null, asEvents([long]));
      const result = resultMail(m1, sent.trip.key);
      expect(result.day).toBe(sent.trip.arriveDay + 1 + travelDays);
      expect(result.body.result.plague === true).toBe(plague);
    }
  });

  it('bez moru nic – příjezd, návštěvník ani výsledek příznak nemají', () => {
    const sent = grainTrip(homeVillage());
    const { arriveDay, key } = sent.trip;
    const m1 = advanceVillage(marketVillage(), arriveDay - 1, null, null, []);
    const m2 = advanceVillage(m1, arriveDay, null, null, asEvents(sent.state.outbox!));
    expect(m2).not.toHaveProperty('plague');
    expect(resultMail(m2, key).body.result).not.toHaveProperty('plague');
    const h1 = advanceVillage(withoutOutbox(sent.state), resultMail(m2, key).day, null, null, [
      ...asEvents([resultMail(m2, key)]),
    ]);
    expect(h1).not.toHaveProperty('plague');
  });
});

describe('kovář souseda', () => {
  const FORGE = 600;

  /** Vlkov s kovárnou (kovář muž) a hřivnami. */
  function smithHome(): VillageState {
    const s = homeVillage();
    withWorkshop(s, 'smith', FORGE);
    s.people.find((p) => p.dwellingId === FORGE)!.sex = 'male';
    s.crafts = { charcoalKg: 0, potteryKg: 0, ironBarsKg: 10 };
    return s;
  }

  /** Kovář jde kovat koně do Lhoty (jako `answerSmithAsk`). */
  function smithTrip(s: VillageState): { key: string; arriveDay: number } {
    const sent = departMarketInPlace(
      s,
      D,
      { give: { ironBars: 1 }, wants: {}, stayDays: 1 },
      target,
      { by: 'smith', alone: true, service: { kind: 'shoeing', horses: 1 } },
    );
    if (!sent.ok) throw new Error(sent.reason);
    return { key: sent.trip.key, arriveDay: sent.trip.arriveDay };
  }

  it('z vsi s morem nakazí hostitele; u vsi s morem ho přinese do své domácnosti', () => {
    const sick = withPlague(smithHome(), 1, D + 10);
    const there = smithTrip(sick);
    const m1 = advanceVillage(marketVillage(), there.arriveDay, null, null, asEvents(sick.outbox!));
    expect(plagueStarts(m1)).toEqual([
      { day: there.arriveDay, kind: 'plague', source: 'smith', fromName: 'Vlkov' },
    ]);

    const home = smithHome();
    const back = smithTrip(home);
    const host = withPlague(marketVillage(), 500, D + 40);
    const m2 = advanceVillage(host, back.arriveDay, null, null, asEvents(home.outbox!));
    const mail = resultMail(m2, back.key);
    expect(mail.body.result.plague).toBe(true);
    const h1 = advanceVillage(withoutOutbox(home), mail.day, null, null, asEvents([mail]));
    expect(plagueStarts(h1)).toEqual([
      { day: mail.day, kind: 'plague', source: 'smith', fromName: 'Lhota' },
    ]);
    expect(Object.keys(h1.plague!.sick).map(Number)).toEqual([FORGE]);
  });
});

describe('hosté', () => {
  /** Dospělý Vlkova mimo dvorec (`horseVillage` – lidé 20–23 v domě mimo dvorec). */
  const GUEST = 20;

  /** Člověk z Vlkova na robotě ve Lhotě do dne `until`. */
  const guest = (until: number): Guest => ({
    ref: { villageId: 'h', personId: GUEST },
    kind: 'labor',
    untilDay: until,
    adult: true,
  });

  /** Událost `guests-arrive` do Lhoty v den D. */
  function arrive(plague: boolean): VillageEvent {
    return {
      id: 'g',
      seq: 1,
      villageId: 'm',
      day: D,
      body: {
        kind: 'guests-arrive',
        fromVillageId: 'h',
        fromName: 'Vlkov',
        guests: [guest(D + 5)],
        ...(plague ? { plague: true as const } : {}),
      },
    };
  }

  it('z vsi s morem nakazí domácnost, která je hostí; bez moru nic', () => {
    const m1 = advanceVillage(marketVillage(), D, null, null, [arrive(true)]);
    expect(plagueStarts(m1)).toEqual([
      { day: D, kind: 'plague', source: 'guests', fromName: 'Vlkov' },
    ]);
    expect(Object.keys(m1.plague!.sick)).toHaveLength(1);
    const m2 = advanceVillage(marketVillage(), D, null, null, [arrive(false)]);
    expect(m2).not.toHaveProperty('plague');
    expect(m2.guests).toEqual([guest(D + 5)]);
  });

  it('zavřená ves hosty nepřijme', () => {
    const closed = {
      ...marketVillage(),
      closed: { since: D - 2, by: 'lord' as const, patrol: true as const },
    };
    const m1 = advanceVillage(closed, D, null, null, [arrive(true)]);
    expect(m1).not.toHaveProperty('guests');
    expect(m1).not.toHaveProperty('plague');
    expect(m1.chronicle.some((e) => e.kind === 'guests-came')).toBe(false);
  });

  it('host ve vsi s morem – hostitel to při odchodu ohlásí, doma nakazí svou domácnost', () => {
    const host = withPlague(marketVillage(), 500, D + 40);
    host.guests = [guest(D + 2)];
    const m1 = advanceVillage(host, D + 2, null, null, []);
    expect(m1).not.toHaveProperty('guests');
    const mail = m1.outbox!.find((m) => m.body.kind === 'guests-plague')!;
    expect(mail).toEqual({
      villageId: 'h',
      day: D + 2,
      ref: `guests-plague:${D + 2}:${GUEST}`,
      body: { kind: 'guests-plague', personIds: [GUEST], until: D + 1 + PLAGUE.carryDays },
    });

    /** Vlkov s člověkem `GUEST` na robotě do D + 4. */
    const home = (): VillageState => {
      const s = homeVillage();
      const p = s.people.find((q) => q.id === GUEST)!;
      p.away = { kind: 'labor', untilDay: D + 4, hostVillageId: 'm', refId: 'r' };
      return s;
    };
    const h1 = advanceVillage(home(), D + 4, null, null, asEvents([mail]));
    const dwelling = h1.people.find((p) => p.id === GUEST)!.dwellingId;
    expect(plagueStarts(h1)).toEqual([{ day: D + 4, kind: 'plague', source: 'guests' }]);
    expect(Object.keys(h1.plague!.sick).map(Number)).toEqual([dwelling]);

    // zavřený domov – za vsí, mor nepřinese
    const closed = {
      ...home(),
      closed: { since: D - 2, by: 'lord' as const, patrol: true as const },
    };
    const h2 = advanceVillage(closed, D + 4, null, null, asEvents([mail]));
    expect(h2).not.toHaveProperty('plague');
    expect(h2.people.find((p) => p.id === GUEST)!.away).toMatchObject({ kind: 'quarantine' });
  });

  it('zpráva po 30 dnech nic; kdo je už doma, nakazí domácnost hned', () => {
    const s = homeVillage();
    expect(receiveGuestsPlague(s, D + 30, [GUEST], D + 30)).toEqual([]);
    expect(s).not.toHaveProperty('plague');
    expect(receiveGuestsPlague(s, D, [GUEST], D + 30)).toEqual([
      { day: D, kind: 'plague', source: 'guests' },
    ]);
    expect(Object.keys(s.plague!.sick).map(Number)).toEqual([
      s.people.find((p) => p.id === GUEST)!.dwellingId,
    ]);
  });
});

describe('lidé zaniklé vsi u zavřeného hostitele', () => {
  it('usadí se, ale čekají za vsí', () => {
    const s = {
      ...marketVillage(),
      closed: { since: D - 2, by: 'lord' as const, patrol: true as const },
    };
    const sent = departMarket(
      homeVillage(),
      D,
      { give: { grain: 300 }, wants: {}, stayDays: 1 },
      target,
    );
    if (!sent.ok) throw new Error(sent.reason);
    const people = structuredClone(homeVillage().people.slice(0, 2));
    const before = new Set(s.people.map((p) => p.id));
    receiveStranded(s, D, {
      key: sent.trip.key,
      people: [{ good: 'families', people }],
      from: { villageId: 'h', villageName: 'Vlkov', direction: 'W' },
    });
    const arrived = s.people.filter((p) => !before.has(p.id));
    expect(arrived).toHaveLength(2);
    for (const p of arrived) {
      expect(p.away).toEqual({ kind: 'quarantine' });
    }
  });
});
