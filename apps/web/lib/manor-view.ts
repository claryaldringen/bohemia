// Dvorec vojvody v pohledu na ves (docs/design/trade.md – Dvorec vojvody): které obydlí je
// dvorcem a vylepšení vsi, která odtud jdou – zemské stezky do 8 směrů. S okolím ves neobchoduje
// (markets.md – Pravidla 1). Čistý modul – data ze stavu vsi.
import {
  ARMS_ORDER_GOODS,
  coinPriceOf,
  huntDenied,
  isChristian,
  isSlave,
  jewelleryOf,
  HUNT_DENIED_TEXT,
  lordFamily,
  marketFreeAdults,
  nextScheduledMerchants,
  GOLD,
  isVillageClosed,
  NOT_YET_KNOWN,
  JEWELLER,
  oxenHome,
  roundGold,
  tradeHomeBoats,
  tradeHomeCarts,
  TRADE_GOODS,
  villageGoodStock,
  type ArcheryGood,
  type ArmsGood,
  type MarketTripCheck,
  type TradeGoods,
  CHURCH,
  manorLook,
  stoneManorBlocked,
  stoneManorCost,
  stoneManorRoofCost,
  stoneManorRoofProblem,
  burntManor,
  villageManor,
  villageSeat,
  type ChurchCost,
  type Dwelling,
  type VillageState,
} from '@bohemia/game';
import {
  armsView,
  personPortrait,
  type DwellingResident,
  scenePersons,
  type ArmsView,
} from './person-view';
import { ROLE_NAMES } from './person-roles';
import { huntView, type HuntView } from './wildlife-view';
import { marketTripViews, type MarketTripView } from './market-view';

/** Zboží objednávky u kupců: zbroj, luky a svazky šípů (`ARMS_ORDER_GOODS`). */
export type ArmsOrderGood = ArmsGood | ArcheryGood;

/**
 * Obyvatel dvorce (lord.md – Co hráč vidí): portrét, role a věk; muži rodiny od 7 let (cvičí) nesou
 * dovednosti `arms`, `horse` je u toho, kdo koně má (jezdí).
 */
export interface ManorMember extends DwellingResident {
  arms: ArmsView | null;
  horse: boolean;
}

/**
 * Proč dnes nejde vyhlásit lov (česky; hunting.md – Pravidla 2), nebo null – důvody se posuzují
 * na den honců, zítřek (`huntDenied(state, day + 1, …)` jako use-case).
 */
function huntDeniedText(state: VillageState, day: number, running: boolean): string | null {
  const denied = huntDenied(state, day + 1, running);
  return denied === null ? null : HUNT_DENIED_TEXT[denied];
}

/** Zajatec ve dvorci (war.md – Vzdaní, zajetí a výkupné): klíč zajetí a jméno do portrétu. */
export interface PrisonerView {
  id: string;
  name: string | null;
  noble: boolean;
  /** Pohan – smí se prodat kupcům jako otrok (groups.md, řádek 41; tlačítko Prodat). */
  pagan: boolean;
  /** Ves, odkud zajatec pochází (war.md – výkupné); rod z ní doplní server (`houseId`). */
  homeVillageId: string;
  /** Rod zajatce (výkupné se nabízí jen zajatcům protistrany); chybí, nezná-li ho server. */
  houseId?: string;
}

/** Jméno a ikona sídla vsi (ikona = soubor `/icons/build/<icon>.png`). */
export interface ManorLookView {
  name: string;
  icon: string;
}

/**
 * Přestavba dvorce na kámen (manor.md – Druhy dvorce): cena do popisku tlačítka. U shořelého
 * kamenného dvorce (`roof`) je to nová střecha – jen práce a dřevo na krov (vápno a kámen 0).
 */
export interface StoneManorView {
  /** Proč tlačítko nejde (česky u kurzoru), nebo null. */
  blocked: string | null;
  /** Součet člověkodnů prací (příprava staveniště závisí na místě, nepočítá se). */
  laborManDays: number;
  limeT: number;
  stoneM3: number;
  /** Klády na krov (`woodKg` ÷ `CHURCH.woodKgPerLog` nahoru). */
  logs: number;
  /** Nová střecha vyhořelého kamenného dvorce místo přestavby. */
  roof?: true;
}

