// Cizí kupci ve vsi u stezky (markets.md – Rozhodnutí plánu 4, body 3 a 5 – návrh Clauda, čísla
// v rules-merchants.ts). Kupec je tržní den ve vsi, ne karavana posouvaná světem: v den plánu
// (`merchantVisits` ze zastávek vsi) přijede na trh jako návštěvník bez domovské vsi, obchoduje
// v zápočtech i v mincovní fázi, na rušném trhu zůstane déle a odjede bez pošty (`departVisitors`
// v market.ts). Zbroj vznikne jen jeho příjezdem; co mu zbude a co koupil, zanikne jen jeho odjezdem
// – i z trhu vsi, která zanikla (`merchantsLeave`). Mince kupec nedrží: platí z měšce bez dna, takže
// jeho platbou mince vznikají a platbou jemu zanikají (markets.md – Měšec kupců bez dna, bod 1;
// `coinPhase` a `payCoins` v market.ts) – za drahé zboží ale chce méně (`merchantDemand`, bod 6:
// zákon nabídky a poptávky). Koupení otroci (`boughtPeople`) odjedou s ním ze světa –
// jediný odchod lidí ze světa kromě smrti (markets.md – Rozhodnutí plánu 5, bod 7).
// Příjezd i pobyt (mutují stav jako kroky dne) počítá jen ze stavu vsi a dne, takže výsledek
// nezávisí na kouscích dopočtu.
// Kupci jen z dálkových karavan (plán mostů – Rozhodnutí plánu 11 a 23; Martin 4. 12. 2026: „budou
// se zastavovat v každé vsi na trase“): od dne `merchantsFromInbox` přijede kupec jen se zápisem
// schránky `merchants-arrive` (`caravanMerchantsArrive`), dny před ním dál podle jízdního řádu.
// Mýto zaplacené karavanou přijde zápisem `toll-paid` (`tollPaid`), otočení `caravan-turned`.
// Karavana s morem (plán nákaz 2026-12-04 – Rozhodnutí plánu 9) nakazí tržním dnem domácnost, která
// kupce hostila (`catchPlague` – zavřená ves nic). Zavřená ves (Rozhodnutí plánu 11 –
// village-closed.ts) tržní den s kupci nemá – kupci projedou (mýto platí dál, `tollPaid`).
import { dateOfDayIndex } from '../../calendar';
import type { TidingFact } from '../../world/tidings';
import { DIET, fruitEnergy, honeyEnergy, meatEnergy, wineEnergy } from '../core/diet';
import { applesSpoiled, daysUntilAppleRot } from '../core/food';
import { hearTidings } from '../core/tidings';
import { catchPlague, plagueHostDwelling } from '../disasters/plague';
import { isVillageClosed } from '../disasters/village-closed';
import { legumeEnergy } from '../fields/legumes';
import { DAIRY } from '../livestock/dairy';
import {
  APPLE_FOOD_VALUE,
  CARAVANS,
  FOOD_NEED_KG_PER_YEAR,
  HONEY,
  MARKET,
  MERCHANTS,
  WINE,
} from '../rules';
import { newMarket } from './coin-rate';
import type {
  CaravanHandout,
  ChronicleEvent,
  MarketPrices,
  MarketStance,
  MarketVisitor,
  TradeGood,
  TradeGoods,
  VillageMarket,
  VillageState,
  VillageToll,
  TollPlace,
  TollPlaceYear,
} from '../types';
import {
  COIN_GOOD,
  GOLD_GOOD,
  TRADE_GOODS,
  isCartGood,
  isLivestockGood,
  isPeopleGood,
} from './goods';
import { merchantVisits, nextMerchantVisit } from './merchant-plan';
import { coinPriceOf, initialPrice, priceOf } from './market-prices';
import { marketStance } from './market-stance';
import { addGood, villageGoodStock } from './trade';
import { tripFoodEnergy, tripFoodEnergyPerKg } from './trip-food-owed';

/**
 * Poptávka cizího kupce za ceny trhu `prices` (markets.md – Měšec kupců bez dna, bod 6 – návrh
 * Clauda k Martinovu „zákonu nabídky a poptávky“, 27. 11. 2026): kupec platí z měšce bez dna, ale za
 * drahé zboží chce méně. U zboží s cenou trhu P (bez hladiny, `priceOf`) a výchozí cenou P0
 * (`initialPrice`) chce nejvýš seznam × P0 ÷ P bez toho, co za průjezd už koupil (`bought`), a nejvýš
 * to, co mu ze seznamu zbývá (`wants`) – za výchozí cenu celý seznam, za dvojnásobnou polovinu.
 * Seznam průjezdu je zbytek seznamu a koupené (`MERCHANTS.wants` z příjezdu – stav nic dalšího
 * nenese). Zlato má pevnou cenu (`goldCoinPrice`) a mince cenu nemají – chce jich celý zbytek
 * seznamu. Cena trhu se tak zastaví, kde kupci chtějí právě tolik, kolik je na trhu, a s větší
 * nabídkou klesá (`nextPrices`). Čistá funkce, vstup nemění; jen kladné položky v pořadí `TRADE_GOODS`.
 */
