// Vesničané na trhu (markets.md – Pravidla 9: vesničané jedou na nejbližší trh s řemeslníkem pro
// nástroje, keramiku, dřevěné nářadí, vozy a osivo, „když se jim to vyplatí“; Rozhodnutí plánu 3,
// bod 7; Martin 22. 11. 2026 – vesničané na trh pro nástroje, keramiku a osivo: „Ano“; Martin 24. 11.
// 2026: „Ano, řemeslník bere obilí vždy“). Krok dne `villagerTripsDay` – jen ves s okolím
// (`VillageState.nearby`), cíle jen z okolí, jedna výprava na cíl a den, odchod jen přes
// `departMarketInPlace` (kontroly `checkMarketTrip`, nosiči z volných lidí `marketFreeAdults`):
// - hotová zakázka (`ready`) → výprava pro ni týž den, zakázka pak `open` do výsledku,
// - 15. 11. (`CRAFT_BUYING.day`) nástroje, keramika, dřevěné nářadí a vůz – port dřívějšího
//   `planPurchases` @ b4f8dadc (`planVillagerPurchases`): koupí se jen to, co ušetří víc práce, než
//   stojí platba a nosiči,
// - 1. 9. a 1. 3. (`SEED_RESERVE.days`) osivo u nejbližší vsi okolí za hřivny a krávy – seznam je
//   obilí v hodnotě platby, osivem z něj je chybějící osivo (`MarketTrip.seedKg` – ves ho nesní),
// - 15. 11. hřivny pro vlastního kováře, když je koupit vyjde levněji než tavit a překovávat
//   (Martin 4. 12. 2026),
// - kdykoli hotové kování vozu u nejbližšího kováře (Martin 20. 10. 2026; 4. 12. 2026: „Kování na
//   vůz vyrábí kovář“) – nástroje od kováře, které výprava nese jako kování (`MarketTrip.cartIronKg`).
// Volní lidé a dopravní vozy dne se mezi výpravy dělí v pořadí přijetí nákupů (zakázky, výrobky od
// nejlepšího, hřivny kováře, osivo, kování) a v tom pořadí výpravy odjíždějí. Nákup s pevným dnem (výrobky a vůz,
// osivo), na který nezbyli lidé, vozy ani místo na výpravě (i na výpravě do téže vsi), a zbytek,
// který výprava neunesla, vesničané zkusí znovu, až se lidé vrátí (`VillageTrade.villagersRetry`)
// – víc ves koupí příští cestou; zakázka a kování se zkoušejí každý den samy. Ves, která zakázku nevzala, vesničané rok vynechají
// a jedou k další vsi s řemeslníkem (Rozhodnutí plánu 3, bod 6). Cena je cena trhu cíle ze zprávy na
// pivo (jinak výchozí) v kg obilí; obilím a luštěninami z přebytku (`paymentPool`) se platí
// řemeslníkovi, který je bere vždy. Rozhoduje jen ze stavu vsi a dne, takže výsledek nezávisí na
// kouscích dopočtu.
import { dateOfDayIndex } from '../../calendar';
import {
  CRAFT_PRODUCTS,
  PRODUCT_WEAR_PER_YEAR,
  buyingContext,
  ownCraftsmanWorks,
  pay,
  paymentPool,
  productCoverage,
  productStock,
  withToolCoverage,
  yearlySaving,
  type BuyingContext,
  type CraftProduct,
  type PayValues,
  type PaymentPool,
} from '../crafts/craft-buying';
import { cartOxen, cartsWithOxen, tradeHomeCarts } from '../crafts/carts';
import { arrowheadKg, arrowheadsInKg, arrowheadsShort } from '../crafts/arrowheads';
import { bowyerNeeds } from '../crafts/bowyer';
import { cartIronShortKg } from '../crafts/cart-iron';
import {
  craftTargets,
  ironOrderBarsKg,
  occupiedWorkshops,
  smithBarsTargetKg,
  smithOreFactor,
} from '../crafts/crafts';
import { ironBarsKg } from '../crafts/iron';
import { barsSavedManDaysPerKg } from '../crafts/iron-rates';
import { seedShortKg } from '../fields/seed-reserve';
import { cattlePlagueNearby } from '../disasters/cattle-plague';
import { cartYearSaving, missingCart } from '../livestock/draft';
import { surplusCows } from '../livestock/husbandry';
import { oxenHome } from '../livestock/oxen';
import { BOATS, CARTS, CRAFT_BUYING, MARKET, SEED_RESERVE, TRADE_GOOD_VALUES } from '../rules';
import type {
  CartGood,
  CartKind,
  Craft,
  CraftCoverage,
  NearbyVillage,
  OrderGood,
  PlacedOrder,
  TradeGood,
  TradeGoods,
  VillageState,
  VillagerRetry,
} from '../types';
import { liveOrders, orderRefused, placedOrder, readyOrders } from './craft-orders';
import { CART_GOODS, COIN_GOOD, GOLD_GOOD, ORDER_CRAFT, cartGoodKind, isCartGood } from './goods';
import { goldCoinPrice, priceOf } from './market-prices';
import {
  boatCrew,
  boatTravelDays,
  departMarketInPlace,
  marketCarryKg,
  marketCrew,
  marketFreeAdults,
  marketTransport,
  landTripDays,
  marketTargetStages,
  oxenForCarts,
  tradeHomeBoats,
  type TransportTrip,
} from './market-trip';
import { nearbyLeg, nearbyTarget, nearestNearby, nearestWith, travelNearby } from './nearby';
import { ARROWS_PER_BUNDLE, expeditionLaborNeed, villageGoodStock } from './trade';

/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;

/** Výrobek, který vesničané 15. 11. kupují – výrobek řemeslníků, nebo vůz od tesaře. */
export type VillagerGood = 'tools' | 'pottery' | 'woodTools' | 'twoWheelCarts' | 'fourWheelCarts';

/**
 * Nákup, který vesničané zvažují (plán dne – stav nemění; port `PurchasePlan` @ b4f8dadc): výrobek,
 * ves okolí s řemeslníkem, kolik (kg, vůz – 1 kus), platba (obilí a luštěniny), práce, kterou
 * výrobek ušetří za dobu služby, a práce za platbu a nosiče (čd); `worthIt` – vyplatí se, ves koupí.
 */
export interface VillagerPurchase {
  good: VillagerGood;
  villageId: string;
  amount: number;
  pay: TradeGoods;
  savedManDays: number;
  costManDays: number;
  worthIt: boolean;
}