/** Dvorec vojvody pro panel výběru. */
export interface VillageManor {
  /** Jméno a ikona sídla (dvorec, srubový dvorec, rychta, kamenný dvorec, dům vojvody). */
  look: ManorLookView;
  /** Přestavět na kámen / postavit střechu; chybí, když ves novinku nezná nebo není co stavět. */
  stone?: StoneManorView;
  /** Zajatci držení ve vsi; bez zajatců chybí. */
  prisoners?: PrisonerView[];
  /** Lov: důvod odepření česky, nebo null (lze vyhlásit; hunting.md – Pravidla 2). */
  huntDenied: string | null;
  /** Lov rodu letos a psi dvorce (wildlife.md – Co hráč vidí); bez psů a úlovku chybí. */
  hunt?: HuntView;
  /**
   * Obydlí (id domácnosti), které je dvorcem. Stezky do 8 směrů (hotové, rozestavěné a nabídka
   * nových – cena, délka, důvod) pošle server až na vyžádání panelu (`panelOptionsOf`).
   */
  dwellingId: number;
  /**
   * Plot dvora, dokud se staví (trade.md – Dvůr od prvního dne): odpracované a celkové člověkodny;
   * po dostavění chybí.
   */
  fence?: { done: number; cost: number };
  /** Otroci vsi a z nich pokřtění (markets.md – Pravidla 7); bez otroků chybí. */
  slaves?: { all: number; baptized: number };
  /** Obyvatelé dvorce od nejstaršího (lord.md – Co hráč vidí). */
  family?: ManorMember[];
  /**
   * Trh (markets.md – Rozhodnutí plánu 2, bod 9): vstup kontroly výpravy bez vzdálenosti
   * (`MarketTripCheck` – náhled ve webu volá `checkMarketTrip` jádra) a výpravy na cestě. Lidé
   * (rodiny, muži, ženy) mají ve `stock` nejvýš, kolik skupin druhu ves dá samotných; kolik jich
   * s celým výběrem odejde a kolik dospělých zbude na nosiče, spočítá server až pro vybrané počty
   * (`marketTripPeople` – Rozhodnutí plánu 3, bod 10; panel Trh).
   */
  market: Omit<MarketTripCheck, 'stages'> & {
    trips: MarketTripView[];
    /**
     * Den příštího příjezdu cizích kupců (≥ dnešek; markets.md – Rozhodnutí plánu 4, bod 8); null =
     * ves nemá zastávku stezky. Seed zastávky klientovi nejde – jen den.
     */
    merchantsDay: number | null;
    /**
     * Váha zlata za minci v gramech (`GOLD.coinGrams` – pevná, gold.md – Mince 2,4 g, bod 1; nezávisí
     * na hladině trhu); web ji jen ukazuje, se šperkařem ji vydělí jeho násobkem.
     */
    coinGrams: number;
    /**
     * Kapacita šperkaře vsi (`jewelleryOf`, gramy na setiny; gold.md – Pravidla 4): na tolik gramů kovu
     * ještě platí výhoda 1,5×; chybí, je-li 0.
     */
    jewelleryG?: number;
    /** Násobek šperkaře (`JEWELLER.factor`) k popiskům; je s `jewelleryG`. */
    jewelleryFactor?: number;
    /**
     * Zbroj, luky a svazky šípů k objednání u kupců (Rozhodnutí plánu 4, bod 15; archery.md – Pravidla
     * 6.23) – cena dne v mincích a objednaný počet, v pořadí `ARMS_ORDER_GOODS`; jen u vsi se
     * zastávkou kupců, jinak prázdné.
     */
    arms: { good: ArmsOrderGood; price: number; ordered: number }[];
    /** Den posledního příjezdu kupců (z `market.arrivals`); null = zatím žádný. */
    merchantsArrived: number | null;
    /**
     * Prodej otroků vlastní vsi (markets.md – Rozhodnutí plánu 5, bod 8): `stock` = prodejní otroci
     * (`stock.slaves`), `forSale` = nabízený počet (může být nad zásobou), `price` = cena dne v
     * mincích; null, když není zásoba ani nabídka.
     */
    slaveSale: { stock: number; forSale: number; price: number } | null;
  };
}

