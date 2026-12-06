import type { GridCell } from '../../domain/village/people/world-grid';
import {
  legOnCellAt,
  turnedLegs,
  type TravelLegRecord,
  type TravelRepository,
  type TurnLegs,
} from '../travel-legs';

/** Registr cest v paměti – první zápis klíče platí, jako v databázi (`travel_leg`). */
export class InMemoryTravel implements TravelRepository {
  readonly legs = new Map<string, TravelLegRecord>();

  async record(legs: readonly TravelLegRecord[]): Promise<void> {
    await Promise.resolve();
    for (const leg of legs) {
      if (!this.legs.has(leg.key)) this.legs.set(leg.key, structuredClone(leg));
    }
  }

  async onCell(cell: GridCell, milliDay: number): Promise<TravelLegRecord[]> {
    await Promise.resolve();
    return [...this.legs.values()]
      .filter((leg) => legOnCellAt(leg, cell, milliDay))
      .map((leg) => structuredClone(leg));
  }

  async prune(beforeMilliDay: number): Promise<number> {
    await Promise.resolve();
    let removed = 0;
    for (const [key, leg] of this.legs) {
      if ((leg.maps.at(-1)?.exit ?? 0) < beforeMilliDay) {
        this.legs.delete(key);
        removed++;
      }
    }
    return removed;
  }

  async turn(input: TurnLegs): Promise<void> {
    await Promise.resolve();
    const there = this.legs.get(input.there);
    if (!there) return;
    const turned = turnedLegs(there, input);
    this.legs.delete(input.there);
    this.legs.delete(input.back);
    if (turned.there) this.legs.set(input.there, turned.there);
    if (turned.back) this.legs.set(input.back, turned.back);
  }
}
