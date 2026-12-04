import { mergeCellReports, type CellReport } from '../../domain/world';
import type { GridCell } from '../../domain/village';
import type { CellSettlementRow, WorldReportRepository } from '../world-reports';

// Úložiště zpráv rodu o mapách v paměti pro testy – sloučení stejnou doménovou funkcí jako adaptér.

export class InMemoryWorldReports implements WorldReportRepository {
  readonly reports = new Map<string, readonly CellReport[]>();
  /** Sídla na políčkách, jak je vrátí `settlementsOn` (test je nastaví). */
  readonly settlements: CellSettlementRow[] = [];
  /** Rod vsi pro `housesOfVillages`. */
  readonly villageHouses = new Map<string, string>();

  async ofHouse(houseId: string): Promise<CellReport[]> {
    await Promise.resolve();
    return structuredClone([...(this.reports.get(houseId) ?? [])]);
  }

  async merge(houseId: string, reports: readonly CellReport[]): Promise<void> {
    await Promise.resolve();
    this.reports.set(houseId, mergeCellReports(this.reports.get(houseId) ?? [], reports));
  }

  async settlementsOn(cells: readonly GridCell[]): Promise<CellSettlementRow[]> {
    await Promise.resolve();
    return this.settlements.filter((s) => cells.some((c) => c.x === s.cell.x && c.y === s.cell.y));
  }

  async housesOfVillages(villageIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    await Promise.resolve();
    const result = new Map<string, string>();
    for (const id of villageIds) {
      const houseId = this.villageHouses.get(id);
      if (houseId !== undefined) result.set(id, houseId);
    }
    return result;
  }
}
