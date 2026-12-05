import { describe, expect, it } from 'vitest';
import { returnHome } from '../../../vassalage/guests';
import { advanceVillage } from '../../core/simulate';
import { foodNeedPerDay, laborPerDay } from '../../people/people';
import { PLAGUE } from '../../rules';
import type { ChronicleEvent, MarketResult, MerchantStop, VillageState } from '../../types';
import { marketResultRef } from '../../trade/market';
import { applyMarketResult, checkMarketTrip, departMarket } from '../../trade/market-trip';
import { marketStance } from '../../trade/market-stance';
import { nextMerchantVisit } from '../../trade/merchant-plan';
import { caravanMerchantsArrive, merchantsArrive } from '../../trade/merchants';
import {
  D,
  asEvents,
  familyHome,
  homeVillage,
  marketVillage,
  target,
  withoutOutbox,
} from '../../trade/__tests__/market-fixtures';
import {
  closeVillage,
  isVillageClosed,
  openVillage,
  quarantineReturn,
  returningPorters,
  VILLAGE_CLOSED_REASON,
} from '../village-closed';

// Zavřená ves (disasters.md – Mor, Zavřená ves; plán 2026-12-04-plagues.md – Rozhodnutí plánu,
// bod 11; Martin 4. 12. 2026 – Otázka 2: „ok“): kupci bez tržního dne, výpravy nejedou, cizí
// výprava se vrátí se vším, vlastní lidé počkají 30 dní za vsí. Kovář a sňatek „ne“ ověřují
// smith-visit.test.ts a kin-match.test.ts.

const CLOSED = { since: D - 5, by: 'lord' as const };

/** Rodina na prodej z domu 500 (`familyHome` – manželé 62 a 63 s dětmi 64 a 65). */
const FAMILY = [62, 63, 64, 65];

/** Ves zavřená ode dne D − 5 (kopie). */
function closed(s: VillageState): VillageState {
  return { ...s, closed: { ...CLOSED } };
}

type Mail = NonNullable<VillageState['outbox']>[number];

/** Výsledek trhu výpravy `key` v odchozí schránce hostitele. */
function resultMail(s: VillageState, key: string): Mail & { body: { result: MarketResult } } {
  const mail = s.outbox?.find((m) => m.ref === marketResultRef(key));
  if (mail?.body.kind !== 'market-result') throw new Error(`výsledek ${key} chybí`);
  return mail as Mail & { body: { result: MarketResult } };
}

describe('zavřít a otevřít (closeVillage, openVillage)', () => {
  it('zavře s kronikou a podruhé nic; otevře s kronikou a otevřenou nic', () => {
    const s = homeVillage();
    expect(isVillageClosed(s)).toBe(false);
    expect(closeVillage(s, D, 'lord')).toEqual([{ day: D, kind: 'village-closed', by: 'lord' }]);
    expect(s.closed).toEqual({ since: D, by: 'lord' });
    // zavřenou ves správce nepřepíše
    expect(closeVillage(s, D + 1, 'steward')).toEqual([]);
    expect(s.closed).toEqual({ since: D, by: 'lord' });
    expect(openVillage(s, D + 2, 'lord')).toEqual([
      { day: D + 2, kind: 'village-opened', by: 'lord' },
    ]);
    expect(s).not.toHaveProperty('closed');
    const before = structuredClone(s);
    expect(openVillage(s, D + 3, 'steward')).toEqual([]);
    expect(s).toStrictEqual(before);
  });
});

