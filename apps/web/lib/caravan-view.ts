// Výpravy k sousedům pro karavanu ve scéně (docs/design/trade.md – Ve scéně): z výprav na cestě
// ve stavu vsi kdo jde tam a zpátky (nosiči, vozy, lidé, kteří se stěhují – pohlaví a věk z jádra)
// a okna cesty na domovské mapě v herním čase (travel.md – Pravidla 4) – scéna (scene/caravan.ts)
// z toho rozestaví karavanu po zemské stezce. Čistý modul na serveru.
import {
  CARTS,
  CART_IRON,
  ageYears,
  isCattleGood,
  COIN_GOOD,
  isLivestockGood,
  isPeopleGood,
  ironTripLine,
  legacyNeighbourName,
  purchaseRoute,
  newcomerProfiles,
  purchaseLine,
  turnHomeRefusal,
  mapEnterBefore,
  mapMilliDaysAt,
  villageCrossingMilliDays,
  villageTravelFacts,
  type CraftPurchase,
  type Dwelling,
  type IronTrip,
  type MarketTrip,
  type TradeExpedition,
  type TradeGoods,
  type VillageState,
} from '@bohemia/game';
import type { SceneExpedition } from './village-view';

const MILLI = 1000;

/**
 * Okna cesty na domovské mapě (travel.md – Pravidla 4; plán tempa cest – Úloha 9): ven od začátku
 * dne odchodu `fromDay` po čas na domovské mapě `home` (tisíciny dne), domů `home` před začátkem
 * dne návratu `toDay`; v zimě sněhem jako noha cesty (`mapMilliDaysAt` ven, `mapEnterBefore` domů –
 * travel.md, Pravidla 1, sníh). Čas na mapě nejvýš polovina cesty (zbytky starých cest kratších než
 * přejezd mapy – nevrací se dřív, než odešly), nejméně tisícina.
 */
function homeWindows(
  fromDay: number,
  toDay: number,
  home: number,
): Pick<SceneExpedition, 'out' | 'back'> {
  const from = fromDay * MILLI;
  const to = Math.max(fromDay + 1, toDay) * MILLI;
  const half = Math.floor((to - from) / 2);
  const out = Math.max(1, Math.min(mapMilliDaysAt(Math.round(home), from), half));
  const back = Math.max(1, Math.min(to - mapEnterBefore(Math.round(home), to), half));
  return {
    out: { fromMilli: from, toMilli: from + out },
    back: { fromMilli: to - back, toMilli: to },
  };
}

/**
 * Čas na domovské mapě jedním směrem (tisíciny dne): uložený při odjezdu (`homeMilli` – stezka
 * vylepšená během cesty okno nehne); výprava uložená dřív a zbytky starých cest polovina dnešního
 * přejezdu mapy vsi – týž výpočet jako první úsek cesty (`travelStages`).
 */
function homeMilliOf(state: VillageState, e?: Pick<TradeExpedition, 'homeMilli'>): number {
  return e?.homeMilli ?? Math.round(villageCrossingMilliDays(villageTravelFacts(state)) / 2);
}

/**
 * Výprava plující člunem (boats.md – Vozí všechno, co vůz): lidé jedou na člunu, který kreslí
 * scéna čluny (`sceneBoats`), po stezce nejdou nosiči ani vozy – karavana nese jen údaje o cestě.
 */
function byBoat(e: Pick<TradeExpedition, 'boats'>): boolean {
  return (e.boats?.length ?? 0) > 0;
}

/** Kdo odešel s výpravou (výprava uložená dřív nemá `members` – dospělí střídavě muž a žena). */
function leavingOf(e: TradeExpedition, day: number): SceneExpedition['leaving'] {
  const give = e.givePeople;
  if (!give) return [];
  if (give.members) {
    return give.members.map((m) => ({ sex: m.sex, age: ageYears(m.bornDay, day) }));
  }
  return Array.from({ length: give.people }, (_, i) => ({
    sex: i % 2 === 0 ? 'male' : 'female',
    age: 25,
  }));
}

