import { describe, expect, it } from 'vitest';
import type { VillageEvent, VillageEventBody } from '../../core/inbox';
import { advanceVillage } from '../../core/simulate';
import { plagueHostDwelling } from '../../disasters/plague';
import { PLAGUE } from '../../rules';
import type { MerchantStop, VillageState } from '../../types';
import { marketStance } from '../market-stance';
import { nextMerchantVisit } from '../merchant-plan';
import { caravanMerchantsArrive } from '../merchants';
import { D, marketVillage } from './market-fixtures';

// Mor s karavanami ve vsi (plán nákaz 2026-12-04 – Rozhodnutí plánu 7 a 9, Úloha 6): zápis
// `merchants-arrive` s `plague` – karavana nese mor – nakazí tržním dnem domácnost, která kupce
// hostila; bez tržního dne (ves před převodem, klíč na trhu, zavřená ves) nic.

const STOP: MerchantStop = { key: '0,0,E', seed: 7, index: 0, length: 1 };
const DAY = nextMerchantVisit([STOP], D)!.day;
const KEY = 'caravan:601:3';

/** Ves u stezky s převodem na karavany ode dne `fromInbox` (null bez převodu), do dne před kupci. */
function host(fromInbox: number | null = DAY): VillageState {
  const s = marketVillage(0);
  s.lastDay = DAY - 1;
  s.storesKg = 0;
  s.storesKg = marketStance(s, DAY).wants.grain! + 1_000;
  s.merchantStops = [{ ...STOP }];
  if (fromInbox !== null) s.merchantsFromInbox = fromInbox;
  return s;
}

let seq = 0;
function event(day: number, body: VillageEventBody): VillageEvent {
  seq += 1;
  return { id: `e${seq}`, villageId: 'm', day, seq, body };
}

const arrive = (day: number, plague: boolean, key = KEY): VillageEvent =>
  event(day, { kind: 'merchants-arrive', key, foodDays: 3, ...(plague ? { plague: true } : {}) });

describe('kupci karavany s morem (caravanMerchantsArrive)', () => {
  it('tržní den nakazí jednu domácnost – hostitele ze seedu; kronika odkud mor přišel', () => {
    const s = host();
    const hostId = plagueHostDwelling(s, DAY)!;
    const events = caravanMerchantsArrive(s, DAY, KEY, 3, true);
    expect(events.map((e) => e.kind)).toEqual(['merchants-arrived', 'plague']);
    expect(events[1]).toEqual({ day: DAY, kind: 'plague', source: 'caravan' });
    expect(s.plague).toEqual({
      since: DAY,
      source: 'caravan',
      sick: { [hostId]: DAY + 1 + PLAGUE.sickDays },
      done: [],
      dead: 0,
    });
  });

  it('bez příznaku moru – tentýž stav jako dnes', () => {
    const a = host();
    const b = host();
    expect(caravanMerchantsArrive(a, DAY, KEY, 3, false)).toEqual(
      caravanMerchantsArrive(b, DAY, KEY, 3),
    );
    expect(a).toStrictEqual(b);
    expect(a).not.toHaveProperty('plague');
  });

  it('bez tržního dne nic: ves před převodem, klíč, který už na trhu stojí', () => {
    for (const s of [host(DAY + 1), host(null)]) {
      const before = structuredClone(s);
      expect(caravanMerchantsArrive(s, DAY, KEY, 3, true)).toEqual([]);
      expect(s).toStrictEqual(before);
    }
    const s = host();
    caravanMerchantsArrive(s, DAY, KEY, 3);
    expect(caravanMerchantsArrive(s, DAY, KEY, 3, true)).toEqual([]);
    expect(s).not.toHaveProperty('plague');
  });

  it('zavřená ves mor nechytí – kupci bez tržního dne projedou (Úloha 8)', () => {
    const s = host();
    s.closed = { since: DAY - 3, by: 'lord', patrol: true };
    const before = structuredClone(s);
    expect(caravanMerchantsArrive(s, DAY, KEY, 3, true)).toEqual([]);
    expect(s).toStrictEqual(before);
  });

  it('dopočet: hostitelé zítra onemocní; po kouscích = vcelku; bez příznaku bez moru', () => {
    const inbox = [arrive(DAY + 1, true)];
    const whole = advanceVillage(host(), DAY + 4, null, null, inbox);
    let pieces = host();
    for (const to of [DAY + 1, DAY + 2, DAY + 4]) {
      pieces = advanceVillage(pieces, to, null, null, inbox);
    }
    expect(pieces).toStrictEqual(whole);
    expect(whole.plague?.source).toBe('caravan');
    expect(whole.chronicle.some((e) => e.kind === 'plague' && e.source === 'caravan')).toBe(true);
    expect(whole.people.some((p) => p.plagueUntil !== undefined)).toBe(true);
    const plain = advanceVillage(host(), DAY + 4, null, null, [arrive(DAY + 1, false)]);
    expect(plain).not.toHaveProperty('plague');
    expect(plain.people.every((p) => p.plagueUntil === undefined)).toBe(true);
  });
});
