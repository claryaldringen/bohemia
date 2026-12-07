import { describe, expect, it } from 'vitest';
import type { RiverPath } from '../../../world/skeleton/river-path';
import { boatsAway } from '../../crafts/boats';
import { BOATS } from '../../rules';
import type { MarketOrder, MarketTarget, TradeGoods, VillageState } from '../../types';
import {
  boatCrew,
  boatTravelDays,
  checkMarketTrip,
  departMarket,
  marketTargetStages,
  marketTransport,
  marketTripsDay,
  tradeHomeBoats,
  type MarketTripCheck,
} from '../market-trip';
import { nearbyTarget } from '../nearby';
import { boatLegDays } from '../travel-stages';
import { D, homeVillage, target, typicalStages } from './market-fixtures';

// Výprava na trh člunem (boats.md – Vozí všechno, co vůz; plán Monoxyly a molo – Úloha 10a,
// Rozhodnutí plánu, body 4 a 6): jen s čluny doma, molem a cílem na řece; celá výprava člunem,
// jen když ušetří práci a nevrátí se později než po zemi – jinak beze změny.

const down = (cells: number): RiverPath => ({ direction: 'down', cells });
const up = (cells: number): RiverPath => ({ direction: 'up', cells });
const order = (give: TradeGoods, wants: TradeGoods = {}, stayDays = 1): MarketOrder => ({
  give,
  wants,
  stayDays,
});

/** Vstup kontroly: bez vozů, 30 volných dospělých, 2 čluny doma u mola. */
const base: MarketTripCheck = {
  stock: { grain: 10_000, cows: 3 },
  homeCarts: [],
  oxenHome: 0,
  adults: 30,
  stages: typicalStages(1),
  day: D,
  homeBoats: 2,
  hasPier: true,
};

/** Vlkov (H) s hotovým molem a `boats` čluny. */
function pierVillage(boats = 2): VillageState {
  const s = homeVillage();
  s.piers = [{ id: 1, position: { x: 10, z: 10, rotation: 0 }, builtDay: D - 100 }];
  s.boats = Array.from({ length: boats }, (_, i) => ({ id: i + 1, builtDay: D - 50 }));
  return s;
}

describe('dny cesty člunem (Rozhodnutí plánu, bod 6; plán 2026-12-05-travel-tempo – Návrh Clauda 4)', () => {
  it('člun drží poměr k chůzi tempem výprav: po proudu rychleji, proti proudu pomaleji', () => {
    // mapa řeky = typický přejezd 5,167 dne chůze tempem nosičů 0,8 m/s: po proudu ÷ 1,7 → 3 dny,
    // proti ÷ 0,6 → 7 dní
    expect(boatTravelDays(down(1))).toEqual({ there: 3, back: 7 });
    expect(boatTravelDays(up(1))).toEqual({ there: 7, back: 3 });
    expect(boatTravelDays(down(3))).toEqual({
      there: boatLegDays(3, BOATS.downMps),
      back: boatLegDays(3, BOATS.upMps),
    });
    expect(boatTravelDays(up(3))).toEqual({
      there: boatLegDays(3, BOATS.upMps),
      back: boatLegDays(3, BOATS.downMps),
    });
  });

  it('člunem po proudu dřív než po zemi – poměr k chůzi', () => {
    const stages = marketTargetStages(homeVillage(), { cells: 2 });
    expect(
      marketTransport({ grain: 600 }, {}, [], {
        stages,
        departDay: 200,
        stayDays: 1,
        boats: 2,
        river: { direction: 'down', cells: 2 },
        adults: 9,
      }),
    ).toMatchObject({
      boats: 2,
      travelDays: boatLegDays(2, BOATS.downMps),
      backDays: boatLegDays(2, BOATS.upMps),
    });
  });
});

