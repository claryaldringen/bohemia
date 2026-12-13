// Výprava na trh – domovská ves (markets.md – Pravidla 2 a 3; Rozhodnutí plánu 2, body 1, 2 a 6).
// Hráč pošle výpravu se zbožím na prodej, seznamem a dny pobytu (`departMarket`); výprava je druh
// karavany (`TradeExpedition.kind` `'market'`, bez stezky). Nosiči, honáci a vozy se spřežením jsou
// pryč v pevné dny cesty a pobytu (Martin 22. 11. 2026: „Po tu dobu bude samozřejmě pracovní síla
// chybět ve zdrojové vsi … ráno se vyrazí a večer vrátí“) – práce v okně dní (`expeditionLaborNeed`
// v trade.ts), vozy doma od `returnDay` (`marketTripsDay`). Příjezd jde do odchozí schránky vsi
// k hostiteli (market.ts – `joinMarket`), výsledek trhu přijde schránkou domů a výpravu uzavře
// (`applyMarketResult`). Kontroly výpravy jsou na jednom místě (`checkMarketTrip`) – volá je server
// i náhled ve webu. Vozy na trhu (Rozhodnutí plánu 3, bod 4): prodaný vůz nejede jako dopravní,
// koupený táhnou domů voli, kteří jdou s výpravou (`MarketTrip.oxen`). Lidé na trhu (bod 10) odejdou
// ze vsi jako tytéž osoby (`takePeople`), nosiči nejsou a s výsledkem se vrátí neprodaní
// (`restorePeople`) a přijdou koupení (`settlePeople`). Mince výpravy (Rozhodnutí plánu 4, bod 4) jsou
// jen ty v nákladu: při odjezdu ubydou vsi, na trhu se platí z nich a co neutratí, vrátí se domů
// v `unsold` – ze zásoby vsi se za výpravu podruhé neplatí. Kapacita šperkaře (gold.md – Pravidla 4;
// Rozhodnutí plánu 6, bod 6) jde s kovem v nákladu (`tripJewelleryG`) a nepoužitá se vrátí s výsledkem.
import { TOTAL_GAME_DAYS } from '../../calendar';
import type { RiverPath } from '../../world/skeleton/river-path';
import { legFloodWaits, type RouteFord } from '../../world/route-floods';
import {
  outboundLegPlan,
  returnLegPlan,
  type TravelLegPlan,
  type TravelParty,
} from '../../world/travel-legs';
import {
  TRAVEL_MAP_MILLI_DAYS,
  messengerLegDays,
  snowLeg,
  travelLegDays,
  withoutSnow,
  type TravelLeg,
} from '../../world/travel-tempo';
import {
  routeTolls,
  tripDayCoins,
  type RoutePatrols,
  type RouteTollPaid,
} from '../../war/patrol-route';
import { builtPiers } from '../boats/pier';
import { cloneState } from '../core/clone';
import { plagueKnownIn } from '../disasters/plague-news';
import { departsWithPlague, tripBringsPlagueHome } from '../disasters/plague-trips';
import {
  isVillageClosed,
  quarantineReturn,
  returningPorters,
  VILLAGE_CLOSED_REASON,
} from '../disasters/village-closed';
import { boatsAway, villageBoats } from '../crafts/boats';
import { cartOxen, cartsWithOxen, tradeHomeCarts } from '../crafts/carts';
import { arrowheadKg, arrowheadsInKg } from '../crafts/arrowheads';
import { ironTripHelpers } from '../crafts/cart-iron';
import { purchaseTravelers } from '../crafts/craft-buying';
import { oxenHome } from '../livestock/oxen';
import { awayFromWork, isAdult } from '../people/people';
import { BOATS, CARTS, GOLD, MARKET, TRADE, TRADE_GOOD_VALUES } from '../rules';
import type {
  CartKind,
  ChronicleEvent,
  MarketCart,
  MarketHorse,
  MarketKin,
  MarketOrder,
  MarketPerson,
  MarketResult,
  MarketService,
  MarketTarget,
  MarketTrip,
  TradeGood,
  TradeGoods,
  TradePeople,
  TripBy,
  VillageState,
} from '../types';
import {
  CART_GOODS,
  CATTLE_GOODS,
  COIN_GOOD,
  GOLD_GOOD,
  HORSE_GOODS,
  PEOPLE_GOODS,
  TRADE_GOODS,
  cartGoodKind,
  isCartGood,
  isCattleGood,
  isHorseGood,
  isLivestockGood,
  isPeopleGood,
  isPieceGood,
  withoutCoins,
} from './goods';
import { reservedSeedKg } from '../fields/seed';
import { rememberOrders } from './craft-orders';
import { addHorses, takeHorses } from './horse-trade';
import { addJewellery, jewelleryOf, useJewellery } from './jewellery';
import { newsPricesOf } from './coin-rate';
import { marketArrivalRef, rememberNews } from './market';
import {
  leavingGroups,
  restorePeople,
  settlePeople,
  takePeople,
  withoutGroups,
} from './market-people';
import { roundGold } from './market-prices';
import { emigrantList } from './people-trade';
import { addGood, addMarketCarts, expeditionLaborNeed, takeCarts, villageGoodStock } from './trade';
import { boatLegDays, homeTravelStages } from './travel-stages';
import { villageReport } from './village-report';
import { carriedMail } from '../core/tidings';

const EPSILON = 1e-9;

export const MARKET_STAY = 'Na trhu se zůstává aspoň den.';
export const MARKET_OVER_STOCK = 'Tolik ves nemá.';
export const MARKET_BAD_ORDER = 'Objednávka nemá správný tvar.';
export const MARKET_NO_PEOPLE = 'Na výpravu ves nemá dost dospělých.';
export const MARKET_NO_OXEN = 'Koupený vůz by domů neměl kdo táhnout.';
export const MARKET_WORLD_END = 'Výprava by se do konce světa nevrátila.';

/**
 * Dny cesty posla k vsi `target` – dotaz na kováře jiné vsi, dotaz na partnera, zpráva o hotové
 * zakázce (travel.md – Pravidla 1; Martin 6. 12. 2026: „předpokládejme, že posel běží“): tytéž
 * úseky jako výprava (`marketTargetStages`) dvakrát rychleji – `messengerLegDays`; posel vyráží
 * na začátku dne `startDay` a v zimě ho zdrží sníh (travel.md – Pravidla 1, sníh).
 */
export function messengerDays(
  state: Pick<VillageState, 'trails' | 'roads'>,
  target: Pick<MarketTarget, 'cells' | 'crossings'>,
  startDay: number,
): number {
  return messengerLegDays({ stages: marketTargetStages(state, target) }, startDay * 1000);
}

/**
 * Dny cesty po zemi tam a zpět po úsecích `stages` (zpět pozpátku) s odjezdem na začátku dne
 * `departDay` a pobytem `stayDays` (bez brodů a objížděk – odhad volby dopravy a práce vesničanů):
 * `travelLegDays` se sněhem (travel.md – Pravidla 1, sníh) – mimo zimu tam i zpět stejně.
 */
export function landTripDays(
  stages: readonly number[],
  departDay: number,
  stayDays: number,
): { there: number; back: number } {
  const there = travelLegDays({ stages }, departDay * 1000);
  const back = travelLegDays(
    { stages: [...stages].reverse() },
    (departDay + there + stayDays) * 1000,
  );
  return { there, back };
}

/**
 * Úseky cesty výpravy k hostiteli `target` (travel.md – Pravidla 1; `homeTravelStages`): domovská
 * mapa ze stezky vsi, `target.cells` dalších map z přejezdů `target.crossings` (index 0 = první
 * mapa za domovem, poslední = hostitel); chybějící přejezd (fakta mapy neznámá) = typická mapa
 * `TRAVEL_MAP_MILLI_DAYS`.
 */
export function marketTargetStages(
  state: Pick<VillageState, 'trails' | 'roads'>,
  target: Pick<MarketTarget, 'cells' | 'crossings'>,
): number[] {
  const crossings = Array.from(
    { length: Math.max(0, target.cells) },
    (_, i) => target.crossings?.[i] ?? TRAVEL_MAP_MILLI_DAYS,
  );
  return homeTravelStages(state, crossings);
}

/** Kopie zboží jen s kladnými položkami v pořadí `TRADE_GOODS`. */
function positiveGoods(goods: TradeGoods): TradeGoods {
  const out: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    const amount = goods[good] ?? 0;
    if (amount > 0) out[good] = amount;
  }
  return out;
}

