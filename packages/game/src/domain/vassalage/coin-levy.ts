import { coinPriceOf } from '../village/trade/market-prices';
import type { VillageMarket } from '../village/types';
import {
  LEVY_GOODS,
  bundleOfAmounts,
  flattenBundle,
  sumBundles,
  type LevyAmounts,
  type LevyGood,
  type LevyPart,
} from './levy';
import { coinsOf, type MacroBundle } from './macro';
import { VASSALAGE } from './rules-vassalage';

// Napřed mince (vassalage.md – Makrokomodity, Napřed mince; Martin 5. 12. 2026 „b“): domluvený
// řádek dávky ze zboží je hodnota – ves ho 1. 11. zaplatí napřed mincemi za cenu toho zboží v mincích
// na trhu vsi (cena dne), dokud mince stačí, a zbytek zbožím. Podrobnosti návrh Clauda: mincemi jen
// zboží s cenou na trhu (`VASSALAGE.coinFirst.goods`), domluvený řádek mincí má přednost, vsi platí
// v pořadí rodu a řádky v pořadí dialogu. Stejné počítání dává předvyplnění dialogu
// (`coinFirstSplit`) i kontrolu po odeslání (`levyParts`) – předvyplněné odeslání je vždy splněné.

/** Řádek Odvodů, který ves smí zaplatit mincemi. */
export type CoinPaidGood = keyof typeof VASSALAGE.coinFirst.goods;

/** Řádky placené mincemi v pořadí dialogu Odvody (`LEVY_GOODS`). */
export const COIN_PAID_GOODS: readonly CoinPaidGood[] = LEVY_GOODS.filter(
  (good): good is CoinPaidGood => good in VASSALAGE.coinFirst.goods,
);

/** Cena řádku v mincích na trhu jedné vsi – za kg, kus, l, m³ nebo g (cena dne). */
export type LevyCoinPrices = Partial<Record<CoinPaidGood, number>>;

/** Technická mez, ne pravidlo: šum plovoucí čárky při dělení mincí cenou. */
const EPSILON = 1e-9;

/**
 * Ceny řádků Odvodů na trhu vsi: cena × hladina (`coinPriceOf`); trh bez zápisu (nikdo na něm ještě
 * nebyl) má výchozí ceny a hladinu 1.
 */
export function levyCoinPrices(
  market: Pick<VillageMarket, 'prices' | 'level'> | undefined,
): LevyCoinPrices {
  const out: LevyCoinPrices = {};
  for (const good of COIN_PAID_GOODS) {
    out[good] = coinPriceOf(market?.prices, market?.level ?? 1, VASSALAGE.coinFirst.goods[good]);
  }
  return out;
}

/** Ves, která platí mincemi: kolik mincí smí dát a ceny jejího trhu. */
export interface LevyCoinPayer {
  id: string;
  coins: number;
  prices: LevyCoinPrices;
}

/** Co zaplatily mince (po vsích a po řádcích). */
export interface LevyCoinPayment {
  /** Mince na domluvený řádek mincí, po vsích. */
  coinRow: Record<string, number>;
  /** Mince, které zaplatily řádky zboží, po vsích. */
  forGoods: Record<string, number>;
  /** Mince, které vsi zbyly. */
  left: Record<string, number>;
  /** Po řádcích zboží: kolik mincí za řádek vsi daly a kolik zboží tím zaplatily. */
  rows: Partial<Record<CoinPaidGood, { coins: number; units: number }>>;
}

/** Nejmenší díl řádku, který mince zaplatí: obilí po desetinách kg, ostatní po kusu. */
function stepOf(good: CoinPaidGood): number {
  return good === 'grainKg' ? VASSALAGE.coinFirst.grainStepKg : 1;
}

/** Množství řádku bez šumu plovoucí čárky (3 × 0,1 kg = 0,3 kg, ne 0,300…04). */
function clean(amount: number): number {
  return Math.round(amount * 1e6) / 1e6;
}

/**
 * Napřed mince: mince vsí (v pořadí `payers`) jdou nejdřív na domluvený řádek mincí `coinsAgreed`,
 * zbytek platí řádky `owed` v pořadí dialogu za ceny trhu té vsi – celé díly řádku (`stepOf`),
 * mincí zaokrouhleno nahoru (ves nikdy nedá víc mincí, než má). Řádek bez ceny zůstane zboží.
 */
export function payWithCoins(
  coinsAgreed: number,
  owed: Partial<Record<LevyGood, number>>,
  payers: readonly LevyCoinPayer[],
): LevyCoinPayment {
  const coinRow: Record<string, number> = {};
  const forGoods: Record<string, number> = {};
  const left: Record<string, number> = {};
  let rowLeft = Math.max(0, coinsAgreed);
  for (const payer of payers) {
    const coins = Math.max(0, Math.floor(payer.coins + EPSILON));
    const take = Math.min(rowLeft, coins);
    coinRow[payer.id] = take;
    forGoods[payer.id] = 0;
    left[payer.id] = coins - take;
    rowLeft -= take;
  }
  const remaining = new Map(COIN_PAID_GOODS.map((good) => [good, Math.max(0, owed[good] ?? 0)]));
  const rows: LevyCoinPayment['rows'] = {};
  for (const payer of payers) {
    for (const good of COIN_PAID_GOODS) {
      const price = payer.prices[good] ?? 0;
      const want = remaining.get(good) ?? 0;
      const coins = left[payer.id] ?? 0;
      if (price <= 0 || want <= EPSILON || coins <= 0) continue;
      const step = stepOf(good);
      const unitCoins = step * price;
      const coinsFor = (n: number): number => Math.ceil(n * unitCoins - EPSILON);
      let n = Math.min(Math.floor(want / step + EPSILON), Math.floor(coins / unitCoins + EPSILON));
      while (n > 0 && coinsFor(n) > coins) n--;
      if (n <= 0) continue;
      const paid = coinsFor(n);
      const units = clean(n * step);
      left[payer.id] = coins - paid;
      forGoods[payer.id] = (forGoods[payer.id] ?? 0) + paid;
      remaining.set(good, clean(Math.max(0, want - units)));
      const row = rows[good] ?? { coins: 0, units: 0 };
      rows[good] = { coins: row.coins + paid, units: clean(row.units + units) };
    }
  }
  return { coinRow, forGoods, left, rows };
}

