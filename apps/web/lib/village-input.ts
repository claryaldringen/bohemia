import {
  cleanTake,
  type CraftRaw,
  BAD_YEAR_KINDS,
  FORCED_DISASTER_KINDS,
  type BadYearKind,
  type BridgeKind,
  type ForcedDisasterKind,
  CRAFTS,
  DIRECTIONS,
  PEN_SPECIES,
  PLOT_VARIANTS,
  type Craft,
  type ChurchDims,
  type ChurchType,
  type HouseType,
  type MasonCraft,
  type MasonryCircle,
  type MarketOrder,
  type TradeGoods,
  type TradePeople,
  TRADE_GOODS,
  ARMS_ORDER_GOODS,
  type ArcheryGood,
  type ArmsGood,
  HOUSE_TYPES_BEST_FIRST,
  MASON_CRAFTS,
  type Direction8,
  type FortKind,
  FORT_LEAD_SECTION,
  type WallKind,
  type FortTop,
  type DwellingPlot,
  type LeaveDestination,
  type PenSpecies,
  type BuildableDwellingType,
  type Position,
  type SacredBuildingKind,
  type SquareGrid,
  type TileCell,
  type TimeSkip,
  type UsableStructure,
} from '@bohemia/game';

import type { KnownSceneData } from './scene-routes';

// Ověření tvaru vstupu server actions vsi – data od klienta jsou nedůvěryhodná. Herní pravidla
// (kde smí stavba stát) ověřují až use-casy.

