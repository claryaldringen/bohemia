import { describe, expect, it } from 'vitest';
import {
  bundleOfAmounts,
  coinFirstSplit,
  flattenBundle,
  levyCoinPrices,
  levyParts,
  levyShort,
  repaidValue,
  spareSplit,
  suggestSplit,
  type LevyAmounts,
  type LevyCoinPrices,
  type MacroBundle,
} from '..';
import { MARKET } from '../../village/rules/rules-market';
import { bundle } from './shipment-fixtures';

// Napřed mince (vassalage.md – Makrokomodity, Napřed mince; Martin 5. 12. 2026 „b“): domluvený řádek
// zboží zaplatí ves napřed mincemi za cenu dne na trhu vsi, zbytek zbožím.

/** Trh s hladinou 30: obilí stojí 30 ÷ 90 = ⅓ mince za kg (3 kg za minci). */
const DEAR: LevyCoinPrices = levyCoinPrices({ prices: {}, level: 30 });
/** Trh, na kterém ještě nikdo nebyl: výchozí ceny, hladina 1. */
const PLAIN: LevyCoinPrices = levyCoinPrices(undefined);

/** Svazek z plochých řádků Odvodů (krávy, muži… bez vnoření). */
const b = (amounts: Partial<LevyAmounts>): MacroBundle =>
  bundleOfAmounts({ ...flattenBundle(bundle({})), ...amounts });
const village = (
  id: string,
  spare: MacroBundle,
  prices: LevyCoinPrices = DEAR,
): { id: string; spare: MacroBundle; prices: LevyCoinPrices } => ({ id, spare, prices });

describe('ceny řádků na trhu vsi', () => {
  it('cena × hladina; trh bez zápisu má výchozí ceny', () => {
    expect(PLAIN.grainKg).toBeCloseTo(1 / MARKET.grainKgPerCoin);
    expect(DEAR.grainKg).toBeCloseTo(1 / 3);
    expect(PLAIN.cows).toBeCloseTo(600 / MARKET.grainKgPerCoin);
    // seno na trhu cenu nemá, lidé a robota mincemi ne
    expect(PLAIN).not.toHaveProperty('hayKg');
    expect(PLAIN).not.toHaveProperty('men');
    expect(PLAIN).not.toHaveProperty('laborDays');
  });
});

describe('coinFirstSplit – předvyplnění napřed mincemi', () => {
  it('řádek obilí 150 kg, ves 40 mincí: 40 mincí napřed (120 kg), zbytek 30 kg obilím', () => {
    const split = coinFirstSplit(
      b({ grainKg: 150 }),
      [village('a', b({ grainKg: 1_000, coins: 40 }))],
      suggestSplit,
    );
    expect(split.a).toMatchObject({ coins: 40, grainKg: 30 });
  });

  it('mincí dost: celý řádek mincemi, mince nahoru na celý díl', () => {
    const split = coinFirstSplit(
      b({ grainKg: 150 }),
      [village('a', b({ grainKg: 1_000, coins: 500 }), PLAIN)],
      suggestSplit,
    );
    // 150 kg za 1⁄90 mince = 1,67 → 2 mince
    expect(split.a).toMatchObject({ coins: 2, grainKg: 0 });
  });

  it('ves bez mincí odvede jako dosud', () => {
    const agreed = b({ grainKg: 150, logs: 4 });
    const villages = [village('a', b({ grainKg: 1_000, logs: 10 }))];
    expect(coinFirstSplit(agreed, villages, suggestSplit)).toEqual(suggestSplit(agreed, villages));
  });

  it('zboží bez ceny na trhu (seno), lidé a robota jen zbožím', () => {
    const split = coinFirstSplit(
      b({ hayKg: 100, men: 2, laborDays: 10 }),
      [village('a', b({ hayKg: 500, men: 3, laborDays: 20, coins: 40 }))],
      suggestSplit,
    );
    expect(split.a).toMatchObject({ coins: 0, hayKg: 100, laborDays: 10 });
    expect(split.a!.people.men).toBe(2);
  });

  it('domluvené mince mají přednost, pak řádky v pořadí dialogu (obilí před dobytkem)', () => {
    const split = coinFirstSplit(
      b({ coins: 10, grainKg: 150, cows: 1 }),
      [village('a', b({ grainKg: 1_000, cows: 3, coins: 40 }))],
      suggestSplit,
    );
    // 10 mincí řádek mincí, 30 mincí = 90 kg obilí; kráva zbožím
    expect(split.a).toMatchObject({ coins: 40, grainKg: 60 });
    expect(split.a!.cattle.cows).toBe(1);
  });

  it('kusové zboží jen po celých kusech: 2 krávy, 10 mincí – jedna za 7 mincí, druhá zbožím', () => {
    const split = coinFirstSplit(
      b({ cows: 2 }),
      [village('a', b({ cows: 3, coins: 10 }), PLAIN)],
      suggestSplit,
    );
    expect(split.a).toMatchObject({ coins: 7 });
    expect(split.a!.cattle.cows).toBe(1);
  });

  it('víc vsí: mince v pořadí rodu, každá za ceny svého trhu', () => {
    const split = coinFirstSplit(
      b({ coins: 20, grainKg: 150 }),
      [village('a', b({ grainKg: 500, coins: 10 })), village('b', b({ grainKg: 500, coins: 40 }))],
      suggestSplit,
    );
    // a: 10 mincí na řádek mincí; b: 10 na řádek mincí, 30 za 90 kg obilí; 60 kg zbožím
    expect(split.a!.coins + split.b!.coins).toBe(50);
    expect(split.a!.grainKg + split.b!.grainKg).toBe(60);
  });

  it('správce (spareSplit): zboží nad přebytek nepošle, mince platí napřed', () => {
    const split = coinFirstSplit(
      b({ grainKg: 150 }),
      [village('a', b({ grainKg: 10, coins: 40 }))],
      spareSplit,
    );
    expect(split.a).toMatchObject({ coins: 40, grainKg: 10 });
  });
});

