import { describe, expect, it } from 'vitest';
import { defaultChurchDims } from '../../buildings/church-geometry';
import { WINE } from '../../rules';
import type { Church, MarketOrder, MerchantStop, TradeGoods, VillageState } from '../../types';
import { checkMarketTrip, boatCrew, type MarketTripCheck } from '../market-trip';
import { marketStance } from '../market-stance';
import { merchantsArrive } from '../merchants';
import { joinMarket, marketDay } from '../market';
import { nextMerchantVisit } from '../merchant-plan';
import { PIECE_GOODS } from '../goods';
import { addGood, villageGoodStock } from '../trade';
import { communionNeedL, drinkingNeedL, wineYearNeedL } from '../wine-need';
import { D, marketVillage, report } from './market-fixtures';

// Víno na trhu a u cizích kupců (wine.md – Obchod; plán vína – Rozhodnutí plánu, bod 8; Martin
// 3. 12. 2026: kupci víno kupují i prodávají – „Obojí. S křesťanstvím je nezbytné alespoň malé
// množství vína kvůli přijímání“).

const TYPE = 'chancel' as const;
const STOP: MerchantStop = { key: '0,0,E', seed: 7, index: 0, length: 1 };
const VISIT = nextMerchantVisit([STOP], D)!;

/** Ves M s kostelem a knězem (první dospělý je kněz). */
function withChurch(s: VillageState, priest = true): VillageState {
  const church: Church = {
    id: 50,
    type: TYPE,
    dims: defaultChurchDims(TYPE),
    position: { x: 0, z: 0, rotation: 0 },
    finishedDay: D - 100,
    ...(priest ? { priestId: s.people.find((p) => p.id !== s.people[0]!.id)!.id } : {}),
  };
  s.churches = [church];
  return s;
}

describe('roční potřeba vína', () => {
  it('pití podle skupin a přijímání jen s knězem v kostele', () => {
    const s = marketVillage(0);
    const drink = drinkingNeedL(s, D);
    expect(drink).toBeGreaterThan(0);
    expect(communionNeedL(s)).toBe(0);
    expect(wineYearNeedL(s, D)).toBe(drink);
    withChurch(s);
    expect(communionNeedL(s)).toBe(WINE.communionLPerYear);
    withChurch(s, false);
    expect(communionNeedL(s)).toBe(0);
  });
});

describe('postoj trhu – víno', () => {
  it('víno nad roční potřebu nabízí, pod ní ne; litry jsou dělitelné', () => {
    const s = marketVillage(0);
    const need = wineYearNeedL(s, D);
    s.wineL = need - 1;
    expect(marketStance(s, D).offer.wine).toBeUndefined();
    s.wineL = need + 400.5;
    expect(marketStance(s, D).offer.wine).toBe(400);
    expect(PIECE_GOODS).not.toContain('wine');
  });

  it('ves s kostelem a knězem bez vína shání přijímání, bez kostela nic', () => {
    const s = marketVillage(0);
    expect(marketStance(s, D).wants.wine).toBeUndefined();
    withChurch(s);
    expect(marketStance(s, D).wants.wine).toBe(WINE.communionLPerYear);
    s.wineL = 4;
    expect(marketStance(s, D).wants.wine).toBe(WINE.communionLPerYear - 4);
    s.wineL = WINE.communionLPerYear;
    expect(marketStance(s, D).wants.wine).toBeUndefined();
    withChurch(marketVillage(0), false);
    expect(marketStance(withChurch(marketVillage(0), false), D).wants.wine).toBeUndefined();
  });

  it('ves bez vína a bez kostela: postoj bez klíče vína', () => {
    const { offer, wants } = marketStance(marketVillage(0), D);
    expect(offer).not.toHaveProperty('wine');
    expect(wants).not.toHaveProperty('wine');
  });
});

describe('zásoba vína v obchodu', () => {
  it('čtení a přičtení jako med; prodej bez zbytku nezanechá klíč 0 u vsi bez vína', () => {
    const s = marketVillage(0);
    expect(villageGoodStock(s, 'wine', D)).toBe(0);
    addGood(s, 'wine', 120, D);
    expect(s.wineL).toBe(120);
    addGood(s, 'wine', -500, D);
    expect(s.wineL).toBe(0);
    const bare = marketVillage(0);
    addGood(bare, 'wine', -5, D);
    expect(bare).not.toHaveProperty('wineL');
  });
});

