import type { MapSide } from '../../landscape/skeleton/types';
import type { GridCell } from '../../village/people/world-grid';
import { cellDistance } from '../placement';
import { insideWorld } from '../skeleton/world-mask';
import { typicalTravelDays } from '../travel-tempo';
import { createSkeletonCache, type SkeletonCache } from '../skeleton/drainage';
import { type CellFeatures, cellFeatures } from './features';
import {
  type CellGist,
  type CellReport,
  mergeCellReports,
  type ReportSource,
  type ReportVillage,
} from './report';
import { type Route, type RouteEnd, worldRiverRoutes, worldTrailRoutes } from './routes';
import { WORLD_DESCRIPTION } from './rules-description';

// Popis světa po úsecích (world-description.md – Rozhodnutí plánu 6–11): z mapy vsi po stezkách,
// po řece a krajem ke známým místům. Vrací strukturu (úseky, cesty, položky se dny cesty
// a zdrojem), ne text – věty skládá web. Čistá funkce seedu světa, mapy vsi, dne a zpráv rodu:
// výsledek nezávisí na pořadí zpráv. Nese jen to, co rod zjistil (vsi a pána v den zprávy)
// a kostru známých políček – nikdy seed světa, id rodu, lidi, zásoby ani mýto.

/**
 * Nadpis úseku – strana světa („Na sever:“), nebo řeka proti proudu či po proudu; `name` – jméno
 * řeky na mapě vsi (world-skeleton.md – Jména řek), bez jména věty říkají jen „řeka“.
 */
export type DescriptionHeading =
  | { readonly kind: 'side'; readonly side: MapSide }
  | { readonly kind: 'river'; readonly way: 'up' | 'down'; readonly name?: string };

/**
 * Co popis jmenuje (Rozhodnutí plánu 9): ves (jméno, pán v den zprávy, opuštěná), brod, rozcestí,
 * průsmyk na hranici, soutok, místo, kde řeka nebo stezka odchází za hranici světa, a ráz krajiny
 * map okolí vsi. Místo na mapě s řekou nese její jméno (`river`), soutok i jména toků, které se
 * do ní vlévají a končí (`tributaries`); bez jmen věty říkají jen „řeka“.
 */
export type DescriptionPlace =
  | {
      readonly kind: 'village';
      readonly village: ReportVillage;
      readonly lordName: string | null;
      /** Vztah rodu vsi k rodu hráče dnes (`relations` v `describeWorld`); bez vztahu chybí. */
      readonly relation?: HouseRelation;
    }
  | {
      readonly kind: 'ford' | 'junction' | 'gate' | 'confluence' | 'border';
      readonly river?: string;
      readonly tributaries?: readonly string[];
    }
  | { readonly kind: 'gist'; readonly gist: CellGist };

/** Kudy se k místu jde – po stezce, po řece, nebo krajem. */
export type DescriptionVia = 'trail' | 'river' | 'land';

/** Směr od mapy vsi k místu krajem – osm stran větrné růžice. */
export type DescriptionBearing = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export interface DescriptionItem {
  readonly place: DescriptionPlace;
  /** Dny cesty od mapy vsi – `typicalTravelDays` mapy (krajem `cellDistance`). */
  readonly days: number;
  readonly via: DescriptionVia;
  readonly source: ReportSource;
  readonly reportDay: number;
  /** Zpráva starší než WORLD_DESCRIPTION.staleDays – text uvede rok. */
  readonly stale: boolean;
  /** Jen místa krajem: kterým směrem od mapy vsi leží (`bearingOf`). */
  readonly bearing?: DescriptionBearing;
}