export function merchantDemand(
  wants: TradeGoods,
  bought: TradeGoods,
  prices: MarketPrices | undefined,
): TradeGoods {
  const demand: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    const left = wants[good] ?? 0;
    if (!(left > 0)) continue;
    const had = bought[good] ?? 0;
    // cena pod výchozí není (`nextPrices`) – za výchozí celý zbytek, bez šumu dělení
    const ratio =
      good === GOLD_GOOD || good === COIN_GOOD ? 1 : initialPrice(good) / priceOf(prices, good);
    const amount = ratio >= 1 ? left : Math.min(left, (left + had) * ratio - had);
    if (amount > 0) demand[good] = amount;
  }
  return demand;
}

/**
 * Kupci z jízdního řádu dnes – jen dny před převodem na karavany (`merchantsFromInbox`; chybí =
 * vždy jízdní řád).
 */
function scheduledToday(state: VillageState, day: number): boolean {
  return state.merchantsFromInbox === undefined || day < state.merchantsFromInbox;
}

/**
 * Cizí kupci, kteří dnes přijeli podle jízdního řádu (mutuje stav – krok dne po událostech schránky
 * a před tržním dnem): za každý příjezd plánu `merchantVisits` jeden kupec (`addMerchant`) – jen
 * v dny před převodem na karavany (`merchantsFromInbox`), od něj kupci přijíždějí jen ze schránky
 * (`caravanMerchantsArrive`). Klíč, který na trhu už stojí, se znovu nezaloží; ves bez zastávek
 * stezky ani zavřená ves (`isVillageClosed`) se nezmění.
 */
export function merchantsArrive(state: VillageState, day: number): ChronicleEvent[] {
  if (!scheduledToday(state, day) || isVillageClosed(state)) return [];
  const events: ChronicleEvent[] = [];
  for (const { key } of merchantVisits(state.merchantStops ?? [], day, day)) {
    events.push(...addMerchant(state, day, key));
  }
  return events;
}

/**
 * Kupci dálkové karavany `key` vjeli na mapu vsi (zápis schránky `merchants-arrive` – plán mostů,
 * Rozhodnutí plánu 1, 8 a 23): tržní den jako u kupce z jízdního řádu (`addMerchant`) a k seznamu
 * jídlo pro lidi karavany na `foodDays` dní cesty do druhé další vsi (`caravanFoodPlan` – markets.md,
 * Karavana jí, Jídlo na cestu). Jen od dne
 * převodu (`merchantsFromInbox`) – dny před ním mají kupce z jízdního řádu, ať nepřijedou dvakrát;
 * ves bez převodu zápis přeskočí. Karavana s morem (`plague` – plán nákaz, Rozhodnutí plánu 9)
 * nakazí domácnost, která tržní den hostila (`plagueHostDwelling`, `catchPlague` se zdrojem
 * `caravan`) – jen když kupci na trh opravdu přijeli (klíč, který na trhu už stojí, nic). Zavřená
 * ves (`isVillageClosed` – plán nákaz, Rozhodnutí plánu 11) zápis přeskočí – kupci projedou.
 * Díl zastávky `trade` (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 5, 9 a 10) dostane
 * kupec do ruky (`handOut` – mince `goods.coins` a `caravanCoins`, platí z nich – `caravanDemand`;
 * náklad na prodej nebo držený; díl nosnosti); kupci, který s klíčem na trhu už stojí, se přičte
 * (návrh Clauda – mince karavany se neztratí, vrátí je jedno vyúčtování). Bez `trade` platí kupec
 * z měšce bez dna jako dřív. Zprávy kupců (`tidings` – plán zpráv 2026-12-08, Úloha 2) ves slyší
 * v den tržního dne (`hearTidings`, zdroj `merchants`), i když kupec s klíčem na trhu už stojí;
 * ves, která zápis přeskočí, je neslyší.
 */
export function caravanMerchantsArrive(
  state: VillageState,
  day: number,
  key: string,
  foodDays: number,
  plague = false,
  trade?: CaravanHandout,
  tidings?: readonly TidingFact[],
): ChronicleEvent[] {
  if (scheduledToday(state, day) || isVillageClosed(state)) return [];
  // zprávy kupců (plán zpráv 2026-12-08 – Úloha 2) – kronika je zapíše sama (`hearTidings`)
  if (tidings) hearTidings(state, tidings, day, 'merchants');
  const standing = state.market?.visitors.find((v) => v.key === key);
  if (standing?.merchant && trade) {
    handOut(standing, trade, state.market?.prices, state.market?.level ?? 1);
  }
  const fresh = standing === undefined;
  const events = addMerchant(state, day, key, foodDays, trade);
  if (!plague || !fresh) return events;
  const host = plagueHostDwelling(state, day);
  return host === null ? events : [...events, ...catchPlague(state, day, [host], 'caravan')];
}

