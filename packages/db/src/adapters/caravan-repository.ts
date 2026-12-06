import { and, asc, eq, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  isCurrentDigest,
  type CaravanMapRow,
  type CaravanMapVillage,
  type CaravanRepository,
  type MerchantCaravan,
} from '@bohemia/game';
import type { Database } from '../client';
import {
  caravanPlague,
  caravanToll,
  caravanWorld,
  merchantCaravan,
  settlement,
  village,
} from '../schema';

/** Jediný řádek `caravan_world`. */
const WORLD_ID = 1;

/** Fakta stezky ze souhrnu (`VillageDigest.caravanFacts`), jen platný tvar. */
function factsOf(value: unknown): CaravanMapVillage['caravanFacts'] {
  if (typeof value !== 'object' || value === null) return null;
  const { milliDays, fordBridges, trailM } = value as Record<string, unknown>;
  if (typeof milliDays !== 'number' || typeof fordBridges !== 'boolean') return null;
  return { milliDays, fordBridges, ...(typeof trailM === 'number' ? { trailM } : {}) };
}

/**
 * Fakta map jedním dotazem `settlement` ⋈ `village` – aktivní sídla s políčkem (`onCells` – jen na
 * zadaných mapách) a jejich vsi v pořadí založení.
 */
async function mapRows(db: Database, onCells?: SQL): Promise<CaravanMapRow[]> {
  const rows = await db
    .select({
      settlementId: settlement.id,
      gridX: settlement.gridX,
      gridY: settlement.gridY,
      weatherSeed: settlement.weatherSeed,
      villageId: village.id,
      asleep: village.asleep,
      version: village.version,
      digestVersion: village.digestVersion,
      shape: sql<number | null>`(${village.digest}->>'v')::int`,
      facts: sql<unknown>`${village.digest}->'caravanFacts'`,
      plague: sql<unknown>`${village.digest}->'plague'`,
    })
    .from(settlement)
    .leftJoin(village, eq(village.settlementId, settlement.id))
    .where(
      and(
        isNull(settlement.archivedAt),
        isNotNull(settlement.gridX),
        isNotNull(settlement.gridY),
        onCells,
      ),
    )
    .orderBy(asc(settlement.id), asc(village.createdAt), asc(village.id));
  const out = new Map<string, CaravanMapRow & { villages: CaravanMapVillage[] }>();
  for (const row of rows) {
    if (row.gridX === null || row.gridY === null) continue;
    let map = out.get(row.settlementId);
    if (!map) {
      map = {
        cell: { x: row.gridX, y: row.gridY },
        settlementId: row.settlementId,
        weatherSeed: row.weatherSeed,
        villages: [],
      };
      out.set(row.settlementId, map);
    }
    if (row.villageId === null) continue;
    const current = row.digestVersion === row.version && isCurrentDigest({ v: row.shape });
    map.villages.push({
      id: row.villageId,
      asleep: row.asleep ?? false,
      caravanFacts: current ? factsOf(row.facts) : null,
      plague: current && row.plague === true,
    });
  }
  return [...out.values()];
}

/**
 * Drizzle adaptér portu CaravanRepository (markets.md – Mýto a cesty karavan; plán mostů –
 * Úloha 5): karavany jako jsonb po klíči, jeden řádek stavu světa, paměť mýt po políčkách a paměť
 * moru po vsích (plán nákaz – Úloha 6). Fakta map jedním dotazem `settlement` ⋈ `village` – ze
 * souhrnu jen verze tvaru a pole `caravanFacts` a `plague` (stav vsi se nepřenáší); souhrn starší
 * verze stavu nebo jiného tvaru → fakta null a bez moru.
 */
