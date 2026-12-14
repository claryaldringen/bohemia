import { dateOfDayIndex, dayIndexOf } from '../../calendar';
import { stockedPenIds } from '../buildings/abandonment';
import { workshopKilns } from '../crafts/charcoal';
import { burnerCampSites } from '../crafts/burner-camp';
import { tileCenterWorld, type Landscape, type ObstacleLayer } from '../../landscape';
import { villageCemeteries } from '../buildings/cemetery';
import { currentGrainPits, openGrainPits } from '../fields/grain-pits';
import { HAY_WINTER_MONTHS } from '../livestock/hay';
import { grazingDemandHa, villageHerds } from '../livestock/livestock';
import { obstacleChangesAt, type ObstacleChanges } from '../core/obstacles';
import { villageOrchards } from '../buildings/orchard';
import { villageVineyards } from '../buildings/vineyard';
import { herdingCoverage } from '../livestock/herding';
import { grazedPartIds, isGrazeableFallow } from '../fields/overgrowth';
import { villageOxen, villagePens } from '../livestock/oxen';
import { horsesInPlaces, villageHorses } from '../livestock/horses';
import { penCells, penSpecies } from '../livestock/pens';
import { ageGroup } from '../people/people';
import { partStage } from '../core/summary';
import { gridKey, squareCenter } from '../placement/square-grid';
import { fieldGrids } from '../placement/squares';
import type {
  DwellingPlot,
  FieldPart,
  HerdSpecies,
  Pen,
  PenSquare,
  Position,
  SquareGrid,
  TileCell,
  LegacyRoadFields,
  VillageRoads,
  VillageRoutes,
  VillageState,
} from '../types';
import { villageWoods } from '../forest/woods';
import {
  fortBlockingSegments,
  type FortPartBand,
  fortRunningWork,
  fortWalls,
  type FortWorkRef,
} from '../fortification/walls';
import { pincerBlocks } from '../fortification/pincer';
import { clearingRouteObstacles, withoutHiddenChanges } from './clearing-routes';
import { type PathBridge } from './bridge-terrain';
import { earthworkSpansOf } from './earthworks';
import { bridgesKey } from './network-keys';
import {
  establishedVillage,
  stableVillage,
  kilnsKey,
  campsKey,
  threshingFloorsKey,
  pathPlotOf,
  villagePathBounds,
  roadsKey,
  type PathPlot,
  type PathPoint,
  type PathSquare,
  type PathNetworkInput,
  type PathFortification,
  type PathVillage,
} from './network';
import {
  obstaclePosition,
  pathTerrainOf,
  pathWindowFor,
  withObstacles,
  type PathTerrain,
} from './terrain';
import {
  groundWalkLength,
  roadWalk,
  walkGroundOf,
  withBridgeWalk,
  withClosedFordsWalk,
  withFieldWalk,
  withFloodedRoads,
  withFortWalk,
  type Walk,
  type WalkGround,
} from './walking';
import { villageFordsClosed } from '../disasters/ford-closure';
import { lineRoads } from './road-lining';
import { fixedRoadIds, settleRoadCondition } from './road-condition';
import {
  standingBuildingKeys,
  villageEntrances,
  villagePlacePoints,
  villageStructurePoints,
} from './building-entrances';
import { heldRoadIds } from './held-roads';
import { type Grid, cellX, cellZ, cellsAround, squareCellsOf, villageGrid } from './network-grid';
import { ENTRANCE_REACH_M } from './network-types';
import { type RoadAttach } from './last-legs';
import {
  type VillageWalkNet,
  beyondWalk,
  doorsTo,
  placeWalk,
  pointWalk,
  unitWalk,
  walkNetOf,
} from './walk-net';
import { villageBuildings } from './network-search';
import { errandGroups, households, tripGroups, type TripGroup } from './network-targets';
import { networkRoadTraffic, visitReach, visitTrips } from './network-visits';
import { roadTreeSpeed } from './walk-speed';
import { accrueVisits } from './visits';

// Pěšiny ze stavu vsi (paths.md – Pěšiny a práce): server skládá ves pro pěšiny stejně jako
// scéna (village-view.ts – SceneVillage), spočítá stejnou síť a z ní vzdálenosti chůze dílů
// pole. Přepočítá se, jen když se změní rozložení vsi (stavby, pole, stadia dílů, obyvatelé
// obydlí, stáří spojení) – den po dni v simulaci, takže výsledek nezávisí na tom, po jakých
// kouscích se ves dopočítá.
/** Vzdálenost chůze se ukládá na desetiny metru. */
const WALK_ROUNDING = 10;

/**
 * Čtverec ze středu políčka (díl pole, čtverec sadu a háje) – u natočené stavby (fields.md –
 * Natočené stavby) čtverec její mřížky `grid` se středem a natočením.
 */
function square(landscape: Landscape, cell: TileCell, grid?: SquareGrid): PathSquare {
  if (grid) {
    const c = squareCenter(landscape, grid, cell);
    return {
      cell: { x: cell.x, y: cell.y },
      x: c.x,
      z: c.z,
      size: landscape.cellSizeM,
      rotation: grid.rotation,
    };
  }
  const c = tileCenterWorld(landscape, cell.x, cell.y);
  return { cell: { x: cell.x, y: cell.y }, x: c.x, z: c.z, size: landscape.cellSizeM };
}

/** Další čtverce ohrady, kolem kterých stojí plot – u hotové ohrady bez rozšíření ve stavbě. */
function fencedExtra(pen: Pen): PenSquare[] {
  const extra = pen.extraSquares ?? [];
  return pen.builtDay === null ? extra : extra.filter((q) => q.constructionId === undefined);
}

/**
 * Stojí krávy (`cattle`), nebo voli (`team`) v den `day` v ohradě – v zimě, když ves hotovou ohradu
 * jejich druhu má (oxen.md – Ohrady podle druhu).
 */
function cattlePenned(
  state: Pick<VillageState, 'pens'>,
  day: number,
  species: 'cattle' | 'team' | 'horse' = 'cattle',
): boolean {
  return (
    HAY_WINTER_MONTHS.includes(dateOfDayIndex(day).month) &&
    villagePens(state).some((p) => p.builtDay !== null && penSpecies(p) === species)
  );
}

/**
 * Stáda na pastvě v den `day` jako ve scéně (village-view.ts – `SceneVillage.livestock`): kusy
 * zaokrouhleně, v zimě (listopad–březen) stojí krávy v ohradě, když ves hotovou ohradu skotu má.
 */
export function pastureLivestock(
  state: Pick<VillageState, 'livestock' | 'pens'>,
  day: number,
): Record<HerdSpecies, number> {
  const herds = villageHerds(state);
  const penned = cattlePenned(state, day);
  return {
    sheep: Math.round(herds.sheep),
    goat: Math.round(herds.goat),
    pig: Math.round(herds.pig),
    cow: penned ? 0 : Math.round(herds.cow),
  };
}

/**
 * Díly přílohu, na kterých se stáda v den `day` pasou (fields.md – Zarůstání, diet.md – Pastva):
 * stáda na pastvě (`pastureLivestock`) a voli mimo zimní ohradu, jen kolik pasáci uhlídali
 * (`herdingCoverage` – stádo bez pasáka se nepase), po pastvinách – stejné rozdělení
 * (`grazedPartIds`) jako roční krok zarůstání. Podle nich chodí pasáček (síť pěšin) a pasou se
 * stáda ve scéně.
 */
export function pastureGrazedParts(state: VillageState, day: number): Set<number> {
  const oxen = cattlePenned(state, day, 'team') ? 0 : villageOxen(state);
  // koně se pasou se stády (horses.md – Krmení), v zimě stojí v ohradě jako voli
  const horses = cattlePenned(state, day, 'horse') ? 0 : horsesInPlaces(villageHorses(state), day);
  const demand =
    grazingDemandHa(pastureLivestock(state, day), oxen, horses) * herdingCoverage(state);
  return grazedPartIds(state, day, demand);
}

/**
 * Ves pro pěšiny ze stavu vsi v den `day` – stejná data, jaká dostane scéna (village-view.ts):
 * obydlí i staveniště s pozemky, díly polí podle stadia, sady, hřbitovy, posvátná místa,
 * rozdělení práce posledního dne a pevné cesty (roads.md).
 */