/**
 * Lidé jedné cesty se zbožím `goods` a vozy `carts` (jedna jízda): s každým vozem
 * `CARTS.tradeCrew` lidí; na vozy kg zboží (nosič unese `TRADE.porterKg`), pak celé klády (kládu
 * bez vozu nesou `TRADE.logCarriers`); co se na vozy nevejde, nesou lidé; dobytek a koně ženou
 * honáci (`TRADE.headsPerDrover`, `TRADE.horsesPerDrover`). Kámen se nakládá jako u zásilky vazala
 * (`shipment.ts`): na každý započatý náklad čtyřkoláku `CARTS.tradeCrew` lidí, na vozy výpravy
 * nezáleží.
 */
function legCrew(goods: TradeGoods, carts: readonly CartKind[], extra: RawLoad = {}): number {
  let kg = extra.kg ?? 0;
  let logs = extra.logs ?? 0;
  let stone = 0;
  let heads = 0;
  let horses = 0;
  for (const good of TRADE_GOODS) {
    const amount = goods[good] ?? 0;
    if (!(amount > 0)) continue;
    if (isCattleGood(good)) heads += amount;
    else if (isHorseGood(good)) horses += amount;
    else if (good === 'logs') logs += amount;
    else if (good === 'stone') stone += amount;
    else kg += amount * TRADE_GOOD_VALUES[good].carryKg;
  }
  let room = carts.reduce((sum, kind) => sum + CARTS.loadKg[kind], 0);
  const kgOnCarts = Math.min(kg, room);
  room -= kgOnCarts;
  const logsOnCarts = Math.min(logs, Math.floor(room / TRADE_GOOD_VALUES.logs.carryKg + EPSILON));
  const porters = Math.max(0, Math.ceil((kg - kgOnCarts) / TRADE.porterKg - EPSILON));
  const logCarriers = Math.max(0, Math.ceil(logs - logsOnCarts - EPSILON)) * TRADE.logCarriers;
  const stoneLoads = Math.ceil(
    (stone * TRADE_GOOD_VALUES.stone.carryKg) / CARTS.loadKg['four-wheel'] - EPSILON,
  );
  const stoneCrew = Math.max(0, stoneLoads) * CARTS.tradeCrew;
  const drovers =
    Math.max(0, Math.ceil(heads / TRADE.headsPerDrover - EPSILON)) +
    Math.max(0, Math.ceil(horses / TRADE.horsesPerDrover - EPSILON));
  return carts.length * CARTS.tradeCrew + porters + logCarriers + stoneCrew + drovers;
}

/** Suroviny dílen na jedné cestě navíc ke zboží: kg (hlína, ruda, houba, hroty) a klády (ks). */
export interface RawLoad {
  kg?: number;
  logs?: number;
}

/**
 * Jedna jízda (Rozhodnutí 2): vozy z `carts` (v pořadí tradeCarts) vezou kg zboží a klády,
 * CARTS.tradeCrew lidí s každým vozem; zbytek nosiči TRADE.porterKg, klády bez vozu
 * TRADE.logCarriers, honáci TRADE.headsPerDrover / horsesPerDrover, kámen po nákladech čtyřkoláku
 * jako u zásilky vazala; porters = max(cesta tam s give, zpět s wants), aspoň 1; zvolí počet vozů
 * s nejméně lidmi, při shodě méně vozů. `wantsRaw` – suroviny dílen v nákladu zpět (výprava pro věci).
 */
export function marketCrew(
  give: TradeGoods,
  wants: TradeGoods,
  carts: readonly CartKind[],
  wantsRaw: RawLoad = {},
): { porters: number; carts: number } {
  let best = {
    porters: Math.max(1, legCrew(give, []), legCrew(wants, [], wantsRaw)),
    carts: 0,
  };
  for (let n = 1; n <= carts.length; n++) {
    const used = carts.slice(0, n);
    const porters = Math.max(1, legCrew(give, used), legCrew(wants, used, wantsRaw));
    if (porters < best.porters) best = { porters, carts: n };
  }
  return best;
}

/**
 * Dny cesty výpravy člunem tam a zpět po řece `river` (Rozhodnutí plánu, bod 6; boats.md – Proti
 * proudu pomaleji; plán 2026-12-05-travel-tempo – Návrh Clauda 4): `boatLegDays` – člun drží poměr
 * k chůzi tempem výprav; k cíli po proudu tam `BOATS.downMps` a zpět `BOATS.upMps`, k cíli proti
 * proudu naopak.
 */
export function boatTravelDays(river: RiverPath): { there: number; back: number } {
  const down = boatLegDays(river.cells, BOATS.downMps);
  const up = boatLegDays(river.cells, BOATS.upMps);
  return river.direction === 'down' ? { there: down, back: up } : { there: up, back: down };
}

/**
 * Kolik člunů vyžaduje jedna cesta se zbožím `goods` (návrh Clauda – výprava jede celá člunem, nebo
 * celá po zemi): kg zboží, klády i kámen po kg (`TRADE_GOOD_VALUES.carryKg`) na čluny po
 * `BOATS.loadKg`; null – zboží do člunu nejde (dobytek a koně jdou po svých, lidé na prodej pěšky,
 * vozy táhnou voli).
 */
function boatLoads(goods: TradeGoods): number | null {
  let kg = 0;
  for (const good of TRADE_GOODS) {
    const amount = goods[good] ?? 0;
    if (!(amount > 0)) continue;
    if (isLivestockGood(good) || isPeopleGood(good) || isCartGood(good)) return null;
    kg += amount * TRADE_GOOD_VALUES[good].carryKg;
  }
  return Math.max(0, Math.ceil(kg / BOATS.loadKg - EPSILON));
}

/**
 * Posádka výpravy celé člunem (boats.md – Vozí všechno, co vůz; Zbytek podle vozů – kdo pluje):
 * nejméně člunů, do kterých se vejde náklad cesty tam (`give`) i zpět (`wants`), aspoň jeden,
 * s `BOATS.crew` lidmi na člun. null – náklad do člunů nejde (`boatLoads`), nebo se do `boats`
 * člunů nevejde.
 */
export function boatCrew(
  give: TradeGoods,
  wants: TradeGoods,
  boats: number,
): { porters: number; boats: number } | null {
  const there = boatLoads(give);
  const back = boatLoads(wants);
  if (there === null || back === null) return null;
  const n = Math.max(1, there, back);
  if (n > boats) return null;
  return { porters: n * BOATS.crew, boats: n };
}

/** Doprava výpravy (`marketTransport`): lidé, vozy, čluny a dny cesty tam a zpět. */
export interface MarketTransport {
  porters: number;
  carts: number;
  /** Čluny výpravy – 0 = jede po zemi. */
  boats: number;
  travelDays: number;
  backDays: number;
}

/** Co o cestě výpravy potřebuje volba dopravy (`marketTransport`). */
export interface TransportTrip {
  /** Úseky cesty po zemi (`marketTargetStages`) – dny `landTripDays` tam i zpět. */
  stages: readonly number[];
  /** Den odjezdu – v zimě cestu po zemi zdrží sníh (`landTripDays`). */
  departDay: number;
  stayDays: number;
  /** Čluny doma, které smějí plout (`tradeHomeBoats` – ves s molem v provozu; jinak 0). */
  boats: number;
  /** Řeka kostry k cíli (`MarketTarget.river`); chybí – cíl na řece neleží. */
  river?: RiverPath;
  /** Volní dospělí – posádka člunů nejvýš tolik. */
  adults: number;
}

/**
 * Doprava výpravy (boats.md – Pravidla: kdy pojede člun místo vozu, si vesničané volí sami; plán
 * Monoxyly a molo – Rozhodnutí plánu, body 4 a 6): po zemi jako dosud (`marketCrew` s vozy `carts`,
 * `travelLegDays` úseků tam i zpět). Člunem jede celá výprava (`boatCrew`, návrh Clauda), jen když jsou
 * čluny doma, cíl leží na řece (`river`), posádka nepřeroste volné dospělé, výprava se nevrátí
 * později než po zemi (`boatTravelDays`) a ušetří práci – lidé × dny cesty a pobytu; při shodě po
 * zemi. Bez člunů nebo bez řeky výsledek po zemi bit po bitu jako dosud.
 */
export function marketTransport(
  give: TradeGoods,
  wants: TradeGoods,
  carts: readonly CartKind[],
  trip: TransportTrip,
): MarketTransport {
  const land = marketCrew(give, wants, carts);
  const days = landTripDays(trip.stages, trip.departDay, trip.stayDays);
  const byLand = { ...land, boats: 0, travelDays: days.there, backDays: days.back };
  if (trip.boats < 1 || !trip.river) return byLand;
  const crew = boatCrew(give, wants, trip.boats);
  if (!crew || crew.porters > trip.adults) return byLand;
  const legs = boatTravelDays(trip.river);
  if (legs.there + legs.back > days.there + days.back) return byLand;
  const boatWork = crew.porters * (legs.there + trip.stayDays + legs.back);
  const landWork = land.porters * (days.there + trip.stayDays + days.back);
  if (!(boatWork < landWork - EPSILON)) return byLand;
  return {
    porters: crew.porters,
    carts: 0,
    boats: crew.boats,
    travelDays: legs.there,
    backDays: legs.back,
  };
}