/** Nákup 15. 11.: výrobek řemeslníků (zboží trhu), nebo vůz od tesaře. */
type BuyItem = Exclude<VillagerRetry, 'seed'>;

/** Zboží trhu výrobku řemeslníků. */
const PRODUCT_GOOD: Readonly<Record<CraftProduct, 'tools' | 'pottery' | 'woodTools'>> = {
  toolsKg: 'tools',
  potteryKg: 'pottery',
  woodToolsKg: 'woodTools',
};

/** Výrobek řemeslníků zboží trhu. */
const GOOD_PRODUCT: Readonly<Record<Exclude<BuyItem, 'cart'>, CraftProduct>> = {
  tools: 'toolsKg',
  pottery: 'potteryKg',
  woodTools: 'woodToolsKg',
};

/** Nákupy 15. 11. v pořadí výrobků (`CRAFT_PRODUCTS`), pak vůz. */
const BUY_ITEMS: readonly BuyItem[] = [...CRAFT_PRODUCTS.map((p) => PRODUCT_GOOD[p]), 'cart'];

/** Zboží trhu vozu druhu `kind`. */
function cartGoodOf(kind: CartKind): CartGood {
  return CART_GOODS.find((good) => cartGoodKind(good) === kind)!;
}

/** Je dnes den `date` kalendáře? */
function isOn(day: number, date: { month: number; day: number }): boolean {
  const today = dateOfDayIndex(day);
  return today.month === date.month && today.day === date.day;
}

/**
 * Cena zboží u vsi `villageId` v kg obilí (Rozhodnutí plánu 3, bod 7): cena trhu ze zprávy na pivo
 * × `MARKET.grainKgPerCoin`, bez zprávy výchozí (`TRADE_GOOD_VALUES`). Mince má cenu kurzu ÷ hladina
 * trhu cíle (`VillageNews.level`, chybí = 1; Rozhodnutí plánu 4, bod 3), nejvýš kurz – zboží za cenu
 * práce za ni při nízké hladině nekoupí víc – platí jí jen správce,
 * vesničané mince neutrácejí (bod 4). Gram zlata má pevnou cenu v mincích (`goldCoinPrice`), tedy cenu
 * mince × tato cena (plán 6 – gold.md, Pravidla 1).
 */
export function priceKg(state: VillageState, villageId: string, good: TradeGood): number {
  const news = state.news?.find((n) => n.villageId === villageId);
  if (good === COIN_GOOD) return MARKET.grainKgPerCoin / Math.max(1, news?.level ?? 1);
  if (good === GOLD_GOOD) return priceKg(state, villageId, COIN_GOOD) * goldCoinPrice();
  const prices = news?.prices;
  return prices?.[good] === undefined
    ? TRADE_GOOD_VALUES[good].valueKg
    : priceOf(prices, good) * MARKET.grainKgPerCoin;
}

/** Hodnota kg obilí a luštěnin u vsi `villageId` (kg obilí – cena cíle). */
function payValues(state: VillageState, villageId: string): PayValues {
  return {
    grain: priceKg(state, villageId, 'grain'),
    legumes: priceKg(state, villageId, 'legumes'),
  };
}

/**
 * Úseky cesty do vsi okolí (`marketTargetStages` – travel.md, Pravidla 1; líně na den – stezka vsi
 * se uvnitř kroku vesničanů nemění): domovská mapa ze stezky vsi, mapa souseda z jeho přejezdu
 * (`nearbyLeg`).
 */
function stagesTo(t: TripDay, village: NearbyVillage): number[] {
  let stages = t.stages.get(village.villageId);
  if (!stages) {
    stages = marketTargetStages(t.state, nearbyLeg(village));
    t.stages.set(village.villageId, stages);
  }
  return stages;
}

/**
 * Dny cesty po zemi tam a zpět do vsi okolí (`landTripDays` úseků `stagesTo`, odjezd zítra – v zimě
 * se sněhem) s pobytem `MARKET.minStayDays`.
 */
function landDays(t: TripDay, village: NearbyVillage): number {
  const d = landTripDays(stagesTo(t, village), t.day + 1, MARKET.minStayDays);
  return d.there + d.back;
}

/** Dny výpravy do vsi okolí – cesta tam a zpět tempem výprav a pobyt `MARKET.minStayDays`. */
function tripDays(t: TripDay, village: NearbyVillage): number {
  return landDays(t, village) + MARKET.minStayDays;
}

/**
 * Cesta výpravy vesničanů do `village` pro volbu dopravy (`marketTransport`): úseky cesty
 * (`stagesTo`), pobyt `MARKET.minStayDays`, čluny `boats` a volní dospělí `adults`, kteří zbyli.
 */
function tripTo(t: TripDay, village: NearbyVillage, boats: number, adults: number): TransportTrip {
  return {
    stages: stagesTo(t, village),
    departDay: t.day + 1,
    stayDays: MARKET.minStayDays,
    boats,
    ...(village.river ? { river: village.river } : {}),
    adults,
  };
}

/**
 * Smí do `village` plout člun (boats.md – Vozí všechno, co vůz): leží na řece a člunem se výprava
 * nevrátí později než po zemi (`boatTravelDays` – jako `marketTransport`).
 */
function boatReaches(t: TripDay, village: NearbyVillage): boolean {
  if (!village.river) return false;
  const legs = boatTravelDays(village.river);
  return legs.there + legs.back <= landDays(t, village);
}

/** Co vesničané dnes do jedné vsi vezou a shánějí (jedna výprava na cíl a den). */
interface Haul {
  village: NearbyVillage;
  give: TradeGoods;
  wants: TradeGoods;
  /** Kg nošeného zboží, které výprava už nese – víc z cesty tam a zpět u každého nákupu. */
  loadKg: number;
  /** Hotové zakázky, pro které jede – po odjezdu `open`. */
  orders: PlacedOrder[];
  /** Kolik kg obilí seznamu je osivo (`MarketTrip.seedKg`). */
  seedKg: number;
  /** Nákupy s pevným dnem ve výpravě – neprojde-li odjezd, zkusí se druhý den. */
  dated: VillagerRetry[];
  /** Nosiči, dopravní vozy a čluny výpravy (`marketTransport` – `shareCrews` po každém nákupu). */
  porters: number;
  carts: CartKind[];
  boats: number;
}