/**
 * Nesou nosiči něco – zboží mimo dobytek a koně (ti jdou po svých s honákem), lidi (jdou po svých –
 * markets.md, Rozhodnutí plánu 3, bod 10) a mince (nic neváží – Rozhodnutí plánu 4, bod 1).
 */
function carries(goods: TradeGoods): boolean {
  return Object.entries(goods).some(
    ([g, n]) => !isLivestockGood(g) && !isPeopleGood(g) && g !== COIN_GOOD && (n ?? 0) > 0,
  );
}

/** Dobytek ve zboží – krávy a voli (mladí i vycvičení) – trade.md, Dobytek ve třech druzích. */
function herdOf(goods: TradeGoods): { cows: number; oxen: number } {
  return { cows: goods.cows ?? 0, oxen: (goods.youngOxen ?? 0) + (goods.trainedOxen ?? 0) };
}

/**
 * Výpravy vsi na cestě pro scénu – karavany po zemských stezkách; i skupiny nákupu u sousedů
 * (crafts.md – Nákup u sousedů), bez stezky po přímce krajinou ke kraji mapy, a tesař nebo jeho
 * syn na cestě pro kování k vozu (wagons.md – Kování vozů).
 */
export function sceneExpeditions(state: VillageState): SceneExpedition[] {
  return [
    ...tradeCaravans(state),
    ...(state.purchases ?? []).map((p) => purchaseCaravan(state, p)),
    ...state.dwellings.flatMap((d) => {
      const trip = d.workshop?.ironTrip;
      return trip ? [ironCaravan(state, d, trip)] : [];
    }),
  ];
}

/**
 * Výprava na trh jako karavana (markets.md – Rozhodnutí plánu 2, bod 2; travel.md – Pravidla 4):
 * jako zásilka ke kraji mapy ve směru prvního kroku cesty, tam s `give`, zpátky nosiči. Termín je
 * pevný: na domovské mapě ven od začátku `startedDay` po `homeMilli`, domů `homeMilli` před
 * začátkem `returnDay` – mezi tím je výprava za krajem mapy.
 */
function marketCaravan(
  state: VillageState,
  e: TradeExpedition & { market: MarketTrip },
): SceneExpedition {
  // otočená domů (tlačítko Domů – trade.md, Návrat výpravy) nese zpátky vše, co nesla tam; okna
  // `homeWindows` do nového `returnDay` jsou zrcadlem cesty ven
  const turned = e.market.turnedDay !== undefined;
  const backGoods = turned ? e.give : e.get;
  return {
    id: e.id,
    trailId: null,
    line: purchaseLine(state, purchaseRoute(state, e.destination?.firstStep ?? e.direction, null)),
    porters: byBoat(e) ? 0 : e.porters,
    carts: byBoat(e) ? [] : [...(e.carts ?? [])],
    ...(byBoat(e) ? { boats: [...e.boats!] } : {}),
    cartCrew: CARTS.tradeCrew,
    leaving: [],
    coming: [],
    carriesOut: !byBoat(e) && carries(e.give),
    carriesBack: turned && !byBoat(e) && carries(e.give),
    ...(Object.keys(e.give).some(isCattleGood)
      ? { cattle: { out: herdOf(e.give), back: herdOf(turned ? e.give : {}) } }
      : {}),
    ...homeWindows(e.startedDay, e.market.returnDay, homeMilliOf(state, e)),
    trip: { kind: 'trade', to: e.market.name },
    goods: { out: { ...e.give }, back: { ...backGoods } },
    ...(turned
      ? { home: 'turned' as const }
      : turnHomeRefusal(e, state.lastDay) === null
        ? { home: 'ready' as const }
        : {}),
  };
}

