// Vývojový účet pro lokální hraní bez registrace a ověřování e-mailu.
// Spuštění: npm run db:seed-dev (z kořene repa). Opakované spuštění účet obnoví (heslo, ověření).
// Účet má vývojový režim – v liště vedle data přeskočí čas o měsíc nebo rok.
import { createDatabase, databaseUrl } from '@bohemia/db';
import { DEV_EMAIL_DOMAIN } from '../lib/dev-login';
import { ensureDevAccount, refuseInProduction } from './dev-account';

// Jen pro lokální databázi – v produkci skript odmítne běžet. Ve vývoji se přihlásí i samotným
// jménem (lib/dev-login.ts doplní doménu); heslo je v dev-account.ts.
const DEV_USER = {
  name: 'Jarmil',
  email: `jarmil@${DEV_EMAIL_DOMAIN}`,
} as const;

async function main(): Promise<void> {
  refuseInProduction();
  const db = createDatabase(databaseUrl(process.env));
  try {
    await ensureDevAccount(db, DEV_USER);
    console.log(`Vývojový účet ${DEV_USER.email} je připravený (heslo v scripts/dev-account.ts).`);
  } finally {
    await db.$client.end();
  }
}

await main();
