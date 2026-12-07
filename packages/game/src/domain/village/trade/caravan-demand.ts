// Kupec dálkové karavany s dílem měšce (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 5,
// 6 a 12; markets.md – Kupecká karavana, body 3 a 4 – Martin 6. 12. 2026: „Ano takhle to zní
// dobře“, „Ano, rozděl měšec na zastávky“). Karavana dá kupcům ve vsi díl měšce (`caravanCoins`,
// mince v ruce `goods.coins`): kupec z něj platí napřed jídlo na cestu a seno (nutnost), zbytek dílu
// dělí mezi zboží ze seznamu `MERCHANTS.wants` váhou seznam × výchozí cena a za každé zboží dá
// nejvýš svůj díl bez toho, co za něj už zaplatil – za dvojnásobnou cenu koupí polovinu, s prázdným
// měšcem nic. Ceny tvoří jen nabídka a poptávka (bod 4 – Martin: pevná vnější cena „to je
// nesmysl“). Kupec bez dílu (jízdní řád, stav z doby před dílem) platí dál z měšce bez dna
// (`merchantDemand`). Čisté funkce, vstup nemění.
import { MERCHANTS } from '../rules';
import type { MarketPrices, MarketTrade, MarketVisitor, TradeGood, TradeGoods } from '../types';
import { COIN_GOOD, TRADE_GOODS } from './goods';
import type { CoinPayment } from './market-coins';
import { coinPriceOf, initialPrice } from './market-prices';
import { merchantDemand } from './merchants';

/** Seznam kupce – zboží, mezi které dělí díl (zlato, med, víno, vosk, kožešiny, otroci). */
const LIST: TradeGoods = MERCHANTS.wants;
const LIST_GOODS: readonly TradeGood[] = TRADE_GOODS.filter((good) => (LIST[good] ?? 0) > 0);

/** Hodnota seznamu za výchozí ceny (mince) – jmenovatel vah dílu. */
const LIST_VALUE = LIST_GOODS.reduce(
  (sum, good) => sum + (LIST[good] ?? 0) * initialPrice(good),
  0,
);

/** Váha zboží ze seznamu v dílu: seznam × výchozí cena ÷ hodnota seznamu (součet vah je 1). */
function listWeight(good: TradeGood): number {
  return ((LIST[good] ?? 0) * initialPrice(good)) / LIST_VALUE;
}

/** Jídlo na cestu a seno – zboží mimo seznam (obilí, luštěniny, maso, sýr, seno). */
function isTripFood(good: TradeGood): boolean {
  return !((LIST[good] ?? 0) > 0);
}

/**
 * Mince, které kupec karavany ještě smí dát za zboží ze seznamu (plán kupecké ekonomiky –
 * Rozhodnutí plánu 5): z dílu `caravanCoins` napřed odejde, co zaplatil za jídlo na cestu a seno
 * (`paid` zboží mimo seznam), a `reserve` – dnešní jídlo za cenu dne (`caravanDemand`); zbytek
 * připadne zboží váhou seznam × výchozí cena bez toho, co za zboží už zaplatil (`paid`), nejvýš
 * mince v ruce bez `reserve`. Kupec bez dílu, s dílem 0 nebo bez mincí v ruce – nic. Jen kladné
 * položky v pořadí `TRADE_GOODS`.
 */
export function caravanBudget(visitor: MarketVisitor, reserve = 0): TradeGoods {
  const budget: TradeGoods = {};
  const coins = visitor.caravanCoins ?? 0;
  const paid = visitor.paid ?? {};
  const food = TRADE_GOODS.reduce((sum, g) => sum + (isTripFood(g) ? (paid[g] ?? 0) : 0), 0);
  const share = coins - food - reserve;
  const inHand = (visitor.goods[COIN_GOOD] ?? 0) - reserve;
  if (!(share > 0) || !(inHand > 0)) return budget;
  for (const good of LIST_GOODS) {
    const amount = Math.min(inHand, share * listWeight(good) - (paid[good] ?? 0));
    if (amount > 0) budget[good] = amount;
  }
  return budget;
}

