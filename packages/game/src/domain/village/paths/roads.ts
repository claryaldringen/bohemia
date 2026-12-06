// Pevné cesty (docs/design/roads.md – Dvě vrstvy cest, Stromy u pevných cest). Simulace vsi
// sčítá práci dne po místech a jednou za rok (1. 11.) spočítá kontrolu cest (provoz tras,
// převzetí vozy, stromy; síť pěšin se nepočítá). Cesta vzniká jen se stavbou (`site-roads.ts` –
// building-paths.md, Pravidlo 1), z chůze ne (Pravidlo 2); měsíční kontrola (`roadsMonth`) sečte
// stav cest z držení a ukončí zarostlé kusy a kusy pod stavbou (Pravidlo 3). U cesty se při vzniku
// určí místa na stromy; na volném místě se strom uchytí náhodou ze seedu vsi a roku, roste z keře
// a stojí, dokud neodumře. Vše je deterministické (jen přesná aritmetika – soubor hlídá ESLint jako
// síť pěšin).

import { dateOfDayIndex } from '../../calendar';
import { type Landscape, type ObstacleLayer } from '../../landscape';
import { obstacleChangesAt, type ObstacleChanges } from '../core/obstacles';
import { roadAppleStage, roadTreeLook } from '../roads/road-trees';
import { CART_ROADS, FENCE_CLEARANCE, ROAD_LAND, ROADS } from '../rules';
import {
  type ChronicleEvent,
  type Construction,
  type LaborDay,
  type LaborTarget,
  type Road,
  type RoadPoint,
  type StoredRoute,
  type TileCell,
  type Trail,
  type VillageRoads,
  type VillageRoutes,
  type Cemetery,
  type VillageState,
} from '../types';
import {
  CANDIDATE_STEP_M,
  ON_ROAD_M,
  SAMPLE_M,
  axisDistance,
  dm,
  resample,
  roadGroundOf,
} from './roads-geometry';
import {
  annualTerrain,
  type BuildingArea,
  emptyRoads,
  fieldTraffic,
  formWearRuns,
  mergeRoadChains,
  roadTraffic,
  splitRoadWork,
  splitTrailPieces,
  wearRoadDue,
} from './roads-form';
import { annualCartNetwork, markCartRoads, takeOverCartRoads } from './roads-carts';
import { abandonBlockedStretches, cutDeadRoads, type OvergrownNote } from './roads-overgrow';
import { accessDue, accessRoads, gateGuardOf, type GateGuard } from './roads-access';
import { fixedRoadIds, nearEntrance } from './road-condition';
import { updateJunctions } from './junctions';
import {
  type RingBuilding,
  anchorTermini,
  markRoadEnds,
  ringBuildingPoints,
  tidyDue,
  tidyRoads,
} from './roads-tidy';
import { SpotContext, plantingBlocker, rootTrees } from './roads-trees';
import { type RoadAnchors, roadAnchors } from './road-anchors';
import { noteFormedRoads, overgrownRoadNote } from './road-chronicle';
import { roadEndsNetwork, type RoadEndsNetwork } from './road-ends';
import { type RouteCode, routeLine } from './routes';
import { pathCellM, trailTerrain } from './terrain';
import { type FenceOutline } from './entrances';
import { fenceClearance, villageFences } from './fences';
import { inBuilding } from './network-grid';
import { villageBuildings } from './network-search';
import { type PathVillage } from './network-types';
import { villageEntrances } from './building-entrances';
import { fenceLayoutKey, pathVillageOf, settleVillageRoads, villageBlockedAt } from './village';
import { type TrafficField, settleWear, trafficField, wearMap } from './wear';
import { villageCemeteries } from '../buildings/cemetery';
import { visitKey } from '../buildings/abandonment';

function isRoadYearDay(day: number): boolean {
  const date = dateOfDayIndex(day);
  return date.month === ROADS.yearDay.month && date.day === ROADS.yearDay.day;
}

/**
 * Krok dne pro pevné cesty (mutuje stav – volá simulace na konci dne): 1. 11. roční kontrola
 * (`updateRoads`) a nový rok cest, pak práce dne do ročního součtu. Bez krajiny (kalibrace, testy)
 * nic – pevné cesty se počítají jen s krajinou sídla. Vsi bez pevných cest (starší) začnou sčítat.
 * Vrátí provoz ke stavbám z tras za uplynulý rok (cesty za den – opuštěné stavby, abandonment.md)
 * v den roční kontroly; starší ves bez roku dat a jiné dny (a bez krajiny) null.
 */
export function roadsDay(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
): ReadonlyMap<string, number> | null {
  if (!landscape) return null;
  const roads = (state.roads ??= emptyRoads(day));
  // vyšlapanost se nesčítá (building-paths.md – Pravidlo 2) – nová ves ji nemá, den sčtu cest
  // (`settleVillageRoads`) drží `settledDay` od prvního dne; starší ves ji má do převodu
  // `building-paths` při načtení (ten ji smaže – dopočet s načítáním = dopočet vcelku)
  if (!roads.wear) roads.settledDay ??= day;
  let visits: ReadonlyMap<string, number> | null = null;
  if (isRoadYearDay(day) && roads.labor.from < day) {
    const changes = obstacleChangesAt(state, day);
    // provoz ke stavbám z tras (chátrání staveb) – napřed, roční kontrola nuluje půlku součtů
    visits = yearVisits(state, roads, day);
    state.chronicle.push(...updateRoads(state, day, landscape, obstacles, { changes }));
    roads.labor = { from: day, days: 0, shares: [] };
  }
  addRoadLabor(roads, state.labor, day);
  return visits;
}

/** Rok dat, bez kterého se o chátrání staveb nerozhoduje (návrh Clauda – Úloha 6). */
const VISITS_YEAR_DAYS = 360;

/**
 * Pohřbívalo se do hřbitova za poslední rok? Pohřeb jde jen na jeden hřbitov (`bury`), takže
 * návštěvu za pohřby dostane jen ten, kde je mohyla s dnem pohřbu v posledním roce (návrh Clauda).
 */
export function buriedWithinYear(cemetery: Cemetery, day: number): boolean {
  return (cemetery.mounds ?? []).some((m) => day - m.day <= 365);
}