export interface DescriptionPath {
  readonly via: DescriptionVia;
  /** Místa v pořadí cesty (krajem podle dní cesty). */
  readonly items: readonly DescriptionItem[];
  /** Větve za rozcestím v pořadí stran N, E, S, W (konec `junction`). */
  readonly branches: readonly DescriptionPath[];
  /** Jak cesta končí (`RouteEnd`); `land` – místa krajem, bez cesty. */
  readonly end: RouteEnd | 'land';
  /** Dny cesty k poslední známé mapě cesty (`Route.reach`), krajem k nejvzdálenějšímu místu. */
  readonly reach: number;
  /** Kam cesta z mapy vsi (větev z rozcestí) vede; krajem a u pramene na mapě vsi null. */
  readonly toward: MapSide | null;
  /**
   * Jen cesta po řece: jméno řeky na poslední známé mapě cesty – po proudu se mění na soutoku
   * s větším tokem (`Route.river`).
   */
  readonly river?: string;
}

export interface DescriptionSection {
  readonly heading: DescriptionHeading;
  readonly paths: readonly DescriptionPath[];
  /** Na téhle straně rod nezná žádnou mapu („Nikdo z nás tam nebyl.“). */
  readonly unknown: boolean;
}

export interface WorldDescription {
  readonly today: number;
  readonly sections: readonly DescriptionSection[];
}

/**
 * Vztah rodu k rodu hráče (world-description.md – Vztah k rodu): vlastní, vazal kdekoli pod ním,
 * pán kdekoli nad ním, nepřítel ve válce. Neutrální rod vztah nemá.
 */
export type HouseRelation = 'own' | 'vassal' | 'lord' | 'enemy';

const SIDES: readonly MapSide[] = ['N', 'E', 'S', 'W'];

const STEP: Readonly<Record<MapSide, readonly [number, number]>> = {
  N: [0, 1],
  E: [1, 0],
  S: [0, -1],
  W: [-1, 0],
};

const keyOf = (cell: GridCell): string => `${cell.x},${cell.y}`;

const neighbour = (cell: GridCell, side: MapSide): GridCell => {
  const [dx, dy] = STEP[side];
  return { x: cell.x + dx, y: cell.y + dy };
};

/** Strana, kam políčko od mapy vsi patří – kvadrant podle |dx| a |dy|, remíza na sever a jih. */
function quadrantOf(home: GridCell, cell: GridCell): MapSide {
  const dx = cell.x - home.x;
  const dy = cell.y - home.y;
  if (Math.abs(dy) >= Math.abs(dx)) return dy > 0 ? 'N' : 'S';
  return dx > 0 ? 'E' : 'W';
}

/** Řeka odtud odtéká za hranici světa, nebo stezka vede za hranici jinudy než průsmykem. */
function leavesWorld(worldSeed: number, cell: GridCell, features: CellFeatures): boolean {
  if (features.river !== null && features.river.downstream === null) return true;
  if (features.gate) return false;
  return features.trailSides.some((side) => !insideWorld(worldSeed, neighbour(cell, side)));
}

/** Místa jednoho políčka v pevném pořadí: vsi (v pořadí založení), kostra, ráz krajiny. */
function placesOf(
  worldSeed: number,
  report: CellReport,
  features: CellFeatures,
  cell: GridCell,
  nearHome: boolean,
  relations: ReadonlyMap<string, HouseRelation>,
): DescriptionPlace[] {
  const places: DescriptionPlace[] = [];
  const settlement = report.settlement;
  for (const village of settlement?.villages ?? []) {
    const relation = settlement?.houseId == null ? undefined : relations.get(settlement.houseId);
    places.push({
      kind: 'village',
      village,
      lordName: settlement?.lordName ?? null,
      ...(relation === undefined ? {} : { relation }),
    });
  }
  // jméno řeky mapy – brod, soutok i rozcestí, průsmyk a hranice u řeky (world-skeleton.md – Jména řek)
  const river = features.river === null ? {} : { river: features.river.name };
  if (features.ford) places.push({ kind: 'ford', ...river });
  if (features.confluence) {
    places.push({ kind: 'confluence', ...river, tributaries: features.tributaries });
  }
  if (features.junction) places.push({ kind: 'junction', ...river });
  if (features.gate) places.push({ kind: 'gate', ...river });
  if (leavesWorld(worldSeed, cell, features)) places.push({ kind: 'border', ...river });
  // ráz krajiny jen u map okolí vsi (vzdálenost 1)
  if (nearHome && report.gist !== undefined) places.push({ kind: 'gist', gist: report.gist });
  return places;
}

