// Zpráva provozovateli hry (web-ui.md – Záložka Kontakt): meze a ověření tvaru, sdílené
// formulářem v knize i server action. Čísla jsou návrh Clauda.

/** Nejdelší zpráva po ořezání okrajových mezer (znaky). */
export const CONTACT_MESSAGE_MAX_CHARS = 2000;
/** Nejvýš tolik zpráv hráče za `CONTACT_WINDOW_MS` – ochrana proti zahlcení. */
export const CONTACT_MESSAGES_PER_DAY = 5;
/** Okno omezení: 24 skutečných hodin. */
export const CONTACT_WINDOW_MS = 24 * 60 * 60 * 1000;

export const CONTACT_EMPTY = 'Napiš zprávu.';
export const CONTACT_TOO_LONG = `Zpráva je moc dlouhá – nejvýš ${CONTACT_MESSAGE_MAX_CHARS} znaků.`;
export const CONTACT_TOO_MANY = 'Dnes už jsi poslal dost zpráv – zkus to zítra.';

/** Text zprávy ze vstupu `{ message }` ořezaný o okrajové mezery, nebo důvod česky. */
export function parseContactMessage(input: unknown): { body: string } | { error: string } {
  const message =
    typeof input === 'object' && input !== null && 'message' in input ? input.message : null;
  if (typeof message !== 'string') return { error: CONTACT_EMPTY };
  const body = message.trim();
  if (body === '') return { error: CONTACT_EMPTY };
  if (body.length > CONTACT_MESSAGE_MAX_CHARS) return { error: CONTACT_TOO_LONG };
  return { body };
}