/**
 * Provoz ke stavbám za rok z `roads.visits` (cesty za den po klíči stavby); nuluje součty. Ves
 * s méně než rokem dat (starší ves po převodu) vrátí null a součty sčítá dál – stavby nezačnou
 * chátrat naslepo. Hřbitov, kam se za poslední rok pohřbívalo, se navštívil (pohřeb je cesta ke hřbitovu).
 */
function yearVisits(
  state: VillageState,
  roads: VillageRoads,
  day: number,
): ReadonlyMap<string, number> | null {
  const visits = (roads.visits ??= { from: roads.labor.from, byKey: [] });
  if (visits.from > roads.labor.from && day - visits.from < VISITS_YEAR_DAYS) return null;
  const days = Math.max(1, day - visits.from);
  const map = new Map<string, number>();
  for (const [key, sum] of visits.byKey) map.set(key, sum / days / 100);
  for (const c of villageCemeteries(state)) {
    if (!buriedWithinYear(c, day)) continue;
    const key = visitKey('cemetery', c.id);
    map.set(key, Math.max(map.get(key) ?? 0, 0.01));
  }
  roads.visits = { from: day, byKey: [] };
  return map;
}

/** Čáry tras (nejsilnější napřed) a kotvy pro měsíční vznik cest. */
export interface MonthRoutes {
  lines: RoadPoint[][];
  anchors: RoadAnchors;
}

interface MonthRoutesEntry {
  check: string;
  value: MonthRoutes;
  fences: string;
  lines: Map<string, RoadPoint[]>;
}

/**
 * Čáry a kotvy posledních sad tras po krajinách (kotvy čtou vodu krajiny – `roadAnchors`) podle
 * `routes.key`. `lines` – čára každé trasy podle její geometrie (`routeLineKey`) při plotech
 * `fences` (klíč rozložení plotů).
 */
const MONTH_ROUTES = new WeakMap<Landscape, Map<string, MonthRoutesEntry>>();
const MONTH_ROUTES_KEPT = 8;

/**
 * Celý obsah seznamu tras, ze kterého se čáry a kotvy skládají (`monthRoutes`): pořadí, odkud a kam,
 * účel, cesty za den (pořadí čar) a buňky. Součty nestačí – převážení přesouvá cesty mezi trasami
 * beze změny součtu (otevřená obilná jáma: 30 cest z jedné jámy na druhou) a stará hodnota by pak
 * závisela na tom, co se v paměti spočítalo dřív (dopočet po kouscích, jiná ves v téže krajině).
 */
function monthRoutesCheck(list: readonly StoredRoute[], fenceKey: string): string {
  let text = fenceKey;
  for (const r of list) {
    text += `;${r.from}>${r.to}/${r.purpose}/${r.trips}/${r.start[0]},${r.start[1]}/${r.steps}`;
  }
  return text;
}

/**
 * Čáry tras a kotvy (`roadAnchors`) – jednou pro sadu tras (`routes.key`, jako `trafficField`);
 * z paměti jen pro tentýž seznam tras a ploty (`monthRoutesCheck`) – výsledek nezávisí na tom, kdy
 * a po čem se spočte.
 */
export function monthRoutes(
  routes: VillageRoutes,
  landscape: Landscape,
  cellM: number,
  fences: FenceSource,
): MonthRoutes {
  let memo = MONTH_ROUTES.get(landscape);
  if (!memo) {
    memo = new Map();
    MONTH_ROUTES.set(landscape, memo);
  }
  const key = `${routes.key}|${cellM}`;
  // ploty se mění s rozložením, tedy s `routes.key` – klíč plotů jistí, že čáry nezávisí na tom,
  // kdy se spočítají (stavba dokončená před přepočtem tras)
  const fenceKey = fences.key();
  const check = monthRoutesCheck(routes.list, fenceKey);
  const cached = memo.get(key);
  if (cached && cached.check === check) return cached.value;
  // čára trasy čte jen její buňky, buňku mřížky a ploty – převážení (jiné cesty za den, jiné
  // pořadí) čáry nemění, takže se berou z minula (jen zrychlení)
  const known = cached && cached.fences === fenceKey ? cached.lines : null;
  const kept = new Map<string, RoadPoint[]>();
  let fenced: readonly FenceOutline[] | null = null;
  // nejsilnější trasy napřed (stálé pořadí – stejné trasy, stejné cesty); osa drží odstup od
  // plotů (paths.md – Odstup od plotu) – ploty jsou v rozložení, tedy v `routes.key`
  const lines = routes.list
    .map((route, k) => ({ route, k }))
    .sort((a, b) => b.route.trips - a.route.trips || a.k - b.k)
    .map(({ route }) => {
      const lineKey = routeLineKey(route);
      let line = kept.get(lineKey) ?? known?.get(lineKey);
      if (!line) line = routeLine(route, cellM, (fenced ??= fences.outlines()));
      kept.set(lineKey, line);
      return line;
    });
  const value = { lines, anchors: roadAnchors(routes.list, landscape) };
  memo.delete(key);
  memo.set(key, { check, value, fences: fenceKey, lines: kept });
  if (memo.size > MONTH_ROUTES_KEPT) memo.delete(memo.keys().next().value!);
  return value;
}

/** Klíč geometrie trasy pro paměť čar (`monthRoutes`): první buňka a kroky. */
function routeLineKey(route: RouteCode): string {
  return `${route.start[0]},${route.start[1]}:${route.steps}`;
}

/** Ploty vsi pro osy tras: klíč rozložení plotů a jejich obrysy – obojí líně. */
export interface FenceSource {
  key: () => string;
  outlines: () => readonly FenceOutline[];
}

/**
 * Ploty vsi (hřbitovy, ohrady, pozemky – `villageFences`) pro osy tras – líně a jednou. Nezávisí
 * na dni (jen na rozložení), takže je jedno, kdo čáry tras spočte první.
 */
function fencesOf(state: VillageState, village: () => PathVillage): FenceSource {
  let key: string | null = null;
  let out: readonly FenceOutline[] | null = null;
  return {
    key: () => (key ??= fenceLayoutKey(state)),
    outlines: () => (out ??= villageFences(village(), true).map((f) => f.outline)),
  };
}

/** Ves pro pěšiny (`pathVillageOf`) líně a jednou. */
function villageOnce(state: VillageState, day: number, landscape: Landscape): () => PathVillage {
  let village: PathVillage | null = null;
  return () => (village ??= pathVillageOf(state, day, landscape));
}