/** Stav popisu jedné vsi – zprávy, kostra a mapa vsi. */
interface Describer {
  readonly worldSeed: number;
  readonly home: GridCell;
  readonly today: number;
  readonly cache: SkeletonCache;
  /** Sloučené zprávy po políčkách (klíč `x,y`) – jen políčka uvnitř hranice světa. */
  readonly reports: ReadonlyMap<string, CellReport>;
  /** Vztahy rodů k rodu hráče dnes (id rodu → vztah); do popisu jde jen vztah, ne id. */
  readonly relations: ReadonlyMap<string, HouseRelation>;
}

/**
 * Směr od mapy vsi k políčku (osm stran): přímo na stranu, když odchylka od ní je nejvýš 2 : 5
 * (≈ 22°), jinak úhlopříčně. Jen celočíselné porovnání.
 */
export function bearingOf(home: GridCell, cell: GridCell): DescriptionBearing {
  const dx = cell.x - home.x;
  const dy = cell.y - home.y;
  const ns = dy > 0 ? 'N' : 'S';
  const ew = dx > 0 ? 'E' : 'W';
  if (5 * Math.abs(dx) <= 2 * Math.abs(dy)) return ns;
  if (5 * Math.abs(dy) <= 2 * Math.abs(dx)) return ew;
  return `${ns}${ew}`;
}

/** Položky políčka (mapy bez místa nedají nic – jen se započítají do dní cesty). */
function itemsAt(
  d: Describer,
  cell: GridCell,
  days: number,
  via: DescriptionVia,
  features: CellFeatures,
): DescriptionItem[] {
  const report = d.reports.get(keyOf(cell));
  if (report === undefined) return [];
  const stale = d.today - report.day > WORLD_DESCRIPTION.staleDays;
  const nearHome = cellDistance(d.home, cell) === 1;
  const bearing = via === 'land' ? { bearing: bearingOf(d.home, cell) } : {};
  return placesOf(d.worldSeed, report, features, cell, nearHome, d.relations).map((place) =>
    Object.freeze({
      place: Object.freeze(place),
      days,
      via,
      source: report.source,
      reportDay: report.day,
      stale,
      ...bearing,
    }),
  );
}

/** Cesta po stezce nebo po řece jako cesta popisu – položky v pořadí kroků, větve za rozcestím. */
function routePath(d: Describer, route: Route): DescriptionPath {
  const via: DescriptionVia = route.via === 'trail' ? 'trail' : 'river';
  const items = route.steps.flatMap((step) => itemsAt(d, step.cell, step.days, via, step.features));
  return Object.freeze({
    via,
    items: Object.freeze(items),
    branches: Object.freeze(route.branches.map((branch) => routePath(d, branch))),
    end: route.end,
    reach: route.reach,
    toward: route.leaves,
    ...(route.river === undefined ? {} : { river: route.river }),
  });
}

/**
 * Místa krajem na jedné straně – známá políčka kvadrantu, která žádná cesta nepopsala, podle dní
 * cesty (`cellDistance`), remíza podle (x, y). Null, když tam nic jmenovat nejde.
 */
function landPath(
  d: Describer,
  cells: readonly GridCell[],
  visited: ReadonlySet<string>,
): DescriptionPath | null {
  const items = cells
    .filter((cell) => !visited.has(keyOf(cell)))
    .map((cell) => ({ cell, days: typicalTravelDays(cellDistance(d.home, cell)) }))
    .sort((a, b) => a.days - b.days || a.cell.x - b.cell.x || a.cell.y - b.cell.y)
    .flatMap(({ cell, days }) =>
      itemsAt(d, cell, days, 'land', cellFeatures(d.worldSeed, cell, d.cache)),
    );
  if (items.length === 0) return null;
  return Object.freeze({
    via: 'land',
    items: Object.freeze(items),
    branches: Object.freeze([]),
    end: 'land',
    reach: items[items.length - 1]!.days,
    toward: null,
  });
}

/**
 * Úsek řeky `name` (jméno na mapě vsi); `route` chybí jen proti proudu, když mapa vsi je pramenem
 * (konec `source`).
 */