/**
 * Díl zastávky do rukou kupce (mutuje kupce): `coins` mincí přibude k `caravanCoins` i k mincím
 * v ruce (`goods.coins`) – nula udělá z kupce kupce s dílem bez mincí; díl nosnosti `capacityKg` se
 * přičte (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 10). Náklad (Rozhodnutí plánu 9;
 * markets.md – Kupecká karavana, bod 5): zboží, jehož cena dne v mincích (`coinPriceOf` za ceny
 * trhu `prices` a hladinu `level`) je vyšší než nákupní (`costs`, chybí = 0), kupec dá na prodej
 * (`goods` a `cargoForSale`), ostatní drží (`cargo`) a vrátí vyúčtováním. Zlato (pevná cena – nikdy
 * dráž), lidé, dobytek, koně a vozy (bez kusů na trhu) drží vždy. Známé ceny skladného zboží dál na
 * trase (`resalePrices` – markets.md, Rozhodnutí plánu kupecké ekonomiky, bod 16) si kupec zapamatuje,
 * ze dvou dílů vyšší.
 */
function handOut(
  visitor: MarketVisitor,
  trade: CaravanHandout,
  prices: MarketPrices | undefined,
  level: number,
): void {
  const { coins, cargo = {}, costs = {}, capacityKg, resalePrices } = trade;
  visitor.caravanCoins = (visitor.caravanCoins ?? 0) + coins;
  for (const good of TRADE_GOODS) {
    const price = resalePrices?.[good] ?? 0;
    if (!(price > (visitor.resalePrices?.[good] ?? 0))) continue;
    (visitor.resalePrices ??= {})[good] = price;
  }
  const inHand = (visitor.goods[COIN_GOOD] ?? 0) + coins;
  if (inHand > 0) visitor.goods[COIN_GOOD] = inHand;
  if (capacityKg !== undefined) visitor.capacityKg = (visitor.capacityKg ?? 0) + capacityKg;
  for (const good of TRADE_GOODS) {
    const amount = cargo[good] ?? 0;
    if (!(amount > 0)) continue;
    const sells = isSellableCargo(good) && coinPriceOf(prices, level, good) > (costs[good] ?? 0);
    if (sells) {
      visitor.goods[good] = (visitor.goods[good] ?? 0) + amount;
      const forSale = (visitor.cargoForSale ??= {});
      forSale[good] = (forSale[good] ?? 0) + amount;
    } else {
      const held = (visitor.cargo ??= {});
      held[good] = (held[good] ?? 0) + amount;
    }
  }
}

/**
 * Smí kupec zboží z nákladu dát na prodej? Ne mince, zlato, lidi, dobytek, koně ani vozy – takové
 * zboží karavana vsím ani nepředává (`splitCargo`).
 */
export function isSellableCargo(good: TradeGood): boolean {
  return (
    good !== COIN_GOOD &&
    good !== GOLD_GOOD &&
    !isPeopleGood(good) &&
    !isLivestockGood(good) &&
    !isCartGood(good)
  );
}

/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;

/**
 * Pořadí, v jakém kupci karavany kupují jídlo na cestu – jako jí šlechta (markets.md – Karavana jí,
 * Jídlo na cestu; Martin 6. 12. 2026: „A na místě ať pro sebe kupci kupují jídlo v takovém pořadí
 * jako ho jí nobilita.“, k pořadí s ovocem: „ano“): víno (příděl šlechty), med (pevný příděl), jablka
 * (do 5 % energie, jen do zkažení), uzené maso, sýr, luštěniny, obilí. Mléko, vejce ani čerstvé maso
 * ne – cestou se zkazí (návrh Clauda).
 */
export const CARAVAN_FOOD_ORDER = [
  'wine',
  'honey',
  'apples',
  'meat',
  'cheese',
  'legumes',
  'grain',
] as const;

/** Potravina na cestu kupců karavany (víno v litrech, ostatní v kg). */
export type CaravanFood = (typeof CARAVAN_FOOD_ORDER)[number];
/** Množství potravin na cestu – zásoba na prodej nebo nákup kupce; chybí = nic. */
export type CaravanFoods = Partial<Record<CaravanFood, number>>;

/** Potraviny na cestu, které jsou zbožím trhu (jablka ne; obilí kupec chce vždy – bez meze). */
const TRADE_FOODS = ['wine', 'honey', 'meat', 'cheese', 'legumes'] as const;
type TradeFood = (typeof TRADE_FOODS)[number];

/** Energie kg (litru) potraviny v kg obilí – tytéž převody jako strava vsi (`dietOf`). */
function foodEnergy(food: CaravanFood): number {
  switch (food) {
    case 'wine':
      return wineEnergy(1);
    case 'honey':
      return honeyEnergy(1);
    case 'apples':
      return fruitEnergy(1);
    case 'meat':
      return meatEnergy(1);
    case 'cheese':
      return DAIRY.cheeseEnergy;
    case 'legumes':
      return legumeEnergy(1);
    case 'grain':
      return 1;
  }
}

/** Dní cesty, na které kupci jídlo shánějí – nejvýš `CARAVANS.foodDaysMax`. */
function caravanFoodDays(foodDays: number): number {
  return Math.min(Math.max(0, foodDays), CARAVANS.foodDaysMax);
}

/**
 * Energie (kg obilí), kterou `eaters` jedlíků karavany sní za `foodDays` dní cesty (markets.md –
 * Karavana jí; plán mostů – Rozhodnutí plánu 8): jako dospělí ve vsi (`FOOD_NEED_KG_PER_YEAR.adult`),
 * nejvýš na `CARAVANS.foodDaysMax` dní (Martin 6. 12. 2026: „Ok. Dejme strop.“). Jedlíci = lidé
 * karavany (`CARAVANS.people`) a otroci (markets.md – Kupecká karavana, bod 2; plán kupecké
 * ekonomiky 2026-12-06 – Rozhodnutí plánu 11); chybí = lidé karavany. Žádné dny – nula.
 */