/**
 * Rozložení vsi pro měsíční kontrolu a úklid (paths.md – Síť – kotvy, pahýly a úklid): ploty pro
 * osy tras, stavby pro copánek přes křižovatku, vchody a stavby s ploty pro ohyb ramene – všechno
 * z jedné vsi pro pěšiny (`villageOnce`, dřív zvlášť pro každé – až čtyřikrát za měsíc). Zánik,
 * vznik a úklid cest mění jen cesty, jejich stavby a zemské stezky, ne stavby, pozemky ani ploty –
 * je tedy jedno, kdy se ves spočte, a výsledek je týž.
 */
interface MonthLayout {
  fences: FenceSource;
  buildings: () => readonly RingBuilding[];
  entrances: () => readonly RoadPoint[];
}

function monthLayoutOf(state: VillageState, landscape: Landscape, day: number): MonthLayout {
  const village = villageOnce(state, day, landscape);
  const fences = fencesOf(state, village);
  return {
    fences,
    buildings: ringBuildingsOf(village),
    entrances: entrancesOf(state, landscape, fences),
  };
}

/**
 * Měsíční kontrola pevných cest 1. dne v měsíci (building-paths.md – Pravidla 2 a 3; mutuje stav –
 * volá simulace na začátku dne): návštěvy a stav cest do dneška (`settleVillageRoads`), zarostlé
 * kusy pryč a falešná rozcestí spojená (`cutDeadRoads`, `mergeRoadChains`), kusy pod hotovou stavbou
 * opuštěné (`abandonBlockedStretches`) a křižovatky (`refreshJunctions`), když se síť od minulé
 * kontroly změnila (`VillageRoads.tidyKey`). Z chůze cesty nevznikají a síť se neuklízí (dřív
 * vyšlapanost, vznik cest z ní a měsíční úklid – do 5. 12. 2026). Jiné dny nic.
 */
export function roadsMonth(state: VillageState, day: number, landscape: Landscape): void {
  const steps = roadsMonthSteps(state, day, landscape);
  for (;;) {
    if (steps.next().done) return;
  }
}

/**
 * `roadsMonth` po krocích: zastaví se mezi sčtem, zánikem cest a křižovatkami, aby volající mohl
 * dát přestávku (server – dlouhý dopočet neblokuje ostatní požadavky). Výsledek je týž.
 */
export function* roadsMonthSteps(
  state: VillageState,
  day: number,
  landscape: Landscape,
): Generator<void, void, void> {
  if (dateOfDayIndex(day).day !== 1) return;
  const clock = ROADS_MONTH_TIMING.clock;
  if (!clock) {
    yield* roadsCheckSteps(state, day, landscape);
    return;
  }
  const t0 = clock();
  yield* roadsCheckSteps(state, day, landscape);
  ROADS_MONTH_TIMING.ms += clock() - t0;
  ROADS_MONTH_TIMING.runs++;
}

/** Měsíční kontrola cest (`roadsMonthSteps`) bez ohledu na datum. */
function* roadsCheckSteps(
  state: VillageState,
  day: number,
  landscape: Landscape,
): Generator<void, void, void> {
  // návštěvy a stav cest z držení (building-paths.md – Pravidlo 3)
  settleVillageRoads(state, day, landscape);
  yield;
  const roads = state.roads;
  if (!roads || roads.roads.length === 0) return;
  cutRoads(state, roads, day, landscape);
  yield;
  // křižovatky jen po změně sítě – cestu mění i hráč (vylepšení), zemská stezka a vozy
  const key = networkKey(roads);
  if (roads.tidyKey === key) return;
  refreshJunctions(state, day, landscape);
  roads.tidyKey = networkKey(roads);
}

/**
 * Zánik kusů cest (mutuje): kusy na nule pryč (kronika – D67) a po nich spojení falešných rozcestí
 * (odbočka zarostla), kus pod hotovou stavbou opuštěný (paths.md – Stavba přes cestu).
 */
function cutRoads(
  state: VillageState,
  roads: VillageRoads,
  day: number,
  landscape: Landscape,
): void {
  // konce zarůstající či opuštěné cesty pro kroniku (D67) – síť konců jen, když je třeba
  let net: RoadEndsNetwork | null = null;
  const noteOf = (roadId: number): OvergrownNote =>
    overgrownRoadNote(state, (net ??= roadEndsNetwork(state, landscape)), roadId);
  const gone = cutDeadRoads(roads, state.constructions, state.trails, day, noteOf);
  state.chronicle.push(...gone);
  // odbočka zarostla – falešné rozcestí se spojí
  if (gone.length > 0) {
    mergeRoadChains(roads, state.constructions, state.trails);
    // slučování může pole úseků nahradit – síť konců pro opuštěné kusy znovu
    net = null;
  }
  if (roads.roads.some((r) => !r.abandoned)) {
    const blocked = villageBlockedAt(state, day, landscape);
    if (blocked) abandonBlockedStretches(roads, state.constructions, state.trails, blocked, noteOf);
  }
}

/**
 * Měření (`road-report.ts`): hodiny volajícího a součet času měsíčních kontrol (`roadsMonth`).
 * Ve hře hodiny chybí a nic se neměří – výsledek na nich nezávisí.
 */
export const ROADS_MONTH_TIMING: { clock: (() => number) | null; ms: number; runs: number } = {
  clock: null,
  ms: 0,
  runs: 0,
};

/**
 * Průchod jednorázové přestavby sítě (`rebuildRoadsPass`; paths.md – Jednorázová přestavba sítě):
 * měsíční kontrola, jak běžela do 5. 12. 2026 – vyšlapanost, vznik cest z ní a měsíční úklid.
 * Simulace ji nevolá (`roadsMonthSteps`); zmizí s úklidem mrtvého kódu (plán cest ke stavbám –
 * Úloha 7).
 */
function roadsMonthRun(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  rebuild: RebuildHints,
): void {
  const steps = roadsMonthRunSteps(state, day, landscape, obstacles, rebuild);
  for (;;) {
    if (steps.next().done) return;
  }
}