/**
 * Čluny doma pro výpravu (id vzestupně): jen ves s molem v provozu (`builtPiers` – člun bez mola
 * stojí, Rozhodnutí plánu, bod 3), bez člunů na jiné výpravě (`boatsAway`). Stav nemění.
 */
export function tradeHomeBoats(state: Pick<VillageState, 'boats' | 'piers' | 'trade'>): number[] {
  const boats = villageBoats(state);
  if (boats.length === 0 || builtPiers(state).length === 0) return [];
  const away = boatsAway(state);
  return boats
    .filter((b) => !away.has(b.id))
    .map((b) => b.id)
    .sort((a, b) => a - b);
}

/**
 * Voli na koupené vozy ze seznamu `wants` (markets.md – Rozhodnutí plánu 3, bod 4): Σ
 * `cartOxen(druh)` × kusy – dvoukolák táhne jeden, čtyřkolák dva (oxen.md – Potah). Jdou
 * s výpravou bez vozu a koupené vozy dovedou domů; hráč je nezadává, spočítá je server i náhled.
 */
export function oxenForCarts(wants: TradeGoods): number {
  return CART_GOODS.reduce(
    (sum, good) => sum + cartOxen(cartGoodKind(good)) * (wants[good] ?? 0),
    0,
  );
}

/**
 * Vozy, které jedou s výpravou (jeden zdroj pravdy pro kontrolu výpravy i náhled správce): vozy
 * doma bez prodaných (`withoutSoldCarts`), ke spřežení jen voli, kteří zbydou po prodaných volech
 * a po volech pro koupené vozy (`oxenForCarts`). Stav nemění.
 */
export function tripCarts(
  homeCarts: readonly CartKind[],
  oxenHome: number,
  give: TradeGoods,
  wants: TradeGoods,
): CartKind[] {
  const oxen = oxenHome - (give.trainedOxen ?? 0) - oxenForCarts(wants);
  return cartsWithOxen(
    withoutSoldCarts(
      homeCarts.map((kind) => ({ kind })),
      give,
    ),
    oxen,
  ).map((cart) => cart.kind);
}

/**
 * Vozy doma bez vozů, které výprava prodá (`give`): z každého druhu posledních `give[g]` – v pořadí
 * `tradeHomeCarts` (druh, pak id) nejmladší volné, tytéž, které při odjezdu prodá `addGood` →
 * `removeIdleCart`. Prodaný vůz odjede bez spřežení jako prodaní voli a dopravní není.
 */
function withoutSoldCarts<T extends { kind: CartKind }>(
  homeCarts: readonly T[],
  give: TradeGoods,
): T[] {
  const out = [...homeCarts];
  for (const good of CART_GOODS) {
    const kind = cartGoodKind(good);
    let sold = give[good] ?? 0;
    for (let i = out.length - 1; i >= 0 && sold > 0; i--) {
      if (out[i]!.kind !== kind) continue;
      out.splice(i, 1);
      sold--;
    }
  }
  return out;
}

/** Zboží má správný tvar: čísla konečná a nezáporná, kusové zboží celé (server je autorita). */
function goodsShapeOk(goods: TradeGoods): boolean {
  for (const [good, amount] of Object.entries(goods)) {
    if (amount === undefined) continue;
    if (!Number.isFinite(amount) || amount < 0) return false;
    if (isPieceGood(good as keyof TradeGoods) && !Number.isInteger(amount)) return false;
  }
  return true;
}

/**
 * Objednávka má správný tvar: zboží obou seznamů (`goodsShapeOk`) a mince jen v „Dáš“ – na seznam
 * „Dostaneš“ se nedávají, prodávající je bere za cokoli, co nabízí (markets.md – Rozhodnutí plánu 4,
 * bod 1).
 */
function orderShapeOk({ give, wants }: MarketOrder): boolean {
  return goodsShapeOk(give) && goodsShapeOk(wants) && !((wants[COIN_GOOD] ?? 0) > 0);
}

/** Vstup kontroly bez stavu vsi – server ho skládá ze stavu, web z pohledu dvorce (Úloha 7). */
export interface MarketTripCheck {
  /** Kolik ves má každého zboží z `give` (`villageGoodStock`). */
  stock: TradeGoods;
  /**
   * Druhy vozů doma v pořadí `tradeHomeCarts`, bez ohledu na voly (jede jen, co voli utáhnou;
   * prodané vozy z `give` – poslední svého druhu – nejedou).
   */
  homeCarts: readonly CartKind[];
  /**
   * Vycvičení voli doma (`oxenHome`) – prodaní voli z `give` vůz netáhnou; koupené vozy táhnou
   * voli, kteří zbudou po dopravních vozech.
   */
  oxenHome: number;
  /** Volní dospělí v den odjezdu (`marketFreeAdults`) – nosiči jsou lidé vsi. */
  adults: number;
  /**
   * Úseky cesty k hostiteli po mapách (`marketTargetStages` – travel.md, Pravidla 1): domovská mapa
   * první, hostitelova poslední; cesta zpět je táž pozpátku.
   */
  stages: readonly number[];
  /**
   * Čluny doma (`tradeHomeBoats`) a molo v provozu (boats.md – Vozí všechno, co vůz): výprava může
   * jet člunem (`marketTransport`), jen má-li ves obojí a hostitel leží na řece (`river`). Chybí =
   * bez člunů.
   */
  homeBoats?: number;
  hasPier?: boolean;
  /** Řeka kostry k hostiteli (`MarketTarget.river`); chybí – jen po zemi. */
  river?: RiverPath;
  /**
   * Brody řek kostry na cestě bez mostu (`MarketTarget.fords` – plán mostů, Úloha 18): po zemi
   * výprava za povodně té mapy v den, kdy jí prochází, počká na jejím kraji (`legFloodWaits`) – dny
   * čekání jsou v `travelDays` a `backDays`. Chybí = bez čekání.
   */
  fords?: readonly RouteFord[];
  /**
   * Hlídky na cestě tam i zpět (`MarketTarget.patrols` – docs/design/patrols.md, Rozhodnutí plánu
   * 7): výprava zaplatí mýto při odjezdu, objede mapu (přejezd mapy navíc – `TravelLeg.detours`,
   * dny v `travelDays` a `backDays`), nebo nejede (`routeTolls`). Chybí = cestou žádná hlídka.
   */
  patrols?: RoutePatrols;
  /** Mince vsi (`villageGoodStock`) – na mýto hlídkám jdou ty, které nejedou v `give`. Chybí = 0. */
  coins?: number;
  /** Dnešek – den odeslání (dnešek vsi je už spočtený). */
  day: number;
  /**
   * Kovář jde sám (markets.md – Rozhodnutí plánu 3, bod 9): bez nosičů a vozů (porters 0, carts 0),
   * bez kontroly volných dospělých – je pryč jako `Person.away` (`'craft'`), práce výpravy 0.
   * Chybí = výprava s posádkou (`marketCrew`).
   */
  alone?: true;
  /**
   * Ves je zavřená (`isVillageClosed` – plán nákaz 2026-12-04, Rozhodnutí plánu 11): výprava nejede
   * (`VILLAGE_CLOSED_REASON`). Chybí = otevřená.
   */
  closed?: true;
}

export type MarketCheck =
  | {
      ok: true;
      porters: number;
      carts: number;
      /** Voli bez vozu, kteří jdou s výpravou pro koupené vozy (`oxenForCarts(wants)`). */
      oxen: number;
      /** Dní cesty tam (i s čekáním u zatopeného brodu a objížďkou). */
      travelDays: number;
      departDay: number;
      arriveDay: number;
      returnDay: number;
      /** Tisíciny dne na domovské mapě jedním směrem (`stages[0]`) – `TradeExpedition.homeMilli`. */
      homeMilli: number;
      /**
       * Cesta po zemi tam a zpět po úsecích map s čekáním u brodů a objížďkami (`TravelLeg`); dny
       * cesty jsou `travelLegDays` nohou. Chybí = výprava jede člunem.
       */
      legs?: { there: TravelLeg; back: TravelLeg };
      /**
       * Výprava jede člunem (`marketTransport`): kolik člunů a dní cesty domů (liší se od cesty tam
       * – po proudu a proti němu; po zemi jen jiným čekáním u zatopeného brodu). Chybí = po zemi,
       * domů jako tam.
       */
      boats?: number;
      backDays?: number;
      /**
       * Mýto hlídkám na cestě tam i zpět (`routeTolls`), které ves zaplatí při odjezdu – mince
       * celkem a komu kolik. Chybí = výprava nic neplatí.
       */
      tollCoins?: number;
      tollPaid?: RouteTollPaid[];
    }
  | { ok: false; reason: string };