/** Kupci ve vsi u stezky: den příštího příjezdu, objednávka zbroje a den posledního příjezdu. */
function merchantsField(
  state: VillageState,
  day: number,
): Pick<VillageManor['market'], 'merchantsDay' | 'arms' | 'merchantsArrived'> {
  const stops = state.merchantStops ?? [];
  // kupci jen z karavan (`merchantsFromInbox`) – kdy přijedou, ves předem neví
  const visitDay = nextScheduledMerchants(state, day);
  const level = state.market?.level ?? 1;
  const arrivals = (state.market?.arrivals ?? []).filter((a) => a.merchants === true);
  return {
    merchantsDay: visitDay,
    arms:
      stops.length > 0
        ? ARMS_ORDER_GOODS.map((good) => ({
            good,
            price: coinPriceOf(state.market?.prices, level, good),
            ordered: state.armsOrder?.[good] ?? 0,
          }))
        : [],
    merchantsArrived: arrivals.length > 0 ? Math.max(...arrivals.map((a) => a.day)) : null,
  };
}

/** Vstup kontroly výpravy na trh ze stavu vsi (zásoby všech druhů zboží, vozy, voli, volní dospělí). */
function marketField(state: VillageState, day: number): VillageManor['market'] {
  const stock: TradeGoods = {};
  for (const good of TRADE_GOODS) stock[good] = villageGoodStock(state, good, day);
  const slaves = stock.slaves ?? 0;
  const forSale = state.slavesForSale ?? 0;
  const jewelleryG = roundGold(jewelleryOf(state));
  const homeBoats = tradeHomeBoats(state).length;
  return {
    stock,
    slaveSale:
      slaves === 0 && forSale === 0
        ? null
        : {
            stock: slaves,
            forSale,
            price: coinPriceOf(state.market?.prices, state.market?.level ?? 1, 'slaves'),
          },
    homeCarts: tradeHomeCarts(state).map((c) => c.kind),
    ...(homeBoats > 0 ? { homeBoats, hasPier: true } : {}),
    oxenHome: oxenHome(state, day),
    adults: marketFreeAdults(state, day),
    day,
    ...(isVillageClosed(state) ? { closed: true as const } : {}),
    trips: marketTripViews(state, day),
    coinGrams: GOLD.coinGrams,
    ...(jewelleryG > 0 ? { jewelleryG, jewelleryFactor: JEWELLER.factor } : {}),
    ...merchantsField(state, day),
  };
}

/** Obyvatelé dvorce s rolí a dovednostmi (muži rodiny od 7 let vždy, i s nulami). */
export function manorFamily(state: VillageState, day: number): ManorMember[] {
  const manor = villageSeat(state);
  if (!manor) return [];
  const trainees = new Set(lordFamily(state, day).trainees.map((p) => p.id));
  return scenePersons(state, day)
    .filter((p) => p.home === manor.id)
    .map((p): ManorMember => ({
      id: p.id,
      portrait: personPortrait(p),
      role: ROLE_NAMES[p.role],
      ...(p.name !== undefined ? { name: p.name } : {}),
      age: p.age,
      arms: p.arms ?? (trainees.has(p.id) ? armsView({ bow: 0, combat: 0, riding: 0 }) : null),
      horse: p.horse === true,
    }))
    .sort((a, b) => b.age - a.age || a.id - b.id);
}

/** Lov a psi pro pohled na dvorec (`VillageManor.hunt`). */
function huntField(state: VillageState, day: number): { hunt?: HuntView } {
  const hunt = huntView(state, day);
  return hunt ? { hunt } : {};
}

/** Otroci vsi jedním průchodem lidmi; bez otroků chybí. */
function slavesField(state: VillageState): { slaves?: { all: number; baptized: number } } {
  let all = 0;
  let baptized = 0;
  for (const p of state.people) {
    if (!isSlave(p)) continue;
    all++;
    if (isChristian(p)) baptized++;
  }
  return all > 0 ? { slaves: { all, baptized } } : {};
}

