import {
  departMarket,
  isVillageAbandoned,
  isVillageExtinct,
  isVillageTravelling,
  marketTargetStages,
  type Craft,
  type MarketOrder,
  type MarketTarget,
  type VillageNews,
} from '../domain/village';
import { buildingStock, enterableBuildings } from '../domain/village/core/building-stores';
import { isVillageAsleep } from '../domain/village/people/departure';
import { sumGoods, wholeGoods } from '../domain/war/building-access';
import type { BuildingGoods } from '../domain/village/types';
import { cellDistance, ringCells } from '../domain/world/placement';
import { insideWorldOrFrame } from '../domain/world/skeleton/world-mask';
import { createSkeletonCache, type RiverPath } from '../domain/world/skeleton';
import { travelLegDays } from '../domain/world/travel-tempo';
import type { GridCell } from '../domain/village/people/world-grid';
import type { HouseRepository } from './houses';
import type { KnowledgeRepository } from './knowledge';
import { isIsolated, type LandscapeSource, type SettlementRepository } from './settlements';
import { settlementLandscape } from './enter-game';
import {
  crossingsOfRoutes,
  riverBetween,
  routeFloodFords,
  routePatrolsOf,
  villageGateOf,
  type RouteMapDeps,
} from './nearby';
import type { PatrolRepository } from './patrols';
import type { WarRepository } from './wars';
import { crossesIsolation, placeOf, settlementCell, stepToward, sleeps } from './shipments';
import { updateLivingVillage, VILLAGE_TRAVELLING } from './update-village';
import { deliverVillageMailSafely, type VillageMailDeps } from './village-mail';
import type { CaravanRepository } from './caravans';
import { recordTripReports, type TravelReportDeps } from './world-reports';
import type { VillageRecord } from './villages';

// Přehled vsí a odeslání výpravy na trh (markets.md – Pravidla 2, 3 a 8; Rozhodnutí plánu 2, body
// 2 a 7). Přehled sbírá vsi, o kterých hráč smí vědět: vlastní, na 8 sousedních mapách, ze znalosti
// rodu a ze zpráv na pivo. Odeslání smí jen do vsi z přehledu, která není zablokovaná.

export const MARKET_UNKNOWN = 'Tu ves lidé neznají.';
export const MARKET_GONE = 'Ta ves už nestojí.';

/**
 * Co potřebuje přehled a odeslání – `MarketDeps` skládá web z `gameDeps()`. `worldSeed` – řeky
 * kostry k vsím přehledu (výprava člunem, `MarketTarget.river`) a hranice světa (maska); chybí
 * (testy) – jen po zemi a hranice je kruh rámce (`insideWorldOrFrame`).
 * `caravans` – fakta map cesty (`crossingsOfRoutes` – travel.md, Pravidla 1) a stopy přepadení
 * pro zprávy pošty (`VillageMailDeps`); chybí (testy) – typické mapy, zprávy bez stop.
 */
export interface MarketDeps extends VillageMailDeps, TravelReportDeps, RouteMapDeps {
  caravans?: Pick<CaravanRepository, 'mapsOn'> & Partial<Pick<CaravanRepository, 'raids'>>;
  settlements: Pick<SettlementRepository, 'find' | 'listActive' | 'holderAt'>;
  houses: Pick<HouseRepository, 'activeOf'>;
  knowledge: Pick<KnowledgeRepository, 'knownCellsOf' | 'of'>;
  landscapes: LandscapeSource;
  worldSeed?: number;
  /**
   * Registr hlídek – výprava u hlídek na cestě (`routePatrolsOf`; docs/design/patrols.md,
   * Rozhodnutí plánu 7). Chybí (testy) – cesta bez hlídek.
   */
  patrols?: Pick<PatrolRepository, 'onCells'>;
  /**
   * Porty výpravy pro věci (plán Dobývání budov – Úloha 8): s nimi přehled nese u vsí ve válce
   * `MarketVillage.fetch`. Chybí (testy, správce) – bez něj.
   */
  fetch?: FetchViewDeps;
}

