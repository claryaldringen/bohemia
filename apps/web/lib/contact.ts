import 'server-only';
import { countContactMessagesSince, saveContactMessage } from '@bohemia/db';
import {
  CONTACT_MESSAGES_PER_DAY,
  CONTACT_TOO_MANY,
  CONTACT_WINDOW_MS,
  parseContactMessage,
} from './contact-input';
import { getDatabase } from './db';

// Zpráva provozovateli hry (web-ui.md – Záložka Kontakt): služba webu mimo hexagon jako
// přihlašování – žádná herní logika, jen uložení do tabulky `contact_message`.

/** Úložiště zpráv – v testech v paměti, ve hře tabulka `contact_message`. */
export interface ContactStore {
  countSince(playerId: string, since: Date): Promise<number>;
  save(message: { playerId: string; body: string; createdAt: Date }): Promise<void>;
}

/**
 * Uloží zprávu hráče: ořízne ji a ověří délku, pustí nejvýš `CONTACT_MESSAGES_PER_DAY` zpráv
 * hráče za posledních 24 skutečných hodin; jinak důvod česky.
 */
export async function sendContactMessage(
  store: ContactStore,
  playerId: string,
  input: unknown,
  now: Date,
): Promise<{ ok: true } | { error: string }> {
  const parsed = parseContactMessage(input);
  if ('error' in parsed) return parsed;
  const since = new Date(now.getTime() - CONTACT_WINDOW_MS);
  if ((await store.countSince(playerId, since)) >= CONTACT_MESSAGES_PER_DAY) {
    return { error: CONTACT_TOO_MANY };
  }
  await store.save({ playerId, body: parsed.body, createdAt: now });
  return { ok: true };
}

export function sendContactMessageForPlayer(
  playerId: string,
  input: unknown,
): Promise<{ ok: true } | { error: string }> {
  const db = getDatabase();
  return sendContactMessage(
    {
      countSince: (id, since) => countContactMessagesSince(db, id, since),
      save: (message) => saveContactMessage(db, message),
    },
    playerId,
    input,
    new Date(),
  );
}