describe('kupci bez tržního dne', () => {
  const STOP: MerchantStop = { key: '0,0,E', seed: 7, index: 0, length: 1 };
  const DAY = nextMerchantVisit([STOP], D)!.day;

  /** Ves u stezky dopočítaná do dne před kupci; `fromInbox` – převod na karavany (null bez něj). */
  function host(fromInbox: number | null): VillageState {
    const s = marketVillage(0);
    s.lastDay = DAY - 1;
    s.storesKg = 0;
    s.storesKg = marketStance(s, DAY).wants.grain! + 1_000;
    s.merchantStops = [{ ...STOP }];
    if (fromInbox !== null) s.merchantsFromInbox = fromInbox;
    return s;
  }

  it('karavana i jízdní řád: otevřená ves kupce má, zavřená nic – ani s morem', () => {
    expect(caravanMerchantsArrive(host(DAY), DAY, 'caravan:1', 3).length).toBeGreaterThan(0);
    expect(merchantsArrive(host(null), DAY).length).toBeGreaterThan(0);
    for (const [s, arrive] of [
      [
        closed(host(DAY)),
        (v: VillageState) => caravanMerchantsArrive(v, DAY, 'caravan:1', 3, true),
      ],
      [closed(host(null)), (v: VillageState) => merchantsArrive(v, DAY)],
    ] as const) {
      const before = structuredClone(s);
      expect(arrive(s)).toEqual([]);
      expect(s).toStrictEqual(before);
    }
  });

  it('dopočet: zavřená ves – zboží ani mince se nehnou, trh nevznikne', () => {
    const inbox = [
      {
        id: 'e1',
        villageId: 'm',
        day: DAY,
        seq: 1,
        body: { kind: 'merchants-arrive' as const, key: 'caravan:1', foodDays: 3 },
      },
    ];
    const open = advanceVillage(host(DAY), DAY, null, null, inbox);
    expect(open.chronicle.some((e) => e.kind === 'merchants-arrived')).toBe(true);
    const shut = advanceVillage(closed(host(DAY)), DAY, null, null, inbox);
    expect(shut.market).toBeUndefined();
    expect(shut.chronicle.some((e) => e.kind === 'merchants-arrived')).toBe(false);
    expect(shut.coins).toBe(host(DAY).coins);
  });
});

describe('výpravy ze zavřené vsi nejedou', () => {
  it('výprava hráče – „Ves je zavřená.“; kontrola s `closed` napřed', () => {
    const order = { give: { grain: 600 }, wants: { cows: 1 }, stayDays: 1 };
    expect(departMarket(homeVillage(), D, order, target).ok).toBe(true);
    expect(departMarket(closed(homeVillage()), D, order, target)).toEqual({
      ok: false,
      reason: VILLAGE_CLOSED_REASON,
    });
    const input = {
      stock: { grain: 600 },
      homeCarts: [],
      oxenHome: 0,
      adults: 99,
      cells: 1,
      day: D,
    };
    expect(checkMarketTrip(order, input).ok).toBe(true);
    expect(checkMarketTrip(order, { ...input, closed: true })).toEqual({
      ok: false,
      reason: VILLAGE_CLOSED_REASON,
    });
  });
});