/** Ves rodu při předvyplnění: přebytek (výhled) a ceny jejího trhu. */
export interface CoinFirstVillage {
  id: string;
  spare: MacroBundle;
  prices: LevyCoinPrices;
}

/** Předvyplnění zboží po vsích (`suggestSplit` hráči, `spareSplit` správci). */
export type LevySplitFn = (
  agreed: MacroBundle,
  villages: readonly { id: string; spare: MacroBundle }[],
) => Record<string, MacroBundle>;

/**
 * Předvyplněné rozdělení napřed mincemi: mince vsí (výhled – všechny mince) zaplatí domluvený řádek
 * mincí a pak řádky zboží (`payWithCoins`); co mince nepokryjí, rozdělí `splitOf` podle přebytku
 * zboží jako dosud. Ves bez mincí odvede jako dosud. Mince ve svazku vsi = řádek mincí + mince za
 * zboží; řádky zboží jsou o zaplacené mincemi menší.
 */
export function coinFirstSplit(
  agreed: MacroBundle,
  villages: readonly CoinFirstVillage[],
  splitOf: LevySplitFn,
): Record<string, MacroBundle> {
  const want = flattenBundle(agreed);
  const payment = payWithCoins(
    want.coins,
    want,
    villages.map((v) => ({ id: v.id, coins: coinsOf(v.spare), prices: v.prices })),
  );
  const rest: LevyAmounts = { ...want };
  const rowCoins = Object.values(payment.coinRow).reduce((a, b) => a + b, 0);
  rest.coins = Math.max(0, want.coins - rowCoins);
  for (const good of COIN_PAID_GOODS) {
    rest[good] = clean(Math.max(0, want[good] - (payment.rows[good]?.units ?? 0)));
  }
  const goods = splitOf(
    bundleOfAmounts(rest),
    villages.map((v) => ({ id: v.id, spare: { ...v.spare, coins: payment.left[v.id] ?? 0 } })),
  );
  const out: Record<string, MacroBundle> = {};
  for (const v of villages) {
    const part = goods[v.id] ?? bundleOfAmounts(sumBundles([]));
    const coins = (payment.coinRow[v.id] ?? 0) + (payment.forGoods[v.id] ?? 0);
    out[v.id] = { ...part, coins: coinsOf(part) + coins };
  }
  return out;
}

/** Ves, která odvedla: co poslala a ceny jejího trhu. */
export interface LevyCoinSender {
  id: string;
  bundle: MacroBundle;
  prices: LevyCoinPrices;
}

/** Co ves poslala, rozdělené na mince za zboží a zbytek (kontrola splnění a hodnota splátky). */
export interface LevySettlement {
  parts: LevyPart[];
  payment: LevyCoinPayment;
}

/**
 * Odvedené proti domluvenému napřed mincemi: chybějící zboží řádků (`agreed` − odeslané) zaplatí
 * odeslané mince vsí v pořadí `senders` stejně jako předvyplnění (`payWithCoins`). Řádky jsou
 * domluvené nebo odeslané; řádek zboží zaplacený mincemi nese `coins` a `byCoins`.
 */
export function settleLevy(
  agreed: MacroBundle,
  senders: readonly LevyCoinSender[],
): LevySettlement {
  const want = flattenBundle(agreed);
  const sent = sumBundles(senders.map((s) => s.bundle));
  const owed: Partial<Record<LevyGood, number>> = {};
  for (const good of COIN_PAID_GOODS) owed[good] = Math.max(0, want[good] - sent[good]);
  const payment = payWithCoins(
    want.coins,
    owed,
    senders.map((s) => ({ id: s.id, coins: coinsOf(s.bundle), prices: s.prices })),
  );
  const parts = LEVY_GOODS.filter((good) => want[good] > 0 || sent[good] > 0).map((good) => {
    const row = (payment.rows as Partial<Record<LevyGood, { coins: number; units: number }>>)[good];
    const part: LevyPart = { good, sent: sent[good], agreed: want[good] };
    return row && row.coins > 0 ? { ...part, coins: row.coins, byCoins: row.units } : part;
  });
  return { parts, payment };
}

/** Řádky Odvodů po odeslání (kronika, upozornění) – `settleLevy` bez rozpisu mincí. */
export function levyParts(agreed: MacroBundle, senders: readonly LevyCoinSender[]): LevyPart[] {
  return settleLevy(agreed, senders).parts;
}

/** Technická mez porovnání odvedeného s domluveným (desetiny kg obilí). */
const SHORT_EPSILON = 1e-6;

/**
 * Odvedl míň, než bylo domluveno? Řádek zboží je splněný, když zboží a díl zaplacený mincemi dají
 * domluvené; řádek mincí, když mince bez těch za zboží dají domluvené mince.
 */
export function levyShort(parts: readonly LevyPart[]): boolean {
  const forGoods = parts.reduce((sum, p) => sum + (p.coins ?? 0), 0);
  return parts.some((p) =>
    p.good === 'coins'
      ? p.sent - forGoods < p.agreed - SHORT_EPSILON
      : p.sent + (p.byCoins ?? 0) < p.agreed - SHORT_EPSILON,
  );
}