/** Den vesničanů: co ves ví o sobě a čím platí (líně – počítá se, jen když je potřeba). */
interface TripDay {
  state: VillageState;
  day: number;
  coverage: CraftCoverage;
  pool?: PaymentPool;
  ctx?: BuyingContext;
  adults?: number;
  /** Čluny doma, které smějí plout (`tradeHomeBoats`). */
  boats?: number;
  /** Výpravy dne po cílech v pořadí přijetí prvního nákupu. */
  hauls: Map<string, Haul>;
  /** Nákupy s pevným dnem, na které dnes nezbyli lidé ani vozy – zkusí se druhý den. */
  retry: Set<VillagerRetry>;
  /** Úseky cesty do vsí okolí podle id (líně – `stagesTo`). */
  stages: Map<string, number[]>;
}

function newTripDay(state: VillageState, day: number, coverage: CraftCoverage): TripDay {
  return { state, day, coverage, hauls: new Map(), retry: new Set(), stages: new Map() };
}

/**
 * Přebytek k platbě (`paymentPool`) – obilí a luštěniny nejvýš celé kg, které ves na trh dá
 * (`villageGoodStock` – kontrola výpravy).
 */
function poolOf(t: TripDay): PaymentPool {
  if (!t.pool) {
    const pool = paymentPool(t.state, t.day, t.coverage);
    pool.grainKg = Math.min(pool.grainKg, villageGoodStock(t.state, 'grain', t.day));
    pool.legumesKg = Math.min(pool.legumesKg, villageGoodStock(t.state, 'legumes', t.day));
    t.pool = pool;
  }
  return t.pool;
}

function ctxOf(t: TripDay): BuyingContext {
  return (t.ctx ??= buyingContext(t.state, t.day, t.coverage));
}

/** Voli, kteří půjdou s výpravami dne pro koupené vozy (`oxenForCarts`). */
function reservedOxen(t: TripDay): number {
  let oxen = 0;
  for (const haul of t.hauls.values()) oxen += oxenForCarts(haul.wants);
  return oxen;
}

/** Dopravní vozy dne – doma, s voly, kteří zbudou po volech pro koupené vozy (i `extraOxen`). */
function transportCarts(t: TripDay, extraOxen = 0): CartKind[] {
  const oxen = oxenHome(t.state, t.day) - reservedOxen(t) - extraOxen;
  return cartsWithOxen(tradeHomeCarts(t.state), oxen).map((cart) => cart.kind);
}

/** Čluny doma, které smějí plout (líně – `tradeHomeBoats`). */
function homeBoats(t: TripDay): number {
  return (t.boats ??= tradeHomeBoats(t.state).length);
}

/** Volní dospělí dne (líně – `marketFreeAdults`). */
function freeAdults(t: TripDay): number {
  return (t.adults ??= marketFreeAdults(t.state, t.day));
}

/**
 * Nosiči, vozy a čluny výprav dne (mutuje výpravy): v pořadí výprav každá vezme dopravu
 * `marketTransport` ze zbytku dopravních vozů, člunů a volných dospělých – jako při odjezdu jedna po
 * druhé. Bez člunů jen `marketCrew` jako dosud.
 */
function shareCrews(t: TripDay): void {
  let left = transportCarts(t);
  let boats = homeBoats(t);
  let adults = boats > 0 ? freeAdults(t) : 0;
  for (const haul of t.hauls.values()) {
    const crew = marketTransport(
      haul.give,
      haul.wants,
      left,
      tripTo(t, haul.village, boats, adults),
    );
    haul.porters = crew.porters;
    haul.carts = left.slice(0, crew.carts);
    haul.boats = crew.boats;
    left = left.slice(crew.carts);
    boats -= crew.boats;
    adults -= crew.porters;
  }
}

/** Lidé, vozy a čluny, které zbyly pro výpravu do jedné vsi, a kolik ještě unese. */
interface Space {
  carts: CartKind[];
  boats: number;
  adults: number;
  roomKg: number;
  /** Místo vzaly dnešní nákupy – jiné výpravy dne, nebo náklad téže výpravy. */
  taken: boolean;
  /** Místo vzaly dnešní nákupy, nebo jsou lidé či vozy na cestě – až se vrátí, unese víc. */
  held: boolean;
}

/**
 * Kolik kg nošeného zboží výprava do `village` ještě unese – volní dospělí a dopravní vozy jedné
 * cesty (`marketCarryKg`) bez nosičů a vozů ostatních výprav dne a bez toho, co už nese (dřívější
 * `carryKg` nákupu, Rozhodnutí plánu 3, bod 7: víc ves koupí příště). `extraOxen` – voli pro vůz,
 * který se zvažuje. Místo zabrané nákupem do téže vsi drží jako místo jiných výprav (`taken`) –
 * nákup, na který nezbylo, jede další cestou (`villagersRetry`). Čluny (boats.md – Vozí všechno, co
 * vůz): nákup, který do člunu jde (`boatable`), unese i čluny, které zbyly, po `BOATS.loadKg` s
 * `BOATS.crew` lidmi – jen do vsi, kam člun smí (`boatReaches`), a když výprava do ní veze jen zboží
 * do člunu (`boatCrew`); s tolika nákladem pak výprava odjede člunem (`marketTransport`).
 */
function spaceFor(t: TripDay, village: NearbyVillage, extraOxen = 0, boatable = false): Space {
  const own = t.hauls.get(village.villageId);
  let adults = freeAdults(t);
  let boats = homeBoats(t);
  const carts = transportCarts(t, extraOxen);
  let others = false;
  for (const haul of t.hauls.values()) {
    if (haul === own) continue;
    others = true;
    adults -= haul.porters;
    boats -= haul.boats;
    for (const kind of haul.carts) {
      const i = carts.indexOf(kind);
      if (i >= 0) carts.splice(i, 1);
    }
  }
  const taken = others || (own?.loadKg ?? 0) > EPSILON;
  let roomKg = marketCarryKg(Math.max(0, adults), carts);
  if (
    boatable &&
    boats > 0 &&
    boatReaches(t, village) &&
    (!own || boatCrew(own.give, own.wants, Infinity) !== null)
  ) {
    const crews = Math.floor(Math.max(0, adults) / BOATS.crew + EPSILON);
    roomKg = Math.max(roomKg, Math.min(boats, crews) * BOATS.loadKg);
  }
  return {
    carts,
    boats: Math.max(0, boats),
    adults: Math.max(0, adults),
    roomKg: Math.max(0, roomKg - (own?.loadKg ?? 0)),
    taken,
    held: taken || expeditionLaborNeed(t.state, t.day + 1) > 0,
  };
}

/** Nákup do výpravy dne (`add` – co přidá; výprava se založí až s prvním nákupem). */
interface HaulAdd {
  give: TradeGoods;
  wants: TradeGoods;
  loadKg: number;
  seedKg?: number;
  dated?: VillagerRetry;
  order?: PlacedOrder;
}

