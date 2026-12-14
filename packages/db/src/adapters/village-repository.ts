import { and, asc, between, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  contagionMapAt,
  discoveryYearsAt,
  isCurrentDigest,
  nearbyRefresh,
  settlementMerchantStops,
  type ContagionMap,
  type DiscoveryYears,
  type MerchantStop,
  type VillageDigestRecord,
  type VillageMapRecords,
  type VillageRecord,
  type VillageRepository,
  type VillageStamp,
  type VillageYearLog,
  type VillageYearRow,
  type VillageYearStock,
} from '@bohemia/game';
import type { Database } from '../client';
import { createInboxRepository } from './inbox-repository';
import { createNoticeRepository } from './notice-repository';
import { createSettlementRepository } from './settlement-repository';
import { createVillageHolds } from './village-holds';
import { encodeVillageState, type EncodedVillageState } from './village-state-codec';
import { storedVillageState, villageDerivedColumns } from './village-state-row';
import { caravanWorld, settlement, village, villageYear } from '../schema';

type VillageRow = typeof village.$inferSelect;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Sloupce zápisu stavu bez zemské části: denní část (kodek – village-state-codec.ts), otisk země,
 * odvozené sloupce a souhrn (zdroj pravdy je stav) s verzí, kterou zápis vsi dá (`digestVersion`
 * = nová `version`). Starý jsonb `state` se vynuluje (líný převod).
 */
type WrittenColumns = Omit<
  typeof village.$inferInsert,
  'settlementId' | 'name' | 'digestVersion'
> & { digestVersion: number | SQL };

function written(
  encoded: EncodedVillageState,
  state: VillageRecord['state'],
  digestVersion: number | SQL,
): WrittenColumns {
  return {
    state: null,
    stateDay: encoded.day,
    landHash: encoded.landHash,
    ...villageDerivedColumns(state),
    digestVersion,
  };
}

/** Celý řádek nové vsi – zem se zapisuje vždy (i pro testy, které vkládají řádek samy). */
export function newVillageRow(
  settlementId: string,
  name: string,
  state: VillageRecord['state'],
): WrittenColumns & Pick<typeof village.$inferInsert, 'settlementId' | 'name'> {
  const encoded = encodeVillageState(state);
  return {
    settlementId,
    name,
    ...written(encoded, state, 1),
    stateLand: encoded.land(),
    version: 1,
  };
}

type SavedRow = Pick<VillageRow, 'id' | 'settlementId' | 'name' | 'version'>;

/** Řádek deníku vsi pro zápis. */
function yearValues(villageId: string, r: VillageYearRow): typeof villageYear.$inferInsert {
  const { year, day, adults, children, births, deaths, deathsHunger } = r;
  return {
    villageId,
    year,
    day,
    adults,
    children,
    births,
    deaths,
    deathsHunger,
    harvestKg: r.harvestKg,
    storesKg: r.storesKg,
    hungryDays: r.hungryDays,
    fieldM2: r.fieldM2,
    sownM2: r.sownM2,
    data: {
      herds: r.herds,
      stewardOn: r.stewardOn,
      built: r.built,
      sonsLeft: r.sonsLeft,
      disasters: r.disasters,
      chronicleFull: r.chronicleFull,
      stock: r.stock,
    },
  };
}

/** Přepis řádku deníku při shodě (ves + rok): všechny sloupce z nové hodnoty. */
function yearConflictSet(): Record<string, SQL> {
  return {
    day: sql`excluded.day`,
    adults: sql`excluded.adults`,
    children: sql`excluded.children`,
    births: sql`excluded.births`,
    deaths: sql`excluded.deaths`,
    deathsHunger: sql`excluded.deaths_hunger`,
    harvestKg: sql`excluded.harvest_kg`,
    storesKg: sql`excluded.stores_kg`,
    hungryDays: sql`excluded.hungry_days`,
    fieldM2: sql`excluded.field_m2`,
    sownM2: sql`excluded.sown_m2`,
    data: sql`excluded.data`,
    writtenAt: sql`now()`,
  };
}