export function caravanFoodNeedKg(foodDays: number, eaters: number = CARAVANS.people): number {
  return ((eaters * FOOD_NEED_KG_PER_YEAR.adult) / 365) * caravanFoodDays(foodDays);
}

/**
 * Jídlo, které kupec karavany koupí na `foodDays` dní cesty (nejvýš `CARAVANS.foodDaysMax`) ze
 * zásoby `stock`, kterou mu ves prodá (markets.md – Karavana jí, Jídlo na cestu): potřeba energie
 * (`caravanFoodNeedKg`) se plní v pořadí `CARAVAN_FOOD_ORDER` – víno jen na příděl šlechty
 * (`WINE.ration.noble` na člověka a den), med jen pevný příděl (`HONEY.kgPerPersonYear`), jablka nejvýš
 * `DIET.fruitShare` energie a jen na `appleDays` dní, než se zkazí; každá další potravina jen na to,
 * co předchozí nepokryly. Co ves nemá, nahradí další v pořadí; co nepokryje nic, mají kupci z domova
 * (`foodDays` nula – nic). Náhrada levnějším jídlem (plán kupecké ekonomiky – Rozhodnutí plánu 3;
 * markets.md – Kupecká karavana, bod 6): potravina se plánuje jako za výchozí ceny, ale její energie
 * se započte jen × min(1, P0 ÷ P) za ceny trhu `prices` (`priceOf`, `initialPrice`; jablka cenou
 * obilí – kupec je platí jako obilí) – zbytek přejde na další potravinu, nakonec obilí. Kolik kupec za
 * cenu dne opravdu koupí, krátí `merchantDemand` týmž poměrem – nic se nezkrátí dvakrát. Bez cen
 * (`prices` chybí) jako za výchozí ceny. Otroci karavany (`eaters` – jedlíci, plán kupecké ekonomiky
 * 2026-12-06 – Rozhodnutí plánu 11): potřeba energie i jablka (podíl energie) jsou pro všechny
 * jedlíky, víno a med na příděl šlechty jen pro lidi karavany (`CARAVANS.people`). Čistá funkce;
 * jen kladné položky.
 */
export function caravanFoodPlan(
  foodDays: number,
  stock: CaravanFoods,
  appleDays: number,
  prices?: MarketPrices,
  eaters: number = CARAVANS.people,
): CaravanFoods {
  const days = caravanFoodDays(foodDays);
  const perDay = caravanFoodNeedKg(1, eaters);
  const caps: CaravanFoods = {
    wine: CARAVANS.people * WINE.ration.noble * days,
    honey: ((CARAVANS.people * HONEY.kgPerPersonYear) / 365) * days,
    apples:
      (DIET.fruitShare * perDay * Math.min(days, Math.max(0, appleDays))) / foodEnergy('apples'),
  };
  let need = perDay * days;
  const plan: CaravanFoods = {};
  for (const food of CARAVAN_FOOD_ORDER) {
    if (!(need > EPSILON)) break;
    const energy = foodEnergy(food);
    const amount = Math.min(Math.max(0, stock[food] ?? 0), caps[food] ?? Infinity, need / energy);
    if (!(amount > EPSILON)) continue;
    plan[food] = amount;
    // za cenu nad výchozí kupec koupí jen díl (`merchantDemand`) – zbytek energie přejde dál
    const priced = food === 'apples' ? 'grain' : food;
    need -= amount * energy * Math.min(1, initialPrice(priced) / priceOf(prices, priced));
  }
  return plan;
}

/**
 * Jídlo, které kupci karavany v den `day` mohou na trhu koupit na cestu (markets.md – Karavana jí,
 * Jídlo na cestu; plán kupecké ekonomiky – Rozhodnutí plánu 2): jídlo jako ostatní zboží – co ves
 * nabízí na trhu (`marketStance` – víno nad roční potřebu, med nad roční příděl), k tomu zboží výprav,
 * které na trhu stojí (`visitors` bez kupců, kovářů souseda a doprovodu – ti jídlo nenabízejí), a
 * jablka vsi jen s obilím nad pojistkou (jablka nejsou zboží trhu; bez obilí nad pojistkou jsou jídlo
 * vsi), ne ta, která kupcům bez nádob shnijí hned (od 1. 3.). Uzené maso, sýr a luštěniny vsi
 * (`CARAVANS.hostTripFoods`) jen kolik jich nahradí obilí nad pojistkou (`hostTripFoodOffer` – Martin
 * 7. 12. 2026, Otázka 1). Obilí bez meze – zbytek potřeby chce kupec vždy v obilí a kolik ho dostane,
 * rozhodne trh. Stav nemění.
 */
