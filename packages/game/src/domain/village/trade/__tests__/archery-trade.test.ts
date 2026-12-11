import { describe, expect, it } from 'vitest';
import { WAR } from '../../../war/rules-war';
import { bowyerNeeds, bowyerTargets } from '../../crafts/bowyer';
import { craftCoverage } from '../../crafts/crafts';
import { isVillageArcher } from '../../people/archers';
import { MERCHANTS } from '../../rules';
import { TRADE_GOOD_VALUES } from '../../rules/rules-trade';
import type { MarketVisitor, MerchantStop, VillageState } from '../../types';
import { setArmsOrder } from '../arms-order';
import { ARCHERY_GOODS, isOrderGood, isPieceGood } from '../goods';
import { marketDay } from '../market';
import { craftOffer, marketStance } from '../market-stance';
import { nextMerchantVisit } from '../merchant-plan';
import { merchantsArrive } from '../merchants';
import { addGood, villageGoodStock } from '../trade';
import { villagerTripsDay } from '../villager-trips';
import { D, NOV14, NOV15, marketVillage, villagersHome, withWorkshop } from './market-fixtures';

// Luky a šípy jako zboží (archery.md – Pravidla 6.22 a 6.23; plán luku – Úloha 11): kupci je vezou
// jako zbroj, objednávka u kupců, soused s lukařem, svazek = 24 šípů.

const FULL = WAR.archery.quiver;
const STOP: MerchantStop = { key: '0,0,E', seed: 7, index: 0, length: 1 };
const DAY = nextMerchantVisit([STOP], D)!.day;

/** Ves u stezky dopočítaná do dne před příjezdem kupců, s mincemi. */
function host(coins: number): VillageState {
  const s = marketVillage(0);
  s.lastDay = DAY - 1;
  s.livestock!.herds.cow = 3;
  s.storesKg = 0;
  s.storesKg = marketStance(s, DAY).wants.grain!;
  s.merchantStops = [{ ...STOP }];
  if (coins > 0) s.coins = coins;
  return s;
}

/** Jediný kupec dne s nákladem `goods`, který nic neshání. */
function merchant(s: VillageState, goods: MarketVisitor['goods']): MarketVisitor {
  merchantsArrive(s, DAY);
  const v = s.market!.visitors.find((q) => q.merchant)!;
  v.goods = { ...goods };
  v.wants = {};
  return v;
}

/** Ves se 4 muži rodu bez luku (střelci) – chybí jim luky i šípy do potřeby. */
function withArchers(s: VillageState, day: number): VillageState {
  for (const p of s.people) {
    if (p.sex !== 'female' && day - p.bornDay > 15 * 365) p.line = true;
  }
  return s;
}

describe('luky a šípy jako zboží – kupci a svazek', () => {
  it('kupec veze 4 luky a 8 svazků po 24 šípech, nic z toho neshání', () => {
    expect(MERCHANTS.goods).toMatchObject({ bows: 4, arrowBundles: 8 });
    const s = host(0);
    const v = merchant(s, { ...MERCHANTS.goods });
    expect(v.goods).toMatchObject({ bows: 4, arrowBundles: 8 });
    expect(v.wants.bows).toBeUndefined();
    expect(v.wants.arrowBundles).toBeUndefined();
  });

  it('ceny podle váhy v obilí: luk 135 kg, svazek 120 kg, nosí se 1 a 1,5 kg; kusové zboží', () => {
    expect(TRADE_GOOD_VALUES.bows).toEqual({ valueKg: 135, carryKg: 1 });
    expect(TRADE_GOOD_VALUES.arrowBundles).toEqual({ valueKg: 120, carryKg: 1.5 });
    for (const good of ARCHERY_GOODS) {
      expect(isPieceGood(good)).toBe(true);
      expect(isOrderGood(good)).toBe(true);
    }
  });

  it('svazek = 24 šípů ze zásoby vsi: zásoba po celých svazcích, přičtení i ubrání', () => {
    const s = host(0);
    s.arms = { bows: 3, arrows: 60 };
    expect(villageGoodStock(s, 'bows', DAY)).toBe(3);
    expect(villageGoodStock(s, 'arrowBundles', DAY)).toBe(2);
    addGood(s, 'arrowBundles', 2, DAY);
    expect(s.arms.arrows).toBe(60 + 2 * FULL);
    addGood(s, 'arrowBundles', -3, DAY);
    expect(s.arms.arrows).toBe(60 - FULL);
    addGood(s, 'bows', -3, DAY);
    expect(s.arms).toEqual({ arrows: 60 - FULL });
    addGood(s, 'arrowBundles', -10, DAY);
    expect(s.arms).toBeUndefined();
  });
});

