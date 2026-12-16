import { addCattle, cattleForSale, removeCattle } from '../village/trade/cattle-trade';
import { cloneState } from '../village/core/clone';
import { villageHayKg } from '../village/livestock/hay';
import { addHorses, horsesForSale, takeHorses } from '../village/trade/horse-trade';
import { removePeople } from '../village/people/kinship';
import { ensureLivestock, LIVESTOCK } from '../village/livestock/livestock';
import { logArrivalPoint } from '../village/forest/log-piles';
import { CATTLE_GOODS, HORSE_GOODS } from '../village/trade/goods';
import {
  emigrantGroups,
  emigrantList,
  newcomerHome,
  peopleCount,
} from '../village/trade/people-trade';
import { addStone, stoneOnHand, takeStone } from '../village/fortification/state/stone';
import { rehomePeople } from '../village/people/transfer-people';
import { restorePeople } from '../village/trade/market-people';
import type {
  CattleGood,
  ChronicleEvent,
  Direction8,
  NewcomerGroup,
  PeopleGood,
  Person,
  ShipmentBody,
  ShipmentManifest,
  TradedHorse,
  TradeGoods,
  VillageState,
} from '../village/types';
import { addLogs, takeLogs, woodLogs } from '../village/forest/wood';
import { OPPOSITE } from '../village/people/world-grid';
import {
  coinsOf,
  goldOf,
  ironBarsOf,
  stoneOf,
  wineOf,
  type MacroBundle,
  type MacroGoods,
} from './macro';
import { addGood, villageGoodStock } from '../village/trade/trade';
import { VASSALAGE } from './rules-vassalage';
import { detourDays, payRouteTolls, tradeHomeBoats, tripLeg } from '../village/trade/market-trip';
import { BOATS } from '../village/rules/rules-boats';
import type { RiverPath } from '../world/skeleton';
import type { RouteFord } from '../world/route-floods';
import {
  TRAVEL_MAP_MILLI_DAYS,
  travelLegDays,
  withoutSnow,
  type TravelLeg,
} from '../world/travel-tempo';
import type { TravelParty } from '../world/travel-legs';
import { routeTolls, tripDayCoins, type RoutePatrols } from '../war/patrol-route';
import {
  boatShipmentDays,
  boatsFor,
  boatTransportLimit,
  landShipmentDays,
  landTransportLimit,
} from './transport';
import { hearTidings, tidingsToCarry } from '../village/core/tidings';

// Zásilky mezi vsemi různých hráčů (vassalage.md – Doprava a cílová ves, Lidé a robota; plán
// 2026-11-03 – rozhodnutí 10). Odesílatel: zboží a lidé ze vsi zmizí hned a ves pošle výpravu
// nosičů, honáků a vozků (`TradeExpedition.kind = 'shipment'`, práce zdarma ze společné práce
// vsi). Příjemce: zboží a lidé dojdou událostí schránky `shipment` v den příjezdu. Bilance je
// přesná: co odešlo, dojde (kromě koní bez ohrady, které ves porazí – jako v obchodě).

/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;

/**
 * Za kolik dní zásilka po úsecích cesty `stages` (`routeStages`) dojde – tempem výprav
 * (`travelLegDays`; travel.md – Pravidla 1; Martin 5. 12. 2026: „ano, zpomal i zásilky
 * a stěhování“) – a za kolik se nosiči vrátí (tam a zpět). Uvnitř mapy jeden úsek – polovina
 * jejího přejezdu, aspoň den. Totéž platí pro lidi na robotě, ve službě, na ochraně a na pomoc
 * (Martin 5. 12. 2026: „ano, zpomal i je“) – ti jdou přes `arrive`. Odchod na začátku dne
 * `startDay` – v zimě cestu zdrží sníh (`landShipmentDays`; travel.md – Pravidla 1, sníh).
 */
export function shipmentDays(
  stages: readonly number[],
  startDay: number,
): { arrive: number; roundTrip: number } {
  return landShipmentDays(stages, startDay);
}

