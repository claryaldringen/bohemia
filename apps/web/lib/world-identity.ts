import { createDatabase, databaseUrl } from '@bohemia/db';
import { checkWorldIdentity, worldIdentityMode } from '@bohemia/server';

/**
 * Identita světa při startu webu (`instrumentation.ts`): první ostrý start ji zapíše, každý další
 * porovná s prostředím a při rozdílu proces ukončí – web nesmí běžet s jiným dneškem nebo jinou
 * kostrou světa než worker a uložená sídla (docs/code/world.md – Identita světa). Mimo produkci nic.
 * Vlastní krátký pool – `lib/db.ts` je `server-only` a instrumentace ho importovat nesmí.
 */
export async function checkWebWorldIdentity(): Promise<void> {
  if (worldIdentityMode(process.env) === 'off') return;
  const db = createDatabase(databaseUrl(process.env));
  try {
    await checkWorldIdentity(db, process.env, (message) => console.warn(`[web] ${message}`));
  } catch (error) {
    console.error(`[web] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  } finally {
    await db.$client.end();
  }
}