export function caravanFoodStock(
  state: VillageState,
  day: number,
  visitors: readonly MarketVisitor[],
): CaravanFoods {
  const { offer } = marketStance(state, day);
  const sellers = visitors.filter((v) => !v.merchant && !v.service && !v.kin);
  const onMarket = (good: TradeFood): number =>
    (offer[good] ?? 0) + sellers.reduce((n, v) => n + Math.max(0, v.goods[good] ?? 0), 0);
  const stock: CaravanFoods = { grain: Infinity };
  for (const good of TRADE_FOODS) {
    const amount = onMarket(good);
    if (amount > 0) stock[good] = amount;
  }
  if (!((offer.grain ?? 0) > 0)) return stock;
  if (!applesSpoiled(day) && (state.applesKg ?? 0) > 0) stock.apples = state.applesKg;
  // Otázka 1: maso, sýr a luštěniny vsi, kolik jich nahradí obilí nad pojistkou
  const trip = hostTripFoodOffer(state, day, offer.grain ?? 0);
  for (const good of CARAVANS.hostTripFoods) {
    const amount = trip[good] ?? 0;
    if (amount > 0) stock[good] = (stock[good] ?? 0) + amount;
  }
  return stock;
}

/**
 * Maso, sýr a luštěniny vsi, které ves v den `day` kupcům karavany prodá (Martin 7. 12. 2026 –
 * Otázka 1 plánu kupecké ekonomiky: „To si musí vyhodnotit vesnice - vyžije i z obilí a kupci mohou za
 * maso nabídnout zajímavou cenu“; návrh Clauda): v pořadí `CARAVANS.hostTripFoods` nejvýš tolik, kolik
 * energie nahradí obilí nad pojistkou `grainSpareKg` (bez obilí, které ves ještě sní za dřív prodané –
 * `tripFoodOwedKg`; obilí nad pojistkou se tak dělí mezi jídla), nejvýš zásobu a nejvýš `wanted` (co
 * kupci chtějí). Bez obilí nad pojistkou nic – nevyžila by. Za kolik, rozhodne cena dne
 * (`hostPriceTotals`). Prodané zapíše tržní den (`addTripFoodOwed`). Stav nemění.
 */
export function hostTripFoodOffer(
  state: VillageState,
  day: number,
  grainSpareKg: number,
  wanted?: TradeGoods,
): TradeGoods {
  const offer: TradeGoods = {};
  let energy = Math.max(0, grainSpareKg);
  for (const good of CARAVANS.hostTripFoods) {
    const perKg = tripFoodEnergyPerKg(good);
    const amount = Math.min(
      villageGoodStock(state, good, day),
      energy / perKg,
      wanted ? (wanted[good] ?? 0) : Infinity,
    );
    if (!(amount > 0)) continue;
    offer[good] = amount;
    energy -= amount * perKg;
  }
  return offer;
}

/**
 * Seznam kupce karavany z jídla na cestu `plan` (`caravanFoodPlan`): zboží trhu, jablka jako obilí
 * stejné energie – jablka zbožím trhu nejsou, kupec je platí jako obilí a ves mu je dá místo
 * koupeného obilí (`sellCaravanApples`; návrh Clauda).
 */
function caravanFoodWants(plan: CaravanFoods): TradeGoods {
  const wants: TradeGoods = {};
  for (const food of CARAVAN_FOOD_ORDER) {
    const amount = plan[food] ?? 0;
    if (!(amount > 0)) continue;
    if (food === 'apples') wants.grain = (wants.grain ?? 0) + fruitEnergy(amount);
    else wants[food] = (wants[food] ?? 0) + amount;
  }
  return wants;
}

/** Sečte seznamy – jen kladné položky v pořadí `TRADE_GOODS`. */
function sumWants(...lists: readonly TradeGoods[]): TradeGoods {
  const sum: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    const amount = lists.reduce((s, list) => s + (list[good] ?? 0), 0);
    if (amount > 0) sum[good] = amount;
  }
  return sum;
}

/** Kupci karavany na trhu, kteří shánějí jídlo na cestu. */
function caravanEaters(visitors: readonly MarketVisitor[]): MarketVisitor[] {
  return visitors.filter((v) => v.merchant && v.foodDays !== undefined);
}

/**
 * Nabídka hostitele na tržní den pro kupce karavany na trhu `visitors`, kteří shánějí jídlo na cestu
 * (markets.md – Karavana jí, Jídlo na cestu; vstup nemění): s obilím nad pojistkou k obilí obilí za
 * jablka, která kupci ještě chtějí (nejvýš energii jablek ve vsi a zásobu obilí – `sellCaravanApples`
 * mu je pak dá místo obilí), a maso, sýr a luštěniny vsi, kolik jich kupci na seznamu mají a kolik
 * jich nahradí obilí nad pojistkou (`hostTripFoodOffer` – Martin 7. 12. 2026, Otázka 1; běžná nabídka
 * trhu je nemá) – obilí, které je nahradí, ves z nabídky ubere (sní ho sama). Bez kupců karavany nebo
 * bez obilí nad pojistkou – táž nabídka.
 */
