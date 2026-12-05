import { rm } from 'node:fs/promises';
import { Client } from 'pg';
import { prepareTestDatabase } from '@bohemia/db/test-database';
import { MAIL_OUTBOX_DIR } from '../playwright.config';

/**
 * Testovací databáze (`TEST_DATABASE`) se založí, když neexistuje, dostane aktuální migrace
 * a začíná prázdná, stejně jako outbox e-mailů. Prázdný je i svět karavan kupců – nepatří žádnému
 * hráči, takže ho `TRUNCATE "user"` nesmaže: `test:db` (stejná databáze) po sobě nechá
 * `caravan_world` na dni 100–130 a první worker e2e (herní den ≈ 49 000) by pak v jednom kroku
 * dopočítával ≈ 49 000 dní karavan – minuty bez přerušení, kdy smyčka tažení workeru stojí (válka
 * dvou hráčů 5. 12. 2026 nedočkala nájezdu). Prázdný svět začne rozjezdem `CARAVAN_WARMUP_DAYS`.
 */
export default async function globalSetup(): Promise<void> {
  const url = await prepareTestDatabase();
  const client = new Client({ connectionString: url });
  await client.connect();
  await client.query(
    `TRUNCATE "user", "session", "account", "verification",
       merchant_caravan, caravan_world, caravan_toll, caravan_plague CASCADE`,
  );
  await client.end();
  await rm(MAIL_OUTBOX_DIR, { recursive: true, force: true });
}