/** Souhrn svazku bez roboty (robota nejde zásilkou, ale prací v pánově vsi). */
function manifestOf(bundle: MacroBundle): ShipmentManifest {
  return {
    grainKg: bundle.grainKg,
    hayKg: bundle.hayKg,
    logs: bundle.logs,
    ...(stoneOf(bundle) > 0 ? { stoneM3: stoneOf(bundle) } : {}),
    ...(wineOf(bundle) > 0 ? { wineL: wineOf(bundle) } : {}),
    ...(coinsOf(bundle) > 0 ? { coins: coinsOf(bundle) } : {}),
    ...(goldOf(bundle) > 0 ? { goldG: goldOf(bundle) } : {}),
    ...(ironBarsOf(bundle) > 0 ? { ironBarsKg: ironBarsOf(bundle) } : {}),
    cattle: { ...bundle.cattle },
    horses: bundle.horses,
    people: { ...bundle.people },
  };
}

/** Souhrn těla zásilky (kronika). */
function manifestOfBody(body: ShipmentBody): ShipmentManifest {
  return {
    grainKg: body.grainKg,
    hayKg: body.hayKg,
    logs: body.logs,
    ...((body.stoneM3 ?? 0) > 0 ? { stoneM3: body.stoneM3 } : {}),
    ...((body.wineL ?? 0) > 0 ? { wineL: body.wineL } : {}),
    ...((body.coins ?? 0) > 0 ? { coins: body.coins } : {}),
    ...((body.goldG ?? 0) > 0 ? { goldG: body.goldG } : {}),
    ...((body.ironBarsKg ?? 0) > 0 ? { ironBarsKg: body.ironBarsKg } : {}),
    cattle: { ...body.cattle },
    horses: body.horses.length,
    people: {
      families: body.groups.filter((g) => g.kind === 'family').length,
      men: body.groups.filter((g) => g.kind === 'man').length,
      women: body.groups.filter((g) => g.kind === 'woman').length,
    },
  };
}

/**
 * Co zásilka opravdu veze jako svazek makrokomodit (bez roboty) – podle uloženého těla, ne podle
 * odpovědi; zápis Odvodů a splátek počítá z něj (`annual-levies.ts`).
 */
export function bundleOfShipmentBody(body: ShipmentBody): MacroBundle {
  const m = manifestOfBody(body);
  const slaves = body.groups.filter((g) => g.kind === 'slave').length;
  return {
    grainKg: m.grainKg,
    hayKg: m.hayKg,
    logs: m.logs,
    stoneM3: m.stoneM3 ?? 0,
    wineL: m.wineL ?? 0,
    coins: m.coins ?? 0,
    goldG: m.goldG ?? 0,
    ironBarsKg: m.ironBarsKg ?? 0,
    cattle: { ...m.cattle },
    horses: m.horses,
    people: { ...m.people, ...(slaves > 0 ? { slaves } : {}) },
    laborDays: 0,
  };
}

/** Nosiči a honáci zásilky (jako v dopravě `transportLimit`): 25 kg na nosiče, kláda dva nosiči. */
function carriers(bundle: MacroBundle): number {
  const t = VASSALAGE.transport;
  const kg = Math.ceil(
    (bundle.grainKg + bundle.hayKg + wineOf(bundle) + ironBarsOf(bundle)) / t.porterKg - EPSILON,
  );
  const logs = bundle.logs * t.logCarriers;
  // kámen jede vozem: na každý započatý náklad největšího vozu vozka a pomocník (`cartCrew`)
  const stone = stoneCarts(bundle) * t.cartCrew;
  const heads = CATTLE_GOODS.reduce((n, g) => n + bundle.cattle[g], 0);
  const drovers =
    Math.ceil(heads / t.headsPerDrover - EPSILON) +
    Math.ceil(bundle.horses / t.horsesPerDrover - EPSILON);
  return Math.max(1, kg + logs + stone + drovers);
}

/** Vozy s kamenem zásilky – započaté náklady největšího vozu (`carriers`). */
function stoneCarts(bundle: MacroBundle): number {
  const t = VASSALAGE.transport;
  return Math.max(
    0,
    Math.ceil((stoneOf(bundle) * t.stoneKgPerM3) / t.cartKg['four-wheel'] - EPSILON),
  );
}