function* roadsMonthRunSteps(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  rebuild: RebuildHints,
): Generator<void, void, void> {
  // od tohoto zápisu kroniky dostanou vzniklé cesty konce a roky chůze (`noteFormedRoads`);
  // cesty z vyšlapanosti zvlášť – roky chůze nejvýš doba vyšlapání při 2 cestách denně (D93)
  const chronicleFrom = state.chronicle.length;
  const trodden = new Set<number>();
  // návštěvy a stav cest z držení (building-paths.md – Pravidlo 3), pak vyšlapanost
  settleVillageRoads(state, day, landscape);
  settleRebuildWear(state, day, landscape);
  yield;
  const roads = state.roads;
  // zánik: kusy na nule pryč, kus pod hotovou stavbou opuštěný – napřed, aby souběžnost se starou
  // cestou zmizela dřív, než z vyšlapané objížďky vznikne cesta (paths.md – Stavba přes cestu)
  if (roads && roads.roads.length > 0) cutRoads(state, roads, day, landscape);
  yield;
  const routes = state.routes;
  if (!state.roads || !routes || routes.list.length === 0) return;
  const cellM = pathCellM(landscape);
  const layout = monthLayoutOf(state, landscape, day);
  const { lines, anchors } = monthRoutes(routes, landscape, cellM, layout.fences);
  yield;
  const { buildings, entrances } = layout;
  // kontext míst na stromy a provozní pole jen, když se cesty opravdu mění
  let base: Omit<SpotContext, 'split'> | null = null;
  const baseOf = (): Omit<SpotContext, 'split'> =>
    (base ??= {
      terrain: trailTerrain(landscape, obstacles),
      blocked: plantingBlocker(state, landscape),
      layer: obstacles,
      changes: obstacleChangesAt(state, day),
      seed: state.seed,
      buildings,
      entrances,
    });
  let field: TrafficField | null = null;
  const fieldOf = (): TrafficField => (field ??= trafficField(routes, cellM));
  const worn = state.roads.wear;
  if (worn) {
    const wear = wearMap(worn);
    // kusy, jejichž cestu úklid smazal, ves nezkouší, dokud jsou vyšlapané (paths.md – Vyšlapanost
    // a vznik cesty, Smazané kusy); kus, který už vyšlapaný není, zapomene
    const lost = new Set(state.roads.lostRuns ?? []);
    const remembered = new Set<string>();
    // plocha staveb jako u kusů pod stavbou výš: osa přes ni nevznikne a napojení ji obejde –
    // jinak by se cesta příští měsíc opustila a hned vznikla znovu (D93 – Vlkov, rozcestí u sadu)
    const building = lazyBuildingArea(state, day, landscape);
    const due = wearRoadDue(
      state.roads,
      lines,
      wear,
      anchors,
      lost,
      lost.size > 0 ? remembered : undefined,
      building,
    );
    if (due) {
      const formed = yield* formRoadsKept(
        state,
        state.roads,
        { lines, anchors, wear, day, base: baseOf(), lost, remembered, building },
        fieldOf,
      );
      // úklid může novou cestu spojit se starší – do kroniky jen cesty, jejichž id zůstalo
      const kept = new Set(state.roads.roads.map((r) => r.id));
      for (const road of formed) {
        if (!kept.has(road.id)) continue;
        state.chronicle.push({ day, kind: 'road-formed', roadId: road.id });
        trodden.add(road.id);
      }
    }
    rememberLostRuns(state.roads, remembered);
  } else {
    delete state.roads.lostRuns;
  }
  yield;
  const walk = (): ((x: number, z: number) => boolean) | null =>
    villageBlockedAt(state, day, landscape);
  tidyMonth(
    state,
    routes,
    {
      lines,
      anchors,
      day,
      cellM,
      walk,
      buildings,
      entrances,
      fences: layout.fences.outlines,
      landscape,
      rebuild,
    },
    baseOf,
    fieldOf,
  );
  // konce cesty hráče až po úklidu a křižovatkách měsíce – jako je hráč uvidí v panelu cesty
  noteFormedRoads(state, landscape, chronicleFrom, day, trodden);
}

/**
 * Vyšlapanost do začátku dne `day` pro přestavbu sítě (paths.md – Vyšlapanost a vznik cesty;
 * mutuje): interval od posledního sčtu s provozním polem uložených tras, po `settleVillageRoads`.
 * Bez vyšlapanosti nic. Simulace vyšlapanost nesčítá (building-paths.md – Pravidlo 2).
 */
function settleRebuildWear(state: VillageState, day: number, landscape: Landscape): void {
  const wear = state.roads?.wear;
  if (!wear || wear.day >= day) return;
  const field = trafficField(state.routes ?? { key: '', list: [] }, pathCellM(landscape));
  settleWear(wear, field, wear.day, day);
}

/**
 * Jednorázový úklid sítě při převodu starší vsi (`withRoadsV2`, mutuje): souběžné cesty, copánky,
 * díry, spojení, pahýly, cesty k vchodům a křižovatky jako měsíční úklid, jen hned a bez ohledu na
 * `tidyKey`. Bez tras (nebo bez kotev) se uklidí jen sama síť – souběžné cesty, díry a spojení.
 */
export function tidyRoadsNow(
  state: VillageState,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
): void {
  const roads = state.roads;
  if (!roads || roads.roads.length === 0) return;
  const day = state.lastDay;
  const layout = monthLayoutOf(state, landscape, day);
  const { buildings, entrances } = layout;
  const baseOf = (): Omit<SpotContext, 'split'> => ({
    terrain: trailTerrain(landscape, obstacles),
    blocked: plantingBlocker(state, landscape),
    layer: obstacles,
    changes: obstacleChangesAt(state, day),
    seed: state.seed,
    buildings,
    entrances,
  });
  const routes = state.routes;
  delete roads.tidyKey;
  if (routes && routes.list.length > 0) {
    const cellM = pathCellM(landscape);
    const { lines, anchors } = monthRoutes(routes, landscape, cellM, layout.fences);
    const fieldOf = (): TrafficField => trafficField(routes, cellM);
    const walk = (): ((x: number, z: number) => boolean) | null =>
      villageBlockedAt(state, day, landscape);
    tidyMonth(
      state,
      routes,
      {
        lines,
        anchors,
        day,
        cellM,
        walk,
        buildings,
        entrances,
        fences: layout.fences.outlines,
        landscape,
      },
      baseOf,
      fieldOf,
    );
    return;
  }
  const context: SpotContext = {
    ...baseOf(),
    split: (from, to) => {
      splitRoadWork(state.constructions, from, to);
      splitTrailPieces(state.trails, from, to);
    },
  };
  tidyRoads(roads, state.constructions, () => false, context, undefined, state.trails);
}