export function pathVillageOf(state: VillageState, day: number, landscape: Landscape): PathVillage {
  const occupied = new Set(state.people.map((p) => p.dwellingId));
  const plotOf = (plot: DwellingPlot | undefined): { plot: PathPlot } | object =>
    plot ? { plot: pathPlotOf(landscape, plot) } : {};
  const dwellings = [
    ...state.dwellings.map((d) => ({
      id: d.id,
      type: d.type,
      position: d.position,
      built: true,
      inhabited: occupied.has(d.id),
      since: d.builtDay,
      ...plotOf(d.plot),
      ...(d.workshop ? { craft: d.workshop.craft } : {}),
      ...(d.plainShape ? { plainShape: true } : {}),
    })),
    ...state.constructions.flatMap((c) =>
      c.kind === 'dwelling' && c.dwellingType !== null && c.position !== null
        ? [
            {
              id: c.id,
              type: c.dwellingType,
              position: c.position,
              built: false,
              since: c.startedDay,
              ...plotOf(c.plot),
              ...(c.craft ? { craft: c.craft } : {}),
              ...(c.plainShape ? { plainShape: true } : {}),
            },
          ]
        : [],
    ),
  ];
  const grazed = pastureGrazedParts(state, day);
  // stadium dílu – cenu pole nemění (paths.md – Stálé trasy), jen zarostlý díl a úhor pro pastvu
  // díly s políčkem po polích v pořadí stavu – jedním průchodem místo průchodu všemi díly pro
  // každé pole (jen zrychlení)
  const partsOfField = new Map<number, FieldPart[]>();
  for (const p of state.parts) {
    if (p.cell === undefined) continue;
    const list = partsOfField.get(p.fieldId);
    if (list) list.push(p);
    else partsOfField.set(p.fieldId, [p]);
  }
  const fields = state.fields.map((f) => ({
    id: f.id,
    parts: (partsOfField.get(f.id) ?? []).map((p) => ({
      ...square(landscape, p.cell!, f.grid),
      stage: partStage(p, day),
      ...(isGrazeableFallow(p) ? { grazed: grazed.has(p.id) } : {}),
    })),
  }));
  const woods = villageWoods(state).map((w) => ({
    ...square(landscape, w.cell, w.grid),
    surface: w.surface,
  }));
  const orchards = villageOrchards(state).map((o) => ({
    id: o.id,
    squares: o.squares.map((s) => square(landscape, s.cell, o.grid)),
  }));
  // vinice jako sad (wine.md) – i rozestavěná a opuštěná (sad taky)
  const vineyards = villageVineyards(state).map((o) => ({
    id: o.id,
    squares: o.squares.map((s) => square(landscape, s.cell, o.grid)),
  }));
  // hotový hřbitov a rozšíření ve stavbě (`pending`) jako scéna – branka (paths.md – Vchody)
  const cemeteries = villageCemeteries(state).map((c) => ({
    id: c.id,
    squares: c.squares.map((s) => ({
      cell: { x: s.cell.x, y: s.cell.y },
      x: s.x,
      z: s.z,
      size: c.squareSizeM,
      // natočený hřbitov (fields.md – Natočené stavby)
      ...(c.grid ? { rotation: c.grid.rotation } : {}),
      ...(s.constructionId === undefined ? {} : { pending: true }),
    })),
    built: c.builtDay !== null,
  }));
  const sites = state.constructions.flatMap((c) =>
    (c.kind === 'idol' || c.kind === 'shrine') && c.position !== null
      ? [{ id: c.id, kind: c.kind, position: c.position, built: false }]
      : [],
  );
  const buildings = [
    ...(state.sacredBuildings ?? []).map((b) => ({
      id: b.id,
      kind: b.kind,
      position: b.position,
      built: true,
    })),
    ...sites,
  ];
  const oaks = (state.sacredOaks ?? []).map((o) => ({ id: o.id, x: o.x, z: o.z }));
  const groves = (state.groves ?? []).map((g) => ({
    id: g.id,
    x: g.x,
    z: g.z,
    squares: g.cells.map((cell) => square(landscape, cell)),
  }));
  const people = { children: 0, adults: 0, elders: 0 };
  for (const person of state.people) {
    const group = ageGroup(person, day);
    if (group === 'child') people.children++;
    else if (group === 'adult') people.adults++;
    else people.elders++;
  }
  // pařezy a mladé stromy k poslednímu 1. 11. (paths.md – Stálé trasy, pravidlo 5)
  const changes = routeObstacleChanges(state, day);
  const roads = state.roads?.roads ?? [];
  // přirozené louky letošní seče (oxen.md – Seno) – k políčkům, kde se dnes seče, vede pěšina
  const kilns = villageKilnPoints(state);
  const camps = burnerCampSites(state);
  const hayMeadows = (state.hay?.mowing?.squares ?? []).flatMap((sq) =>
    sq.cell ? [square(landscape, sq.cell)] : [],
  );
  // do ohrady bez zvířat se krmit nechodí (abandonment.md)
  const stocked = stockedPenIds(state);
  const pits = currentGrainPits(state);
  const fortifications = pathFortificationsOf(state, landscape);
  const bridges = villagePathBridges(state);
  const places = villagePlacePoints(state);
  const structures = villageStructurePoints(state);
  const pens = villagePens(state).map((p) => ({
    id: p.id,
    cell: { x: p.cell.x, y: p.cell.y },
    x: p.x,
    z: p.z,
    size: landscape.cellSizeM,
    ...(p.grid ? { rotation: p.grid.rotation } : {}),
    built: p.builtDay !== null,
    ...(p.builtDay !== null && !stocked.has(p.id) ? { stocked: false } : {}),
    // další čtverce ohrady (oxen.md – Ohrady podle druhu) – u hotové ohrady jen hotové (plot
    // a branka kolem nich jako ve scéně; rozšíření ve stavbě je jen vytyčené)
    ...(fencedExtra(p).length
      ? {
          extra: fencedExtra(p).map((q) => ({
            cell: { x: q.cell.x, y: q.cell.y },
            x: q.x,
            z: q.z,
            size: landscape.cellSizeM,
            ...(p.grid ? { rotation: p.grid.rotation } : {}),
          })),
        }
      : {}),
  }));
  return {
    dwellings,
    fields,
    orchards,
    cemeteries,
    ...(oaks.length > 0 || groves.length > 0 || buildings.length > 0
      ? { sacred: { oaks, groves, buildings } }
      : {}),
    ...(state.labor
      ? {
          labor: {
            day: state.labor.day,
            month: dateOfDayIndex(state.labor.day).month,
            people,
            shares: state.labor.shares,
          },
        }
      : {}),
    obstacles: changes,
    ...(roads.length > 0
      ? {
          roads: roads.map((r) => ({
            id: r.id,
            points: r.points,
            grade: r.grade,
            // upravená cesta přes mokřinu bez hatě (roads.md – Vylepšení cesty)
            ...(r.unbridged ? { unbridged: true } : {}),
            // vozová cesta (wagons.md) – ves bez vozových cest beze změny
            ...(r.cart ? { cart: true } : {}),
            // stromy u cesty (roads.md – Stromy u cesty zrychlí chůzi) – jen kde nějaké jsou
            ...(roadTreeSpeed(r.lined) > 0 ? { lined: { ...r.lined! } } : {}),
          })),
        }
      : {}),
    ...(pens.length > 0 ? { pens } : {}),
    ...(state.livestock ? { livestock: pastureLivestock(state, day) } : {}),
    ...(woods.length > 0 ? { woods } : {}),
    ...(hayMeadows.length > 0 ? { hayMeadows } : {}),
    // milíře uhlířů – samostatné stavby (crafts.md – Milíř u skácených buků)
    ...(kilns.length > 0 ? { kilns } : {}),
    // zemnice uhlířů u milířů (workshops.md – Uhlíř – zemnice u milíře) – ves bez nich beze změny
    ...(camps.length > 0 ? { camps } : {}),
    // zemní práce vozových cest (roads.md – Vozová cesta) – ves bez nich beze změny
    ...(state.roads?.earthworks && state.roads.earthworks.length > 0
      ? { earthworks: earthworkSpansOf(state) }
      : {}),
    // obilné jámy (production-chains.md – Obilné jámy), zavřené s `open: false` – stálé trasy
    // vedou ke všem (`establishedVillage`); ves bez nich beze změny
    ...(pits.length > 0
      ? {
          grainPits: pits.map((p) => ({
            id: p.id,
            x: p.x,
            z: p.z,
            ...(p.state === 'open' ? {} : { open: false }),
          })),
        }
      : {}),
    // stojící opevnění – stěny a brány (fortifications.md – Brány); ves bez něj beze změny
    ...(fortifications.length > 0 ? { fortifications } : {}),
    // humna (production-chains.md – Humno) – ves bez nich beze změny
    ...((state.threshingFloors ?? []).length > 0
      ? {
          threshingFloors: state.threshingFloors!.map((f) => ({
            id: f.id,
            position: f.position,
            built: f.builtDay !== null,
          })),
        }
      : {}),
    // vinice (wine.md) – ves bez nich beze změny
    ...(vineyards.length > 0 ? { vineyards } : {}),
    // stojící mosty (bridges.md) – ves bez nich beze změny
    ...(bridges.length > 0 ? { bridges } : {}),
    // místa bez stavění s cestou (building-paths.md) – ves bez nich beze změny
    ...(places.length > 0 ? { places } : {}),
    // kostely, mola, lomy a mosty – vchody pro cesty ke stavbám; ves bez nich beze změny
    ...(structures.length > 0 ? { structures } : {}),
  };
}

/**
 * Půda pro chůzi vsi: za povodně bez brodů (`withClosedFordsWalk`), s mosty, poli a stěnami
 * opevnění – chodec jimi jde jen branou (fortifications.md – Brány).
 */
function villageWalkGround(
  landscape: Landscape,
  village: PathVillage,
  closed: boolean,
): WalkGround {
  return withFortWalk(
    withFieldWalk(
      withBridgeWalk(withClosedFordsWalk(walkGroundOf(landscape), closed), village.bridges),
      village.fields,
    ),
    village.fortifications,
  );
}

/**
 * Ves dne pro vozy za povodně (plán mostů – Rozhodnutí plánu 18; Martin 4. 12. 2026 – lávka a hať
 * pod vodou, „Ano“): v dny stojící vody (`villageFordsClosed`) brody zavřené (`fordsClosed` –
 * `withFordsClosed`), pevné cesty bez hatě a lávky (`withFloodedRoads`). Jindy týž objekt. Stálé
 * trasy a roční síť vozů ji nedostávají – voda stojí jen tři dny.
 */
