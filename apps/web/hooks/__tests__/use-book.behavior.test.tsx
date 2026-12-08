// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BookTab, BookTabs } from '@/lib/book';
import { useBook, type BookControl } from '../use-book';

// Kniha (web-ui.md – Kniha): klik na knihu otevře nepřečtená upozornění, jinak naposledy otevřenou
// záložku; zkratky J a U otevřou knihu na své záložce, opakovaný stisk ji zavře.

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

/** Tři panely jako `useChronicle` / `useWorldDescription` / `useNotices` – otevření zavře ostatní. */
function Harness({ tabs, unread }: { tabs: BookTabs; unread: number }): null {
  const [open, setOpen] = useState<BookTab | null>(null);
  const panel = (tab: BookTab): { open: boolean; toggle: () => void; close: () => void } => ({
    open: open === tab,
    toggle: () => setOpen((now) => (now === tab ? null : tab)),
    close: () => setOpen((now) => (now === tab ? null : now)),
  });
  book = useBook({
    panels: { chronicle: panel('chronicle'), world: panel('world'), notices: panel('notices') },
    tabs,
    unread,
  });
  return null;
}

function render(tabs: BookTabs = ALL, unread = 0): void {
  act(() => root.render(<Harness tabs={tabs} unread={unread} />));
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

  it('bez nepřečtených výchozí Kronika, pak naposledy otevřená záložka', () => {
    render();
    run(() => book.toggle());
    expect(book.tab).toBe('chronicle');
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

  it('zavření z dřívějšího vykreslení (posluchač Esc okna) knihu zavře i tak', () => {
    render();
    const stale = book.close;
    run(() => book.toggle());
    expect(book.tab).toBe('chronicle');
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
