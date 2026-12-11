// Obchod skupiny ve vsi – ceny dne, nabídka vsi a rozdíl v mincích (groups.md – Obchod skupiny ve
// vsi, Rozhodnutí plánu 2, 4, 5 a 6 – návrh Clauda; plán 2026-12-11-group-trade.md, Úloha 2).
// Podklady jsou tytéž jako u trhu ve vsi, jen bez tržního dne a bez zápočtu stran: `marketStance`
// (nabídka a poptávka vsi nad vlastní potřebu a pojistku obilí), `coinPriceOf` (cena × hladina
// trhu hostitele) a zaokrouhlení mincovní fáze (`market-coins.ts` – kupující platí celé mince
// nahoru jako cizí kupec, prodávající ves dostane celé mince dolů, šum `NOISE`). Jedna cena dne
// pro prodej i nákup; kg se dělí, kus je celý. Čisté funkce, stav vsi nemění.
import { TRADE_GOOD_VALUES } from '../rules';
import type { TradeGood, TradeGoods, VillageState } from '../types';
import { GOLD_GOOD, TRADE_GOODS, isPieceGood, isPeopleGood } from './goods';
import { coinPriceOf } from './market-prices';
import { marketStance } from './market-stance';

/** Technická mez, ne pravidlo: šum plovoucí čárky (jako v `market-coins.ts`). */
const NOISE = 1e-9;

/** Proč se obchod skupiny odmítl (věty pro hráče skládá web). */
export type GroupTradeRefusal =
  'bad-order' | 'nothing-offered' | 'not-sold' | 'not-bought' | 'host-no-coins';

/** Objednávka: `give` – co skupina dává, `wants` – co chce dostat. */
export interface GroupTradeOrder {
  give: TradeGoods;
  wants: TradeGoods;
}

/** Nabídka vsi dne `day`: ceny, co ves prodá a koupí, kolik mincí má k výplatě. */
export interface GroupTradeOffer {
  /** Cena za kg nebo kus v mincích (cena × hladina trhu hostitele) – každé zboží skupiny. */
  prices: TradeGoods;
  /** Co ves prodá (nejvýš) – `marketStance.offer` jen se zbožím skupiny. */
  sells: TradeGoods;
  /** Co ves koupí (nejvýš) – `marketStance.wants` jen se zbožím skupiny. */
  buys: TradeGoods;
  /** Mince vsi k výplatě (celé kusy). */
  coins: number;
}

export type GroupTradeQuote =
  { ok: true; payCoins: number; receiveCoins: number } | { ok: false; reason: GroupTradeRefusal };

/**
 * Zboží, kterým skupina obchoduje: to, co unese (`carryKg` > 0), v pořadí `TRADE_GOODS`, bez lidí,
 * dobytka, koní, vozů, zlata, mincí (neváží, skupina je nenese – bod 3) a sena (skupiny píci
 * nepotřebují).
 */
export function groupTradeGoods(): readonly TradeGood[] {
  return TRADE_GOODS.filter(
    (good) => TRADE_GOOD_VALUES[good].carryKg > 0 && good !== 'hay' && good !== GOLD_GOOD,
  ).filter((good) => !isPeopleGood(good) && good !== 'coins');
}

const GROUP_GOODS: readonly TradeGood[] = groupTradeGoods();

/**
 * Ceny dne, nabídka a poptávka vsi `host` v den `day` – `marketStance` omezená na zboží skupiny,
 * ceny `coinPriceOf` z trhu hostitele (ves bez trhu – výchozí cena, hladina 1).
 */
export function groupTradeOffer(host: VillageState, day: number): GroupTradeOffer {
  const stance = marketStance(host, day);
  const prices: TradeGoods = {};
  const sells: TradeGoods = {};
  const buys: TradeGoods = {};
  for (const good of GROUP_GOODS) {
    prices[good] = coinPriceOf(host.market?.prices, host.market?.level ?? 1, good);
    const sell = stance.offer[good] ?? 0;
    if (sell > 0) sells[good] = sell;
    const buy = stance.wants[good] ?? 0;
    if (buy > 0) buys[good] = buy;
  }
  return { prices, sells, buys, coins: Math.max(0, Math.floor(host.coins ?? 0)) };
}

