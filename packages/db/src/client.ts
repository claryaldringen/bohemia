import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

// Lokálně stačí Homebrew Postgres bez hesla; v produkci musí být DATABASE_URL nastavená.
const LOCAL_DATABASE_URL = 'postgres://postgres@127.0.0.1:5432/bohemia';

export function databaseUrl(env: { DATABASE_URL?: string; NODE_ENV?: string }): string {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (env.NODE_ENV === 'production') throw new Error('DATABASE_URL není nastavená.');
  return LOCAL_DATABASE_URL;
}

export type Database = NodePgDatabase<typeof schema> & { $client: Pool };

/**
 * Meze dotazů (návrh Clauda, arch-web-ops nález 8): zaseklý dotaz (síť, zámek řádku po spadlé
 * transakci) ani transakce, kterou klient opustil, nesmí držet spojení a frontu hráče navždy.
 * S rezervou: nejdelší běžný dotaz (načtení a uložení velké vsi, `strandedResults`) trvá zlomek
 * sekundy, nejdelší výpočet uvnitř transakce (krajina sídla při umístění) jednotky sekund.
 * Pool zámků hráčů `statement_timeout` nemá – `pg_advisory_lock` čeká, dokud zámek drží jiná
 * operace (i dlouhý dopočet).
 */
export const DB_TIMEOUTS = {
  /** Jeden dotaz (Postgres `statement_timeout`). */
  statementMs: 60_000,
  /** Nečinná otevřená transakce (Postgres `idle_in_transaction_session_timeout`). */
  idleInTransactionMs: 120_000,
  /** Čekání na volné spojení z poolu a jeho otevření. */
  connectMs: 30_000,
  /** Čekání na volné spojení z poolu zámků hráčů (drží ho celá operace hráče). */
  lockConnectMs: 120_000,
} as const;

export function createDatabase(url: string): Database {
  const pool = new Pool({
    connectionString: url,
    statement_timeout: DB_TIMEOUTS.statementMs,
    idle_in_transaction_session_timeout: DB_TIMEOUTS.idleInTransactionMs,
    connectionTimeoutMillis: DB_TIMEOUTS.connectMs,
  });
  return drizzle(pool, { schema });
}

/**
 * Malý pool jen pro zámky hráčů (`createPlayerLock`) – zámek drží spojení po celou operaci
 * (web 20, worker 2 spojení). Nečinné spojení se zavře až po 5 min – dotaz na ves přichází jednou
 * za herní den (≈ 86 s) a nemá pokaždé otevírat nové spojení; `keepAlive` pozná mrtvé spojení.
 */
export function createLockPool(url: string, max: number): Pool {
  const pool = new Pool({
    connectionString: url,
    max,
    idleTimeoutMillis: 300_000,
    connectionTimeoutMillis: DB_TIMEOUTS.lockConnectMs,
    keepAlive: true,
    application_name: 'bohemia-player-lock',
  });
  // chyba nečinného spojení (restart databáze) – pool ho sám zahodí, proces nesmí spadnout
  pool.on('error', (error) => console.warn(`Pool zámků hráčů: ${error.message}`));
  return pool;
}

/** Transakce Drizzle – ve všem, co adaptéry používají (select, insert, update, execute), jako `Database`. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Spojení, nebo transakce: adaptér nad ním běží stejně. */
export type Executor = Database | Transaction;