export function withFloodedFords(village: PathVillage, closed: boolean): PathVillage {
  if (!closed) return village;
  return {
    ...village,
    fordsClosed: true,
    ...(village.roads ? { roads: withFloodedRoads(village.roads, true) } : {}),
  };
}

/**
 * Stojící mosty vsi pro síť cest (bridges.md; Rozhodnutí plánu 14) – jen konce. Rozestavěný most
 * (`Construction.bridge`) ani stržený (`goneDay`) nepřevede.
 */
export function villagePathBridges(state: Pick<VillageState, 'bridges'>): PathBridge[] {
  return (state.bridges ?? []).flatMap((b) => (b.goneDay === undefined ? [{ ends: b.ends }] : []));
}

/**
 * Opevnění vsi pro síť cest (fortifications.md – Obvod, Brány): stěny a brány blokujících úseků
 * (`fortWalls` – stojící úseky i celý obvod běžící stavby); opevnění bez blokujícího úseku
 * (mezery, průlomy, nehotové úseky zrušené stavby) vynechá.
 */
export function pathFortificationsOf(
  state: Pick<VillageState, 'fortifications'> & { readonly constructions: readonly FortWorkRef[] },
  geo: Pick<Landscape, 'size' | 'cellSizeM'>,
): PathFortification[] {
  return (state.fortifications ?? []).flatMap((fort) => {
    const walls = fortWalls(geo, fort, fortRunningWork(state, fort.id));
    return walls.walls.length > 0 ? [{ id: fort.id, ...walls }] : [];
  });
}

/**
 * Klíč opevnění pro mapy tras (`routeMapKey`, `villageBlockedAt`): jen co mění
 * stěny (`fortWalls`) – body obvodu, druh (tvar obvodu pro polohu bran), blokující úseky s druhem pásu
 * (`fortBlockingSegments`) a brány. Ne den dokončení, průběh stavby ani stav úseků, který
 * blokování nemění – dokončení úseku klíč nezmění (Martin 6. 11. 2026). Ves bez opevnění null –
 * klíče vsí bez opevnění se nemění.
 */
/** Klíč pásu kusu dílu s branou (`FortBlockingSegment.parts`) – druh a val vně; neblokuje `-`. */
function partBandKey(p: FortPartBand | null): string {
  if (p === null) return '-';
  return `${p.kind}${p.outside === undefined ? '' : `o${p.outside.outM}/${p.outside.inM}`}`;
}

export function fortLayoutKey(
  state: Pick<VillageState, 'fortifications'> & { readonly constructions: readonly FortWorkRef[] },
): string | null {
  const forts = state.fortifications ?? [];
  if (forts.length === 0) return null;
  return JSON.stringify(
    forts.map((f) => [
      f.id,
      f.kind,
      f.points
        ? f.points.map((p) => `${p[0]},${p[1]}`).join(';')
        : [f.grid ?? null, (f.cells ?? []).map((c) => `${c.x},${c.y}`).join(';')],
      fortBlockingSegments(f, fortRunningWork(state, f.id))
        .map(
          (s) =>
            `${s.index}:${s.kind}${s.gone === undefined ? '' : `:${s.gone}`}${
              // val vně hradby – pás sahá ven a dovnitř podle hradby (jen u něj, klíče beze změny)
              (s.outside === undefined ? '' : `:o${s.outside.outM}/${s.outside.inM}`) +
              // kusy dílu s branou s vlastní hradbou (jen u nich, klíče beze změny)
              (s.parts === undefined
                ? ''
                : `:${partBandKey(s.parts.before)}/${partBandKey(s.parts.after)}`)
            }`,
        )
        .join(','),
      // klešťová brána přidá ramena a uličku (`pincerWalls`) – jen u ní, klíče beze změny
      f.gates.map((g) => `${g.segment}@${g.offsetM}${pincerBlocks(g) ? ':p' : ''}`).join(','),
    ]),
  );
}

/**
 * Držené cesty vsi v den `day` (building-paths.md – Pravidlo 3): klíče stojících staveb, stavební
 * práce, vchody hotových staveb (starší cesty bez `to`) a úseky ve vylepšení a zemské stezky.
 */
function villageHeldRoads(
  state: VillageState,
  roads: VillageRoads,
  day: number,
  landscape: Landscape,
): Set<number> {
  return heldRoadIds(roads, {
    standing: standingBuildingKeys(state),
    sites: new Set(state.constructions.map((c) => c.id)),
    entrances: villageEntrances(pathVillageOf(state, day, landscape)).filter((e) => e.built),
    fixed: fixedRoadIds(state.constructions, state.trails),
  });
}

/**
 * Sčet cest do začátku dne `day` (mutuje stav; building-paths.md – Pravidlo 3): od posledního sčtu
 * (`settledDay`, u starší vsi den vyšlapanosti) přičte provoz ke stavbám (`VillageRoutes.visits` –
 * `accrueVisits`) a stav cest z držení (`settleRoadCondition` – cesta ke stojící stavbě je plná,
 * ostatní zarůstá podle druhu); držení se posuzuje dnes za celý interval. Volá se 1. dne v měsíci
 * a před přepočtem návštěv, takže dopočet po kouscích dá totéž.
 */
export function settleVillageRoads(state: VillageState, day: number, landscape: Landscape): void {
  const roads = state.roads;
  if (!roads) return;
  const from = roads.settledDay ?? (roads as VillageRoads & LegacyRoadFields).wear?.day ?? day;
  // dvě vsi na jedné mapě: provoz každé vsi se sčítá od jejího vlastního dne sčtu (`visitsDay`,
  // vlastní část stavu) – sdílený `settledDay` posouvá ten, kdo sčítá první, a druhé vsi by
  // provoz za interval propadl; stav cest (funkce mapy) se řídí sdíleným dnem. Jediná ves
  // `visitsDay` nemá (stav i zlatý otisk beze změny).
  if (state.mapShare !== undefined) {
    const visitsFrom = roads.visitsDay ?? Math.min(from, state.lastDay + 1);
    if (visitsFrom < day) accrueVisits(roads, state.routes?.visits ?? [], day - visitsFrom);
    roads.visitsDay = Math.max(visitsFrom, day);
    if (from < day) settleCondition(state, roads, from, day, landscape);
    roads.settledDay = Math.max(from, day);
    return;
  }
  if (from >= day) {
    roads.settledDay = from;
    return;
  }
  accrueVisits(roads, state.routes?.visits ?? [], day - from);
  settleCondition(state, roads, from, day, landscape);
  roads.settledDay = day;
}

/** Stav cest z držení za interval `[from, day)` (jen když ves nějaké cesty má). */
function settleCondition(
  state: VillageState,
  roads: VillageRoads,
  from: number,
  day: number,
  landscape: Landscape,
): void {
  if (roads.roads.length === 0) return;
  const held = villageHeldRoads(state, roads, day, landscape);
  settleRoadCondition(roads, state.constructions, state.trails, held, from, day);
}

/**
 * Neprůchodná plocha hotových staveb ve vsi (paths.md – Stavba přes cestu): pozemek, ohrada,
 * hřbitov, okrsek svatyně, dům – buňky mřížky chodců bez cesty (`Infinity`), kde terén sám
 * průchodný je; branka plot neuzavírá. Bez vsi null. Staví mřížku sítě pěšin (jednou za měsíc).
 */
export function villageBlockedAt(
  state: VillageState,
  day: number,
  landscape: Landscape,
): ((x: number, z: number) => boolean) | null {
  // neprůchodné dělají jen stavby, ploty a úpravy terénu (`villageGrid`) – klíč jsou jen ony (části
  // `walkLayoutKey` a zemní práce vozových cest), ne pole, sady, les, cesty ani stáda: ty chůzi jen
  // zdraží a mění se skoro každý měsíc. Okno mřížky leží na mřížce krajiny (`pathWindowFor`), takže
  // větší okno buňky staveb neposune
  const k = buildingLayoutParts(state);
  const key = JSON.stringify([
    k.dwellings,
    k.sites,
    k.cemeteries,
    k.sacred,
    k.pens,
    k.kilns,
    k.floors,
    state.roads?.earthworks ?? [],
    ...[fortLayoutKey(state)].filter((f) => f !== null),
    // zemnice uhlířů u milířů – ves bez nich beze změny
    ...(k.camps === null ? [] : [`camps:${k.camps}`]),
  ]);
  const last = lastBlocked.get(landscape);
  if (last?.key === key) return last.blocked;
  const blocked = computeBlockedAt(state, day, landscape);
  lastBlocked.set(landscape, { key, blocked });
  return blocked;
}

/** Poslední neprůchodná plocha vsi pro krajinu a otisk rozložení (jedna ves na krajinu). */
const lastBlocked = new WeakMap<
  Landscape,
  { key: string; blocked: ((x: number, z: number) => boolean) | null }
>();

function computeBlockedAt(
  state: VillageState,
  day: number,
  landscape: Landscape,
): ((x: number, z: number) => boolean) | null {
  const village = pathVillageOf(state, day, landscape);
  const bounds = villagePathBounds(village, landscape);
  if (!bounds) return null;
  return gridBlockedAt(village, pathTerrainOf(landscape, pathWindowFor(landscape, bounds)));
}