/** Nejvíc čtverců pole, které server vůbec přijme (pravidla povolí méně – MAX_FIELD_CELLS). */
const MAX_RAW_FIELD_CELLS = 5000;
const MAX_RAW_NAME_LENGTH = 200;
const DWELLING_TYPES: readonly BuildableDwellingType[] = [
  'zemnice',
  'polozemnice',
  'vypleteny',
  'srub',
];
const SACRED_KINDS: readonly SacredBuildingKind[] = ['idol', 'shrine'];
const TIME_SKIPS: readonly TimeSkip[] = ['month', 'year', 'decade'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Poloha `{ x, z, rotation }` s konečnými čísly, jinak null. */
export function parsePosition(value: unknown): Position | null {
  if (!isRecord(value)) return null;
  const { x, z, rotation } = value;
  if (!isFiniteNumber(x) || !isFiniteNumber(z) || !isFiniteNumber(rotation)) return null;
  return { x, z, rotation };
}

export function parseDwellingType(value: unknown): BuildableDwellingType | null {
  return DWELLING_TYPES.find((type) => type === value) ?? null;
}

/** Čtverce pole jako pole `{ x, y }` s konečnými čísly (přebytečné klíče zahodí), jinak null. */
export function parseCells(value: unknown): TileCell[] | null {
  if (!Array.isArray(value) || value.length > MAX_RAW_FIELD_CELLS) return null;
  const cells: TileCell[] = [];
  for (const cell of value) {
    if (!isRecord(cell)) return null;
    const { x, y } = cell;
    if (!isFiniteNumber(x) || !isFiniteNumber(y)) return null;
    cells.push({ x, y });
  }
  return cells;
}

/** Políčko `{ x, y }` s konečnými čísly (přebytečné klíče zahodí), jinak null. */
export function parseCell(value: unknown): TileCell | null {
  if (!isRecord(value)) return null;
  const { x, y } = value;
  return isFiniteNumber(x) && isFiniteNumber(y) ? { x, y } : null;
}

export function parseName(value: unknown): string | null {
  return typeof value === 'string' && value.length <= MAX_RAW_NAME_LENGTH ? value : null;
}

/**
 * Vstup založení vsi `{ name, dwelling, fieldCells?, lordName? }` (bez čtverců = bez pole, bez
 * `lordName` vojvoda na jméno čeká – lord.md, Zakladatelé), jinak null.
 */
export function parseFoundVillageInput(value: unknown): {
  name: string;
  dwelling: Position;
  fieldCells: TileCell[];
  yard?: TileCell;
  lordName?: string;
} | null {
  if (!isRecord(value)) return null;
  const name = parseName(value.name);
  const dwelling = parsePosition(value.dwelling);
  const fieldCells = value.fieldCells === undefined ? [] : parseCells(value.fieldCells);
  const lordName = value.lordName === undefined ? undefined : parseName(value.lordName);
  const yard = value.yard === undefined ? undefined : parseCell(value.yard);
  if (name === null || dwelling === null || fieldCells === null || lordName === null) return null;
  if (yard === null) return null;
  return {
    name,
    dwelling,
    fieldCells,
    ...(yard ? { yard } : {}),
    ...(lordName === undefined ? {} : { lordName }),
  };
}

/** Vstup přejmenování vsi `{ name }`, jinak null. */
export function parseRenameVillageInput(value: unknown): { name: string } | null {
  if (!isRecord(value)) return null;
  const name = parseName(value.name);
  return name !== null ? { name } : null;
}

/** Vstup stavby obydlí `{ type, position }`, jinak null. */
export function parsePlaceDwellingInput(
  value: unknown,
): { type: BuildableDwellingType; position: Position; plot?: DwellingPlot } | null {
  if (!isRecord(value)) return null;
  const type = parseDwellingType(value.type);
  const position = parsePosition(value.position);
  if (type === null || position === null) return null;
  if (value.plot === undefined) return { type, position };
  const plot = parsePlot(value.plot);
  return plot !== null ? { type, position, plot } : null;
}

/**
 * Pozemek `{ cell: { x, y }, variant, square? }` – celočíselné políčko, známá varianta a u
 * natočeného pozemku střed a natočení (konečná čísla – násobek 15° ověří use-case), jinak null.
 */
export function parsePlot(value: unknown): DwellingPlot | null {
  if (!isRecord(value) || !isRecord(value.cell)) return null;
  const { x, y } = value.cell;
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  const variant = PLOT_VARIANTS.find((v) => v === value.variant);
  if (!variant) return null;
  const plot: DwellingPlot = { cell: { x: x as number, y: y as number }, variant };
  if (value.square === undefined) return plot;
  const square = parsePosition(value.square);
  return square ? { ...plot, square } : null;
}

/**
 * Natočená mřížka stavby po čtvercích `{ x, z, rotation }` (fields.md – Natočené stavby) –
 * konečná čísla (natočení po 15° ověří use-case); chybí = mřížka krajiny (undefined), jiný tvar
 * null.
 */
export function parseGrid(value: unknown): SquareGrid | undefined | null {
  if (value === undefined) return undefined;
  return parsePosition(value);
}

/** Vstup založení pole `{ cells, grid? }`, jinak null. */
export function parsePlaceFieldInput(
  value: unknown,
): { cells: TileCell[]; grid?: SquareGrid } | null {
  if (!isRecord(value)) return null;
  const cells = parseCells(value.cells);
  const grid = parseGrid(value.grid);
  if (cells === null || grid === null) return null;
  return grid ? { cells, grid } : { cells };
}

/** Vstup založení pohřebiště `{ cells, grid? }` (čtverce jako u pole), jinak null. */
export function parsePlaceCemeteryInput(
  value: unknown,
): { cells: TileCell[]; grid?: SquareGrid } | null {
  return parsePlaceFieldInput(value);
}

/** Vstup založení sadu `{ cells, grid? }` (čtverce jako u pole), jinak null. */
export function parsePlaceOrchardInput(
  value: unknown,
): { cells: TileCell[]; grid?: SquareGrid } | null {
  return parsePlaceFieldInput(value);
}

/** Vstup založení vinice `{ cells, grid? }` (čtverce jako u pole), jinak null. */
export function parsePlaceVineyardInput(
  value: unknown,
): { cells: TileCell[]; grid?: SquareGrid } | null {
  return parsePlaceFieldInput(value);
}

/**
 * Vstup stavby ohrady `{ cells, species, grid? }` – čtverce po políčkách jako hřbitov (i v natočené
 * mřížce) a druh zvířat (oxen.md – Ohrady podle druhu), jinak null. Víc než 4 čtverce odmítne až
 * kontrola umístění s důvodem pro hráče.
 */
export function parsePlacePenInput(
  value: unknown,
): { cells: TileCell[]; species: PenSpecies; grid?: SquareGrid } | null {
  const input = parsePlaceFieldInput(value);
  if (input === null || input.cells.length === 0 || !isRecord(value)) return null;
  // druh ohrady (oxen.md – Ohrady podle druhu); bez údaje skot jako dřívější jediná ohrada
  const species = value.species === undefined ? 'cattle' : value.species;
  const known = PEN_SPECIES.find((s) => s === species);
  return known ? { ...input, species: known } : null;
}

// palisáda s ochozem vzniká jen vylepšením palisády (Hradby a obrana – Druhy) – jako nové opevnění
// ji vstup nepřijme
const FORT_KINDS: readonly FortKind[] = ['fence', 'palisade', 'crib', 'chamber', 'rampart'];
const FORT_TOPS: readonly FortTop[] = ['fence', 'palisade'];

/** Nejvíc bodů obvodu ve vstupu (fortifications.md – Čísla, Body obvodu – strop hlídá server). */
const MAX_FORT_POINTS = 400;

/**
 * Vstup stavby opevnění `{ points, kind }` – body obvodu ve světě `[x, z]` (fortifications.md –
 * Obvod) a druh (Druhy), jinak null. Tvar (ohyb, křížení, plocha) odmítne až kontrola umístění
 * s důvodem pro hráče.
 */
export function parsePlaceFortificationInput(
  value: unknown,
): { points: [number, number][]; kind: FortKind; open?: true } | null {
  if (!isRecord(value) || !Array.isArray(value.points)) return null;
  // otevřená čára (hradba přes šíji) – jen `true`, nic nebo `false` je obvod
  if (value.open !== undefined && typeof value.open !== 'boolean') return null;
  const raw: unknown[] = value.points;
  if (raw.length === 0 || raw.length > MAX_FORT_POINTS) return null;
  const points: [number, number][] = [];
  for (const p of raw) {
    if (!Array.isArray(p) || p.length !== 2) return null;
    const [x, z]: unknown[] = p;
    if (typeof x !== 'number' || typeof z !== 'number') return null;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    points.push([x, z]);
  }
  const kind = FORT_KINDS.find((k) => k === value.kind);
  return kind ? { points, kind, ...(value.open === true ? { open: true as const } : {}) } : null;
}

const WALL_KINDS: readonly WallKind[] = ['fence', 'palisade', 'walkway', 'crib', 'chamber'];

/** Díl, kterým se pozná úsek: celé číslo od 0, nebo zástupný díl úseku před první branou čáry. */
function isSectionSegment(segment: unknown): segment is number {
  return Number.isInteger(segment) && (segment as number) >= FORT_LEAD_SECTION;
}

/**
 * Díl úseku `segment` – celé číslo od 0 (u otevřené hradby i `FORT_LEAD_SECTION`), null či chybí –
 * celé opevnění; jinak undefined.
 */
function parseSectionSegment(segment: unknown): number | null | undefined {
  if (segment === undefined || segment === null) return null;
  return isSectionSegment(segment) ? segment : undefined;
}

/**
 * Vstup vylepšení opevnění `{ fortificationId, work, top? }` – plot na palisádu (`upgrade`), nebo
 * plot či palisáda na val (`top`); s cílovou hradbou `{ fortificationId, target, segment? }`
 * vylepšení úseku s dílem `segment` (null či chybí – „Vylepšit vše“; fortifications.md – Hradby
 * a obrana, Druhy a postup vylepšení). Jinak null.
 */
export function parseUpgradeFortificationInput(value: unknown): {
  fortificationId: number;
  work: 'upgrade' | 'top';
  top?: FortTop;
  target?: WallKind;
  segment?: number | null;
} | null {
  if (!isRecord(value)) return null;
  const fortificationId = parsePositiveInt(value.fortificationId);
  if (fortificationId === null) return null;
  if (value.target !== undefined) {
    const target = WALL_KINDS.find((k) => k === value.target);
    const segment = parseSectionSegment(value.segment);
    if (!target || segment === undefined) return null;
    return { fortificationId, work: 'upgrade', target, segment };
  }
  if (value.work === 'upgrade') return { fortificationId, work: 'upgrade' };
  if (value.work !== 'top') return null;
  if (value.top === undefined) return { fortificationId, work: 'top' };
  const top = FORT_TOPS.find((t) => t === value.top);
  return top ? { fortificationId, work: 'top', top } : null;
}

/**
 * Vstup doplnění valu `{ fortificationId, segment? }` (fortifications.md – Hradby a obrana,
 * Druhy): díl úseku, null či chybí – celé opevnění. Jinak null.
 */
export function parseFortificationRampartInput(
  value: unknown,
): { fortificationId: number; segment: number | null } | null {
  if (!isRecord(value)) return null;
  const fortificationId = parsePositiveInt(value.fortificationId);
  const segment = parseSectionSegment(value.segment);
  if (fortificationId === null || segment === undefined) return null;
  return { fortificationId, segment };
}

/**
 * Vstup vylepšení brány `{ fortificationId, segment, level }` (fortifications.md – Hradby
 * a obrana, Brány): díl s branou a klešťová brána či věž. Jinak null.
 */
export function parseFortificationGateUpgradeInput(
  value: unknown,
): { fortificationId: number; segment: number; level: 'pincer' | 'tower' } | null {
  const gate = parseDemolishFortificationSectionInput(value);
  if (!gate || !isRecord(value)) return null;
  const level = value.level === 'pincer' || value.level === 'tower' ? value.level : null;
  return level ? { ...gate, level } : null;
}

/** Vstup brány opevnění `{ fortificationId, position }` – klik na obvod ve světě, jinak null. */
export function parseAddFortificationGateInput(
  value: unknown,
): { fortificationId: number; position: { x: number; z: number } } | null {
  if (!isRecord(value) || !isRecord(value.position)) return null;
  const fortificationId = parsePositiveInt(value.fortificationId);
  const { x, z } = value.position;
  if (fortificationId === null || !isFiniteNumber(x) || !isFiniteNumber(z)) return null;
  return { fortificationId, position: { x, z } };
}

/**
 * Vstup zboření úseku opevnění `{ fortificationId, segment }` (demolition.md – Opevnění) – díl,
 * na který hráč klikl (od 0); úsek mezi branami dohledá server. Jinak null.
 */
export function parseDemolishFortificationSectionInput(
  value: unknown,
): { fortificationId: number; segment: number } | null {
  if (!isRecord(value)) return null;
  const fortificationId = parsePositiveInt(value.fortificationId);
  const { segment } = value;
  if (fortificationId === null || !isSectionSegment(segment)) return null;
  return { fortificationId, segment };
}

/**
 * Vstup Rozebrat a Zapálit úsek či bránu `{ fortificationId, segment, destroy? }` (demolition.md –
 * Rozebrat a Zapálit): díl jako u zboření úseku, `destroy` true = Zapálit (zničit bez klád), chybí =
 * Rozebrat. Jiné `destroy` nebo špatný díl – null.
 */
export function parseFortDemolitionInput(
  value: unknown,
): { fortificationId: number; segment: number; destroy?: true } | null {
  const target = parseDemolishFortificationSectionInput(value);
  if (!target || !isRecord(value)) return null;
  if (value.destroy === undefined) return target;
  return value.destroy === true ? { ...target, destroy: true } : null;
}

/**
 * Vstup Opustit / Vrátit bránu `{ fortificationId, segment, abandoned }` (demolition.md –
 * Rozhodnutí): díl s branou a `abandoned` true = opustit, false = vrátit. Jinak null.
 */
export function parseAbandonFortificationGateInput(
  value: unknown,
): { fortificationId: number; segment: number; abandoned: boolean } | null {
  const gate = parseDemolishFortificationSectionInput(value);
  if (!gate || !isRecord(value) || typeof value.abandoned !== 'boolean') return null;
  return { ...gate, abandoned: value.abandoned };
}

/**
 * Vstup Zavřít / Otevřít bránu `{ fortificationId, segment, closed }` (fortifications.md – Kdo
 * zavírá bránu): díl s branou a `closed` true = zavřít, false = otevřít. Jinak null.
 */
export function parseSetFortificationGateClosedInput(
  value: unknown,
): { fortificationId: number; segment: number; closed: boolean } | null {
  const gate = parseDemolishFortificationSectionInput(value);
  if (!gate || !isRecord(value) || typeof value.closed !== 'boolean') return null;
  return { ...gate, closed: value.closed };
}

/**
 * Vstup stavby úseku jinudy `{ fortificationId, segment, points, target }` (demolition.md –
 * Rozhodnutí): díl ve zbořeném úseku, body nové trasy `[x, z]` mezi branami (bez konců, i žádný)
 * a hradba nového úseku. Tvar a umístění ověří server s důvodem pro hráče. Jinak null.
 */
export function parseRerouteFortificationSectionInput(value: unknown): {
  fortificationId: number;
  segment: number;
  points: [number, number][];
  target: WallKind;
} | null {
  const section = parseDemolishFortificationSectionInput(value);
  if (!section || !isRecord(value) || !Array.isArray(value.points)) return null;
  const raw: unknown[] = value.points;
  if (raw.length > MAX_FORT_POINTS) return null;
  const points: [number, number][] = [];
  for (const p of raw) {
    if (!Array.isArray(p) || p.length !== 2) return null;
    const [x, z]: unknown[] = p;
    if (!isFiniteNumber(x) || !isFiniteNumber(z)) return null;
    points.push([x, z]);
  }
  const target = WALL_KINDS.find((k) => k === value.target);
  return target ? { ...section, points, target } : null;
}

/**
 * Vstup zastavení otvoru po zbořené bráně `{ fortificationId, segment, target }` (D45) – díl brány
 * a druh z rozcestníku opevnění, jinak null.
 */
export function parseFillFortificationGateGapInput(
  value: unknown,
): { fortificationId: number; segment: number; target: FortKind } | null {
  const gate = parseDemolishFortificationSectionInput(value);
  if (!gate || !isRecord(value)) return null;
  const target = FORT_KINDS.find((k) => k === value.target);
  return target ? { ...gate, target } : null;
}

/** Vstup vylepšení pevné cesty `{ roadId, upgrade }` (roads.md), jinak null. */
export function parseUpgradeRoadInput(
  value: unknown,
): { roadId: number; upgrade: 'improved' } | null {
  if (!isRecord(value)) return null;
  const { roadId, upgrade } = value;
  if (!Number.isInteger(roadId) || (roadId as number) <= 0) return null;
  if (upgrade !== 'improved') return null;
  return { roadId: roadId as number, upgrade };
}

/** Směr stezky (trade.md – 8 směrů), jinak null. */
export function parseDirection(value: unknown): Direction8 | null {
  return DIRECTIONS.find((d) => d === value) ?? null;
}

/** Vstup stavby zemské stezky `{ direction }` (trade.md), jinak null. */
export function parseBuildTrailInput(value: unknown): { direction: Direction8 } | null {
  if (!isRecord(value)) return null;
  const direction = parseDirection(value.direction);
  return direction ? { direction } : null;
}

/** Vstup výsadby jabloní podél pevné cesty `{ roadId }` (roads.md), jinak null. */
export function parsePlantRoadApplesInput(value: unknown): { roadId: number } | null {
  if (!isRecord(value)) return null;
  const { roadId } = value;
  return Number.isInteger(roadId) && (roadId as number) > 0 ? { roadId: roadId as number } : null;
}

/** Vstup stavby modly nebo svatyně `{ kind, position }`, jinak null. */
export function parsePlaceSacredInput(
  value: unknown,
): { kind: SacredBuildingKind; position: Position } | null {
  if (!isRecord(value)) return null;
  const kind = SACRED_KINDS.find((k) => k === value.kind) ?? null;
  const position = parsePosition(value.position);
  return kind !== null && position !== null ? { kind, position } : null;
}

/** Vstup stavby humna `{ position }` (production-chains.md – Humno), jinak null. */
export function parsePlaceThreshingFloorInput(value: unknown): { position: Position } | null {
  if (!isRecord(value)) return null;
  const position = parsePosition(value.position);
  return position !== null ? { position } : null;
}

/** Vstup stavby mostu `{ bridge, x, z, turnDeg }` (bridges.md): druh, klik na vodu a natočení; jinak null. */
export function parsePlaceBridgeInput(
  value: unknown,
): { bridge: BridgeKind; x: number; z: number; turnDeg: number } | null {
  if (!isRecord(value)) return null;
  const bridge = value.bridge === 'wood' || value.bridge === 'stone' ? value.bridge : null;
  const { x, z, turnDeg } = value;
  if (bridge === null) return null;
  if (typeof x !== 'number' || typeof z !== 'number' || typeof turnDeg !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(turnDeg)) return null;
  return { bridge, x, z, turnDeg };
}

const CHURCH_TYPES: readonly ChurchType[] = ['chancel', 'basilica', 'apse', 'rotunda'];

/** Kladné konečné číslo (m), jinak null. */
function parseMeters(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** Rozměry lodi kostela – kruhová (`round`) nebo obdélná (`long`), kladné míry; jinak null. */
export function parseChurchDims(value: unknown): ChurchDims | null {
  if (!isRecord(value)) return null;
  const height = parseMeters(value.height);
  if (height === null) return null;
  if (value.kind === 'round') {
    const diameter = parseMeters(value.diameter);
    return diameter !== null ? { kind: 'round', diameter, height } : null;
  }
  if (value.kind !== 'long') return null;
  const width = parseMeters(value.width);
  const length = parseMeters(value.length);
  return width !== null && length !== null ? { kind: 'long', width, length, height } : null;
}

/** Vstup stavby kostela `{ type, dims, position }` (meze rozměrů ořízne doména), jinak null. */
export function parsePlaceChurchInput(
  value: unknown,
): { type: ChurchType; dims: ChurchDims; position: Position } | null {
  if (!isRecord(value)) return null;
  const { type } = value;
  if (typeof type !== 'string' || !(CHURCH_TYPES as readonly string[]).includes(type)) return null;
  const dims = parseChurchDims(value.dims);
  const position = parsePosition(value.position);
  if (dims === null || position === null) return null;
  return { type: type as ChurchType, dims, position };
}

/**
 * Vstup stavby dvorce `{ position, plot }` – pozemek dvou políček musí mít dvůr (`plot.yard`
 * – celočíselné políčko), jinak null (manor.md – Ves bez dvorce).
 */
export function parsePlaceManorInput(
  value: unknown,
): { position: Position; plot: DwellingPlot } | null {
  if (!isRecord(value)) return null;
  const position = parsePosition(value.position);
  const plot = parsePlot(value.plot);
  if (position === null || plot === null || plot.square || !isRecord(value.plot)) return null;
  const yard = parseCell(value.plot.yard);
  if (yard === null || !Number.isInteger(yard.x) || !Number.isInteger(yard.y)) return null;
  return { position, plot: { ...plot, yard } };
}

/** Vstup nové střechy vyhořelého kostela `{ churchId }` (id kostela – celé kladné), jinak null. */
export function parseRoofChurchInput(value: unknown): { churchId: number } | null {
  if (!isRecord(value)) return null;
  const churchId = parsePositiveInt(value.churchId);
  return churchId !== null ? { churchId } : null;
}

/** Vstup lámání do zásoby `{ outcropId, m3 }` (celá čísla, m³ kladné), jinak null. */
export function parseOrderQuarryingInput(value: unknown): { outcropId: number; m3: number } | null {
  if (!isRecord(value)) return null;
  const { outcropId, m3 } = value;
  if (typeof outcropId !== 'number' || !Number.isSafeInteger(outcropId)) return null;
  if (typeof m3 !== 'number' || !Number.isSafeInteger(m3) || m3 <= 0) return null;
  return { outcropId, m3 };
}

/** Vstup pozvání huti `{ circle }` (adriatický, karolinský okruh), jinak null. */
export function parseInviteLodgeInput(value: unknown): { circle: MasonryCircle } | null {
  if (!isRecord(value)) return null;
  const { circle } = value;
  return circle === 'adriatic' || circle === 'carolingian' ? { circle } : null;
}

/** Vstup pozvání mistra `{ craft }` (obor huti), jinak null. */
export function parseInviteMasterInput(value: unknown): { craft: MasonCraft } | null {
  if (!isRecord(value)) return null;
  const { craft } = value;
  return typeof craft === 'string' && (MASON_CRAFTS as readonly string[]).includes(craft)
    ? { craft: craft as MasonCraft }
    : null;
}

/**
 * Vstup stavby řemeslné dílny `{ craft, position, type? }` (`type` = nadzemní dílna – vypletená
 * nebo roubená, workshops.md; bez něj dnešní dílna), jinak null.
 */
export function parsePlaceWorkshopInput(
  value: unknown,
): { craft: Craft; position: Position; type?: HouseType } | null {
  if (!isRecord(value)) return null;
  const craft = CRAFTS.find((c) => c === value.craft) ?? null;
  const position = parsePosition(value.position);
  if (craft === null || position === null) return null;
  if (value.type === undefined) return { craft, position };
  const type = HOUSE_TYPES_BEST_FIRST.find((t) => t === value.type);
  return type === undefined ? null : { craft, position, type };
}

/**
 * Vstup restartu hry: bez vstupu (obrazovka porážky) = jen po konci hry, `{ abandon: true }`
 * (nabídka hry) = i se živou vsí. Jiný tvar → null.
 */
export function parseRestartGameInput(value: unknown): { abandon: boolean } | null {
  if (value === undefined) return { abandon: false };
  if (!isRecord(value)) return null;
  if (value.abandon === undefined) return { abandon: false };
  return typeof value.abandon === 'boolean' ? { abandon: value.abandon } : null;
}

/** Vstup přeskočení času (vývojový režim) `{ skip: 'month' | 'year' | 'decade' }`, jinak null. */
export function parseSkipTimeInput(value: unknown): { skip: TimeSkip } | null {
  if (!isRecord(value)) return null;
  const skip = TIME_SKIPS.find((s) => s === value.skip);
  return skip === undefined ? null : { skip };
}

/**
 * Vstup vynucení pohromy (vývojový režim – disasters.md, plán P10): `{ kind: 'year', value: druh
 * zlého roku }` nebo `{ kind: 'disaster', value: 'hail' | 'flood' | 'fire' | 'tornado' | 'cattle-plague' | 'plague' | 'locusts' }`, jinak null.
 */
export function parseDevDisasterInput(
  value: unknown,
): { kind: 'year'; value: BadYearKind } | { kind: 'disaster'; value: ForcedDisasterKind } | null {
  if (!isRecord(value)) return null;
  if (value.kind === 'year') {
    const year = BAD_YEAR_KINDS.find((k) => k === value.value);
    return year === undefined ? null : { kind: 'year', value: year };
  }
  if (value.kind === 'disaster') {
    const disaster = FORCED_DISASTER_KINDS.find((k) => k === value.value);
    return disaster === undefined ? null : { kind: 'disaster', value: disaster };
  }
  return null;
}

/** Id vsi – UUID z databáze (jiný řetězec do dotazu vůbec nepustíme), jinak null. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseVillageId(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null;
}

/**
 * Id vsi, ve které hráč jedná – každý vstup akce nad vsí ho nese jako `villageId` (migration.md –
 * Víc vsí jednoho hráče); chybí nebo je neplatné → null.
 */
export function villageIdOf(input: unknown): string | null {
  return isRecord(input) ? parseVillageId(input.villageId) : null;
}

/** Kladné celé číslo (id obydlí, stavby), jinak null. */
function parsePositiveInt(value: unknown): number | null {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : null;
}

/**
 * Vstup pojmenování muže rodu `{ personId, name }` (lord.md – Jména; jestli jméno smí být, ověří
 * use-case), jinak null.
 */
export function parseNameLineManInput(value: unknown): { personId: number; name: string } | null {
  if (!isRecord(value)) return null;
  const personId = parsePositiveInt(value.personId);
  const name = parseName(value.name);
  return personId !== null && name !== null ? { personId, name } : null;
}

/** Vstup povýšení vesničana `{ personId, targetVillageId }` (vassalage.md), jinak null. */
export function parseEnnobleInput(
  value: unknown,
): { personId: number; targetVillageId: string } | null {
  if (!isRecord(value)) return null;
  const personId = parsePositiveInt(value.personId);
  const target = value.targetVillageId;
  return personId !== null && typeof target === 'string' && target.length > 0 && target.length <= 64
    ? { personId, targetVillageId: target }
    : null;
}

/** Vstup příkazu jen s `villageId` (ten čte `villageAction`), jinak null. */
export function parseVillageOnlyInput(value: unknown): Record<string, never> | null {
  return isRecord(value) ? {} : null;
}

/** Vstup křtu vojvody `{}` (jen `villageId`, který čte `villageAction` – christianity.md), jinak null. */
export function parseBaptizeInput(value: unknown): Record<string, never> | null {
  return isRecord(value) ? {} : null;
}

/** Vstup přepínače správce `{ on }` (steward.md), jinak null. */
export function parseSetStewardInput(value: unknown): { on: boolean } | null {
  if (!isRecord(value)) return null;
  return typeof value.on === 'boolean' ? { on: value.on } : null;
}

/** Vstup vyhlášení lovu `{}` (jen `villageId`, který čte `villageAction`), jinak null. */
export function parseDeclareHuntInput(value: unknown): Record<string, never> | null {
  return isRecord(value) ? {} : null;
}

/** Zboží objednávky trhu `{ zboží: celé nezáporné číslo }` (kg nebo kusy), neznámé zboží → null. */
function parseTradeGoods(value: unknown): TradeGoods | null {
  if (value === undefined) return {};
  if (!isRecord(value)) return null;
  const out: TradeGoods = {};
  for (const [good, amount] of Object.entries(value)) {
    if (!(TRADE_GOODS as readonly string[]).includes(good)) return null;
    if (!Number.isInteger(amount) || (amount as number) < 0) return null;
    out[good as keyof TradeGoods] = amount as number;
  }
  return out;
}

/**
 * Vstup výpravy na trh `{ targetVillageId, give, wants, stayDays }` (markets.md – Pravidla 2): jen
 * převede tvar (celá nezáporná čísla, známé zboží, id vsi); pravidla (sklad, lidé, pobyt aspoň den)
 * hlídá jádro. Jinak null.
 */
export function parseMarketExpeditionInput(
  value: unknown,
): { targetVillageId: string; order: MarketOrder } | null {
  if (!isRecord(value)) return null;
  const targetVillageId = parseVillageId(value.targetVillageId);
  const give = parseTradeGoods(value.give);
  const wants = parseTradeGoods(value.wants);
  const { stayDays } = value;
  if (targetVillageId === null || give === null || wants === null) return null;
  if (!Number.isInteger(stayDays) || (stayDays as number) < 0) return null;
  return { targetVillageId, order: { give, wants, stayDays: stayDays as number } };
}

/**
 * Vstup lidí na prodej pro náhled výpravy `{ families, men, women }` (markets.md – Rozhodnutí
 * plánu 3, bod 10): celá nezáporná čísla, jinak null. Kolik jich odejde, spočítá jádro.
 */
export function parseMarketPeopleInput(value: unknown): TradePeople | null {
  if (!isRecord(value)) return null;
  const count = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
  const { families, men, women, slaves } = value;
  if (!count(families) || !count(men) || !count(women)) return null;
  // otroci (plán 5) jsou volitelní – chybí = bez pole; jinak celé nezáporné číslo
  if (slaves === undefined) return { families, men, women };
  return count(slaves) ? { families, men, women, slaves } : null;
}

/**
 * Vstup výpravy pro věci `{ targetId, wants, raw? }` (plán Dobývání budov – Úloha 11): neprázdné id
 * cílové vsi (nejvýš 64 znaků) a objednávka podle `cleanTake` (zboží obchodu a suroviny dílen,
 * kladná konečná množství, kusové celé); jinak null. Jestli ves ve válce má co dát, hlídá jádro.
 */
export function parseFetchPartyInput(
  value: unknown,
): { targetId: string; wants: TradeGoods; raw?: CraftRaw } | null {
  if (!isRecord(value)) return null;
  const { targetId } = value;
  if (typeof targetId !== 'string' || targetId.length === 0 || targetId.length > 64) return null;
  const order = cleanTake({ wants: value.wants, raw: value.raw });
  return order === null ? null : { targetId, ...order };
}

/**
 * Vstup objednávky zbroje u cizích kupců `{ good, amount }` (markets.md – Rozhodnutí plánu 4, bod
 * 15): zbroj a celý nezáporný počet kusů (0 = nic), jinak null. Kam kupci jezdí, hlídá jádro.
 */
export function parseArmsOrderInput(
  value: unknown,
): { good: ArmsGood | ArcheryGood; amount: number } | null {
  if (!isRecord(value)) return null;
  const good = ARMS_ORDER_GOODS.find((g) => g === value.good);
  const { amount } = value;
  if (good === undefined || !Number.isInteger(amount) || (amount as number) < 0) return null;
  return { good, amount: amount as number };
}

/**
 * Vstup tlačítka Domů `{ expeditionId }` (trade.md – Návrat výpravy): id výpravy vsi – celé nezáporné
 * číslo, jinak null. Zda se výprava otočit dá, určuje jádro.
 */
export function parseTurnTripHomeInput(value: unknown): { expeditionId: number } | null {
  if (!isRecord(value)) return null;
  const { expeditionId } = value;
  if (!Number.isInteger(expeditionId) || (expeditionId as number) < 0) return null;
  return { expeditionId: expeditionId as number };
}

/**
 * Vstup nabídky otroků `{ count }` (markets.md – Rozhodnutí plánu 5, bod 8): celý nezáporný počet
 * (0 = nic), jinak null. Kdo jde prodat, určuje jádro.
 */
export function parseSlaveOfferInput(value: unknown): { count: number } | null {
  if (!isRecord(value)) return null;
  const { count } = value;
  if (!Number.isInteger(count) || (count as number) < 0) return null;
  return { count: count as number };
}

/** Vstup zrušení rozestavěné stavby `{ constructionId }`, jinak null. */
export function parseCancelConstructionInput(value: unknown): { constructionId: number } | null {
  if (!isRecord(value)) return null;
  const constructionId = parsePositiveInt(value.constructionId);
  return constructionId !== null ? { constructionId } : null;
}

const USABLE_STRUCTURES: readonly UsableStructure[] = [
  'dwelling',
  'pen',
  'idol',
  'shrine',
  'threshing-floor',
  'grain-pit',
  'orchard',
  'vineyard',
  'cemetery',
  'bridge',
];

/**
 * Vstup opuštění, zbourání a vrácení stavby `{ structure, id }` (demolition.md – Opustit
 * a zbourat): druh obydlí / ohrada / modla / svatyně / humno / obilná jáma / sad / vinice a kladné id, jinak null.
 */
export function parseStructureUseInput(
  value: unknown,
): { structure: UsableStructure; id: number } | null {
  if (!isRecord(value)) return null;
  const structure = USABLE_STRUCTURES.find((s) => s === value.structure);
  const id = parsePositiveInt(value.id);
  return structure !== undefined && id !== null ? { structure, id } : null;
}

/** Nejvíc dílů pole v jednom opuštění, které server vůbec přijme (pravidla povolí méně). */
const MAX_RAW_ABANDON_PARTS = 5000;

/**
 * Vstup opuštění dílů pole `{ partIds, abandon }` (fields.md – Opuštěný díl): neprázdný seznam
 * kladných id bez opakování a `abandon` true (opustit) / false (vrátit do osevu), jinak null.
 */
export function parseAbandonFieldPartsInput(
  value: unknown,
): { partIds: number[]; abandon: boolean } | null {
  if (!isRecord(value) || typeof value.abandon !== 'boolean') return null;
  const raw = value.partIds;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_RAW_ABANDON_PARTS) return null;
  const partIds: number[] = [];
  for (const item of raw) {
    const id = parsePositiveInt(item);
    if (id === null || partIds.includes(id)) return null;
    partIds.push(id);
  }
  return { partIds, abandon: value.abandon };
}

/** Nejvíc obydlí v jednom odchodu, které server vůbec přijme. */
const MAX_LEAVING_DWELLINGS = 200;

/** Cíl odchodu: dvoje použití – vybraná obydlí a syn vojvody. */
export type LeaveVillageInput =
  | { dwellingIds: number[]; destination: LeaveDestination }
  | { sonId: number; destination: LeaveDestination };

/**
 * Cíl odchodu `{ kind: 'map', direction }`; jinak null – i dřívější `{ kind: 'here' }` (jedna ves,
 * jedna mapa – migration.md).
 */
function parseLeaveDestination(destination: unknown): LeaveDestination | null {
  if (!isRecord(destination)) return null;
  if (destination.kind === 'map') {
    const direction = parseDirection(destination.direction);
    return direction ? { kind: 'map', direction } : null;
  }
  return null;
}

/**
 * Vstup odchodu do nové vsi (migration.md) `{ dwellingIds, destination }`, nebo odchodu syna
 * vojvody s poměrnou částí vsi (lord.md – Dělení vsi) `{ sonId, destination }` – `destination` je
 * `{ kind: 'map', direction }` (nová mapa ve směru); jinak null.
 */
export function parseLeaveVillageInput(value: unknown): LeaveVillageInput | null {
  if (!isRecord(value)) return null;
  const destination = parseLeaveDestination(value.destination);
  if (destination === null) return null;
  if (value.sonId !== undefined) {
    if (value.dwellingIds !== undefined) return null;
    const sonId = parsePositiveInt(value.sonId);
    return sonId === null ? null : { sonId, destination };
  }
  if (!Array.isArray(value.dwellingIds)) return null;
  if (value.dwellingIds.length === 0 || value.dwellingIds.length > MAX_LEAVING_DWELLINGS) {
    return null;
  }
  const dwellingIds: number[] = [];
  for (const id of value.dwellingIds) {
    const parsed = parsePositiveInt(id);
    if (parsed === null) return null;
    dwellingIds.push(parsed);
  }
  return { dwellingIds, destination };
}

/** Vstup volby odchodu mladšího syna po pohřbu `{ direction, sonName? }` (seniorate.md), jinak null. */
export function parseChoosePlayerDepartureInput(
  value: unknown,
): { direction: Direction8; sonName?: string } | null {
  if (!isRecord(value)) return null;
  const direction = parseDirection(value.direction);
  if (direction === null) return null;
  if (value.sonName === undefined) return { direction };
  const sonName = parseName(value.sonName);
  return sonName === null ? null : { direction, sonName };
}

/**
 * Vstup založení vsi po příjezdu na novou mapu `{ dwelling: { x, z, rotation }, yard?: { x, y } }`
 * (bez dvora první volná strana), jinak null.
 */
export function parseSettleJourneyInput(
  value: unknown,
): { dwelling: Position; yard?: TileCell } | null {
  if (!isRecord(value)) return null;
  const dwelling = parsePosition(value.dwelling);
  const yard = value.yard === undefined ? undefined : parseCell(value.yard);
  if (!dwelling || yard === null) return null;
  return yard ? { dwelling, yard } : { dwelling };
}

/** Nejdelší klíč sítě chůze v dotazu (otisk mapy chůze a povodně má pár desítek znaků). */
const MAX_WALK_NET_KEY = 200;

/**
 * Klíče scény, které klient v dotazu na ves už má (`knownSceneData`) – klíč sítě chůze pro postavy;
 * trasy ani vyšlapanost se nedoručují (building-paths.md – Pravidla 2 a 7), starší klient je posílá
 * zbytečně.
 */
export function parseKnownSceneData(value: unknown): KnownSceneData {
  if (!isRecord(value)) return {};
  const net = value.walkNetKey;
  return {
    ...(typeof net === 'string' && net.length <= MAX_WALK_NET_KEY ? { walkNetKey: net } : {}),
  };
}
