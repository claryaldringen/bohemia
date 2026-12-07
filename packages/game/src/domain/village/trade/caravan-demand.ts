// Kupec dálkové karavany s dílem měšce (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 5,
// 6 a 12; markets.md – Kupecká karavana, body 3 a 4 – Martin 6. 12. 2026: „Ano takhle to zní
// dobře“, „Ano, rozděl měšec na zastávky“). Karavana dá kupcům ve vsi díl měšce (`caravanCoins`,
// mince v ruce `goods.coins`): kupec z něj platí napřed jídlo na cestu a seno (nutnost), zbytek dílu
// dělí mezi zboží ze seznamu `MERCHANTS.wants` váhou seznam × výchozí cena a za každé zboží dá
// nejvýš svůj díl bez toho, co za něj už zaplatil – za dvojnásobnou cenu koupí polovinu, s prázdným
// měšcem nic. Ceny tvoří jen nabídka a poptávka (bod 4 – Martin: pevná vnější cena „to je
// nesmysl“). Kupec bez dílu (jízdní řád, stav z doby před dílem) platí dál z měšce bez dna
// (`merchantDemand`). Díl nosnosti zastávky (`capacityKg` – Rozhodnutí plánu 10; markets.md – Kupecká
// karavana, bod 1, Martin 6. 12. 2026: „snaží se tedy naložit to nejdražší vůči objemu či
// hmotnosti“) krátí zboží ze seznamu, které něco váží, v pořadí cena dne na kg. Čisté funkce, vstup
// nemění (kromě `addPaid` a `loadBought`).
import { MERCHANTS, TRADE_GOOD_VALUES } from '../rules';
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
 * Clauda). S dílem nosnosti (`capacityKg`) krátí náklad zboží, které něco váží (`withinCapacity`;
 * `supply` – co je na trhu ke koupi). Jen kladné položky v pořadí `TRADE_GOODS`; mince nikdy.
 */
export function caravanDemand(
  visitor: MarketVisitor,
  prices: MarketPrices | undefined,
  level: number,
  supply?: TradeGoods,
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
  const listed: TradeGoods = {};
  for (const good of LIST_GOODS) {
    const coins = budget[good] ?? 0;
    if (coins > 0) listed[good] = coins / coinPriceOf(prices, level, good);
  }
  const loaded = withinCapacity(visitor, listed, food, prices, level, supply);
  const demand: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    if (good === COIN_GOOD) continue;
    const amount = Math.max(food[good] ?? 0, loaded[good] ?? 0);
    if (amount > 0) demand[good] = amount;
  }
  return demand;
}

/** Zboží ze seznamu, které něco váží (med, víno, vosk, kožešiny) – zlato a otroci nosnost neberou. */
const WEIGHTY_GOODS: readonly TradeGood[] = LIST_GOODS.filter(
  (good) => TRADE_GOOD_VALUES[good].carryKg > 0,
);

/**
 * Poptávka zboží ze seznamu `listed` zkrácená dílem nosnosti zastávky (plán kupecké ekonomiky –
 * Rozhodnutí plánu 10; vstup nemění): volno = `capacityKg` − váha naloženého (`loaded`); zboží, které něco váží,
 * dostane volno v pořadí cena dne v mincích ÷ `carryKg` sestupně (shoda – pořadí `TRADE_GOODS`) –
 * kupec naloží napřed to nejdražší vůči váze. Z volna ubere jen to, co může koupit – nejvýš
 * `supply` bez jídla na cestu (návrh Clauda: 5 kg vosku na trhu nezablokuje nosnost 10 kg, zbytek
 * dostane med); chce-li zboží víc, než ho na trhu je, chce ho dál (cena dne). Jídlo na cestu
 * (`food` – víno a med na příděl) nosnost neubírá, sní se cestou: krátí se jen náklad nad něj.
 * Zlato a otroci nic neváží. Kupec bez dílu nosnosti – `listed` beze změny.
 */
function withinCapacity(
  visitor: MarketVisitor,
  listed: TradeGoods,
  food: TradeGoods,
  prices: MarketPrices | undefined,
  level: number,
  supply: TradeGoods | undefined,
): TradeGoods {
  if (visitor.capacityKg === undefined) return listed;
  let free = Math.max(0, visitor.capacityKg - loadedKgOf(visitor));
  const perKg = (good: TradeGood): number =>
    coinPriceOf(prices, level, good) / TRADE_GOOD_VALUES[good].carryKg;
  const order = [...WEIGHTY_GOODS].sort((a, b) => perKg(b) - perKg(a));
  const loaded: TradeGoods = { ...listed };
  for (const good of order) {
    const trip = food[good] ?? 0;
    const cargo = (listed[good] ?? 0) - trip;
    if (!(cargo > 0)) continue;
    const kg = TRADE_GOOD_VALUES[good].carryKg;
    const fits = Math.min(cargo, free / kg);
    const takes = supply ? Math.min(fits, Math.max(0, (supply[good] ?? 0) - trip)) : fits;
    free -= takes * kg;
    if (fits >= cargo) continue;
    if (trip + fits > 0) loaded[good] = trip + fits;
    else delete loaded[good];
  }
  return loaded;
}

/** Kolik kg kupec karavany za pobyt naložil (`loaded` × `carryKg`; zlato a otroci nic neváží). */
function loadedKgOf(visitor: MarketVisitor): number {
  let kg = 0;
  for (const good of WEIGHTY_GOODS)
    kg += (visitor.loaded?.[good] ?? 0) * TRADE_GOOD_VALUES[good].carryKg;
  return kg;
}

/**
 * Kupec karavany koupil `amount` zboží `good` (mutuje `visitor.loaded`; volá `settleTrades` před
 * ubráním ze seznamu): koupené připadne napřed na jídlo na cestu, které ještě shání (seznam nad
 * `MERCHANTS.wants`), zbytek zboží ze seznamu naloží do nákladu karavany (`loaded` – váha ubírá díl
 * nosnosti, zlato a otroci nic neváží; plán kupecké ekonomiky 2026-12-06, Úloha 3b – do nákladu
 * karavany jde jen naložené, jídlo na cestu kupci snědí). Kupec bez dílu měšce (`caravanCoins`)
 * nic nepočítá.
 */
export function loadBought(visitor: MarketVisitor, good: TradeGood, amount: number): void {
  if (visitor.caravanCoins === undefined || !LIST_GOODS.includes(good)) return;
  const trip = Math.max(0, (visitor.wants[good] ?? 0) - (LIST[good] ?? 0));
  const cargo = amount - trip;
  if (!(cargo > 0)) return;
  const loaded = (visitor.loaded ??= {});
  loaded[good] = (loaded[good] ?? 0) + cargo;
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