describe('cizí výprava u zavřené vsi', () => {
  it('nevstoupí – výsledek bez obchodu se vším domů po dni; doma kronika „ves byla zavřená“', () => {
    const sent = departMarket(
      homeVillage(),
      D,
      { give: { grain: 600 }, wants: { cows: 1 }, stayDays: 2 },
      target,
    );
    if (!sent.ok) throw new Error(sent.reason);
    const { arriveDay, key, travelDays } = sent.trip;
    const m1 = advanceVillage(closed(marketVillage()), arriveDay, null, null, [
      ...asEvents(sent.state.outbox!),
    ]);
    expect(m1.market?.visitors ?? []).toEqual([]);
    expect(m1.chronicle.some((e) => e.kind === 'market-arrived' || e.kind === 'market-held')).toBe(
      false,
    );
    const mail = resultMail(m1, key);
    expect(mail.day).toBe(arriveDay + 1 + travelDays);
    expect(mail.body.result).toMatchObject({
      key,
      sold: {},
      bought: {},
      unsold: { grain: 600 },
      closed: true,
    });
    // bez zprávy na pivo a cen – do vsi nevešla
    expect(mail.body.result).not.toHaveProperty('report');
    expect(mail.body.result).not.toHaveProperty('prices');
    // opakovaný příjezd nic nezdvojí
    const again = advanceVillage(m1, arriveDay + 1, null, null, []);
    expect(again.outbox?.filter((m) => m.ref === marketResultRef(key)).length).toBe(1);

    const h1 = advanceVillage(withoutOutbox(sent.state), mail.day, null, null, asEvents([mail]));
    type Returned = Extract<ChronicleEvent, { kind: 'market-returned' }>;
    const back = h1.chronicle.find((e): e is Returned => e.kind === 'market-returned')!;
    expect(back).toMatchObject({ unsold: { grain: 600 }, closed: true, villageId: 'm' });
    expect(h1.trade?.expeditions.filter((e) => e.kind === 'market') ?? []).toEqual([]);
  });

  it('kdo stojí na trhu, když ves zavře, druhý den odjede s tím, co drží (bez zakázek)', () => {
    const sent = departMarket(
      homeVillage(),
      D,
      { give: { grain: 600 }, wants: { cows: 1 }, stayDays: 4 },
      target,
    );
    if (!sent.ok) throw new Error(sent.reason);
    const { arriveDay, key, travelDays } = sent.trip;
    const m1 = advanceVillage(marketVillage(), arriveDay, null, null, asEvents(sent.state.outbox!));
    expect(m1.market!.visitors.map((v) => v.key)).toEqual([key]);
    m1.closed = { since: arriveDay, by: 'lord' };
    const m2 = advanceVillage(m1, arriveDay + 1, null, null, []);
    expect(m2.market!.visitors).toEqual([]);
    expect(m2.chronicle.filter((e) => e.day === arriveDay + 1 && e.kind === 'market-held')).toEqual(
      [],
    );
    const mail = resultMail(m2, key);
    expect(mail.day).toBe(arriveDay + 2 + travelDays);
    expect(mail.body.result).not.toHaveProperty('closed');
    expect(mail.body.result).not.toHaveProperty('ordered');
  });
});

