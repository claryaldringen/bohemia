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
import type {
  CattleGood,
  ChronicleEvent,
  Direction8,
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
import { payRouteTolls, tradeHomeBoats } from '../village/trade/market-trip';
import { BOATS } from '../village/rules/rules-boats';
import type { RiverPath } from '../world/skeleton';
import { tripFloodWaits, type RouteFord } from '../world/route-floods';
import { routeTolls, tripDayCoins, type RoutePatrols } from '../war/patrol-route';
import { boatShipmentDays, boatsFor, boatTransportLimit, landTransportLimit } from './transport';

// Zásilky mezi vsemi různých hráčů (vassalage.md – Doprava a cílová ves, Lidé a robota; plán
// 2026-11-03 – rozhodnutí 10). Odesílatel: zboží a lidé ze vsi zmizí hned a ves pošle výpravu
// nosičů, honáků a vozků (`TradeExpedition.kind = 'shipment'`, práce zdarma ze společné práce
// vsi). Příjemce: zboží a lidé dojdou událostí schránky `shipment` v den příjezdu. Bilance je
// přesná: co odešlo, dojde (kromě koní bez ohrady, které ves porazí – jako v obchodě).

/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;

/**
 * Za kolik dní zásilka na `cells` políček dojde (2 herní dny na políčko – VASSALAGE.travelDaysPerCell;
 * uvnitř políčka polovina nejkratší cesty k sousedovi, aspoň den) a za kolik se nosiči vrátí (tam
 * a zpět).
 */
export function shipmentDays(cells: number): { arrive: number; roundTrip: number } {
  const arrive =
    cells > 0
      ? cells * VASSALAGE.travelDaysPerCell
      : Math.max(1, Math.ceil(VASSALAGE.transport.sameCellTripDays / 2));
  return { arrive, roundTrip: 2 * arrive };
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

/** Nosiči a honáci zásilky (jako v dopravě `transportLimit`): 25 kg na nosiče, kláda dva nosiči. */
function carriers(bundle: MacroBundle): number {
  const t = VASSALAGE.transport;
  const kg = Math.ceil(
    (bundle.grainKg + bundle.hayKg + wineOf(bundle) + ironBarsOf(bundle)) / t.porterKg - EPSILON,
  );
  const logs = bundle.logs * t.logCarriers;
  // kámen jede vozem: na každý započatý náklad největšího vozu vozka a pomocník (`cartCrew`)
  const stoneLoads = Math.ceil(
    (stoneOf(bundle) * t.stoneKgPerM3) / t.cartKg['four-wheel'] - EPSILON,
  );
  const stone = stoneLoads * t.cartCrew;
  const heads = CATTLE_GOODS.reduce((n, g) => n + bundle.cattle[g], 0);
  const drovers =
    Math.ceil(heads / t.headsPerDrover - EPSILON) +
    Math.ceil(bundle.horses / t.horsesPerDrover - EPSILON);
  return Math.max(1, kg + logs + stone + drovers);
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
  cells: number,
  river: RiverPath | null | undefined,
  landOk: boolean,
): { ids: number[]; crew: number; arrive: number; roundTrip: number } | null {
  if (!river) return null;
  const kg = boatKg(bundle);
  if (kg === null) return null;
  const days = boatShipmentDays(cells, river);
  if (!days) return null;
  const ids = tradeHomeBoats(state).slice(0, boatsFor(kg));
  if (ids.length < boatsFor(kg)) return null;
  if (overTransport(boatTransportLimit(state, day, cells, river), bundle) !== null) return null;
  const crew = ids.length * BOATS.crew;
  if (landOk) {
    const land = shipmentDays(cells);
    const boatWork = crew * days.roundTrip;
    if (!(boatWork < carriers(bundle) * land.roundTrip - EPSILON)) return null;
  }
  return { ids, crew, ...days };
}

/**
 * Kontrola meze dopravy (`transportLimit` podle společné práce vsi, dne a vzdálenosti): zásilka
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
 * zmizí a putují jako tytéž osoby. Výprava nosičů odejde ke
 * kraji mapy ve směru `firstStep` a vrátí se za `4 × cells` dní bez zboží (práce zdarma ze
 * společné práce vsi). `body` je to, co dojde do schránky cílové vsi v den `day + 2 × cells`
 * (`ShipmentBody`), `state` ves po odeslání. Robota (`laborDays`) se tu neposílá. Nedostatek →
 * `{ ok: false, reason }`; zásilka nad mez dopravy (`transportLimit`) se odmítne. Po zemi
 * zásilka za povodně počká u brodu na cestě (`fords` – `tripFloodWaits`, plán mostů, Úloha 18):
 * dojde o čekání tam později a nosiči se vrátí i o čekání zpět; člun brod nepřechází.
 * Hlídky na cestě (`patrols` – docs/design/patrols.md, Rozhodnutí plánu 7) jako u výpravy na trh
 * (`routeTolls`): vlastní hlídka bez průchodu zásilku nepustí, mýto zaplatí ves z mincí mimo svazek
 * hned při odeslání (`payRouteTolls` – `toll-paid` vsím hlídek), mapu mezi domovem a cílem s mýtem
 * dražším než den cesty nosičů × `VASSALAGE.travelDaysPerCell` objede – o tolik dní tam nebo
 * zpět déle (před čekáním u brodu).
 */
export function dispatchShipment(
  state: VillageState,
  day: number,
  input: {
    bundle: MacroBundle;
    cells: number;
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
  | { ok: true; state: VillageState; body: ShipmentBody; arrivesDay: number }
  | { ok: false; reason: string } {
  const { bundle } = input;
  const missing = shortage(state, day, bundle);
  if (missing !== null) return { ok: false, reason: missing };
  const landReason = overTransport(landTransportLimit(state, day, input.cells), bundle);
  const boat = boatRoute(state, day, bundle, input.cells, input.river, landReason === null);
  if (landReason !== null && !boat) return { ok: false, reason: landReason };
  const porters = boat ? boat.crew : carriers(bundle);
  // hlídky na cestě: mýto z mincí mimo svazek, objížďka den cesty za mapu (patrols.md)
  const toll = input.patrols
    ? routeTolls(input.patrols, {
        coins: villageGoodStock(state, 'coins', day) - coinsOf(bundle),
        dayCoins: tripDayCoins(porters),
        detourDays: VASSALAGE.travelDaysPerCell,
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
  const days = boat ?? shipmentDays(input.cells);
  const detourThere = toll?.detourThere ?? 0;
  const detourBack = toll?.detourBack ?? 0;
  const wait = tripFloodWaits(boat ? undefined : input.fords, input.cells, {
    departDay: day,
    thereDays: days.arrive + detourThere,
    stayDays: 0,
    backDays: days.arrive + detourBack,
  });
  const arrive = days.arrive + detourThere + wait.there;
  const roundTrip = days.roundTrip + detourThere + detourBack + wait.there + wait.back;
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
    ...(boat ? { boats: boat.ids } : {}),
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
  };
  // mýto hlídkám na cestě tam i zpět zaplatí ves při odeslání (patrols.md – Rozhodnutí plánu 7)
  payRouteTolls(next, body.key, day, toll?.tollPaid ?? []);
  return { ok: true, state: next, body, arrivesDay: day + arrive };
}

/**
 * Zásilka dorazila do vsi (mutuje stav – událost schránky): obilí a seno do zásob, klády na
 * hromadu, dobytek do stáda a ohrad (volně, kdo se nevejde – jako koupený), koně do ohrad koní
 * (bez ohrady je ves porazí), tytéž osoby s novými místními id (`rehomePeople`; vazby uvnitř skupiny zůstanou, ostatní se
 * přeruší) a jako noví vesničané v domě podle `newcomerHome`.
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
  const events: ChronicleEvent[] = [];
  for (const group of body.groups) {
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
  });
  return events;
}