describe('objednávka u kupců (jako zbroj)', () => {
  it('ves objedná 2 luky a 3 svazky, v den kupců je koupí za mince do zásoby vsi', () => {
    const s = host(100);
    expect(setArmsOrder(s, 'bows', 2)).toEqual({ ok: true });
    expect(setArmsOrder(s, 'arrowBundles', 3)).toEqual({ ok: true });
    expect(s.armsOrder).toEqual({ bows: 2, arrowBundles: 3 });
    const v = merchant(s, { bows: 4, arrowBundles: 8 });
    marketDay(s, DAY);
    expect(s.arms).toEqual({ bows: 2, arrows: 3 * FULL });
    expect(s).not.toHaveProperty('armsOrder');
    // 2 × 1,5 + 3 × 1⅓ mince; neprodané s odjezdem zanikly
    expect(s.coins).toBeLessThan(100);
    expect(s.coins).toBeGreaterThanOrEqual(100 - 8);
    expect(v.sold).toMatchObject({ bows: 2, arrowBundles: 3 });
  });

  it('kupec luky a svazky nekupuje', () => {
    const s = host(100);
    s.arms = { bows: 3, arrows: 100 };
    const v = merchant(s, {});
    v.wants = { ...MERCHANTS.wants };
    expect(v.wants.bows).toBeUndefined();
    marketDay(s, DAY);
    expect(s.arms).toEqual({ bows: 3, arrows: 100 });
  });
});

describe('ves s lukařem nabízí nad potřebu a dělá na zakázku', () => {
  /** Ves s pracujícím lukařem a čtyřmi střelci s plnými toulci; zásoba `bows`, `arrows` navíc. */
  function bowyerVillage(bows: number, arrows: number): VillageState {
    const s = withArchers(marketVillage(0), D);
    withWorkshop(s, 'bowyer', 800);
    for (const p of s.people) {
      if (isVillageArcher(s, p, D)) {
        p.hasBow = true;
        p.quiver = FULL;
      }
    }
    s.arms = { bows, arrows };
    return s;
  }

  it('nad potřebu (luky bez luku, toulce a rezerva) nabízí luky a svazky, ne víc', () => {
    const s = bowyerVillage(0, 0);
    const needs = bowyerNeeds(s, D);
    s.arms = { bows: needs.bows + 2, arrows: needs.arrows + 2 * FULL + 5 };
    const offer = craftOffer(s, D);
    expect(offer.bows).toBe(2);
    expect(offer.arrowBundles).toBe(2);
    expect(marketStance(s, D).offer).toMatchObject({ bows: 2, arrowBundles: 2 });
    // zásoba na potřebu nic nenabízí
    s.arms = { bows: needs.bows, arrows: needs.arrows };
    expect(craftOffer(s, D).bows).toBeUndefined();
    expect(craftOffer(s, D).arrowBundles).toBeUndefined();
  });

  it('ves bez lukaře nic z luků a šípů nenabízí', () => {
    const s = bowyerVillage(0, 0);
    s.arms = { bows: 5, arrows: 500 };
    s.dwellings = s.dwellings.filter((d) => d.workshop?.craft !== 'bowyer');
    expect(craftOffer(s, D).bows).toBeUndefined();
    expect(craftOffer(s, D).arrowBundles).toBeUndefined();
  });

  it('zakázka sousedovi přidá lukaři práci: luky a svazky po 24 šípech', () => {
    const s = bowyerVillage(0, 0);
    const own = bowyerTargets(s, D);
    s.market = { prices: {}, visitors: [], nextOrder: 1, arrivals: [], orders: [] };
    s.market.orders!.push(
      { villageId: 'h', name: 'Vlkov', good: 'bows', amount: 2, day: D },
      { villageId: 'h', name: 'Vlkov', good: 'arrowBundles', amount: 3, day: D },
    );
    const withOrders = bowyerTargets(s, D);
    expect(withOrders.bows).toBe(own.bows + 2);
    expect(withOrders.arrows).toBe(own.arrows + 3 * FULL);
  });
});

describe('vesničané u lukaře souseda 15. 11. (jako kování vozů)', () => {
  /** Ves bez lukaře se střelci bez luku, zpráva o Lhotě s lukařem. */
  function shopper(): VillageState {
    const s = villagersHome(['bowyer']);
    // nástrojů nad potřebu, ať nejede pro nic jiného
    s.toolEquipmentKg = 1e6;
    return withArchers(s, NOV15);
  }
  const trips = (s: VillageState) =>
    (s.trade?.expeditions ?? []).filter((e) => e.kind === 'market');

  it('bez lukaře: výprava pro luky a svazky, které chybí do potřeby, platí se obilím', () => {
    const s = shopper();
    const needs = bowyerTargets(s, NOV15);
    expect(needs.bows).toBeGreaterThan(0);
    const copy = structuredClone(s);
    villagerTripsDay(copy, NOV15, craftCoverage(copy, NOV15));
    const list = trips(copy);
    expect(list).toHaveLength(1);
    const wants = list[0]!.market!.wants;
    expect(wants.bows).toBe(needs.bows);
    expect(wants.arrowBundles).toBe(Math.ceil(needs.arrows / FULL));
    expect(list[0]!.give.grain).toBeGreaterThan(0);
    // 14. 11. nic
    const early = structuredClone(s);
    villagerTripsDay(early, NOV14, craftCoverage(early, NOV14));
    expect(trips(early)).toEqual([]);
  });

  it('vlastní pracující lukař, nebo soused bez lukaře, nebo nic nechybí – nikam', () => {
    const own = shopper();
    withWorkshop(own, 'bowyer', 721);
    villagerTripsDay(own, NOV15, craftCoverage(own, NOV15));
    expect(trips(own)).toEqual([]);
    const none = withArchers(villagersHome(['smith']), NOV15);
    none.toolEquipmentKg = 1e6;
    villagerTripsDay(none, NOV15, craftCoverage(none, NOV15));
    expect(trips(none)).toEqual([]);
  });
});