/** Ikona domu vojvody (sídlo bez dvorce) – ikona jeho typu. */
function seatLook(state: VillageState, day: number, seat: Dwelling): ManorLookView {
  const look = villageManor(state)?.id === seat.id ? manorLook(state, day) : null;
  if (!look) return { name: 'Dům vojvody', icon: seat.type };
  if (look.rychta) return { name: 'Rychta', icon: 'rychta' };
  if (look.stone) return { name: 'Kamenný dvorec', icon: 'dvorec-kamen' };
  return {
    name: 'Dvorec vojvody',
    icon: look.type,
  };
}

const sumWork = (cost: ChurchCost): number => Object.values(cost.work).reduce((a, b) => a + b, 0);
const logsOf = (cost: ChurchCost): number => Math.ceil(cost.woodKg / CHURCH.woodKgPerLog);

/** Přestavba na kámen nebo nová střecha (`StoneManorView`); jinak undefined. */
function stoneField(state: VillageState, day: number): { stone?: StoneManorView } {
  const manor = villageManor(state);
  if (manor) {
    if (manor.stone) return {};
    const blocked = stoneManorBlocked(state, day);
    if (blocked === NOT_YET_KNOWN) return {};
    const cost = stoneManorCost();
    return {
      stone: {
        blocked,
        laborManDays: sumWork(cost),
        limeT: cost.limeT,
        stoneM3: cost.stoneM3,
        logs: logsOf(cost),
      },
    };
  }
  // shořelý kamenný dvorec: zdi stojí, sídlo je dům vojvody, zbývá nová střecha
  return roofField(state);
}

/** Nová střecha vyhořelého kamenného dvorce (`StoneManorView.roof`); bez vyhořelého dvorce prázdné. */
function roofField(state: VillageState): { stone?: StoneManorView } {
  if (!burntManor(state)) return {};
  const cost = stoneManorRoofCost();
  return {
    stone: {
      blocked: stoneManorRoofProblem(state),
      laborManDays: sumWork(cost),
      limeT: 0,
      stoneM3: 0,
      logs: logsOf(cost),
      roof: true,
    },
  };
}

/**
 * Vyhořelý kamenný dvorec pro jeho vlastní panel (manor.md – Rozhraní): tlačítko Postavit střechu
 * je na dvorci samotném, i ve vsi bez vojvody (bez sídla `manorView` nic nevrací). Jinak undefined.
 */
export function burntManorView(
  state: VillageState,
): { dwellingId: number; stone: StoneManorView } | undefined {
  const manor = burntManor(state);
  const stone = roofField(state).stone;
  return manor && stone ? { dwellingId: manor.id, stone } : undefined;
}

/** Sídlo vsi (dvorec, jinak dům vojvody) pro pohled na ves; bez sídla null. */
export function manorView(
  state: VillageState,
  day: number,
  /** Lov vsi už běží ve výpravě (`huntRunning` use-case). */
  huntRunning = false,
): VillageManor | null {
  const manor = villageSeat(state);
  if (!manor || state.extinctDay !== undefined) return null;
  const fence = state.constructions.find(
    (c) => c.kind === 'manor-fence' && c.dwellingId === manor.id,
  );
  return {
    dwellingId: manor.id,
    look: seatLook(state, day, manor),
    ...stoneField(state, day),
    ...(fence ? { fence: { done: fence.done, cost: fence.cost } } : {}),
    ...(state.prisoners?.length
      ? {
          prisoners: state.prisoners.map((p) => ({
            id: p.id,
            name: p.name ?? null,
            noble: p.noble === true,
            pagan: p.pagan === true,
            homeVillageId: p.ref.villageId,
          })),
        }
      : {}),
    huntDenied: huntDeniedText(state, day, huntRunning),
    ...huntField(state, day),
    ...slavesField(state),
    family: manorFamily(state, day),
    market: marketField(state, day),
  };
}
