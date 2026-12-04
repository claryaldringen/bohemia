import type { CellReport, CellSnapshot, ReportVillage } from '../domain/world';
import type { GridCell } from '../domain/village';
import { publicHouseOf, type WorldDirectory } from './world-directory';

// Port úložiště zpráv rodu o mapách světa (world-description.md – Pravidla: odkud rod o světě
// ví; plán 2026-12-04 – Úloha 4). Zprávy jsou po políčcích světa a soukromé rodu; sloučení je
// doménová funkce (`mergeCellReports`), adaptér jen čte a zapisuje.

/** Kdo teď sídlí na políčku – řádek `WorldReportRepository.settlementsOn`. */
export interface CellSettlementRow {
  readonly cell: GridCell;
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
  deps: { reports: WorldReportRepository; worldDirectory: Pick<WorldDirectory, 'entriesOf'> },
  cells: readonly GridCell[],
  today: number,
): Promise<Map<string, CellSnapshot | null>> {
  const rows = await deps.reports.settlementsOn(cells);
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
