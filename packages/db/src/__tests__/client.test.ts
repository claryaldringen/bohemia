import { describe, it, expect } from 'vitest';
import { createDatabase, createLockPool, databaseUrl, DB_TIMEOUTS } from '../client';

describe('databaseUrl', () => {
  it('použije DATABASE_URL, když je nastavená', () => {
    expect(
      databaseUrl({ DATABASE_URL: 'postgres://hra@db:5432/bohemia', NODE_ENV: 'production' }),
    ).toBe('postgres://hra@db:5432/bohemia');
  });

  it('lokálně bez DATABASE_URL použije Homebrew Postgres', () => {
    expect(databaseUrl({ NODE_ENV: 'development' })).toBe(
      'postgres://postgres@127.0.0.1:5432/bohemia',
    );
    expect(databaseUrl({})).toBe('postgres://postgres@127.0.0.1:5432/bohemia');
  });

  it('v produkci bez DATABASE_URL odmítne nastartovat', () => {
    expect(() => databaseUrl({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
    expect(() => databaseUrl({ NODE_ENV: 'production', DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
  });
});

describe('timeouty spojení', () => {
  // pool se nepřipojí, dokud se nedotáže – stačí přečíst jeho nastavení
  const url = 'postgres://postgres@127.0.0.1:1/nikde';

  it('běžný pool: zaseklý dotaz, transakce ani čekání na spojení nevisí navždy', async () => {
    const db = createDatabase(url);
    const options = db.$client.options;
    expect(options.statement_timeout).toBe(DB_TIMEOUTS.statementMs);
    expect(options.idle_in_transaction_session_timeout).toBe(DB_TIMEOUTS.idleInTransactionMs);
    expect(options.connectionTimeoutMillis).toBe(DB_TIMEOUTS.connectMs);
    await db.$client.end();
  });

  it('pool zámků hráčů: čekání na zámek bez statement_timeout, na volné spojení s mezí', async () => {
    const pool = createLockPool(url, 2);
    const options = pool.options;
    expect(options.statement_timeout).toBeUndefined();
    expect(options.connectionTimeoutMillis).toBe(DB_TIMEOUTS.lockConnectMs);
    await pool.end();
  });
});