export function withTripFood(
  state: VillageState,
  day: number,
  stance: MarketStance,
  visitors: readonly MarketVisitor[],
): MarketStance {
  const eaters = caravanEaters(visitors);
  if (eaters.length === 0 || !((stance.offer.grain ?? 0) > 0)) return stance;
  const offer: TradeGoods = { ...stance.offer };
  const wanted: TradeGoods = {};
  for (const good of CARAVANS.hostTripFoods) {
    wanted[good] = eaters.reduce((s, v) => s + (v.wants[good] ?? 0), 0);
  }
  const trip = hostTripFoodOffer(state, day, stance.offer.grain ?? 0, wanted);
  for (const good of CARAVANS.hostTripFoods) {
    const amount = trip[good] ?? 0;
    if (amount > 0) offer[good] = (offer[good] ?? 0) + amount;
  }
  // obilí, které prodané maso, sýr a luštěniny nahradí, ves sní sama – kupcům ani výpravám ho neprodá
  const grain = (offer.grain ?? 0) - tripFoodEnergy(trip);
  if (grain > 0) offer.grain = grain;
  else delete offer.grain;
  const owed = eaters.reduce((s, v) => s + (v.appleGrainKg ?? 0), 0);
  const apples = Math.min(owed, fruitEnergy(Math.max(0, state.applesKg ?? 0)));
  if (apples > 0) {
    offer.grain = Math.min(villageGoodStock(state, 'grain', day), (offer.grain ?? 0) + apples);
  }
  return { ...stance, offer };
}

/**
 * Jablka kupcům karavany po tržním dni (mutuje stav i návštěvníky; markets.md – Karavana jí, Jídlo
 * na cestu – návrh Clauda): z obilí, které kupec dnes koupil (`grainBefore` – jeho `bought.grain`
 * před tržním dnem), připadne napřed na jablka (jsou v pořadí před obilím) nejvýš to, co za ně ještě
 * chce (`appleGrainKg`), nejvýš energie jablek ve vsi a nejvýš obilí, které ten den prodal hostitel
 * (`hostGrain` – obilí od výprav jablky nebude) – ves mu je dá místo toho obilí (zásoba obilí se
 * vrátí, jablka ubudou) a z koupeného obilí se ubere. Vrací obilí (kg), které se tak vrátilo vsi.
 */
export function sellCaravanApples(
  state: VillageState,
  day: number,
  visitors: readonly MarketVisitor[],
  grainBefore: ReadonlyMap<string, number>,
  hostGrain: number,
): number {
  let returned = 0;
  for (const visitor of visitors) {
    const owed = visitor.appleGrainKg ?? 0;
    if (!(owed > 0)) continue;
    const got = (visitor.bought.grain ?? 0) - (grainBefore.get(visitor.key) ?? 0);
    const apples = fruitEnergy(Math.max(0, state.applesKg ?? 0));
    const part = Math.min(owed, got, apples, hostGrain - returned);
    if (!(part > EPSILON)) continue;
    const appleKg = part / APPLE_FOOD_VALUE;
    const left = (state.applesKg ?? 0) - appleKg;
    if (left > EPSILON) state.applesKg = left;
    else delete state.applesKg;
    addGood(state, 'grain', part, day);
    const grain = (visitor.bought.grain ?? 0) - part;
    if (grain > EPSILON) visitor.bought.grain = grain;
    else delete visitor.bought.grain;
    if (owed - part > EPSILON) visitor.appleGrainKg = owed - part;
    else delete visitor.appleGrainKg;
    returned += part;
  }
  return returned;
}

/**
 * Seno, které kupec dálkové karavany shání pro zvířata karavany na `days` dní, kdy karavana ve vsi
 * stojí (markets.md – Rozhodnutí plánu mostů, bod 6, Seno je zboží trhu – Martin 5. 12. 2026:
 * „pokud karavana zůstává stát v nějakém sídle, tak si chce nakoupit seno pro zvířata“; dávka návrh
 * Clauda): `CARAVANS.animals` × `CARAVANS.hayKgPerAnimalDay` na den – na cestě se zvířata pasou.
 * Žádné dny – nic.
 */
export function caravanHayWants(days: number): TradeGoods {
  const hay = CARAVANS.animals * CARAVANS.hayKgPerAnimalDay * days;
  return hay > 0 ? { hay } : {};
}

/**
 * Dní, na které kupci karavany smějí koupit jablka (včetně dne nákupu): do 1. 3. – nádoby nemají
 * (`daysUntilAppleRot` bez hrnčíře); od 1. 3. do 1. 5. jablka kupcům shnijí hned.
 */
function caravanAppleDays(day: number): number {
  return applesSpoiled(day) ? 0 : daysUntilAppleRot(day);
}

/**
 * Jeden cizí kupec na trhu vsi (mutuje stav): se zbrojí a seznamem, bez mincí (platí z měšce bez
 * dna – markets.md, Měšec kupců bez dna, bod 1), s dílem měšce karavany (`trade`) s jeho mincemi
 * v ruce, nákladem a dílem nosnosti (`handOut` – plán kupecké ekonomiky, Rozhodnutí plánu 5, 9
 * a 10; náklad na prodej je v nabídce i v paměti příjezdů a kronice); kupec karavany (`foodDays`)
 * shání navíc jídlo na cestu (`caravanFoodPlan` z jídla na trhu – `caravanFoodStock` – za ceny
 * trhu – pro jedlíky karavany `trade.eaters`, i otroky) a seno na den příjezdu. Trh vznikne, chybí-li; kupec na něm stojí v pořadí příjezdu a má pobyt na den
 * (`extendMerchants`), poznámka jde do paměti příjezdů (posledních `MARKET.report.traders` –
 * technický strop paměti vsi, ne pravidlo hry). Vrací zápis kroniky `merchants-arrived` – jen za
 * první příjezd v herním roce (`VillageMarket.merchantsYear`; návrh Clauda: na křižovatce by kupci
 * kroniku zaplnili). Klíč, který na trhu už stojí, se znovu nezaloží.
 */
