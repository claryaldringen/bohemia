import { describe, expect, it } from 'vitest';
import { BOOK_TAB_NAMES, BOOK_TABS, bookTabOnOpen, bookTabUsable, type BookTabs } from '../book';

// Kniha – upozornění, kronika, svět, rod, vazalové a válka v jednom panelu se záložkami
// (web-ui.md – Kniha).

const all: BookTabs = { chronicle: true, world: { blocked: null } };
const none: BookTabs = { chronicle: false, world: null };

describe('BOOK_TABS – pořadí záložek', () => {
  it('Upozornění první, pak Kronika, Svět, Rod, Vazalové (family-tree.md), Válka a poslední Kontakt', () => {
    expect(BOOK_TABS).toEqual([
      'notices',
      'chronicle',
      'world',
      'house',
      'vassals',
      'domain',
      'war',
      'contact',
    ]);
  });

  it('názvy záložek Rod a Vazalové', () => {
    expect(BOOK_TAB_NAMES.house).toBe('Rod');
    expect(BOOK_TAB_NAMES.vassals).toBe('Vazalové');
    expect(BOOK_TAB_NAMES.domain).toBe('Doména');
    expect(BOOK_TAB_NAMES.contact).toBe('Kontakt');
  });
});

describe('bookTabUsable – záložku jde otevřít', () => {
  it('upozornění, rod, vazalové, válka a kontakt vždy, kronika jen u živé vsi, svět jen nezašedlý', () => {
    expect(bookTabUsable('notices', none)).toBe(true);
    expect(bookTabUsable('house', none)).toBe(true);
    expect(bookTabUsable('vassals', none)).toBe(true);
    expect(bookTabUsable('war', none)).toBe(true);
    expect(bookTabUsable('contact', none)).toBe(true);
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

  it('bez nepřečtených čekající věci rodu – Vazalové', () => {
    expect(bookTabOnOpen({ unread: 0, waiting: 1, last: 'chronicle', tabs: all })).toBe('vassals');
    expect(bookTabOnOpen({ unread: 0, waiting: 1, last: 'house', tabs: all })).toBe('vassals');
    expect(bookTabOnOpen({ unread: 0, waiting: 1, last: null, tabs: none })).toBe('vassals');
  });

  it('jinak naposledy otevřená záložka', () => {
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'world', tabs: all })).toBe('world');
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'notices', tabs: all })).toBe('notices');
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'chronicle', tabs: all })).toBe(
      'chronicle',
    );
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'house', tabs: all })).toBe('house');
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'vassals', tabs: all })).toBe('vassals');
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'war', tabs: none })).toBe('war');
  });

  it('kniha ještě neotevřená, naposledy otevřená zašedlá nebo chybějící – první zleva', () => {
    const cut: BookTabs = { chronicle: true, world: { blocked: 'Odříznutá krajina.' } };
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: null, tabs: all })).toBe('notices');
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'world', tabs: cut })).toBe('notices');
    expect(bookTabOnOpen({ unread: 0, waiting: 0, last: 'chronicle', tabs: none })).toBe('notices');
  });
});