/** Přidá nákup do výpravy dne do `village` (mutuje) a znovu rozdělí lidi a vozy dne. */
function addToHaul(t: TripDay, village: NearbyVillage, add: HaulAdd): void {
  let haul = t.hauls.get(village.villageId);
  if (!haul) {
    haul = {
      village,
      give: {},
      wants: {},
      loadKg: 0,
      orders: [],
      seedKg: 0,
      dated: [],
      porters: 0,
      carts: [],
      boats: 0,
    };
    t.hauls.set(village.villageId, haul);
  }
  addTo(haul.give, add.give);
  addTo(haul.wants, add.wants);
  haul.loadKg += add.loadKg;
  haul.seedKg += add.seedKg ?? 0;
  if (add.dated) haul.dated.push(add.dated);
  if (add.order) haul.orders.push(add.order);
  shareCrews(t);
}

/** Přičte zboží (mutuje). */
function addTo(goods: TradeGoods, more: TradeGoods): void {
  for (const [good, amount] of Object.entries(more) as [TradeGood, number | undefined][]) {
    if (amount && amount > 0) goods[good] = (goods[good] ?? 0) + amount;
  }
}

/**
 * Zvažovaný nákup a přebytek po jeho platbě (`trial`); `limited` – koupí se méně, než chybí, jen
 * protože výprava víc neunese (zbytek jede další cestou).
 */
interface Option {
  item: BuyItem;
  plan: VillagerPurchase;
  trial: PaymentPool;
  village: NearbyVillage;
  loadKg: number;
  limited: boolean;
}

/**
 * Zvažovaný nákup; `'blocked'` – na nákup nezbyli lidé ani vozy, nebo totéž zboží veze výprava
 * vesničanů na cestě (čeká se na její výsledek) – zkusí se znovu (`villagersRetry`).
 */
type Considered = Option | 'blocked' | null;

/** Kolik práce nákup ušetří na čd, které stojí (platba a nosiči). */
function ratio(plan: VillagerPurchase): number {
  return plan.savedManDays / Math.max(EPSILON, plan.costManDays);
}

/**
 * Nejbližší ves okolí s řemeslníkem `craft` ze zprávy, kromě té, která zakázku na `good` nevzala
 * (`orderRefused` – rok ji vynechá a jede k další; Rozhodnutí plánu 3, bod 6).
 */
function craftsmanFor(t: TripDay, craft: Craft, good: OrderGood): NearbyVillage | null {
  return nearestWith(t.state, craft, (v) => orderRefused(t.state, t.day, v.villageId, good));
}

/**
 * Výrobek řemeslníků z přebytku `from` (port `consider` @ b4f8dadc): bez vlastního pracujícího
 * řemeslníka, bez živé zakázky u vsi okolí (jede se pro ni, až bude hotová), chybí do zásoby
 * (`craftTargets`) aspoň `CRAFT_BUYING.minKg`; cíl je nejbližší ves okolí, o jejímž řemeslníkovi
 * ves ví ze zprávy (`nearestWith`), kromě té, která zakázku nevzala (`orderRefused` – jede se
 * k další). Ves zaplatí, kolik z přebytku zaplatí a výprava unese, a porovná práci, kterou to za
 * dobu služby výrobku ušetří, s prací za platbu a nosiče (nosiči × dny výpravy). Veze-li výrobek
 * výprava vesničanů na cestě, čeká se na její výsledek (`'blocked'`).
 */
function considerProduct(t: TripDay, product: CraftProduct, from: PaymentPool): Considered {
  const { state, day } = t;
  const good = PRODUCT_GOOD[product];
  const craft = ORDER_CRAFT[good];
  if (ownCraftsmanWorks(state, craft) || nearbyOrder(state, day, good)) return null;
  if (onTheWay(state, good, 'villagers')) return 'blocked';
  const stock = productStock(state, product);
  const wanted = craftTargets(state, day)[product] - stock;
  if (wanted < CRAFT_BUYING.minKg) return null;
  const village = craftsmanFor(t, craft, good);
  if (!village) return null;
  const price = priceKg(state, village.villageId, good);
  const space = spaceFor(t, village, 0, true);
  if (space.roomKg < CRAFT_BUYING.minKg * price) return space.held ? 'blocked' : null;
  const ctx = ctxOf(t);
  const need = ctx.needs[product];
  // obilí na platbu ves vypěstuje znovu – u nástrojů už s nimi (cena jídla v práci při pokrytí
  // po nákupu), u ostatních výrobků při dnešním pokrytí nástroji
  const payCtx =
    product === 'toolsKg'
      ? withToolCoverage(state, ctx, productCoverage(stock + wanted, need))
      : ctx;
  const days = tripDays(t, village);
  const trial = { ...from };
  const dueKg = wanted * price;
  const paid = pay(
    payCtx,
    trial,
    Math.min(dueKg, space.roomKg),
    days,
    payValues(state, village.villageId),
  );
  const kg = paid.paidKg / price;
  if (kg < CRAFT_BUYING.minKg) return null;
  // člunem po řece méně lidí (boats.md – Vozí všechno, co vůz); bez člunů jako `marketCrew`
  const crew = marketTransport(
    paid.pay,
    { [good]: kg },
    space.carts,
    tripTo(t, village, space.boats, space.adults),
  );
  const years = 1 / PRODUCT_WEAR_PER_YEAR[product];
  const saved =
    yearlySaving(
      state,
      ctx,
      product,
      productCoverage(stock, need),
      productCoverage(stock + kg, need),
    ) * years;
  const cost = paid.labor + crew.porters * (crew.travelDays + MARKET.minStayDays + crew.backDays);
  return {
    item: good,
    plan: {
      good,
      villageId: village.villageId,
      amount: kg,
      pay: paid.pay,
      savedManDays: saved,
      costManDays: cost,
      worthIt: saved > cost + EPSILON,
    },
    trial,
    village,
    loadKg: Math.max(paid.weightKg, kg * TRADE_GOOD_VALUES[good].carryKg),
    // místo omezilo nákup a přebytek by zaplatil víc – zbytek jede další cestou (nekoupené
    // hostitelem zachytí zakázka, nebo odmítnutí)
    limited: space.roomKg < dueKg - EPSILON && paid.paidKg > space.roomKg - EPSILON,
  };
}

