import { sql } from 'drizzle-orm';
import type { VillageHolds } from '@bohemia/game';
import type { Database } from '../client';

// Bariéra ves × výprava (plán 2026-11-03 – rozhodnutí 13, Úloha 6.7; docs/code/war.md – Bariéra
// dopočtu): které vsi drží výpravy a do kterého dne. Čte tabulky `journey_hold_cell` (políčka skupin
// a běžících poslů s `through`) a `journey_hold_village` (varování, domov a cíle nájezdů běžící
// výpravy, nedoručené události), které ve stejné transakci jako zápis bodu nebo stavu výpravy
// přepočítá trigger `journey_hold_refresh` (migrace 0070) – dřív se tu při každém čtení rozbaloval
// stav všech aktivních výprav (perf-server.md nález 3). Ves se k políčku přiřadí až tady (sídlo se
// může přesunout). Mez je `holdDay` (herní jádro) nejmenší přes výpravy – nejmenší z jejich
// `through` a dnů nedoručených událostí − 1 –, tedy nejmenší `day` řádků vsi.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Drizzle adaptér portu VillageHolds. */
export function createVillageHolds(db: Database): VillageHolds {
  return {
    async limitOf(villageIds): Promise<Map<string, number>> {
      const limits = new Map<string, number>();
      const ids = [...new Set(villageIds)].filter((id) => UUID.test(id));
      if (ids.length === 0) return limits;
      const rows = await db.execute<{ villageId: string; day: number }>(sql`
        WITH v AS (
          SELECT v.id, s.grid_x, s.grid_y
          FROM village v
          JOIN settlement s ON s.id = v.settlement_id
          WHERE v.id = ANY(${`{${ids.join(',')}}`}::uuid[])
        )
        SELECT h.id AS "villageId", min(h.day) AS day
        FROM (
          SELECT v.id, c.through AS day
          FROM v
          JOIN journey_hold_cell c
            ON c.x BETWEEN v.grid_x - 1 AND v.grid_x + 1
           AND c.y BETWEEN v.grid_y - 1 AND v.grid_y + 1
          UNION ALL
          SELECT v.id, hv.day FROM v JOIN journey_hold_village hv ON hv.village_id = v.id
        ) h
        WHERE h.day IS NOT NULL
        GROUP BY h.id`);
      for (const row of rows.rows) limits.set(row.villageId, Number(row.day));
      return limits;
    },
  };
}

/**
 * Vsi, které výprava drží (skupina nebo běžící posel na mapě vsi nebo políčko od ní, varování) –
 * přednost ve workeru; fronta (`world-queue.ts`) bere za „na mezi“ jen tyto vsi. Políčka do jednoho
 * od skupin se rozepíšou (9 na políčko) a se sídly se spojí rovností – ne rozsahem, ten plánovač
 * počítal jako všechna políčka × všechna sídla.
 */
export async function villagesNearCampaigns(db: Database): Promise<string[]> {
  const result = await db.execute<{ villageId: string }>(sql`
    SELECT v.id AS "villageId"
    FROM (
      SELECT DISTINCT c.x + dx AS x, c.y + dy AS y
      FROM journey_hold_cell c, generate_series(-1, 1) dx, generate_series(-1, 1) dy
    ) n
    JOIN settlement s ON s.grid_x = n.x AND s.grid_y = n.y AND s.archived_at IS NULL
    JOIN village v ON v.settlement_id = s.id AND NOT v.asleep
    UNION
    SELECT v.id
    FROM journey_hold_village h
    JOIN village v ON v.id = h.village_id AND NOT v.asleep
    JOIN settlement s ON s.id = v.settlement_id AND s.archived_at IS NULL
    WHERE h.alarmed`);
  return result.rows.map((row) => row.villageId);
}
