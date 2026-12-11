import { describe, expect, it } from 'vitest';
import { START, horseVillage } from '../../__tests__/horse-fixtures';
import type { TradeGoods, VillageState } from '../../types';
import { TRADE_GOODS } from '../goods';
import { groupTradeGoods, groupTradeOffer, quoteGroupTrade } from '../group-trade';
import { coinPriceOf, initialPrice } from '../market-prices';
import { marketStance } from '../market-stance';

// Obchod skupiny ve vsi (groups.md – Obchod skupiny ve vsi, Rozhodnutí plánu 2 až 6): ceny dne,
// nabídka vsi, rozdíl v mincích; čistá funkce, vstup nemění.

const day = START;

/** Ves s přebytkem obilí (nabízí), mincemi `coins`. */
function rich(coins = 100): VillageState {
  const s = horseVillage([]);
  s.storesKg = 50_000;
  s.coins = coins;
  return s;
}

/** Ves bez zásob obilí (shání ho), mincemi `coins`. */
function poor(coins = 100): VillageState {
  const s = horseVillage([]);
  s.storesKg = 0;
  s.coins = coins;
  return s;
}

describe('groupTradeGoods', () => {
  it('jen zboží, které skupina unese, v pořadí TRADE_GOODS – bez lidí, dobytka, koní, vozů, zlata, mincí a sena', () => {
    const goods = groupTradeGoods();
    expect(goods).toContain('grain');
    expect(goods).toContain('wax');
    for (const bad of ['hay', 'cows', 'mares', 'twoWheelCarts', 'gold', 'coins', 'slaves', 'men']) {
      expect(goods).not.toContain(bad);
    }
    expect(goods).toEqual(TRADE_GOODS.filter((good) => goods.includes(good)));
  });
});