/**
 * Vůz od tesaře (port `considerCart` @ b4f8dadc; crafts.md – Nákup u sousedů, Vozy): ves bez
 * pracujícího tesaře, která vůz chce a nemá (`missingCart`), bez živé zakázky a bez výpravy, která
 * ho už veze, s volnými vycvičenými voly, kteří ho dovedou domů (`cartOxen`), u nejbližší vsi okolí
 * s tesařem ze zprávy (kromě té, která zakázku nevzala); celý vůz z přebytku, nebo nic. Ušetří, co
 * další vůz podle loňského roku vozů (`cartYearSaving`) za `CARTS.lifespanYears` let.
 */
function considerCart(t: TripDay, from: PaymentPool): Considered {
  const { state, day } = t;
  if (ownCraftsmanWorks(state, 'carpenter')) return null;
  const kind = missingCart(state);
  if (!kind) return null;
  const good = cartGoodOf(kind);
  if (nearbyOrder(state, day, good) || onTheWay(state, good)) return null;
  const village = craftsmanFor(t, 'carpenter', good);
  if (!village) return null;
  const space = spaceFor(t, village, cartOxen(kind));
  // volní voli – bez volů pro jiné koupené vozy a volů u vozů ostatních výprav dne
  let othersOxen = 0;
  for (const haul of t.hauls.values()) {
    if (haul.village.villageId === village.villageId) continue;
    othersOxen += haul.carts.reduce((n, kind) => n + cartOxen(kind), 0);
  }
  if (oxenHome(state, day) - reservedOxen(t) - othersOxen < cartOxen(kind)) {
    return space.held ? 'blocked' : null;
  }
  const days = tripDays(t, village);
  const price = priceKg(state, village.villageId, good);
  const values = payValues(state, village.villageId);
  // nejlehčí platba – obilí či luštěniny kg za kg; tolik výprava neunese, než se lidé vrátí
  if (space.roomKg < price / Math.max(values.grain, values.legumes) - EPSILON) {
    return space.held ? 'blocked' : null;
  }
  const trial = { ...from };
  const paid = pay(ctxOf(t), trial, price, days, values);
  if (paid.paidKg < price - EPSILON) return null;
  if (paid.weightKg > space.roomKg + EPSILON) return null;
  const crew = marketCrew(paid.pay, { [good]: 1 }, space.carts);
  const saved = cartYearSaving(state, kind) * CARTS.lifespanYears;
  const cost = paid.labor + crew.porters * days;
  return {
    item: 'cart',
    plan: {
      good,
      villageId: village.villageId,
      amount: 1,
      pay: paid.pay,
      savedManDays: saved,
      costManDays: cost,
      worthIt: saved > cost + EPSILON,
    },
    trial,
    village,
    loadKg: paid.weightKg,
    limited: false,
  };
}

/** Veze zboží `good` už některá výprava na trh na cestě (seznam `wants`)? */
function onTheWay(state: VillageState, good: TradeGood, by?: 'villagers'): boolean {
  return (state.trade?.expeditions ?? []).some(
    (e) =>
      e.kind === 'market' && (by === undefined || e.by === by) && (e.market?.wants[good] ?? 0) > 0,
  );
}

/**
 * Živá zakázka na `good` u vsi okolí (`placedOrder`). Zakázka u vsi mimo okolí (zaniklý hostitel,
 * výprava hráče nebo správce do vzdálené vsi) vesničanům nákup neblokuje – vyzvednout ji nemohou,
 * `readyTrips` jede jen do vsi okolí (plán 3, závěrečná kontrola).
 */
function nearbyOrder(state: VillageState, day: number, good: OrderGood): boolean {
  const villages = state.nearby?.villages ?? [];
  return (
    placedOrder(state, day, good, (villageId) =>
      villages.some((v) => v.villageId === villageId),
    ) !== null
  );
}

/**
 * Nákupy `items` z přebytku `pool` (mutuje `pool` i výpravy dne – port smyčky `planPurchases`
 * @ b4f8dadc; crafts.md – Nákup u sousedů, rozhodnutí Clauda): z jednoho přebytku napřed nákup,
 * který ušetří nejvíc práce na práci, kterou stojí; po každém ostatní znovu podle zbylého přebytku
 * a lidí a vozů, které zbyly. Nevýhodné jsou v seznamu s `worthIt` false (přebytek ani výpravy jim
 * nic nedají); nákup, na který nezbyli lidé ani vozy, a zbytek nákupu, který výprava neunesla
 * (`limited`), jdou do `t.retry`.
 */
function choosePurchases(
  t: TripDay,
  pool: PaymentPool,
  items: readonly BuyItem[],
): VillagerPurchase[] {
  const plans: VillagerPurchase[] = [];
  let left = [...items];
  while (left.length > 0) {
    const options: Option[] = [];
    for (const item of left) {
      const o =
        item === 'cart' ? considerCart(t, pool) : considerProduct(t, GOOD_PRODUCT[item], pool);
      if (o === 'blocked') t.retry.add(item);
      else if (o) options.push(o);
    }
    const best = options
      .filter((o) => o.plan.worthIt)
      .reduce<Option | null>(
        (top, o) => (top === null || ratio(o.plan) > ratio(top.plan) + EPSILON ? o : top),
        null,
      );
    if (!best) {
      plans.push(...options.map((o) => o.plan));
      break;
    }
    Object.assign(pool, best.trial);
    plans.push(best.plan);
    if (best.limited) t.retry.add(best.item);
    // nákupy jednoho cíle jedou jednou výpravou – nesou spolu, voli pro koupený vůz jdou s ní
    addToHaul(t, best.village, {
      give: best.plan.pay,
      wants: { [best.plan.good]: best.plan.amount },
      loadKg: best.loadKg,
      dated: best.item,
    });
    left = options.filter((o) => o !== best).map((o) => o.item);
  }
  return plans;
}

/**
 * Plán nákupů dne (stav nemění; port `planPurchases` @ b4f8dadc – markets.md, Pravidla 9,
 * Rozhodnutí plánu 3, bod 7): u každého výrobku bez vlastního pracujícího řemeslníka (nástroje,
 * keramika, dřevěné nářadí) a u vozu, který ves chce a nemá, výrobek, cíl, kolik, platba, ušetřená
 * práce a cena v čd – vyplatí-li se, ves koupí. Bez okolí prázdný.
 */
export function planVillagerPurchases(
  state: VillageState,
  day: number,
  coverage: CraftCoverage,
): VillagerPurchase[] {
  if (!state.nearby || state.people.length === 0) return [];
  const t = newTripDay(state, day, coverage);
  return choosePurchases(t, { ...poolOf(t) }, BUY_ITEMS);
}