/** Zboží zásilky v tvaru obchodu (scéna: co karavana nese a kolik dobytka žene). */
function sceneGoods(bundle: MacroBundle): TradeGoods {
  const out: TradeGoods = {};
  if (bundle.grainKg > 0) out.grain = bundle.grainKg;
  if (bundle.logs > 0) out.logs = bundle.logs;
  if (stoneOf(bundle) > 0) out.stone = stoneOf(bundle);
  if (wineOf(bundle) > 0) out.wine = wineOf(bundle);
  if (coinsOf(bundle) > 0) out.coins = coinsOf(bundle);
  if (goldOf(bundle) > 0) out.gold = goldOf(bundle);
  if (ironBarsOf(bundle) > 0) out.ironBars = ironBarsOf(bundle);
  for (const g of CATTLE_GOODS) if (bundle.cattle[g] > 0) out[g] = bundle.cattle[g];
  return out;
}

/** Kolik ves smí dát z dobytka – krávy nad `TRADE.keepCows`, voli podle `cattleForSale`. */
function haveCattle(state: VillageState, good: CattleGood, day: number): number {
  return cattleForSale(state, good, day);
}

/** Kontrola, že ves svazek má; jinak česky, co chybí. */
function shortage(state: VillageState, day: number, bundle: MacroBundle): string | null {
  const values = [
    bundle.grainKg,
    bundle.hayKg,
    bundle.logs,
    stoneOf(bundle),
    wineOf(bundle),
    coinsOf(bundle),
    goldOf(bundle),
    ironBarsOf(bundle),
    bundle.horses,
    bundle.people.families,
    bundle.people.men,
    bundle.people.women,
    ...CATTLE_GOODS.map((g) => bundle.cattle[g]),
  ];
  if (values.some((v) => !Number.isFinite(v) || v < 0)) return 'Zásilka má záporné množství.';
  if (values.every((v) => v === 0)) return 'Zásilka je prázdná.';
  if (bundle.logs !== Math.floor(bundle.logs)) return 'Klády se vezou po celých kusech.';
  if (stoneOf(bundle) !== Math.floor(stoneOf(bundle))) return 'Kámen se vozí po celých m³.';
  if (wineOf(bundle) !== Math.floor(wineOf(bundle))) return 'Víno se vozí po celých litrech.';
  if (coinsOf(bundle) !== Math.floor(coinsOf(bundle))) return 'Mince se vozí po celých kusech.';
  if (goldOf(bundle) !== Math.floor(goldOf(bundle))) return 'Zlato se vozí po celých gramech.';
  if (bundle.grainKg > state.storesKg + EPSILON) return 'Ves tolik obilí nemá.';
  if (bundle.hayKg > villageHayKg(state) + EPSILON) return 'Ves tolik sena nemá.';
  if (bundle.logs > woodLogs(state) + EPSILON) return 'Ves tolik klád nemá.';
  if (stoneOf(bundle) > stoneOnHand(state) + EPSILON) return 'Ves tolik kamene nemá.';
  if (wineOf(bundle) > (state.wineL ?? 0) + EPSILON) return 'Ves tolik vína nemá.';
  if (coinsOf(bundle) > villageGoodStock(state, 'coins', day)) return 'Ves tolik mincí nemá.';
  if (goldOf(bundle) > villageGoodStock(state, 'gold', day) + EPSILON)
    return 'Ves tolik zlata nemá.';
  if (ironBarsOf(bundle) > villageGoodStock(state, 'ironBars', day) + EPSILON) {
    return 'Ves tolik hřiven nemá.';
  }
  for (const good of CATTLE_GOODS) {
    if (bundle.cattle[good] > haveCattle(state, good, day)) return 'Ves tolik dobytka nedá.';
  }
  const horses = HORSE_GOODS.reduce((n, g) => n + horsesForSale(state, g, day), 0);
  if (bundle.horses > horses) return 'Ves tolik koní nedá.';
  const leaving = emigrantGroups(state, day, bundle.people);
  if (
    leaving.families.length < bundle.people.families ||
    leaving.men.length < bundle.people.men ||
    leaving.women.length < bundle.people.women
  ) {
    return 'Tolik lidí ves dát nemůže – bez dědiců, dvorce a bez rozpadu domácností.';
  }
  return null;
}

