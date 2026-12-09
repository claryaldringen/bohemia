import type { GridCell } from '../../village/people/world-grid';
import { ringCells } from '../placement';
import { insideWorld } from '../skeleton/world-mask';
import { createSkeletonCache, drainTargetOf, type SkeletonCache } from '../skeleton/drainage';
import type { RiverPath } from '../skeleton/river-path';

// Zprávy rodu o mapách světa (world-description.md – Pravidla: odkud rod o světě ví). Zpráva
// nese, co rod o jednom políčku zjistil a kdy; kostru (řeky, stezky, brody, průsmyky) nenese –
// je to čistá funkce seedu světa a políčka. Sloučení je čistá funkce: výsledek nezávisí na pořadí
// zpráv a sloučit totéž podruhé nic nezmění (jako `mergeKnowledge` znalosti map).

/** Odkud rod zprávu má: vlastní cesty, okolí jeho vsí, vyprávění kupců. */
export type ReportSource = 'travel' | 'near' | 'merchants';

/** Ves na mapě v den zprávy. */
export interface ReportVillage {
  readonly id: string;
  readonly name: string;
  /** Vymřelá nebo opuštěná ves. */
  readonly asleep: boolean;
}

/** Kdo na mapě v den zprávy bydlel – vsi a rod s hlavou rodu toho dne. */
export interface CellSnapshot {
  /** V pořadí založení. */
  readonly villages: readonly ReportVillage[];
  readonly houseId: string | null;
  /** Jméno hlavy rodu v den zprávy (`publicHouseOf(...).lordName`). */
  readonly lordName: string | null;
}

/** Ráz krajiny mapy – les a výšky (meze `WORLD_DESCRIPTION.gist`). */
export interface CellGist {
  readonly forest: 'dense' | 'groves' | 'open';
  readonly relief: 'flat' | 'hills' | 'mountains';
}

/** Co rod ví o jednom políčku světa. */
export interface CellReport {
  readonly cell: GridCell;
  /** Herní den zprávy. */
  readonly day: number;
  readonly source: ReportSource;
  /** Kdo na mapě v den zprávy bydlel; null = nikdo. */
  readonly settlement: CellSnapshot | null;
  readonly gist?: CellGist;
  /**
   * Den zprávy, z níž je ráz krajiny, když je starší než `day` – píše jen sloučení (nová zpráva
   * ho nenese, její ráz je z jejího dne). Bez něj by výsledek sloučení závisel na pořadí zpráv.
   */
  readonly gistDay?: number;
}

/** Při shodě dne vyhraje vlastní cesta, pak okolí, pak kupci (oči před doslechem). */
const SOURCE_RANK: Readonly<Record<ReportSource, number>> = { merchants: 0, near: 1, travel: 2 };

const cellKeyOf = (cell: GridCell): string => `${cell.x},${cell.y}`;

