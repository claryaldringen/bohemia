import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  mergeCellReports,
  type CellReport,
  type GridCell,
  type ReportVillage,
  type WorldReportRepository,
} from '@bohemia/game';
import type { Database } from '../client';
import { house, houseWorldReport, settlement, village } from '../schema';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Kolik řádků jde do jednoho příkazu (dávka kupců ≈ 250 zpráv). */
const CHUNK = 500;

type Row = typeof houseWorldReport.$inferSelect;

function toReport(row: Row): CellReport {
  return {
    cell: { x: row.gridX, y: row.gridY },
    day: row.day,
    source: row.source,
    settlement: row.settlement,
    ...(row.gist === null ? {} : { gist: row.gist }),
    ...(row.gistDay === null ? {} : { gistDay: row.gistDay }),
  };
}

function toValues(houseId: string, report: CellReport): typeof houseWorldReport.$inferInsert {
  return {
    houseId,
    gridX: report.cell.x,
    gridY: report.cell.y,
    day: report.day,
    source: report.source,
    settlement: report.settlement,
    gist: report.gist ?? null,
    gistDay: report.gistDay ?? null,
  };
}

function chunks<T>(items: readonly T[]): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) result.push(items.slice(i, i + CHUNK));
  return result;
}

/**
 * Drizzle adaptér portu WorldReportRepository (plán 2026-12-04 – Úloha 4). Sloučení je doménová
 * funkce (`mergeCellReports`), adaptér jen čte a zapisuje: v jedné transakci řádky založí (`ON
 * CONFLICT DO NOTHING` – souběžný zápis počká na potvrzení druhého), přečte je se zámkem (`FOR
 * UPDATE`, pevné pořadí podle políčka – bez uváznutí) a zapíše sloučené jedním dávkovým příkazem.
 */
export function createWorldReportRepository(db: Database): WorldReportRepository {
  return {
    async ofHouse(houseId) {
      if (!UUID.test(houseId)) return [];
      const rows = await db
        .select()
        .from(houseWorldReport)
        .where(eq(houseWorldReport.houseId, houseId))
        .orderBy(asc(houseWorldReport.gridX), asc(houseWorldReport.gridY));
      return rows.map(toReport);
    },

    async merge(houseId, reports): Promise<void> {
      if (reports.length === 0) return;
      // zprávy téže mapy ve vstupu sloučí napřed doména; pořadí (x, y) hlídá uváznutí
      const fresh = mergeCellReports([], reports);
      await db.transaction(async (tx) => {
        for (const part of chunks(fresh)) {
          await tx
            .insert(houseWorldReport)
            .values(part.map((r) => toValues(houseId, r)))
            .onConflictDoNothing();
        }
        const merged: CellReport[] = [];
        for (const part of chunks(fresh)) {
          const rows = await tx
            .select()
            .from(houseWorldReport)
            .where(
              and(
                eq(houseWorldReport.houseId, houseId),
                or(
                  ...part.map((r) =>
                    and(eq(houseWorldReport.gridX, r.cell.x), eq(houseWorldReport.gridY, r.cell.y)),
                  ),
                ),
              ),
            )
            .orderBy(asc(houseWorldReport.gridX), asc(houseWorldReport.gridY))
            .for('update');
          merged.push(...mergeCellReports(rows.map(toReport), part));
        }
        for (const part of chunks(merged)) {
          await tx
            .insert(houseWorldReport)
            .values(part.map((r) => toValues(houseId, r)))
            .onConflictDoUpdate({
              target: [houseWorldReport.houseId, houseWorldReport.gridX, houseWorldReport.gridY],
              set: {
                day: sql`excluded.day`,
                source: sql`excluded.source`,
                settlement: sql`excluded.settlement`,
                gist: sql`excluded.gist`,
                gistDay: sql`excluded.gist_day`,
                updatedAt: sql`now()`,
              },
            });
        }
      });
    },

    async settlementsOn(cells) {
      if (cells.length === 0) return [];
      const result = [];
      for (const part of chunks(cells)) {
        const rows = await db
          .select({
            x: settlement.gridX,
            y: settlement.gridY,
            ownerId: settlement.ownerId,
            villageId: village.id,
            villageName: village.name,
            asleep: village.asleep,
            houseId: house.id,
            settlementId: settlement.id,
          })
          .from(settlement)
          .innerJoin(village, eq(village.settlementId, settlement.id))
          .leftJoin(
            house,
            and(
              eq(house.playerId, settlement.ownerId),
              eq(house.kind, 'player'),
              sql`${house.endedAt} IS NULL`,
            ),
          )
          .where(
            and(
              sql`${settlement.archivedAt} IS NULL`,
              or(...part.map((c) => and(eq(settlement.gridX, c.x), eq(settlement.gridY, c.y)))),
            ),
          )
          .orderBy(
            asc(settlement.gridX),
            asc(settlement.gridY),
            asc(village.createdAt),
            asc(village.id),
          );
        const byCell = new Map<
          string,
          {
            cell: GridCell;
            settlementId: string;
            houseId: string | null;
            villages: ReportVillage[];
          }
        >();
        for (const row of rows) {
          if (row.x === null || row.y === null) continue;
          const key = `${row.x},${row.y}`;
          let entry = byCell.get(key);
          if (entry === undefined) {
            entry = {
              cell: { x: row.x, y: row.y },
              settlementId: row.settlementId,
              houseId: row.houseId,
              villages: [],
            };
            byCell.set(key, entry);
          }
          entry.villages.push({ id: row.villageId, name: row.villageName, asleep: row.asleep });
        }
        result.push(...byCell.values());
      }
      return result;
    },

    async housesOfVillages(villageIds) {
      const ids = villageIds.filter((id) => UUID.test(id));
      const result = new Map<string, string>();
      if (ids.length === 0) return result;
      const rows = await db
        .select({ villageId: village.id, houseId: house.id })
        .from(village)
        .innerJoin(settlement, eq(settlement.id, village.settlementId))
        .innerJoin(
          house,
          and(
            eq(house.playerId, settlement.ownerId),
            eq(house.kind, 'player'),
            sql`${house.endedAt} IS NULL`,
          ),
        )
        .where(and(inArray(village.id, ids), sql`${settlement.archivedAt} IS NULL`));
      for (const row of rows) result.set(row.villageId, row.houseId);
      return result;
    },
  };
}