function addMerchant(
  state: VillageState,
  day: number,
  key: string,
  foodDays?: number,
  trade?: CaravanHandout,
): ChronicleEvent[] {
  if (state.market?.visitors.some((v) => v.key === key)) return [];
  // kupec karavany: jídlo na cestu v pořadí šlechty z toho, co je na trhu, za ceny trhu, a seno na
  // den příjezdu (každý další den pobytu `extendMerchants`)
  const food =
    foodDays === undefined
      ? null
      : caravanFoodPlan(
          foodDays,
          caravanFoodStock(state, day, state.market?.visitors ?? []),
          caravanAppleDays(day),
          state.market?.prices,
          trade?.eaters,
        );
  const market = (state.market ??= newMarket());
  const sells: TradeGoods = { ...MERCHANTS.goods };
  const buys: TradeGoods = food
    ? sumWants(MERCHANTS.wants, caravanFoodWants(food), caravanHayWants(1))
    : { ...MERCHANTS.wants };
  const merchant: MarketVisitor = {
    key,
    fromVillageId: '',
    fromName: '',
    order: market.nextOrder++,
    arrivedDay: day,
    lastDay: day,
    travelDays: 0,
    goods: { ...sells },
    horses: [],
    wants: { ...buys },
    sold: {},
    bought: {},
    boughtHorses: [],
    merchant: true,
    ...(foodDays === undefined ? {} : { foodDays }),
    ...(food?.apples ? { appleGrainKg: fruitEnergy(food.apples) } : {}),
  };
  if (trade) handOut(merchant, trade, market.prices, market.level ?? 1);
  // náklad na prodej je v nabídce kupce i v paměti příjezdů a kronice
  for (const good of TRADE_GOODS) {
    const amount = merchant.cargoForSale?.[good] ?? 0;
    if (amount > 0) sells[good] = (sells[good] ?? 0) + amount;
  }
  market.visitors.push(merchant);
  market.arrivals.push({
    name: '',
    day,
    goods: TRADE_GOODS.filter((good) => (sells[good] ?? 0) > 0),
    merchants: true,
    ...(foodDays === undefined ? {} : { buysFood: true as const }),
  });
  const excess = market.arrivals.length - MARKET.report.traders;
  if (excess > 0) market.arrivals.splice(0, excess);
  const { year } = dateOfDayIndex(day);
  if (market.merchantsYear === year) return [];
  market.merchantsYear = year;
  return [{ day, kind: 'merchants-arrived', sells, buys }];
}

/** Mýto vsi za rok dne `day` – nový rok začne od nuly (mutuje stav). */
function tollOfYear(state: VillageState, day: number): VillageToll {
  const { year } = dateOfDayIndex(day);
  if (state.toll?.year !== year) state.toll = { year, coins: 0, paid: 0, turned: 0 };
  return state.toll;
}

/**
 * Mýto roku `toll` s přičteným `add` u místa hlídky `at` (`VillageToll.places` – patrols.md,
 * Rozhraní hlídky): víc hlídek na témž místě jde do jednoho souhrnu; bez místa beze změny.
 */
function withTollPlace(
  toll: VillageToll,
  at: TollPlace | undefined,
  add: Omit<TollPlaceYear, keyof TollPlace>,
): VillageToll {
  if (!at) return toll;
  const places = toll.places ?? [];
  const i = places.findIndex(
    (p) => p.cell.x === at.cell.x && p.cell.y === at.cell.y && p.x === at.x && p.z === at.z,
  );
  const was = places[i] ?? { cell: { ...at.cell }, x: at.x, z: at.z, coins: 0, paid: 0, turned: 0 };
  const place: TollPlaceYear = {
    ...was,
    coins: was.coins + add.coins,
    paid: was.paid + add.paid,
    turned: was.turned + add.turned,
  };
  return {
    ...toll,
    places: i < 0 ? [...places, place] : places.map((p, j) => (j === i ? place : p)),
  };
}

/**
 * Dálková karavana zaplatila mýto `coins` mincí (zápis schránky `toll-paid` – markets.md, Mýto
 * a cesty karavan; plán mostů – Rozhodnutí plánu 5 a 7): mince přibudou vsi (vznikají z měšce kupců
 * bez dna) a mýtu roku (`VillageState.toll`), s místem hlídky `at` i mýtu toho místa
 * (`VillageToll.places`). Kronika `toll-paid` jen za první v herním roce.
 */
export function tollPaid(
  state: VillageState,
  day: number,
  coins: number,
  at?: TollPlace,
): ChronicleEvent[] {
  const toll = tollOfYear(state, day);
  const first = toll.paid === 0;
  state.toll = withTollPlace({ ...toll, coins: toll.coins + coins, paid: toll.paid + 1 }, at, {
    coins,
    paid: 1,
    turned: 0,
  });
  if (coins > 0) state.coins = (state.coins ?? 0) + coins;
  return first ? [{ day, kind: 'toll-paid', coins }] : [];
}