describe('levyParts a levyShort – splněno podle hodnoty', () => {
  const sender = (bundle: MacroBundle, prices: LevyCoinPrices = DEAR) => ({
    id: 'a',
    bundle,
    prices,
  });

  it('předvyplněné odeslání je splněné, řádek nese mince a zaplacené zboží', () => {
    const parts = levyParts(b({ grainKg: 150 }), [sender(b({ grainKg: 30, coins: 40 }))]);
    expect(parts).toEqual([
      { good: 'grainKg', sent: 30, agreed: 150, coins: 40, byCoins: 120 },
      { good: 'coins', sent: 40, agreed: 0 },
    ]);
    expect(levyShort(parts)).toBe(false);
  });

  it('míň mincí i zboží je neplnění; ves bez mincí jako dosud', () => {
    expect(levyShort(levyParts(b({ grainKg: 150 }), [sender(b({ grainKg: 20, coins: 40 }))]))).toBe(
      true,
    );
    const plain = levyParts(b({ grainKg: 150 }), [sender(b({ grainKg: 150 }))]);
    expect(plain).toEqual([{ good: 'grainKg', sent: 150, agreed: 150 }]);
    expect(levyShort(plain)).toBe(false);
  });

  it('domluvené mince se nedají nahradit zbožím; mince za zboží nejdou na řádek mincí', () => {
    const parts = levyParts(b({ coins: 10, grainKg: 30 }), [sender(b({ grainKg: 60, coins: 5 }))]);
    expect(levyShort(parts)).toBe(true);
    const ok = levyParts(b({ coins: 10, grainKg: 30 }), [sender(b({ coins: 20 }))]);
    // 10 mincí řádek, 10 mincí = 30 kg obilí
    expect(ok.find((p) => p.good === 'grainKg')).toMatchObject({ coins: 10, byCoins: 30 });
    expect(levyShort(ok)).toBe(false);
  });

  it('seno mincemi zaplatit nejde', () => {
    expect(levyShort(levyParts(b({ hayKg: 100 }), [sender(b({ coins: 100 }))]))).toBe(true);
  });
});

describe('repaidValue – splátka stejně jako dávka', () => {
  const sender = (bundle: MacroBundle, prices: LevyCoinPrices = DEAR) => ({
    id: 'a',
    bundle,
    prices,
  });
  const grain = b({ grainKg: 150 });

  it('40 mincí a 30 kg obilí splatí 150 kg obilí', () => {
    expect(repaidValue(grain, [sender(b({ grainKg: 30, coins: 40 }))])).toBeCloseTo(150);
  });

  it('mince navíc za cenu obilí na trhu vsi; jiné zboží podle hodnoty', () => {
    // 45 mincí: 40 za 120 kg, 5 navíc × 3 kg
    expect(repaidValue(grain, [sender(b({ grainKg: 30, coins: 45 }))])).toBeCloseTo(165);
    // kráva místo obilí platí hodnotou (600 kg), mince nic
    expect(repaidValue(grain, [sender(b({ cows: 1 }))])).toBeCloseTo(600);
  });

  it('ves bez mincí jako dosud', () => {
    expect(repaidValue(grain, [sender(b({ grainKg: 100 }))])).toBeCloseTo(100);
  });
});