/** Co potřebuje přehled trhu k pohledu na vybavení vsí ve válce (`MarketVillage.fetch`). */
export interface FetchViewDeps {
  wars: Pick<WarRepository, 'activeBetween'>;
}

/** Ves v přehledu trhu. */
export interface MarketVillage {
  villageId: string;
  name: string;
  houseName: string | null;
  own: boolean;
  cells: number;
  /**
   * Úseky cesty po mapách (`marketTargetStages` – travel.md, Pravidla 1): domov ze stezky vsi, další
   * mapy z faktů map cesty (`crossingsOfRoutes`) – náhled výpravy ve webu je předá kontrole jádra.
   */
  stages: number[];
  /** Dny cesty tam po zemi (`travelLegDays` úseků, odjezd zítra – v zimě sněhem). */
  travelDays: number;
  /** Proč tam výprava nejede; null – jede. */
  blocked: string | null;
  /** Zpráva na pivo z výpravy nebo od obchodníka (stav domovské vsi). */
  news: VillageNews | null;
  /** Co muži rodu viděli při výjezdech a tažení (domy a řemesla v dílnách). */
  seen: { day: number; houses: number; crafts: Craft[] } | null;
  /**
   * Řeka kostry k vsi (boats.md – Vozí všechno, co vůz; `riverBetween`) – výprava tam smí jet
   * člunem (`MarketTarget.river`); chybí = ves na téže řece neleží.
   */
  river?: RiverPath;
  /**
   * Vybavení budov vsi ve válce s rodem hráče (`enterableBuildings` bez osiva) – pro výpravu pro
   * věci z vlastní vsi (`sendFetchParty`); chybí – ves není ve válce, nebo přehled nemá `fetch`.
   * Kolik z toho bude opravdu k dispozici, ukáže až mapa vsi (lidé uvnitř budov).
   */
  fetch?: BuildingGoods;
}

/** Ves přehledu s polohou – pro odeslání (`firstStep`, `MarketTarget.crossings`). */
interface Candidate {
  village: MarketVillage;
  cell: GridCell;
  /** Přejezdy map cesty za domovem (`crossingsOfRoutes`); odříznutý rod – chybí (typické mapy). */
  crossings?: number[];
}

/**
 * Vybavení budov vsi `record` držitele `ownerId`, je-li jeho rod ve válce s rodem `houseId`
 * (`enterableBuildings` v pořadí jádra, bez osiva – `buildingStock`); jinak null.
 */
async function fetchGoodsOf(
  view: FetchViewDeps,
  deps: Pick<MarketDeps, 'houses'>,
  houseId: string,
  ownerId: string,
  record: VillageRecord,
): Promise<BuildingGoods | null> {
  const enemy = await deps.houses.activeOf(ownerId);
  if (!enemy || enemy.id === houseId) return null;
  if ((await view.wars.activeBetween(houseId, enemy.id)) === null) return null;
  const state = record.state;
  // spící ves nevydává nic (`buildingsAtHand`); kusové zboží jen celé (jako objednávka)
  if (isVillageAsleep(state)) return null;
  return wholeGoods(
    sumGoods(
      enterableBuildings(state).map((ref) => ({
        goods: buildingStock(state, state.lastDay, ref, { withoutSeed: true }),
      })),
    ),
  );
}

/** Zpráva domovské vsi o vsi `villageId`. */
function newsOf(home: VillageRecord, villageId: string): VillageNews | null {
  return home.state.news?.find((n) => n.villageId === villageId) ?? null;
}

/** Vsi sídel na políčkách `cells` (jejich držitelé na sousedních mapách), bez vsí hráče `except`. */
async function villagesAt(
  deps: MarketDeps,
  cells: readonly GridCell[],
  except: string | null,
): Promise<string[]> {
  const out: string[] = [];
  for (const cell of cells) {
    const holder = await deps.settlements.holderAt(cell);
    if (holder === null || holder === except) continue;
    for (const settlement of await deps.settlements.listActive(holder)) {
      const at = settlement.worldCell;
      if (at?.x !== cell.x || at.y !== cell.y) continue;
      for (const village of await deps.villages.listBySettlement(settlement.id)) {
        out.push(village.id);
      }
    }
  }
  return out;
}

