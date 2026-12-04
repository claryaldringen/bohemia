import { describe, expect, it } from 'vitest';
import { dayIndexOf, dateOfDayIndex } from '../../../calendar';
import type { VillageEvent, VillageEventBody } from '../../core/inbox';
import { withMerchantCaravans } from '../../core/migrations';
import { advanceVillage } from '../../core/simulate';
import { CARAVANS, FOOD_NEED_KG_PER_YEAR, MERCHANTS } from '../../rules';
import type { MarketVisitor, MerchantStop, VillageState } from '../../types';
import { marketStance } from '../market-stance';
import { nextMerchantVisit } from '../merchant-plan';
import {
  caravanFoodWants,
  caravanMerchantsArrive,
  caravanTurned,
  merchantsArrive,
  nextScheduledMerchants,
  tollPaid,
} from '../merchants';
import { villageReport } from '../village-report';
import { D, marketVillage } from './market-fixtures';

// Kupci jen z dálkových karavan, mýto a jídlo karavany (plán mostů – Úloha 6, Rozhodnutí plánu 5, 8,
// 11 a 23; Martin 4. 12. 2026: „budou se zastavovat v každé vsi na trase“): od dne převodu
// `merchantsFromInbox` přijede kupec jen se zápisem schránky `merchants-arrive`, dny před ním podle
// jízdního řádu; zaplacené mýto přidá vsi mince.

const STOP: MerchantStop = { key: '0,0,E', seed: 7, index: 0, length: 1 };
const VISIT = nextMerchantVisit([STOP], D)!;
const DAY = VISIT.day;
const KEY = 'caravan:601:3';

/** Lhota u stezky dopočítaná do dne před příjezdem kupců – obilí `spareKg` nad pojistkou. */
function host(spareKg = 0, fromInbox?: number): VillageState {
  const s = marketVillage(0);
  s.lastDay = DAY - 1;
  s.livestock!.herds.cow = 3;
  s.storesKg = 0;
  s.storesKg = marketStance(s, DAY).wants.grain! + spareKg;
  s.merchantStops = [{ ...STOP }];
  if (fromInbox !== undefined) s.merchantsFromInbox = fromInbox;
  return s;
}

let seq = 0;
/** Zápis schránky vsi v den `day`. */
function event(day: number, body: VillageEventBody): VillageEvent {
  seq += 1;
  return { id: `e${seq}`, villageId: 'm', day, seq, body };
}

const arrive = (day: number, key = KEY, foodDays = 3): VillageEvent =>
  event(day, { kind: 'merchants-arrive', key, foodDays });

const merchantsOf = (s: VillageState): MarketVisitor[] =>
  (s.market?.visitors ?? []).filter((v) => v.merchant);

/** Klíče kupců, kteří přijeli (paměť příjezdů nemá klíč – podle dne). */
const arrivalDays = (s: VillageState): number[] =>
  (s.market?.arrivals ?? []).filter((a) => a.merchants).map((a) => a.day);

describe('jídlo karavany (caravanFoodWants)', () => {
  it('obilí lidí karavany na dny cesty – seno trh nezná', () => {
    const perDay = (CARAVANS.people * FOOD_NEED_KG_PER_YEAR.adult) / 365;
    expect(caravanFoodWants(1)).toEqual({ grain: perDay });
    expect(caravanFoodWants(4).grain).toBeCloseTo(4 * perDay, 9);
    expect(caravanFoodWants(0)).toEqual({});
  });
});

