import { describe, expect, it } from 'vitest';
import { MERCHANTS } from '../../rules';
import type { MarketVisitor, TradeGoods } from '../../types';
import { caravanBudget, caravanDemand } from '../caravan-demand';
import { TRADE_GOODS } from '../goods';
import { coinPriceOf, initialPrice } from '../market-prices';
import { merchantDemand } from '../merchants';

// Kupec karavany s dílem měšce (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 5; markets.md –
// Kupecká karavana, body 3 a 4; Martin 6. 12. 2026: „Ano, rozděl měšec na zastávky“): díl zastávky
// dá napřed za jídlo na cestu a seno, zbytek mezi zboží ze seznamu váhou seznam × výchozí cena – za
// dvojnásobnou cenu polovinu, s prázdným měšcem nic.

/** Hodnota seznamu kupce za výchozí ceny (mince) – jmenovatel vah dílu. */
const listValue = TRADE_GOODS.reduce(
  (s, g) => s + ((MERCHANTS.wants as TradeGoods)[g] ?? 0) * initialPrice(g),
  0,
);
const weight = (good: keyof typeof MERCHANTS.wants): number =>
  (MERCHANTS.wants[good] * initialPrice(good)) / listValue;

/** Kupec karavany na trhu s dílem `caravanCoins` (mince v ruce = díl), seznamem a jídlem `food`. */
function visitor(over: Partial<MarketVisitor> & { food?: TradeGoods } = {}): MarketVisitor {
  const { food = {}, ...rest } = over;
  const wants: TradeGoods = { ...MERCHANTS.wants };
  for (const [good, kg] of Object.entries(food) as [keyof TradeGoods, number][]) {
    wants[good] = (wants[good] ?? 0) + kg;
  }
  const coins = rest.caravanCoins ?? 0;
  return {
    key: 'caravan:601:3',
    fromVillageId: '',
    fromName: '',
    order: 0,
    arrivedDay: 0,
    lastDay: 0,
    travelDays: 0,
    goods: { ...MERCHANTS.goods, ...(coins > 0 ? { coins } : {}) },
    horses: [],
    wants,
    sold: {},
    bought: {},
    boughtHorses: [],
    merchant: true,
    foodDays: 30,
    ...rest,
  };
}

describe('díl měšce kupce karavany (caravanBudget)', () => {
  it('rozpočet dílu mezi zboží váhou seznam × výchozí cena', () => {
    const budget = caravanBudget(visitor({ caravanCoins: 100 }));
    expect(budget.honey).toBeCloseTo(100 * weight('honey'), 9);
    expect(budget.gold).toBeCloseTo(100 * weight('gold'), 9);
    expect(budget.slaves).toBeCloseTo(100 * weight('slaves'), 9);
    // jen zboží ze seznamu – součet je celý díl
    expect(Object.keys(budget).sort()).toEqual(Object.keys(MERCHANTS.wants).sort());
    const sum = Object.values(budget).reduce((s, c) => s + c, 0);
    expect(sum).toBeCloseTo(100, 9);
  });

  it('bez toho, co za zboží už zaplatil, a nejvýš mince v ruce', () => {
    const paidHoney = 100 * weight('honey') - 0.5;
    const v = visitor({ caravanCoins: 100, paid: { honey: paidHoney } });
    expect(caravanBudget(v).honey).toBeCloseTo(0.5, 9);
    // přeplatek (platba nahoru do celé mince) – nic víc, ne záporně
    expect(caravanBudget(visitor({ caravanCoins: 100, paid: { honey: 5 } }))).not.toHaveProperty(
      'honey',
    );
    // v ruce 3 mince – žádné zboží nad 3
    const poor = visitor({ caravanCoins: 100 });
    poor.goods.coins = 3;
    expect(caravanBudget(poor).gold).toBe(3);
  });

  it('jídlo na cestu napřed: zaplacené za obilí a seno ubere dílu před dělením', () => {
    const v = visitor({ caravanCoins: 100, paid: { grain: 4, hay: 1 } });
    v.goods.coins = 95;
    expect(caravanBudget(v).honey).toBeCloseTo(95 * weight('honey'), 9);
    // a dnešní jídlo (`reserve`) taky – i z mincí v ruce
    expect(caravanBudget(v, 5).honey).toBeCloseTo(90 * weight('honey'), 9);
  });

  it('díl 0 nebo kupec bez dílu – nic', () => {
    expect(caravanBudget(visitor({ caravanCoins: 0 }))).toEqual({});
    expect(caravanBudget(visitor())).toEqual({});
  });
});