/** Výpravy k sousedům (trade.md – Ve scéně). */
function tradeCaravans(state: VillageState): SceneExpedition[] {
  const day = state.lastDay;
  return (state.trade?.expeditions ?? []).map((e) => {
    if (e.kind === 'market' && e.market) return marketCaravan(state, { ...e, market: e.market });
    const coming = newcomerProfiles(state.seed, String(e.id), e.getPeople ?? { families: [] });
    // vozy jedou víckrát (wagons.md – Opakované jízdy vozu): okna platí pro právě běžící jízdu;
    // lidé vyrazí první jízdou, noví lidé se vrací poslední
    const trips = Math.max(1, e.trips ?? 1);
    const whole = e.cost > 0 ? Math.min(1, e.done / e.cost) : 1;
    const trip = Math.min(trips - 1, Math.floor(whole * trips));
    const tripDays = e.days / trips;
    // zásilka do vsi jiného hráče (vassalage.md – Doprava a cílová ves): bez stezky rovně ke kraji
    // mapy ve směru první mapy cesty, zpátky jdou nosiči bez nákladu; lidé a dobytek jen tam
    const shipment = e.kind === 'shipment';
    // zásilka dávek otočená domů (tlačítko Domů – trade.md, Návrat výpravy; Martin 7. 12. 2026:
    // „Ano, mají“) nese zpátky vše, co nesla tam, i lidi; okna do návratu nosičů (`days`)
    const turned = shipment && e.turnedDay !== undefined;
    return {
      id: e.id,
      trailId: shipment ? null : e.trailId,
      ...(shipment ? { line: purchaseLine(state, purchaseRoute(state, e.direction, null)) } : {}),
      porters: byBoat(e) ? 0 : e.porters,
      carts: byBoat(e) ? [] : [...(e.carts ?? [])],
      ...(byBoat(e) ? { boats: [...e.boats!] } : {}),
      cartCrew: CARTS.tradeCrew,
      ...(trips > 1 ? { trips } : {}),
      leaving: trip === 0 && !byBoat(e) ? leavingOf(e, day) : [],
      coming: turned
        ? byBoat(e)
          ? []
          : leavingOf(e, day)
        : (trip === trips - 1 && !byBoat(e) ? coming : []).flatMap((p) =>
            p.members.map((m) => ({ sex: m.sex, age: m.ageYears })),
          ),
      carriesOut: !byBoat(e) && carries(e.give),
      carriesBack: turned
        ? !byBoat(e) && carries(e.give)
        : shipment || byBoat(e)
          ? false
          : carries(e.get),
      // dobytek jde po svých – prodaný tam, koupený zpátky (trade.md – Dobytek ve třech druzích)
      ...(Object.keys({ ...e.give, ...e.get }).some(isCattleGood)
        ? { cattle: { out: herdOf(e.give), back: herdOf(turned ? e.give : e.get) } }
        : {}),
      // běžící jízda – jízdy vozu jdou za sebou po dnech výpravy; zásilka je doma za `days`
      ...homeWindows(
        e.startedDay + Math.round(trip * tripDays),
        e.startedDay + Math.round((trip + 1) * tripDays),
        homeMilliOf(state, e),
      ),
      ...(shipment
        ? {}
        : { trip: { kind: 'trade', to: legacyNeighbourName(state.seed, e.direction) } }),
      // náklad pro panel karavany – zásilka jde zpátky prázdná, otočená se vším
      goods: { out: { ...e.give }, back: turned ? { ...e.give } : shipment ? {} : { ...e.get } },
      ...(turned
        ? { home: 'turned' as const }
        : shipment && turnHomeRefusal(e, day) === null
          ? { home: 'ready' as const }
          : {}),
    };
  });
}

