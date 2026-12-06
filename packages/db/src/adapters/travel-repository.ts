import { and, eq, gt, gte, inArray, lt, lte } from 'drizzle-orm';
import {
  legEndMilli,
  legOnCellAt,
  legStartMilli,
  turnedLegs,
  type TravelKind,
  type TravelLegRecord,
  type TravelRepository,
} from '@bohemia/game';
import type { Database } from '../client';
import { travelLeg } from '../schema';

// Registr cest (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo – Úloha 5): zápis nohou
// podle klíče jednou, dotaz scény obdélníkem map a časem nohy, přesné okno mapy `legOnCellAt`.

/** Drizzle adaptér portu TravelRepository (tabulka `travel_leg`). */
export function createTravelRepository(db: Database): TravelRepository {
  return {
    async record(legs: readonly TravelLegRecord[]): Promise<void> {
      const rows = legs.filter((leg) => leg.maps.length > 0).map(rowOf);
      if (rows.length === 0) return;
      await db.insert(travelLeg).values(rows).onConflictDoNothing({ target: travelLeg.key });
    },

    async turn(input): Promise<void> {
      // výprava otočená domů – zkrácená noha tam a zrcadlo zpět v jedné transakci
      await db.transaction(async (tx) => {
        const [row] = await tx.select().from(travelLeg).where(eq(travelLeg.key, input.there));
        if (!row) return;
        const turned = turnedLegs(recordOf(row), input);
        await tx.delete(travelLeg).where(inArray(travelLeg.key, [input.there, input.back]));
        const rows = [turned.there, turned.back].flatMap((leg) => (leg ? [rowOf(leg)] : []));
        if (rows.length > 0) await tx.insert(travelLeg).values(rows);
      });
    },

    async onCell(cell, milliDay): Promise<TravelLegRecord[]> {
      const rows = await db
        .select()
        .from(travelLeg)
        .where(
          and(
            lte(travelLeg.minX, cell.x),
            gte(travelLeg.maxX, cell.x),
            lte(travelLeg.minY, cell.y),
            gte(travelLeg.maxY, cell.y),
            lte(travelLeg.startMd, milliDay),
            gt(travelLeg.endMd, milliDay),
          ),
        )
        .orderBy(travelLeg.key);
      return rows.map(recordOf).filter((leg) => legOnCellAt(leg, cell, milliDay));
    },

    async prune(beforeMilliDay: number): Promise<number> {
      const deleted = await db
        .delete(travelLeg)
        .where(lt(travelLeg.endMd, beforeMilliDay))
        .returning({ key: travelLeg.key });
      return deleted.length;
    },
  };
}

/** Řádek tabulky `travel_leg` nohy – začátek, konec a obdélník map. */
function rowOf(leg: TravelLegRecord): typeof travelLeg.$inferInsert {
  const xs = leg.maps.map((m) => m.cell.x);
  const ys = leg.maps.map((m) => m.cell.y);
  return {
    key: leg.key,
    kind: leg.kind,
    homeVillageId: leg.homeVillageId,
    expeditionId: leg.expeditionId ?? null,
    maps: leg.maps,
    party: leg.party,
    startMd: legStartMilli(leg),
    endMd: legEndMilli(leg),
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

/** Noha z řádku tabulky `travel_leg`. */
function recordOf(row: typeof travelLeg.$inferSelect): TravelLegRecord {
  return {
    key: row.key,
    kind: row.kind as TravelKind,
    homeVillageId: row.homeVillageId,
    ...(row.expeditionId !== null ? { expeditionId: row.expeditionId } : {}),
    maps: row.maps,
    party: row.party,
  };
}
