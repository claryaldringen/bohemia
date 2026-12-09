import {
  cellsAlongRiver,
  cellsToward,
  type CellGist,
  type CellReport,
  type CellSnapshot,
  insideWorld,
  type ReportVillage,
  type RiverPath,
} from '../domain/world';
import type { GridCell } from '../domain/village';
import { publicHouseOf, type WorldDirectory } from './world-directory';

// Port úložiště zpráv rodu o mapách světa (world-description.md – Pravidla: odkud rod o světě
// ví; plán 2026-12-04 – Úloha 4). Zprávy jsou po políčcích světa a soukromé rodu; sloučení je
// doménová funkce (`mergeCellReports`), adaptér jen čte a zapisuje.

/** Kdo teď sídlí na políčku – řádek `WorldReportRepository.settlementsOn`. */
export interface CellSettlementRow {
  readonly cell: GridCell;
  /** Sídlo na políčku – jeho krajina se bere z uloženého seedu (ráz krajiny); chybí = neznámé. */
  readonly settlementId?: string;
  /** Živý rod hráče, který sídlo drží; null – nikdo (hráč bez rodu). */
  readonly houseId: string | null;
  /** Vsi sídla v pořadí založení (archivovaná sídla se nevrací). */
  readonly villages: readonly ReportVillage[];
}

/** Port úložiště zpráv rodu o mapách. */
export interface WorldReportRepository {
  /** Všechny zprávy rodu (jeden dotaz), seřazené podle (x, y). */
  ofHouse(houseId: string): Promise<CellReport[]>;
  /** Sloučí zprávy (`mergeCellReports`) – jedna transakce, dotčené řádky zamčené. */
  merge(houseId: string, reports: readonly CellReport[]): Promise<void>;
  /** Kdo teď sídlí na políčkách (jeden dotaz); políčko bez sídla chybí. */
  settlementsOn(cells: readonly GridCell[]): Promise<CellSettlementRow[]>;
  /** Rod živé vsi – pro zprávy kupců a okolí; ves bez rodu chybí. */
  housesOfVillages(villageIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/**
 * Snímky políček ke dni `today` – vsi z `settlementsOn`, jméno pána přes adresář rodů
 * (`publicHouseOf`); políčko bez vsi je `null`. Klíč `x,y`.
 */
export async function snapshotsOn(
  deps: {
    reports: Pick<WorldReportRepository, 'settlementsOn'>;
    worldDirectory: Pick<WorldDirectory, 'entriesOf'>;
  },
  cells: readonly GridCell[],
  today: number,
): Promise<Map<string, CellSnapshot | null>> {
  return snapshotsOfRows(deps, await deps.reports.settlementsOn(cells), cells, today);
}

/** Snímky políček z řádků `settlementsOn` (volající je už má – nedotazuje se podruhé). */
export async function snapshotsOfRows(
  deps: { worldDirectory: Pick<WorldDirectory, 'entriesOf'> },
  rows: readonly CellSettlementRow[],
  cells: readonly GridCell[],
  today: number,
): Promise<Map<string, CellSnapshot | null>> {
  const houseIds = [...new Set(rows.flatMap((r) => (r.houseId === null ? [] : [r.houseId])))];
  const entries = houseIds.length === 0 ? [] : await deps.worldDirectory.entriesOf(houseIds);
  const lordNames = new Map<string, string | null>();
  for (const entry of entries) {
    lordNames.set(entry.house.id, publicHouseOf(entry, entry.seat, today).lordName);
  }
  const byCell = new Map<string, CellSettlementRow>();
  for (const row of rows) byCell.set(`${row.cell.x},${row.cell.y}`, row);
  const result = new Map<string, CellSnapshot | null>();
  for (const cell of cells) {
    const key = `${cell.x},${cell.y}`;
    const row = byCell.get(key);
    if (row === undefined || row.villages.length === 0) {
      result.set(key, null);
      continue;
    }
    result.set(key, {
      villages: row.villages.map((v) => ({ id: v.id, name: v.name, asleep: v.asleep })),
      houseId: row.houseId,
      lordName: row.houseId === null ? null : (lordNames.get(row.houseId) ?? null),
    });
  }
  return result;
}

/** Ráz mapy do zprávy, má-li se (`{}` jinak). */
export function gistOf(
  gists: ReadonlyMap<string, CellGist> | undefined,
  cell: GridCell,
): { gist?: CellGist } {
  const gist = gists?.get(`${cell.x},${cell.y}`);
  return gist === undefined ? {} : { gist };
}

/** Co potřebuje zápis zpráv z vlastních cest – obojí volitelné, bez nich se nezapíše nic. */
export interface TravelReportDeps {
  worldReports?: Pick<WorldReportRepository, 'merge' | 'settlementsOn'>;
  worldDirectory?: Pick<WorldDirectory, 'entriesOf'>;
}

/**
 * Zapíše rodu zprávy `travel` o mapách `cells` ke dni `day` se snímky sídel toho dne (Rozhodnutí
 * plánu 3): rod mapy prošel, ví tedy, kdo tam bydlí. Jedna dávka; opakování téže zprávy nic nemění
 * (`mergeCellReports`). Bez úložiště zpráv nebo adresáře rodů nic.
 */
export async function recordTravelReports(
  deps: TravelReportDeps,
  houseId: string,
  cells: readonly GridCell[],
  day: number,
  /** Ráz krajiny map, které cesta už viděla (klíč `x,y`) – z krajiny, kterou bod načetl. */
  gists?: ReadonlyMap<string, CellGist>,
): Promise<void> {
  if (!deps.worldReports || !deps.worldDirectory || cells.length === 0) return;
  const snapshots = await snapshotsOn(
    { reports: deps.worldReports, worldDirectory: deps.worldDirectory },
    cells,
    day,
  );
  const reports: CellReport[] = cells.map((cell) => ({
    cell,
    day,
    source: 'travel',
    settlement: snapshots.get(`${cell.x},${cell.y}`) ?? null,
    ...gistOf(gists, cell),
  }));
  await deps.worldReports.merge(houseId, reports);
}

/**
 * Zprávy o mapách cesty výpravy na trh nebo zásilky z `from` do `to` (Rozhodnutí plánu 3): po zemi
 * mapy krok za krokem, člunem (`river` s `worldSeed`) mapy po řece. Zpráva je jen doplněk –
 * výprava už vyrazila a stav vsi je uložený, proto chyba zápisu odeslání nerozbije.
 */
export async function recordTripReports(
  deps: TravelReportDeps & { worldSeed?: number },
  houseId: string | undefined,
  trip: { from: GridCell; to: GridCell; day: number; river?: RiverPath | null },
): Promise<void> {
  if (houseId === undefined || !deps.worldReports || !deps.worldDirectory) return;
  const seed = deps.worldSeed;
  // mapy za hranicí světa (hory v zálivu hranice) rod nepozná – tam nikdo nebyl
  const cells =
    trip.river && seed !== undefined
      ? cellsAlongRiver(seed, trip.from, trip.to, trip.river)
      : cellsToward(trip.from, trip.to).filter((c) => seed === undefined || insideWorld(seed, c));
  try {
    await recordTravelReports(deps, houseId, cells, trip.day);
  } catch {
    // zpráva rodu je doplněk; příští cesta nebo okolí ji doplní
  }
}