/** Je množství platné – kladné, konečné a u kusového zboží celé? Nula se přeskakuje. */
function validAmount(good: TradeGood, amount: number): boolean {
  if (!Number.isFinite(amount) || amount < 0) return false;
  return !isPieceGood(good) || Math.abs(amount - Math.round(amount)) <= NOISE;
}

/** Zboží objednávky `goods` jen s kladným množstvím; null – cizí zboží nebo neplatné množství. */
function cleaned(goods: TradeGoods): TradeGoods | null {
  const out: TradeGoods = {};
  for (const [key, amount] of Object.entries(goods) as [TradeGood, number][]) {
    if (amount === undefined) continue;
    if (!TRADE_GOODS.includes(key)) return null;
    if (!Number.isFinite(amount) || amount < 0) return null;
    if (amount === 0) continue;
    if (!GROUP_GOODS.includes(key) || !validAmount(key, amount)) return null;
    out[key] = amount;
  }
  return out;
}

/**
 * Rozdíl v mincích objednávky `order` u vsi `host` v den `day`; `carried` je to, co skupina nese
 * (včetně jídla na cestu – Martin smí vetovat, návrh Clauda 11. 12. 2026: hlad je důsledek volby
 * hráče). Jedna cena dne: Σ nákup − Σ prodej; platí-li rod, nahoru na celé mince (`payCoins`),
 * platí-li ves, dolů (`receiveCoins`) a nejvýš do jejích mincí (`host-no-coins`). Prodej, za který
 * by ves po zaokrouhlení nedala ani minci a skupina nic nekupuje, se neobchoduje (`bad-order`).
 * Stav `host` nemění.
 */
export function quoteGroupTrade(
  host: VillageState,
  day: number,
  order: GroupTradeOrder,
  carried: TradeGoods,
): GroupTradeQuote {
  return quoteGroupTradeOffer(groupTradeOffer(host, day), order, carried);
}

/**
 * Totéž nad hotovou nabídkou vsi (`groupTradeOffer`): tak počítá rozdíl v mincích náhled v dialogu
 * Obchodu z toho, co vrátil server, stejnou funkcí jako krok výpravy (bez stavu vsi v prohlížeči).
 */
export function quoteGroupTradeOffer(
  offer: GroupTradeOffer,
  order: GroupTradeOrder,
  carried: TradeGoods,
): GroupTradeQuote {
  const refuse = (reason: GroupTradeRefusal): GroupTradeQuote => ({ ok: false, reason });
  const give = cleaned(order.give);
  const wants = cleaned(order.wants);
  if (!give || !wants) return refuse('bad-order');
  const giveGoods = Object.keys(give) as TradeGood[];
  const wantGoods = Object.keys(wants) as TradeGood[];
  if (giveGoods.length + wantGoods.length === 0) return refuse('bad-order');
  if (giveGoods.some((good) => good in wants)) return refuse('bad-order');
  if (giveGoods.some((good) => give[good]! > (carried[good] ?? 0) + NOISE)) {
    return refuse('bad-order');
  }
  if (Object.keys(offer.sells).length + Object.keys(offer.buys).length === 0) {
    return refuse('nothing-offered');
  }
  if (wantGoods.some((good) => wants[good]! > (offer.sells[good] ?? 0) + NOISE)) {
    return refuse('not-sold');
  }
  if (giveGoods.some((good) => give[good]! > (offer.buys[good] ?? 0) + NOISE)) {
    return refuse('not-bought');
  }
  const worth = (goods: TradeGoods, keys: TradeGood[]): number =>
    keys.reduce((sum, good) => sum + goods[good]! * offer.prices[good]!, 0);
  const diff = worth(wants, wantGoods) - worth(give, giveGoods);
  if (diff > NOISE) return { ok: true, payCoins: Math.ceil(diff - NOISE), receiveCoins: 0 };
  const receive = Math.floor(-diff + NOISE);
  if (receive > offer.coins) return refuse('host-no-coins');
  if (receive === 0 && wantGoods.length === 0) return refuse('bad-order');
  return { ok: true, payCoins: 0, receiveCoins: receive };
}