/**
 * Neprůchodná plocha staveb vsi `village` v terénu okna (`villageBlockedAt`; náhled zásahu stavby
 * do cest – `plannedBlockedAt`): buňka mřížky chodců bez cesty, kde terén sám průchodný je; mimo
 * okno false.
 */
export function gridBlockedAt(
  village: PathVillage,
  terrain: PathTerrain,
): (x: number, z: number) => boolean {
  // pole, sady, vinice, les a cesty jen mění cenu průchodných buněk – bez nich táž neprůchodná
  // plocha
  const fenced: PathVillage = {
    ...village,
    fields: [],
    orchards: [],
    woods: [],
    roads: [],
    ...(village.vineyards ? { vineyards: [] } : {}),
  };
  const grid = villageGrid({ village: fenced, terrain }, villageBuildings(village).all);
  return (x, z) => {
    const i = Math.round((x - grid.originX) / grid.cellM);
    const j = Math.round((z - grid.originZ) / grid.cellM);
    if (i < 0 || j < 0 || i >= grid.width || j >= grid.height) return false;
    const c = j * grid.width + i;
    return !Number.isFinite(grid.base[c]!) && Number.isFinite(terrain.cost[c]!);
  };
}

/** Vstup sítě vsi – terén s překážkami k poslednímu 1. 11.; bez obydlí null. */
function villageNetworkInput(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  village: PathVillage,
): PathNetworkInput | null {
  const bounds = villagePathBounds(village, landscape);
  if (!bounds) return null;
  const base = pathTerrainOf(landscape, pathWindowFor(landscape, bounds));
  const terrain = obstacles
    ? withObstacles(base, obstacles, routeObstacleChanges(state, day))
    : base;
  return {
    village,
    terrain,
    ...(obstacles ? { tree: (id: number) => obstaclePosition(obstacles, id) } : {}),
  };
}

/**
 * Mřížka chodců vsi v den `day` (building-paths.md – Pravidlo 1; Chůze po síti): terén s překážkami
 * k poslednímu 1. 11. a stavby vsi jako pro hledání tras (`villageNetworkInput` + `villageGrid`) –
 * ceny buněk jsou skutečný čas chůze. Vrátí i ves pro pěšiny, ze které vznikla;
 * bez obydlí null.
 */
export function villageWalkGrid(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  village: PathVillage = pathVillageOf(state, day, landscape),
): { grid: Grid; village: PathVillage } | null {
  const input = villageNetworkInput(state, day, landscape, obstacles, village);
  if (!input) return null;
  return { grid: villageGrid(input, villageBuildings(village).all), village };
}

/**
 * Klíč mapy tras (paths.md – Stálé trasy, pravidlo 5): krajina je dána, mění ho jen to, co mění
 * ceny buněk pro chůzi a vůz – obydlí a staveniště (poloha, natočení, druh, pozemek), díly polí
 * (políčka – bez stadia), sady, vinice, hřbitovy, posvátná místa, ohrady, les vsi, milíře a zemnice
 * uhlířů u nich, humna, pevné cesty (osa, druh, stupeň, mokřina – olemování je jejich součást; ne
 * stav kusů, provoz ani opuštění),
 * zemní práce (profil, brody, hotové úseky – ne průběh) a pařezy k poslednímu 1. 11.; paseka
 * rozestavěného pole v lese až s dohořením pole (`routeTreesKey`). Neobsahuje stadia dílů, lidi,
 * stáří spojení, stáda, práci dne, den ani obilné jámy – k jámě chodí ves zřídka a pěšina k ní
 * nevznikne, trasa k nové jámě se najde s nejbližším přepočtem z jiného důvodu (Martin 9. 11.
 * 2026; mřížka převážení jámy nenese – `cellsAround` jen čte průchodnost). Vrací rovnou otisk
 * (`walkLayoutHash` proudu klíče, 16 šestnáctkových číslic).
 */
export function routeMapKey(state: VillageState, day: number): string {
  const k = walkLayoutParts(state);
  const fort = fortLayoutKey(state);
  const bridges = villagePathBridges(state);
  // proud otisku: text + 0x1f, seznam = jeho texty + 0x1e (oddělovače mimo text klíče – různé
  // klíče dají různé proudy); stejný proud jako včera dá stejný otisk bez počítání po znacích
  // (porovnání řetězců je rychlé)
  const list = (items: readonly string[]): string =>
    items.length > 0 ? `${items.join('\x1f')}\x1f\x1e` : '\x1e';
  const text = (value: string): string => `${value}\x1f`;
  const stream =
    list(k.dwellings) +
    list(k.sites) +
    list(k.parts) +
    list(k.orchards) +
    list(k.cemeteries) +
    text(k.sacred) +
    text(k.roads ?? '-') +
    list(k.pens) +
    list(k.woods) +
    text(k.kilns ?? '-') +
    text(k.floors ?? '-') +
    text(earthworksKey(state)) +
    text(routeTreesKey(state, day)) +
    // opevnění (fortifications.md – Brány) – proud vsi bez opevnění beze změny
    (fort === null ? '' : text(fort)) +
    // zemnice uhlířů u milířů (workshops.md) – proud vsi bez nich beze změny
    (k.camps === null ? '' : text(`camps:${k.camps}`)) +
    // vinice (wine.md) – proud vsi bez nich beze změny
    (k.vineyards === null ? '' : text(`vineyards:${k.vineyards}`)) +
    // stojící mosty (bridges.md) – proud vsi bez nich beze změny
    (bridges.length === 0 ? '' : text(`bridges:${bridgesKey(bridges)}`));
  const known = mapKeyDigests.get(stream);
  if (known !== undefined) {
    mapKeyDigests.delete(stream);
    mapKeyDigests.set(stream, known);
    return known;
  }
  const digest = walkLayoutHash(stream);
  if (mapKeyDigests.size >= MAP_KEY_DIGESTS) {
    mapKeyDigests.delete(mapKeyDigests.keys().next().value!);
  }
  mapKeyDigests.set(stream, digest);
  return digest;
}

/**
 * Otisky posledních proudů klíče mapy tras (`routeMapKey`; mapa se mění jen občas – vsi se
 * dopočítávají po dnech). Jen zrychlení – otisk je funkce proudu.
 */
const mapKeyDigests = new Map<string, string>();
const MAP_KEY_DIGESTS = 4;

/**
 * Zemní práce pro klíč mapy: profil, brody, konce úseků a které jsou hotové, zrušení – ne průběh
 * (`manDays`), který se mění každý den stavby a mapu tras nepřepočítává (výkon). Profil se určí se
 * založením zemních prací (`RoadEarthwork.profile` – jen ke čtení, nové zemní práce = nové id),
 * proto v klíči stačí id, počet bodů a konce osy – ne celý profil (u Vlkova 83 % klíče).
 */
function earthworksKey(state: VillageState): string {
  return (state.roads?.earthworks ?? [])
    .map((e) => {
      const a = e.profile[0];
      const b = e.profile[e.profile.length - 1];
      const ends = a && b ? `${a.x},${a.z}>${b.x},${b.z}` : '';
      return `${e.id}:${e.profile.length}@${ends}:${(e.fords ?? []).join(',')}:${e.pieces
        .map((p) => `${p.toM}${p.builtDay === null ? '' : '*'}`)
        .join(',')}:${JSON.stringify(e.bypassed ?? [])}:${e.abandonedDay === undefined ? '' : 'x'}`;
    })
    .join('|');
}

/**
 * Klíč obsazenosti (paths.md – Stálé trasy, pravidlo 5): obydlené domácnosti, ohrady se zvířaty
 * (do prázdné se krmit nechodí) a otevřené obilné jámy. Trasy nehledá – stálé trasy vedou ze všech
 * hotových obydlí ke všem stavbám (`establishedVillage`), změna je jen převáží
 * (`VillageRoutes.placesKey`; Martin 31. 10. 2026).
 */
export function routePlacesKey(state: VillageState): string {
  const occupied = [...new Set(state.people.map((p) => p.dwellingId))].sort((a, b) => a - b);
  const stocked = [...stockedPenIds(state)].sort((a, b) => a - b);
  const open = openGrainPits(state)
    .map((p) => p.id)
    .sort((a, b) => a - b);
  return `${occupied.join(',')}|${stocked.join(',')}|${open.join(',')}`;
}

/** Poslední 1. 11. nejvýš v den `day` – k němu vstupují do mapy tras pařezy a mladé stromy. */
export function routeTreesDay(day: number): number {
  const { year } = dateOfDayIndex(day);
  const november = dayIndexOf({ year, month: 11, day: 1 });
  if (november <= day) return november;
  // před prvním 1. 11. světa – den před jeho začátkem (žádné kácení)
  return dateOfDayIndex(0).year === year ? -1 : dayIndexOf({ year: year - 1, month: 11, day: 1 });
}

/**
 * Stav vsi pro mapu tras – kácení jen do posledního 1. 11. (`routeTreesDay`), paseka
 * rozestavěného pole v lese jako les (`clearingRouteObstacles`).
 */
function treesAtCut(state: VillageState, cut: number): VillageState {
  const own = withoutHiddenChanges(state, clearingRouteObstacles(state));
  const felled = own.felledTrees?.filter((f) => f.day <= cut);
  return {
    ...own,
    ...(felled ? { felledTrees: felled } : {}),
  };
}

/**
 * Změny překážek pro mapu tras (paths.md – Stálé trasy, pravidlo 5): pokácené stromy a mladé
 * stromy k poslednímu 1. 11. – mapa se s kácením nemění den po dni; paseka pole v lese zůstane
 * lesem, dokud pole celé nedohoří (forest.md – Klučení lesa pro pole – trasy).
 */