/**
 * Jediné místo kontrol výpravy (markets.md – Rozhodnutí plánu 2, bod 2) – volá ho planMarketTrip
 * i náhled ve webu. V pořadí: pobyt celé dny, nejméně `MARKET.minStayDays`; zboží `give` nejvýš,
 * co ves má (`stock` – chovné krávy ani koně pod jezdci se tak prodat nedají); prodané vozy nejedou
 * jako dopravní (`withoutSoldCarts`); napřed se rezervují voli pro koupené vozy (`oxenForCarts`,
 * nestačí-li voli po prodeji, `MARKET_NO_OXEN`; Rozhodnutí plánu 3, bod 4) a dopravní vozy jedou jen
 * s ostatními voly (`cartsWithOxen`); nosiči nejvýš volní dospělí; tvar objednávky (konečná
 * nezáporná čísla, kusy celé, mince ne v seznamu – `orderShapeOk`) napřed; návrat před koncem světa.
 * Prázdné `give` i `wants` jsou dovolené (výprava „na pivo“). Mince v `give` (Rozhodnutí plánu 4,
 * bod 4) jdou týmiž kontrolami – celé kusy, nejvýš zásoba – a nic neváží; nákup za ně drží nosnost
 * cesty domů, protože nosiče určuje celý seznam `wants` (`marketCrew`) a koupit jde nejvýš on. Kovář,
 * který jde sám (`alone`), nebere nosiče ani vozy a volné dospělé se nekontroluje (Rozhodnutí
 * plánu 3, bod 9). Data: výprava vyrazí ráno dne po odeslání (`departDay`), na trh přijde po dnech
 * cesty (`arriveDay`), tržní dny `arriveDay` … `arriveDay` + pobyt − 1, `returnDay` je první den doma.
 * Ze zavřené vsi (`closed`) nejede žádná výprava – důvod napřed (`VILLAGE_CLOSED_REASON`).
 * Hlídky na cestě (`patrols` – docs/design/patrols.md, Rozhodnutí plánu 7) po nosičích: zastaví-li
 * výpravu vlastní hlídka, nejede (`PATROL_BLOCKED_REASON`); mýto na domovské a cílové mapě platí
 * z mincí mimo `give`, bez nich nejede (`PATROL_TOLL_REASON`); mapu mezi nimi zaplatí, je-li mýto
 * nejvýš přejezd mapy lidí výpravy (`tripDayCoins` – kovář sám je jeden člověk – ×
 * `TRAVEL_MAP_MILLI_DAYS` ÷ 1000), jinak ji objede – přejezd mapy navíc (`TravelLeg.detours`).
 * Dny cesty (travel.md – Pravidla 1; plán 2026-12-05-travel-tempo – Návrh Clauda 3 a 5): po zemi
 * `travelLegDays` úseků `stages` (zpět pozpátku) s objížďkami a čekáním u zatopeného brodu v den
 * průchodu jeho mapou (`legFloodWaits` – tam od `departDay`, zpět od konce pobytu); člunem
 * `boatTravelDays` a objeté mapy po přejezdu mapy.
 */
export function checkMarketTrip(order: MarketOrder, input: MarketTripCheck): MarketCheck {
  if (input.closed) return { ok: false, reason: VILLAGE_CLOSED_REASON };
  if (!orderShapeOk(order)) return { ok: false, reason: MARKET_BAD_ORDER };
  if (!Number.isInteger(order.stayDays) || order.stayDays < MARKET.minStayDays) {
    return { ok: false, reason: MARKET_STAY };
  }
  for (const good of TRADE_GOODS) {
    const amount = order.give[good] ?? 0;
    if (amount > 0 && amount > (input.stock[good] ?? 0)) {
      return { ok: false, reason: MARKET_OVER_STOCK };
    }
  }
  // voli pro koupené vozy jsou rezervovaní napřed – dopravní vozy jedou jen s ostatními; prodaní
  // voli ani prodaný vůz nejedou (vůz jede jen se svými voly)
  const oxen = input.oxenHome - (order.give.trainedOxen ?? 0);
  const reserved = oxenForCarts(order.wants);
  if (reserved > oxen) return { ok: false, reason: MARKET_NO_OXEN };
  // kovář jde sám – bez nosičů a vozů, volní dospělí se nekontrolují
  const stages = input.stages;
  const departDay = input.day + 1;
  const days = landTripDays(stages, departDay, order.stayDays);
  const transport: MarketTransport = input.alone
    ? { porters: 0, carts: 0, boats: 0, travelDays: days.there, backDays: days.back }
    : marketTransport(
        order.give,
        order.wants,
        tripCarts(input.homeCarts, input.oxenHome, order.give, order.wants),
        {
          stages,
          departDay,
          stayDays: order.stayDays,
          boats: input.hasPier ? (input.homeBoats ?? 0) : 0,
          ...(input.river ? { river: input.river } : {}),
          adults: input.adults,
        },
      );
  const { porters, carts, boats } = transport;
  if (!input.alone && porters > input.adults) return { ok: false, reason: MARKET_NO_PEOPLE };
  // hlídky na cestě: mýto z mincí mimo náklad, objížďka přejezd mapy (patrols.md)
  const toll = input.patrols
    ? routeTolls(input.patrols, {
        coins: (input.coins ?? 0) - (order.give[COIN_GOOD] ?? 0),
        dayCoins: tripDayCoins(input.alone ? 1 : porters),
        detourDays: TRAVEL_MAP_MILLI_DAYS / 1000,
      })
    : null;
  if (toll && !toll.ok) return toll;
  const detoursThere = toll?.detourMaps.there ?? [];
  // objeté mapy cesty zpět: index `routeMaps` → úsek cesty zpět (pozpátku)
  const detoursBack = (toll?.detourMaps.back ?? []).map((i) => stages.length - 1 - i);
  let travelDays: number;
  let backDays: number;
  let legs: { there: TravelLeg; back: TravelLeg } | undefined;
  if (boats > 0) {
    // člun pluje po řece a brod nepřechází; objetá mapa přidá její přejezd
    travelDays = transport.travelDays + detourDays(detoursThere.length);
    backDays = transport.backDays + detourDays(detoursBack.length);
  } else {
    // po zemi výprava u zatopeného brodu počká, až voda opadne (plán mostů, Úloha 18) – v den,
    // kdy jeho mapou prochází, po objížďkách před ním
    const there = tripLeg(stages, detoursThere, input.fords, departDay, false);
    travelDays = travelLegDays(there);
    const back = tripLeg(
      [...stages].reverse(),
      detoursBack,
      input.fords,
      departDay + travelDays + order.stayDays,
      true,
    );
    backDays = travelLegDays(back);
    legs = { there, back };
  }
  const arriveDay = departDay + travelDays;
  const returnDay = arriveDay + order.stayDays + backDays;
  if (returnDay >= TOTAL_GAME_DAYS) return { ok: false, reason: MARKET_WORLD_END };
  return {
    ok: true,
    porters,
    carts,
    oxen: reserved,
    travelDays,
    departDay,
    arriveDay,
    returnDay,
    homeMilli: stages[0] ?? 0,
    ...(legs ? { legs } : {}),
    ...(boats > 0 ? { boats, backDays } : backDays !== travelDays ? { backDays } : {}),
    ...(toll && toll.tollCoins > 0 ? { tollCoins: toll.tollCoins, tollPaid: toll.tollPaid } : {}),
  };
}

/** Celé dny přejezdů `maps` objetých map (člun – `checkMarketTrip`, zásilka); bez objížďky 0. */
export function detourDays(maps: number): number {
  return maps > 0 ? Math.ceil((maps * TRAVEL_MAP_MILLI_DAYS) / 1000 - EPSILON) : 0;
}

/**
 * Noha cesty po zemi (`checkMarketTrip`, zásilka – `dispatchShipment`): úseky `stages` v pořadí cesty, objížďky `detours`
 * (indexy úseků) a čekání u zatopených brodů `fords` od dne `startDay` (`legFloodWaits`; `back` –
 * cesta zpět). Prázdné objížďky a čekání v noze nejsou.
 */
