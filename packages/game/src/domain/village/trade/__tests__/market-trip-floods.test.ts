import { describe, expect, it } from 'vitest';
import type { RouteFord } from '../../../world/route-floods';
import { fordsClosedOn } from '../../disasters/ford-closure';
import { FLOOD } from '../../rules/rules-disasters';
import type { MarketOrder, MarketTarget, TradeGoods, VillageState } from '../../types';
import { checkMarketTrip, departMarket, type MarketTripCheck } from '../market-trip';
import { D, homeVillage, target } from './market-fixtures';

// Výprava na trh přes mapu s řekou za povodně (plán mostů, mýta a karavan – Úloha 18; Martin
// 4. 12. 2026 – „počká, až voda opadne, jinou cestu nehledá, přes most projde“: „Ano“).

/** Seed počasí mapy s povodní od D + 1 (voda stojí D + 1 … D + 3). */
const WEATHER = 122;
const FORD: RouteFord[] = [{ step: 1, weatherSeed: WEATHER }];

const order = (give: TradeGoods, stayDays = 1): MarketOrder => ({ give, wants: {}, stayDays });

const base: MarketTripCheck = {
  stock: { grain: 10_000 },
  homeCarts: [],
  oxenHome: 0,
  adults: 30,
  cells: 2,
  day: D,
};

/** Hostitel za mapou s řekou (2 mapy cesty). */
const across: MarketTarget = { ...target, cells: 2 };

describe('výprava na trh u zatopeného brodu', () => {
  it('seed počasí: voda stojí D + 1 … D + 3', () => {
    expect(fordsClosedOn(WEATHER, D)).toBe(false);
    expect(fordsClosedOn(WEATHER, D + 1)).toBe(true);
    expect(fordsClosedOn(WEATHER, D + FLOOD.standDays)).toBe(true);
    expect(fordsClosedOn(WEATHER, D + FLOOD.standDays + 1)).toBe(false);
  });

  it('přes mapu s povodní čeká tam a vrátí se později; zpět voda už opadla', () => {
    const dry = checkMarketTrip(order({ grain: 100 }), base);
    const wet = checkMarketTrip(order({ grain: 100 }), { ...base, fords: FORD });
    expect(dry).toMatchObject({ ok: true, travelDays: 1, arriveDay: D + 2, returnDay: D + 4 });
    expect(dry).not.toHaveProperty('backDays');
    expect(wet).toEqual({
      ...dry,
      travelDays: 1 + FLOOD.standDays,
      backDays: 1,
      arriveDay: D + 2 + FLOOD.standDays,
      returnDay: D + 4 + FLOOD.standDays,
    });
  });

  it('voda přijde, až je výprava na trhu – čeká cestou zpět', () => {
    // odjezd D − 2, na trhu D − 1 … D, domů od D + 1 – v den povodně
    const dry = checkMarketTrip(order({ grain: 100 }, 2), { ...base, day: D - 3 });
    const wet = checkMarketTrip(order({ grain: 100 }, 2), { ...base, day: D - 3, fords: FORD });
    expect(dry).toMatchObject({ ok: true, travelDays: 1, arriveDay: D - 1, returnDay: D + 2 });
    expect(wet).toEqual({
      ...dry,
      backDays: 1 + FLOOD.standDays,
      returnDay: D + 2 + FLOOD.standDays,
    });
  });

  it('bez brodu (most přes řeku – use-case brod nedá) a bez povodně beze změny', () => {
    const dry = checkMarketTrip(order({ grain: 100 }), base);
    expect(checkMarketTrip(order({ grain: 100 }), { ...base, fords: [] })).toEqual(dry);
    expect(
      checkMarketTrip(order({ grain: 100 }), {
        ...base,
        day: D + 10,
        fords: FORD,
      }),
    ).toEqual(checkMarketTrip(order({ grain: 100 }), { ...base, day: D + 10 }));
  });

  it('odeslaná výprava: hostitel ji čeká později a výsledek pošle za dny cesty zpět', () => {
    const plain = departMarket(homeVillage(), D, order({ grain: 100 }), across);
    const sent = departMarket(homeVillage(), D, order({ grain: 100 }), { ...across, fords: FORD });
    if (!plain.ok || !sent.ok) throw new Error('výprava neodjela');
    expect(sent.trip).toEqual({
      ...plain.trip,
      key: sent.trip.key,
      travelDays: 1 + FLOOD.standDays,
      backDays: 1,
      arriveDay: plain.trip.arriveDay + FLOOD.standDays,
      returnDay: plain.trip.returnDay + FLOOD.standDays,
    });
    const expedition = (
      s: VillageState,
    ): NonNullable<VillageState['trade']>['expeditions'][number] => s.trade!.expeditions.at(-1)!;
    expect(expedition(sent.state).days).toBe(expedition(plain.state).days + FLOOD.standDays);
    const arrival = sent.state.outbox!.at(-1)!;
    expect(arrival.day).toBe(plain.state.outbox!.at(-1)!.day + FLOOD.standDays);
    expect(arrival.body.kind === 'market-arrive' && arrival.body.arrival.travelDays).toBe(1);
  });
});
