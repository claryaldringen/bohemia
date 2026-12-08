import { describe, expect, it } from 'vitest';
import { bookTabOnOpen, bookTabUsable, type BookTabs } from '../book';

// Kniha – kronika, svět a upozornění v jednom panelu se záložkami (web-ui.md – Kniha).

const all: BookTabs = { chronicle: true, world: { blocked: null } };

describe('bookTabUsable – záložku jde otevřít', () => {
  it('upozornění vždy, kronika jen u živé vsi, svět jen nezašedlý', () => {
    expect(bookTabUsable('notices', { chronicle: false, world: null })).toBe(true);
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
  it('nepřečtená upozornění mají přednost', () => {
    expect(bookTabOnOpen({ unread: 2, last: 'world', tabs: all })).toBe('notices');
  });

  it('bez nepřečtených naposledy otevřená záložka', () => {
    expect(bookTabOnOpen({ unread: 0, last: 'world', tabs: all })).toBe('world');
    expect(bookTabOnOpen({ unread: 0, last: 'notices', tabs: all })).toBe('notices');
    expect(bookTabOnOpen({ unread: 0, last: 'chronicle', tabs: all })).toBe('chronicle');
  });

  it('naposledy otevřená zašedlá nebo chybějící – kronika, bez ní upozornění', () => {
    const cut: BookTabs = { chronicle: true, world: { blocked: 'Odříznutá krajina.' } };
    expect(bookTabOnOpen({ unread: 0, last: 'world', tabs: cut })).toBe('chronicle');
    expect(
      bookTabOnOpen({ unread: 0, last: 'world', tabs: { chronicle: false, world: null } }),
    ).toBe('notices');
    expect(
      bookTabOnOpen({ unread: 0, last: 'chronicle', tabs: { chronicle: false, world: null } }),
    ).toBe('notices');
  });
});