export function tripLeg(
  stages: readonly number[],
  detours: readonly number[],
  fords: readonly RouteFord[] | undefined,
  startDay: number,
  back: boolean,
): TravelLeg {
  const leg: TravelLeg = {
    stages: [...stages],
    ...(detours.length > 0 ? { detours: [...detours] } : {}),
  };
  const waits = legFloodWaits(fords, leg, startDay, back);
  // sníh (travel.md – Pravidla 1): mapa vstoupená v zimě ÷ `TRAVEL.snowPace` – týž výpočet jako brody
  return snowLeg(waits.some((w) => w > 0) ? { ...leg, waitDays: waits } : leg, startDay * 1000);
}

export type MarketPlan =
  | (Extract<MarketCheck, { ok: true }> & {
      cartIds: number[];
      /** Čluny výpravy (id – `TradeExpedition.boats`); chybí = po zemi. */
      boatIds?: number[];
    })
  | { ok: false; reason: string };

/**
 * Volní dospělí v den odjezdu (`day` + 1): dospělí vsi bez lidí pryč (`awayFromWork`) bez lidí na
 * výpravách, které jsou na cestě i zítra (`expeditionLaborNeed`), na nákupech u sousedů
 * a s vozy pro kování – stejné lidi bere `expeditionLaborToday`. Nosiči výpravy jsou nejvýš oni;
 * pomocník je jeden a použije ho i náhled ve webu.
 */
export function marketFreeAdults(state: VillageState, day: number): number {
  const adults = state.people.filter((p) => isAdult(p, day) && !awayFromWork(p, day)).length;
  const busy =
    expeditionLaborNeed(state, day + 1) + purchaseTravelers(state) + ironTripHelpers(state);
  return Math.max(0, adults - busy);
}

/** Lidé na prodej výpravy a volní nosiči bez nich (`marketTripPeople`). */
export interface MarketTripPeople {
  /** Kolik skupin každého druhu s celým `give` doopravdy odejde. */
  stock: TradePeople;
  /** Volní dospělí bez odcházejících (`marketFreeAdults`). */
  adults: number;
}

/**
 * Lidé na prodej výpravy se zbožím `give` (markets.md – Rozhodnutí plánu 3, bod 10): kolik skupin
 * druhu odejde (`leavingGroups` – rodiny, muži a ženy berou z týchž lidí) a volní dospělí nad
 * mělkou kopií vsi bez nich – nosičem není nikdo z prodávaných. Bere to kontrola výpravy
 * (`planMarketTrip`) a náhled ve webu se na to ptá serveru pro vybrané počty (návrh Clauda, plán 3,
 * Úloha 11): výběr je postupný a pořadí mužů a žen se s odchodem rodin a mužů mění (přeplnění
 * domů), takže model všech kombinací by stál (F+1)·(M+2) výběrů. Stav nemění. `reserved` – otroci
 * z nabídky vsi (výprava správce – `DepartOptions.reserved`); výprava hráče ji nebere.
 */
export function marketTripPeople(
  state: VillageState,
  day: number,
  give: TradeGoods,
  reserved?: ReadonlySet<number>,
): MarketTripPeople {
  const leaving = leavingGroups(state, day, give, reserved);
  return {
    stock: {
      families: leaving.families.length,
      men: leaving.men.length,
      women: leaving.women.length,
      // otroci jen > 0 (jako `peopleOf`) – bez nich by kontrola dala zásobu 0 (`MARKET_OVER_STOCK`)
      ...(leaving.slaves.length > 0 ? { slaves: leaving.slaves.length } : {}),
    },
    adults: marketFreeAdults(withoutGroups(state, emigrantList(leaving)), day),
  };
}

/**
 * checkMarketTrip nad stavem: stock = villageGoodStock(state, g, day) zboží z give, homeCarts =
 * druhy z tradeHomeCarts, oxenHome = oxenHome(state, day), adults = marketFreeAdults (kovář, který
 * jde sám – `alone` –, dospělé nepočítá: 0); cartIds = prvních `carts` vozů bez prodaných
 * (`withoutSoldCarts`), které po prodeji voli utáhnou. Lidé na prodej (markets.md – Rozhodnutí
 * plánu 3, bod 10) a volní dospělí bez nich z `marketTripPeople` – na totéž se ptá náhled ve webu.
 * `reserved` – otroci z nabídky vsi, kteří jako rodina, muž ani žena neodejdou (výprava správce).
 * Zavřená ves (`isVillageClosed`) jde do kontroly jako `closed` – nejede nikdo.
 */
export function planMarketTrip(
  state: VillageState,
  day: number,
  order: MarketOrder,
  target: MarketTarget,
  { alone, reserved }: { alone?: true; reserved?: ReadonlySet<number> } = {},
): MarketPlan {
  const homeCarts = tradeHomeCarts(state);
  const homeBoats = tradeHomeBoats(state);
  const oxen = oxenHome(state, day);
  const people = marketTripPeople(state, day, order.give, reserved);
  const stock: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    if (!((order.give[good] ?? 0) > 0)) continue;
    stock[good] = isPeopleGood(good) ? people.stock[good] : villageGoodStock(state, good, day);
  }
  const check = checkMarketTrip(order, {
    stock,
    homeCarts: homeCarts.map((c) => c.kind),
    oxenHome: oxen,
    adults: alone ? 0 : people.adults,
    stages: marketTargetStages(state, target),
    homeBoats: homeBoats.length,
    hasPier: builtPiers(state).length > 0,
    ...(target.river ? { river: target.river } : {}),
    ...(target.fords ? { fords: target.fords } : {}),
    ...(target.patrols
      ? { patrols: target.patrols, coins: villageGoodStock(state, COIN_GOOD, day) }
      : {}),
    day,
    ...(alone ? { alone } : {}),
    ...(isVillageClosed(state) ? { closed: true as const } : {}),
  });
  if (!check.ok) return check;
  // rezervace volů pro koupené vozy je z kontroly (`check.oxen`) – plán a kontrola se nerozejdou
  const going = cartsWithOxen(
    withoutSoldCarts(homeCarts, order.give),
    oxen - (order.give.trainedOxen ?? 0) - check.oxen,
  );
  return {
    ...check,
    cartIds: going.slice(0, check.carts).map((c) => c.id),
    ...(check.boats ? { boatIds: homeBoats.slice(0, check.boats) } : {}),
  };
}

/**
 * Kolik kg zboží nošeného po kg unese jedna cesta výpravy s nejvýš `adults` lidmi a vozy `carts`
 * (v pořadí jako `marketCrew`) – obráceně k `marketCrew`: s n prvními vozy jejich náklad
 * (`CARTS.loadKg`) a ostatní lidé po `TRADE.porterKg` (s každým vozem `CARTS.tradeCrew` lidí),
 * nejvíc přes n. Bez lidí 0. Vesničané podle toho nakoupí jen to, co unesou (Rozhodnutí plánu 3,
 * bod 7 – dřívější `carryKg` nákupu).
 */
export function marketCarryKg(adults: number, carts: readonly CartKind[]): number {
  if (adults < 1) return 0;
  let best = adults * TRADE.porterKg;
  let room = 0;
  for (let n = 1; n <= carts.length && n * CARTS.tradeCrew <= adults; n++) {
    room += CARTS.loadKg[carts[n - 1]!];
    best = Math.max(best, room + (adults - n * CARTS.tradeCrew) * TRADE.porterKg);
  }
  return best;
}

/** Důvod, proč výprava vesničanů, správce, kováře ani partnera nejede (`departMarketInPlace`). */
export const PLAGUE_NEWS_REASON = 'V té vsi je mor.';

/**
 * Výprava vyrazí na trh (markets.md – Pravidla 2 a 3; stav vstupu nemění – kopie
 * a `departMarketInPlace`).
 */
export function departMarket(
  state: VillageState,
  day: number,
  order: MarketOrder,
  target: MarketTarget,
): { ok: true; state: VillageState; trip: MarketTrip } | { ok: false; reason: string } {
  const plan = planMarketTrip(state, day, order, target);
  if (!plan.ok) return plan;
  const next = cloneState(state);
  return { ...departPlanned(next, day, order, target, plan), state: next };
}