function toRecord(row: VillageRow): VillageRecord {
  return {
    id: row.id,
    settlementId: row.settlementId,
    name: row.name,
    state: storedVillageState(row),
    version: row.version,
  };
}

/**
 * Sloupce otisku vsi – den dopočtu a spánek jsou uložené sloupce (odvozené ze stavu při zápisu),
 * stav se nepřenáší ani nedekóduje.
 */
const STAMP_COLUMNS = {
  id: village.id,
  settlementId: village.settlementId,
  name: village.name,
  version: village.version,
  lastDay: village.lastDay,
  asleep: village.asleep,
};

/** lastDay je ve stavu vždy; null by znamenalo poškozený řádek – ves je pak „nejvíc pozadu“. */
function toStamp(row: Omit<VillageStamp, 'lastDay'> & { lastDay: number | null }): VillageStamp {
  return { ...row, lastDay: row.lastDay ?? 0 };
}

/**
 * Zápis stavu vsi s kontrolou verze. Zpět jen identitu, jméno a verzi – stav (u velké vsi přes
 * 1 MB JSON) má volající v ruce. Napřed bez země (otisk země se shoduje s uloženým – zem se
 * nepřepíše ani nekomprimuje); když se nic nezapsalo, zem se změnila (nebo jde o starý řádek bez
 * `land_hash`), nebo je verze jiná – druhý pokus zapíše i zem a o konfliktu verze rozhodne sám.
 */
async function updateState(
  tx: Pick<Database, 'update'>,
  villageId: string,
  state: VillageRecord['state'],
  expectedVersion: number,
): Promise<SavedRow | undefined> {
  const encoded = encodeVillageState(state);
  const values = {
    ...written(encoded, state, sql`${village.version} + 1`),
    version: sql`${village.version} + 1`,
    updatedAt: sql`now()`,
  };
  const sameVersion = and(eq(village.id, villageId), eq(village.version, expectedVersion));
  const returning = {
    id: village.id,
    settlementId: village.settlementId,
    name: village.name,
    version: village.version,
  };
  const [kept] = await tx
    .update(village)
    .set(values)
    .where(and(sameVersion, eq(village.landHash, encoded.landHash)))
    .returning(returning);
  if (kept) return kept;
  const [rewritten] = await tx
    .update(village)
    .set({ ...values, stateLand: encoded.land() })
    .where(sameVersion)
    .returning(returning);
  return rewritten;
}

/** Verze jedné vsi dvojice nesedí – `saveMap` vrátí transakci zpět. */
class MapVersionConflict extends Error {}

/** Řádky deníku vsi za dokončené roky (idempotentně: ves + rok). */
async function writeYearRows(
  tx: Pick<Database, 'insert'>,
  villageId: string,
  yearRows: readonly VillageYearRow[],
): Promise<void> {
  await tx
    .insert(villageYear)
    .values(yearRows.map((r) => yearValues(villageId, r)))
    .onConflictDoUpdate({
      target: [villageYear.villageId, villageYear.year],
      set: yearConflictSet(),
    });
}

/**
 * Drizzle adaptér portu VillageRepository – optimistické zamykání přes sloupec version. Sídlo
 * může mít víc vsí; první ves sídla zakládá `create` atomicky (zámek řádku sídla). Ze seedu světa
 * `worldSeed` jsou zastávky stezek (`merchantStopsOf`), roky ciziny odříznutého nováčka
 * (`discoveriesOf`), seed nákaz s políčkem mapy (`contagionOf`) a řeky kostry k sousedům v okolí vsi;
 * den prvního kroku světa karavan (`caravanStartDay`) z `caravan_world`
 * (`nearbyRefresh`) – povinný na všech místech, kde se úložiště zakládá. Upozornění o přepadení
 * karavany (`raidNotices`) zapisuje do `player_notice`.
 */