describe('groupTradeOffer', () => {
  it('ves nabízí obilí nad pojistku za cenu dne × hladinu trhu', () => {
    const s = rich();
    s.market = { prices: { grain: 0.5 }, level: 2 } as VillageState['market'];
    const offer = groupTradeOffer(s, day);
    expect(offer.sells.grain).toBe(marketStance(s, day).offer.grain);
    expect(offer.sells.grain).toBeGreaterThan(0);
    expect(offer.prices.grain).toBe(coinPriceOf(s.market?.prices, 2, 'grain'));
    expect(offer.prices.grain).toBe(1);
    expect(offer.coins).toBe(100);
  });

  it('ves bez stavu trhu – výchozí cena a hladina 1', () => {
    const offer = groupTradeOffer(rich(), day);
    expect(offer.prices.grain).toBe(initialPrice('grain'));
    expect(offer.prices.wax).toBe(initialPrice('wax'));
  });

  it('ves v hladu (obilí pod pojistkou) neprodá, ale shání', () => {
    const offer = groupTradeOffer(poor(), day);
    expect(offer.sells.grain ?? 0).toBe(0);
    expect(offer.buys.grain).toBeGreaterThan(0);
  });

  it('nabídka a poptávka jen ze zboží skupiny, mince hostitele bez mincí = 0', () => {
    const s = rich();
    delete s.coins;
    const offer = groupTradeOffer(s, day);
    expect(offer.coins).toBe(0);
    for (const good of Object.keys({ ...offer.sells, ...offer.buys })) {
      expect(groupTradeGoods()).toContain(good);
    }
  });

  it('stav vsi se nemění', () => {
    const s = rich();
    const before = JSON.stringify(s);
    groupTradeOffer(s, day);
    quoteGroupTrade(s, day, { give: {}, wants: { grain: 1 } }, {});
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('quoteGroupTrade', () => {
  const none: TradeGoods = {};

  it('nákup nad nabídku odmítnut (not-sold)', () => {
    const s = rich();
    const max = groupTradeOffer(s, day).sells.grain!;
    expect(quoteGroupTrade(s, day, { give: none, wants: { grain: max + 5 } }, none)).toEqual({
      ok: false,
      reason: 'not-sold',
    });
  });

  it('prodej, co ves neshání (not-bought)', () => {
    const s = rich();
    expect(quoteGroupTrade(s, day, { give: { wax: 1 }, wants: { grain: 10 } }, { wax: 5 })).toEqual(
      {
        ok: false,
        reason: 'not-bought',
      },
    );
  });

  it('rozdíl platí rod – nahoru na celé mince', () => {
    const s = rich();
    // 10 kg obilí = 10 × initialPrice
    const result = quoteGroupTrade(s, day, { give: none, wants: { grain: 10 } }, none);
    expect(result).toEqual({
      ok: true,
      payCoins: Math.ceil(10 * initialPrice('grain') - 1e-9),
      receiveCoins: 0,
    });
    expect((result as { payCoins: number }).payCoins).toBeGreaterThan(0);
  });

  it('rozdíl platí ves – dolů na celé mince', () => {
    const s = poor();
    const price = initialPrice('grain');
    const result = quoteGroupTrade(s, day, { give: { grain: 100 }, wants: none }, { grain: 100 });
    expect(result).toEqual({
      ok: true,
      payCoins: 0,
      receiveCoins: Math.floor(100 * price + 1e-9),
    });
  });

  it('ves platí nejvýš do svých mincí (host-no-coins)', () => {
    const s = poor(1);
    expect(
      quoteGroupTrade(s, day, { give: { grain: 1000 }, wants: none }, { grain: 1000 }),
    ).toEqual({
      ok: false,
      reason: 'host-no-coins',
    });
    const exact = poor(Math.floor(1000 * initialPrice('grain') + 1e-9));
    expect(
      quoteGroupTrade(exact, day, { give: { grain: 1000 }, wants: none }, { grain: 1000 }).ok,
    ).toBe(true);
  });

  it('zboží za zboží v rovnováze – bez mincí na obou stranách', () => {
    const s = rich();
    const offer = groupTradeOffer(s, day);
    expect(offer.buys.pottery).toBeGreaterThan(30);
    // 30 kg keramiky za stejnou hodnotu obilí
    const kgGrain = (30 * initialPrice('pottery')) / initialPrice('grain');
    expect(
      quoteGroupTrade(
        s,
        day,
        { give: { pottery: 30 }, wants: { grain: kgGrain } },
        { pottery: 30 },
      ),
    ).toEqual({
      ok: true,
      payCoins: 0,
      receiveCoins: 0,
    });
  });

  it('lidé, dobytek, koně, vozy, zlato, mince a seno v objednávce – bad-order', () => {
    const s = rich();
    for (const good of [
      'slaves',
      'cows',
      'mares',
      'twoWheelCarts',
      'gold',
      'coins',
      'hay',
    ] as const) {
      expect(quoteGroupTrade(s, day, { give: none, wants: { [good]: 1 } }, none)).toEqual({
        ok: false,
        reason: 'bad-order',
      });
      expect(quoteGroupTrade(s, day, { give: { [good]: 1 }, wants: none }, { [good]: 1 })).toEqual({
        ok: false,
        reason: 'bad-order',
      });
    }
  });

  it('záporná, nekonečná a necelá množství kusového zboží – bad-order', () => {
    const s = rich();
    const bad = (order: { give: TradeGoods; wants: TradeGoods }, carried: TradeGoods): unknown =>
      quoteGroupTrade(s, day, order, carried);
    const refused = { ok: false, reason: 'bad-order' };
    expect(bad({ give: none, wants: { grain: -1 } }, none)).toEqual(refused);
    expect(bad({ give: none, wants: { grain: Infinity } }, none)).toEqual(refused);
    expect(bad({ give: none, wants: { grain: NaN } }, none)).toEqual(refused);
    expect(bad({ give: { hides: 1.5 }, wants: none }, { hides: 3 })).toEqual(refused);
    expect(bad({ give: none, wants: { hides: 0.5 } }, none)).toEqual(refused);
  });

  it('prázdná objednávka, stejné zboží na obou stranách a víc, než skupina nese – bad-order', () => {
    const s = rich();
    const refused = { ok: false, reason: 'bad-order' };
    expect(quoteGroupTrade(s, day, { give: none, wants: none }, none)).toEqual(refused);
    expect(
      quoteGroupTrade(s, day, { give: { grain: 5 }, wants: { grain: 5 } }, { grain: 5 }),
    ).toEqual(refused);
    expect(quoteGroupTrade(s, day, { give: { grain: 6 }, wants: none }, { grain: 5 })).toEqual(
      refused,
    );
  });

  it('skupina smí prodat i jídlo na cestu (obilí se prodává jako ostatní zboží)', () => {
    const s = poor();
    const result = quoteGroupTrade(s, day, { give: { grain: 200 }, wants: none }, { grain: 200 });
    expect(result.ok).toBe(true);
  });

  it('prodej pod jednu minci za nic se neobchoduje', () => {
    const s = poor();
    const tiny = 0.5 / initialPrice('grain');
    expect(
      quoteGroupTrade(s, day, { give: { grain: tiny }, wants: none }, { grain: tiny }),
    ).toEqual({
      ok: false,
      reason: 'bad-order',
    });
  });
});