describe('posádka člunů – výprava celá člunem', () => {
  it('náklad po BOATS.loadKg na člun, jeden člověk na člun, aspoň jeden', () => {
    expect(BOATS.loadKg).toBe(400);
    expect(boatCrew({ grain: 600 }, { tools: 5 }, 2)).toEqual({ porters: 2, boats: 2 });
    expect(boatCrew({}, {}, 2)).toEqual({ porters: 1, boats: 1 });
    // klády po kg: 3 × 100 kg + 100 kg obilí = 1 člun
    expect(boatCrew({ grain: 100, logs: 3 }, {}, 1)).toEqual({ porters: 1, boats: 1 });
  });

  it('nevejde se do člunů doma, nebo veze dobytek, koně, lidi či vozy – po zemi', () => {
    expect(boatCrew({ grain: 900 }, {}, 2)).toBeNull();
    expect(boatCrew({ grain: 100, cows: 1 }, {}, 2)).toBeNull();
    expect(boatCrew({}, { twoWheelCarts: 1 }, 2)).toBeNull();
    expect(boatCrew({ men: 1 }, {}, 2)).toBeNull();
  });
});

describe('výprava na trh člunem – kontrola (Rozhodnutí plánu, bod 4)', () => {
  it('3 mapy po proudu: člunem méně lidí a dnů tam, domů nejpozději jako pěšky', () => {
    const stages = typicalStages(3);
    const land = checkMarketTrip(order({ grain: 600 }), { ...base, stages });
    expect(land).toMatchObject({ ok: true, porters: 24, carts: 0, travelDays: 16 });
    const boat = checkMarketTrip(order({ grain: 600 }), { ...base, stages, river: down(3) });
    expect(boat).toEqual({
      ok: true,
      porters: 2,
      carts: 0,
      oxen: 0,
      boats: 2,
      travelDays: 8,
      backDays: 21,
      departDay: D + 1,
      arriveDay: D + 9,
      returnDay: D + 31,
      homeMilli: stages[0],
    });
    expect(land.ok && boat.ok && boat.returnDay).toBeLessThanOrEqual(
      (land.ok && land.returnDay) || 0,
    );
  });

  it('soused proti proudu, kde by se člun vrátil později – po zemi (Review Focus 6)', () => {
    // vylepšená stezka doma: pěšky 4 dny tam a 4 zpět; člunem proti proudu 7 dní tam a 3 zpět
    expect(boatTravelDays(up(1))).toEqual({ there: 7, back: 3 });
    const input = { ...base, stages: [1000, 2582] };
    expect(checkMarketTrip(order({ grain: 600 }), input)).toMatchObject({ travelDays: 4 });
    expect(checkMarketTrip(order({ grain: 600 }), { ...input, river: up(1) })).toEqual(
      checkMarketTrip(order({ grain: 600 }), input),
    );
  });

  it('bez mola, bez člunů, bez řeky nebo s dobytkem – výsledek beze změny', () => {
    const plain: MarketTripCheck = { ...base };
    delete plain.homeBoats;
    delete plain.hasPier;
    const expected = checkMarketTrip(order({ grain: 600 }), plain);
    expect(expected).toMatchObject({ ok: true, porters: 24 });
    const variants: MarketTripCheck[] = [
      { ...base, river: down(1), hasPier: false },
      { ...base, river: down(1), homeBoats: 0 },
      { ...base },
    ];
    for (const input of variants) {
      expect(checkMarketTrip(order({ grain: 600 }), input)).toEqual(expected);
    }
    expect(checkMarketTrip(order({ grain: 600, cows: 1 }), { ...base, river: down(1) })).toEqual(
      checkMarketTrip(order({ grain: 600, cows: 1 }), plain),
    );
  });

  it('shoda práce člun = vůz – jede vůz (při shodě po zemi)', () => {
    // čtyřkolák 800 kg se 2 lidmi = 2 čluny po 400 kg s 2 lidmi; po zemi 5 dní tam i zpět, člunem
    // 3 tam a 7 zpět – dny stejné
    const input: MarketTripCheck = {
      ...base,
      stages: [2000, 2582],
      homeCarts: ['four-wheel'],
      oxenHome: 2,
      river: down(1),
    };
    expect(checkMarketTrip(order({ grain: 600 }), input)).toMatchObject({
      ok: true,
      porters: 2,
      carts: 1,
    });
    expect(checkMarketTrip(order({ grain: 600 }), input)).not.toHaveProperty('boats');
    // menší náklad: jeden člun s jedním člověkem ušetří proti vozu se dvěma
    expect(checkMarketTrip(order({ grain: 300 }), input)).toMatchObject({
      porters: 1,
      carts: 0,
      boats: 1,
    });
  });

  it('posádka člunů nejvýš volní dospělí – jinak po zemi (i odmítnutí jako dosud)', () => {
    const input = { ...base, river: down(1), adults: 1 };
    expect(checkMarketTrip(order({ grain: 600 }), input)).toEqual(
      checkMarketTrip(order({ grain: 600 }), { ...input, homeBoats: 0 }),
    );
    // po zemi by nesli 24 nosiči – jeden člun s jedním člověkem výpravu umožní
    expect(checkMarketTrip(order({ grain: 300 }), input)).toMatchObject({ ok: true, boats: 1 });
  });

  it('volba dopravy bez člunů je marketCrew s dny travelLegDays', () => {
    expect(
      marketTransport({ grain: 600 }, {}, ['four-wheel'], {
        stages: typicalStages(3),
        departDay: 200,
        stayDays: 1,
        boats: 0,
        river: down(3),
        adults: 12,
      }),
    ).toEqual({ porters: 2, carts: 1, boats: 0, travelDays: 16, backDays: 16 });
  });
});

