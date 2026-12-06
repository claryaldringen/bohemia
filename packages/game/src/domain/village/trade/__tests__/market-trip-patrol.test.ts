import { describe, expect, it } from 'vitest';
import {
  PATROL_BLOCKED_REASON,
  PATROL_TOLL_REASON,
  type RoutePatrol,
  type RoutePatrols,
} from '../../../war/patrol-route';
import { travelLegDays } from '../../../world/travel-tempo';
import type { MarketOrder, MarketTarget, TradeGoods, VillageState } from '../../types';
import { checkMarketTrip, departMarket, type MarketTripCheck } from '../market-trip';
import { D, homeVillage, target, typicalStages } from './market-fixtures';

// Výprava na trh u hlídek na cestě (docs/design/patrols.md – Rozhodnutí plánu 7; plán
// 2026-12-05-patrols – Úloha 10): rozhoduje při odeslání pro cestu tam i zpět – vlastní hlídka bez
// průchodu ji nepustí, mýto zaplatí ves při odjezdu, mezimapu s drahou hlídkou objede.

const order = (give: TradeGoods = { grain: 100 }): MarketOrder => ({
  give,
  wants: {},
  stayDays: 1,
});

const base: MarketTripCheck = {
  stock: { grain: 10_000 },
  homeCarts: [],
  oxenHome: 0,
  adults: 30,
  stages: typicalStages(2),
  day: D,
  coins: 10,
};

const fee = (
  key: string,
  villageId: string,
  leg: 'there' | 'back',
  mapIndex: number,
  coins: number,
): RoutePatrol => ({ key, villageId, leg, mapIndex, verdict: { kind: 'fee', coins } });

/** Vlkov s deseti mincemi. */
function home(): VillageState {
  const s = homeVillage();
  s.coins = 10;
  return s;
}

/** Hostitel Lhota na sousední mapě s hlídkami `met` na cestě. */
const withPatrols = (met: RoutePatrol[], cells = 1): MarketTarget => ({
  ...target,
  cells,
  patrols: { lastMap: cells, met },
});

describe('výprava na trh u hlídek', () => {
  it('vlastní hlídka s ownPass false výpravu nepustí', () => {
    const patrols: RoutePatrols = {
      lastMap: 2,
      met: [
        { key: 'j:1', villageId: 'h', leg: 'there', mapIndex: 0, verdict: { kind: 'blocked' } },
      ],
    };
    expect(checkMarketTrip(order(), { ...base, patrols })).toEqual({
      ok: false,
      reason: PATROL_BLOCKED_REASON,
    });
    const sent = departMarket(home(), D, order(), { ...target, patrols });
    expect(sent).toEqual({ ok: false, reason: PATROL_BLOCKED_REASON });
  });

  it('cizí hlídka na cílové mapě – zaplatí při odjezdu', () => {
    const plain = departMarket(home(), D, order(), target);
    const sent = departMarket(
      home(),
      D,
      order(),
      withPatrols([fee('m:1', 'm', 'there', 1, 3), fee('m:1', 'm', 'back', 1, 3)]),
    );
    if (!plain.ok || !sent.ok) throw new Error('výprava neodjela');
    expect(sent.trip).toEqual(plain.trip);
    expect(sent.state.coins).toBe(4);
    const toll = sent.state.outbox!.find((m) => m.body.kind === 'toll-paid');
    expect(toll).toEqual({
      villageId: 'm',
      day: D + 1,
      ref: `toll:${sent.trip.key}:m:1`,
      body: { kind: 'toll-paid', key: sent.trip.key, coins: 6 },
    });
    // příjezd k hostiteli beze změny
    expect(sent.state.outbox!.filter((m) => m.body.kind !== 'toll-paid')).toEqual(
      plain.state.outbox,
    );
    expect(
      checkMarketTrip(order(), {
        ...base,
        stages: typicalStages(1),
        patrols: withPatrols([fee('m:1', 'm', 'there', 1, 3)]).patrols,
      }),
    ).toMatchObject({
      ok: true,
      tollCoins: 3,
      tollPaid: [{ villageId: 'm', key: 'm:1', coins: 3 }],
    });
  });

  it('drahá hlídka na mezimapě – objede (+ přejezd mapy)', () => {
    const plain = checkMarketTrip(order(), base);
    const there = checkMarketTrip(order(), {
      ...base,
      patrols: { lastMap: 2, met: [fee('x:1', 'x', 'there', 1, 1)] },
    });
    if (!plain.ok) throw new Error('výprava měla jet');
    const stages = typicalStages(2);
    const back = [...stages].reverse();
    // objížďka mezimapy = + TRAVEL_MAP_MILLI_DAYS: 10,335 + 5,167 dne → 16 dní místo 11
    const extra = travelLegDays({ stages, detours: [1] }) - plain.travelDays;
    expect(extra).toBe(5);
    expect(there).toEqual({
      ...plain,
      travelDays: plain.travelDays + extra,
      backDays: plain.travelDays,
      arriveDay: plain.arriveDay + extra,
      returnDay: plain.returnDay + extra,
      legs: { there: { stages, detours: [1] }, back: { stages: back } },
    });
    const both = checkMarketTrip(order(), {
      ...base,
      patrols: { lastMap: 2, met: [fee('x:1', 'x', 'there', 1, 1), fee('x:1', 'x', 'back', 1, 1)] },
    });
    expect(both).toEqual({
      ...plain,
      travelDays: plain.travelDays + extra,
      arriveDay: plain.arriveDay + extra,
      returnDay: plain.returnDay + 2 * extra,
      legs: { there: { stages, detours: [1] }, back: { stages: back, detours: [1] } },
    });
    // ves platí nic, jen den cesty navíc
    const sent = departMarket(home(), D, order(), withPatrols([fee('x:1', 'x', 'there', 1, 1)], 2));
    if (!sent.ok) throw new Error('výprava neodjela');
    expect(sent.state.coins).toBe(10);
    expect(sent.state.outbox!.some((m) => m.body.kind === 'toll-paid')).toBe(false);
  });

  it('drahá hlídka na cílové mapě – nejede (PATROL_TOLL_REASON)', () => {
    const patrols = withPatrols([fee('m:1', 'm', 'there', 1, 11)]).patrols!;
    expect(checkMarketTrip(order(), { ...base, stages: typicalStages(1), patrols })).toEqual({
      ok: false,
      reason: PATROL_TOLL_REASON,
    });
    // mince v nákladu na mýto nejsou
    const cheap = withPatrols([fee('m:1', 'm', 'there', 1, 3)]).patrols!;
    expect(
      checkMarketTrip(order({ coins: 8 }), {
        ...base,
        stock: { coins: 10 },
        stages: typicalStages(1),
        patrols: cheap,
      }),
    ).toEqual({ ok: false, reason: PATROL_TOLL_REASON });
  });

  it('bez hlídek beze změny', () => {
    const free: RoutePatrols = {
      lastMap: 1,
      met: [{ key: 'm:1', villageId: 'm', leg: 'there', mapIndex: 1, verdict: { kind: 'free' } }],
    };
    expect(checkMarketTrip(order(), { ...base, patrols: free })).toEqual(
      checkMarketTrip(order(), { ...base, coins: undefined }),
    );
    const plain = departMarket(home(), D, order(), target);
    expect(departMarket(home(), D, order(), { ...target, patrols: free })).toEqual(plain);
  });
});
