import { asc, eq, sql } from 'drizzle-orm';
import type { GridCell, PatrolPoint, PatrolRepository } from '@bohemia/game';
import type { Database } from '../client';
import { journey, roadPatrol, type PatrolPointBody } from '../schema';

// Registr hlídek (plán 2026-12-05-patrols – Úloha 2): body stojících hlídek výprav po políčkách
// světa. `syncJourney` nahradí body výpravy v jedné transakci pod zámkem řádku výpravy – souběžný
// konec výpravy (`end`, také smaže body) počká, nebo už proběhl a skončená výprava body nedostane.

/** Řádek registru z bodu hlídky. */
function toRow(p: PatrolPoint): typeof roadPatrol.$inferInsert {
  const { key, journeyId, homeVillageId, cell, ...point } = p;
  const body: PatrolPointBody = point;
  return { key, journeyId, homeVillageId, cellX: cell.x, cellY: cell.y, point: body };
}

/** Bod hlídky z řádku registru. */
function toPoint(row: typeof roadPatrol.$inferSelect): PatrolPoint {
  return {
    ...row.point,
    key: row.key,
    journeyId: row.journeyId,
    homeVillageId: row.homeVillageId,
    cell: { x: row.cellX, y: row.cellY },
  };
}

export function createPatrolRepository(db: Database): PatrolRepository {
  return {
    async syncJourney(journeyId: string, points: readonly PatrolPoint[]): Promise<void> {
      await db.transaction(async (tx) => {
        // `no key update` – zámek proti souběžnému `end` a druhému srovnání, záměry výpravy
        // (`journey_intent` – cizí klíč) neblokuje
        const [row] = await tx
          .select({ status: journey.status })
          .from(journey)
          .where(eq(journey.id, journeyId))
          .for('no key update');
        await tx.delete(roadPatrol).where(eq(roadPatrol.journeyId, journeyId));
        if (row?.status !== 'active' || points.length === 0) return;
        await tx.insert(roadPatrol).values(points.map(toRow));
      });
    },

    async onCells(cells: readonly GridCell[]): Promise<PatrolPoint[]> {
      if (cells.length === 0) return [];
      // políčka jako dvě pole (`unnest`) – dva parametry i pro tisíce políček (svět karavan se ptá
      // na všechny mapy grafu karavan jednou za krok; řetěz `or` by na ně padl ≈ 60 ms)
      const xs = `{${cells.map((c) => c.x).join(',')}}`;
      const ys = `{${cells.map((c) => c.y).join(',')}}`;
      const rows = await db
        .select()
        .from(roadPatrol)
        .where(
          sql`(${roadPatrol.cellX}, ${roadPatrol.cellY}) IN (SELECT * FROM unnest(${xs}::int[], ${ys}::int[]))`,
        )
        .orderBy(asc(roadPatrol.key));
      return rows.map(toPoint);
    },

    async ofVillage(villageId: string): Promise<PatrolPoint[]> {
      const rows = await db
        .select()
        .from(roadPatrol)
        .where(eq(roadPatrol.homeVillageId, villageId))
        .orderBy(asc(roadPatrol.key));
      return rows.map(toPoint);
    },

    async byKey(key: string): Promise<PatrolPoint | null> {
      const [row] = await db.select().from(roadPatrol).where(eq(roadPatrol.key, key));
      return row ? toPoint(row) : null;
    },
  };
}