describe('výprava s vínem', () => {
  const base: MarketTripCheck = {
    stock: { grain: 10_000, wine: 10_000 },
    homeCarts: [],
    oxenHome: 0,
    adults: 30,
    cells: 1,
    day: D,
    homeBoats: 2,
    hasPier: true,
  } as never;
  const order = (give: TradeGoods): MarketOrder => ({ give, wants: {}, stayDays: 1 });

  it('400 l vína nese výprava jako 400 kg obilí – po zemi i člunem', () => {
    expect(checkMarketTrip(order({ wine: 400 }), base)).toEqual(
      checkMarketTrip(order({ grain: 400 }), base),
    );
    expect(boatCrew({ wine: 400 }, {}, 2)).toEqual(boatCrew({ grain: 400 }, {}, 2));
    expect(boatCrew({ wine: 400 }, {}, 2)).toEqual({ porters: 1, boats: 1 });
  });
});

describe('cizí kupci a víno', () => {
  /** Ves M s kostelem, stezkou a kupcem, který právě přijel. */
  function host(): VillageState {
    const s = withChurch(marketVillage(0));
    s.lastDay = VISIT.day - 1;
    s.merchantStops = [structuredClone(STOP)];
    merchantsArrive(s, VISIT.day);
    return s;
  }

  it('kupec víno veze (50 l) i shání (300 l)', () => {
    const s = host();
    const merchant = s.market!.visitors.find((v) => v.merchant)!;
    expect(merchant.goods.wine).toBe(50);
    expect(merchant.wants.wine).toBe(300);
  });

  it('přijímání pod jednu minci (10 l za 0,06 mince) kupec vsi neprodá – nákup pod minci se ruší', () => {
    const s = host();
    s.coins = 50;
    const merchant = s.market!.visitors.find((v) => v.merchant)!;
    marketDay(s, VISIT.day);
    expect(s.wineL ?? 0).toBe(0);
    expect(s.coins).toBe(50);
    expect(merchant.goods.wine).toBe(50);
  });

  it('kupec koupí přebytek vsi (nad roční potřebu); víno vsi, která ho nemá nad potřebu, ne', () => {
    const rich = host();
    rich.wineL = wineYearNeedL(rich, VISIT.day) + 400;
    const merchant = rich.market!.visitors.find((v) => v.merchant)!;
    marketDay(rich, VISIT.day);
    expect(merchant.bought.wine).toBe(300);
    // kupec chce nejvýš 300 l; zbytek přebytku zůstane
    expect(rich.wineL).toBeCloseTo(wineYearNeedL(rich, VISIT.day) + 100, 6);

    const poor = host();
    poor.wineL = wineYearNeedL(poor, VISIT.day);
    const buyer = poor.market!.visitors.find((v) => v.merchant)!;
    marketDay(poor, VISIT.day);
    expect(buyer.bought.wine ?? 0).toBe(0);
  });

  it('výprava s vínem ho prodá kupci (nejvýš jeho seznam), od kupce víno nekoupí', () => {
    const s = host();
    joinMarket(s, VISIT.day, {
      key: 'market:h:1',
      fromVillageId: 'h',
      fromName: 'Vlkov',
      stayDays: 1,
      travelDays: 0,
      goods: { wine: 500 },
      horses: [],
      wants: { wine: 300 },
      report,
    });
    const merchant = s.market!.visitors.find((v) => v.merchant)!;
    const tripVisitor = s.market!.visitors.find((v) => v.key === 'market:h:1')!;
    marketDay(s, VISIT.day);
    expect(merchant.bought.wine).toBe(300);
    expect(tripVisitor.sold.wine).toBe(300);
    // výprava víno shání, tak ho od kupce koupí (50 l), ale kupec sám sobě ne – nic nezmizí ani nevznikne
    expect(tripVisitor.bought.wine).toBe(50);
    expect(merchant.sold.wine).toBe(50);
    expect(merchant.goods.wine ?? 0).toBe(0);
  });
});
