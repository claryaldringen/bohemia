// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookTab, BookTabs } from '@/lib/book';
import { BookPanel } from '../BookPanel';

// Kniha (web-ui.md – Kniha): záložky Kronika, Svět a Upozornění jako ikony, slova jen v popiscích;
// standardní dialog (křížek, Esc, klik mimo).

let host: HTMLDivElement;
let root: Root;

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

function render({
  tab = 'chronicle',
  tabs = ALL,
  unread = 0,
}: { tab?: BookTab; tabs?: BookTabs; unread?: number } = {}): {
  onSelect: ReturnType<typeof vi.fn>;
  onClose: ReturnType<typeof vi.fn>;
} {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  act(() =>
    root.render(
      <BookPanel tab={tab} tabs={tabs} unread={unread} onSelect={onSelect} onClose={onClose}>
        <p data-testid="book-content">obsah</p>
      </BookPanel>,
    ),
  );
  return { onSelect, onClose };
}

const tabEl = (tab: BookTab): HTMLButtonElement | null =>
  host.querySelector<HTMLButtonElement>(`[data-testid="book-tab-${tab}"]`);

describe('BookPanel', () => {
  it('tři záložky jako ikony, vybraná zvýrazněná, obsah záložky pod nimi', () => {
    render({ tab: 'world' });
    expect(host.querySelector('[data-testid="book-panel"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="book-content"]')?.textContent).toBe('obsah');
    expect(tabEl('chronicle')?.querySelector('img')?.getAttribute('src')).toBe(
      '/icons/resources/chronicle.png',
    );
    expect(tabEl('world')?.querySelector('img')?.getAttribute('src')).toBe(
      '/icons/resources/world.png',
    );
    expect(tabEl('notices')?.querySelector('img')?.getAttribute('src')).toBe(
      '/icons/resources/bell.png',
    );
    expect(tabEl('world')?.getAttribute('aria-selected')).toBe('true');
    expect(tabEl('chronicle')?.getAttribute('aria-selected')).toBe('false');
    // slova jen v popiscích: v záložce není text, jen ikona
    expect(tabEl('chronicle')?.textContent).toBe('');
    expect(tabEl('chronicle')?.getAttribute('aria-label')).toBe('Kronika');
    // vybraná záložka nemá popisek (fokus po kliknutí by ho nechal přes text), ostatní ano
    const tip = (tab: BookTab): Element | null | undefined =>
      tabEl(tab)?.closest('.tooltip-host')?.querySelector('[role="tooltip"]');
    expect(tip('world')).toBeNull();
    expect(tip('chronicle')?.textContent).toBe('Kronika [J]');
  });

  it('klik na záložku ji vybere', () => {
    const { onSelect } = render();
    act(() => tabEl('notices')!.click());
    expect(onSelect).toHaveBeenCalledWith('notices');
  });

  it('nepřečtená upozornění: číslo u záložky Upozornění', () => {
    render({ unread: 4 });
    expect(tabEl('notices')?.querySelector('[data-testid="book-tab-unread"]')?.textContent).toBe(
      '4',
    );
    render({ unread: 0 });
    expect(host.querySelector('[data-testid="book-tab-unread"]')).toBeNull();
  });

  it('svět v odříznuté krajině zašedne s důvodem v popisku; chybějící záložky nejsou', () => {
    render({ tabs: { chronicle: true, world: { blocked: 'Kolem je jen odříznutá krajina.' } } });
    expect(tabEl('world')?.disabled).toBe(true);
    expect(tabEl('world')?.closest('.tooltip-host')?.textContent).toContain(
      'Kolem je jen odříznutá krajina.',
    );
    render({ tab: 'notices', tabs: { chronicle: false, world: null } });
    expect(tabEl('chronicle')).toBeNull();
    expect(tabEl('world')).toBeNull();
    expect(tabEl('notices')).not.toBeNull();
  });

  it('křížek, Esc i klik mimo knihu zavřou', () => {
    const { onClose } = render();
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="book-close"]')!.click());
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })));
    act(() => host.querySelector<HTMLElement>('[data-testid="book-backdrop"]')!.click());
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