/**
 * Skupina nákupu u souseda jako karavana (crafts.md – Nákup u sousedů): nosiči nesou platbu tam
 * a výrobky zpátky, po hotové stezce, jinak po přímce od vsi ke kraji mapy (`line`). Jde-li skupina
 * vícekrát (`tripDays` < `days`), karavana jde každou cestu zvlášť – postup v právě běžící cestě,
 * den za den 1 ÷ dny cesty (lidé jdou každý den, nečekají na volné ruce). Jede-li nákup vozem
 * (crafts.md – Nákup u sousedů, Vozy), jedou vozy vsi a s každým honák a pomocník
 * (CARTS.tradeCrew, ve skupině `group`) – jako vozy výpravy. Zbytek starší vsi (jádro nákup už
 * nevysílá) – okna běžící cesty týmž výpočtem z jejích dní.
 */
function purchaseCaravan(state: VillageState, p: CraftPurchase): SceneExpedition {
  const trip = Math.max(1, Math.min(p.days, p.tripDays ?? p.days));
  const round = Math.min(Math.floor(p.done / trip), Math.max(0, Math.ceil(p.days / trip) - 1));
  const startDay = p.startedDay + round * trip;
  return {
    id: `purchase:${p.direction}:${p.startedDay}`,
    trailId: p.trailId,
    ...(p.trailId === null ? { line: purchaseLine(state, p) } : {}),
    porters: p.group,
    carts: [...(p.carts ?? [])],
    cartCrew: CARTS.tradeCrew,
    leaving: [],
    coming: [],
    carriesOut: (p.pay.grainKg ?? 0) + (p.pay.legumesKg ?? 0) > 0,
    carriesBack: true,
    ...homeWindows(startDay, startDay + trip, homeMilliOf(state)),
    trip: { kind: 'purchase', to: legacyNeighbourName(state.seed, p.direction) },
  };
}

/**
 * Cesta pro kování k vozu jako karavana (wagons.md – Kování vozů; Martin 20. 10. 2026: „pokud
 * zaplatil 173 kg obilí, tak nemohl jít sám. Buď si musel půjčit vůz nebo muselo jít alespoň 6 lidí,
 * aby to obilí unesli“): s vozem jede po zemské stezce vůz se sedlákem (honák u spřežení) a tesař
 * nebo jeho syn vedle vozu; pěšky tesař nebo syn (pohlaví a věk z jádra) a nosiči s obilím tam
 * – zpátky jdou s kováním bez nákladu. Po stezce, nebo krajinou rovně ke kraji mapy (za krajem
 * zmizí). Jde-li skupina víckrát, každou cestu zvlášť jako nákup u sousedů. Zbytek starší vsi
 * (jádro cestu pro kování už nevysílá) – okna běžící cesty týmž výpočtem z jejích dní.
 */
function ironCaravan(state: VillageState, dwelling: Dwelling, trip: IronTrip): SceneExpedition {
  const traveller = state.people.find((p) => p.id === trip.personId);
  const who = {
    sex: traveller?.sex ?? 'male',
    age: traveller ? ageYears(traveller.bornDay, state.lastDay) : 30,
  };
  const line = ironTripLine(dwelling, trip);
  const days = Math.max(1, trip.days);
  const leg = Math.max(1, Math.min(days, trip.tripDays ?? days));
  const round = Math.min(Math.floor(trip.done / leg), Math.max(0, Math.ceil(days / leg) - 1));
  const startDay = trip.startedDay + round * leg;
  const byCart = trip.cartId !== undefined;
  return {
    id: `iron:${dwelling.id}:${trip.startedDay}`,
    trailId: trip.to.kind === 'neighbour' ? trip.to.trailId : null,
    ...(line ? { line } : {}),
    // s vozem jde vedle vozu tesař (pomocník) a honák u spřežení je sedlák
    porters: byCart ? 0 : (trip.porters ?? 0),
    carts: byCart ? [trip.cartId!] : [],
    cartCrew: CART_IRON.cartCrew,
    leaving: byCart ? [] : [who],
    coming: byCart ? [] : [who],
    carriesOut: true,
    carriesBack: false,
    ...homeWindows(startDay, startDay + leg, homeMilliOf(state)),
    trip: {
      kind: 'iron',
      to: trip.to.name,
      ...(traveller ? { travellerId: traveller.id } : {}),
    },
  };
}
