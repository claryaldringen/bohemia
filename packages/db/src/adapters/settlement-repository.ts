import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import {
  premiumTypeOf,
  type NewCoSettlement,
  type NewSettlement,
  type OccupiedCell,
  type PremiumType,
  type Settlement,
  type SettlementRepository,
} from '@bohemia/game';
import type { Database, Executor } from '../client';
import { house, settlement, village } from '../schema';

type SettlementRow = typeof settlement.$inferSelect;

/**
 * `premiumType` z řádku – druhé sídlo na mapě (`map_settlement_id`) má sloupec null, krajina je ale
 * táž jako u sídla mapy, takže typ dostane od něj (`hostPremium`).
 */
function toSettlement(row: SettlementRow, hostPremium?: string | null): Settlement {
  return {
    id: row.id,
    ownerId: row.ownerId,
    isSeat: row.isSeat,
    landscapeSeed: row.landscapeSeed,
    layerVersions: row.layerVersions,
    worldCell: row.gridX === null || row.gridY === null ? null : { x: row.gridX, y: row.gridY },
    localCell: row.localX === null || row.localY === null ? null : { x: row.localX, y: row.localY },
    // uložený typ, který zanikl (premium-landscapes.md), se načte jako sídlo bez prémie
    premiumType: premiumTypeOf(row.mapSettlementId === null ? row.premiumType : hostPremium),
    skeleton: row.skeleton,
    ...(row.mapSettlementId === null ? {} : { mapSettlementId: row.mapSettlementId }),
    createdAt: row.createdAt,
  };
}

/** Řádky sídel na `Settlement` – druhým sídlům načte prémiový typ sídla mapy (jeden dotaz). */
async function toSettlements(db: Executor, rows: readonly SettlementRow[]): Promise<Settlement[]> {
  const hostIds = [...new Set(rows.flatMap((r) => (r.mapSettlementId ? [r.mapSettlementId] : [])))];
  const premiums = new Map<string, string | null>();
  if (hostIds.length > 0) {
    const hosts = await db
      .select({ id: settlement.id, premiumType: settlement.premiumType })
      .from(settlement)
      .where(inArray(settlement.id, hostIds));
    for (const h of hosts) premiums.set(h.id, h.premiumType);
  }
  return rows.map((r) =>
    toSettlement(r, r.mapSettlementId ? premiums.get(r.mapSettlementId) : null),
  );
}

/**
 * Sloupce nového sídla – poloha na mapě světa, nebo v místní mřížce odříznutého rodu; prémiový typ
 * patří zakladateli; výřez kostry (null = suchá mapa).
 */
function placeValues(input: NewSettlement): typeof settlement.$inferInsert {
  const premiumType = input.premiumType ?? null;
  const base = {
    ownerId: input.ownerId,
    landscapeSeed: input.landscapeSeed,
    layerVersions: input.layerVersions,
    premiumType,
    premiumOwnerId: premiumType ? input.ownerId : null,
    skeleton: input.skeleton ?? null,
  };
  return 'worldCell' in input
    ? { ...base, gridX: input.worldCell.x, gridY: input.worldCell.y }
    : { ...base, localX: input.localCell.x, localY: input.localCell.y };
}

/** Na sídle stojí ves (tabulka `village`) – podmínka pro dotazy nad `settlement`. */
export function hasVillage(db: Executor): ReturnType<typeof exists> {
  return exists(
    db
      .select({ one: sql`1` })
      .from(village)
      .where(eq(village.settlementId, settlement.id)),
  );
}

/**
 * Kolik hráčů má který prémiový typ (`premiumTypeCounts` – i v transakci umisťování); zaniklé typy
 * se nepočítají.
 */
export async function premiumTypeCountsOf(
  db: Executor,
): Promise<Partial<Record<PremiumType, number>>> {
  const rows = await db
    .select({
      type: settlement.premiumType,
      players: sql<number>`count(distinct ${settlement.premiumOwnerId})::integer`,
    })
    .from(settlement)
    .where(and(isNotNull(settlement.premiumType), isNotNull(settlement.premiumOwnerId)))
    .groupBy(settlement.premiumType);
  return Object.fromEntries(
    rows.flatMap((r) => {
      const type = premiumTypeOf(r.type);
      return type ? [[type, r.players]] : [];
    }),
  );
}

/**
 * Typ, který hráč dostal (`lastPremiumType`): i archivovaná a převedená sídla – typ patří hráči,
 * ne mapě, kterou zrovna drží; ale jen sídla s vsí nebo archivovaná – typ sídla, na kterém hráč
 * ještě nezaložil ves (odříznutý nováček před přesídlením), mu nepatří. Zaniklý typ = null.
 */
