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
import { catchPlague, plagueHostDwelling } from '../disasters/plague';
import { isVillageClosed } from '../disasters/village-closed';
import { CARAVANS, FOOD_NEED_KG_PER_YEAR, MARKET, MERCHANTS } from '../rules';
import { newMarket } from './coin-rate';
import type {
  ChronicleEvent,
  MarketPrices,
  TradeGoods,
  VillageMarket,
  VillageState,
  VillageToll,
} from '../types';
import { COIN_GOOD, GOLD_GOOD, TRADE_GOODS } from './goods';
import { merchantVisits, nextMerchantVisit } from './merchant-plan';
import { initialPrice, priceOf } from './market-prices';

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
 * obilí pro lidi karavany na `foodDays` dní cesty do další vsi (`caravanFoodWants`). Jen od dne
 * převodu (`merchantsFromInbox`) – dny před ním mají kupce z jízdního řádu, ať nepřijedou dvakrát;
 * ves bez převodu zápis přeskočí. Karavana s morem (`plague` – plán nákaz, Rozhodnutí plánu 9)
 * nakazí domácnost, která tržní den hostila (`plagueHostDwelling`, `catchPlague` se zdrojem
 * `caravan`) – jen když kupci na trh opravdu přijeli (klíč, který na trhu už stojí, nic). Zavřená
 * ves (`isVillageClosed` – plán nákaz, Rozhodnutí plánu 11) zápis přeskočí – kupci projedou.
 */
export function caravanMerchantsArrive(
  state: VillageState,
  day: number,
  key: string,
  foodDays: number,
  plague = false,
): ChronicleEvent[] {
  if (scheduledToday(state, day) || isVillageClosed(state)) return [];
  const fresh = !state.market?.visitors.some((v) => v.key === key);
  const events = addMerchant(state, day, key, foodDays);
  if (!plague || !fresh) return events;
  const host = plagueHostDwelling(state, day);
  return host === null ? events : [...events, ...catchPlague(state, day, [host], 'caravan')];
}

/**
 * Obilí, které kupec dálkové karavany shání na `foodDays` dní cesty (markets.md – Karavana jí; plán
 * mostů – Rozhodnutí plánu 8): lidé karavany (`CARAVANS.people`) jedí jako dospělí ve vsi
 * (`FOOD_NEED_KG_PER_YEAR.adult`). Seno zvířat je zvlášť – jen na dny, kdy karavana ve vsi stojí
 * (`caravanHayWants`); co kupec nekoupí, má ze zásob z domova. Žádné dny – nic.
 */
export function caravanFoodWants(foodDays: number): TradeGoods {
  const grain = ((CARAVANS.people * FOOD_NEED_KG_PER_YEAR.adult) / 365) * foodDays;
  return grain > 0 ? { grain } : {};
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
 * Jeden cizí kupec na trhu vsi (mutuje stav): se zbrojí a seznamem, bez mincí (platí z měšce bez
 * dna – markets.md, Měšec kupců bez dna, bod 1); kupec karavany (`foodDays`) shání navíc obilí na
 * cestu. Trh vznikne, chybí-li; kupec na něm stojí v pořadí příjezdu a má pobyt na den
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
): ChronicleEvent[] {
  if (state.market?.visitors.some((v) => v.key === key)) return [];
  const market = (state.market ??= newMarket());
  const sells: TradeGoods = { ...MERCHANTS.goods };
  // kupec karavany: obilí na cestu a seno na den příjezdu (každý další den pobytu `extendMerchants`)
  const buys: TradeGoods = {
    ...MERCHANTS.wants,
    ...(foodDays === undefined ? {} : { ...caravanFoodWants(foodDays), ...caravanHayWants(1) }),
  };
  market.visitors.push({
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
  });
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
 * Dálková karavana zaplatila mýto `coins` mincí (zápis schránky `toll-paid` – markets.md, Mýto
 * a cesty karavan; plán mostů – Rozhodnutí plánu 5 a 7): mince přibudou vsi (vznikají z měšce kupců
 * bez dna) a mýtu roku (`VillageState.toll`). Kronika `toll-paid` jen za první v herním roce.
 */
export function tollPaid(state: VillageState, day: number, coins: number): ChronicleEvent[] {
  const toll = tollOfYear(state, day);
  const first = toll.paid === 0;
  state.toll = { ...toll, coins: toll.coins + coins, paid: toll.paid + 1 };
  if (coins > 0) state.coins = (state.coins ?? 0) + coins;
  return first ? [{ day, kind: 'toll-paid', coins }] : [];
}

/**
 * Výprava vsi pěšky zaplatila mýto `coins` mincí hlídce (zápis schránky `toll-spent` – patrols.md,
 * Rozhodnutí plánu 8; plán 2026-12-05-patrols – Úloha 11): mince vsi ubudou, nejvýš na 0 – výprava
 * platila podle stavu vsi z doby placení a ves je mezitím mohla utratit (celé kusy jako `addGood`).
 */
export function tollSpent(state: VillageState, coins: number): ChronicleEvent[] {
  const next = Math.max(0, (state.coins ?? 0) - coins);
  if (next > 0) state.coins = next;
  else delete state.coins;
  return [];
}

/**
 * Dálková karavana se kvůli mýtu `coins` mincí otočila (zápis schránky `caravan-turned` – plán mostů,
 * Rozhodnutí plánu 5): jen počet otočených v mýtu roku a kronika `caravan-turned` za první v roce.
 */
export function caravanTurned(state: VillageState, day: number, coins: number): ChronicleEvent[] {
  const toll = tollOfYear(state, day);
  const first = toll.turned === 0;
  state.toll = { ...toll, turned: toll.turned + 1 };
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