/**
 * Jeden průchod jednorázové přestavby sítě (`rebuildRoads` – paths.md, Jednorázová přestavba sítě;
 * mutuje): měsíční kontrola dne `day` bez ohledu na datum a s úklidem vždy – zánik a kusy pod
 * stavbami, vznik cest z vyšlapanosti od kotvy ke kotvě, úklid, cesty k vchodům a křižovatky.
 */
export function rebuildRoadsPass(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  rebuild: RebuildHints = {},
): void {
  if (state.roads) delete state.roads.tidyKey;
  roadsMonthRun(state, day, landscape, obstacles, rebuild);
}

/**
 * Přestavba sítě pro křižovatky (paths.md – Jednorázová přestavba sítě, Rozestup křižovatek):
 * úsek, ze kterého bude vozová cesta (`wagon`), má pro rozestup šířku vozové a je živý jako vozová
 * (po přepočtu se křižovatka s vozovým ramenem už nehne – rozestup musí platit dřív); úsek zemské
 * stezky křižovatku při rozestupu nedrží (stezka se po každém průchodu znovu najde).
 */
export interface RebuildHints {
  wagon?: (road: Road) => boolean;
}

/**
 * Křižovatky při přestavbě (`RebuildHints`): `width` – šířka úseku budoucí vozové cesty pro
 * rozestup, `loose` – úseky zemských stezek, které uzel nedrží. Mimo přestavbu nic. (Práh živosti
 * budoucí vozové – dřív `asBuilt` – odpadl: ramenem je každý neopuštěný úsek, `junctionArm`.)
 */
export function rebuildJunctionHints(
  rebuild: RebuildHints | undefined,
  trails: readonly Trail[] | undefined,
): {
  loose?: ReadonlySet<number>;
  width?: (road: Road) => number | undefined;
} {
  if (!rebuild) return {};
  const loose = new Set((trails ?? []).flatMap((t) => t.pieces.map((q) => q.roadId)));
  const wagon = rebuild.wagon;
  if (!wagon) return { loose };
  return {
    loose,
    width: (road) => (wagon(road) ? ROAD_LAND.widthM.wagon : undefined),
  };
}

/** Kolikrát běžel měsíční úklid (`tidyMonth`) – pro testy a měření, hra ho nečte. */
export const TIDY_RUNS = { count: 0 };

/** Otisk sítě pro měsíční úklid: osy, stupně a opuštění úseků (FNV-1a, 32 bitů). */
function networkKey(roads: VillageRoads): number {
  let hash = 0x811c9dc5;
  const add = (text: string): void => {
    for (let i = 0; i < text.length; i++) {
      hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    }
  };
  for (const road of roads.roads) {
    add(`|${road.id}:${road.grade}${road.unbridged ? 'u' : ''}:${road.abandoned ? 1 : 0}:`);
    for (const p of road.points) add(`${p.x},${p.z};`);
  }
  return hash;
}

/**
 * Stavby a ploty vsi přesně, ne po buňkách mřížky (paths.md – Křižovatky, Ohyb ramene): bod
 * v obdélníku stavby pro pěšiny (`villageBuildings` – obydlí i se šíjí nebo celým pozemkem,
 * staveniště, milíř, modla, humno…) nebo blíž než `FENCE_CLEARANCE.axisM` k plotu hřbitova,
 * ohrady či pozemku (i uvnitř). Spočítá se líně a jednou.
 */
function footprintOf(
  village: () => PathVillage,
  fenceSource: FenceSource,
): () => (x: number, z: number) => boolean {
  let at: ((x: number, z: number) => boolean) | null = null;
  return () => {
    if (at) return at;
    const buildings = villageBuildings(village()).all;
    const fences = fenceSource.outlines();
    const reach = FENCE_CLEARANCE.axisM;
    at = (x, z) =>
      buildings.some((b) => inBuilding(b, x, z, 0)) || fenceClearance(fences, x, z, reach) < reach;
    return at;
  };
}

/**
 * Body staveb vsi pro copánek přes křižovatku (paths.md – Copánek přes křižovatku) – spočítají se
 * líně a jednou, až když úklid najde okruh vhodné délky a souběhu.
 */
function ringBuildingsOf(village: () => PathVillage): () => readonly RingBuilding[] {
  let points: readonly RingBuilding[] | null = null;
  return () => (points ??= ringBuildingPoints(village()));
}

/** Vchody staveb (kotvy tras) pro copánek přes křižovatku – líně, ze stejných tras jako měsíční úklid. */
function entrancesOf(
  state: VillageState,
  landscape: Landscape,
  fences: FenceSource,
): () => readonly RoadPoint[] {
  return () => {
    const routes = state.routes;
    if (!routes || routes.list.length === 0) return [];
    const { anchors } = monthRoutes(routes, landscape, pathCellM(landscape), fences);
    return anchors.points.filter((a) => a.kind === 'entrance');
  };
}

/**
 * Křižovatky sítě vsi v den `day` (paths.md – Křižovatky; mutuje): `updateJunctions` s ramenem
 * z každé neopuštěné cesty (i zarůstající – `junctionArm`); zemské stezky a úseky ve vylepšení se
 * neohýbají, uzel u vchodu stavby (`entrances`, chybí – `villageEntrances`) se při rozestupu nehýbe, nový střed
 * křižovatky ani ohyb ramene nevede do domu, plotu či zemních prací a kusy jedné cesty se po
 * přitažení napojení spojí (`mergeRoadChains`). Volá měsíční úklid (`tidyMonth`) a cesta ke stavbě
 * (`siteRoadsDay`, building-paths.md – Pravidlo 1). Ves, stavby a ploty se spočtou líně, jen když
 * se křižovatka posouvá. Vrátí, jestli se něco změnilo.
 */