export function routeObstacleChanges(state: VillageState, day: number): ObstacleChanges {
  const cut = routeTreesDay(day);
  return obstacleChangesAt(treesAtCut(state, cut), cut);
}

/**
 * Část klíče mapy za překážky: kácení do posledního 1. 11. a změny bez dne (počty) – bez paseky
 * rozestavěného pole v lese (`clearingRouteObstacles`), takže se klíč změní až s dohořením pole.
 */
function routeTreesKey(state: VillageState, day: number): string {
  const cut = routeTreesDay(day);
  const own = withoutHiddenChanges(state, clearingRouteObstacles(state));
  const felled = (own.felledTrees ?? []).filter((f) => f.day <= cut).length;
  const cleared = (own.clearedObstacles ?? []).length;
  // stromy u cest jsou součást cesty (Martin 31. 10. 2026) – jejich sázení mapu nemění
  return `${felled > 0 ? cut : ''}:${felled}:${cleared}:${state.roads?.swath?.length ?? 0}`;
}

/** Části klíče mapy tras (`routeMapKey`) – stavby a ploty bere i neprůchodná plocha vsi. */
interface WalkLayoutParts {
  dwellings: string[];
  sites: string[];
  parts: string[];
  orchards: string[];
  cemeteries: string[];
  sacred: string;
  roads: string | null;
  pens: string[];
  woods: string[];
  kilns: string | null;
  /** Zemnice uhlířů u milířů (workshops.md); bez nich null. */
  camps: string | null;
  floors: string | null;
  /** Vinice (wine.md) – čtverce jako sad; bez nich null. */
  vineyards: string | null;
}

function walkLayoutParts(state: VillageState): WalkLayoutParts {
  // natočená pole, sady a les z nich nesou mřížku (fields.md – Natočené stavby) – klíč starých
  // vsí se nemění; mřížka pole se do klíče převede jednou za pole (týž text)
  const grids = fieldGrids(state);
  const fieldTurn = new Map<number, string>();
  const turnOf = (fieldId: number): string => {
    let key = fieldTurn.get(fieldId);
    if (key === undefined) {
      key = turned(grids.get(fieldId));
      fieldTurn.set(fieldId, key);
    }
    return key;
  };
  const parts = state.parts.map(
    (p) => `${p.id}:${p.cell ? `${p.cell.x},${p.cell.y}${turnOf(p.fieldId)}` : ''}`,
  );
  // `surface` se po založení lesa nemění (povrch dílu při založení) – do klíče nepatří
  const woods = villageWoods(state).map((w) => `${w.cell.x},${w.cell.y}${turned(w.grid)}`);
  const orchards = villageOrchards(state).map(standKey);
  const vineyards = villageVineyards(state).map(standKey);
  const roads = state.roads?.roads ?? [];
  return {
    ...buildingLayoutParts(state),
    parts,
    orchards,
    roads: roads.length > 0 ? roadsKey(roads) : null,
    woods,
    vineyards: vineyards.length > 0 ? vineyards.join('|') : null,
  };
}

/** Výsadba po čtvercích (sad, vinice) v klíči: id, mřížka natočené výsadby a políčka čtverců. */
function standKey(o: {
  id: number;
  grid?: SquareGrid;
  squares: readonly { cell: TileCell }[];
}): string {
  return `${o.id}${turned(o.grid)}:${o.squares.map((s) => `${s.cell.x},${s.cell.y}`).join(';')}`;
}

/** Mřížka natočené stavby v klíči (bez mřížky prázdný text). */
function turned(grid: SquareGrid | undefined): string {
  return grid ? `@${gridKey(grid)}` : '';
}

/** Části klíče s ploty – obydlí s pozemky, hřbitovy, ohrady (`walkLayoutParts`). */
function fenceLayoutParts(
  state: VillageState,
): Pick<WalkLayoutParts, 'dwellings' | 'cemeteries' | 'pens'> {
  const at = (p: Position): string => `${p.x},${p.z},${p.rotation}`;
  const dwellings = state.dwellings.map(
    (d) =>
      `${d.id}:${d.type}${d.workshop ? `/${d.workshop.craft}` : ''}:${at(d.position)}:${d.plot ? `${d.plot.cell.x},${d.plot.cell.y}${d.plot.yard ? `+${d.plot.yard.x},${d.plot.yard.y}` : ''}${d.plot.square ? `@${d.plot.square.x},${d.plot.square.z},${d.plot.square.rotation}` : ''}` : ''}${d.plainShape ? ':plain' : ''}`,
  );
  // zakládaný hřbitov a rozšíření ve stavbě – branka se počítá z hotových čtverců (paths.md –
  // Vchody); u hotového hřbitova klíč beze změny
  const cemeteries = villageCemeteries(state).map(
    (c) =>
      `${c.id}${turned(c.grid)}:${c.squares.map((s) => `${s.cell.x},${s.cell.y}${s.constructionId === undefined ? '' : 'p'}`).join(';')}${c.builtDay === null ? ':-' : ''}`,
  );
  const pens = villagePens(state).map(
    (p) =>
      `${p.id}:${penCells(p)
        .map((c) => `${c.x},${c.y}`)
        .join(';')}${turned(p.grid)}:${p.builtDay === null ? 0 : 1}`,
  );
  return { dwellings, cemeteries, pens };
}

/**
 * Části klíče se stavbami a ploty – bez polí, sadů, lesa a cest (neprůchodná plocha vsi –
 * `villageBlockedAt`).
 */
function buildingLayoutParts(
  state: VillageState,
): Omit<WalkLayoutParts, 'parts' | 'orchards' | 'roads' | 'woods' | 'vineyards'> {
  const at = (p: Position): string => `${p.x},${p.z},${p.rotation}`;
  const sites = state.constructions.flatMap((c) =>
    c.position !== null && (c.kind === 'dwelling' || c.kind === 'idol' || c.kind === 'shrine')
      ? [
          `${c.id}:${c.kind}${c.craft ? `/${c.craft}` : ''}:${at(c.position)}${c.plainShape ? ':plain' : ''}`,
        ]
      : [],
  );
  const sacred = [
    (state.sacredOaks ?? []).map((o) => o.id).join(','),
    (state.groves ?? []).map((g) => g.id).join(','),
    (state.sacredBuildings ?? []).map((b) => b.id).join(','),
  ].join('|');
  const kilns = villageKilnPoints(state);
  const camps = burnerCampSites(state);
  const floors = (state.threshingFloors ?? []).map((f) => ({
    id: f.id,
    position: f.position,
    built: f.builtDay !== null,
  }));
  return {
    ...fenceLayoutParts(state),
    sites,
    sacred,
    kilns: kilns.length > 0 ? kilnsKey(kilns) : null,
    camps: camps.length > 0 ? campsKey(camps) : null,
    floors: floors.length > 0 ? threshingFloorsKey(floors) : null,
  };
}

/**
 * Středy milířů uhlířů vsi (crafts.md – Milíř u skácených buků) – samostatné stavby; milíř bez
 * polohy (ves bez vrstvy překážek) se nepočítá.
 */
export function villageKilnPoints(
  state: Pick<VillageState, 'dwellings'>,
): { x: number; z: number; burnerId: number }[] {
  return state.dwellings.flatMap((d) =>
    workshopKilns(d.workshop).flatMap((k) =>
      k.site ? [{ x: k.site.x, z: k.site.z, burnerId: d.id }] : [],
    ),
  );
}

/**
 * Otisk klíče (mapa tras a místa – `VillageState.walkLayoutKey`, pastvina, místa práce) – ve
 * stavu vsi se drží jen on (16 šestnáctkových číslic, dvě nezávislé 32bitové FNV-1a), ne celý klíč
 * (u Vlkova 37 kB). Shoda otisků = shoda klíčů (náhodná shoda 1 : 2^64).
 */
export function walkLayoutHash(key: string): string {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 15);
  }
  return `${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}`;
}

/** Dveře obydlí vsi včetně rozestavěných (`dwelling:<id>`, `site:<id stavby>`) – odtud se chodí. */
function walkDoors(village: PathVillage): (PathPoint & { key: string })[] {
  return villageEntrances(village).filter(
    (e) => e.key.startsWith('dwelling:') || e.key.startsWith('site:'),
  );
}

/**
 * Otisk mapy chůze (`VillageState.walkLayoutKey` – building-paths.md, Chůze po síti; jeden otisk
 * pro trasy i vzdálenosti – návrh Clauda): mapa tras (`routeMapKey` – stavby, pole, sady, vinice,
 * cesty, opevnění, mosty, pařezy k 1. 11.), místa bez stavění (místo pro vodu, lesní místo,
 * rudiště, hliniště – `villagePlacePoints`) a verze tras (`WALK_VERSION`). Obsazenost ani obilné
 * jámy v něm nejsou.
 */
export function walkKeyOf(state: VillageState, day: number): string {
  const places = villagePlacePoints(state)
    .map((p) => `${p.key}@${p.x},${p.z}`)
    .join(';');
  return walkLayoutHash(`${routeMapKey(state, day)}|${places}|${WALK_VERSION}`);
}

