// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BookTab, BookTabs } from '@/lib/book';
import { useBook, type BookControl } from '../use-book';

// Kniha (web-ui.md – Kniha): klik na knihu otevře nepřečtená upozornění, jinak čekající věci rodu,
// jinak naposledy otevřenou záložku; zkratky J a U otevřou knihu na své záložce, opakovaný stisk ji
// zavře.

let host: HTMLDivElement;
let root: Root;
let book: BookControl;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const ALL: BookTabs = { chronicle: true, world: { blocked: null } };

/**
 * Panely jako `useNotices` / `useChronicle` / `useWorldDescription` / rod / vazalové / válka –
 * otevření zavře ostatní.
 */
function Harness({
  tabs,
  unread,
  waiting,
}: {
  tabs: BookTabs;
  unread: number;
  waiting: number;
}): null {
  const [open, setOpen] = useState<BookTab | null>(null);
  const panel = (tab: BookTab): { open: boolean; toggle: () => void; close: () => void } => ({
    open: open === tab,
    toggle: () => setOpen((now) => (now === tab ? null : tab)),
    close: () => setOpen((now) => (now === tab ? null : now)),
  });
  book = useBook({
    panels: {
      notices: panel('notices'),
      chronicle: panel('chronicle'),
      world: panel('world'),
      house: panel('house'),
      vassals: panel('vassals'),
      domain: panel('domain'),
      war: panel('war'),
      contact: panel('contact'),
    },
    tabs,
    unread,
    waiting,
  });
  return null;
}

function render(tabs: BookTabs = ALL, unread = 0, waiting = 0): void {
  act(() => root.render(<Harness tabs={tabs} unread={unread} waiting={waiting} />));
}

function run(action: () => void): void {
  act(action);
}

describe('useBook', () => {
  it('klik na knihu: nepřečtená upozornění, druhý klik knihu zavře', () => {
    render(ALL, 3);
    expect(book.open).toBe(false);
    expect(book.tab).toBeNull();
    run(() => book.toggle());
    expect(book.tab).toBe('notices');
    run(() => book.toggle());
    expect(book.open).toBe(false);
  });

  it('čekající věci rodu bez nepřečtených upozornění: Vazalové', () => {
    render(ALL, 0, 2);
    run(() => book.toggle());
    expect(book.tab).toBe('vassals');
    run(() => book.toggle());
    render(ALL, 1, 2);
    run(() => book.toggle());
    expect(book.tab).toBe('notices');
  });

  it('bez nepřečtených a čekajících výchozí Upozornění (první zleva), pak naposledy otevřená', () => {
    render();
    run(() => book.toggle());
    expect(book.tab).toBe('notices');
    run(() => book.select('house'));
    expect(book.tab).toBe('house');
    run(() => book.close());
    expect(book.open).toBe(false);
    run(() => book.toggle());
    expect(book.tab).toBe('house');
    run(() => book.select('world'));
    expect(book.tab).toBe('world');
    run(() => book.close());
    expect(book.open).toBe(false);
    run(() => book.toggle());
    expect(book.tab).toBe('world');
  });

  it('zkratka otevře knihu na své záložce, na otevřené záložce knihu zavře', () => {
    render();
    run(() => book.toggleTab('notices'));
    expect(book.tab).toBe('notices');
    run(() => book.toggleTab('chronicle'));
    expect(book.tab).toBe('chronicle');
    run(() => book.toggleTab('chronicle'));
    expect(book.open).toBe(false);
  });

  it('oštěpy v liště otevřou knihu na záložce Válka, druhý klik ji zavře; Válka je pak naposledy otevřená', () => {
    render();
    run(() => book.toggleTab('war'));
    expect(book.tab).toBe('war');
    run(() => book.select('house'));
    expect(book.tab).toBe('house');
    run(() => book.toggleTab('war'));
    expect(book.tab).toBe('war');
    run(() => book.toggleTab('war'));
    expect(book.open).toBe(false);
    run(() => book.toggle());
    expect(book.tab).toBe('war');
  });

  it('záložka Kontakt jde otevřít vždy, střídá se s ostatními a kniha si ji pamatuje', () => {
    render();
    run(() => book.select('contact'));
    expect(book.tab).toBe('contact');
    run(() => book.select('house'));
    expect(book.tab).toBe('house');
    run(() => book.select('contact'));
    run(() => book.close());
    expect(book.open).toBe(false);
    run(() => book.toggle());
    expect(book.tab).toBe('contact');
  });

  it('zavření z dřívějšího vykreslení (posluchač Esc okna) knihu zavře i tak', () => {
    render();
    const stale = book.close;
    run(() => book.select('house'));
    expect(book.tab).toBe('house');
    run(() => stale());
    expect(book.open).toBe(false);
  });

  it('zašedlý svět ani kronika vymřelé vsi se neotevřou', () => {
    render({ chronicle: false, world: { blocked: 'Odříznutá krajina.' } });
    run(() => book.toggleTab('chronicle'));
    expect(book.open).toBe(false);
    run(() => book.toggle());
    expect(book.tab).toBe('notices');
    run(() => book.select('world'));
    expect(book.tab).toBe('notices');
  });
});
