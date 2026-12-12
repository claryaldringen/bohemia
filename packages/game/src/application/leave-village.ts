import { obstaclesOf, type Landscape } from '../domain/landscape';
import { cloneState } from '../domain/village/core/clone';
import {
  plagueCarriedUntil,
  settlersBringPlague,
  villageHasPlague,
} from '../domain/village/disasters/plague-carriers';
import {
  DIRECTIONS,
  checkSonLeader,
  departVillage,
  departWithSon,
  departureBlock,
  generatedLineName,
  nameLineMan,
  setStewardOn,
  journeyArrived,
  manorPlotAt,
  migrationRouteTravel,
  placementVillageOf,
  settlersOf,
  suggestVillageName,
  travellingVillage,
  type Direction8,
  type MigrationPath,
  type MigrationTravel,
  type Position,
  type Settlers,
  type TileCell,
} from '../domain/village';
import { settlementLandscape } from './enter-game';
import { foundedVillageState, withFoundingKnowledge } from './found-village';
import { NOT_PLAYER_VILLAGE, findPlayerVillage } from './player-villages';
import type { LandscapeSource, SeedSource, Settlement, SettlementRepository } from './settlements';
import { updateLivingVillage, updateVillage } from './update-village';
import type { HouseRepository } from './houses';
import { leaveTargets, targetSettlement } from './new-village';
import { followPlayerLord } from './player-lord';
import { migrationRoute, recordMigrationLeg, type MigrationRoute } from './migration-leg';
import type { RouteMapDeps } from './nearby';
import type { TravelRepository } from './travel-legs';
import type { VillageRecord, VillageRepository } from './villages';

// Odchod do nové vsi (migration.md – fáze 3 a 4): domácnosti vybraných obydlí odejdou a založí
// ves na nové mapě vedle ve zvoleném směru (cesta k okraji mapy, pak první zemnice). Jedna ves, jedna
// mapa – na téže mapě druhá ves nevznikne. Stará ves zůstane. Cesta tempem výprav (travel.md –
// Pravidla 2, `migrationTravel`) a noha v registru cest (`recordMigrationLeg`).

export interface LeaveVillageDeps {
  settlements: SettlementRepository;
  villages: VillageRepository;
  seeds: SeedSource;
  /** Seed světa – krajina nové mapy se odvodí z jejího políčka. */
  worldSeed: number;
  /** Krajina uloženého sídla – bez ní se pokaždé vygeneruje znovu. */
  landscapes?: LandscapeSource;
  /** Rody – odejde-li hráčův muž, jeho ves se přepíše na novou (`followPlayerLord`). */
  houses?: Pick<HouseRepository, 'activeOf' | 'setLord'>;
  /** Registr cest – noha stěhování pro scénu (`recordMigrationLeg`); bez něj nic. */
  travel?: Pick<TravelRepository, 'record'>;
  /** Přejezdy map mezi starou mapou a novou vsí (`migrationRoute`); bez nich typické mapy. */
  caravans?: RouteMapDeps['caravans'];
}

/**
 * Kam lidé odejdou: na novou mapu ve směru (`map`). Jedna ves, jedna mapa (Martin 1. 11. 2026:
 * „Jedna ves, jedna mapa“) – na téže mapě novou ves založit nejde.
 */
export interface LeaveDestination {
  kind: 'map';
  direction: Direction8;
}

interface LeaveVillageBase {
  playerId: string;
  /** Ves, ze které lidé odcházejí. */
  villageId: string;
  /** Dnešní herní den hráče (index dne). */
  today: number;
  destination: LeaveDestination;
}

/**
 * Kdo odchází: domácnosti vybraných obydlí (`dwellingIds` – všichni jejich lidé), nebo syn
 * vojvody s poměrnou částí vsi (`sonId` – lord.md, Dělení vsi; server ověří `checkSonLeader`).
 */
export type LeaveVillageInput = LeaveVillageBase &
  (
    | { dwellingIds: number[]; sonId?: never; afterFuneral?: never }
    | { sonId: number; dwellingIds?: never; afterFuneral?: AfterFuneral }
  );