/**
 * Výprava vsi pěšky zaplatila mýto `coins` mincí hlídce (zápis schránky `toll-spent` – patrols.md,
 * Rozhodnutí plánu 8; plán 2026-12-05-patrols – Úloha 11): mince vsi ubudou, nejvýš na 0 – výprava
 * platila podle stavu vsi z doby placení a ves je mezitím mohla utratit (celé kusy jako `addGood`).
 * S `to` pošle vsi hlídky `toll-paid` na den `day` (odchozí schránka, `ref` z `to`) jen s tím, co
 * skutečně ubylo – mince nevzniknou, ani když dvě výpravy vsi týž den zaplatí víc, než ves má.
 */
export function tollSpent(
  state: VillageState,
  coins: number,
  day: number,
  to?: { villageId: string; ref: string; key: string; at?: TollPlace },
): ChronicleEvent[] {
  const had = state.coins ?? 0;
  const next = Math.max(0, had - coins);
  if (next > 0) state.coins = next;
  else delete state.coins;
  const paid = had - next;
  if (to !== undefined && paid > 0) {
    (state.outbox ??= []).push({
      villageId: to.villageId,
      day,
      ref: to.ref,
      body: { kind: 'toll-paid', key: to.key, coins: paid, ...(to.at ? { at: to.at } : {}) },
    });
  }
  return [];
}

/**
 * Dálková karavana se kvůli mýtu `coins` mincí otočila (zápis schránky `caravan-turned` – plán mostů,
 * Rozhodnutí plánu 5): jen počet otočených v mýtu roku (i u místa hlídky `at`) a kronika
 * `caravan-turned` za první v roce.
 */
export function caravanTurned(
  state: VillageState,
  day: number,
  coins: number,
  at?: TollPlace,
): ChronicleEvent[] {
  const toll = tollOfYear(state, day);
  const first = toll.turned === 0;
  state.toll = withTollPlace({ ...toll, turned: toll.turned + 1 }, at, {
    coins: 0,
    paid: 0,
    turned: 1,
  });
  return first ? [{ day, kind: 'caravan-turned', coins }] : [];
}

/**
 * Den příštích kupců z jízdního řádu, který ves zná (zpráva o vsi, panel dvorce): jen příjezd před
 * převodem na karavany (`merchantsFromInbox`) – kdy přijede karavana, ves předem neví. Ves bez
 * zastávek nebo bez příjezdu – null.
 */
export function nextScheduledMerchants(state: VillageState, day: number): number | null {
  const stops = state.merchantStops ?? [];
  if (stops.length === 0 || !scheduledToday(state, day)) return null;
  const visit = nextMerchantVisit(stops, day);
  return visit && scheduledToday(state, visit.day) ? visit.day : null;
}

/**
 * Cizí kupci odjedou z trhu vsi, která zanikla (mění jen horní úroveň stavu – `endVillage`):
 * neprodaná zbroj, koupené zboží i koupení otroci zaniknou s nimi jako při obvyklém odjezdu
 * (markets.md – Rozhodnutí plánu 4, bod 9, návrh Clauda; otroci Rozhodnutí plánu 5, bod 9), mince
 * kupce ze starého stavu také (Měšec kupců bez dna, bod 5). Výpravy na trhu zůstanou i s neprodanými
 * otroky – vrátí je jejich domovské vsi (pošta mezi vsemi). Trh bez kupců se nezmění.
 */
export function merchantsLeave(state: VillageState): void {
  const { market } = state;
  if (!market?.visitors.some((v) => v.merchant)) return;
  state.market = { ...market, visitors: market.visitors.filter((v) => !v.merchant) };
}

/**
 * Na rušném trhu kupci zůstanou další den (mutuje návštěvníky – `marketDay` před odjezdy): kupec,
 * kterému pobyt dnes končí, když je na trhu aspoň `MERCHANTS.busyVisitors` výprav (bez kupců, kováře
 * souseda a doprovodu partnera) a stojí tu méně než `MERCHANTS.maxStayDays` dní. Kupec karavany
 * (`foodDays`) přidá na seznam seno na další den pobytu (`caravanHayWants` – markets.md, Rozhodnutí
 * plánu mostů, bod 6); co z dřívějších dní nekoupil, na seznamu zůstane.
 */
export function extendMerchants(market: VillageMarket, day: number): void {
  const trips = market.visitors.filter((v) => !v.merchant && !v.service && !v.kin);
  if (trips.length < MERCHANTS.busyVisitors) return;
  for (const visitor of market.visitors) {
    if (!visitor.merchant || visitor.lastDay !== day) continue;
    const stayed = day - visitor.arrivedDay + 1;
    if (stayed >= MERCHANTS.maxStayDays) continue;
    visitor.lastDay += 1;
    if (visitor.foodDays === undefined) continue;
    const hay = caravanHayWants(1).hay ?? 0;
    if (hay > 0) visitor.wants.hay = (visitor.wants.hay ?? 0) + hay;
  }
}
