import { describe, expect, it } from 'vitest';
import { advanceVillage } from '../../core/simulate';
import type { VillageEvent } from '../../core/inbox';
import type { MarketOrder, VillageState } from '../../types';
import { applyMarketResult, departMarket } from '../market-trip';
import { marketResult } from '../market';
import {
  TURN_AT_MARKET,
  TURN_ERRAND,
  TURN_GONE,
  TURN_HOMEWARD,
  TURN_NOT_TRIP,
  turnHomeRefusal,
  turnMarketTripHome,
} from '../market-turn';
import { D, homeVillage, target } from './market-fixtures';

// Návrat výpravy na rozkaz – tlačítko Domů (trade.md – Jak je postavené, Návrat výpravy; Martin
// 6. 12. 2026: „U výpravy tvé vsi bude navíc tlačítko Domů.“ – „Ano“): výprava, která jde ven, se
// otočí a vrátí se stejnou cestou se vším, co nese – nic neprodá ani nekoupí.

const ORDER: MarketOrder = { give: { grain: 300 }, wants: { cows: 1 }, stayDays: 1 };

/** Vlkov poslal v den D výpravu do Lhoty – vyrazí D + 1, na trhu D + 7, doma D + 14. */
function sent(): { state: VillageState; id: number; key: string } {
  const out = departMarket(homeVillage(), D, ORDER, target);
  if (!out.ok) throw new Error(out.reason);
  const e = out.state.trade!.expeditions.at(-1)!;
  return { state: out.state, id: e.id, key: out.trip.key };
}

describe('turnMarketTripHome – výprava se otočí domů', () => {
  it('den návratu = den otočení + cesta zpět stejnou cestou; do odchozí schránky market-turn', () => {
    const { state, id, key } = sent();
    // hráč klikne v den D + 2 – otočí se ráno D + 3, šla 2 dny (D + 1, D + 2), doma D + 5
    const turned = turnMarketTripHome(state, D + 2, id);
    if (!turned.ok) throw new Error(turned.reason);
    expect(turned.returnDay).toBe(D + 5);
    const e = turned.state.trade!.expeditions.find((x) => x.id === id)!;
    expect(e.market).toMatchObject({ turnedDay: D + 3, returnDay: D + 5, arriveDay: D + 7 });
    expect(e.days).toBe(4);
    expect(e.cost).toBe(e.porters * 4);
    expect(turned.state.outbox!.at(-1)).toEqual({
      villageId: 'm',
      day: D + 3,
      ref: `${key}:turn`,
      body: { kind: 'market-turn', key, returnDay: D + 5 },
    });
    // vstupní stav se nemění
    expect(state.trade!.expeditions.find((x) => x.id === id)!.market!.turnedDay).toBeUndefined();
  });

  it('otočená v den odeslání se vrátí hned ráno dne odjezdu', () => {
    const { state, id } = sent();
    const turned = turnMarketTripHome(state, D, id);
    expect(turned).toMatchObject({ ok: true, returnDay: D + 1 });
  });

  it('odmítne výpravu na trhu, vracející se, neznámou a výpravu na žádost jiné vsi', () => {
    const { state, id } = sent();
    // ráno D + 7 je na trhu – v den D + 6 už se otočit nestihne
    expect(turnMarketTripHome(state, D + 6, id)).toEqual({ ok: false, reason: TURN_AT_MARKET });
    expect(turnMarketTripHome(state, D + 2, 999)).toEqual({ ok: false, reason: TURN_GONE });
    const turned = turnMarketTripHome(state, D + 2, id);
    if (!turned.ok) throw new Error(turned.reason);
    expect(turnMarketTripHome(turned.state, D + 3, id)).toEqual({
      ok: false,
      reason: TURN_HOMEWARD,
    });
    const e = state.trade!.expeditions.find((x) => x.id === id)!;
    expect(turnHomeRefusal({ ...e, by: 'smith' }, D + 2)).toBe(TURN_ERRAND);
    expect(turnHomeRefusal({ ...e, by: 'kin' }, D + 2)).toBe(TURN_ERRAND);
    expect(turnHomeRefusal({ ...e, by: 'villagers' }, D + 2)).toBeNull();
    expect(turnHomeRefusal({ ...e, by: 'steward' }, D + 2)).toBeNull();
    // zásilka (dávky pánovi) a výprava k dřívějšímu sousedovi tlačítko nemají
    const plain = structuredClone(e);
    delete plain.market;
    expect(turnHomeRefusal({ ...plain, kind: 'shipment' }, D + 2)).toBe(TURN_NOT_TRIP);
    expect(turnHomeRefusal({ ...plain, kind: undefined }, D + 2)).toBe(TURN_NOT_TRIP);
  });

  it('člunem zpět proti proudu – cesta zpět poměrem dní tam a zpět', () => {
    const { state, id } = sent();
    const e = state.trade!.expeditions.find((x) => x.id === id)!;
    // po proudu 3 dny, proti proudu 7: po 2 dnech plavby ⌈2 × 7 ÷ 3⌉ = 5 dní zpět
    e.market = { ...e.market!, boats: 1, travelDays: 3, backDays: 7, arriveDay: D + 4 };
    e.boats = [1];
    expect(turnMarketTripHome(state, D + 2, id)).toMatchObject({ ok: true, returnDay: D + 8 });
  });
});