/** Jméno hlavy rodu držitele sídla vsi (veřejný rodokmen); bez rodu nebo jména null. */
async function houseNameOf(deps: MarketDeps, holderId: string): Promise<string | null> {
  const lord = (await deps.houses.activeOf(holderId))?.lord;
  if (!lord) return null;
  const digest = (await deps.villages.digestsOf([lord.villageId]))[0];
  return digest?.digest.publicLineMen.find((m) => m.id === lord.personId)?.name ?? null;
}

/**
 * Všechny vsi, které hráč zná, i zablokované (bez domovské vsi a archivovaných sídel). `null` –
 * `villageId` není ves hráče `playerId`. Řazeno podle vzdálenosti, pak jména.
 */
async function collect(
  deps: MarketDeps,
  input: { playerId: string; villageId: string; actorId?: string },
  withFetch = false,
): Promise<Candidate[] | null> {
  const home = await deps.villages.find(input.villageId);
  if (!home) return null;
  const homePlace = await placeOf(deps, home);
  if (!homePlace || homePlace.ownerId !== input.playerId) return null;
  // správce cizí vsi (jednající ≠ držitel) o ostatních vsích držitele ani o jeho znalosti mapy neví
  const steward = input.actorId !== undefined && input.actorId !== input.playerId;
  const house = steward ? null : await deps.houses.activeOf(input.playerId);

  // id vsi → co o ní rod viděl (null – nic)
  const ids = new Map<string, { day: number; houses: number; crafts: Craft[] } | null>();
  const add = (id: string, seen: { day: number; houses: number; crafts: Craft[] } | null): void => {
    if (id === home.id) return;
    if (!ids.has(id) || (ids.get(id) === null && seen !== null)) ids.set(id, seen);
  };

  // 1. vlastní vsi, 2. sousední mapy (odříznutý rod je nemá – místní mřížka není mapa světa)
  if (!steward) {
    for (const settlement of await deps.settlements.listActive(input.playerId)) {
      for (const village of await deps.villages.listBySettlement(settlement.id))
        add(village.id, null);
    }
  }
  if (!homePlace.isolated) {
    for (const id of await villagesAt(
      deps,
      ringCells(homePlace.cell, 1),
      steward ? input.playerId : null,
    ))
      add(id, null);
    // 3. mapy ze znalosti rodu: jen ves, jejíž stavby rod na mapě viděl (world.md – Co je veřejné)
    if (house) {
      for (const known of await deps.knowledge.knownCellsOf(house.id)) {
        const id = known.seenVillageId;
        if (id === null || known.seenParts === 0 || !known.villageIds.includes(id)) continue;
        const seenCell = await deps.knowledge.of(house.id, known.cell);
        const dwellings = (seenCell?.parts ?? []).flatMap((p) =>
          p.data.kind === 'dwelling' ? [{ day: p.day, craft: p.data.craft }] : [],
        );
        const crafts = [...new Set(dwellings.flatMap((d) => (d.craft ? [d.craft] : [])))];
        add(id, {
          day: Math.max(0, ...dwellings.map((d) => d.day)),
          houses: dwellings.length,
          crafts,
        });
      }
    }
  }
  // 4. vsi, o kterých má ves zprávu
  for (const news of home.state.news ?? []) add(news.villageId, null);

  const found: {
    id: string;
    record: VillageRecord;
    cell: GridCell;
    /** Jméno rodu držitele sídla (`houseNameOf`); vlastní ves null. */
    houseName: string | null;
    own: boolean;
    seen: MarketVillage['seen'];
    ownerId: string;
  }[] = [];
  const names = new Map<string, string | null>();
  for (const [id, seen] of ids) {
    const record = await deps.villages.find(id);
    if (!record) continue;
    const place = await placeOf(deps, record); // archivované sídlo – bez polohy, v přehledu není
    // mapa za hranicí světa v přehledu není – tam nikdo nedojde (plán mostů, Rozhodnutí 24)
    if (
      !place ||
      crossesIsolation(homePlace, place) ||
      !insideWorldOrFrame(deps.worldSeed, place.cell)
    ) {
      continue;
    }
    const own = place.ownerId === input.playerId;
    // správce: ani zpráva nesmí prozradit druhou ves držitele
    if (steward && own) continue;
    if (!names.has(place.ownerId)) {
      names.set(place.ownerId, own ? null : await houseNameOf(deps, place.ownerId));
    }
    found.push({
      id,
      record,
      cell: place.cell,
      houseName: names.get(place.ownerId) ?? null,
      own,
      seen,
      ownerId: place.ownerId,
    });
  }
  // přejezdy map všech cest jedním dotazem (travel.md – Pravidla 1); odříznutý rod mapu světa
  // nemá – typické mapy bez dotazu
  const crossings = homePlace.isolated
    ? null
    : await crossingsOfRoutes(
        deps,
        found.map((f) => ({ from: homePlace.cell, to: f.cell, targetVillageId: f.id })),
      );
  const out: Candidate[] = [];
  const skeleton =
    deps.worldSeed === undefined || homePlace.isolated ? null : createSkeletonCache(deps.worldSeed);
  // vybavení vsí ve válce – jen vlastník přehledu, ne správce (`withFetch`)
  const myHouse =
    withFetch && deps.fetch && !steward ? await deps.houses.activeOf(input.playerId) : null;
  for (const [i, { id, record, cell, houseName, own, seen, ownerId }] of found.entries()) {
    const cells = cellDistance(homePlace.cell, cell);
    const route = crossings?.[i];
    const stages = marketTargetStages(home.state, {
      cells,
      ...(route ? { crossings: route } : {}),
    });
    const river =
      skeleton && cells > 0
        ? riverBetween(skeleton.worldSeed, homePlace.cell, cell, cells, skeleton)
        : null;
    const equipment =
      myHouse && !own && deps.fetch
        ? await fetchGoodsOf(deps.fetch, deps, myHouse.id, ownerId, record)
        : null;
    out.push({
      cell,
      ...(route && route.length > 0 ? { crossings: route } : {}),
      village: {
        villageId: id,
        name: record.name,
        houseName,
        own,
        cells,
        stages,
        // výprava by vyrazila zítra – v zimě sněhem (travel.md – Pravidla 1, sníh)
        travelDays: travelLegDays({ stages }, (home.state.lastDay + 1) * 1000),
        blocked: blockedReason(record, cells),
        news: newsOf(home, id),
        seen,
        ...(river ? { river } : {}),
        ...(equipment ? { fetch: equipment } : {}),
      },
    });
  }
  if (steward) hideTraderNames(out, home.id);
  return out.sort(
    (a, b) =>
      a.village.cells - b.village.cells || a.village.name.localeCompare(b.village.name, 'cs'),
  );
}

