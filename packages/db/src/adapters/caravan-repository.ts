import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import {
  DISCOVERIES,
  isCurrentDigest,
  type CaravanLedgerEntry,
  type CaravanMapRow,
  type CaravanMapVillage,
  type CaravanRepository,
  type Discovery,
  type MerchantCaravan,
  type Tiding,
  type TidingFact,
  TIDINGS,
  type CaravanRaidTrace,
} from '@bohemia/game';
import type { Database } from '../client';
import {
  caravanPlague,
  caravanRaid,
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

/** Zboží zápisu vyúčtování – jen číselné položky (tvar, ne obsah). */
function goodsOf(value: unknown): CaravanLedgerEntry['bought'] | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const out: Record<string, number> = {};
  for (const [good, amount] of Object.entries(value)) {
    if (typeof amount === 'number' && Number.isFinite(amount)) out[good] = amount;
  }
  return out as CaravanLedgerEntry['bought'];
}

/**
 * Vyúčtování kupců karavan ze souhrnu (`VillageDigest.caravanLedger` – plán kupecké ekonomiky
 * 2026-12-06, Rozhodnutí plánu 12): jen pole a v něm zápisy platného tvaru (klíč, den, mince,
 * zboží, naložené – Úloha 3b, ceny pro přeprodej – markets.md, Rozhodnutí plánu kupecké ekonomiky,
 * bod 16); jinak null.
 */
function ledgerOf(value: unknown): CaravanLedgerEntry[] | null {
  if (!Array.isArray(value)) return null;
  const out: CaravanLedgerEntry[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== 'object' || item === null) continue;
    const { key, day, coins, bought, paid, cargo, loaded, prices } = item as Record<
      string,
      unknown
    >;
    if (typeof key !== 'string' || typeof day !== 'number' || typeof coins !== 'number') continue;
    const goods = [goodsOf(bought), goodsOf(paid), goodsOf(cargo)] as const;
    if (goods[0] === null || goods[1] === null || goods[2] === null) continue;
    // naložené do nákladu (Úloha 3b) – chybí v zápisu z doby před nákladem; neplatné = chybí
    const load = loaded === undefined ? null : goodsOf(loaded);
    // ceny dne skladného zboží (bod 16) – chybí v zápisu z doby před přeprodejem; neplatné = chybí
    const seen = prices === undefined ? null : goodsOf(prices);
    out.push({
      key,
      day,
      coins,
      bought: goods[0],
      paid: goods[1],
      cargo: goods[2],
      ...(load ? { loaded: load } : {}),
      ...(seen ? { prices: seen } : {}),
    });
  }
  return out;
}

/** Políčko mapy `{ x, y }` – jen celá čísla. */
function cellOf(value: unknown): { x: number; y: number } | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as Record<string, unknown>;
  return Number.isInteger(x) && Number.isInteger(y) ? { x: x as number, y: y as number } : null;
}

/** Fakt zprávy platného tvaru (`TidingFact`), jinak null. */
function factOf(value: unknown): TidingFact | null {
  if (typeof value !== 'object' || value === null) return null;
  const f = value as Record<string, unknown>;
  if (f.kind === 'discovery') {
    const discovery = f.discovery as Discovery;
    return DISCOVERIES.includes(discovery) ? { kind: 'discovery', discovery } : null;
  }
  if (f.kind === 'raid') {
    const cell = cellOf(f.cell);
    return cell && typeof f.day === 'number' ? { kind: 'raid', cell, day: f.day } : null;
  }
  if (f.kind === 'plague') {
    const cell = f.cell === null ? null : cellOf(f.cell);
    if (f.cell !== null && cell === null) return null;
    const { villageId, name, seen, sick, cells } = f;
    if (typeof villageId !== 'string' || typeof name !== 'string') return null;
    if (typeof seen !== 'number' || typeof sick !== 'boolean') return null;
    return {
      kind: 'plague',
      villageId,
      name,
      cell,
      seen,
      sick,
      ...(typeof cells === 'number' ? { cells } : {}),
    };
  }
  return null;
}

/**
 * Zprávy vsi ze souhrnu (`VillageDigest.tidings` – plán zpráv 2026-12-08, Úloha 2): jen pole
 * a v něm zprávy platného tvaru (fakt a den poznání); jinak null.
 */
function tidingsOf(value: unknown): Tiding[] | null {
  if (!Array.isArray(value)) return null;
  const out: Tiding[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== 'object' || item === null) continue;
    const { fact, since } = item as Record<string, unknown>;
    const parsed = factOf(fact);
    if (parsed !== null && typeof since === 'number') out.push({ fact: parsed, since });
  }
  return out;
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
      ledger: sql<unknown>`${village.digest}->'caravanLedger'`,
      tidings: sql<unknown>`${village.digest}->'tidings'`,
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
    const ledger = current ? ledgerOf(row.ledger) : null;
    const tidings = current ? tidingsOf(row.tidings) : null;
    map.villages.push({
      id: row.villageId,
      asleep: row.asleep ?? false,
      caravanFacts: current ? factsOf(row.facts) : null,
      plague: current && row.plague === true,
      ...(ledger ? { ledger } : {}),
      ...(tidings && tidings.length > 0 ? { tidings } : {}),
    });
  }
  return [...out.values()];
}

/**
 * Drizzle adaptér portu CaravanRepository (markets.md – Mýto a cesty karavan; plán mostů –
 * Úloha 5): karavany jako jsonb po klíči, jeden řádek stavu světa, paměť mýt po políčkách a paměť
 * moru po vsích (plán nákaz – Úloha 6). Fakta map jedním dotazem `settlement` ⋈ `village` – ze
 * souhrnu jen verze tvaru a pole `caravanFacts`, `plague`, `caravanLedger` a `tidings` (plán
 * zpráv – Úloha 2; stav vsi se nepřenáší); souhrn starší verze stavu nebo jiného tvaru → fakta null, bez
 * moru, bez vyúčtování a bez zpráv.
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

    async raids(fromDay): Promise<CaravanRaidTrace[]> {
      const rows = await db
        .select()
        .from(caravanRaid)
        .where(gte(caravanRaid.day, fromDay))
        .orderBy(asc(caravanRaid.key));
      return rows.map((r) => ({
        key: r.key,
        cell: { x: r.x, y: r.y },
        day: r.day,
        ...(r.atX !== null && r.atZ !== null ? { at: { x: r.atX, z: r.atZ } } : {}),
        ...(r.refugee ? { refugee: r.refugee } : {}),
      }));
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
        // stopy přepadení (plán zpráv – Úloha 4): nové a změněné celé, starší než rok pryč
        const raids = save.raids ?? [];
        if (raids.length > 0) {
          await tx
            .insert(caravanRaid)
            .values(
              raids.map((r) => ({
                key: r.key,
                x: r.cell.x,
                y: r.cell.y,
                day: r.day,
                atX: r.at?.x ?? null,
                atZ: r.at?.z ?? null,
                refugee: r.refugee ?? null,
              })),
            )
            .onConflictDoUpdate({
              target: caravanRaid.key,
              set: { refugee: sql`excluded.refugee` },
            });
        }
        await tx.delete(caravanRaid).where(lt(caravanRaid.day, save.day - TIDINGS.raidDays));
        return true;
      });
    },
  };
}