/**
 * Hotové zakázky: výprava pro ně týž den, platba z přebytku cenou cíle. Do vsi, o jejímž moru ves ví
 * (`travelNearby`), se nejde – zakázka počká.
 */
function readyTrips(t: TripDay): void {
  for (const order of readyOrders(t.state, t.day)) {
    const village = travelNearby(t.state).find((v) => v.villageId === order.villageId);
    if (!village) continue;
    const bought = buyWith(t, village, order.good, order.amount);
    if (bought) addToHaul(t, village, { ...bought, order });
  }
}

/**
 * Zboží `good` (`amount`) s platbou z přebytku cenou cíle, nejvýš kolik výprava do `village` unese
 * (mutuje přebytek). Bez platby null – za nic se na trhu nic nekoupí.
 */
function buyWith(
  t: TripDay,
  village: NearbyVillage,
  good: OrderGood,
  amount: number,
): HaulAdd | null {
  const pool = poolOf(t);
  // bez přebytku nic nezaplatí – a cenu jídla v práci (`buyingContext`) netřeba počítat; krok
  // hřiven na kování se tak v chudé vsi neopakuje draze den co den
  if (pool.energyKg <= EPSILON || pool.grainKg + pool.legumesKg <= EPSILON) return null;
  const price = priceKg(t.state, village.villageId, good);
  // vůz domů táhnou voli – do člunu nejde
  const room = spaceFor(t, village, 0, !isCartGood(good)).roomKg;
  if (room <= EPSILON) return null;
  const paid = pay(
    ctxOf(t),
    pool,
    Math.min(amount * price, room),
    tripDays(t, village),
    payValues(t.state, village.villageId),
  );
  if (paid.paidKg <= EPSILON) return null;
  return {
    give: paid.pay,
    wants: { [good]: amount },
    loadKg: Math.max(paid.weightKg, amount * TRADE_GOOD_VALUES[good].carryKg),
  };
}

/**
 * Osivo 1. 9. a 1. 3. (port `buySeed` @ b4f8dadc; fields.md – Osivo pro ves bez zásob): chybí-li
 * aspoň `SEED_RESERVE.minKg`, ves zaplatí chybějící osivo (nejvýš, kolik výprava unese) u nejbližší
 * vsi okolí hřivnami (ne těmi, ze kterých vlastní kovář kove kování vozu – `ironOrderBarsKg`), pak
 * krávami nad ty, které ves drží (`surplusCows`), nejvýš `SEED_RESERVE.maxCows` – kráva jede, jen
 * když obilí za ni výprava unese (kus se na trhu prodá jen celý); s dobytčím morem na mapě vsi nebo
 * sousední (`cattlePlagueNearby` – plán nákaz 2026-12-04, Rozhodnutí plánu 6: skot neprodá) bez
 * krav. Seznam je obilí v hodnotě platby,
 * nejvýš kolik výprava unese (přeplatek za kus je v obilí jako dřív); osivem je z něj chybějící
 * osivo (`seedKg` – ves ho nesní), zbytek jde do zásob. Za méně než `minKg` osiva se nejede.
 * Vzaly-li místo dnešní nákupy, zbytek osiva jede další cestou (`villagersRetry`), ne až v dalším
 * okně setí; výprava, kterou místo omezilo jen nosností vsi, se neopakuje (hostitel ji mohl
 * odmítnout). Veze-li osivo výprava vesničanů na cestě, čeká se na její výsledek.
 */
function seedTrip(t: TripDay, again: boolean): void {
  const { state, day } = t;
  if (!again && !SEED_RESERVE.days.some((d) => isOn(day, d))) return;
  const shortKg = seedShortKg(state, day);
  if (shortKg < SEED_RESERVE.minKg) return;
  const village = nearestNearby(state);
  if (!village) return;
  if (seedOnTheWay(state)) {
    t.retry.add('seed');
    return;
  }
  const space = spaceFor(t, village);
  if (space.roomKg < SEED_RESERVE.minKg) {
    if (space.held) t.retry.add('seed');
    return;
  }
  const haul = t.hauls.get(village.villageId);
  const grainPrice = priceKg(state, village.villageId, 'grain');
  const dueKg = Math.min(shortKg, space.roomKg) * grainPrice;
  const barValue = priceKg(state, village.villageId, 'ironBars');
  // hřivny na kování vozů drží jen ves s kovářem – bez něj z nich kování nebude (Martin 4. 12. 2026)
  const forCarts = occupiedWorkshops(state, 'smith').length > 0 ? ironOrderBarsKg(state) : 0;
  const barsLeft =
    Math.floor((state.crafts?.ironBarsKg ?? 0) - forCarts + EPSILON) - (haul?.give.ironBars ?? 0);
  const ironBars = Math.max(0, Math.min(barsLeft, Math.ceil(dueKg / barValue - EPSILON)));
  let valueKg = ironBars * barValue;
  const cowValue = priceKg(state, village.villageId, 'cows');
  const cows = Math.max(
    0,
    Math.min(
      cattlePlagueNearby(state, day) ? 0 : surplusCows(state, day),
      villageGoodStock(state, 'cows', day) - (haul?.give.cows ?? 0),
      SEED_RESERVE.maxCows,
      Math.ceil((dueKg - valueKg) / cowValue - EPSILON),
      Math.floor((space.roomKg * grainPrice - valueKg) / cowValue + EPSILON),
    ),
  );
  valueKg += cows * cowValue;
  const getKg = Math.min(valueKg / grainPrice, space.roomKg);
  const seedKg = Math.min(getKg, shortKg);
  if (seedKg < SEED_RESERVE.minKg) return;
  if (space.taken && space.roomKg < shortKg - EPSILON && getKg > space.roomKg - EPSILON) {
    t.retry.add('seed');
  }
  addToHaul(t, village, {
    give: { ironBars, cows },
    wants: { grain: getKg },
    loadKg: Math.max(getKg, ironBars),
    seedKg,
    dated: 'seed',
  });
}