export async function lastPremiumTypeOf(
  db: Executor,
  playerId: string,
): Promise<PremiumType | null> {
  const [row] = await db
    .select({ type: settlement.premiumType })
    .from(settlement)
    .where(
      and(
        eq(settlement.premiumOwnerId, playerId),
        isNotNull(settlement.premiumType),
        or(isNotNull(settlement.archivedAt), hasVillage(db)),
      ),
    )
    .orderBy(desc(settlement.createdAt))
    .limit(1);
  return premiumTypeOf(row?.type);
}

/** Drizzle adaptér portu SettlementRepository – archivovaná sídla (`archived_at`) nevrací. */
export function createSettlementRepository(db: Database): SettlementRepository {
  async function findSeat(ownerId: string): Promise<Settlement | null> {
    const [row] = await db
      .select()
      .from(settlement)
      .where(and(eq(settlement.ownerId, ownerId), eq(settlement.isSeat, true)))
      .limit(1);
    return row ? toSettlement(row) : null;
  }

  return {
    findSeat,
    async listActive(ownerId): Promise<Settlement[]> {
      const rows = await db
        .select()
        .from(settlement)
        .where(
          and(
            eq(settlement.ownerId, ownerId),
            isNull(settlement.archivedAt),
            // čekající převod (odúmrť) – sídlo nepočítá starý ani nový držitel
            isNull(settlement.pendingOwnerId),
          ),
        )
        .orderBy(desc(settlement.isSeat), asc(settlement.createdAt), asc(settlement.id));
      return toSettlements(db, rows);
    },
    async ownersWithManyActive(): Promise<string[]> {
      const rows = await db
        .select({ ownerId: settlement.ownerId })
        .from(settlement)
        // aktivní sídla jako `listActive` (bez archivu a čekajícího převodu)
        // druhé sídlo na mapě se počítá taky: je to ves držitele (jídlo domény se posílá mezi jeho
        // vsemi); ve fázi 2 má druhou ves jiný hráč než host, takže se nic nemění – k rozhodnutí,
        // zda dvě vsi jednoho hráče na jedné mapě patří do domény, se vrátit v úloze 13b
        .where(and(isNull(settlement.archivedAt), isNull(settlement.pendingOwnerId)))
        .groupBy(settlement.ownerId)
        .having(sql`count(*) >= 2`)
        .orderBy(asc(settlement.ownerId));
      return rows.map((r) => r.ownerId);
    },
    async transferHolder(settlementId, fromOwnerId, toOwnerId): Promise<boolean> {
      // 1. krok převodu – podmíněný UPDATE: z více souběžných volání uspěje jedno; sídlo přestane
      // být sídelní (vymřelý hráč dostane při novém začátku nové)
      const rows = await db
        .update(settlement)
        .set({ pendingOwnerId: toOwnerId, isSeat: false })
        .where(
          and(
            eq(settlement.id, settlementId),
            eq(settlement.ownerId, fromOwnerId),
            isNull(settlement.pendingOwnerId),
            isNull(settlement.archivedAt),
          ),
        )
        .returning({ id: settlement.id });
      return rows.length > 0;
    },
    async acceptTransfers(ownerId): Promise<Settlement[]> {
      const rows = await db
        .update(settlement)
        .set({ ownerId, pendingOwnerId: null, isSeat: false })
        .where(and(eq(settlement.pendingOwnerId, ownerId), isNull(settlement.archivedAt)))
        .returning();
      return toSettlements(db, rows);
    },
    async archive(settlementId): Promise<boolean> {
      // Atomicky: z více souběžných volání archivuje jen jedno. Sídlo přestane být sídelní –
      // unikátní index pak pustí nové sídelní sídlo hráče.
      const rows = await db
        .update(settlement)
        .set({ isSeat: false, archivedAt: sql`now()` })
        .where(and(eq(settlement.id, settlementId), isNull(settlement.archivedAt)))
        .returning({ id: settlement.id });
      return rows.length > 0;
    },
    async createSeat(input): Promise<Settlement | null> {
      const existing = await findSeat(input.ownerId);
      if (existing) return existing;
      // Atomicky: při souběhu vyhraje jeden INSERT, ostatní narazí na unikátní index (sídelní
      // sídlo hráče, nebo obsazené políčko světa) a nic nezmění.
      const [created] = await db
        .insert(settlement)
        .values({ ...placeValues(input), isSeat: true })
        .onConflictDoNothing()
        .returning();
      if (created) return toSettlement(created);
      // souběžný požadavek téhož hráče mezitím sídlo založil; jinak je políčko cizí
      return findSeat(input.ownerId);
    },
    async create(input): Promise<Settlement | null> {
      if ('localCell' in input) {
        // Odříznutý rod (newcomers.md): sídlo v místní mřížce jen, dokud rod není na mapě světa.
        // Zámek řádku rodu (FOR SHARE) nechá umístění (`claim` – UPDATE téhož řádku) počkat na
        // konec zápisu; umístěný rod mezitím → null (odchod pokračuje větví světa).
        return db.transaction(async (tx) => {
          const [own] = await tx
            .select({ id: house.id })
            .from(house)
            .where(
              and(
                eq(house.playerId, input.ownerId),
                eq(house.kind, 'player'),
                isNull(house.endedAt),
                isNull(house.placedAt),
              ),
            )
            .for('share');
          if (!own) return null;
          const [created] = await tx
            .insert(settlement)
            .values({ ...placeValues(input), isSeat: false })
            .onConflictDoNothing()
            .returning();
          return created ? toSettlement(created) : null;
        });
      }
      // Atomicky: obsazené políčko světa hlídá unikátní index – druhý INSERT nic nezmění.
      const [created] = await db
        .insert(settlement)
        .values({ ...placeValues(input), isSeat: false })
        .onConflictDoNothing()
        .returning();
      return created ? toSettlement(created) : null;
    },
    async createCoSettlement(input: NewCoSettlement): Promise<Settlement | null> {
      // Zámek řádku sídla mapy seřadí souběžná založení; jen aktivní sídlo mapy (ne druhé sídlo).
      // Unikátní `settlement_map_uq` hlídá, že mapa má nejvýš jedno druhé sídlo.
      return db.transaction(async (tx) => {
        const [host] = await tx
          .select()
          .from(settlement)
          .where(
            and(
              eq(settlement.id, input.mapSettlementId),
              isNull(settlement.archivedAt),
              isNull(settlement.mapSettlementId),
            ),
          )
          .for('update');
        if (!host) return null;
        const [created] = await tx
          .insert(settlement)
          .values({
            ownerId: input.ownerId,
            isSeat: false,
            landscapeSeed: host.landscapeSeed,
            weatherSeed: host.weatherSeed,
            layerVersions: host.layerVersions,
            skeleton: host.skeleton,
            gridX: host.gridX,
            gridY: host.gridY,
            localX: host.localX,
            localY: host.localY,
            premiumType: null,
            mapSettlementId: host.id,
          })
          .onConflictDoNothing()
          .returning();
        return created ? toSettlement(created, host.premiumType) : null;
      });
    },
    async coSettlementsOf(mapSettlementId): Promise<Settlement[]> {
      const rows = await db
        .select()
        .from(settlement)
        .where(and(eq(settlement.mapSettlementId, mapSettlementId), isNull(settlement.archivedAt)))
        .orderBy(asc(settlement.createdAt), asc(settlement.id));
      return toSettlements(db, rows);
    },
    async occupiedCells(): Promise<OccupiedCell[]> {
      const rows = await db
        .select({ ownerId: settlement.ownerId, x: settlement.gridX, y: settlement.gridY })
        .from(settlement)
        .where(
          and(
            isNull(settlement.archivedAt),
            isNotNull(settlement.gridX),
            // druhé sídlo na mapě políčko nezabírá (leží na něm sídlo mapy)
            isNull(settlement.mapSettlementId),
          ),
        );
      return rows.flatMap((r) =>
        r.x === null || r.y === null ? [] : [{ ownerId: r.ownerId, cell: { x: r.x, y: r.y } }],
      );
    },
    async holderAt(cell): Promise<string | null> {
      // podmínka `archived_at IS NULL` = predikát částečného unikátního indexu `settlement_grid_idx`
      const [row] = await db
        .select({ ownerId: settlement.ownerId })
        .from(settlement)
        .where(
          and(
            eq(settlement.gridX, cell.x),
            eq(settlement.gridY, cell.y),
            isNull(settlement.archivedAt),
            isNull(settlement.mapSettlementId),
          ),
        )
        .limit(1);
      return row?.ownerId ?? null;
    },
    async find(settlementId): Promise<Settlement | null> {
      const [row] = await db
        .select()
        .from(settlement)
        .where(and(eq(settlement.id, settlementId), isNull(settlement.archivedAt)))
        .limit(1);
      return row ? (await toSettlements(db, [row]))[0]! : null;
    },
    premiumTypeCounts(): Promise<Partial<Record<PremiumType, number>>> {
      return premiumTypeCountsOf(db);
    },
    lastPremiumType(playerId): Promise<PremiumType | null> {
      return lastPremiumTypeOf(db, playerId);
    },
    async assignWorldCell(settlementId, cell): Promise<Settlement | null> {
      // Jen sídlu bez polohy (podmíněný UPDATE) – souběžná volání ho neposunou dvakrát.
      await db
        .update(settlement)
        .set({ gridX: cell.x, gridY: cell.y })
        .where(
          and(
            eq(settlement.id, settlementId),
            isNull(settlement.archivedAt),
            isNull(settlement.gridX),
          ),
        );
      const [row] = await db
        .select()
        .from(settlement)
        .where(and(eq(settlement.id, settlementId), isNull(settlement.archivedAt)))
        .limit(1);
      // přes `toSettlements`: druhé sídlo na mapě (poloha už je vyplněná) dostane typ ze sídla mapy
      return row ? (await toSettlements(db, [row]))[0]! : null;
    },
  };
}