export function refreshJunctions(
  state: VillageState,
  day: number,
  landscape: Landscape,
  options: {
    /** Jen přestavba sítě (`RebuildHints`). */
    rebuild?: RebuildHints | undefined;
    /** Vchody staveb – kotvy uzlů; chybí = `villageEntrances` (měsíční úklid dává kotvy tras). */
    entrances?: () => readonly RoadPoint[];
  } = {},
): boolean {
  const roads = state.roads;
  if (!roads) return false;
  const village = villageOnce(state, day, landscape);
  const footprintAt = footprintOf(village, fencesOf(state, village));
  const hints = rebuildJunctionHints(options.rebuild, state.trails);
  const entrancesOf =
    options.entrances ??
    ((): readonly RoadPoint[] => villageEntrances(village()).map((e) => ({ x: e.x, z: e.z })));
  let entrances: readonly RoadPoint[] | null = null;
  let walkable: ((x: number, z: number) => boolean) | null | undefined;
  let footprint: ((x: number, z: number) => boolean) | undefined;
  return updateJunctions(roads, day, state.seed, {
    fixed: fixedRoadIds(state.constructions, state.trails),
    ...(hints.loose ? { loose: hints.loose } : {}),
    // uzel u vchodu se při rozestupu křižovatek nehýbe – vchod by přišel o cestu
    anchor: (p) => nearEntrance(p, (entrances ??= entrancesOf())),
    // nový střed křižovatky nesmí do domu, plotu ani zemních prací
    blocked: (p) => (walkable ??= villageBlockedAt(state, day, landscape))?.(p.x, p.z) ?? false,
    // ohyb ramene ne přes stavbu ani plot (paths.md – Křižovatky, Ohyb ramene)
    footprint: (p) => (footprint ??= footprintAt())(p.x, p.z),
    ...(hints.width ? { width: hints.width } : {}),
    // po přitažení napojení do křižovatky se kusy jedné cesty spojí (paths.md – Křižovatky)
    chain: () => {
      mergeRoadChains(roads, state.constructions, state.trails);
    },
  });
}

/**
 * Měsíční úklid sítě (paths.md – Síť – kotvy, pahýly a úklid; mutuje): okruhy, souběžné cesty,
 * copánky, díry, spojení a pahýly (`tidyRoads` s kotvami a čarami tras), pak cesty k vchodům
 * (`accessRoads`, kronika `road-formed`). Jen když se od posledního úklidu změnily trasy nebo
 * cesty (`VillageRoads.tidyKey`) – jinak nic, ani kontext míst na stromy. Nakonec (krok 6)
 * křižovatky (`refreshJunctions`) – vždy; beze změny nic.
 */
function tidyMonth(
  state: VillageState,
  routes: VillageRoutes,
  month: {
    lines: RoadPoint[][];
    anchors: RoadAnchors;
    day: number;
    cellM: number;
    /** Neprůchodná plocha vsi (stavby, ploty, zemní práce) – jen když se křižovatka posouvá. */
    walk: () => ((x: number, z: number) => boolean) | null;
    /** Jen přestavba sítě (`RebuildHints`). */
    rebuild?: RebuildHints;
    /** Stavby vsi pro copánek přes křižovatku (`ringBuildingsOf`). */
    buildings: () => readonly (readonly RoadPoint[])[];
    /** Vchody staveb – jediný přístup k vchodu copánek nezruší (`entrancesOf`). */
    entrances: () => readonly RoadPoint[];
    /** Ploty vsi – osa cesty k vchodu drží odstup (`fencesOf`). */
    fences: () => readonly FenceOutline[];
    /** Krajina sídla – křižovatky (`refreshJunctions`). */
    landscape: Landscape;
  },
  base: () => Omit<SpotContext, 'split'>,
  field: () => TrafficField,
): void {
  const roads = state.roads!;
  const isEnd = anchorTermini(month.anchors);
  const network = { isAnchor: isEnd, lines: month.lines, trails: state.trails };
  // rozestavěný hřbitov nemá branku – cesta k vchodu až k hotovému (paths.md – Vchody)
  const unbuilt = new Set(
    villageCemeteries(state)
      .filter((c) => c.builtDay === null)
      .map((c) => visitKey('cemetery', c.id)),
  );
  const built = (visit: string): boolean => !unbuilt.has(visit);
  // ohyb do vchodu jen u volných úseků a ne přes plot, stavbu ani vodu (paths.md – Cesta do branky)
  const guard = (): GateGuard =>
    gateGuardOf(
      fixedRoadIds(state.constructions, state.trails),
      month.walk,
      () => base().terrain,
      month.fences,
    );
  // křižovatky (krok 6) – i bez úklidu: starší ves se tak srovná v prvním měsíci
  // kotvy uzlů z vchodů tras jako dosud (měsíční úklid zmizí s Úlohou 4 plánu cest ke stavbám)
  const routeEntrances = (): RoadPoint[] =>
    month.anchors.points.filter((a) => a.kind === 'entrance');
  const junctions = (): boolean =>
    refreshJunctions(state, month.day, month.landscape, {
      rebuild: month.rebuild,
      entrances: routeEntrances,
    });
  // cesty beze změny: úklid jen, když nové kotvy a trasy dají práci (pahýl, díra, okruh, vchod)
  if (
    roads.tidyKey === networkKey(roads) &&
    !tidyDue(roads, state.constructions, isEnd, network, month.buildings, month.entrances) &&
    !accessDue(roads, routes.list, month.cellM, built, guard())
  ) {
    // ohnuté konce os nic dalšího neuklidí (konce zůstanou ve středu) – otisk sítě se jen posune
    if (junctions()) roads.tidyKey = networkKey(roads);
    return;
  }
  TIDY_RUNS.count++;
  const context: SpotContext = {
    ...base(),
    split: (from, to) => {
      splitRoadWork(state.constructions, from, to);
      splitTrailPieces(state.trails, from, to);
    },
  };
  tidyRoads(roads, state.constructions, isEnd, context, network, state.trails);
  const made = accessRoads(
    roads,
    routes.list,
    month.cellM,
    month.day,
    context,
    field(),
    built,
    guard(),
  );
  if (made.length > 0) {
    mergeRoadChains(roads, state.constructions, state.trails);
    markRoadEnds(roads, isEnd);
    const kept = new Set(roads.roads.map((r) => r.id));
    for (const road of made) {
      if (kept.has(road.id)) {
        state.chronicle.push({ day: month.day, kind: 'road-formed', roadId: road.id });
      }
    }
  }
  junctions();
  roads.tidyKey = networkKey(roads);
}

/** Pracovní kopie částí stavu, které vznik cesty a úklid mění. */
interface RoadsDraft {
  roads: VillageRoads;
  constructions: Construction[];
  trails: Trail[] | undefined;
}

/** Kopie cest (bez vyšlapanosti – ta se nemění), roadIds staveb a kusů zemských stezek. */
function draftOf(state: VillageState, roads: VillageRoads): RoadsDraft {
  const { wear, ...rest } = roads;
  return {
    roads: { ...structuredClone(rest), ...(wear ? { wear } : {}) },
    constructions: state.constructions.map((c) =>
      c.roadIds ? { ...c, roadIds: [...c.roadIds] } : c,
    ),
    trails: state.trails?.map((t) => ({ ...t, pieces: t.pieces.map((p) => ({ ...p })) })),
  };
}

