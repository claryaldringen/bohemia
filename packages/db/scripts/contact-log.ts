// Výpis zpráv provozovateli hry z kontaktního formuláře v knize (contact_message), od nejnovější:
// čas, e-mail a jméno hráče, text. Spuštění z kořene: npm run contact-log [-- --limit N]
// Databáze podle DATABASE_URL (jinak bohemia).
import { createDatabase, databaseUrl, listContactMessages } from '../src';

const DEFAULT_LIMIT = 50;
const USAGE = 'Použití: [--limit N]';

function limitOf(argv: readonly string[]): number {
  if (argv.length === 0) return DEFAULT_LIMIT;
  const limit = Number(argv[1]);
  if (argv.length !== 2 || argv[0] !== '--limit' || !Number.isInteger(limit) || limit < 1) {
    throw new Error(USAGE);
  }
  return limit;
}

async function main(): Promise<void> {
  const limit = limitOf(process.argv.slice(2));
  const db = createDatabase(databaseUrl(process.env));
  try {
    const messages = await listContactMessages(db, limit);
    for (const message of messages) {
      const who = message.name === '' ? message.email : `${message.email} (${message.name})`;
      console.log(`${message.createdAt.toISOString()}  ${who}`);
      for (const line of message.body.split('\n')) console.log(`  ${line}`);
      console.log('');
    }
    console.log(`Zpráv: ${messages.length}`);
  } finally {
    await db.$client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