/** Snímek sídla jako řetězec – rozhodne remízu dne a zdroje nezávisle na pořadí. */
function settlementKey(settlement: CellSnapshot | null): string {
  if (settlement === null) return '';
  return JSON.stringify([
    settlement.villages.map((v) => [v.id, v.name, v.asleep]),
    settlement.houseId,
    settlement.lordName,
  ]);
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Pořadí zpráv podle dne, zdroje a snímku – shoda znamená tutéž zprávu (bez rázu). */
function compareCore(a: CellReport, b: CellReport): number {
  if (a.day !== b.day) return a.day - b.day;
  const rank = SOURCE_RANK[a.source] - SOURCE_RANK[b.source];
  if (rank !== 0) return rank;
  return compareText(settlementKey(a.settlement), settlementKey(b.settlement));
}

const gistDayOf = (report: CellReport): number => report.gistDay ?? report.day;

/** Ráz z novější zprávy, která ho má (remízu dne rozhodne ráz sám); null, když ho nemá žádná. */
function newerGist(a: CellReport, b: CellReport): CellReport | null {
  if (a.gist === undefined) return b.gist === undefined ? null : b;
  if (b.gist === undefined) return a;
  const byDay = gistDayOf(a) - gistDayOf(b);
  if (byDay !== 0) return byDay > 0 ? a : b;
  const byGist = compareText(
    `${a.gist.forest}/${a.gist.relief}`,
    `${b.gist.forest}/${b.gist.relief}`,
  );
  return byGist >= 0 ? a : b;
}

/** Zmrazená kopie zprávy s rázem ze zprávy `gistFrom` (den rázu jen, když se liší od `day`). */
function frozenReport(core: CellReport, gistFrom: CellReport | null): CellReport {
  const settlement =
    core.settlement === null
      ? null
      : Object.freeze({
          villages: Object.freeze(
            core.settlement.villages.map((v) =>
              Object.freeze({ id: v.id, name: v.name, asleep: v.asleep }),
            ),
          ),
          houseId: core.settlement.houseId,
          lordName: core.settlement.lordName,
        });
  const base = {
    cell: Object.freeze({ x: core.cell.x, y: core.cell.y }),
    day: core.day,
    source: core.source,
    settlement,
  };
  if (gistFrom?.gist === undefined) return Object.freeze(base);
  const gist = Object.freeze({ forest: gistFrom.gist.forest, relief: gistFrom.gist.relief });
  const gistDay = gistDayOf(gistFrom);
  return Object.freeze(gistDay === core.day ? { ...base, gist } : { ...base, gist, gistDay });
}

/**
 * Sloučí zprávu o téže mapě (Rozhodnutí plánu 2): novější den vyhraje celou zprávu, při shodě
 * dne `travel` > `near` > `merchants` (remízu zdroje rozhodne snímek); ráz krajiny zůstane
 * z nejnovější zprávy, která ho má (krajina mapy se mění jen založením sídla). Komutativní,
 * asociativní a idempotentní; výsledek je zmrazená kopie.
 */
export function mergeCellReport(old: CellReport | null, fresh: CellReport): CellReport {
  if (old === null) return frozenReport(fresh, fresh);
  if (old.cell.x !== fresh.cell.x || old.cell.y !== fresh.cell.y) {
    throw new Error('Slučují se zprávy o různých mapách');
  }
  const core = compareCore(old, fresh) > 0 ? old : fresh;
  return frozenReport(core, newerGist(old, fresh));
}

/** Pevné pořadí políček – podle x, pak y. */
function byCell(a: GridCell, b: GridCell): number {
  return a.x - b.x || a.y - b.y;
}

/** Sloučí pole zpráv po políčkách; výsledek seřazený podle (x, y), zmrazený. */
export function mergeCellReports(
  old: readonly CellReport[],
  fresh: readonly CellReport[],
): readonly CellReport[] {
  const merged = new Map<string, CellReport>();
  for (const report of [...old, ...fresh]) {
    const key = cellKeyOf(report.cell);
    merged.set(key, mergeCellReport(merged.get(key) ?? null, report));
  }
  return Object.freeze([...merged.values()].sort((a, b) => byCell(a.cell, b.cell)));
}

/**
 * Mapy vsí a jejich 8 sousedů, bez opakování, seřazené podle (x, y) – okolí (Rozhodnutí plánu 4).
 * Políčka za hranicí světa (hory a cizí země masky seedu `worldSeed`) vynechá – tam nikdo nebyl.
 */
export function surroundingCells(worldSeed: number, cells: readonly GridCell[]): GridCell[] {
  const around = new Map<string, GridCell>();
  for (const cell of cells) {
    for (const near of [{ x: cell.x, y: cell.y }, ...ringCells(cell, 1)]) {
      if (insideWorld(worldSeed, near)) around.set(cellKeyOf(near), near);
    }
  }
  return [...around.values()].sort(byCell);
}

/**
 * Mapy cesty po zemi z `from` do `to` krok za krokem (osm směrů, krok = znaménko rozdílu jako
 * `stepToward`), bez výchozí mapy a s cílem; stejná mapa – nic. Souvislá úsečka i přes horu
 * v zálivu hranice (vnitřek hranice po horách není konvexní) – mapy cesty (`routeMaps`) se
 * nevynechávají; zprávy o mapách za hranicí vynechá zápis zpráv (`recordTripReports`).
 * Zprávy z vlastní cesty (Rozhodnutí plánu 3): rod zná mapy, kterými výprava nebo zásilka šla.
 */
export function cellsToward(from: GridCell, to: GridCell): GridCell[] {
  const cells: GridCell[] = [];
  let at = { x: from.x, y: from.y };
  while (at.x !== to.x || at.y !== to.y) {
    at = { x: at.x + Math.sign(to.x - at.x), y: at.y + Math.sign(to.y - at.y) };
    cells.push(at);
  }
  return cells;
}

/**
 * Mapy cesty člunem po řece `river` z `from` do `to` (výsledek `riverPath`): po proudu sled odtoků
 * z `from`, proti proudu sled odtoků z `to` obrácený; bez výchozí mapy, s cílem.
 */
export function cellsAlongRiver(
  worldSeed: number,
  from: GridCell,
  to: GridCell,
  river: RiverPath,
  cache: SkeletonCache = createSkeletonCache(worldSeed),
): GridCell[] {
  const origin = river.direction === 'down' ? from : to;
  const chain: GridCell[] = [{ x: origin.x, y: origin.y }];
  for (let i = 0; i < river.cells; i++) {
    const last = chain[chain.length - 1]!;
    const next = drainTargetOf(cache, last.x, last.y);
    if (next === null) break;
    chain.push(next);
  }
  const path = river.direction === 'down' ? chain.slice(1) : chain.slice(0, -1).reverse();
  return path.filter((c) => insideWorld(worldSeed, c));
}