describe('karanténa – vlastní lidé se vrátí k zavřené vsi', () => {
  /**
   * Výprava z Vlkova s rodinou na prodej ke zavřené Lhotě, Vlkov se zavře po odjezdu: výsledek
   * (s ručně nastaveným `plague` – mor nese Úloha 9) a Vlkov dopočítaný do dne návratu.
   */
  function familyBack(): { home: VillageState; day: number; porters: number } {
    const sent = departMarket(
      familyHome(),
      D,
      { give: { families: 1, grain: 300 }, wants: {}, stayDays: 1 },
      target,
    );
    if (!sent.ok) throw new Error(sent.reason);
    const m1 = advanceVillage(closed(marketVillage()), sent.trip.arriveDay, null, null, [
      ...asEvents(sent.state.outbox!),
    ]);
    const mail = resultMail(m1, sent.trip.key);
    const plagued = {
      ...mail,
      body: { ...mail.body, result: { ...mail.body.result, plague: true } as MarketResult },
    };
    const home = withoutOutbox(sent.state);
    home.closed = { since: D + 1, by: 'lord' };
    const porters = sent.state.trade!.expeditions.find(
      (e) => e.market?.key === sent.trip.key,
    )!.porters;
    return {
      home: advanceVillage(home, mail.day, null, null, asEvents([plagued])),
      day: mail.day,
      porters,
    };
  }

  it('rodina a nosiči čekají 30 dní za vsí – jedí, nepracují, mor nepřinesou', () => {
    const { home, day, porters } = familyBack();
    const waiting = home.people.filter((p) => p.away?.kind === 'quarantine');
    // rodina z domu 500 (vrátila se s původními id) a nosiči výpravy
    expect(porters).toBeGreaterThan(0);
    expect(waiting.map((p) => p.id)).toEqual(expect.arrayContaining(FAMILY));
    expect(waiting.length).toBe(FAMILY.length + porters);
    for (const p of waiting) {
      expect(p.away).toEqual({ kind: 'quarantine', untilDay: day + PLAGUE.quarantineDays });
      expect(laborPerDay(p, day)).toBe(0);
      expect(foodNeedPerDay(p, day)).toBeGreaterThan(0);
    }
    expect(home).not.toHaveProperty('plague');
    expect(home.people.some((p) => p.plagueUntil !== undefined)).toBe(false);
  });

  it('po 30 dnech vejdou (kronika návratu); otevřením karanténa doběhne', () => {
    const { home, day, porters } = familyBack();
    // otevřít hned – lidé čekají dál
    openVillage(home, day, 'lord');
    const later = advanceVillage(home, day + PLAGUE.quarantineDays - 1, null, null, []);
    expect(later.people.filter((p) => p.away?.kind === 'quarantine').length).toBe(
      FAMILY.length + porters,
    );
    const back = advanceVillage(later, day + PLAGUE.quarantineDays, null, null, []);
    expect(back.people.some((p) => p.away?.kind === 'quarantine')).toBe(false);
    expect(back.chronicle).toContainEqual({
      day: day + PLAGUE.quarantineDays,
      kind: 'people-back',
      away: 'quarantine',
      people: FAMILY.length + porters,
    });
  });

  it('kovář od koní, robota a služba k zavřené vsi čekají; otevřená ves je pustí', () => {
    const s = closed(homeVillage());
    const [a, b, c] = s.people.filter((p) => p.dwellingId !== s.manorId);
    a!.away = { kind: 'craft', untilDay: D + 3 };
    b!.away = { kind: 'labor', untilDay: D + 3 };
    c!.away = { kind: 'campaign', untilDay: D + 3 };
    const open = structuredClone({ ...s, closed: undefined });
    delete open.closed;
    const events = returnHome(s, D + 3);
    const until = D + 3 + PLAGUE.quarantineDays;
    expect(a!.away).toEqual({ kind: 'quarantine', untilDay: until });
    expect(b!.away).toEqual({ kind: 'quarantine', untilDay: until });
    // tažení řeší události schránky (Úloha 11) – tady se vrátí jako dřív
    expect(c).not.toHaveProperty('away');
    expect(events.map((e) => e.kind === 'people-back' && e.away)).toEqual(['campaign']);
    returnHome(open, D + 3);
    expect(open.people.some((p) => p.away !== undefined)).toBe(false);
  });

  it('quarantineReturn nechá, kdo je pryč jinak; returningPorters – los ze seedu a klíče', () => {
    const s = homeVillage();
    const adults = returningPorters(s, D, 'market:h:1', 99);
    expect(adults.length).toBeGreaterThan(2);
    expect(returningPorters(s, D, 'market:h:1', 2)).toEqual(
      returningPorters(s, D, 'market:h:1', 2),
    );
    expect(returningPorters(s, D, 'market:h:1', 0)).toEqual([]);
    const away = s.people.find((p) => p.id === adults[0])!;
    away.away = { kind: 'labor', untilDay: D + 10 };
    expect(returningPorters(s, D, 'market:h:1', 99)).not.toContain(away.id);
    quarantineReturn(s, D, adults);
    expect(away.away).toEqual({ kind: 'labor', untilDay: D + 10 });
    expect(s.people.filter((p) => p.away?.kind === 'quarantine').length).toBe(adults.length - 1);
  });

  it('výsledek bez záznamu výpravy – nosiči ne, koupení ano', () => {
    const s = closed(homeVillage());
    const newcomer = structuredClone(s.people.find((p) => p.dwellingId !== s.manorId)!);
    const result: MarketResult = {
      key: 'market:h:99',
      sold: {},
      bought: { men: 1 },
      unsold: {},
      horses: [],
      newcomers: [{ good: 'men', people: [newcomer] }],
    };
    const people = s.people.length;
    applyMarketResult(s, D, result);
    expect(s.people.length).toBe(people + 1);
    expect(s.people.filter((p) => p.away?.kind === 'quarantine').length).toBe(1);
  });
});