/** Přijme kopii do stavu (cesty celé, u staveb a stezek jen úseky, které se mohly změnit). */
function commitDraft(state: VillageState, draft: RoadsDraft): void {
  state.roads = draft.roads;
  state.constructions.forEach((c, k) => {
    const roadIds = draft.constructions[k]!.roadIds;
    if (roadIds) c.roadIds = roadIds;
  });
  state.trails?.forEach((t, k) => {
    t.pieces = draft.trails![k]!.pieces;
  });
}

/** Kolik kol vzniku nejvýš – v dalším kole se vynechají kusy, které úklid smazal. */
const FORM_ROUNDS = 3;
/** Bod osy nové cesty po úklidu přežil, když pevná cesta vede do tolika m od něj. */
const KEPT_AXIS_M = 1;

/**
 * Přežila nová cesta úklid? Po jejích bodech mimo dřívější pevné cesty (dál než ON_ROAD_M – ne
 * připojení) vede po úklidu pevná cesta aspoň v délce ON_ROAD_M (i pod jiným id po spojení).
 */
function survivedTidy(road: Road, before: VillageRoads, after: VillageRoads): boolean {
  const old = axisDistance(before.roads.filter((r) => !r.abandoned).map((r) => r.points));
  const now = axisDistance(after.roads.filter((r) => !r.abandoned).map((r) => r.points));
  const own = resample(road.points, null, SAMPLE_M).points.filter((p) => old(p.x, p.z) > ON_ROAD_M);
  const kept = own.filter((p) => now(p.x, p.z) <= KEPT_AXIS_M).length;
  return kept * SAMPLE_M >= ON_ROAD_M;
}

/**
 * Vznik cest z vyšlapanosti a úklid (`formWearRuns`, `tidyRoads`) nad kopií stavu (paths.md –
 * Vyšlapanost a vznik cesty): stav se změní, jen když každá nová cesta úklid přežije
 * (`survivedTidy`). Kus, jehož cestu úklid smazal (objížďka souběžná se starší cestou), se
 * v dalším kole vynechá – smazaná cesta tak nerozdělí cizí cesty, nezmění jejich id ani místa na
 * stromy a nespotřebuje `nextId` – a ves si ho zapamatuje (`remembered`), aby ho další měsíce
 * nezkoušela znovu; kusy z paměti vsi (`lost`) vynechá od prvního kola. Konce tras pro úklid jsou
 * kotvy (`anchorTermini`). Vrátí nové cesty, které zůstaly; nic-li nezůstalo, stav nezmění
 * (mutuje stav a `remembered`).
 */
function* formRoadsKept(
  state: VillageState,
  roads: VillageRoads,
  month: {
    lines: readonly RoadPoint[][];
    anchors: RoadAnchors;
    wear: ReadonlyMap<number, number>;
    day: number;
    base: Omit<SpotContext, 'split'>;
    lost: ReadonlySet<string>;
    remembered: Set<string>;
    /** Plocha staveb (`lazyBuildingArea`). */
    building: BuildingArea;
  },
  field: () => TrafficField,
): Generator<void, Road[], void> {
  const { lines, anchors, wear, day, base, remembered, building } = month;
  const isEnd = anchorTermini(anchors);
  const skip = new Set(month.lost);
  for (let round = 0; round < FORM_ROUNDS; round++) {
    yield;
    const draft = draftOf(state, roads);
    const context: SpotContext = {
      ...base,
      split: (from, to) => {
        splitRoadWork(draft.constructions, from, to);
        splitTrailPieces(draft.trails, from, to);
      },
    };
    const formed = formWearRuns(
      draft.roads,
      lines,
      wear,
      anchors,
      day,
      context,
      field(),
      skip,
      building,
    );
    if (formed.length === 0) return [];
    yield;
    tidyRoads(draft.roads, draft.constructions, isEnd, context, undefined, draft.trails);
    const lost = formed.filter(({ road }) => !survivedTidy(road, roads, draft.roads));
    if (lost.length === 0) {
      commitDraft(state, draft);
      return formed.map((f) => f.road);
    }
    for (const { key } of lost) {
      skip.add(key);
      remembered.add(key);
    }
  }
  return [];
}

/**
 * Neprůchodná plocha staveb vsi (`villageBlockedAt` – táž jako u kusů pod stavbou) líně: mřížka se
 * staví až při prvním dotazu (měsíc bez kusu k založení ji nepotřebuje). Bez vsi nic neleží v ploše.
 */
function lazyBuildingArea(state: VillageState, day: number, landscape: Landscape): BuildingArea {
  let area: ((x: number, z: number) => boolean) | null | undefined;
  return (x, z) => {
    if (area === undefined) area = villageBlockedAt(state, day, landscape);
    return area?.(x, z) ?? false;
  };
}

/** Paměť smazaných kusů do stavu – seřazeně (nezávisí na pořadí průchodu); prázdná chybí. */
function rememberLostRuns(roads: VillageRoads, keys: ReadonlySet<string>): void {
  if (keys.size > 0) roads.lostRuns = [...keys].sort();
  else delete roads.lostRuns;
}

/** Klíč místa práce (pole bez dílů; seč přirozených luk za rok jedno místo). */
function laborKey(target: LaborTarget): string {
  if (target.kind === 'trees') return `trees:${target.ids.join('.')}`;
  if (target.kind === 'meadow') return 'meadow';
  // cesta ke kraji mapy (nákup u souseda – crafts.md) podle směru
  if (target.kind === 'edge') return `edge:${target.direction}`;
  // břeh, kam vůz jezdí pro vodu (wagons.md – Co vozy vozí)
  if (target.kind === 'water') return `water:${target.x},${target.z}`;
  // nošení uhlí od milíře do kovárny zvlášť od práce uhlíře u milíře (crafts.md – Uhlí a ruda),
  // každý milíř zvlášť (crafts.md – Milíř u skácených buků)
  if (target.kind === 'kiln') {
    const kiln = target.kiln !== undefined ? `/${target.kiln}` : '';
    return target.from !== undefined
      ? `kiln:${target.id}${kiln}>${target.from}`
      : `kiln:${target.id}${kiln}`;
  }
  if (target.kind === 'pool') return `pool:${target.index}`;
  return target.kind === 'village' ? 'village' : `${target.kind}:${target.id}`;
}