/**
 * Výprava vyrazí na trh (mutuje stav – i krok dne, bez klonu celé vsi; markets.md – Pravidla 2
 * a 3, Rozhodnutí plánu 3, bod 7). Odmítnutí `planMarketTrip` vrátí jeho důvod a stav nezmění.
 * Jinak zboží `give` odejde ze vsi (`addGood` záporně – prodané vozy jsou nejmladší volné,
 * `removeIdleCart`; koně po kusech `takeHorses` – kupující dostane tytéž; lidé jako tytéž osoby
 * `takePeople` se směrem cesty, v příjezdu `people` – Rozhodnutí plánu 3, bod 10), do
 * `trade.expeditions` přibude výprava `'market'` bez stezky (`trailId` −1; nosiči, dopravní vozy
 * `cartIds`, dny 2 × cesta + pobyt, práce nosiči × dny, čas na domovské mapě `homeMilli`, kam a kdy
 * domů – `market`, s voly pro
 * koupené vozy `oxen`, kdo ji poslal – `by`; výprava člunem – `planMarketTrip` – s čluny `boats`,
 * dny 2 × cesta jsou tam + zpět), klíč `market:<domovská ves>:<id>`. Do odchozí
 * schránky jde příjezd k hostiteli na den příjezdu (se zprávou na pivo o domovské vsi a směrem
 * `firstStep`) a do kroniky `market-departed` s hostitelem (`villageId`) a `by`. Kapacita šperkaře
 * k mincím a zlatu v nákladu (`tripJewelleryG`) ubude ve vsi a jede v příjezdu (`jewelleryG`). Den
 * jde parametrem – `lastDay` se nemění.
 * `seedKg` – kolik obilí ze seznamu je osivo (výprava vesničanů za osivem, `MarketTrip.seedKg`),
 * `cartIronKg` – kolik nástrojů ze seznamu je kování k vozům (`MarketTrip.cartIronKg`),
 * `arrowheads` – kolik kusů hrotů pro lukaře nástroje po kování jsou (`MarketTrip.arrowheads`).
 * Kovář souseda (Rozhodnutí plánu 3, bod 9): `alone` – jde sám bez nosičů a vozů
 * (`planMarketTrip`), `service` – příjezd nese službu, kvůli které jde (`MarketArrival.service`).
 * Partner za hledajícím (Rozhodnutí plánu 3, bod 11): `kin` – za kým jde (`MarketArrival.kin`),
 * `people` – lidé, kteří už odešli ze vsi (`removePeople` volajícího) a jdou s výpravou mimo zboží
 * (v příjezdu `people` za lidmi z `give`, ve zboží ani v `give` výpravy nejsou).
 * Výprava, kterou neposlal hráč (`by` – vesničané, správce, kovář, partner), do vsi, o jejímž moru
 * ves ví (`plagueKnownIn` – plán nákaz 2026-12-04, Rozhodnutí plánu 10), nejede
 * (`PLAGUE_NEWS_REASON`); cíle tak vybírají už sami volající (`travelNearby`) – tohle je pojistka.
 */
export function departMarketInPlace(
  state: VillageState,
  day: number,
  order: MarketOrder,
  target: MarketTarget,
  options: DepartOptions = {},
): { ok: true; trip: MarketTrip } | { ok: false; reason: string } {
  if (options.by !== undefined && plagueKnownIn(state, target.villageId)) {
    return { ok: false, reason: PLAGUE_NEWS_REASON };
  }
  const plan = planMarketTrip(state, day, order, target, options);
  if (!plan.ok) return plan;
  return departPlanned(state, day, order, target, plan, options);
}

/**
 * Kdo výpravu poslal, osivo v seznamu, kovář souseda a partner – viz `departMarketInPlace`.
 * `reserved` – otroci z nabídky vsi spočtení před výpravou (`offeredSlaveIds`, markets.md –
 * Rozhodnutí plánu 5, bod 8): kontrola (`planMarketTrip`) i postupné `takePeople` je jako rodinu,
 * muže ani ženu nevyberou – táž množina pro všechny druhy. Výprava hráče ji nebere.
 */
interface DepartOptions {
  by?: TripBy;
  seedKg?: number;
  cartIronKg?: number;
  arrowheads?: number;
  alone?: true;
  service?: MarketService;
  kin?: MarketKin;
  people?: readonly MarketPerson[];
  reserved?: ReadonlySet<number>;
}

/**
 * Kapacita šperkaře, kterou si výprava veze (g; gold.md – Pravidla 4; Rozhodnutí plánu 6, bod 6):
 * nejvýš použitelná kapacita vsi (`jewelleryOf`) a nejvýš kov v nákladu – mince × `GOLD.coinGrams`
 * (2,4 g) + gramy zlata. Počítá se ze vsi před odchodem nákladu (po něm by `jewelleryOf` kov už neviděla).
 * Výprava vesničanů nic (mince neutrácí – Martin 25. 11. 2026: „Mince utrácí jen vojvoda/správce“).
 */
export function tripJewelleryG(state: VillageState, give: TradeGoods, by?: TripBy): number {
  if (by === 'villagers') return 0;
  // na setiny (`roundGold`) – 3 × 2,4 g je jinak 7,199999999999999
  const metal = roundGold((give[COIN_GOOD] ?? 0) * GOLD.coinGrams + (give[GOLD_GOOD] ?? 0));
  return Math.max(0, Math.min(jewelleryOf(state), metal));
}