function riverSection(
  d: Describer,
  way: 'up' | 'down',
  name: string,
  route: Route | undefined,
  first: GridCell | null,
): DescriptionSection {
  const path: DescriptionPath =
    route === undefined
      ? Object.freeze({
          via: 'river',
          items: Object.freeze([]),
          branches: Object.freeze([]),
          end: 'source',
          reach: 0,
          toward: null,
          river: name,
        })
      : routePath(d, route);
  return Object.freeze({
    heading: Object.freeze({ kind: 'river', way, name }),
    paths: Object.freeze([path]),
    // první mapu proti proudu či po proudu rod nezná (za hranicí nikdo nebyl, ale není co znát)
    unknown: first !== null && insideWorld(d.worldSeed, first) && !d.reports.has(keyOf(first)),
  });
}

/**
 * Popis světa z mapy vsi `home` podle zpráv rodu (Rozhodnutí plánu 7): napřed strany se stezkou
 * (N, E, S, W – stezka i místa krajem pod jedním nadpisem), pak řeka proti proudu a po proudu
 * (má-li mapa vsi řeku kostry), pak ostatní strany. Každá strana je v popisu vždy; `unknown`, když
 * v jejím kvadrantu rod nezná žádnou mapu. Každé políčko se popíše jednou – napřed stezky, pak
 * řeka, pak krajem. Stejné zprávy v jiném pořadí dají týž popis.
 */
export function describeWorld(input: {
  worldSeed: number;
  home: GridCell;
  today: number;
  reports: readonly CellReport[];
  /** Vztahy rodů k rodu hráče dnes (`relationsOf`); bez nich popis vztah nezná. */
  relations?: ReadonlyMap<string, HouseRelation>;
}): WorldDescription {
  const { worldSeed, home, today } = input;
  const reports = new Map<string, CellReport>();
  // sloučení po políčkách – seřazené podle (x, y), nezávislé na pořadí zpráv
  for (const report of mergeCellReports([], input.reports)) {
    if (insideWorld(worldSeed, report.cell)) reports.set(keyOf(report.cell), report);
  }
  const d: Describer = {
    worldSeed,
    home,
    today,
    cache: createSkeletonCache(worldSeed),
    reports,
    relations: input.relations ?? new Map(),
  };
  const known = new Set(reports.keys());
  const visited = new Set<string>();
  const trails = worldTrailRoutes(worldSeed, home, known, visited, d.cache);
  const rivers = worldRiverRoutes(worldSeed, home, known, visited, d.cache);

  const quadrants: Record<MapSide, GridCell[]> = { N: [], E: [], S: [], W: [] };
  for (const report of reports.values()) {
    if (report.cell.x === home.x && report.cell.y === home.y) continue;
    quadrants[quadrantOf(home, report.cell)].push(report.cell);
  }
  const sideSection = (side: MapSide): DescriptionSection => {
    const paths = trails.filter((r) => r.leaves === side).map((r) => routePath(d, r));
    const land = landPath(d, quadrants[side], visited);
    if (land !== null) paths.push(land);
    return Object.freeze({
      heading: Object.freeze({ kind: 'side', side }),
      paths: Object.freeze(paths),
      unknown: quadrants[side].length === 0,
    });
  };

  const trailSides = SIDES.filter((side) => trails.some((r) => r.leaves === side));
  const sections = trailSides.map(sideSection);
  const river = cellFeatures(worldSeed, home, d.cache).river;
  if (river !== null) {
    const up = rivers.find((r) => r.via === 'river-up');
    const first = up === undefined ? null : neighbour(home, up.leaves);
    sections.push(riverSection(d, 'up', river.name, up, first));
    // po proudu cesta vede vždy – do dalšího políčka, nebo hned za hranici
    const down = rivers.find((r) => r.via === 'river-down')!;
    sections.push(riverSection(d, 'down', river.name, down, river.downstream));
  }
  for (const side of SIDES) if (!trailSides.includes(side)) sections.push(sideSection(side));
  return Object.freeze({ today, sections: Object.freeze(sections) });
}