/**
 * Zpráva na pivo pro cizího správce: obchodník, jehož domovskou ves správce nezná (jiná ves
 * držitele, nebo starší záznam bez `villageId`), je bez jména – panel říká „Sousední ves“.
 * Mění kopie zpráv v `candidates`, ne stav vsi.
 */
function hideTraderNames(candidates: Candidate[], homeId: string): void {
  const known = new Set([homeId, ...candidates.map((c) => c.village.villageId)]);
  for (const { village } of candidates) {
    const news = village.news;
    if (!news) continue;
    const traders = news.report.traders.map((t) =>
      t.name !== '' && (t.villageId === undefined || !known.has(t.villageId))
        ? { ...t, name: '' }
        : t,
    );
    village.news = { ...news, report: { ...news.report, traders } };
  }
}

/** Proč na trh do vsi nejede nikdo: zanikla (vymřela, opuštěná), je na cestě, nebo je na stejném políčku. */
function blockedReason(record: VillageRecord, cells: number): string | null {
  if (sleeps(record) || isVillageExtinct(record.state) || isVillageAbandoned(record.state)) {
    return MARKET_GONE;
  }
  if (isVillageTravelling(record.state)) return VILLAGE_TRAVELLING;
  if (cells < 1) return MARKET_UNKNOWN;
  return null;
}

/**
 * Přehled vsí, kam smí výprava z vsi `villageId` na trh (Rozhodnutí plánu 2, bod 7). `null` – ves
 * není hráče `playerId`; práva hlídá web.
 */
