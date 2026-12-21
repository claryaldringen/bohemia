'use server';

import { sendContactMessageForPlayer } from '@/lib/contact';
import { NOT_SIGNED_IN, playerId } from './_shared';

/**
 * Zpráva provozovateli hry `{ message }` ze záložky Kontakt v knize (web-ui.md – Záložka Kontakt):
 * odesílatel je přihlášený hráč; text se ořízne, délku a počet zpráv za den ověří server.
 */
export async function sendContactMessage(
  input: unknown,
): Promise<{ ok: true } | { error: string }> {
  const id = await playerId();
  if (id === null) return { error: NOT_SIGNED_IN };
  return sendContactMessageForPlayer(id, input);
}