/** Odchod výpravy, kterou `planMarketTrip` schválil (mutuje stav) – viz `departMarketInPlace`. */
function departPlanned(
  next: VillageState,
  day: number,
  order: MarketOrder,
  target: MarketTarget,
  plan: Extract<MarketPlan, { ok: true }>,
  {
    by,
    seedKg = 0,
    cartIronKg = 0,
    arrowheads = 0,
    alone,
    service,
    kin,
    people: partners = [],
    reserved,
  }: DepartOptions = {},
): { ok: true; trip: MarketTrip } {
  // zpráva na pivo o vsi před odchodem zboží (jako dřív ze stavu vstupu)
  const report = villageReport(next, day);
  const give = positiveGoods(order.give);
  const wants = positiveGoods(order.wants);
  // kapacita šperkaře jde s kovem v nákladu – ze vsi před jeho odchodem, ve vsi ubude (uložená
  // tak smí kov vsi přerůst, dokud se výprava nevrátí – doma ji ořízne `addJewellery`)
  const jewelleryG = tripJewelleryG(next, give, by);
  if (jewelleryG > 0) useJewellery(next, jewelleryG);
  const horses: MarketHorse[] = [];
  const carts: MarketCart[] = [];
  const people: MarketPerson[] = [];
  for (const good of TRADE_GOODS) {
    const amount = give[good] ?? 0;
    if (amount <= 0) continue;
    if (isHorseGood(good)) {
      horses.push(...takeHorses(next, good, amount, day).map((horse) => ({ good, horse })));
    } else if (isCartGood(good)) {
      // vozy jdou po kusech se stářím – neprodaný se vrátí stejně starý
      carts.push(...takeCarts(next, good, amount));
    } else if (isPeopleGood(good)) {
      // lidé odejdou ze vsi ve směru cesty jako tytéž osoby (Rozhodnutí plánu 3, bod 10) – otroci,
      // rodiny, pak muži, pak ženy, stejně jako je vybral `planMarketTrip`
      people.push(...takePeople(next, day, good, amount, target.firstStep, reserved));
    } else {
      addGood(next, good, -amount, day);
    }
  }
  // koně a lidé ve zboží jsou počty kusů, které odešly
  for (const good of HORSE_GOODS) {
    const n = horses.filter((h) => h.good === good).length;
    if (n > 0) give[good] = n;
    else delete give[good];
  }
  for (const good of PEOPLE_GOODS) {
    const n = people.filter((g) => g.good === good).length;
    if (n > 0) give[good] = n;
    else delete give[good];
  }
  // partner za hledajícím (Rozhodnutí plánu 3, bod 11) jde s výpravou, zbožím není
  const travelling = [...people, ...structuredClone(partners)];
  const trade = (next.trade ??= { expeditions: [], nextId: 1 });
  const id = trade.nextId++;
  const key = `market:${target.homeVillageId}:${id}`;
  // člunem domů jinak dlouho než tam (po proudu a proti němu); po zemi stejně
  const backDays = plan.backDays ?? plan.travelDays;
  const trip: MarketTrip = {
    key,
    villageId: target.villageId,
    name: target.name,
    wants,
    stayDays: order.stayDays,
    travelDays: plan.travelDays,
    arriveDay: plan.arriveDay,
    returnDay: plan.returnDay,
    // voli pro koupené vozy jdou s výpravou (pryč do `returnDay` – `oxenAway`)
    ...(plan.oxen > 0 ? { oxen: plan.oxen } : {}),
    ...(plan.boats
      ? { boats: plan.boats, backDays }
      : backDays !== plan.travelDays
        ? { backDays }
        : {}),
    ...(seedKg > 0 && (wants.grain ?? 0) > 0 ? { seedKg: Math.min(seedKg, wants.grain!) } : {}),
    ...(cartIronKg > 0 && (wants.tools ?? 0) > 0
      ? { cartIronKg: Math.min(cartIronKg, wants.tools!) }
      : {}),
    ...(arrowheads > 0 && (wants.tools ?? 0) > 0
      ? { arrowheads: Math.min(arrowheads, arrowheadsInKg(wants.tools! - cartIronKg)) }
      : {}),
  };
  const days = plan.travelDays + order.stayDays + backDays;
  trade.expeditions.push({
    id,
    ...(by ? { by } : {}),
    kind: 'market',
    direction: target.firstStep,
    trailId: -1,
    startedDay: plan.departDay,
    give: { ...give },
    get: {},
    porters: plan.porters,
    ...(plan.cartIds.length > 0 ? { carts: plan.cartIds } : {}),
    ...(plan.boatIds ? { boats: plan.boatIds } : {}),
    // čas na domovské mapě jedním směrem – scéna vlastní vsi z něj, ne z dnešní stezky
    homeMilli: plan.homeMilli,
    days,
    cost: plan.porters * days,
    done: 0,
    destination: { cells: target.cells, firstStep: target.firstStep },
    market: trip,
    // noha tam po zemi – cesta zpět po otočení domů se sněhem (`turnedReturnDay`); člun ne
    ...(plan.legs ? { thereLeg: structuredClone(withoutSnow(plan.legs.there)) } : {}),
  });
  (next.outbox ??= []).push({
    villageId: target.villageId,
    day: plan.arriveDay,
    ref: marketArrivalRef(key),
    // výprava nese zprávy vsi ze dne odjezdu (news.md – Pravidla 1–2)
    ...carriedMail(next, plan.departDay),
    body: {
      kind: 'market-arrive',
      arrival: {
        key,
        fromVillageId: target.homeVillageId,
        fromName: target.homeName,
        stayDays: order.stayDays,
        travelDays: backDays,
        goods: { ...give },
        horses,
        ...(carts.length > 0 ? { carts } : {}),
        ...(travelling.length > 0 ? { people: travelling } : {}),
        wants: { ...wants },
        report,
        firstStep: target.firstStep,
        ...(service ? { service: { ...service } } : {}),
        ...(kin ? { kin: { ...kin } } : {}),
        ...(by ? { by } : {}),
        ...(jewelleryG > 0 ? { jewelleryG } : {}),
        // z vsi s morem ho výprava nese k hostiteli (plán nákaz 2026-12-04, Úloha 9)
        ...(departsWithPlague(next, plan.departDay, plan.arriveDay)
          ? { plague: true as const }
          : {}),
      },
    },
  });
  // nohy cesty po zemi do registru cest (plán 2026-12-05-travel-tempo – Úloha 5); člun ne
  if (plan.legs) {
    const crew = plan.porters + (alone ? 1 : 0);
    const there: TravelParty = {
      people: crew + travelling.reduce((n, g) => n + g.people.length, 0),
      carts: plan.cartIds.length + carts.length,
      cattle: piecesOf(give, CATTLE_GOODS) + plan.oxen,
      horses: horses.length,
    };
    const back: TravelParty = {
      people: crew + piecesOf(wants, PEOPLE_GOODS),
      carts: plan.cartIds.length + piecesOf(wants, CART_GOODS),
      cattle: piecesOf(wants, CATTLE_GOODS) + plan.oxen,
      horses: piecesOf(wants, HORSE_GOODS),
    };
    (next.outbox ??= []).push({
      villageId: target.villageId,
      day: plan.departDay,
      ref: `${key}:travel`,
      body: { kind: 'travel-leg', plans: marketLegPlans(key, id, plan, plan.legs, there, back) },
    });
  }
  // mýto hlídkám na cestě tam i zpět zaplatí ves při odjezdu (patrols.md – Rozhodnutí plánu 7)
  payRouteTolls(next, key, plan.departDay, plan.tollPaid ?? []);
  next.chronicle.push({
    day,
    kind: 'market-departed',
    villageName: target.name,
    give: { ...give },
    wants: { ...wants },
    returnDay: plan.returnDay,
    ...(by ? { by } : {}),
    villageId: target.villageId,
  });
  return { ok: true, trip: { ...trip, wants: { ...wants } } };
}

/** Kusy zboží `goods` ze seznamu (celé – dobytek, koně, vozy a lidé jsou na trhu po kusech). */
function piecesOf(list: TradeGoods, goods: readonly TradeGood[]): number {
  let n = 0;
  for (const good of goods) n += Math.max(0, Math.round(list[good] ?? 0));
  return n;
}

/**
 * Nohy výpravy na trh po zemi do registru cest (travel.md – Pravidla 4 Scéna; plán
 * 2026-12-05-travel-tempo – Úloha 5): tam od začátku dne odjezdu, zpět tak, aby skončila na začátku
 * dne návratu (Návrh Clauda 3). Posádka tam (`there`) – nosiči (kovář, který jde sám, jeden), lidé
 * ze zboží a partner, dopravní i prodané vozy, dobytek ze zboží s voly pro koupené vozy a koně ze
 * zboží; zpět (`back`) nosiči se seznamem `wants` – výsledek trhu při odjezdu známý není (Návrh
 * Clauda 9).
 */
function marketLegPlans(
  key: string,
  expeditionId: number,
  plan: Pick<MarketCheck & { ok: true }, 'departDay' | 'returnDay'>,
  legs: { there: TravelLeg; back: TravelLeg },
  there: TravelParty,
  back: TravelParty,
): TravelLegPlan[] {
  const common = { kind: 'market' as const, expeditionId };
  return [
    outboundLegPlan({
      ...common,
      key: `${key}:there`,
      departDay: plan.departDay,
      leg: legs.there,
      party: there,
    }),
    returnLegPlan({
      ...common,
      key: `${key}:back`,
      homeDay: plan.returnDay,
      leg: legs.back,
      party: back,
    }),
  ];
}

/**
 * Výprava nebo zásilka `key` zaplatí mýto hlídkám na cestě (`MarketCheck.tollPaid` – docs/design/
 * patrols.md, Rozhodnutí plánu 7; mutuje stav): mince ubudou vsi a do odchozí schránky jde vsi
 * každé hlídky `toll-paid` na den `day` (`ref` `toll:<výprava>:<hlídka>` – jednou za výpravu).
 * Bez mýta nic.
 */
export function payRouteTolls(
  state: VillageState,
  key: string,
  day: number,
  paid: readonly RouteTollPaid[],
): void {
  const coins = paid.reduce((sum, t) => sum + t.coins, 0);
  if (coins <= 0) return;
  addGood(state, COIN_GOOD, -coins, day);
  const outbox = (state.outbox ??= []);
  for (const t of paid) {
    outbox.push({
      villageId: t.villageId,
      day,
      ref: `toll:${key}:${t.key}`,
      body: { kind: 'toll-paid', key, coins: t.coins, ...(t.at ? { at: t.at } : {}) },
    });
  }
}

/**
 * Výprava na trh je doma (mutuje stav – krok dne hned za návraty domů): od `returnDay` jsou vozy
 * se spřežením, čluny i voli pro koupené vozy zase ve vsi (výpravě zmizí `carts`, `boats`
 * a `market.oxen`), i když
 * výsledek trhu ještě nepřišel – lidé jsou doma týž den (práce nosičů jen v okně dní –
 * `expeditionLaborNeed`), zboží a koupené vozy přijdou se zprávou z trhu.
 */
export function marketTripsDay(state: VillageState, day: number): void {
  for (const e of state.trade?.expeditions ?? []) {
    if (e.kind !== 'market' || !e.market || day < e.market.returnDay) continue;
    if (e.carts) delete e.carts;
    if (e.boats) delete e.boats;
    if (e.market.oxen !== undefined) delete e.market.oxen;
  }
}