/**
 * Odchod mladšího syna po pohřbu (seniorate.md – Nástupnictví hráče, bod 4): `sonId` je mladší
 * bratr nynějšího vojvody (jeho otec už nežije), mateřská ves po odchodu dostane správce, syn bez
 * jména dostane `name` (panel jména), nebo – s `generateName` – vygenerované (`generatedLineName`);
 * `stewardOnTheWay` – správce nové vsi už na cestě (samotný odchod 30. den), jinak ves čeká na hráče.
 */
export interface AfterFuneral {
  name?: string;
  generateName?: boolean;
  stewardOnTheWay: boolean;
}

export type LeaveVillageResult =
  | {
      ok: true;
      /** Stará ves po odchodu. */
      from: VillageRecord;
      /** Nová ves – lidé na cestě na novou mapu. */
      to: VillageRecord;
      /** Sídlo nové vsi – nová mapa. */
      settlement: Settlement;
    }
  | { ok: false; reason: string };

/** Syn po pohřbu už ve vsi nežije (nebo nemá otce). */
const FUNERAL_SON_GONE = 'Syn už ve vsi není.';
/** Neznámý směr odchodu. */
const UNKNOWN_LEAVE_DIRECTION = 'Neznámý směr.';
/** Cíl odchodu jinde než na nové mapě (jedna ves, jedna mapa – migration.md). */
export const LEAVE_ONLY_TO_NEW_MAP = 'Odejít jde jen na novou mapu.';
export { FOREIGN_MAP_THERE, NO_DRY_MAP_THERE, NO_WORLD_CELL, OWN_MAP_THERE } from './new-village';

/**
 * Domácnosti obydlí `dwellingIds` – nebo syn vojvody `sonId` s poměrnou částí vsi (lord.md – Dělení
 * vsi; vojvodou nové vsi je on) – odejdou založit novou ves na nové mapě (jedna ves, jedna mapa –
 * jiný cíl než `map` server odmítne): sídelní sídlo dostane polohu (0, 0), vedle ve směru vznikne
 * nové sídlo s novou krajinou (prázdné vlastní sídlo na tom políčku se použije znovu) a lidé jsou
 * na cestě od dvorce ke kraji mapy tempem výprav (`migrationTravel`) – noha jde do registru cest.
 * Uhne-li se ves z řeky (`targetSettlement`), jdou lidé k ní: směr prvního kroku a mapy mezi
 * (`migrationRoute`).
 * Stará ves zůstane – i opuštěná, když odešli všichni.
 */
export async function leaveVillage(
  deps: LeaveVillageDeps,
  input: LeaveVillageInput,
): Promise<LeaveVillageResult> {
  const found = await findPlayerVillage(deps, input);
  if (!found) return { ok: false, reason: NOT_PLAYER_VILLAGE };
  const landscape = settlementLandscape(found.settlement, deps.landscapes);
  const { destination } = input;
  // jedna ves, jedna mapa – odejít jde jen na novou mapu (vstup z klienta může nést cokoli)
  if ((destination as { kind?: unknown }).kind !== 'map') {
    return { ok: false, reason: LEAVE_ONLY_TO_NEW_MAP };
  }
  if (!DIRECTIONS.includes(destination.direction)) {
    return { ok: false, reason: UNKNOWN_LEAVE_DIRECTION };
  }
  const target = await targetSettlement(
    deps,
    found.settlement,
    input.playerId,
    destination.direction,
  );
  if (!target.ok) return target;
  const route = await migrationRoute(deps, target.route);
  const sonVillageName = sonVillage(deps, input);
  const departed = await depart(deps, input, landscape, route, sonVillageName);
  if (!departed.ok) return departed;
  const seed = deps.seeds.nextSeed();
  // akce hráče jdou pod zámkem hráče (web i worker) a `targetSettlement` ověřil, že sídlo ves nemá
  const to = await deps.villages.create(
    target.settlement.id,
    sonVillageName ?? suggestVillageName(seed),
    await withFoundingKnowledge(
      deps,
      target.settlement.id,
      travellingVillage(
        departed.settlers,
        seed,
        departed.day,
        {
          direction: route.direction,
          departedDay: departed.day,
          arrivalDay: departed.day + departed.travel.days,
          ...(departed.plague ? { plagueUntil: plagueCarriedUntil(undefined, departed.day) } : {}),
        },
        input.afterFuneral?.stewardOnTheWay ?? false,
        input.villageId,
      ),
      departed.day,
    ),
  );
  if (!to) throw new Error(`Na nové mapě ${target.settlement.id} už ves stojí.`);
  await recordMigrationLeg(deps, {
    homeVillageId: input.villageId,
    homeSettlementId: found.settlement.id,
    toVillageId: to.id,
    route,
    departedDay: departed.day,
    milli: departed.travel.milli,
    settlers: departed.settlers,
  });
  if (deps.houses) {
    await followPlayerLord(
      { houses: deps.houses },
      {
        playerId: input.playerId,
        fromVillageId: input.villageId,
        toVillageId: to.id,
        personIds: departed.settlers.people.map((p) => p.id),
      },
    );
  }
  return { ok: true, from: departed.from, to, settlement: target.settlement };
}