/**
 * Hotové kování vozu (kdykoli; wagons.md – Kování vozů, Martin 20. 10. 2026: „Pokud vesnice nemá
 * kováře, musí tesař (nebo jeho syn, pokud ho má) dojít do nejbližší vesnice, kde kovář je“;
 * 4. 12. 2026: „Hřivna je polotovar. Kování na vůz vyrábí kovář.“): vozy čekají na kování
 * (`cartIronShortKg` – bez kování doma a na cestě), ves nemá pracujícího kováře, žádná výprava
 * vesničanů nástroje neveze a nečeká se na zakázku nástrojů → seznam je chybějící kování jako
 * nástroje (železný výrobek kováře za cenu nástrojů) u nejbližší vsi okolí s kovářem ze zprávy
 * (kromě té, která zakázku nevzala), platba z přebytku. Kovář cizí vsi ho prodá ze zásoby, nebo
 * vyrobí na zakázku ze svých hřiven; výprava ho nese jako kování (`MarketTrip.cartIronKg` – odjezd
 * ve `villagerTripsDay`) a doma vůz dokončí `cartIronDay`. Hřivny se na kování nekupují.
 */
function cartIronTrip(t: TripDay): void {
  const { state, day } = t;
  const missing = cartIronShortKg(state);
  if (missing <= EPSILON || ownCraftsmanWorks(state, 'smith')) return;
  if (onTheWay(state, 'tools', 'villagers') || placedOrder(state, day, 'tools')) return;
  const village = craftsmanFor(t, 'smith', 'tools');
  if (!village) return;
  const bought = buyWith(t, village, 'tools', missing);
  if (bought) addToHaul(t, village, bought);
}

/**
 * Hroty pro lukaře (kdykoli; archery.md – Hroty, plán luku Úloha 9): lukař potřebuje hroty, které
 * nemá (`arrowheadsShort` – bez hrotů v dílně a na cestě), ves nemá pracujícího kováře, žádná
 * výprava vesničanů nástroje neveze a nečeká se na zakázku nástrojů → seznam je chybějící hroty jako
 * nástroje (8 g železa na hrot, cena nástrojů na kg) u nejbližší vsi okolí s kovářem ze zprávy,
 * platba z přebytku jako u kování vozů. Výprava je nese jako hroty (`MarketTrip.arrowheads` –
 * odjezd ve `villagerTripsDay`), doma přibudou do dílny lukaře. Ves bez kováře v okolí nekoupí
 * nic – lukař dělá jen luky.
 */
function arrowheadTrip(t: TripDay): void {
  const { state, day } = t;
  const missing = arrowheadsShort(state, day);
  if (missing <= 0 || ownCraftsmanWorks(state, 'smith')) return;
  if (onTheWay(state, 'tools', 'villagers') || placedOrder(state, day, 'tools')) return;
  const village = craftsmanFor(t, 'smith', 'tools');
  if (!village) return;
  const bought = buyWith(t, village, 'tools', arrowheadKg(missing));
  if (bought) addToHaul(t, village, bought);
}

/**
 * Luky a svazky šípů od lukaře souseda 15. 11. (archery.md – Pravidla 6.22; plán luku, Úloha 11):
 * ves nemá pracujícího lukaře a chybí jí luky nebo šípy do potřeby (`bowyerNeeds` mínus zásoba
 * vsi; svazek = 24 šípů, zaokrouhleno nahoru) → seznam jsou luky a svazky u nejbližší vsi okolí
 * s lukařem ze zprávy (kromě té, která zakázku nevzala), platba z přebytku obilím jako u kování
 * vozů – podle potřeby, ne podle ušetřené práce (luk práci neušetří). Lukař souseda je prodá ze
 * zásoby nad svou potřebu, jinak je udělá na zakázku (`orderTargets`). Veze-li totéž výprava
 * vesničanů, nebo čeká zakázka u vsi okolí, čeká se. Ves bez lukaře v okolí nekoupí nic.
 */
function bowyerTrip(t: TripDay): void {
  const { state, day } = t;
  if (!isOn(day, CRAFT_BUYING.day) || ownCraftsmanWorks(state, 'bowyer')) return;
  const needs = bowyerNeeds(state, day);
  const missing: [OrderGood, number][] = [
    ['bows', needs.bows - (state.arms?.bows ?? 0)],
    ['arrowBundles', Math.ceil((needs.arrows - (state.arms?.arrows ?? 0)) / ARROWS_PER_BUNDLE)],
  ];
  for (const [good, amount] of missing) {
    if (amount < 1 || onTheWay(state, good, 'villagers') || nearbyOrder(state, day, good)) continue;
    const village = craftsmanFor(t, 'bowyer', good);
    if (!village) continue;
    const bought = buyWith(t, village, good, amount);
    if (bought) addToHaul(t, village, bought);
  }
}

/**
 * Hřivny pro vlastního kováře 15. 11. (crafts.md – Kovář – houba, hřivny a vybavení; Martin
 * 4. 12. 2026: „Hřivna je polotovar. … Akorát se může rozhodnout, že je pro něj výhodnější nakoupit
 * hřivny od jiného kováře nebo od kupce, než si vyrábět vlastní“): ve vsi pracuje kovář, chybí mu
 * hřivny do zásoby (`smithBarsTargetKg`) aspoň `CRAFT_BUYING.minKg`, žádná výprava vesničanů hřivny
 * neveze a nečeká se na zakázku hřiven u vsi okolí. Cíl je nejbližší ves okolí s kovářem ze zprávy,
 * kromě té, která zakázku nevzala, a té, která u vsi sama hřivny objednala (dvě kovárny by si jinak
 * tavily navzájem). Koupí se, kolik zaplatí přebytek a unese výprava, jen když práce, kterou hřivny
 * ušetří (tavba, překování, uhlí a ruda – `barsSavedManDaysPerKg` podle rudiště kováře: z bahenní
 * rudy ≈ 11,2 čd, z krevelu ≈ 6,1 čd na kg), je víc než práce za platbu a nosiče – jako ostatní
 * nákupy vesničanů (návrh Clauda).
 */