/** Zásilka jde člunem jen jako zboží na kg (obilí, seno, víno, klády, kámen) – kg zásilky, jinak null. */
function boatKg(bundle: MacroBundle): number | null {
  const t = VASSALAGE.transport;
  const livestock = CATTLE_GOODS.some((g) => bundle.cattle[g] > 0) || bundle.horses > 0;
  const people = bundle.people.families + bundle.people.men + bundle.people.women;
  if (livestock || people > 0) return null;
  return (
    bundle.grainKg +
    bundle.hayKg +
    wineOf(bundle) +
    ironBarsOf(bundle) +
    bundle.logs * t.logKg +
    stoneOf(bundle) * t.stoneKgPerM3
  );
}

/**
 * Jak zásilka pojede (návrh Clauda – celá člunem, nebo celá po zemi, jako výprava na trh):
 * člunem, když je zboží do člunů (`boatKg`), ves má doma tolik člunů (`tradeHomeBoats`), cesta
 * po řece nic nezdrží (`boatShipmentDays`) a zásilka je v mezi člunů (`boatTransportLimit`) – a buď
 * ji po zemi ves nezvládne (`landLimit`), nebo člun ušetří práci (veslaři × dny proti nosičům).
 * Při shodě po zemi (zlaté otisky). null – po zemi.
 */
function boatRoute(
  state: VillageState,
  day: number,
  bundle: MacroBundle,
  stages: readonly number[],
  river: RiverPath | null | undefined,
  landOk: boolean,
): { ids: number[]; crew: number; arrive: number; roundTrip: number } | null {
  if (!river) return null;
  const kg = boatKg(bundle);
  if (kg === null) return null;
  const days = boatShipmentDays(stages, river, day);
  if (!days) return null;
  const ids = tradeHomeBoats(state).slice(0, boatsFor(kg));
  if (ids.length < boatsFor(kg)) return null;
  if (overTransport(boatTransportLimit(state, day, stages, river), bundle) !== null) return null;
  const crew = ids.length * BOATS.crew;
  if (landOk) {
    const land = shipmentDays(stages, day);
    const boatWork = crew * days.roundTrip;
    if (!(boatWork < carriers(bundle) * land.roundTrip - EPSILON)) return null;
  }
  return { ids, crew, ...days };
}

/**
 * Kontrola meze dopravy (`transportLimit` podle společné práce vsi, dne a dnů cesty): zásilka
 * nad ni se nepošle. Lidé a robota jdou po svých, mez nemají. Server je jediná autorita – dialog
 * mez jen ukazuje.
 */
function overTransport(limit: MacroGoods, bundle: MacroBundle): string | null {
  if (bundle.grainKg > limit.grainKg + EPSILON) return 'Obilí je víc, než ves unese.';
  if (bundle.hayKg > limit.hayKg + EPSILON) return 'Sena je víc, než ves unese.';
  if (wineOf(bundle) > limit.wineL + EPSILON) return 'Vína je víc, než ves unese.';
  if (ironBarsOf(bundle) > ironBarsOf(limit) + EPSILON) return 'Hřiven je víc, než ves unese.';
  if (coinsOf(bundle) > coinsOf(limit)) return 'Mincí je víc, než ves odnese.';
  if (goldOf(bundle) > goldOf(limit)) return 'Zlata je víc, než ves odnese.';
  if (bundle.logs > limit.logs) return 'Klád je víc, než ves odveze.';
  if (stoneOf(bundle) > limit.stoneM3) return 'Kamene je víc, než ves odveze.';
  if (CATTLE_GOODS.some((g) => bundle.cattle[g] > limit.cattle[g])) {
    return 'Dobytka je víc, než ves dožene.';
  }
  if (bundle.horses > limit.horses) return 'Koní je víc, než ves dožene.';
  return null;
}