describe('poptávka kupce karavany (caravanDemand)', () => {
  it('zboží ze seznamu = rozpočet ÷ cena dne v mincích; zlato pevnou cenou', () => {
    const v = visitor({ caravanCoins: 100 });
    const demand = caravanDemand(v, undefined, 1);
    expect(demand.honey).toBeCloseTo((100 * weight('honey')) / initialPrice('honey'), 9);
    expect(demand.gold).toBeCloseTo((100 * weight('gold')) / coinPriceOf(undefined, 1, 'gold'), 9);
    expect(demand).not.toHaveProperty('coins');
  });

  it('za dvojnásobnou cenu polovinu – i za dvojnásobnou hladinu', () => {
    const v = visitor({ caravanCoins: 100 });
    const base = caravanDemand(v, undefined, 1).honey!;
    expect(caravanDemand(v, { honey: 2 * initialPrice('honey') }, 1).honey).toBeCloseTo(
      base / 2,
      9,
    );
    expect(caravanDemand(v, undefined, 2).honey).toBeCloseTo(base / 2, 9);
    // zlato má pevnou cenu – hladina ho nehýbe
    expect(caravanDemand(v, undefined, 2).gold).toBeCloseTo(
      caravanDemand(v, undefined, 1).gold!,
      9,
    );
  });

  it('jídlo na cestu a seno jako merchantDemand – i s prázdným měšcem', () => {
    const food = { grain: 118, hay: 48 };
    const v = visitor({ caravanCoins: 0, food });
    const prices = { grain: 2 * initialPrice('grain') };
    expect(caravanDemand(v, prices, 1)).toEqual(merchantDemand(food, {}, prices));
  });

  it('dnešní jídlo napřed – ubere dílu za cenu dne', () => {
    const food = { grain: 900 };
    const v = visitor({ caravanCoins: 100, food });
    const grainCoins = 900 * initialPrice('grain');
    expect(caravanDemand(v, undefined, 1).honey).toBeCloseTo(
      ((100 - grainCoins) * weight('honey')) / initialPrice('honey'),
      9,
    );
  });

  it('víno na cestu z dílu vína – aspoň tolik, kolik kupci na cestu chtějí', () => {
    const v = visitor({ caravanCoins: 1_000, food: { wine: 120 } });
    const share = (1_000 * weight('wine')) / initialPrice('wine');
    expect(share).toBeGreaterThan(120);
    expect(caravanDemand(v, undefined, 1).wine).toBeCloseTo(share, 9);
    // malý díl: na cestu 120 l i tak
    expect(
      caravanDemand(visitor({ caravanCoins: 10, food: { wine: 120 } }), undefined, 1).wine,
    ).toBeCloseTo(120, 9);
    // napřed jídlo: koupené víno připadne napřed na cestu – víc na cestu nechce
    const fed = visitor({ caravanCoins: 10, food: { wine: 120 }, bought: { wine: 120 } });
    fed.wants.wine = MERCHANTS.wants.wine;
    fed.paid = { wine: 120 * initialPrice('wine') };
    expect(caravanDemand(fed, undefined, 1)).not.toHaveProperty('wine');
  });

  it('kupec bez dílu (měšec bez dna) – caravanDemand se ho netýká: jen jídlo', () => {
    expect(caravanDemand(visitor(), undefined, 1)).toEqual({});
  });
});
