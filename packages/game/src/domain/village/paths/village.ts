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
  StoredRoute,
  TileCell,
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
  computeStableNetworkSteps,
  establishedVillage,
  stableRouteWeights,
  kilnsKey,
  campsKey,
  threshingFloorsKey,
  pathPlotOf,
  villagePathBounds,
  roadsKey,
  type PathLine,
  type PathNetwork,
  type PathPlot,
  type PathPoint,
  type PathSquare,
  type PathNetworkInput,
  type PathFortification,
  type PathVillage,
} from './network';
import {
  PATH_FOREST_EDGE,
  obstaclePosition,
  pathCellM,
  pathTerrainOf,
  pathWindowFor,
  withObstacles,
  type PathTerrain,
} from './terrain';
import {
  groundSpots,
  nearestSpot,
  walkGraph,
  walkGroundOf,
  walkingDistances,
  walkingDistancesSteps,
  walkMemoOf,
  waterWalkDistance,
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
import { standingBuildingKeys, villageEntrances } from './building-entrances';
import { heldRoadIds } from './held-roads';
import { routePaths } from './route-paths';
import { type Grid, villageGrid } from './network-grid';
import { villageBuildings } from './network-search';
import { storedRoutes } from './routes';
import { roadTreeSpeed } from './walk-speed';
import { accrueVisits, settleWear, trafficField, wearMap, wearRevisionKey } from './wear';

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
 * Klíč opevnění pro mapy tras (`routeMapKey`, `fenceLayoutKey`, `villageBlockedAt`): jen co mění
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
 * Poslední síť spočítaná ze stavu vsi – po krajinách. Vstup sítě je celý v otisku vsi pro pěšiny
 * (`pathVillageOf` jako JSON – i odstraněné překážky a den), krajina a vrstva překážek se
 * porovnávají přímo. Seč luk (`walkDistancesTo`) tak ve stejný den po přepočtu vzdáleností chůze
 * (`refreshWalkDistances`) síť nepočítá znovu, když se mezi tím ves pro pěšiny nezměnila.
 */
const lastNetworks = new WeakMap<
  Landscape,
  { obstacles: ObstacleLayer | null; input: string; network: PathNetwork | null }
>();

/** Vyšlapanost vsi, jak ji dopočet právě drží (`wearMap`); bez ní null. */
function villageWear(state: VillageState): ReadonlyMap<number, number> | null {
  const wear = state.roads?.wear;
  return wear ? wearMap(wear) : null;
}

/**
 * Čáry pěšin vsi ze stálých tras se silou z vyšlapanosti (`routePaths`) – pro chůzi (paths.md –
 * Stálé trasy, pravidlo 5).
 */
function villageRouteLines(state: VillageState, cellM: number): PathLine[] {
  return routePaths(state.routes?.list ?? [], villageWear(state) ?? new Map(), cellM);
}

/**
 * Vyšlapanost do začátku dne `day` (paths.md – Vyšlapanost a vznik cesty; mutuje stav): interval
 * od posledního sčtu s provozním polem uložených tras – volá se 1. dne v měsíci a před přepočtem
 * tras (trasy se v intervalu nemění), vždy po `settleVillageRoads`. Bez vyšlapanosti nic; bez tras
 * jen dorůstá tráva.
 */
export function settleVillageWear(state: VillageState, day: number, landscape: Landscape): void {
  const wear = state.roads?.wear;
  if (!wear || wear.day >= day) return;
  const field = trafficField(state.routes ?? { key: '', list: [] }, pathCellM(landscape));
  settleWear(wear, field, wear.day, day);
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
 * (`settledDay`, u starší vsi den vyšlapanosti) přičte provoz ke stavbám z uložených tras
 * (`accrueVisits`) a stav cest z držení (`settleRoadCondition` – cesta ke stojící stavbě je plná,
 * ostatní zarůstá podle druhu); držení se posuzuje dnes za celý interval. Volá se 1. dne v měsíci
 * a před přepočtem tras, takže dopočet po kouscích dá totéž.
 */
export function settleVillageRoads(state: VillageState, day: number, landscape: Landscape): void {
  const roads = state.roads;
  if (!roads) return;
  const from = roads.settledDay ?? roads.wear?.day ?? day;
  if (from >= day) {
    roads.settledDay = from;
    return;
  }
  accrueVisits(roads, state.routes?.list ?? [], day - from);
  if (roads.roads.length > 0) {
    const held = villageHeldRoads(state, roads, day, landscape);
    settleRoadCondition(roads, state.constructions, state.trails, held, from, day);
  }
  roads.settledDay = day;
}

/**
 * Klíč rozložení plotů (obydlí s pozemky, hřbitovy, ohrady – části `walkLayoutKey`) – čáry tras
 * s odstupem od plotů (`routeLine`) se v mezipaměti ověřují i jím, ne jen sadou tras.
 */
export function fenceLayoutKey(state: VillageState): string {
  const k = fenceLayoutParts(state);
  const fort = fortLayoutKey(state);
  return JSON.stringify([k.dwellings, k.cemeteries, k.pens, ...(fort === null ? [] : [fort])]);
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

/**
 * Síť pěšin vsi v den `day` (stejná funkce jako ve scéně). Bez obydlí null. Vrstva překážek
 * přidá kmeny, keře a kameny (bez ní jen terén). Stejný vstup jako minule = táž síť (sdílený
 * objekt – volající ji nemění).
 */
export function villagePathNetwork(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  /** Ves pro pěšiny, kterou už volající spočítal ze stejného stavu a dne. */
  village: PathVillage = pathVillageOf(state, day, landscape),
): PathNetwork | null {
  const steps = villagePathNetworkSteps(state, day, landscape, obstacles, village);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** `villagePathNetwork` po krocích (viz `computePathNetworkSteps`); mezipaměť bez zastavení. */
export function* villagePathNetworkSteps(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  village: PathVillage,
): Generator<void, PathNetwork | null, void> {
  const wear = villageWear(state);
  // vyšlapanost je vstup sítě (slévání tras) – patří do klíče (bez nového kódování)
  const stored = state.roads?.wear;
  // obsazenost domácností, ohrad a jam stálé trasy nemění (`establishedVillage`) – ani klíč
  const input = `${JSON.stringify(establishedVillage(village))}|${stored ? wearRevisionKey(stored) : ''}`;
  const last = lastNetworks.get(landscape);
  if (last && last.obstacles === obstacles && last.input === input) return last.network;
  const network = yield* computeVillageNetworkSteps(
    state,
    day,
    landscape,
    obstacles,
    village,
    wear,
  );
  lastNetworks.set(landscape, { obstacles, input, network });
  return network;
}

/** Vstup sítě vsi – terén s překážkami k poslednímu 1. 11.; bez obydlí null. */
function villageNetworkInput(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  village: PathVillage,
  wear: ReadonlyMap<number, number> | null,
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
    keepRoutes: true,
    ...(wear && wear.size > 0 ? { wear } : {}),
    ...(obstacles ? { tree: (id: number) => obstaclePosition(obstacles, id) } : {}),
  };
}

/**
 * Mřížka chodců vsi v den `day` (building-paths.md – Pravidlo 1; Chůze po síti): terén s překážkami
 * k poslednímu 1. 11. a stavby vsi jako pro hledání tras (`villageNetworkInput` + `villageGrid`),
 * bez vyšlapanosti – ceny buněk jsou skutečný čas chůze. Vrátí i ves pro pěšiny, ze které vznikla;
 * bez obydlí null.
 */
export function villageWalkGrid(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  village: PathVillage = pathVillageOf(state, day, landscape),
): { grid: Grid; village: PathVillage } | null {
  const input = villageNetworkInput(state, day, landscape, obstacles, village, null);
  if (!input) return null;
  return { grid: villageGrid(input, villageBuildings(village).all), village };
}

function* computeVillageNetworkSteps(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  village: PathVillage,
  wear: ReadonlyMap<number, number> | null,
): Generator<void, PathNetwork | null, void> {
  const input = villageNetworkInput(state, day, landscape, obstacles, village, wear);
  yield;
  // stálé trasy posledního kola se ukládají do stavu (`refreshWalkDistances`, `withRoutes`)
  return input ? yield* computeStableNetworkSteps(input) : null;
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

/** Části klíče s ploty – obydlí s pozemky, hřbitovy, ohrady (`fenceLayoutKey`). */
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

/** Polohy obydlí vsi včetně rozestavěných – od nich se měří vzdálenost dílů pole. */
function dwellingOrigins(state: VillageState): Position[] {
  return [
    ...state.dwellings.map((d) => d.position),
    ...state.constructions.flatMap((c) =>
      c.dwellingType !== null && c.position !== null ? [c.position] : [],
    ),
  ];
}

/**
 * Otisk vstupů vzdáleností chůze kromě pěšin (paths.md – Obilné jámy a vzdálenosti chůze, Martin
 * 9. 11. 2026): vše, z čeho se staví graf chůze, půda a cíle v `refreshWalkDistancesSteps`, kromě
 * čar stálých tras (`villageRouteLines`) – verze tras, obydlí (palivo a voda) a rozestavěná obydlí
 * (`dwellingOrigins`), díly polí s políčkem a mřížkou pole (cíle i čtverce `withFieldWalk`), čtverce
 * sadů a vinic, pevné cesty (`roadPieceCost` – osa, stupeň, hať, mokřina a brody, olemování)
 * a opevnění (`withFortWalk` – `fortLayoutKey`). Terén okna, okraj lesa a voda jsou z krajiny.
 * Zarostlý díl (rychlost chůze přes díl ve `withFieldWalk`) v otisku není – jako stadium u mapy
 * tras (Martin 9. 11. 2026: „Ano, vynech je“); zarůstání a vyčištění dílu se do vzdáleností
 * promítne s další změnou otisku. Stejný otisk = stejné vzdálenosti až na pěšiny a zarostlé díly.
 */
function walkDistanceKey(state: VillageState, closed: boolean): string {
  const at = (p: PathPoint): string => `${p.x},${p.z}`;
  const grids = fieldGrids(state);
  const dwellings = state.dwellings.map((d) => `${d.id}:${at(d.position)}`);
  const sites = state.constructions.flatMap((c) =>
    c.dwellingType !== null && c.position !== null ? [at(c.position)] : [],
  );
  const parts = state.parts.flatMap((p) =>
    p.cell ? [`${p.id}/${p.fieldId}:${p.cell.x},${p.cell.y}${turned(grids.get(p.fieldId))}`] : [],
  );
  const orchards = villageOrchards(state).map(standKey);
  const vineyards = villageVineyards(state).map(standKey);
  const bridges = villagePathBridges(state);
  const roads = (state.roads?.roads ?? []).map(
    (r) =>
      `${r.id}:${r.grade}${r.unbridged ? 'u' : ''}:${r.points.map(at).join(';')}:${
        r.ground ? `${r.ground.wet.join(';')}/${r.ground.fords.join(',')}` : ''
      }:${r.lined ? `${r.lined.trees},${r.lined.apples}` : ''}`,
  );
  return walkLayoutHash(
    [
      WALK_VERSION,
      dwellings.join('|'),
      sites.join('|'),
      parts.join('|'),
      orchards.join('|'),
      roads.join('|'),
      fortLayoutKey(state) ?? '-',
      // vinice (wine.md) – otisk vsi bez nich beze změny
      ...(vineyards.length > 0 ? [`vineyards:${vineyards.join('|')}`] : []),
      // stojící mosty (bridges.md) – otisk vsi bez nich beze změny
      ...(bridges.length > 0 ? [`bridges:${bridgesKey(bridges)}`] : []),
      // za povodně zavřené brody (Rozhodnutí plánu 18) – otisk bez povodně beze změny
      ...(closed ? ['fords-closed'] : []),
    ].join('\x1e'),
  );
}

/**
 * Vzdálenosti chůze z obydlí vsi k bodům `targets` (m, paths.md – Pěšiny a práce) – stejná síť
 * a stejné měření jako u dílů pole: po pěšinách a pevných cestách podle stupně, rovně s mokřinou
 * a brody (`walking.ts`). Bez sítě (ves bez obydlí) null. Seč přirozených luk (hay.ts –
 * `planMowing`) podle ní řadí louky.
 */
export function walkDistancesTo(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  targets: readonly PathPoint[],
): number[] | null {
  const village = pathVillageOf(state, day, landscape);
  // pěšiny jsou uložené trasy (`villageRouteLines`) – síť pěšin se kvůli nim nepočítá: byla by
  // null právě bez místa vsi a její krok mřížky je krok terénu pěšin krajiny (týž jako u půdy chůze)
  if (!villagePathBounds(village, landscape)) return null;
  // za povodně přes zavřené brody jen mostem (Rozhodnutí plánu 18)
  const closed = villageFordsClosed(state, day);
  const ground = villageWalkGround(landscape, village, closed);
  const lines = villageRouteLines(state, ground.terrain.cellM);
  const graph = walkGraph(lines, {
    roads: withFloodedRoads(state.roads?.roads ?? [], closed),
    ground,
  });
  // délky rovně z paměti krajiny – tytéž (Trasy v paměti)
  const memo = walkMemoOf(landscape);
  return walkingDistances(graph, dwellingOrigins(state), targets, ground, memo).map(
    (walk) => Math.floor(walk * WALK_ROUNDING) / WALK_ROUNDING,
  );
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
 * na mělčinách potoka a řeky (`routes-v12` – landscape.md, Brod na každé mapě s potokem) a po
 * chůzi přes vodu jen brodem (`routes-v13` – paths.md, Odhad vzdáleností, Jen brodem) se vsi
 * uložené dřív přepočítají hned při dalším dni, ne až při změně mapy (jednou – pak otisk sedí).
 */
export const WALK_VERSION = 'routes-v13';

/**
 * Trasy vsi pro otisk `key` (paths.md – Stálé trasy, pravidlo 5): jen stálé trasy ze sítě bez
 * práce dne – trasy k práci dne se nehledají (Martin 31. 10. 2026).
 */
function routesOf(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  network: PathNetwork | null,
  key: string,
): VillageRoutes {
  // trasy ze všech hotových obydlí ke všem stavbám, cesty za den podle dnešní obsazenosti
  const found = network ? storedRoutes(network) : [];
  const list =
    found.length > 0 ? reweighedList(state, day, landscape, obstacles, found, key) : found;
  return {
    day,
    key,
    list,
    placesKey: walkLayoutHash(routePlacesKey(state)),
  };
}

/**
 * Převáží uložené stálé trasy podle dnešních lidí, stád, obsazenosti a stáří spojení (paths.md –
 * Stálé trasy, pravidlo 5) – buňky tras se nemění, nic se nehledá. Trasa z prázdného obydlí,
 * k prázdné ohradě nebo zavřené jámě dostane 0 cest (a do vyšlapanosti nic nepřidá). Vrátí týž
 * seznam, když se nic nezměnilo.
 */
function reweighRoutes(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  list: StoredRoute[],
  mapKey: string,
): StoredRoute[] {
  // týž seznam týž den a s toutéž obsazeností už převážený (opakovaný přepočet dne – oprava
  // a přestavba cest)
  const mark = `${day}|${mapKey}|${routePlacesKey(state)}`;
  if (WEIGHED.get(list) === mark) return list;
  const next = reweighedList(state, day, landscape, obstacles, list, mapKey);
  WEIGHED.set(next, mark);
  return next;
}

/**
 * Seznamy tras, které už byly v den a pro otisk převážené – jen zrychlení: převážení je čistá
 * funkce stavu a dne, druhé týž den by dalo týž seznam.
 */
const WEIGHED = new WeakMap<StoredRoute[], string>();

function reweighedList(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  list: StoredRoute[],
  mapKey: string,
): StoredRoute[] {
  const village = pathVillageOf(state, day, landscape);
  // mřížka (jen průchodnost – brány a cíle) z dřívějšího převážení téže mapy tras – buňky se
  // znovu nestaví (paths.md – Stálé trasy, pravidlo 5: převážení po trasách). Klíč je dnešní mapa
  // (`mapKey`), ne mapa uložených tras – během měsíce se mohou lišit (přepočet až 1. dne měsíce)
  const key = mapKey;
  const known = WEIGHT_GRIDS.get(landscape);
  const cached = known && known.key === key && known.obstacles === obstacles ? known : null;
  const input = cached
    ? { village, terrain: cached.terrain }
    : villageNetworkInput(state, day, landscape, obstacles, village, null);
  if (!input) return list;
  const { weights, grid } = stableRouteWeights(input, cached?.grid ?? null);
  if (!cached) WEIGHT_GRIDS.set(landscape, { key, obstacles, terrain: input.terrain, grid });
  let changed = false;
  const next = list.map((route) => {
    const w = weights.get(`${route.from}>${route.to}`);
    const trips = w ? Math.round(w.trips * (route.scale ?? 1) * 100) : 0;
    const base = w ? Math.min(trips, Math.round(w.base * 100)) : 0;
    if (trips === route.trips && base === (route.base ?? 0)) return route;
    changed = true;
    const next: StoredRoute = { ...route, trips };
    if (base > 0) next.base = base;
    else delete next.base;
    return next;
  });
  return changed ? next : list;
}

/**
 * Mřížka posledního převážení pro krajinu (jedna ves na krajinu – jako `lastBlocked`): otisk dnešní
 * mapy tras (`routeMapKey` i s verzí tras), vrstva překážek, terén okna a mřížka. Jen zrychlení –
 * průchodnost je funkce mapy tras, takže převážení dá s ní i bez ní totéž.
 */
const WEIGHT_GRIDS = new WeakMap<
  Landscape,
  {
    key: string;
    obstacles: ObstacleLayer | null;
    terrain: PathNetworkInput['terrain'];
    grid: ReturnType<typeof stableRouteWeights>['grid'];
  }
>();

/**
 * Vzdálenosti chůze po pěšinách a pevných cestách (mutuje stav – paths.md, roads.md – Rychlejší
 * chůze): díly pole (`FieldPart.walkDistanceM`), čtverce sadů (`OrchardSquare.walkDistanceM`)
 * a vinic (`VineyardSquare.walkDistanceM`) z nejbližšího obydlí, palivo z obydlí k nejbližšímu
 * okraji lesa (`Dwelling.forestWalkM`) a voda z obydlí k nejbližší vodě (`Dwelling.waterWalkM` –
 * `waterWalkDistance`). S nimi trasy vsi (`VillageState.routes` – paths.md, Stálé trasy,
 * pravidlo 5):
 *
 * - stálé trasy se přepočítají, jen když se změní mapa tras (`routeMapKey` – stavby a pole od
 *   postavení po zánik, pevné cesty, pařezy k 1. 11.; obilné jámy ne – Martin 9. 11. 2026);
 *   obsazenost domácností, ohrad a jam ani stadia dílů nic nehledají (Martin 31. 10. 2026);
 * - vzdálenosti chůze s nimi, jen když se změní i jejich otisk bez pěšin (`walkDistanceKey` –
 *   obydlí, pole, sady, vinice, pevné cesty, opevnění; Martin 9. 11. 2026), jinak zůstanou;
 * - změna mapy tras během měsíce se projeví až 1. dne dalšího měsíce – za všechny změny najednou,
 *   do té doby se chodí po staré mapě (Martin 8. 11. 2026); hned jen ves bez platných tras (nová,
 *   starší uložení) a s `now` (oprava a přestavba cest – trasy po nové síti hned);
 * - jiná obsazenost (`routePlacesKey`) stálé trasy hned převáží (`reweighRoutes`) – nic se nehledá;
 * - 1. dne v měsíci se stálé trasy převáží (lidé, stáda, stáří spojení – `reweighRoutes`);
 * - trasy k práci dne a na pastvu se nehledají – pěšiny ke kácení, na paseku, louky a pastvu
 *   vznikají jen ze stálých tras (Martin 31. 10. 2026: „ano“).
 *
 * Olemování pevných cest se určí s postavením nebo vylepšením cesty (`lineRoads`). Ve stavu jen
 * otisky (`walkLayoutHash`). Chůze rovně počítá mokřinu a brody (`walkGroundOf`). Dny přepočtu
 * určuje stav, ne kousky dopočtu.
 */
export function refreshWalkDistances(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  now = false,
): void {
  const steps = refreshWalkDistancesSteps(state, day, landscape, obstacles, now);
  for (;;) {
    if (steps.next().done) return;
  }
}

/**
 * `refreshWalkDistances` po krocích: zastaví se mezi hledáním sítě, tras, grafu chůze, vzdáleností
 * k dílům a obydlím, aby volající mohl dát přestávku (server – dlouhý dopočet neblokuje ostatní
 * požadavky). Výsledek je týž.
 */
export function* refreshWalkDistancesSteps(
  state: VillageState,
  day: number,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
  now = false,
): Generator<void, void, void> {
  const routes = state.routes;
  // měsíční převážení 1. dne v měsíci
  const monthly = dateOfDayIndex(day).day === 1;
  lineRoads(state);
  // otisk mapy tras jen, když je potřeba (jen zrychlení – výsledek týž): 1. dne v měsíci, s `now`,
  // u neplatných tras a jako klíč mřížky převážení při změně obsazenosti – jindy se nepoužije
  let mapKey: string | undefined;
  const keyOf = (): string =>
    (mapKey ??= walkLayoutHash(`${routeMapKey(state, day)}|${WALK_VERSION}`));
  // platné trasy staré mapy: změna mapy počká na 1. den dalšího měsíce (Martin 8. 11. 2026) – den
  // přepočtu určuje kalendář, ne kousky dopočtu
  const valid = routes !== undefined && routes.key === state.walkLayoutKey;
  // za povodně zavřené brody (plán mostů – Rozhodnutí plánu 18): stálé trasy se kvůli třem dnům
  // vody nemění, vzdálenosti chůze k práci ano – v den, kdy voda přijde a kdy opadne
  const closed = villageFordsClosed(state, day);
  const floodTurn = closed !== villageFordsClosed(state, day - 1);
  if (routes && valid && ((!monthly && !now) || routes.key === keyOf())) {
    // obsazenost (nastěhování, vyhnání stáda, otevřená jáma) jen převáží – nic se nehledá
    const placesKey = walkLayoutHash(routePlacesKey(state));
    const moved = routes.placesKey !== placesKey;
    if (monthly || moved) {
      // návštěvy, stav cest a vyšlapanost do dneška ještě s dosavadními trasami a vahami (paths.md)
      settleVillageRoads(state, day, landscape);
      settleVillageWear(state, day, landscape);
      const list = reweighRoutes(state, day, landscape, obstacles, routes.list, keyOf());
      if (list !== routes.list || moved) state.routes = { ...routes, list, placesKey };
    }
    if (!floodTurn) return;
    const village = pathVillageOf(state, day, landscape);
    // bez místa vsi není síť – vzdálenosti smazal už přepočet tras
    if (!villagePathBounds(village, landscape)) return;
    yield;
    yield* measureWalkDistances(state, landscape, village, pathCellM(landscape), closed);
    return;
  }
  const key = keyOf();
  state.walkLayoutKey = key;
  // návštěvy, stav cest a vyšlapanost do dneška ještě se starými trasami – nové trasy se po
  // vyšlapanosti slévají (paths.md)
  settleVillageRoads(state, day, landscape);
  settleVillageWear(state, day, landscape);
  yield;
  const village = pathVillageOf(state, day, landscape);
  yield;
  const network = yield* villagePathNetworkSteps(state, day, landscape, obstacles, village);
  yield;
  state.routes = routesOf(state, day, landscape, obstacles, network, key);
  if (!network) {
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
    delete state.walkDistanceKey;
    return;
  }
  yield* measureWalkDistances(state, landscape, village, network.traffic.cellM, closed);
}

/**
 * Vzdálenosti chůze k dílům, sadům, vinicím, lesu a vodě (část `refreshWalkDistances` po trasách):
 * jen při jiném otisku (`walkDistanceKey`). Za povodně (`closed`) přes zavřené brody jen mostem –
 * díl za brodem je ty dny `unreachable` a práce dne jde jinam (Rozhodnutí plánu 18).
 */
function* measureWalkDistances(
  state: VillageState,
  landscape: Landscape,
  village: PathVillage,
  cellM: number,
  closed: boolean,
): Generator<void, void, void> {
  // vzdálenosti chůze jen při změně obydlí, polí, sadů, pevných cest nebo opevnění (Martin 9. 11.
  // 2026) – nové pěšiny samy ne; ves bez otisku (uložená dřív) je změří a otisk uloží
  const distanceKey = walkDistanceKey(state, closed);
  if (state.walkDistanceKey === distanceKey) return;
  const ground = villageWalkGround(landscape, village, closed);
  // pěšiny ze stálých tras se silou z vyšlapanosti – tentýž zdroj jako scéna (paths.md – Pěšiny
  // a práce, Stálé trasy, pravidlo 5)
  const lines = villageRouteLines(state, cellM);
  const graph = walkGraph(lines, {
    roads: withFloodedRoads(state.roads?.roads ?? [], closed),
    ground,
  });
  const origins = dwellingOrigins(state);
  const rounded = (walk: number): number => Math.floor(walk * WALK_ROUNDING) / WALK_ROUNDING;
  const parts = state.parts.filter((p) => p.cell !== undefined);
  const grids = fieldGrids(state);
  // sady a za nimi vinice (wine.md) – čtverce jako sad
  const stands = [...villageOrchards(state), ...villageVineyards(state)];
  const squares = stands.flatMap((o) => o.squares);
  // středy čtverců – natočená pole, sady a vinice ve své mřížce (fields.md – Natočené stavby)
  const targets = [
    ...parts.map((p) => squareCenter(landscape, grids.get(p.fieldId), p.cell!)),
    ...stands.flatMap((o) => o.squares.map((s) => squareCenter(landscape, o.grid, s.cell))),
  ];
  // délky rovně z paměti krajiny – úsečky se mezi přepočty opakují (Trasy v paměti)
  const memo = walkMemoOf(landscape);
  yield;
  const walks =
    targets.length > 0 ? yield* walkingDistancesSteps(graph, origins, targets, ground, memo) : [];
  // za vodou bez brodu se nedojde (Infinity – paths.md, Odhad vzdáleností, Jen brodem): díl se
  // označí a neobdělává se; JSON stavu Infinity neuloží (null), proto se nezapisuje
  parts.forEach((p, k) => {
    const walk = walks[k]!;
    if (Number.isFinite(walk)) {
      p.walkDistanceM = rounded(walk);
      delete p.unreachable;
    } else {
      p.unreachable = true;
      delete p.walkDistanceM;
    }
  });
  squares.forEach((s, k) => {
    const walk = walks[parts.length + k]!;
    if (Number.isFinite(walk)) s.walkDistanceM = rounded(walk);
    else delete s.walkDistanceM;
  });
  // palivo: z každého obydlí k nejbližšímu okraji lesa (vzdušnou čarou) chůzí; voda: k nejbližší
  // vodě (paths.md – Pochůzky pro vodu) – přirážka denního minima (population.md – Práce)
  const walk: Walk = (from, to) => walkingDistances(graph, [from], to, ground, memo);
  const edges = groundSpots(ground, PATH_FOREST_EDGE);
  for (const d of state.dwellings) {
    yield;
    const edge = nearestSpot(edges, d.position);
    const forest = edge ? walk(d.position, [edge])[0]! : Infinity;
    if (Number.isFinite(forest)) d.forestWalkM = rounded(forest);
    else delete d.forestWalkM;
    const water = waterWalkDistance(ground, walk, d.position);
    if (water !== null && Number.isFinite(water)) d.waterWalkM = rounded(water);
    else delete d.waterWalkM;
  }
  // otisk až po změření – přerušený dopočet nenechá otisk bez vzdáleností
  state.walkDistanceKey = distanceKey;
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

/**
 * Trasy staré vsi (paths.md – Kdy se trasy počítají a co se ukládá): chybí-li `routes`, nebo
 * platí pro jiný otisk než `walkLayoutKey`, spočítá je při načtení – síť dne `lastDay` bez posunu
 * dne a bez přepočtu chůze (scéna tak trasy má, i když se ves jen zobrazuje). Jinak vrátí týž stav
 * (jednou a idempotentně). Trasy uložené před stálými trasami (jiná `WALK_VERSION` v otisku)
 * přepočítá první den dopočtu (`refreshWalkDistances`) i se vzdálenostmi chůze. Ves bez přepočtu
 * chůze (simulace bez krajiny) nechá být – trasy dostane s prvním přepočtem.
 */
export function withRoutes(
  state: VillageState,
  landscape: Landscape,
  obstacles: ObstacleLayer | null,
): VillageState {
  const key = state.walkLayoutKey;
  if (key === undefined || state.routes?.key === key) return state;
  const day = Math.max(0, state.lastDay);
  const village = pathVillageOf(state, day, landscape);
  const network = villagePathNetwork(state, day, landscape, obstacles, village);
  return { ...state, routes: routesOf(state, day, landscape, obstacles, network, key) };
}