/**
 * Sítě chůze v paměti podle stavu vsi (objektu – v dopočtu `advanceVillage` týž po celý kousek):
 * otisk mapy, povodeň a den, krajina a vrstva překážek. Jen zrychlení – síť je funkce stavu a dne.
 * Otisk mapy nenese všechno, z čeho síť vzniká (opuštěné kusy cest, stadia dílů, pařezy jen
 * počtem), proto paměť není po krajinách: dvě vsi v jedné krajině (testy trhu a karavan) se
 * stejným otiskem by v týž den dostaly síť té, která se počítala dřív – dopočet po dnech střídavě
 * by dal jiný stav než po kouscích (plán cest ke stavbám, Úloha 13 – oprava).
 */
const walkNets = new WeakMap<
  VillageState,
  {
    key: string;
    landscape: Landscape;
    obstacles: ObstacleLayer | null;
    net: VillageWalkNet | null;
  }
>();

/**
 * Síť chůze vsi v den `day` (building-paths.md – Chůze po síti, pravidla 6 a 7): mřížka chodců
 * (`villageWalkGrid`), mapa posledních kusů, graf os živých cest a chůze po síti od dveří obydlí
 * a rozestavěných obydlí (`walkNetOf` – dům bez cesty posledním kusem k síti, Otázka 8 plánu). Za
 * povodně (`closed`) brody zavřené – v mřížce, na osách cest i v chůzi rovně (Rozhodnutí plánu
 * mostů 18). V paměti podle vsi, otisku mapy (`walkKeyOf`), povodně a dne. Bez obydlí null.
 */
export function villageWalkNet(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  closed: boolean,
  village?: PathVillage,
): VillageWalkNet | null {
  const key = `${walkKeyOf(state, day)}|${closed ? 1 : 0}|${day}`;
  const known = walkNets.get(state);
  if (
    known &&
    known.key === key &&
    known.landscape === landscape &&
    known.obstacles === obstacles
  ) {
    return known.net;
  }
  const net = computeWalkNet(state, day, landscape, obstacles, closed, village);
  walkNets.set(state, { key, landscape, obstacles, net });
  return net;
}

/**
 * Odhad chůze ve vsi v den `day` po síti cest (building-paths.md – pravidlo 6): kácení dřeva
 * staveb, opevnění, rudiště, milíř, náplav, zemská stezka – z bodu posledním kusem k síti, po síti
 * a posledním kusem k cíli (`pointWalk`). Síť chůze (`villageWalkNet`, bez povodně – odhad jako
 * dřív bez ní) až při první chůzi. Lesní místo vsi (`forest`): klády, které hromada nedá, se kácí
 * od něj (`planWoodFrom`; Martin 5. 12. 2026 – lesní místo pro dříví na topení i klády pro stavbu).
 * Ves bez obydlí po pevných cestách a rovně (`roadWalk`). `source` – odkud vzít síť chůze (pohled
 * na ves ji drží v paměti procesu podle krajiny a otisku mapy – web `viewNetWalk`).
 */
export function villageNetWalk(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  source: () => VillageWalkNet | null = () =>
    villageWalkNet(state, day, landscape, obstacles, false),
): Walk {
  let net: VillageWalkNet | null | undefined;
  const netOf = (): VillageWalkNet | null => (net === undefined ? (net = source()) : net);
  let roads: Walk | undefined;
  const walk: Walk = (from, targets) => {
    const n = netOf();
    if (n) return pointWalk(n, from, targets);
    roads ??= roadWalk(state.roads?.roads ?? [], walkGroundOf(landscape));
    return roads(from, targets);
  };
  const place = state.places?.find((p) => p.kind === 'forest');
  if (!place) return walk;
  const at = { x: place.x, z: place.z };
  const forest = {
    at,
    walk: (targets: readonly PathPoint[]): number[] => {
      const n = netOf();
      return n
        ? placeWalk(n, at, targets)
        : targets.map((t) => groundWalkLength(walkGroundOf(landscape), at, t));
    },
  };
  return Object.assign(walk, { forest });
}

/** `villageWalkNet` bez paměti – síť přesně z dnešního stavu (`villageRoadTraffic`). */
function computeWalkNet(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  closed: boolean,
  village?: PathVillage,
): VillageWalkNet | null {
  const flooded = withFloodedFords(village ?? pathVillageOf(state, day, landscape), closed);
  const walk = villageWalkGrid(state, day, landscape, obstacles, flooded);
  const live = (state.roads?.roads ?? []).filter((r) => !r.abandoned && r.points.length >= 2);
  const net = walk
    ? walkNetOf(
        walk.grid,
        villageWalkGround(landscape, flooded, closed),
        withFloodedRoads(live, closed),
        walkDoors(flooded),
      )
    : null;
  return net;
}

/**
 * Vzdálenosti chůze od nejbližších dveří k bodům `targets` (m, building-paths.md – Chůze po síti):
 * po síti cest a posledním kusem z buňky bodu (`unitWalk`); bod, kam mřížka chodců nedojde (mimo
 * její okno), po síti a rovně (`beyondWalk`); nedosažitelný bod Infinity. Bez obydlí null. Seč
 * přirozených luk (hay.ts – `planMowing`) podle ní řadí louky.
 */
export function walkDistancesTo(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  targets: readonly PathPoint[],
): number[] | null {
  // za povodně přes zavřené brody jen mostem (Rozhodnutí plánu 18)
  const net = villageWalkNet(state, day, landscape, obstacles, villageFordsClosed(state, day));
  if (!net) return null;
  return targets.map((t) => {
    const walk = unitWalk(net, cellsAround(net.grid, t, 0))?.m ?? beyondWalk(net, t);
    return Number.isFinite(walk) ? Math.floor(walk * WALK_ROUNDING) / WALK_ROUNDING : Infinity;
  });
}

/**
 * Verze tras a měření chůze v otisku – po změně toho, jak se trasy hledají (stálé trasy a práce
 * dne nad nimi – paths.md, Stálé trasy), po přidání nové vzdálenosti (voda – `waterWalkM`) nebo
 * rychlosti (stromy u cest – `Road.lined`), po změně tvaru domů a po odstupu od plotů (paths.md –
 * Odstup od plotu, `routes-v5`), po dvoru dílny (pěšina obejde pec a jámu – `routes-v6`) a po
 * trasách ze všech staveb bez ohledu na obsazenost a olemování podle míst na stromy (`routes-v7` –
 * Martin 31. 10. 2026), po odhadu chůze s lesem a objížďkou přes brod (`routes-v8` – paths.md,
 * Odhad vzdáleností), po zrušení tras k práci dne (`routes-v9` – Stálé trasy, pravidlo 5) a po
 * napojení chůze na síť jen v nejbližším bodě každé pěšiny (`routes-v10` – Odhad vzdáleností) a po humnu a milíři jako stálých cílech tras (`routes-v11` – Stálé trasy, pravidlo 5) a po brodech
 * na mělčinách potoka a řeky (`routes-v12` – landscape.md, Brod na každé mapě s potokem), po
 * chůzi přes vodu jen brodem (`routes-v13` – paths.md, Odhad vzdáleností, Jen brodem) a po
 * vzdálenostech práce po síti cest a posledním kusem s místy v otisku (`routes-v14` –
 * building-paths.md, pravidla 6 a 7) a po chůzi k dílu mimo okno mřížky a místech nejblíž vsi
 * (`routes-v15` – building-paths.md, Díl za okrajem okna, Místo nejblíž vsi – díly označené
 * nedosažitelné se přeměří, lesní místo daleko od domů se posune) a po návštěvách staveb ze sítě
 * místo uložených tras domácností (`routes-v16` – building-paths.md, pravidlo 7) a po opravě
 * chůze k dílu u vody a za okrajem okna (`routes-v17` – building-paths.md, Výkon) se vsi uložené
 * dřív přepočítají hned při dalším dni, ne až při změně mapy (jednou – pak otisk sedí).
 */
export const WALK_VERSION = 'routes-v17';

/**
 * Domácnosti a skupiny cest stálé části (bez práce dne – paths.md, Stálé trasy, pravidlo 5) nad
 * mřížkou chodců `grid`: s `established` každé hotové obydlí obydlené, ohrada se zvířaty a jáma
 * otevřená (`establishedVillage` – dosah návštěv se tak mění jen s mapou); s `errands` i pochůzky
 * pro vodu a dřevo. Bez pastvy (mění se se stadii dílů).
 */
function stableTrips(
  village: PathVillage,
  grid: Grid,
  obstacles: ObstacleLayer | null,
  established: boolean,
  errands: boolean,
): { homes: ReturnType<typeof households>; groups: TripGroup[] } {
  const stable = stableVillage(village);
  const v = established ? establishedVillage(stable) : stable;
  const { dwellings: buildings } = villageBuildings(village);
  const homes = households(v, grid, buildings);
  const input = {
    village: v,
    ...(obstacles ? { tree: (id: number) => obstaclePosition(obstacles, id) } : {}),
  };
  const groups = [
    ...(errands ? errandGroups(false, v, grid, homes) : []),
    ...tripGroups(input, grid, homes, buildings),
  ].filter((g) => g.to !== 'pasture');
  return { homes, groups };
}

/**
 * Mřížka chodců pro převážení návštěv po krajinách: otisk mapy chůze a vrstva překážek. Váhy berou
 * z mřížky jen průchodnost (brána domácnosti, buňky cíle), a ta se mění jen s mapou – jen
 * zrychlení, s novou mřížkou vyjde totéž (jako dřív převážení tras), i s mřížkou jiné vsi téže
 * krajiny se stejným otiskem (na rozdíl od sítě chůze – `walkNets`).
 */
