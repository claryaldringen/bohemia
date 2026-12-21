'use client';

import { useState, type ReactElement } from 'react';
import { CONTACT_EMPTY, CONTACT_MESSAGE_MAX_CHARS } from '@/lib/contact-input';

/**
 * Záložka Kontakt v knize (web-ui.md – Záložka Kontakt; Martin 21. 12. 2026: „Udělej do knihy
 * další záložku, kde bude kontaktní formulář“): jedno pole zprávy a Odeslat – odesílatel je
 * přihlášený hráč. Po odeslání pole zmizí a zůstane věta „Zpráva odeslána.“ (nové otevření
 * záložky dá prázdný formulář); chyba se ukáže u formuláře. Formulář je výjimka z pravidla
 * „bez popisků“ (návrh Clauda).
 */
export function ContactPanel({
  onSend,
}: {
  /** Pošle zprávu na server; chyba spojení je na volajícím (vrací ji jako `{ error }`). */
  onSend: (message: string) => Promise<{ ok: true } | { error: string }>;
}): ReactElement {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (): Promise<void> => {
    if (sending) return;
    if (message.trim() === '') {
      setError(CONTACT_EMPTY);
      return;
    }
    setSending(true);
    setError(null);
    const result = await onSend(message);
    setSending(false);
    if ('error' in result) setError(result.error);
    else {
      setMessage('');
      setSent(true);
    }
  };

  return (
    <div data-testid="contact-panel" className="flex break-inside-avoid flex-col gap-2 text-sm">
      {sent ? (
        <p data-testid="contact-sent">Zpráva odeslána.</p>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <p>Napiš provozovateli hry – chybu, nápad nebo dotaz.</p>
          <textarea
            aria-label="Zpráva"
            data-testid="contact-message"
            value={message}
            rows={8}
            maxLength={CONTACT_MESSAGE_MAX_CHARS}
            onChange={(event) => {
              setMessage(event.target.value);
              setError(null);
            }}
            className="w-full resize-none rounded-sm border border-[#5c4526] bg-[#15100b] p-2 text-sm"
          />
          {error && (
            <span data-testid="contact-error" className="text-xs text-red-400">
              {error}
            </span>
          )}
          {/* barvu písma dává v knize `.book-flow button` – `text-[#ecdfc4]` by tam zrudla */}
          <button
            type="submit"
            data-testid="contact-send"
            disabled={sending}
            className="self-start rounded-sm border border-[#5c4526] bg-[#2b2219] px-3 py-1 text-sm hover:bg-[#3a2d1f] disabled:opacity-50"
          >
            Odeslat
          </button>
        </form>
      )}
    </div>
  );
}
