import { describe, expect, it } from 'vitest';
import { BOOK_TABS, bookTabOnOpen, bookTabUsable, type BookTabs } from '../book';

// Kniha – upozornění, kronika, svět, rod a válka v jednom panelu se záložkami (web-ui.md – Kniha).

const all: BookTabs = { chronicle: true, world: { blocked: null } };
const none: BookTabs = { chronicle: false, world: null };

describe('BOOK_TABS – pořadí záložek', () => {
  it('Upozornění první, pak Kronika, Svět, Rod a vazalové (Martin 9. 12. 2026) a Válka', () => {
    expect(BOOK_TABS).toEqual(['notices', 'chronicle', 'world', 'house', 'war']);
  });
});

describe('bookTabUsable – záložku jde otevřít', () => {
  it('upozornění, rod a válka vždy, kronika jen u živé vsi, svět jen nezašedlý', () => {
    expect(bookTabUsable('notices', none)).toBe(true);
    expect(bookTabUsable('house', none)).toBe(true);
    expect(bookTabUsable('war', none)).toBe(true);
    expect(bookTabUsable('chronicle', all)).toBe(true);
    expect(bookTabUsable('chronicle', { ...all, chronicle: false })).toBe(false);
    expect(bookTabUsable('world', all)).toBe(true);
    expect(bookTabUsable('world', { ...all, world: null })).toBe(false);
    expect(bookTabUsable('world', { ...all, world: { blocked: 'Odříznutá krajina.' } })).toBe(
      false,
    );
  });
});

describe('bookTabOnOpen – záložka po kliku na knihu', () => {
  it('nepřečtená upozornění mají přednost i před čekajícími věcmi rodu', () => {
    expect(bookTabOnOpen({ unread: 2, waiting: 0, last: 'world', tabs: all })).toBe('notices');
    expect(bookTabOnOpen({ unread: 2, waiting: 3, last: 'world', tabs: all })).toBe('notices');
  });

  it('bez nepřečtených čekající věci rodu – Rod a vazalové', () => {
    expect(bookTabOnOpen({ unread: 0, waiting: 1, last: 'chronicle', tabs: all })).toBe('house');
    expect(bookTabOnOpen({ unread: 0, waiting: 1, last: null, tabs: none })).toBe('house');
  });

  it('jinak naposledy otevřená záložka', () => {
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'world', tabs: all })).toBe('world');
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'notices', tabs: all })).toBe('notices');
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'chronicle', tabs: all })).toBe(
      'chronicle',
    );
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'house', tabs: all })).toBe('house');
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'war', tabs: none })).toBe('war');
  });

  it('kniha ještě neotevřená, naposledy otevřená zašedlá nebo chybějící – první zleva', () => {
    const cut: BookTabs = { chronicle: true, world: { blocked: 'Odříznutá krajina.' } };
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: null, tabs: all })).toBe('notices');
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'world', tabs: cut })).toBe('notices');
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'chronicle', tabs: none })).toBe('notices');
  });
});
