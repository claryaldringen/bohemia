import { and, eq, isNull, or, sql } from 'drizzle-orm';
import type { Vassalage, VassalageRepository, VassalEdge } from '@bohemia/game';
import type { Executor } from '../client';
import { vassalage } from '../schema';

type Row = typeof vassalage.$inferSelect;

function toVassalage(row: Row): Vassalage {
  return {
    id: row.id,
    lordHouseId: row.lordHouseId,
    vassalHouseId: row.vassalHouseId,
    terms: row.terms,
    origin: row.origin,
    sinceAt: row.sinceAt,
    sinceDay: row.sinceDay,
    endedAt: row.endedAt,
    breaches: row.breaches,
    version: row.version,
  };
}

/** Drizzle adaptér portu VassalageRepository. */
export function createVassalageRepository(db: Executor): VassalageRepository {
  const alive = isNull(vassalage.endedAt);
  return {
    async allActive(): Promise<Vassalage[]> {
      const rows = await db.select().from(vassalage).where(alive);
      return rows.map(toVassalage);
    },
    async activeOf(houseId): Promise<Vassalage[]> {
      const rows = await db
        .select()
        .from(vassalage)
        .where(
          and(alive, or(eq(vassalage.lordHouseId, houseId), eq(vassalage.vassalHouseId, houseId))),
        );
      return rows.map(toVassalage);
    },
    async create(input): Promise<Vassalage> {
      // živá dohoda dvojice je nejvýš jedna (částečný unikátní index, audit A2, M3): při konfliktu
      // se vrátí ta, která už existuje
      const [row] = await db.insert(vassalage).values(input).onConflictDoNothing().returning();
      if (row) return toVassalage(row);
      const [existing] = await db
        .select()
        .from(vassalage)
        .where(
          and(
            alive,
            eq(vassalage.lordHouseId, input.lordHouseId),
            eq(vassalage.vassalHouseId, input.vassalHouseId),
          ),
        );
      if (!existing) throw new Error('Vazalství se nepodařilo založit.');
      return toVassalage(existing);
    },
    async end(id, reason, at): Promise<boolean> {
      const rows = await db
        .update(vassalage)
        .set({ endedAt: at, endReason: reason })
        .where(and(eq(vassalage.id, id), alive))
        .returning({ id: vassalage.id });
      return rows.length > 0;
    },
    async byId(id): Promise<Vassalage | null> {
      const [row] = await db.select().from(vassalage).where(eq(vassalage.id, id));
      return row ? toVassalage(row) : null;
    },
    async updateTerms(id, terms, expectedVersion): Promise<boolean> {
      const rows = await db
        .update(vassalage)
        .set({ terms, version: sql`${vassalage.version} + 1` })
        .where(and(eq(vassalage.id, id), eq(vassalage.version, expectedVersion), alive))
        .returning({ id: vassalage.id });
      return rows.length > 0;
    },
    async reassignLord(id, lordHouseId): Promise<boolean> {
      const rows = await db
        .update(vassalage)
        .set({ lordHouseId })
        .where(and(eq(vassalage.id, id), alive))
        .returning({ id: vassalage.id });
      return rows.length > 0;
    },
    // Druh a den neplnění zatím do tabulky nejdou (ukazuje se jen počet) – parametry drží port.
    async addBreach(id): Promise<boolean> {
      const rows = await db
        .update(vassalage)
        .set({ breaches: sql`${vassalage.breaches} + 1` })
        .where(and(eq(vassalage.id, id), alive))
        .returning({ id: vassalage.id });
      return rows.length > 0;
    },
    async edgesNear(houseId, depth): Promise<VassalEdge[]> {
      // Rekurzivní průchod živými hranami v obou směrech; UNION zabrání cyklení.
      const result = await db.execute<{ lord_house_id: string; vassal_house_id: string }>(sql`
        WITH RECURSIVE reach(house_id, depth) AS (
          SELECT ${houseId}::uuid, 0
          UNION
          SELECT CASE WHEN v.lord_house_id = r.house_id THEN v.vassal_house_id ELSE v.lord_house_id END,
                 r.depth + 1
          FROM reach r
          JOIN vassalage v ON v.ended_at IS NULL
            AND (v.lord_house_id = r.house_id OR v.vassal_house_id = r.house_id)
          WHERE r.depth < ${depth}
        )
        SELECT DISTINCT v.lord_house_id, v.vassal_house_id
        FROM vassalage v
        JOIN reach r ON r.depth < ${depth}
          AND (v.lord_house_id = r.house_id OR v.vassal_house_id = r.house_id)
        WHERE v.ended_at IS NULL
      `);
      return result.rows.map((r) => ({
        lordHouseId: r.lord_house_id,
        vassalHouseId: r.vassal_house_id,
      }));
    },
    // Strom nad rodem a pod rodem (family-tree.md – Vazalové): rekurze jen po směru, bez sloupce
    // hloubky – UNION zahodí už nalezený rod, takže kruh dotaz zastaví. LATERAL s OFFSET 0 drží
    // krok rekurze na indexu: bez něj plánovač u malé tabulky prohledá v každém kroku celou tabulku
    // (řetěz 1 000 rodů ≈ 200–400 ms místo ≈ 2 ms). Pořadí hran podle vzniku dohod, ať se strom při
    // obnovení nepřeskládá.
    async edgesAbove(houseId): Promise<VassalEdge[]> {
      const result = await db.execute<{ lord_house_id: string; vassal_house_id: string }>(sql`
        WITH RECURSIVE up(house_id) AS (
          SELECT ${houseId}::uuid
          UNION
          SELECT n.lord_house_id FROM up
          CROSS JOIN LATERAL (
            SELECT v.lord_house_id FROM vassalage v
            WHERE v.vassal_house_id = up.house_id AND v.ended_at IS NULL
            OFFSET 0
          ) n
        )
        SELECT v.lord_house_id, v.vassal_house_id
        FROM vassalage v
        JOIN up ON v.vassal_house_id = up.house_id
        WHERE v.ended_at IS NULL
        ORDER BY v.since_at, v.id
      `);
      return result.rows.map((r) => ({
        lordHouseId: r.lord_house_id,
        vassalHouseId: r.vassal_house_id,
      }));
    },
    async edgesBelow(houseId): Promise<VassalEdge[]> {
      const result = await db.execute<{ lord_house_id: string; vassal_house_id: string }>(sql`
        WITH RECURSIVE down(house_id) AS (
          SELECT ${houseId}::uuid
          UNION
          SELECT n.vassal_house_id FROM down
          CROSS JOIN LATERAL (
            SELECT v.vassal_house_id FROM vassalage v
            WHERE v.lord_house_id = down.house_id AND v.ended_at IS NULL
            OFFSET 0
          ) n
        )
        SELECT v.lord_house_id, v.vassal_house_id
        FROM vassalage v
        JOIN down ON v.lord_house_id = down.house_id
        WHERE v.ended_at IS NULL
        ORDER BY v.since_at, v.id
      `);
      return result.rows.map((r) => ({
        lordHouseId: r.lord_house_id,
        vassalHouseId: r.vassal_house_id,
      }));
    },
  };
}