describe('kupci jen z karavan (merchantsFromInbox)', () => {
  it('po převodu jízdní řád nic nepřiveze – kupec jen se zápisem schránky, s jídlem na cestu', () => {
    const s = host(0, DAY);
    const before = structuredClone(s);
    expect(merchantsArrive(s, DAY)).toEqual([]);
    expect(s).toStrictEqual(before);
    expect(caravanMerchantsArrive(s, DAY, KEY, 3)).toStrictEqual([
      {
        day: DAY,
        kind: 'merchants-arrived',
        sells: { ...MERCHANTS.goods },
        buys: { ...MERCHANTS.wants, ...caravanFoodWants(3) },
      },
    ]);
    const [merchant, ...others] = merchantsOf(s);
    expect(others).toEqual([]);
    expect(merchant).toMatchObject({
      key: KEY,
      arrivedDay: DAY,
      lastDay: DAY,
      foodDays: 3,
      wants: { ...MERCHANTS.wants, ...caravanFoodWants(3) },
      goods: { ...MERCHANTS.goods },
    });
    // zpráva o vsi: kupci karavany shánějí jídlo (panel trhu ukáže ikonu)
    expect(s.market?.arrivals.at(-1)).toMatchObject({ merchants: true, buysFood: true });
    // týž klíč podruhé ne
    expect(caravanMerchantsArrive(s, DAY, KEY, 3)).toEqual([]);
    expect(merchantsOf(s)).toHaveLength(1);
  });

  it('před dnem převodu jízdní řád a zápis schránky se přeskočí; ves bez převodu taky', () => {
    for (const s of [host(0, DAY + 1), host()]) {
      const before = structuredClone(s);
      expect(caravanMerchantsArrive(s, DAY, KEY, 3)).toEqual([]);
      expect(s).toStrictEqual(before);
      expect(merchantsArrive(s, DAY)).toHaveLength(1);
      expect(merchantsOf(s).map((m) => m.key)).toEqual([VISIT.key]);
    }
  });

  it('dopočet: kupec karavany koupí obilí na cestu z měšce bez dna – po celých mincích', () => {
    // 30 dní cesty = 118 kg obilí – za minci (90 kg) koupí jednu minci obilí, mince vznikne
    const s = host(1_000, DAY);
    const stores = s.storesKg;
    const next = advanceVillage(s, DAY, null, null, [arrive(DAY, KEY, 30)]);
    expect(arrivalDays(next)).toEqual([DAY]);
    const held = next.chronicle.find((e) => e.kind === 'market-held');
    expect(held).toEqual({
      day: DAY,
      kind: 'market-held',
      sold: { grain: caravanFoodWants(30).grain },
      bought: { coins: 2 },
    });
    // mince vznikly z měšce bez dna, obilí ubylo o prodané a o snědené dne
    expect(next.coins).toBe(2);
    expect(stores - next.storesKg).toBeGreaterThan(caravanFoodWants(30).grain!);
    // krátká cesta (3 dny = 12 kg obilí) je pod minci – kupec nekoupí nic, jí ze zásob z domova
    const short = advanceVillage(host(1_000, DAY), DAY, null, null, [arrive(DAY, KEY, 3)]);
    expect(arrivalDays(short)).toEqual([DAY]);
    expect(short.chronicle.some((e) => e.kind === 'market-held')).toBe(false);
    expect(short).not.toHaveProperty('coins');
  });

  it('bez převodu přijede kupec z jízdního řádu a zápis schránky nic nepřidá – jako dnes', () => {
    const plain = advanceVillage(host(1_000), DAY, null, null);
    const withEvent = advanceVillage(host(1_000), DAY, null, null, [arrive(DAY)]);
    expect(withEvent).toStrictEqual(plain);
    expect(arrivalDays(plain)).toEqual([DAY]);
  });

  it('zpráva o vsi a den příštích kupců: po převodu ho ves nezná, před ním jen příjezd před převodem', () => {
    expect(nextScheduledMerchants(host(), DAY - 5)).toBe(DAY);
    expect(nextScheduledMerchants(host(0, DAY + 1), DAY - 5)).toBe(DAY);
    expect(nextScheduledMerchants(host(0, DAY), DAY - 5)).toBeNull();
    expect(nextScheduledMerchants(host(0, DAY - 10), DAY - 5)).toBeNull();
    expect(villageReport(host(0, DAY), DAY - 5)).not.toHaveProperty('merchants');
    expect(villageReport(host(), DAY - 5).merchants).toBe(DAY);
  });

  it('dopočet po kouscích přes příjezd a mýto = vcelku', () => {
    const inbox = [
      arrive(DAY + 2, 'caravan:601:1', 2),
      event(DAY + 3, { kind: 'toll-paid', key: 'caravan:601:1', coins: 4 }),
      arrive(DAY + 5, 'caravan:601:2', 1),
      event(DAY + 6, { kind: 'caravan-turned', key: 'caravan:601:4', coins: 4 }),
    ];
    const whole = advanceVillage(host(1_000, DAY), DAY + 8, null, null, inbox);
    let pieces = host(1_000, DAY);
    for (const to of [DAY + 2, DAY + 4, DAY + 8])
      pieces = advanceVillage(pieces, to, null, null, inbox);
    expect(pieces).toStrictEqual(whole);
    expect(arrivalDays(whole)).toEqual([DAY + 2, DAY + 5]);
    expect(whole.toll).toEqual({ year: dateOfDayIndex(DAY).year, coins: 4, paid: 1, turned: 1 });
  });
});

describe('mýto (tollPaid, caravanTurned)', () => {
  it('zaplacené mýto přidá vsi mince a mýtu roku; kronika jen první v roce, nový rok od nuly', () => {
    const s = host();
    s.coins = 5;
    expect(tollPaid(s, DAY, 3)).toEqual([{ day: DAY, kind: 'toll-paid', coins: 3 }]);
    expect(tollPaid(s, DAY + 1, 4)).toEqual([]);
    expect(caravanTurned(s, DAY + 2, 9)).toEqual([
      { day: DAY + 2, kind: 'caravan-turned', coins: 9 },
    ]);
    expect(caravanTurned(s, DAY + 3, 9)).toEqual([]);
    const { year } = dateOfDayIndex(DAY);
    expect(s.coins).toBe(12);
    expect(s.toll).toEqual({ year, coins: 7, paid: 2, turned: 2 });
    const nextYear = dayIndexOf({ year: year + 1, month: 1, day: 1 });
    expect(tollPaid(s, nextYear, 2)).toEqual([{ day: nextYear, kind: 'toll-paid', coins: 2 }]);
    expect(s.toll).toEqual({ year: year + 1, coins: 2, paid: 1, turned: 0 });
    expect(s.coins).toBe(14);
  });

  it('mýto nula: karavana projela zdarma – mince nevzniknou, počet ano', () => {
    const s = host();
    tollPaid(s, DAY, 0);
    expect(s).not.toHaveProperty('coins');
    expect(s.toll).toEqual({ year: dateOfDayIndex(DAY).year, coins: 0, paid: 1, turned: 0 });
  });
});

describe('převod načtení merchant-caravans (withMerchantCaravans)', () => {
  it('den převodu = max(lastDay + 1, den prvního kroku světa); jednou, idempotentně', () => {
    const behind = withMerchantCaravans(host(), DAY + 30);
    expect(behind.merchantsFromInbox).toBe(DAY + 30);
    expect(withMerchantCaravans(behind, DAY + 60)).toBe(behind);
    expect(withMerchantCaravans(host(), DAY - 30).merchantsFromInbox).toBe(DAY);
  });

  it('svět karavan neznámý, ves bez zastávek nebo se zastávkami nezjištěnými – týž stav', () => {
    const dry = host();
    dry.merchantStops = [];
    const unknown = host();
    delete unknown.merchantStops;
    for (const [s, start] of [
      [host(), null],
      [dry, DAY],
      [unknown, DAY],
    ] as const) {
      expect(withMerchantCaravans(s, start)).toBe(s);
    }
  });
});