/** Kam a kudy by lidé šli při odchodu tím směrem (`leaveRoutes`), nebo proč tam odejít nejde. */
export type LeaveRoute = { ok: true; route: MigrationRoute } | { ok: false; reason: string };

/**
 * Náhled odchodu do všech směrů bez zápisu (okno odchodu ve webu): cíl jako odchod
 * (`leaveTargets` – týž výběr jako `targetSettlement`, ves se může uhnout z řeky jinam než na
 * souseda ve směru) a trasa k němu (`migrationRoute`). Dny z ní spočte `migrationRouteTravel` –
 * tytéž, jaké pak cesta trvá.
 */
export async function leaveRoutes(
  deps: Pick<LeaveVillageDeps, 'settlements' | 'villages' | 'worldSeed' | 'caravans'>,
  from: Settlement,
  playerId: string,
): Promise<Record<Direction8, LeaveRoute>> {
  const targets = await leaveTargets(deps, from, playerId);
  const routes = {} as Record<Direction8, LeaveRoute>;
  for (const direction of DIRECTIONS) {
    const target = targets[direction];
    routes[direction] = target.ok
      ? { ok: true, route: await migrationRoute(deps, target.route) }
      : { ok: false, reason: target.reason };
  }
  return routes;
}

/** Jméno nové vsi syna vojvody (ze seedu) – odchod domácností ho vybírá až po odchodu. */
function sonVillage(deps: LeaveVillageDeps, input: LeaveVillageInput): string | undefined {
  return input.sonId === undefined ? undefined : suggestVillageName(deps.seeds.nextSeed());
}

/**
 * Odchod ze staré vsi (dopočítané do dneška): domácnosti odejdou (`departVillage`), nebo syn
 * vojvody s poměrnou částí vsi (`departWithSon` – do kroniky jméno nové vsi `villageName`),
 * stará ves se uloží. Vrátí ji, osadníky, den odchodu a čas cesty na mapu nové vsi trasou `path`
 * (`migrationRouteTravel` – od dvorce ke kraji mapy směrem prvního kroku tempem výprav, mapy mezi).
 */
async function depart(
  deps: LeaveVillageDeps,
  input: LeaveVillageInput,
  landscape: Landscape,
  path: MigrationPath,
  villageName?: string,
): Promise<
  | {
      ok: true;
      from: VillageRecord;
      settlers: Settlers;
      day: number;
      travel: MigrationTravel;
      plague: boolean;
    }
  | { ok: false; reason: string }
> {
  const captured: {
    outcome: { settlers: Settlers; day: number; travel: MigrationTravel; plague: boolean } | null;
  } = {
    outcome: null,
  };
  const result = await updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    landscape,
    (state) => {
      const day = state.lastDay;
      const { sonId, afterFuneral } = input;
      let current = state;
      let fatherId: number | undefined;
      if (sonId !== undefined && afterFuneral) {
        const son = state.people.find((p) => p.id === sonId);
        if (!son || son.fatherId === undefined) return { ok: false, reason: FUNERAL_SON_GONE };
        fatherId = son.fatherId;
        if (son.name === undefined) {
          const name = afterFuneral.generateName
            ? generatedLineName(state, day, sonId)
            : (afterFuneral.name ?? '');
          const named = nameLineMan(state, sonId, name, day);
          if (!named.ok) return named;
          current = named.state;
        }
      }
      const block =
        sonId === undefined
          ? departureBlock(current, input.dwellingIds, day)
          : checkSonLeader(current, sonId, day, undefined, fatherId).reason;
      if (block) return { ok: false, reason: block };
      const { direction } = path;
      const travel = migrationRouteTravel(state, landscape, path, day);
      const departed =
        sonId === undefined
          ? departVillage(state, day, input.dwellingIds, direction)
          : departWithSon(current, day, sonId, {
              direction,
              ...(villageName === undefined ? {} : { villageName }),
              ...(fatherId === undefined ? {} : { fatherId }),
            });
      // z vsi s morem ho osadníci nesou (disasters.md – Mor; plán nákaz – Úloha 11)
      const plague = villageHasPlague(state);
      captured.outcome = { settlers: departed.settlers, day, travel, plague };
      if (!afterFuneral) return { ok: true, state: departed.state };
      // mateřská ves dál s nástupcem jako NPC vojvodou a správcem (seniorate.md, bod 4)
      const mother = cloneState(departed.state);
      setStewardOn(mother, day, true);
      return { ok: true, state: mother };
    },
  );
  if (!result.ok) return result;
  const { outcome } = captured;
  if (outcome === null) throw new Error('Odchod se nezapsal.');
  const { settlers, day, travel, plague } = outcome;
  return { ok: true, from: result.village, settlers, day, travel, plague };
}