/** Políčka luk bez opakování, po řádcích. */
function mergeCells(a: readonly TileCell[], b: readonly TileCell[]): TileCell[] {
  const cells = new Map<string, TileCell>();
  for (const c of [...a, ...b]) cells.set(`${c.x},${c.y}`, { x: c.x, y: c.y });
  return [...cells.values()].sort((p, q) => p.y - q.y || p.x - q.x);
}

/** Práce dne `day` (rozdělení práce vsi) do součtu roku cest (mutuje). */
export function addRoadLabor(roads: VillageRoads, labor: LaborDay | undefined, day: number): void {
  roads.labor.days++;
  if (!labor || labor.day !== day) return;
  const index = new Map(roads.labor.shares.map((s, i) => [laborKey(s.target), i]));
  for (const share of labor.shares) {
    if (share.target.kind === 'village' || share.manDays <= 0) continue;
    const key = laborKey(share.target);
    const at = index.get(key);
    if (at !== undefined) {
      const sum = roads.labor.shares[at]!;
      sum.manDays += share.manDays;
      // seč za rok: všechna políčka luk, kde se sekalo (pěšina vede k nejbližšímu)
      if (sum.target.kind === 'meadow' && share.target.kind === 'meadow') {
        sum.target = { kind: 'meadow', cells: mergeCells(sum.target.cells, share.target.cells) };
      }
    } else {
      const target: LaborTarget =
        share.target.kind === 'field'
          ? { kind: 'field', id: share.target.id }
          : share.target.kind === 'trees'
            ? { kind: 'trees', ids: [...share.target.ids] }
            : share.target.kind === 'meadow'
              ? { kind: 'meadow', cells: mergeCells([], share.target.cells) }
              : { ...share.target };
      index.set(key, roads.labor.shares.length);
      roads.labor.shares.push({ target, manDays: share.manDays });
    }
  }
}

/**
 * Roční kontrola pevných cest v den `day` (1. 11.; mutuje stav): provoz cest za uplynulý rok,
 * vyježděné cesty (cesty pěších vznikají se stavbami – `site-roads.ts`) a stromy u cest
 * (konec pařezů, odstraněné stavbou, uchycení nových). Vrátí události kroniky.
 * `precomputed` – změny překážek, které už volající spočítal ze stejného stavu
 * (`roadsDay`).
 */
export function updateRoads(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  precomputed?: { changes: ObstacleChanges },
): ChronicleEvent[] {
  const roads = (state.roads ??= emptyRoads(day));
  const changes = precomputed?.changes ?? obstacleChangesAt(state, day);
  const terrain = annualTerrain(state, day, landscape, obstacles, changes);
  const events: ChronicleEvent[] = [];
  const blocked = plantingBlocker(state, landscape);
  if (terrain) {
    // provoz pěších kusů z provozního pole uložených tras (síť pěšin se neskládá znovu)
    const routes = state.routes;
    const cellM = pathCellM(landscape);
    const field = routes && routes.list.length > 0 ? trafficField(routes, cellM) : null;
    const walk = (points: readonly RoadPoint[]): number =>
      field ? fieldTraffic(points, field) : 0;
    // jízdy vozů za rok (wagons.md – Vyjeté cesty) – ves bez vozů nic
    const cart = annualCartNetwork(state, day, landscape, obstacles, changes, terrain);
    for (const road of roads.roads) {
      road.traffic = [...road.traffic, walk(road.points)].slice(-ROADS.overgrowYears);
      if (cart || road.cartTraffic) {
        road.cartTraffic = [
          ...(road.cartTraffic ?? []),
          cart ? roadTraffic(road.points, cart.traffic) : 0,
        ].slice(-CART_ROADS.dropYears);
      }
      // úseky z doby před mokřinou a brody (fáze 1) si je doplní
      road.ground ??= roadGroundOf(road.points, terrain);
    }
    markCartRoads(roads);
    const layout = monthLayoutOf(state, landscape, day);
    const context: SpotContext = {
      terrain,
      blocked,
      layer: obstacles,
      changes,
      seed: state.seed,
      buildings: layout.buildings,
      entrances: layout.entrances,
      split: (from, to) => {
        splitRoadWork(state.constructions, from, to);
        splitTrailPieces(state.trails, from, to);
      },
    };
    // vyježděné cesty – kde vozy jezdí nad prahem i loni, vyšlapanou cestu převezmou (wagons.md)
    if (cart) {
      takeOverCartRoads(roads, cart.runs, roads.cartCandidates ?? [], cart.traffic, context);
      const next = cart.runs.map((run) =>
        resample(run, null, CANDIDATE_STEP_M).points.map((p) => ({ x: dm(p.x), z: dm(p.z) })),
      );
      if (next.length > 0) roads.cartCandidates = next;
      else delete roads.cartCandidates;
    } else {
      delete roads.cartCandidates;
    }
    // úklid sítě (díry, falešná rozcestí) a vyšlapání pěšiny jízdami vozů tu byly do 5. 12. 2026 –
    // cesty vznikají jen se stavbami (building-paths.md – Pravidla 1 a 2)
  }
  // stromy: pařez zmizel, nebo strom odstranila stavba – místo je volné
  const removed = new Set(changes.removed);
  roads.trees = roads.trees.filter((t) => !removed.has(t.id) && roadTreeLook(t, day) !== null);
  // jabloně: zmizí souše po letech a jabloně odstraněné stavbou (rozestavěná výsadba zůstává)
  if (roads.apples) {
    roads.apples = roads.apples.filter(
      (a) =>
        a.constructionId !== undefined || (!removed.has(a.id) && roadAppleStage(a, day) !== null),
    );
  }
  rootTrees(state, roads, day, blocked, landscape);
  return events;
}

export {
  addRoadCartTrips,
  annualCartNetwork,
  teamPens,
  villageCartCost,
  villageCartRoutes,
} from './roads-carts';
export {
  annualTerrain,
  mergeRoadChains,
  roadTraffic,
  roadsInWork,
  withMergedRoads,
} from './roads-form';
export { type RoadPiece, roadPieces } from './road-condition';
export { roadGroundOf, roadLengthM, roadWetM } from './roads-geometry';
export { absorbParallelRoads, joinedRoadsOf } from './roads-tidy';
export { plantingBlocker, roadTreeSpots } from './roads-trees';
export { addTrailRoads, addWagonRoad } from './roads-trails';