/**
 * Výsledek trhu přišel domů (mutuje stav – událost schránky `market-result`; markets.md – Pravidla
 * 3, Rozhodnutí plánu 2, bod 6): koupené i neprodané zboží do vsi (`addGood`; nástroje, pro které
 * výprava jela jako kování k vozům – `MarketTrip.cartIronKg` –, do hotového kování; koně po kusech
 * `addHorses`, vozy po kusech se stářím `addMarketCarts` – neprodaný vůz se vrátí stejně starý,
 * koupený má stáří prodejce; neprodaní vlastní lidé s původními id `restorePeople`, koupení
 * s novými `settlePeople` – přišli od hostitele ve směru cesty výpravy, Rozhodnutí plánu 3, bod 10)
 * – i když záznam výpravy chybí, nic nesmí zmizet (lidé se pak usadí bez směru). Výprava s klíčem
 * výsledku se smaže; je-li výprava a zpráva na pivo, ves si ji zapamatuje i s cenami a hladinou trhu
 * (`rememberNews`; Rozhodnutí plánu 4, bod 3), a s výpravou i své zakázky u hostitele
 * (`rememberOrders` – Rozhodnutí plánu 3, bod 6).
 * Vrací zápis kroniky `market-returned` s hostitelem (`villageId`) a tím, kdo výpravu poslal (`by`);
 * bez záznamu výpravy s prázdným jménem vsi a bez obojího; za ním `newcomer` koupených lidí. Mince
 * (Rozhodnutí plánu 4, bod 9): ves dostane měšec výpravy (`unsold.coins`), v kronice jsou zaplacené
 * v `sold.coins` a přijaté v `bought.coins`, vrácené mezi neprodaným zbožím nejsou. Nepoužitá
 * kapacita šperkaře (`jewelleryG`; gold.md – Pravidla 4) přibude až po vráceném a koupeném zboží
 * (`addJewellery` – uloženou ořízne na kov vsi, který už výprava přivezla).
 * Zavřená domovská ves (plán nákaz 2026-12-04, Rozhodnutí plánu 11): nosiči výpravy
 * (`returningPorters` – `porters` dospělých doma losem), vrácení vlastní lidé i koupení čekají za vsí
 * (`quarantineReturn`). Vrátila-li se výprava od zavřeného hostitele (`result.closed`), má to zápis
 * kroniky (`closed`); výprava otočená domů (`result.turned` – tlačítko Domů) zápis `turned` a zakázky
 * u hostitele ani rotaci cílů správce nemění. Výsledek s morem (`result.plague` – Úloha 9 plánu nákaz) nakazí domácnosti lidí
 * výpravy – nosičů (`returningPorters`), vrácených a koupených, u kováře jeho domácnost
 * (`tripBringsPlagueHome`, kronika `plague` za návratem); zavřená ves ho nechá za vsí.
 */
export function applyMarketResult(
  state: VillageState,
  day: number,
  result: MarketResult,
): ChronicleEvent[] {
  const trade = state.trade;
  const expedition = trade?.expeditions.find(
    (e) => e.kind === 'market' && e.market?.key === result.key,
  );
  const trip = expedition?.market;
  // koupené osivo ves nesní (fields.md – Osivo pro ves bez zásob; jako dřívější `buySeed`): rezerva
  // osiva vzroste o koupené obilí, nejvýš o osivo, pro které výprava jela – zbytek je v zásobách
  const seedKg = Math.min(result.bought.grain ?? 0, trip?.seedKg ?? 0);
  const reservedBefore = reservedSeedKg(state);
  // kování k vozům od kováře hostitele (wagons.md – Kování vozů): koupené nástroje do míry, pro
  // kterou výprava jela, nejdou do vybavení, ale do hotového kování vsi (`cartIronDay`)
  const cartIronKg = Math.min(result.bought.tools ?? 0, trip?.cartIronKg ?? 0);
  if (cartIronKg > 0) {
    const crafts = (state.crafts ??= { charcoalKg: 0, potteryKg: 0 });
    crafts.cartIronKg = (crafts.cartIronKg ?? 0) + cartIronKg;
  }
  // hroty pro lukaře (archery.md – Hroty): nástroje po kování, pro které výprava jela jako hroty,
  // jsou hroty v dílně lukaře (celé kusy, 8 g železa na hrot) – ne vybavení domácností
  const heads = Math.min(
    trip?.arrowheads ?? 0,
    arrowheadsInKg(Math.max(0, (result.bought.tools ?? 0) - cartIronKg)),
  );
  const headsKg = arrowheadKg(heads);
  if (heads > 0) {
    const crafts = (state.crafts ??= { charcoalKg: 0, potteryKg: 0 });
    crafts.arrowheads = (crafts.arrowheads ?? 0) + heads;
  }
  for (const goods of [result.bought, result.unsold]) {
    for (const good of TRADE_GOODS) {
      const amount =
        (goods[good] ?? 0) -
        (good === 'tools' && goods === result.bought ? cartIronKg + headsKg : 0);
      // koně, vozy a lidé jdou po kusech níž
      if (amount > 0 && !isHorseGood(good) && !isCartGood(good) && !isPeopleGood(good)) {
        addGood(state, good, amount, day);
      }
    }
  }
  if (seedKg > 0) state.reservedSeedKg = reservedBefore + seedKg;
  // kapacita šperkaře až po kovu, který výprava přivezla – jinak by ji ořízl kov bez něj
  const jewelleryG = result.jewelleryG ?? 0;
  if (jewelleryG > 0) addJewellery(state, jewelleryG);
  // vozy se stářím; kus bez záznamu stáří (výsledek uložený dřív) přijde nový
  const carts = result.carts ?? [];
  addMarketCarts(state, carts);
  for (const good of CART_GOODS) {
    const total = (result.bought[good] ?? 0) + (result.unsold[good] ?? 0);
    const missing = total - carts.filter((c) => c.good === good).length;
    if (missing > 0) addGood(state, good, missing, day);
  }
  addHorses(
    state,
    result.horses.map((h) => h.horse),
    day,
  );
  // zavřená ves nebo mor z trhu: nosiči napřed z lidí, kteří jsou doma – vrácení a koupení mezi
  // nimi nejsou
  const closed = isVillageClosed(state);
  const home = closed || result.plague ? new Set(state.people.map((p) => p.id)) : null;
  const porters =
    home && expedition ? returningPorters(state, day, result.key, expedition.porters) : [];
  // lidé (Rozhodnutí plánu 3, bod 10): neprodaní vlastní zpět s původními id, koupení s novými –
  // přišli od hostitele, ze směru cesty výpravy
  restorePeople(state, result.people ?? []);
  const newcomers = settlePeople(state, day, result.newcomers ?? [], {
    villageId: trip?.villageId ?? '',
    villageName: trip?.name ?? '',
    ...(expedition ? { direction: expedition.direction } : {}),
  });
  const arrived = home ? state.people.filter((p) => !home.has(p.id)).map((p) => p.id) : [];
  if (closed) quarantineReturn(state, day, [...porters, ...arrived]);
  const plague =
    result.plague && !closed
      ? tripBringsPlagueHome(
          state,
          day,
          [...porters, ...arrived],
          expedition?.by === 'smith',
          trip?.name ?? '',
        )
      : [];
  // výprava otočená domů (tlačítko Domů – `result.turned`) u hostitele nebyla: zakázky ani rotaci
  // cílů správce nemění
  if (trip && !result.turned) rememberOrders(state, day, trip, result);
  // správcova výprava za obilím bez obilí: ves se zapíše, příště jede jinam (Rozhodnutí plánu 3,
  // bod 8 – rotace cílů; platí jen se stejným `nearby.day`)
  if (trip && !result.turned && expedition?.by === 'steward' && (trip.wants.grain ?? 0) > 0) {
    if ((result.bought.grain ?? 0) <= 0) rememberGrainMiss(state, trip.villageId);
  }
  if (trade && trip) trade.expeditions = trade.expeditions.filter((e) => e.market !== trip);
  if (trip && result.report) {
    rememberNews(state, {
      villageId: trip.villageId,
      name: trip.name,
      report: result.report,
      // ceny v dnešním kurzu – i ze starší schránky (gold.md – Mince 2,4 g, bod 3)
      ...newsPricesOf(result),
      ...(result.level !== undefined ? { level: result.level } : {}),
    });
  }
  return [
    {
      day,
      kind: 'market-returned',
      villageName: trip?.name ?? '',
      sold: positiveGoods({ ...result.sold, [COIN_GOOD]: result.coinsPaid }),
      bought: positiveGoods({ ...result.bought, [COIN_GOOD]: result.coinsGot }),
      unsold: withoutCoins(result.unsold),
      ...(result.returned ? { returned: true as const } : {}),
      ...(result.closed ? { closed: true as const } : {}),
      ...(result.turned ? { turned: true as const } : {}),
      ...(expedition?.by ? { by: expedition.by } : {}),
      ...(trip ? { villageId: trip.villageId } : {}),
    },
    ...newcomers,
    ...plague,
  ];
}

/** Ves, odkud se správcova výprava za obilím vrátila bez obilí (`VillageTrade.grainMisses`). */
function rememberGrainMiss(state: VillageState, villageId: string): void {
  const nearbyDay = state.nearby?.day;
  if (nearbyDay === undefined) return;
  const trade = (state.trade ??= { expeditions: [], nextId: 1 });
  const misses = trade.grainMisses;
  if (misses?.nearbyDay !== nearbyDay) trade.grainMisses = { nearbyDay, villageIds: [villageId] };
  else if (!misses.villageIds.includes(villageId)) misses.villageIds.push(villageId);
}