/**
 * Zásilka vyrazí (vassalage.md – Doprava a cílová ves; stav vstupu nemění): obilí, seno, klády,
 * dobytek a koně (kdo smí do prodeje – `horsesToSell`, hřebec a chovné klisny zůstanou) a lidé
 * (`emigrantGroups` – rodiny, muži, ženy; muže rodu a jejich ženy ves nedá – `keptByLine`) ze vsi
 * zmizí a putují jako tytéž osoby. Výprava nosičů odejde ke kraji mapy ve směru `firstStep` a vrátí
 * se bez zboží (práce zdarma ze společné práce vsi). Dny cesty tempem výprav (travel.md – Pravidla
 * 1; plán 2026-12-05-travel-tempo – Úloha 4): po zemi `travelLegDays` úseků `stages` tam a pozpátku
 * zpět (`legs`; výprava nese `homeMilli` – čas na domovské mapě). `body` je to, co dojde do schránky
 * cílové vsi v den `arrivesDay` (`ShipmentBody`), `state` ves po odeslání. Robota (`laborDays`) se
 * tu neposílá. Nedostatek → `{ ok: false, reason }`; zásilka nad mez dopravy (`transportLimit`) se
 * odmítne. Po zemi zásilka za povodně počká na kraji mapy s brodem, kterou prochází v den povodně
 * (`fords` – `legFloodWaits`, plán mostů, Úloha 18): dojde o čekání tam později a nosiči se vrátí
 * i o čekání zpět; člun brod nepřechází. Hlídky na cestě (`patrols` – docs/design/patrols.md,
 * Rozhodnutí plánu 7) jako u výpravy na trh (`routeTolls`): vlastní hlídka bez průchodu zásilku
 * nepustí, mýto zaplatí ves z mincí mimo svazek hned při odeslání (`payRouteTolls` – `toll-paid`
 * vsím hlídek), mapu mezi domovem a cílem s mýtem dražším než přejezd mapy nosičů
 * (`TRAVEL_MAP_MILLI_DAYS` ÷ 1000 dne) objede – přejezd mapy navíc (`TravelLeg.detours`) tam nebo
 * zpět, před čekáním u brodu za ní.
 */
