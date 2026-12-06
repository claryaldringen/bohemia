import { describe, expect, it } from 'vitest';
import type { RouteFord } from '../../../world/route-floods';
import { fordsClosedOn } from '../../disasters/ford-closure';
import { FLOOD } from '../../rules/rules-disasters';
import type { MarketOrder, MarketTarget, TradeGoods, VillageState } from '../../types';
import { checkMarketTrip, departMarket, type MarketTripCheck } from '../market-trip';
import { D, homeVillage, target, typicalStages, withoutLegs } from './market-fixtures';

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
  stages: typicalStages(2),
  day: D,
};

/** Hostitel za mapou s řekou (2 mapy cesty). */
const across: MarketTarget = { ...target, cells: 2 };

// Cesta přes 2 typické mapy (travel.md – Pravidla 1): 2,584 + 5,167 + 2,584 dne → 11 dní; mapou
// s brodem (routeMaps 1) jde výprava 5. den cesty (polovina domovské mapy a polovina mezimapy).

describe('výprava na trh u zatopeného brodu', () => {
  it('seed počasí: voda stojí D + 1 … D + 3', () => {
    expect(fordsClosedOn(WEATHER, D)).toBe(false);
    expect(fordsClosedOn(WEATHER, D + 1)).toBe(true);
    expect(fordsClosedOn(WEATHER, D + FLOOD.standDays)).toBe(true);
    expect(fordsClosedOn(WEATHER, D + FLOOD.standDays + 1)).toBe(false);
  });

  it('přes mapu s povodní čeká tam a vrátí se později; zpět voda už opadla', () => {
    // odjezd D − 4, mapou s brodem D + 1 – v den povodně
    const input = { ...base, day: D - 5 };
    const dry = checkMarketTrip(order({ grain: 100 }), input);
    const wet = checkMarketTrip(order({ grain: 100 }), { ...input, fords: FORD });
    expect(dry).toMatchObject({ ok: true, travelDays: 11, arriveDay: D + 7, returnDay: D + 19 });
    expect(dry).not.toHaveProperty('backDays');
    expect(wet).toMatchObject({
      ok: true,
      travelDays: 11 + FLOOD.standDays,
      backDays: 11,
      arriveDay: D + 7 + FLOOD.standDays,
      returnDay: D + 19 + FLOOD.standDays,
    });
    // čeká na kraji mapy s brodem, než na ni vstoupí
    expect(wet.ok && wet.legs?.there.waitDays).toEqual([0, FLOOD.standDays, 0]);
    expect(wet.ok && wet.legs?.back).toEqual({ stages: [...typicalStages(2)].reverse() });
  });

  it('voda přijde, až je výprava na trhu – čeká cestou zpět', () => {
    // odjezd D − 17, na trhu D − 6 … D − 5, domů od D − 4 – mapou s brodem D + 1, v den povodně
    const input = { ...base, day: D - 18 };
    const dry = checkMarketTrip(order({ grain: 100 }, 2), input);
    const wet = checkMarketTrip(order({ grain: 100 }, 2), { ...input, fords: FORD });
    expect(dry).toMatchObject({ ok: true, travelDays: 11, arriveDay: D - 6, returnDay: D + 7 });
    expect(wet).toMatchObject({
      ok: true,
      travelDays: 11,
      backDays: 11 + FLOOD.standDays,
      arriveDay: D - 6,
      returnDay: D + 7 + FLOOD.standDays,
    });
    // zpět je mapa s brodem úsek 1 pozpátku (routeMaps 1 → úsek 3 − 1 − 1)
    expect(wet.ok && wet.legs?.back.waitDays).toEqual([0, FLOOD.standDays, 0]);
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
    const day = D - 5;
    const plain = departMarket(homeVillage(), day, order({ grain: 100 }), across);
    const sent = departMarket(homeVillage(), day, order({ grain: 100 }), {
      ...across,
      fords: FORD,
    });
    if (!plain.ok || !sent.ok) throw new Error('výprava neodjela');
    expect(sent.trip).toEqual({
      ...plain.trip,
      key: sent.trip.key,
      travelDays: plain.trip.travelDays + FLOOD.standDays,
      backDays: plain.trip.travelDays,
      arriveDay: plain.trip.arriveDay + FLOOD.standDays,
      returnDay: plain.trip.returnDay + FLOOD.standDays,
    });
    const expedition = (
      s: VillageState,
    ): NonNullable<VillageState['trade']>['expeditions'][number] => s.trade!.expeditions.at(-1)!;
    expect(expedition(sent.state).days).toBe(expedition(plain.state).days + FLOOD.standDays);
    const arrival = withoutLegs(sent.state.outbox).at(-1)!;
    expect(arrival.day).toBe(withoutLegs(plain.state.outbox).at(-1)!.day + FLOOD.standDays);
    expect(arrival.body.kind === 'market-arrive' && arrival.body.arrival.travelDays).toBe(
      plain.trip.travelDays,
    );
  });
});