export function createVillageRepository(db: Database, worldSeed: number): VillageRepository {
  // Druhé sídlo na mapě čte seed počasí, zastávky, novinky i nákazy ze sídla mapy – krajina je táž.
  // Jedna podmínka místo samostatného dotazu navíc: sídlo mapy, nebo samo sebe (jediná ves).
  const mapSettlementIs = (settlementId: string): SQL =>
    sql`${settlement.id} = coalesce((select s2.map_settlement_id from settlement s2 where s2.id = ${settlementId}::uuid), ${settlementId}::uuid)`;
  // Hledání podle klíče založení jde přes unikátní index `village_origin_uq` (sloupec `origin`).
  const byOrigin = async (origin: string): Promise<VillageRecord | null> => {
    const [row] = await db
      .select()
      .from(village)
      .where(eq(village.origin, origin))
      .orderBy(asc(village.createdAt))
      .limit(1);
    return row ? toRecord(row) : null;
  };
  // schránka vsí nad tabulkou `village_inbox` (docs/code/world.md – Schránka vsi)
  const inbox = createInboxRepository(db);
  const settlements = createSettlementRepository(db);
  const repository: VillageRepository = {
    inbox,
    // bariéra ves × tažení (village-holds.ts) – dopočet vsi nepředběhne tažení u ní
    holds: createVillageHolds(db),
    // okolí vsi v pevné dny (nearby.ts) – dopočet zapíše snímek sousedních vsí před dnem obnovy;
    // sousedé z otisků vsí, jejich souhrnů (svobodní) a sídel, bez načtení stavů – každé úložiště
    // v DB ho má, ať den snímku nezávisí na tom, kdo ves přes den obnovy dopočítá; se seedem světa
    // i řeky kostry k sousedům (výprava člunem)
    nearby: nearbyRefresh({
      worldSeed,
      villages: {
        inbox,
        stampsOf: (ids) => repository.stampsOf(ids),
        stampsOfVillages: (ids) => repository.stampsOfVillages(ids),
        digestsOf: (ids) => repository.digestsOf(ids),
      },
      settlements,
    }),
    // upozornění o přepadení karavany (raid-notices.ts) – dopočet vsi je zapíše držiteli, když ves
    // poprvé uslyší o přepadení; každé úložiště v DB ho má, ať upozornění dostane i hráč, jehož
    // ves dopočítal worker
    raidNotices: { settlements, notices: createNoticeRepository(db) },

    async find(villageId): Promise<VillageRecord | null> {
      // id vsi přichází i zvenku (cookie, vstup akce) – jiný řetězec než UUID by dotaz shodil
      if (!UUID.test(villageId)) return null;
      const [row] = await db.select().from(village).where(eq(village.id, villageId)).limit(1);
      return row ? toRecord(row) : null;
    },

    async weatherSeedOf(settlementId): Promise<number | null> {
      if (!UUID.test(settlementId)) return null;
      const [row] = await db
        .select({ weatherSeed: settlement.weatherSeed })
        .from(settlement)
        .where(mapSettlementIs(settlementId))
        .limit(1);
      return row?.weatherSeed ?? null;
    },

    async merchantStopsOf(settlementId): Promise<readonly MerchantStop[] | null> {
      if (!UUID.test(settlementId)) return null;
      const [row] = await db
        .select({ x: settlement.gridX, y: settlement.gridY, skeleton: settlement.skeleton })
        .from(settlement)
        .where(mapSettlementIs(settlementId))
        .limit(1);
      if (!row) return null;
      const cell = row.x === null || row.y === null ? null : { x: row.x, y: row.y };
      return settlementMerchantStops(worldSeed, cell, row.skeleton);
    },

    async caravanStartDay(): Promise<number | null> {
      const [row] = await db
        .select({ startedDay: caravanWorld.startedDay })
        .from(caravanWorld)
        .limit(1);
      return row?.startedDay ?? null;
    },

    async discoveriesOf(settlementId): Promise<DiscoveryYears | 'in-world' | null> {
      if (!UUID.test(settlementId)) return null;
      const [row] = await db
        .select({ x: settlement.gridX, y: settlement.gridY })
        .from(settlement)
        .where(mapSettlementIs(settlementId))
        .limit(1);
      if (!row) return null;
      // ves ve světě zná novinky jen ze zpráv (news.md – Objevy z ciziny); odříznutý nováček (sídlo
      // bez políčka) od roku ciziny (plán zpráv – Rozhodnutí plánu 4)
      if (row.x !== null && row.y !== null) return 'in-world';
      return discoveryYearsAt(worldSeed, null);
    },

    async contagionOf(settlementId): Promise<ContagionMap | null> {
      if (!UUID.test(settlementId)) return null;
      const [row] = await db
        .select({ x: settlement.gridX, y: settlement.gridY })
        .from(settlement)
        .where(mapSettlementIs(settlementId))
        .limit(1);
      if (!row) return null;
      // odříznutý nováček (sídlo bez políčka světa) nákazy nemá (plán 2026-12-04-plagues.md –
      // Rozhodnutí plánu, bod 2)
      const cell = row.x === null || row.y === null ? null : { x: row.x, y: row.y };
      return contagionMapAt(worldSeed, cell);
    },

    async listBySettlement(settlementId): Promise<VillageRecord[]> {
      const rows = await db
        .select()
        .from(village)
        .where(eq(village.settlementId, settlementId))
        .orderBy(asc(village.createdAt), asc(village.id));
      return rows.map(toRecord);
    },

    async create(settlementId, name, state): Promise<VillageRecord | null> {
      // Atomicky: souběžná založení první vsi se seřadí na zámku řádku sídla – projde jen první,
      // ostatní už ves uvidí. Neznámé sídlo nemá co zamknout – nic se nezaloží.
      return db.transaction(async (tx) => {
        const [owner] = await tx
          .select({ id: settlement.id })
          .from(settlement)
          .where(eq(settlement.id, settlementId))
          .for('update');
        if (!owner) return null;
        const [existing] = await tx
          .select({ id: village.id })
          .from(village)
          .where(eq(village.settlementId, settlementId))
          .limit(1);
        if (existing) return null;
        const [row] = await tx
          .insert(village)
          .values(newVillageRow(settlementId, name, state))
          .returning();
        return row ? toRecord(row) : null;
      });
    },

    findByOrigin: byOrigin,

    async addOnce(settlementId, name, state): Promise<VillageRecord | null> {
      const origin = state.origin;
      if (origin === undefined) throw new Error('Ves bez klíče založení (origin).');
      if (!UUID.test(settlementId)) return null;
      // Atomicky: souběžná vybavení téže schránky se seřadí na zámku řádku sídla – druhé už ves
      // s klíčem uvidí a vrátí ji.
      try {
        return await db.transaction(async (tx) => {
          const [owner] = await tx
            .select({ id: settlement.id })
            .from(settlement)
            .where(eq(settlement.id, settlementId))
            .for('update');
          if (!owner) return null;
          const [existing] = await tx
            .select()
            .from(village)
            .where(eq(village.origin, origin))
            .limit(1);
          if (existing) return toRecord(existing);
          // jedna ves, jedna mapa – sídlo s jinou vsí nic nezaloží
          const [other] = await tx
            .select({ id: village.id })
            .from(village)
            .where(eq(village.settlementId, settlementId))
            .limit(1);
          if (other) return null;
          const [row] = await tx
            .insert(village)
            .values(newVillageRow(settlementId, name, state))
            .returning();
          return row ? toRecord(row) : null;
        });
      } catch (error) {
        // souběh na různých sídlech: unikátní index `village_origin_uq` pustil jen jednu ves (index
        // `village_settlement_uq` – jinou ves sídla – zámek řádku sídla nepustí, `byOrigin` pak null)
        if (!isUniqueViolation(error)) throw error;
        return byOrigin(origin);
      }
    },

    async save(villageId, state, expectedVersion, yearRows = []): Promise<VillageRecord | null> {
      // dvojice vsí na jedné mapě se zapisuje jen společně (jinak by se mapa rozešla)
      if (state.mapShare) throw new Error('Ves se sdílenou mapou se ukládá jen přes saveMap.');
      if (yearRows.length === 0) {
        const row = await updateState(db, villageId, state, expectedVersion);
        return row ? { ...row, state } : null;
      }
      // řádky deníku jen s úspěšným zápisem stavu, v téže transakci (idempotentně: ves + rok)
      return db.transaction(async (tx) => {
        const row = await updateState(tx, villageId, state, expectedVersion);
        if (!row) return null;
        await writeYearRows(tx, villageId, yearRows);
        return { ...row, state };
      });
    },

    async findMap(villageId): Promise<VillageMapRecords | null> {
      if (!UUID.test(villageId)) return null;
      const [own] = await db
        .select({ settlementId: village.settlementId, mapSettlementId: settlement.mapSettlementId })
        .from(village)
        .innerJoin(settlement, eq(settlement.id, village.settlementId))
        .where(eq(village.id, villageId))
        .limit(1);
      if (!own) return null;
      // z druhé vsi sídlo mapy přímo, z vsi hostu druhé sídlo na jeho mapě – aktivní přednostně,
      // jinak archivované (konec hry druhého pána host nezamkne; archiv hostu se tolerovat umí také)
      const hostSettlementId = own.mapSettlementId ?? own.settlementId;
      const co = await db
        .select({ id: settlement.id })
        .from(settlement)
        .where(eq(settlement.mapSettlementId, hostSettlementId))
        .orderBy(sql`${settlement.archivedAt} NULLS FIRST`, sql`${settlement.createdAt} DESC`)
        .limit(1);
      const guestSettlementId = co[0]?.id;
      if (guestSettlementId === undefined) return null;
      const rows = await db
        .select()
        .from(village)
        .where(inArray(village.settlementId, [hostSettlementId, guestSettlementId]));
      const host = rows.find((r) => r.settlementId === hostSettlementId);
      const guest = rows.find((r) => r.settlementId === guestSettlementId);
      return host && guest ? { host: toRecord(host), guest: toRecord(guest) } : null;
    },

    async saveMap(host, guest): Promise<VillageMapRecords | null> {
      // Obě vsi v jedné transakci; konflikt verze kterékoli ji vrátí zpět (nic se nezapíše).
      try {
        return await db.transaction(async (tx) => {
          const savedHost = await updateState(tx, host.id, host.state, host.expectedVersion);
          const savedGuest = await updateState(tx, guest.id, guest.state, guest.expectedVersion);
          if (!savedHost || !savedGuest) throw new MapVersionConflict();
          if (host.yearRows?.length) await writeYearRows(tx, host.id, host.yearRows);
          if (guest.yearRows?.length) await writeYearRows(tx, guest.id, guest.yearRows);
          return {
            host: { ...savedHost, state: host.state },
            guest: { ...savedGuest, state: guest.state },
          };
        });
      } catch (error) {
        if (error instanceof MapVersionConflict) return null;
        throw error;
      }
    },

    async rename(villageId, name): Promise<boolean> {
      // Jméno je mimo stav simulace – verze (zámek stavu) se nemění.
      const rows = await db
        .update(village)
        .set({ name, updatedAt: sql`now()` })
        .where(eq(village.id, villageId))
        .returning({ id: village.id });
      return rows.length > 0;
    },

    async digestsOf(villageIds): Promise<VillageDigestRecord[]> {
      const ids = villageIds.filter((id) => UUID.test(id));
      if (ids.length === 0) return [];
      // jen malý souhrn (pár KB) – stav vsi se nepřenáší ani neparsuje
      const rows = await db
        .select({
          id: village.id,
          settlementId: village.settlementId,
          name: village.name,
          version: village.version,
          digest: village.digest,
        })
        .from(village)
        // souhrn jen k uložené verzi stavu (zápis mimo adaptér ho zneplatní)
        .where(and(inArray(village.id, ids), eq(village.digestVersion, village.version)));
      return rows.flatMap(({ digest, ...row }) =>
        isCurrentDigest(digest) ? [{ ...row, digest }] : [],
      );
    },

    async stampsOf(settlementIds): Promise<VillageStamp[]> {
      if (settlementIds.length === 0) return [];
      const rows = await db
        .select(STAMP_COLUMNS)
        .from(village)
        .where(inArray(village.settlementId, [...settlementIds]))
        .orderBy(asc(village.createdAt), asc(village.id));
      return rows.map(toStamp);
    },

    async mapPartnerOwnersOf(settlementIds): Promise<ReadonlyMap<string, string>> {
      if (settlementIds.length === 0) return new Map();
      // druhé sídlo na mapě: z sídla mapy jeho druhé sídlo (`map_settlement_id = id`), z druhého
      // sídla sídlo mapy (`id = map_settlement_id`) – oba tvary jdou po indexech sídel
      const partner = alias(settlement, 'map_partner');
      const rows = await db
        .select({ settlementId: settlement.id, ownerId: partner.ownerId })
        .from(settlement)
        .innerJoin(
          partner,
          and(
            or(
              eq(partner.mapSettlementId, settlement.id),
              eq(partner.id, settlement.mapSettlementId),
            ),
            isNull(partner.archivedAt),
          ),
        )
        .where(inArray(settlement.id, [...settlementIds]));
      return new Map(rows.map((r) => [r.settlementId, r.ownerId]));
    },

    async stampsOfVillages(villageIds): Promise<VillageStamp[]> {
      const ids = villageIds.filter((id) => UUID.test(id));
      if (ids.length === 0) return [];
      const rows = await db.select(STAMP_COLUMNS).from(village).where(inArray(village.id, ids));
      return rows.map(toStamp);
    },

    async archivedOf(villageIds): Promise<string[]> {
      const ids = villageIds.filter((id) => UUID.test(id));
      if (ids.length === 0) return [];
      const rows = await db
        .select({ id: village.id })
        .from(village)
        .innerJoin(settlement, eq(settlement.id, village.settlementId))
        .where(and(inArray(village.id, ids), sql`${settlement.archivedAt} IS NOT NULL`));
      return rows.map((r) => r.id);
    },
  };
  return repository;
}

/** Porušení unikátního indexu (PostgreSQL 23505) – Drizzle chybu někdy obalí (`cause`). */
export function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error, depth = 0; e && depth < 3; depth++) {
    const code = (e as { code?: unknown }).code;
    if (code === '23505') return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Čtení deníku vsí (`VillageYearLog`): zásoby vsí na konci roků z `village_year.data.stock` –
 * roční přírůstek v záložce Doména. Řádky zapsané před ukládáním zásob vynechá.
 */
export function createVillageYearLog(db: Database): VillageYearLog {
  return {
    async stocksOf(villageIds, fromYear, toYear): Promise<VillageYearStock[]> {
      if (villageIds.length === 0) return [];
      const rows = await db
        .select({
          villageId: villageYear.villageId,
          year: villageYear.year,
          data: villageYear.data,
        })
        .from(villageYear)
        .where(
          and(
            inArray(villageYear.villageId, [...villageIds]),
            between(villageYear.year, fromYear, toYear),
          ),
        );
      return rows.flatMap((r) =>
        r.data.stock ? [{ villageId: r.villageId, year: r.year, stock: r.data.stock }] : [],
      );
    },
  };
}