const visitGrids = new WeakMap<
  Landscape,
  { key: string; obstacles: ObstacleLayer | null; grid: Grid }
>();

/**
 * Dosah návštěv (`VillageRoutes.reach`) při změně otisku mapy: kdo ke které stavbě dojde po síti
 * a posledním kusem (`visitReach` nad vsí, kde je každé hotové obydlí obydlené a ohrada se
 * zvířaty; za povodně jako bez ní). Seřazený po klíči stavby, obydlí vzestupně; bez obydlí prázdný.
 */
function villageReach(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  mapKey: string,
  village: PathVillage,
): [string, number[]][] {
  const net = villageWalkNet(state, day, landscape, obstacles, false, village);
  if (!net) return [];
  visitGrids.set(landscape, { key: mapKey, obstacles, grid: net.grid });
  const { homes, groups } = stableTrips(village, net.grid, obstacles, true, false);
  return [...visitReach(net, homes, groups)]
    .map(([key, ids]): [string, number[]] => [key, [...ids].sort((a, b) => a - b)])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

/**
 * Návštěvy staveb vsi (`VillageRoutes.visits` – abandonment.md, Opuštěné stavby; building-paths.md,
 * pravidlo 7): cesty za den ke stavbám z dnešních vah domácností (`stableTrips` – lidé, obsazenost,
 * stáří spojení) jen z obydlí v dosahu `reach` (uložený se změnou mapy – obsazenost a 1. den
 * v měsíci jen převáží, nic se nehledá; jako dřív uložené trasy). Bez obydlí prázdné.
 */
function villageVisits(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  mapKey: string,
  village: PathVillage,
  reach: readonly (readonly [string, readonly number[]])[],
): [string, number][] {
  const known = visitGrids.get(landscape);
  let grid = known?.key === mapKey && known.obstacles === obstacles ? known.grid : null;
  if (!grid) {
    grid = villageWalkGrid(state, day, landscape, obstacles, village)?.grid ?? null;
    if (!grid) return [];
    visitGrids.set(landscape, { key: mapKey, obstacles, grid });
  }
  const { homes, groups } = stableTrips(village, grid, obstacles, false, false);
  return visitTrips(homes, groups, new Map(reach.map(([key, ids]) => [key, new Set(ids)])));
}

/** Trasy vsi pro otisk `key` z dne `day` s dosahem (i prázdným) a návštěvami (prázdné se neukládají). */
function routesOf(
  day: number,
  key: string,
  placesKey: string,
  reach: [string, number[]][],
  visits: [string, number][],
): VillageRoutes {
  return {
    day,
    key,
    placesKey,
    reach,
    ...(visits.length > 0 ? { visits } : {}),
  };
}

/**
 * Provoz cest za den ze sítě chůze (`Road.traffic` – roční kontrola cest, roads.md – Vylepšení
 * cesty; návrh Clauda, plán cest ke stavbám – Úloha 13): stálé cesty domácností (`stableTrips`
 * s pochůzkami – pro vodu k místu pro vodu, pro dřevo k lesnímu místu, chybí-li místo, k nejbližší
 * vodě či okraji lesa) po síti cest (`networkRoadTraffic`). Za povodně jako bez ní. Po id cesty; ves bez
 * obydlí nebo cesty prázdné.
 */
export function villageRoadTraffic(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
): Map<number, number> {
  const village = pathVillageOf(state, day, landscape);
  // síť z dnešního stavu, ne z paměti dne: během dne se mění, co otisk mapy nenese (opuštěné kusy
  // cest, díly) – síť z dřívějška téhož dne by dala provoz závislý na kouscích dopočtu
  const net = computeWalkNet(state, day, landscape, obstacles, false, village);
  if (!net?.graph) return new Map();
  const { homes, groups } = stableTrips(village, net.grid, obstacles, false, true);
  const placeOf = (kind: 'water' | 'forest'): number[] | null => {
    const place = state.places?.find((p) => p.kind === kind);
    return place ? cellsAround(net.grid, place, ENTRANCE_REACH_M) : null;
  };
  const water = placeOf('water');
  const forest = placeOf('forest');
  const placed = groups.map((g) => {
    const cells = g.errand === 'water' ? water : g.errand === 'wood' ? forest : null;
    return cells ? { ...g, sources: cells } : g;
  });
  return networkRoadTraffic(net, homes, placed);
}

/**
 * Vzdálenosti chůze po síti cest (mutuje stav – building-paths.md, Chůze po síti, pravidla 6 a 7):
 * díly pole (`FieldPart.walkDistanceM`), čtverce sadů (`OrchardSquare.walkDistanceM`) a vinic
 * (`VineyardSquare.walkDistanceM`) od nejbližších dveří, palivo k lesnímu místu
 * (`Dwelling.forestWalkM`), voda k místu pro vodu (`Dwelling.waterWalkM`) a rudiště a hliniště od
 * dveří dílny (`OreSite.walkM`). S nimi návštěvy staveb (`VillageRoutes.visits` – `villageVisits`;
 * trasy domácností se nehledají ani neukládají – building-paths.md, pravidlo 7):
 *
 * - otisk mapy (`walkKeyOf` – stavby a pole od postavení po zánik, pevné cesty, místa, opevnění,
 *   mosty, pařezy k 1. 11.; obilné jámy ne – Martin 9. 11. 2026) se počítá denně a jiný otisk
 *   přepočítá vzdálenosti i návštěvy týž den (Otázka 9 plánu – Martin: „ano, hned“);
 * - jiná obsazenost (`routePlacesKey`) návštěvy hned přepočte (dosah se nemění – nic se nehledá);
 * - 1. dne v měsíci se návštěvy přepočtou (lidé, stáda, stáří spojení);
 * - za povodně (zavřené brody) se vzdálenosti přeměří v den, kdy voda přijde a kdy opadne.
 *
 * Olemování pevných cest se určí s postavením nebo vylepšením cesty (`lineRoads`). Ve stavu jen
 * otisky (`walkLayoutHash`). Dny přepočtu určuje stav, ne kousky dopočtu.
 */
export function refreshWalkDistances(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
): void {
  const steps = refreshWalkDistancesSteps(state, day, landscape, obstacles);
  for (;;) {
    if (steps.next().done) return;
  }
}

/**
 * `refreshWalkDistances` po krocích: zastaví se mezi hledáním sítě, tras a vzdáleností, aby
 * volající mohl dát přestávku (server – dlouhý dopočet neblokuje ostatní požadavky). Výsledek je
 * týž.
 */
export function* refreshWalkDistancesSteps(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
): Generator<void, void, void> {
  const routes = state.routes;
  // měsíční převážení 1. dne v měsíci
  const monthly = dateOfDayIndex(day).day === 1;
  lineRoads(state);
  // otisk mapy denně – jiná mapa se přepočítá hned (Otázka 9 plánu – Martin: „ano, hned“)
  const key = walkKeyOf(state, day);
  // za povodně zavřené brody (plán mostů – Rozhodnutí plánu 18): stálé trasy se kvůli třem dnům
  // vody nemění, vzdálenosti chůze k práci ano – v den, kdy voda přijde a kdy opadne
  const closed = villageFordsClosed(state, day);
  const floodTurn = closed !== villageFordsClosed(state, day - 1);
  if (routes && state.walkLayoutKey === key && routes.key === key) {
    // obsazenost (nastěhování, vyhnání stáda, otevřená jáma) jen převáží – nic se nehledá
    const placesKey = walkLayoutHash(routePlacesKey(state));
    const moved = routes.placesKey !== placesKey;
    if (monthly || moved) {
      // návštěvy a stav cest do dneška ještě s dosavadními vahami (paths.md)
      settleVillageRoads(state, day, landscape);
      const village = pathVillageOf(state, day, landscape);
      // ves převedená bez dosahu (`walk-network`) – dosah z dnešní sítě
      const reach = routes.reach ?? villageReach(state, day, landscape, obstacles, key, village);
      const visits = villageVisits(state, day, landscape, obstacles, key, village, reach);
      state.routes = routesOf(routes.day, key, placesKey, reach, visits);
    }
    if (!floodTurn) return;
    yield;
    measureWalkDistances(state, day, landscape, obstacles, closed);
    return;
  }
  state.walkLayoutKey = key;
  // návštěvy a stav cest do dneška ještě se starými vahami (paths.md)
  settleVillageRoads(state, day, landscape);
  yield;
  const village = pathVillageOf(state, day, landscape);
  yield;
  measureWalkDistances(state, day, landscape, obstacles, closed, village);
  yield;
  const reach = villageReach(state, day, landscape, obstacles, key, village);
  const visits = villageVisits(state, day, landscape, obstacles, key, village, reach);
  state.routes = routesOf(day, key, walkLayoutHash(routePlacesKey(state)), reach, visits);
}

/** Smaže vzdálenosti chůze (ves bez obydlí – bez sítě chůze). */
function clearWalkDistances(state: VillageState): void {
  for (const p of state.parts) {
    delete p.walkDistanceM;
    delete p.unreachable;
  }
  for (const o of villageOrchards(state)) for (const s of o.squares) delete s.walkDistanceM;
  for (const o of villageVineyards(state)) for (const s of o.squares) delete s.walkDistanceM;
  for (const d of state.dwellings) {
    delete d.forestWalkM;
    delete d.waterWalkM;
  }
}

/**
 * Vzdálenosti chůze k dílům, sadům, vinicím, místům a rudištím po síti cest (část
 * `refreshWalkDistances`, building-paths.md – pravidla 6 a 7): díl, čtverec sadu a vinice = od
 * nejbližších dveří po síti k napojení celku (pole, sad, vinice jako celek), posledním kusem k jeho
 * vstupní buňce a rovně po poli ke středu dílu (`groundWalkLength`), nebo po síti k dílu samému
 * (posledním kusem k jeho okraji a rovně, nebo až do jeho středu) – nejkratší; díl mimo okno
 * mřížky chodců po síti a rovně (`beyondWalk`), nebo přes vstup celku v okně, je-li kratší; voda,
 * palivo, rudiště
 * a hliniště = od dveří obydlí po síti k místu (`doorsTo`). Za povodně (`closed`) přes zavřené
 * brody jen mostem – díl za brodem je ty dny `unreachable` a práce dne jde jinam (Rozhodnutí plánu
 * 18). Bez místa pro vodu, lesního místa se vzdálenost smaže.
 */
function measureWalkDistances(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  closed: boolean,
  village?: PathVillage,
): void {
  const net = villageWalkNet(state, day, landscape, obstacles, closed, village);
  if (!net) {
    clearWalkDistances(state);
    return;
  }
  const path = village ?? pathVillageOf(state, day, landscape);
  const rounded = (walk: number): number => Math.floor(walk * WALK_ROUNDING) / WALK_ROUNDING;
  // napojení na osy cest po buňkách sítě – cesty se během měření nemění (jen zrychlení)
  const attachAt = new Map<number, RoadAttach | null>();
  // chůze od nejbližších dveří k buňkám `cells` – vstupní buňka a m chůze k ní
  const walkTo = (cells: readonly number[]): { entry: PathPoint; m: number } | null => {
    const walk = cells.length > 0 ? unitWalk(net, cells, attachAt) : null;
    return walk
      ? { entry: { x: cellX(net.grid, walk.entry), z: cellZ(net.grid, walk.entry) }, m: walk.m }
      : null;
  };
  // celek (pole, sad, vinice) – vstupní buňka a chůze k ní od nejbližších dveří
  const units = new Map<string, { entry: PathPoint; m: number } | null>();
  const unit = (
    key: string,
    squares: readonly PathSquare[],
  ): { entry: PathPoint; m: number } | null => {
    let known = units.get(key);
    if (known === undefined) {
      const { inside, edge } = squareCellsOf(net.grid, squares);
      known = walkTo([...inside, ...edge]);
      units.set(key, known);
    }
    return known;
  };
  // díl: po síti k napojení celku (pole, sad, vinice) a přes pole od jeho vstupu, nebo po síti
  // k napojení dílu samého a jeho posledním kusem k okraji dílu a rovně ke středu – kratší z obou
  // (velké pole se vstupem na druhém konci, díl za vodou uvnitř celku – návrh Clauda). Úsečka
  // od okraje dílu u vody ke středu může zavadit o vodu a jde pak oklikou přes brod, i když se
  // k dílu dojde suchou nohou – proto i posledním kusem po mřížce chodců až do buňky středu dílu
  // (oprava Úlohy 17 – Cestice, díl 292), nejkratší ze všech. Díl, kam mřížka chodců nedojde
  // (mimo její okno, chůze k němu vede mimo okno), po síti a rovně – `beyondWalk`; díl mimo okno
  // i tehdy, když jeho pole má část v okně (chůze ke vstupu pole v okně může vést oklikou uvnitř
  // okna – Soutok, díl 1092), kratší z obou
  const across = (
    key: string,
    squares: readonly PathSquare[],
    own: PathSquare,
    center: PathPoint,
  ): number => {
    const u = unit(key, squares);
    const whole = u ? u.m + groundWalkLength(net.ground, u.entry, center) : Infinity;
    const middle = cellsAround(net.grid, center, 0);
    if (middle.length === 0) return Math.min(whole, beyondWalk(net, center));
    let walk = whole;
    for (const alone of [unit(`${key}@${own.x},${own.z}`, [own]), walkTo(middle)]) {
      if (alone) walk = Math.min(walk, alone.m + groundWalkLength(net.ground, alone.entry, center));
    }
    return walk === Infinity ? beyondWalk(net, center) : walk;
  };
  const grids = fieldGrids(state);
  const fieldSquares = new Map(path.fields.map((f) => [f.id, f.parts]));
  for (const p of state.parts) {
    if (!p.cell) continue;
    const grid = grids.get(p.fieldId);
    const center = squareCenter(landscape, grid, p.cell);
    const own = square(landscape, p.cell, grid);
    // díl bez pole ve stavu (ručně složená ves) – sám za sebe
    const walk = across(`field:${p.fieldId}`, fieldSquares.get(p.fieldId) ?? [own], own, center);
    // za vodou bez brodu se nedojde (Infinity): díl se označí a neobdělává se; JSON stavu
    // Infinity neuloží (null), proto se nezapisuje
    if (Number.isFinite(walk)) {
      p.walkDistanceM = rounded(walk);
      delete p.unreachable;
    } else {
      p.unreachable = true;
      delete p.walkDistanceM;
    }
  }
  // sady a za nimi vinice (wine.md) – čtverce jako sad; natočené ve své mřížce
  const stands = [
    ...villageOrchards(state).map((o) => ({
      key: `orchard:${o.id}`,
      stand: o,
      squares: path.orchards?.find((q) => q.id === o.id)?.squares ?? [],
    })),
    ...villageVineyards(state).map((o) => ({
      key: `vineyard:${o.id}`,
      stand: o,
      squares: path.vineyards?.find((q) => q.id === o.id)?.squares ?? [],
    })),
  ];
  for (const { key, stand, squares } of stands) {
    for (const s of stand.squares) {
      const own = square(landscape, s.cell, stand.grid);
      const walk = across(key, squares, own, squareCenter(landscape, stand.grid, s.cell));
      if (Number.isFinite(walk)) s.walkDistanceM = rounded(walk);
      else delete s.walkDistanceM;
    }
  }
  // voda a palivo: od dveří obydlí k místu pro vodu a lesnímu místu (building-paths.md –
  // Rozhodnutí Martina, 5. 12. 2026) – přirážka denního minima (population.md – Práce)
  const doorOf = new Map(net.doors.map((d, k) => [d.key, k]));
  const toPlace = (p: PathPoint | undefined): number[] | null =>
    p ? doorsTo(net, cellsAround(net.grid, p, ENTRANCE_REACH_M)) : null;
  const water = toPlace(state.places?.find((p) => p.kind === 'water'));
  const forest = toPlace(state.places?.find((p) => p.kind === 'forest'));
  const walkOf = (to: number[] | null, k: number | undefined): number =>
    to && k !== undefined ? to[k]! : Infinity;
  for (const d of state.dwellings) {
    const k = doorOf.get(`dwelling:${d.id}`);
    const toForest = walkOf(forest, k);
    if (Number.isFinite(toForest)) d.forestWalkM = rounded(toForest);
    else delete d.forestWalkM;
    const toWater = walkOf(water, k);
    if (Number.isFinite(toWater)) d.waterWalkM = rounded(toWater);
    else delete d.waterWalkM;
    // rudiště a hliniště od dveří dílny (crafts.md – Uhlí a ruda kováře); nedosažitelné nechá
    for (const site of [d.workshop?.oreSite, d.workshop?.claySite]) {
      if (!site) continue;
      const walk = walkOf(toPlace(site), k);
      if (Number.isFinite(walk)) site.walkM = Math.round(walk * 100) / 100;
    }
  }
}
/**
 * Ves uložená s trasami domácností (plán cest ke stavbám, Úloha 13 – převod `walk-network`):
 * návštěvy staveb z uložených tras (`VillageRoutes.visits` – součet cest za den tras s `visit`,
 * jako je dosud sčítal sčet cest) a trasy pryč, dřívější otisk vzdáleností chůze
 * `walkDistanceKey` pryč. Další přepočet chůze (jiná `WALK_VERSION`) návštěvy spočítá ze sítě.
 * Jinak týž stav (jednou a idempotentně).
 */
export function withoutStoredRoutes(state: VillageState): VillageState {
  type Legacy = VillageState & {
    walkDistanceKey?: string;
    routes?: VillageRoutes & { list?: { visit?: string; trips: number }[] };
  };
  const old = state as Legacy;
  const list = old.routes?.list;
  if (list === undefined && !('walkDistanceKey' in old)) return state;
  const next: Legacy = { ...old };
  delete next.walkDistanceKey;
  if (old.routes && list !== undefined) {
    const sums = new Map<string, number>();
    for (const r of list) if (r.visit) sums.set(r.visit, (sums.get(r.visit) ?? 0) + r.trips);
    const routes: Legacy['routes'] & object = { ...old.routes };
    delete routes.list;
    if (sums.size > 0) {
      routes.visits = [...sums].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    }
    next.routes = routes;
  }
  return next;
}

/**
 * Ves uložená před stálými trasami nese otisk stadií dílů `walkStages` – smaže se (paths.md –
 * Stálé trasy, pravidlo 5); jinak týž stav (jednou a idempotentně).
 */
export function withoutWalkStages(state: VillageState): VillageState {
  if (!('walkStages' in state)) return state;
  const next = { ...state } as VillageState & { walkStages?: unknown };
  delete next.walkStages;
  return next;
}
