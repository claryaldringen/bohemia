import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../db', () => ({ getDatabase: vi.fn() }));

import { sendContactMessage, type ContactStore } from '../contact';
import {
  CONTACT_EMPTY,
  CONTACT_MESSAGE_MAX_CHARS,
  CONTACT_TOO_LONG,
  CONTACT_TOO_MANY,
  parseContactMessage,
} from '../contact-input';

// Zpráva provozovateli hry (web-ui.md – Záložka Kontakt): ověření na serveru a omezení počtu.

interface Saved {
  playerId: string;
  body: string;
  createdAt: Date;
}

function memoryStore(): ContactStore & { saved: Saved[] } {
  const saved: Saved[] = [];
  return {
    saved,
    countSince: async (playerId, since) =>
      saved.filter((m) => m.playerId === playerId && m.createdAt >= since).length,
    save: async (message) => {
      saved.push(message);
    },
  };
}

const HOUR = 60 * 60 * 1000;
const NOW = new Date('2026-12-21T12:00:00Z');
const later = (hours: number): Date => new Date(NOW.getTime() + hours * HOUR);

describe('parseContactMessage', () => {
  it('ořízne okrajové mezery, vnitřní řádky nechá', () => {
    expect(parseContactMessage({ message: '  ahoj\nsvěte \n' })).toEqual({ body: 'ahoj\nsvěte' });
  });

  it('prázdná zpráva a jiný tvar vstupu je chyba', () => {
    for (const input of [null, 'ahoj', {}, { message: 5 }, { message: '' }, { message: ' \n ' }]) {
      expect(parseContactMessage(input)).toEqual({ error: CONTACT_EMPTY });
    }
  });

  it('délka se měří po ořezání – nejvýš 2000 znaků', () => {
    const max = 'a'.repeat(CONTACT_MESSAGE_MAX_CHARS);
    expect(parseContactMessage({ message: ` ${max} ` })).toEqual({ body: max });
    expect(parseContactMessage({ message: `${max}a` })).toEqual({ error: CONTACT_TOO_LONG });
  });
});

describe('sendContactMessage', () => {
  it('uloží ořezanou zprávu hráče s časem odeslání', async () => {
    const store = memoryStore();
    expect(await sendContactMessage(store, 'p1', { message: ' ahoj ' }, NOW)).toEqual({ ok: true });
    expect(store.saved).toEqual([{ playerId: 'p1', body: 'ahoj', createdAt: NOW }]);
  });

  it('neplatnou zprávu neuloží', async () => {
    const store = memoryStore();
    expect(await sendContactMessage(store, 'p1', { message: ' ' }, NOW)).toEqual({
      error: CONTACT_EMPTY,
    });
    expect(store.saved).toEqual([]);
  });

  it('nejvýš 5 zpráv hráče za 24 hodin – šestou odmítne, jiného hráče pustí, po 24 h zase smí', async () => {
    const store = memoryStore();
    for (let i = 0; i < 5; i++) {
      expect(await sendContactMessage(store, 'p1', { message: `z${i}` }, later(i))).toEqual({
        ok: true,
      });
    }
    expect(await sendContactMessage(store, 'p1', { message: 'šestá' }, later(5))).toEqual({
      error: CONTACT_TOO_MANY,
    });
    expect(store.saved).toHaveLength(5);
    expect(await sendContactMessage(store, 'p2', { message: 'jiný' }, later(5))).toEqual({
      ok: true,
    });
    // první zpráva (čas 0) vypadne z okna až po 24 hodinách
    expect(await sendContactMessage(store, 'p1', { message: 'x' }, later(24))).toEqual({
      error: CONTACT_TOO_MANY,
    });
    expect(await sendContactMessage(store, 'p1', { message: 'x' }, later(24.5))).toEqual({
      ok: true,
    });
  });
});
