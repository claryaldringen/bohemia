import { and, count, desc, eq, gte } from 'drizzle-orm';
import type { Executor } from '../client';
import { contactMessage, user } from '../schema';

// Zprávy provozovateli hry z kontaktního formuláře (web-ui.md – Záložka Kontakt). Služba webu
// mimo hexagon jako přihlašování – žádný port v `packages/game`; čas dodává volající.

/** Zpráva provozovateli s účtem odesílatele (výpis `npm run contact-log`). */
export interface ContactMessage {
  id: number;
  playerId: string;
  email: string;
  name: string;
  body: string;
  createdAt: Date;
}

export async function saveContactMessage(
  db: Executor,
  message: { playerId: string; body: string; createdAt: Date },
): Promise<void> {
  await db.insert(contactMessage).values(message);
}

/** Počet zpráv hráče od času `since` včetně (omezení počtu zpráv za den). */
export async function countContactMessagesSince(
  db: Executor,
  playerId: string,
  since: Date,
): Promise<number> {
  const rows = await db
    .select({ n: count() })
    .from(contactMessage)
    .where(and(eq(contactMessage.playerId, playerId), gte(contactMessage.createdAt, since)));
  return rows[0]?.n ?? 0;
}

/** Zprávy od nejnovější, nejvýš `limit`. */
export async function listContactMessages(db: Executor, limit: number): Promise<ContactMessage[]> {
  return db
    .select({
      id: contactMessage.id,
      playerId: contactMessage.playerId,
      email: user.email,
      name: user.name,
      body: contactMessage.body,
      createdAt: contactMessage.createdAt,
    })
    .from(contactMessage)
    .innerJoin(user, eq(user.id, contactMessage.playerId))
    .orderBy(desc(contactMessage.createdAt), desc(contactMessage.id))
    .limit(limit);
}