/**
 * Poptávka kupce karavany s dílem měšce za ceny trhu `prices` a hladinu `level` (plán kupecké
 * ekonomiky – Rozhodnutí plánu 5): jídlo na cestu a seno jako u kupce bez dna (`merchantDemand` –
 * zbytek seznamu nad `MERCHANTS.wants`; co kupec ze zboží koupil, připadne napřed na jídlo), ostatní
 * zboží ze seznamu rozpočet ÷ cena dne v mincích (`caravanBudget`, `coinPriceOf` – zlato pevnou
 * cenou). Dnešní jídlo mimo seznam (obilí, seno…) za cenu dne ubere dílu napřed. Víno a med na
 * cestu kupec platí z dílu vína a medu – chce jich aspoň tolik, kolik na cestu potřebuje (návrh
 * Clauda). Jen kladné položky v pořadí `TRADE_GOODS`; mince nikdy.
 */
export function caravanDemand(
  visitor: MarketVisitor,
  prices: MarketPrices | undefined,
  level: number,
): TradeGoods {
  // jídlo na cestu a seno – co je na seznamu kupce nad seznam zboží
  const tripLeft: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    const left = (visitor.wants[good] ?? 0) - (LIST[good] ?? 0);
    if (left > 0) tripLeft[good] = left;
  }
  const food = merchantDemand(tripLeft, visitor.bought, prices);
  const reserve = TRADE_GOODS.reduce(
    (sum, good) =>
      sum + (isTripFood(good) ? (food[good] ?? 0) * coinPriceOf(prices, level, good) : 0),
    0,
  );
  const budget = caravanBudget(visitor, reserve);
  const demand: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    if (good === COIN_GOOD) continue;
    const coins = budget[good] ?? 0;
    const listed = coins > 0 ? coins / coinPriceOf(prices, level, good) : 0;
    const amount = Math.max(food[good] ?? 0, listed);
    if (amount > 0) demand[good] = amount;
  }
  return demand;
}

/**
 * Mince, které kupci karavany zaplatili po zboží v mincovní fázi (vstup nemění): platba dvojice
 * kupec → prodávající (`payments`) se rozdělí mezi zboží, které od něj kupec koupil (`trades`),
 * poměrem množství × cena v mincích (`price`) – součet po zboží je celá platba i s mincí nahoru
 * (návrh Clauda). Klíč kupce → zaplacené po zboží; jen kupci z `merchants`.
 */
export function caravanPayments(
  merchants: ReadonlySet<string>,
  trades: readonly MarketTrade[],
  payments: readonly CoinPayment[],
  price: (good: TradeGood) => number,
): Map<string, TradeGoods> {
  const paid = new Map<string, TradeGoods>();
  for (const { buyer, seller, coins } of payments) {
    if (!merchants.has(buyer) || !(coins > 0)) continue;
    const goods = trades.filter((t) => t.buyer === buyer && t.seller === seller);
    const value = goods.reduce((sum, t) => sum + t.amount * price(t.good), 0);
    if (!(value > 0)) continue;
    const into = paid.get(buyer) ?? {};
    for (const { good, amount } of goods) {
      into[good] = (into[good] ?? 0) + (coins * amount * price(good)) / value;
    }
    paid.set(buyer, into);
  }
  return paid;
}

/** Přičte zaplacené po zboží kupci (mutuje `visitor.paid`; bez kladné položky nic). */
export function addPaid(visitor: MarketVisitor, paid: TradeGoods): void {
  for (const good of TRADE_GOODS) {
    const coins = paid[good] ?? 0;
    if (!(coins > 0)) continue;
    const into = (visitor.paid ??= {});
    into[good] = (into[good] ?? 0) + coins;
  }
}