describe('výprava na trh člunem – odjezd a návrat', () => {
  const riverTarget: MarketTarget = { ...target, cells: 3, river: down(3) };

  it('čluny jedou s výpravou (TradeExpedition.boats), domů jinak dlouho než tam', () => {
    const s = pierVillage();
    s.carts = [];
    const sent = departMarket(s, D, order({ grain: 600 }), riverTarget);
    if (!sent.ok) throw new Error(sent.reason);
    const e = sent.state.trade!.expeditions.at(-1)!;
    expect(e).toMatchObject({ porters: 2, boats: [1, 2], days: 8 + 1 + 21, cost: 2 * 30 });
    expect(e.carts).toBeUndefined();
    expect(sent.trip).toMatchObject({
      travelDays: 8,
      backDays: 21,
      boats: 2,
      arriveDay: D + 9,
      returnDay: D + 31,
    });
    const mail = sent.state.outbox!.at(-1)!;
    expect(mail).toMatchObject({
      day: D + 9,
      body: { kind: 'market-arrive', arrival: { travelDays: 21, stayDays: 1 } },
    });
    // čluny jsou pryč (výprava vyráží zítra – dnešní práce je ještě má)
    expect(tradeHomeBoats(sent.state)).toEqual([]);
    expect([...boatsAway(sent.state, D)]).toEqual([]);
    expect([...boatsAway(sent.state, D + 1)]).toEqual([1, 2]);
    // v den návratu jsou doma
    const back = structuredClone(sent.state);
    marketTripsDay(back, D + 30);
    expect(back.trade!.expeditions.at(-1)!.boats).toEqual([1, 2]);
    marketTripsDay(back, D + 31);
    expect(back.trade!.expeditions.at(-1)!.boats).toBeUndefined();
    expect(tradeHomeBoats(back)).toEqual([1, 2]);
  });

  it('bez hotového mola čluny stojí – výprava po zemi beze změny', () => {
    const noPier = pierVillage();
    noPier.piers = [{ ...noPier.piers![0]!, disusedDay: D - 1 }];
    const plain = homeVillage();
    const a = departMarket(noPier, D, order({ grain: 300 }), riverTarget);
    const b = departMarket(plain, D, order({ grain: 300 }), riverTarget);
    if (!a.ok || !b.ok) throw new Error('výprava neodjela');
    expect(a.trip).toEqual(b.trip);
    expect(a.state.trade).toEqual(b.state.trade);
    expect(tradeHomeBoats(noPier)).toEqual([]);
  });

  it('cíl z okolí nese řeku (nearbyTarget) – vesničané i správce plují tam, kam vede', () => {
    const s = pierVillage();
    s.nearby = {
      day: D - 5,
      self: { villageId: 'h', name: 'Vlkov' },
      villages: [{ villageId: 'm', name: 'Lhota', cells: 1, firstStep: 'E', river: down(1) }],
    };
    expect(nearbyTarget(s, 'm')).toEqual({ ...target, river: down(1) });
    delete s.nearby.villages[0]!.river;
    expect(nearbyTarget(s, 'm')).toEqual(target);
  });
});