export interface SettleJourneyInput {
  playerId: string;
  /** Ves lidí na cestě (záznam na nové mapě). */
  villageId: string;
  today: number;
  /** Bod první zemnice nové vsi – políčko domu dvorce. */
  dwelling: Position;
  /** Dvůr dvorce; bez něj první volná strana. */
  yard?: TileCell;
}

/** Ves není na cestě – nemá co zakládat. */
const NOT_TRAVELLING = 'Tahle ves už stojí.';
/** Lidé ještě nedorazili. */
export const NOT_ARRIVED = 'Lidé ještě nedorazili – zemnici umístí, až přijdou.';

/**
 * Lidé na cestě dorazili na novou mapu a hráč umístí první zemnici (migration.md – fáze 4): ves
 * se založí z osadníků (lidé, jídlo, stáda) jako při založení – bydlí na staveništi, dokud ji
 * nepostaví. Server místo ověří znovu. Před příjezdem odmítne.
 */
export async function settleJourney(
  deps: LeaveVillageDeps,
  input: SettleJourneyInput,
): Promise<{ ok: true; village: VillageRecord } | { ok: false; reason: string }> {
  const found = await findPlayerVillage(deps, input);
  if (!found) return { ok: false, reason: NOT_PLAYER_VILLAGE };
  const landscape = settlementLandscape(found.settlement, deps.landscapes);
  return updateVillage(deps.villages, input.villageId, input.today, landscape, (state) => {
    if (!state.journey) return { ok: false, reason: NOT_TRAVELLING };
    if (!journeyArrived(state, input.today)) return { ok: false, reason: NOT_ARRIVED };
    const village = placementVillageOf(state, state.lastDay);
    const manor = manorPlotAt(
      landscape,
      village,
      input.dwelling,
      obstaclesOf(landscape),
      input.yard ? { yard: input.yard } : {},
    );
    if (!manor) return { ok: false, reason: 'Sem dvorec nepatří.' };
    const founded = foundedVillageState(
      state.seed,
      {
        landscape,
        today: input.today,
        dwelling: input.dwelling,
        ...(input.yard ? { yard: input.yard } : {}),
        settlers: settlersOf(state),
      },
      undefined,
      state.weatherSeed ?? null,
      // seed nákaz nové mapy (plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 2) – ves na cestě
      // ho má z načtení svého záznamu na nové mapě
      state.contagion ?? null,
    );
    if (!founded.ok) return founded;
    // osadníci s morem nakazí novou ves (plán nákaz – Úloha 11)
    founded.state.chronicle.push(
      ...settlersBringPlague(founded.state, founded.state.lastDay, state.journey),
    );
    // kronika cesty zůstane před založením, zastávky kupců nové mapy přejdou jako při příjezdu se
    // správcem (markets.md – Rozhodnutí plánu 4, bod 5)
    return {
      ok: true,
      state: {
        ...founded.state,
        chronicle: [...state.chronicle, ...founded.state.chronicle],
        ...(state.origin === undefined ? {} : { origin: state.origin }),
        ...(state.foundedFrom === undefined ? {} : { foundedFrom: state.foundedFrom }),
        ...(state.merchantStops === undefined ? {} : { merchantStops: state.merchantStops }),
      },
    };
  });
}