export function dispatchShipment(
  state: VillageState,
  day: number,
  input: {
    bundle: MacroBundle;
    /** Vzdálenost v mapách (`cellDistance`) – cíl výpravy ve scéně. */
    cells: number;
    /**
     * Úseky cesty v tisícinách dne (`routeStages` – domovská a cílová mapa polovinou, mapy mezi
     * celé); délka `cells + 1`.
     */
    stages: readonly number[];
    firstStep: Direction8;
    /** Jak se jmenuje cílová ves a odesílatel – do kroniky a těla zásilky. */
    toName?: string;
    fromName?: string;
    fromVillageId?: string;
    purpose?: string;
    /** Jídlo domény – dobytek se v cíli porazí (`ShipmentBody.domain`). */
    domain?: true;
    /**
     * Řeka kostry k cílové vsi (`riverBetween`) – ves s molem a čluny doma pošle zboží člunem, když
     * to ušetří práci (boats.md – Vozí všechno, co vůz). Bez ní po zemi jako dosud.
     */
    river?: RiverPath | null;
    /**
     * Brody řek kostry na cestě bez mostu (`routeFloodFords`): po zemi zásilka za povodně počká,
     * až voda opadne. Chybí = bez čekání.
     */
    fords?: readonly RouteFord[];
    /**
     * Hlídky na cestě tam i zpět podle registru v den odeslání (`routePatrolsOf`). Chybí = cestou
     * žádná hlídka.
     */
    patrols?: RoutePatrols;
  },
):
  | {
      ok: true;
      state: VillageState;
      body: ShipmentBody;
      arrivesDay: number;
      /** Nohy cesty nosičů tam a zpět po zemi (chybí – zásilka jede člunem). */
      legs?: { there: TravelLeg; back: TravelLeg };
      /**
       * Posádka nohou po zemi pro registr cest (plán 2026-12-05-travel-tempo – Úloha 6): tam nosiči
       * a honáci s lidmi, vozy s kamenem, dobytkem a koňmi svazku; zpět nosiči a vozy. Chybí s `legs`.
       */
      party?: { there: TravelParty; back: TravelParty };
    }
  | { ok: false; reason: string } {
  const { bundle } = input;
  const missing = shortage(state, day, bundle);
  if (missing !== null) return { ok: false, reason: missing };
  const { stages } = input;
  const landReason = overTransport(landTransportLimit(state, day, stages), bundle);
  const boat = boatRoute(state, day, bundle, stages, input.river, landReason === null);
  if (landReason !== null && !boat) return { ok: false, reason: landReason };
  const porters = boat ? boat.crew : carriers(bundle);
  // hlídky na cestě: mýto z mincí mimo svazek, objížďka přejezd mapy (patrols.md)
  const toll = input.patrols
    ? routeTolls(input.patrols, {
        coins: villageGoodStock(state, 'coins', day) - coinsOf(bundle),
        dayCoins: tripDayCoins(porters),
        detourDays: TRAVEL_MAP_MILLI_DAYS / 1000,
      })
    : null;
  if (toll && !toll.ok) return toll;
  const next = cloneState(state);
  const trade = (next.trade ??= { expeditions: [], nextId: 1 });
  const id = trade.nextId++;
  next.storesKg = Math.max(0, next.storesKg - bundle.grainKg);
  if (bundle.hayKg > 0 && next.hay) next.hay.kg = Math.max(0, next.hay.kg - bundle.hayKg);
  if (bundle.logs > 0) takeLogs(next, bundle.logs);
  if (stoneOf(bundle) > 0) takeStone(next, stoneOf(bundle), logArrivalPoint(next));
  if (wineOf(bundle) > 0) next.wineL = Math.max(0, (next.wineL ?? 0) - wineOf(bundle));
  if (coinsOf(bundle) > 0) addGood(next, 'coins', -coinsOf(bundle), day);
  if (goldOf(bundle) > 0) addGood(next, 'gold', -goldOf(bundle), day);
  if (ironBarsOf(bundle) > 0) addGood(next, 'ironBars', -ironBarsOf(bundle), day);
  for (const good of CATTLE_GOODS) removeCattle(next, good, bundle.cattle[good], day);
  // koně: kdo je v prodeji, v pořadí druhů (hříbata, klisny, jezdečtí koně)
  const horses: TradedHorse[] = [];
  let horsesLeft = bundle.horses;
  for (const good of HORSE_GOODS) {
    const n = Math.min(horsesLeft, horsesForSale(next, good, day));
    if (n <= 0) continue;
    horses.push(...takeHorses(next, good, n, day));
    horsesLeft -= n;
  }
  // lidé: kdo odchází, v rodokmenu zůstane jako odešlý ve směru cesty
  const groups = emigrantList(emigrantGroups(next, day, bundle.people));
  const members = groups.flatMap((g) =>
    g.people.map((p) => ({ sex: p.sex ?? 'male', bornDay: p.bornDay, group: g.kind })),
  );
  removePeople(
    next,
    new Set(groups.flatMap((g) => g.people.map((p) => p.id))),
    new Map(groups.flatMap((g) => g.people.map((p) => [p.id, input.firstStep] as const))),
  );
  const detoursThere = toll?.detourMaps.there ?? [];
  // objeté mapy cesty zpět: index `routeMaps` → úsek cesty zpět (pozpátku)
  const detoursBack = (toll?.detourMaps.back ?? []).map((i) => stages.length - 1 - i);
  let arrive: number;
  let roundTrip: number;
  let legs: { there: TravelLeg; back: TravelLeg } | undefined;
  if (boat) {
    // člun pluje po řece a brod nepřechází; objetá mapa přidá její přejezd
    arrive = boat.arrive + detourDays(detoursThere.length);
    roundTrip = boat.roundTrip + detourDays(detoursThere.length) + detourDays(detoursBack.length);
  } else {
    // po zemi zásilka u zatopeného brodu počká v den, kdy jeho mapou prochází (po objížďkách)
    const there = tripLeg(stages, detoursThere, input.fords, day, false);
    arrive = travelLegDays(there);
    const back = tripLeg([...stages].reverse(), detoursBack, input.fords, day + arrive, true);
    roundTrip = arrive + travelLegDays(back);
    legs = { there, back };
  }
  trade.expeditions.push({
    id,
    kind: 'shipment',
    destination: { cells: input.cells, firstStep: input.firstStep },
    direction: input.firstStep,
    trailId: -1,
    startedDay: day,
    give: sceneGoods(bundle),
    get: {},
    porters,
    days: roundTrip,
    cost: porters * roundTrip,
    done: 0,
    homeMilli: stages[0] ?? 0,
    ...(input.purpose === undefined ? {} : { purpose: input.purpose }),
    arriveDay: day + arrive,
    ...(boat ? { boats: boat.ids } : {}),
    // noha tam po zemi – cesta zpět po otočení domů se sněhem (`turnShipmentHome`)
    ...(legs ? { thereLeg: structuredClone(withoutSnow(legs.there)) } : {}),
    ...(members.length > 0
      ? {
          givePeople: {
            ...bundle.people,
            people: peopleCount(groups),
            members,
          },
        }
      : {}),
  });
  next.chronicle.push({
    day,
    kind: 'shipment-sent',
    villageName: input.toName ?? '',
    goods: manifestOf(bundle),
    ...(input.purpose === undefined ? {} : { purpose: input.purpose }),
  });
  const body: ShipmentBody = {
    key: `ship:${input.fromVillageId ?? ''}:${id}`,
    fromVillageId: input.fromVillageId ?? '',
    fromName: input.fromName ?? '',
    direction: OPPOSITE[input.firstStep],
    ...(input.purpose === undefined ? {} : { purpose: input.purpose }),
    ...(input.domain ? { domain: true as const } : {}),
    grainKg: bundle.grainKg,
    hayKg: bundle.hayKg,
    logs: bundle.logs,
    ...(stoneOf(bundle) > 0 ? { stoneM3: stoneOf(bundle) } : {}),
    ...(wineOf(bundle) > 0 ? { wineL: wineOf(bundle) } : {}),
    ...(coinsOf(bundle) > 0 ? { coins: coinsOf(bundle) } : {}),
    ...(goldOf(bundle) > 0 ? { goldG: goldOf(bundle) } : {}),
    ...(ironBarsOf(bundle) > 0 ? { ironBarsKg: ironBarsOf(bundle) } : {}),
    cattle: { ...bundle.cattle },
    horses,
    groups: groups.map((g) => ({ kind: g.kind, people: structuredClone(g.people) })),
    // nosiči nesou zprávy vsi tam a zpět (news.md – Pravidla 2)
    ...(next.tidings === undefined
      ? {}
      : { tidings: tidingsToCarry(next, day), returnDays: roundTrip - arrive }),
  };
  // mýto hlídkám na cestě tam i zpět zaplatí ves při odeslání (patrols.md – Rozhodnutí plánu 7)
  payRouteTolls(next, body.key, day, toll?.tollPaid ?? []);
  if (!legs) return { ok: true, state: next, body, arrivesDay: day + arrive };
  const carts = stoneCarts(bundle);
  const party = {
    there: {
      people: porters + members.length,
      carts,
      cattle: CATTLE_GOODS.reduce((n, g) => n + bundle.cattle[g], 0),
      horses: horses.length,
    },
    back: { people: porters, carts, cattle: 0, horses: 0 },
  };
  return { ok: true, state: next, body, arrivesDay: day + arrive, legs, party };
}