function smithBarsTrip(t: TripDay): void {
  const { state, day } = t;
  if (!isOn(day, CRAFT_BUYING.day) || !ownCraftsmanWorks(state, 'smith')) return;
  if (onTheWay(state, 'ironBars', 'villagers') || nearbyOrder(state, day, 'ironBars')) return;
  const wanted = smithBarsTargetKg(state, day) - ironBarsKg(state);
  if (wanted < CRAFT_BUYING.minKg) return;
  const buyers = new Set(
    liveOrders(state, day)
      .filter((o) => o.good === 'ironBars')
      .map((o) => o.villageId),
  );
  const village = nearestWith(
    state,
    'smith',
    (v) => buyers.has(v.villageId) || orderRefused(state, day, v.villageId, 'ironBars'),
  );
  if (!village) return;
  const pool = poolOf(t);
  if (pool.energyKg <= EPSILON || pool.grainKg + pool.legumesKg <= EPSILON) return;
  const price = priceKg(state, village.villageId, 'ironBars');
  const space = spaceFor(t, village, 0, true);
  if (space.roomKg < CRAFT_BUYING.minKg * price) return;
  const trial = { ...pool };
  const paid = pay(
    ctxOf(t),
    trial,
    Math.min(wanted * price, space.roomKg),
    tripDays(t, village),
    payValues(state, village.villageId),
  );
  const kg = paid.paidKg / price;
  if (kg < CRAFT_BUYING.minKg) return;
  const crew = marketTransport(
    paid.pay,
    { ironBars: kg },
    space.carts,
    tripTo(t, village, space.boats, space.adults),
  );
  const saved = kg * barsSavedManDaysPerKg(smithOreFactor(state));
  const cost = paid.labor + crew.porters * (crew.travelDays + MARKET.minStayDays + crew.backDays);
  if (saved <= cost + EPSILON) return;
  Object.assign(pool, trial);
  addToHaul(t, village, {
    give: paid.pay,
    wants: { ironBars: kg },
    loadKg: Math.max(paid.weightKg, kg * TRADE_GOOD_VALUES.ironBars.carryKg),
  });
}

/** Veze osivo výprava vesničanů na cestě (`MarketTrip.seedKg`)? */
function seedOnTheWay(state: VillageState): boolean {
  return (state.trade?.expeditions ?? []).some(
    (e) => e.kind === 'market' && e.by === 'villagers' && (e.market?.seedKg ?? 0) > 0,
  );
}

/** Nákupy s pevným dnem, které vesničané dnes zkusí znovu (mutuje – paměť se smaže). */
function takeRetry(state: VillageState, day: number): VillagerRetry[] {
  const retry = state.trade?.villagersRetry;
  if (!retry || retry.day > day) return [];
  delete state.trade!.villagersRetry;
  return retry.goods;
}

/**
 * Den dalšího pokusu o nákupy, na které dnes nezbylo místo: den před návratem první výpravy na trh,
 * jejíž lidé a vozy jsou zítra ještě pryč – výprava rozhodnutá ten den vyrazí v den jejich návratu
 * (`marketFreeAdults` počítá lidi dne odjezdu); bez takové výpravy zítra. Opakování tak neodvede
 * jednoho dva dospělé, kteří doma zbyli, a nepíše se den co den.
 */
function retryDay(state: VillageState, day: number): number {
  let back = Infinity;
  for (const e of state.trade?.expeditions ?? []) {
    const returnDay = e.kind === 'market' ? e.market?.returnDay : undefined;
    if (returnDay !== undefined && returnDay > day + 1) back = Math.min(back, returnDay);
  }
  return back === Infinity ? day + 1 : back - 1;
}

/**
 * Vesničané na trhu – krok dne (mutuje stav; markets.md – Pravidla 9, Rozhodnutí plánu 3, bod 7),
 * hned za rezervou osiva: bez okolí nic. Napřed hotové zakázky, 15. 11. výrobky a vůz
 * (`planVillagerPurchases` – co se vyplatí) a hřivny kováře (`smithBarsTrip`), 1. 9. a 1. 3. osivo,
 * kdykoli hotové kování vozu (`cartIronTrip`); nástroje na výpravách dne nesou napřed chybějící
 * kování (`cartIronShortKg` – `MarketTrip.cartIronKg`), jen bez pracujícího kováře;
 * nákupy s pevným dnem, na které nezbyli lidé ani vozy nebo místo na výpravě, znovu (`retryDay` –
 * až se lidé vrátí). Co jde do jedné vsi, jede jednou výpravou (pobyt `MARKET.minStayDays`,
 * `by: 'villagers'`); výpravy odjíždějí v pořadí přijetí nákupů a každá počítá s lidmi a vozy,
 * které zbyly. Odmítne-li výpravu `planMarketTrip`, dnes nejede – zakázka a hřivny se zkusí druhý
 * den samy (i kování), nákupy s pevným dnem přes `villagersRetry`. Zakázka, pro kterou výprava
 * vyrazila, je
 * zase `open` do výsledku.
 */
export function villagerTripsDay(state: VillageState, day: number, coverage: CraftCoverage): void {
  const nearby = state.nearby;
  if (!nearby || nearby.villages.length === 0 || state.people.length === 0) return;
  const t = newTripDay(state, day, coverage);
  const again = takeRetry(state, day);
  readyTrips(t);
  const items = isOn(day, CRAFT_BUYING.day)
    ? BUY_ITEMS
    : BUY_ITEMS.filter((item) => again.includes(item));
  if (items.length > 0) choosePurchases(t, poolOf(t), items);
  smithBarsTrip(t);
  seedTrip(t, again.includes('seed'));
  cartIronTrip(t);
  arrowheadTrip(t);
  bowyerTrip(t);
  // nástroje od kováře nesou napřed kování vozů, které na něj čekají (jen bez pracujícího kováře)
  let ironShort = cartIronShortKg(state);
  if (ironShort > EPSILON && ownCraftsmanWorks(state, 'smith')) ironShort = 0;
  // hroty pro lukaře nesou nástroje po kování, taky jen bez pracujícího kováře
  let headsShort = ownCraftsmanWorks(state, 'smith') ? 0 : arrowheadsShort(state, day);
  for (const haul of t.hauls.values()) {
    const target = nearbyTarget(state, haul.village.villageId);
    const cartIronKg = Math.max(0, Math.min(haul.wants.tools ?? 0, ironShort));
    const arrowheads = Math.min(
      headsShort,
      arrowheadsInKg(Math.max(0, (haul.wants.tools ?? 0) - cartIronKg)),
    );
    const sent = target
      ? departMarketInPlace(
          state,
          day,
          { give: haul.give, wants: haul.wants, stayDays: MARKET.minStayDays },
          target,
          { by: 'villagers', seedKg: haul.seedKg, cartIronKg, arrowheads },
        )
      : null;
    if (!sent?.ok) {
      for (const item of haul.dated) t.retry.add(item);
      continue;
    }
    ironShort -= cartIronKg;
    headsShort -= arrowheads;
    for (const order of haul.orders) order.status = 'open';
  }
  if (t.retry.size > 0) {
    const trade = (state.trade ??= { expeditions: [], nextId: 1 });
    // paměť, na kterou ještě nedošlo, se nepřepíše – sloučí se
    const waiting = trade.villagersRetry;
    trade.villagersRetry = {
      day: Math.min(retryDay(state, day), waiting?.day ?? Infinity),
      goods: [...new Set([...(waiting?.goods ?? []), ...t.retry])],
    };
  }
}
