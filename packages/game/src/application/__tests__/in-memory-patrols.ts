import { sameCell, type GridCell } from '../../domain/village/people/world-grid';
import type { PatrolPoint, PatrolRepository } from '../patrols';

/** Registr hlídek v paměti – body ukládá jako JSON (jako jsonb v DB), vrací podle klíče. */
export class InMemoryPatrols implements PatrolRepository {
  /** Body podle klíče (`${journeyId}:${groupId}`) – JSON. */
  readonly rows = new Map<string, string>();

  syncJourney(journeyId: string, points: readonly PatrolPoint[]): Promise<void> {
    for (const [key, row] of this.rows) {
      if ((JSON.parse(row) as PatrolPoint).journeyId === journeyId) this.rows.delete(key);
    }
    for (const p of points) this.rows.set(p.key, JSON.stringify(p));
    return Promise.resolve();
  }

  onCells(cells: readonly GridCell[]): Promise<PatrolPoint[]> {
    return Promise.resolve(this.where((p) => cells.some((c) => sameCell(c, p.cell))));
  }

  ofVillage(villageId: string): Promise<PatrolPoint[]> {
    return Promise.resolve(this.where((p) => p.homeVillageId === villageId));
  }

  private where(keep: (p: PatrolPoint) => boolean): PatrolPoint[] {
    return [...this.rows.keys()]
      .sort()
      .map((key) => JSON.parse(this.rows.get(key)!) as PatrolPoint)
      .filter(keep);
  }
}
