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
import { CART_ROADS, FENCE_CLEARANCE, ROADS } from '../rules';
import {
  type ChronicleEvent,
  type LaborDay,
  type LegacyRoadFields,
  type LaborTarget,
  type RoadPoint,
  type TileCell,
  type VillageRoads,
  type Cemetery,
  type VillageState,
} from '../types';
import { CANDIDATE_STEP_M, dm, resample, roadGroundOf } from './roads-geometry';
import {
  annualTerrain,
  emptyRoads,
  fieldTraffic,
  mergeRoadChains,
  roadTraffic,
  splitRoadWork,
  splitTrailPieces,
} from './roads-form';
import { annualCartNetwork, markCartRoads, takeOverCartRoads } from './roads-carts';
import { abandonBlockedStretches, cutDeadRoads, type OvergrownNote } from './roads-overgrow';
import { fixedRoadIds, nearEntrance } from './road-condition';
import { updateJunctions } from './junctions';
import { SpotContext, plantingBlocker, rootTrees } from './roads-trees';
import { overgrownRoadNote } from './road-chronicle';
import { roadEndsNetwork, type RoadEndsNetwork } from './road-ends';
import { pathCellM } from './terrain';
import { type FenceOutline } from './entrances';
import { fenceClearance, villageFences } from './fences';
import { inBuilding } from './network-grid';
import { villageBuildings } from './network-search';
import { type PathVillage } from './network-types';
import { villageEntrances } from './building-entrances';
import { pathVillageOf, settleVillageRoads, villageBlockedAt } from './village';
import { trafficField } from './traffic-field';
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
  if (!(roads as VillageRoads & LegacyRoadFields).wear) roads.settledDay ??= day;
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

/**
 * Obrysy plotů vsi (hřbitovy, ohrady, pozemky – `villageFences`) pro ohyb ramene křižovatky – líně
 * a jednou. Nezávisí na dni (jen na rozložení).
 */
function fencesOf(village: () => PathVillage): () => readonly FenceOutline[] {
  let out: readonly FenceOutline[] | null = null;
  return () => (out ??= villageFences(village(), true).map((f) => f.outline));
}

/** Ves pro pěšiny (`pathVillageOf`) líně a jednou. */
function villageOnce(state: VillageState, day: number, landscape: Landscape): () => PathVillage {
  let village: PathVillage | null = null;
  return () => (village ??= pathVillageOf(state, day, landscape));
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

/** Otisk sítě pro křižovatky (`tidyKey`): osy, stupně a opuštění úseků (FNV-1a, 32 bitů). */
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
  fenceOutlines: () => readonly FenceOutline[],
): () => (x: number, z: number) => boolean {
  let at: ((x: number, z: number) => boolean) | null = null;
  return () => {
    if (at) return at;
    const buildings = villageBuildings(village()).all;
    const fences = fenceOutlines();
    const reach = FENCE_CLEARANCE.axisM;
    at = (x, z) =>
      buildings.some((b) => inBuilding(b, x, z, 0)) || fenceClearance(fences, x, z, reach) < reach;
    return at;
  };
}

/**
 * Křižovatky sítě vsi v den `day` (paths.md – Křižovatky; mutuje): `updateJunctions` s ramenem
 * z každé neopuštěné cesty (i zarůstající – `junctionArm`); zemské stezky a úseky ve vylepšení se
 * neohýbají, uzel u vchodu stavby (`villageEntrances`) se při rozestupu nehýbe, nový střed
 * křižovatky ani ohyb ramene nevede do domu, plotu či zemních prací a kusy jedné cesty se po
 * přitažení napojení spojí (`mergeRoadChains`). Volá měsíční kontrola cest (`roadsMonth`) a cesta
 * ke stavbě (`siteRoadsDay`, building-paths.md – Pravidlo 1). Ves, stavby a ploty se spočtou líně,
 * jen když se křižovatka posouvá. Vrátí, jestli se něco změnilo.
 */
export function refreshJunctions(state: VillageState, day: number, landscape: Landscape): boolean {
  const roads = state.roads;
  if (!roads) return false;
  const village = villageOnce(state, day, landscape);
  const footprintAt = footprintOf(village, fencesOf(village));
  let entrances: readonly RoadPoint[] | null = null;
  let walkable: ((x: number, z: number) => boolean) | null | undefined;
  let footprint: ((x: number, z: number) => boolean) | undefined;
  return updateJunctions(roads, day, state.seed, {
    fixed: fixedRoadIds(state.constructions, state.trails),
    // uzel u vchodu se při rozestupu křižovatek nehýbe – vchod by přišel o cestu
    anchor: (p) =>
      nearEntrance(p, (entrances ??= villageEntrances(village()).map((e) => ({ x: e.x, z: e.z })))),
    // nový střed křižovatky nesmí do domu, plotu ani zemních prací
    blocked: (p) => (walkable ??= villageBlockedAt(state, day, landscape))?.(p.x, p.z) ?? false,
    // ohyb ramene ne přes stavbu ani plot (paths.md – Křižovatky, Ohyb ramene)
    footprint: (p) => (footprint ??= footprintAt())(p.x, p.z),
    // po přitažení napojení do křižovatky se kusy jedné cesty spojí (paths.md – Křižovatky)
    chain: () => {
      mergeRoadChains(roads, state.constructions, state.trails);
    },
  });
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
    const context: SpotContext = {
      terrain,
      blocked,
      layer: obstacles,
      changes,
      seed: state.seed,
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
export { absorbParallelRoads } from './roads-tidy';
export { plantingBlocker, roadTreeSpots } from './roads-trees';
export { addTrailRoads, addWagonRoad } from './roads-trails';