describe('otočená výprava doma', () => {
  /** Ves po otočení a výsledek `turned` ve schránce na den návratu (jako ho zapíše pošta). */
  function turnedHome(): { state: VillageState; events: VillageEvent[] } {
    const { state, id } = sent();
    const turned = turnMarketTripHome(state, D + 2, id);
    if (!turned.ok) throw new Error(turned.reason);
    const arrival = state.outbox!.find((m) => m.body.kind === 'market-arrive')!;
    if (arrival.body.kind !== 'market-arrive') throw new Error('Chybí příjezd.');
    const result = marketResult(arrival.body.arrival, { turned: true });
    const s = structuredClone(turned.state);
    delete s.outbox;
    return {
      state: s,
      events: [
        {
          id: 'r',
          seq: 1,
          villageId: 'h',
          day: D + 5,
          body: { kind: 'market-result', result, from: 'h' },
        },
      ],
    };
  }

  it('v den návratu přinese vše, co nesla; nic neprodala, zakázky ani ceny nezapíše', () => {
    const { state, events } = turnedHome();
    const before = state.storesKg;
    const back = advanceVillage(state, D + 5, null, null, events);
    expect(back.trade!.expeditions.filter((e) => e.kind === 'market')).toEqual([]);
    expect(back.chronicle.find((e) => e.kind === 'market-returned')).toMatchObject({
      villageName: 'Lhota',
      sold: {},
      bought: {},
      unsold: { grain: 300 },
      turned: true,
    });
    expect(back.orders ?? []).toEqual([]);
    expect(back.news ?? []).toEqual([]);
    // obilí zpátky v sýpce (ves mezitím jedla – proti téže vsi bez výsledku)
    const without = advanceVillage(state, D + 5, null, null, []);
    expect(back.storesKg - without.storesKg).toBeCloseTo(300, 0);
    expect(without.storesKg).toBeLessThan(before + 1);
  });

  it('výsledek nezávisí na tom, po jakých kouscích se ves dopočítá', () => {
    const { state, events } = turnedHome();
    const whole = advanceVillage(state, D + 8, null, null, events);
    let pieces = state;
    for (let day = D + 1; day <= D + 8; day++) {
      pieces = advanceVillage(pieces, day, null, null, events);
    }
    expect(JSON.stringify(pieces)).toBe(JSON.stringify(whole));
  });

  it('applyMarketResult s turned – zakázky u hostitele nechá být (nic neodmítne)', () => {
    const { state, events } = turnedHome();
    const s = structuredClone(state);
    // výprava jela i pro keramiku, kterou má u Lhoty objednanou – zakázka zůstane otevřená
    s.trade!.expeditions.find((e) => e.kind === 'market')!.market!.wants = { pottery: 5 };
    s.orders = [
      { villageId: 'm', name: 'Lhota', good: 'pottery', amount: 5, day: D - 3, status: 'open' },
    ];
    const body = events[0]!.body;
    if (body.kind !== 'market-result') throw new Error('Chybí výsledek.');
    applyMarketResult(s, D + 5, body.result);
    expect(s.orders).toEqual([
      { villageId: 'm', name: 'Lhota', good: 'pottery', amount: 5, day: D - 3, status: 'open' },
    ]);
  });
});