export function createCaravanRepository(db: Database): CaravanRepository {
  return {
    async world() {
      const [row] = await db
        .select({ day: caravanWorld.day, startedDay: caravanWorld.startedDay })
        .from(caravanWorld)
        .where(eq(caravanWorld.id, WORLD_ID));
      return row ?? null;
    },

    async active(): Promise<MerchantCaravan[]> {
      const rows = await db
        .select({ body: merchantCaravan.body })
        .from(merchantCaravan)
        .orderBy(asc(merchantCaravan.key));
      return rows.map((r) => r.body);
    },

    async knownTolls(): Promise<Map<string, number>> {
      const rows = await db.select().from(caravanToll);
      return new Map(rows.map((r) => [`${r.x},${r.y}`, r.coins]));
    },

    async knownPlague(): Promise<Map<string, number>> {
      const rows = await db.select().from(caravanPlague);
      return new Map(rows.map((r) => [r.villageId, r.seenDay]));
    },

    maps(): Promise<CaravanMapRow[]> {
      return mapRows(db);
    },

    async mapsOn(cells): Promise<CaravanMapRow[]> {
      if (cells.length === 0) return [];
      return mapRows(
        db,
        or(...cells.map((c) => and(eq(settlement.gridX, c.x), eq(settlement.gridY, c.y)))),
      );
    },

    async saveDay(save): Promise<boolean> {
      return db.transaction(async (tx) => {
        const locked = await tx.execute<{ day: number }>(
          sql`SELECT day FROM caravan_world WHERE id = ${WORLD_ID} FOR UPDATE`,
        );
        const current = locked.rows[0]?.day ?? null;
        if (current !== save.fromDay) return false;
        if (current === null) {
          // první krok – souběžný první krok prohraje na primárním klíči
          const inserted = await tx
            .insert(caravanWorld)
            .values({ id: WORLD_ID, day: save.day, startedDay: save.startedDay })
            .onConflictDoNothing()
            .returning({ id: caravanWorld.id });
          if (inserted.length === 0) return false;
        } else {
          await tx
            .update(caravanWorld)
            .set({ day: save.day, startedDay: save.startedDay })
            .where(eq(caravanWorld.id, WORLD_ID));
        }
        if (save.gone.length > 0) {
          await tx.delete(merchantCaravan).where(inArray(merchantCaravan.key, [...save.gone]));
        }
        if (save.caravans.length > 0) {
          await tx
            .insert(merchantCaravan)
            .values(save.caravans.map((c) => ({ key: c.key, body: c })))
            .onConflictDoUpdate({ target: merchantCaravan.key, set: { body: sql`excluded.body` } });
        }
        const known: { x: number; y: number; coins: number; seenDay: number }[] = [];
        const forgotten: { x: number; y: number }[] = [];
        for (const [cell, coins] of save.tolls) {
          const [x, y] = cell.split(',').map(Number) as [number, number];
          if (coins > 0) known.push({ x, y, coins, seenDay: save.day });
          else forgotten.push({ x, y });
        }
        if (known.length > 0) {
          await tx
            .insert(caravanToll)
            .values(known)
            .onConflictDoUpdate({
              target: [caravanToll.x, caravanToll.y],
              set: { coins: sql`excluded.coins`, seenDay: sql`excluded.seen_day` },
            });
        }
        if (forgotten.length > 0) {
          await tx
            .delete(caravanToll)
            .where(
              or(...forgotten.map((c) => and(eq(caravanToll.x, c.x), eq(caravanToll.y, c.y)))),
            );
        }
        const sick: { villageId: string; seenDay: number }[] = [];
        const healed: string[] = [];
        for (const [villageId, seenDay] of save.plague) {
          if (seenDay === null) healed.push(villageId);
          else sick.push({ villageId, seenDay });
        }
        if (sick.length > 0) {
          await tx
            .insert(caravanPlague)
            .values(sick)
            .onConflictDoUpdate({
              target: caravanPlague.villageId,
              set: { seenDay: sql`excluded.seen_day` },
            });
        }
        if (healed.length > 0) {
          await tx.delete(caravanPlague).where(inArray(caravanPlague.villageId, healed));
        }
        return true;
      });
    },
  };
}
