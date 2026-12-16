// Ves neprodá pod cenou práce (markets.md – Martin 16. 12. 2026): hodnoty zboží podle práce, cena
// v mincích nejméně cena práce a hladina trhu, která smí klesnout i pod 1.
import { describe, expect, it } from 'vitest';
import { CARPENTRY, CART_IRON, HIDES, TRADE_GOOD_VALUES } from '../../rules';
import { FELLING_MAN_DAYS_PER_TREE } from '../../rules/rules-buildings';
import { STONE } from '../../rules/rules-stone';
import { SMALL_GAME } from '../../rules/rules-wildlife';
import { coinClearing, type CoinParty } from '../market-coins';
import { coinPriceOf, initialPrice, nextLevel } from '../market-prices';

/** Den řemeslníka v kg obilí – z dřevěného nářadí (2 kg za 0,5 čd). */
const DAY_KG = TRADE_GOOD_VALUES.woodTools.valueKg / CARPENTRY.woodToolsManDaysPerKg;

const host = (stock: CoinParty['stock']): CoinParty => ({
  key: 'host',
  coins: 0,
  stock,
  wants: {},
});
const trip = (coins: number, wants: CoinParty['wants']): CoinParty => ({
  key: 'a',
  coins,
  stock: {},
  wants,
});

describe('hodnota zboží je cena práce', () => {
  it('kláda, kámen, kůže a kožešina stojí práci po 4 kg obilí za člověkoden', () => {
    expect(DAY_KG).toBe(4);
    expect(TRADE_GOOD_VALUES.logs.valueKg).toBe(FELLING_MAN_DAYS_PER_TREE * DAY_KG);
    // lámání 1 čd a dovoz 0,5 čd na m³
    expect(TRADE_GOOD_VALUES.stone.valueKg).toBe((STONE.quarryManDaysPerM3 + 0.5) * DAY_KG);
    expect(TRADE_GOOD_VALUES.hides.valueKg).toBe(
      (HIDES.hoursPerHide / SMALL_GAME.hoursPerManDay) * DAY_KG,
    );
    expect(TRADE_GOOD_VALUES.furs.valueKg).toBeCloseTo(
      (HIDES.hoursPerSheepFur / SMALL_GAME.hoursPerManDay) * DAY_KG,
      12,
    );
  });

  it('vůz je práce tesaře, klády a kování', () => {
    const cart = (kind: 'two-wheel' | 'four-wheel'): number =>
      CARPENTRY.cartManDays[kind] * DAY_KG +
      CARPENTRY.cartLogs[kind] * TRADE_GOOD_VALUES.logs.valueKg +
      CART_IRON.kg[kind] * TRADE_GOOD_VALUES.tools.valueKg;
    expect(TRADE_GOOD_VALUES.twoWheelCarts.valueKg).toBe(cart('two-wheel'));
    expect(TRADE_GOOD_VALUES.fourWheelCarts.valueKg).toBe(cart('four-wheel'));
  });
});

describe('mince smí zdražit, ale nikdo neprodá pod cenou práce', () => {
  it('při nízké hladině je vzácné zboží v mincích levnější, zboží na ceně práce ne', () => {
    const dear = { logs: 5 * initialPrice('logs') };
    expect(coinPriceOf(dear, 0.5, 'logs')).toBeCloseTo(2.5 * initialPrice('logs'), 12);
    expect(coinPriceOf(dear, 0.1, 'logs')).toBe(initialPrice('logs'));
    expect(coinPriceOf({}, 0.5, 'swords')).toBe(initialPrice('swords'));
    expect(coinPriceOf(dear, 0.5, 'gold')).toBe(coinPriceOf(dear, 2, 'gold'));
  });

  it('málo mincí na vzácné zboží sníží hladinu pod 1, až mince koupí, co kupující chce', () => {
    // obilí za trojnásobek ceny práce: 600 kg = 20 mincí, kupující má 10 – na začátku koupí půlku
    const prices = { grain: 3 * initialPrice('grain') };
    const parties = [host({ grain: 600 }), trip(10, { grain: 600 })];
    expect(coinClearing(parties, prices, 1).trades[0]?.amount).toBeCloseTo(300, 6);
    let level = 1;
    for (let day = 0; day < 400; day++) {
      const c = coinClearing(parties, prices, level);
      level = nextLevel(level, c.available, c.sought);
    }
    expect(level).toBeCloseTo(0.5, 6);
    expect(coinClearing(parties, prices, level).trades[0]?.amount).toBeCloseTo(600, 3);
  });

  it('zboží na ceně práce hladinu nesnižuje – jedna mince nekoupí víc práce než 90 kg obilí', () => {
    let level = 1;
    const parties = [host({ grain: 100_000 }), trip(1, { grain: 100_000 })];
    for (let day = 0; day < 50; day++) {
      const c = coinClearing(parties, {}, level);
      expect(c.trades[0]?.amount).toBeCloseTo(90, 6);
      level = nextLevel(level, c.available, c.sought);
    }
    expect(level).toBe(1);
  });

  it('dost mincí vrátí hladinu nahoru', () => {
    const c = coinClearing([host({ cows: 1 }), trip(100, { cows: 10 })], {}, 0.5);
    expect(nextLevel(0.5, c.available, c.sought)).toBeGreaterThan(0.5);
  });
});
