import { eq } from 'drizzle-orm';
import type { Database } from '../client';
import { worldIdentity } from '../schema';

/** Začátek a konec světa (ms od epochy) a jeho seed – docs/code/world.md – Identita světa. */
export interface WorldIdentity {
  startMs: number;
  endMs: number;
  seed: number;
}

/**
 * Zapíše identitu světa, když v databázi ještě žádná není, a vrátí uloženou – při prvním startu tu
 * právě zapsanou, jinak tu z prvního startu. Dva samostatné příkazy, ne jeden: souběžný první start
 * webu i workeru – `INSERT … ON CONFLICT DO NOTHING` druhého počká na potvrzení prvního a `SELECT`
 * pak už jeho řádek vidí (v jednom příkazu by čtení mělo snímek z doby před potvrzením).
 */
export async function claimWorldIdentity(
  db: Database,
  identity: WorldIdentity,
): Promise<WorldIdentity> {
  await db
    .insert(worldIdentity)
    .values({
      id: 1,
      startAt: new Date(identity.startMs),
      endAt: new Date(identity.endMs),
      seed: identity.seed,
    })
    .onConflictDoNothing();
  const [row] = await db.select().from(worldIdentity).where(eq(worldIdentity.id, 1));
  if (!row) throw new Error('Identita světa: řádek po zápisu chybí.');
  return { startMs: row.startAt.getTime(), endMs: row.endAt.getTime(), seed: row.seed };
}