/**
 * Zprávy nosičů zásilky (news.md – Pravidla 2; plán zpráv 2026-12-08 – Úloha 5; mutuje stav): ves
 * slyší, co nosiči nesou (`shipment`), a nosičům domů dá, co sama zná v den příchodu – do odchozí
 * schránky odesílateli na den příchodu + `returnDays` (`ref` `<klíč zásilky>:tidings`; pošta přidá
 * stopy přepadení na cestě zpět). Vrácená zásilka nosiče domů nevede – nic zpět; ves mimo zprávy
 * (testy) nic nedá.
 */
function shipmentTidings(state: VillageState, day: number, body: ShipmentBody): void {
  if (
    body.returnDays !== undefined &&
    !body.returned &&
    body.fromVillageId !== '' &&
    state.tidings !== undefined
  ) {
    (state.outbox ??= []).push({
      villageId: body.fromVillageId,
      day: day + body.returnDays,
      ref: `${body.key}:tidings`,
      body: { kind: 'tidings', tidings: tidingsToCarry(state, day), source: 'shipment' },
      departDay: day,
    });
  }
  if (body.tidings !== undefined) hearTidings(state, body.tidings, day, 'shipment');
}

/** Skupina lidí zásilky → lidé jako zboží (`restorePeople` – dům podle `newcomerHome`). */
const GROUP_GOOD: Readonly<Record<NewcomerGroup, PeopleGood>> = {
  slave: 'slaves',
  family: 'families',
  man: 'men',
  woman: 'women',
};