export async function marketOverview(
  deps: MarketDeps,
  input: { playerId: string; villageId: string; actorId?: string },
): Promise<MarketVillage[] | null> {
  return (await collect(deps, input, true))?.map((c) => c.village) ?? null;
}

/**
 * Pošle výpravu z vsi `villageId` na trh do vsi `targetVillageId`. Cíl musí být v přehledu a bez
 * `blocked` (vlastní domovská ves, zaniklá, na cestě, archivovaná a odříznutá tam nejsou). Ves
 * pozadu se napřed dopočte do `today` (markets.md – Pravidla 3), pak výprava vyrazí (`departMarket`)
 * a odchozí schránka se doručí. Volá se pod zámkem hráče.
 */
export async function sendMarketExpedition(
  deps: MarketDeps,
  input: {
    playerId: string;
    villageId: string;
    /** Jednající hráč; liší-li se od `playerId`, je to správce a ostatní vsi držitele nevidí. */
    actorId?: string;
    targetVillageId: string;
    order: MarketOrder;
    today: number;
  },
): Promise<{ ok: true; arriveDay: number; returnDay: number } | { ok: false; reason: string }> {
  const all = await collect(deps, input);
  const target = all?.find((c) => c.village.villageId === input.targetVillageId);
  if (!all || !target) return { ok: false, reason: MARKET_UNKNOWN };
  if (target.village.blocked !== null) return { ok: false, reason: target.village.blocked };
  const home = (await deps.villages.find(input.villageId))!;
  const settlement = (await deps.settlements.find(home.settlementId))!;
  const homeCell = settlementCell(settlement);
  // brody řek na mapách cesty – za povodně výprava u brodu počká (plán mostů, Úloha 18)
  const fords =
    deps.worldSeed === undefined || isIsolated(settlement)
      ? []
      : await routeFloodFords(deps, deps.worldSeed, homeCell, target.cell);
  // hlídky na cestě tam i zpět, jak stojí teď (patrols.md – Rozhodnutí plánu 7); odříznutý rod
  // mapu světa nemá
  const patrols = isIsolated(settlement)
    ? undefined
    : await routePatrolsOf(
        deps,
        { from: homeCell, to: target.cell, travellerVillageId: input.villageId },
        async (end) => {
          const village = end === 'from' ? home : await deps.villages.find(input.targetVillageId);
          return village ? villageGateOf(deps, village) : { x: 0, z: 0 };
        },
      );
  const market: MarketTarget = {
    villageId: input.targetVillageId,
    name: target.village.name,
    cells: target.village.cells,
    firstStep: stepToward(homeCell, target.cell),
    homeVillageId: input.villageId,
    homeName: home.name,
    // přejezdy map cesty z přehledu – dny výpravy z nich spočte jádro (`marketTargetStages`)
    ...(target.crossings ? { crossings: [...target.crossings] } : {}),
    ...(target.village.river ? { river: { ...target.village.river } } : {}),
    ...(fords.length > 0 ? { fords } : {}),
    ...(patrols ? { patrols } : {}),
  };
  let trip: { arriveDay: number; returnDay: number } | null = null;
  let sailed = false;
  const result = await updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    settlementLandscape(settlement, deps.landscapes),
    (state) => {
      const sent = departMarket(state, input.today, input.order, market);
      if (!sent.ok) return sent;
      trip = { arriveDay: sent.trip.arriveDay, returnDay: sent.trip.returnDay };
      sailed = (sent.state.trade?.expeditions.at(-1)?.boats?.length ?? 0) > 0;
      return { ok: true, state: sent.state };
    },
  );
  if (!result.ok) return result;
  await deliverVillageMailSafely(deps, input.villageId);
  // rod ví, kudy výprava šla (world-description.md – Odkud rod o světě ví)
  await recordTripReports(deps, (await deps.houses.activeOf(input.playerId))?.id, {
    from: homeCell,
    to: target.cell,
    day: input.today,
    river: sailed ? (target.village.river ?? null) : null,
  });
  return { ok: true, ...trip! };
}