/** Jsou to lidé této vsi, kteří odešli (id přidělené vsí a nikým ve vsi neobsazené)? */
function ownPeople(
  state: VillageState,
  people: readonly Person[],
  taken: ReadonlySet<number>,
): boolean {
  return people.length > 0 && people.every((p) => p.id < state.nextId && !taken.has(p.id));
}

/**
 * Zásilka dorazila do vsi (mutuje stav – událost schránky): obilí a seno do zásob, klády na
 * hromadu, dobytek do stáda a ohrad (volně, kdo se nevejde – jako koupený), koně do ohrad koní
 * (bez ohrady je ves porazí), tytéž osoby s novými místními id (`rehomePeople`; vazby uvnitř
 * skupiny zůstanou, ostatní se přeruší) a jako noví vesničané v domě podle `newcomerHome`.
 * Vrácená zásilka (`returned` – otočená domů, nebo cíl zanikl) přivede tytéž lidi vsi zpátky
 * s původními id a příbuzenstvím (`restorePeople` – zmizí z odešlých v rodokmenu).
 * Vrací zápis do kroniky.
 */
export function receiveShipment(
  state: VillageState,
  day: number,
  body: ShipmentBody,
): ChronicleEvent[] {
  state.storesKg += body.grainKg;
  if (body.hayKg > 0) {
    const hay = (state.hay ??= { kg: 0, mowing: null });
    hay.kg += body.hayKg;
  }
  addLogs(state, body.logs, null);
  addStone(state, body.stoneM3 ?? 0, null);
  if ((body.wineL ?? 0) > 0) state.wineL = (state.wineL ?? 0) + (body.wineL ?? 0);
  if ((body.coins ?? 0) > 0) addGood(state, 'coins', body.coins ?? 0, day);
  if ((body.goldG ?? 0) > 0) addGood(state, 'gold', body.goldG ?? 0, day);
  if ((body.ironBarsKg ?? 0) > 0) addGood(state, 'ironBars', body.ironBarsKg ?? 0, day);
  if (body.domain) {
    // jídlo domény: dobytek je hned poražen a snězen (jako na dobytčích trzích), do stád nejde
    const heads = CATTLE_GOODS.reduce((n, g) => n + body.cattle[g], 0);
    state.meatKg = (state.meatKg ?? 0) + heads * LIVESTOCK.meatKg.cow;
    state.domainFoodDay = day;
  } else {
    if (CATTLE_GOODS.some((g) => body.cattle[g] > 0)) ensureLivestock(state);
    for (const good of CATTLE_GOODS) addCattle(state, good, body.cattle[good], day);
  }
  addHorses(state, body.horses, day);
  shipmentTidings(state, day, body);
  const events: ChronicleEvent[] = [];
  const taken = new Set(state.people.map((p) => p.id));
  for (const group of body.groups) {
    // vrácená zásilka (otočená domů, nebo cíl zanikl) nese vlastní lidi vsi – vrátí se tíž lidé
    // s původními id a příbuzenstvím (`restorePeople`); id obsazené (nemá nastat) – jako příchozí
    if (body.returned && ownPeople(state, group.people, taken)) {
      restorePeople(state, [{ good: GROUP_GOOD[group.kind], people: group.people }]);
      for (const p of group.people) taken.add(p.id);
      continue;
    }
    const home = newcomerHome(state, group.kind === 'family');
    if (home === undefined) continue;
    const { arrivals } = rehomePeople(state, group.people);
    for (const p of arrivals) {
      p.dwellingId = home;
      p.origin = body.direction;
    }
    state.people.push(...arrivals);
  }
  events.push({
    day,
    kind: 'shipment-received',
    villageName: body.fromName,
    goods: manifestOfBody(body),
    ...(body.purpose === undefined ? {} : { purpose: body.purpose }),
    ...(body.returned ? { returned: true as const } : {}),
    ...(body.returned && body.turned ? { turned: true as const } : {}),
  });
  return events;
}
