// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookTab, BookTabs } from '@/lib/book';
import { BookPanel } from '../BookPanel';

// Kniha (web-ui.md – Kniha): záložky Upozornění, Kronika, Svět, Rod, Vazalové a Válka jako ikony,
// slova jen v popiscích; standardní dialog (křížek, Esc, klik mimo).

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
  vassals = 0,
  waiting = 0,
}: { tab?: BookTab; tabs?: BookTabs; unread?: number; vassals?: number; waiting?: number } = {}): {
  onSelect: ReturnType<typeof vi.fn>;
  onClose: ReturnType<typeof vi.fn>;
  onOpenChange: ReturnType<typeof vi.fn>;
} {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  const onOpenChange = vi.fn();
  act(() =>
    root.render(
      <BookPanel
        tab={tab}
        tabs={tabs}
        unread={unread}
        vassals={vassals}
        waiting={waiting}
        onSelect={onSelect}
        onClose={onClose}
        onOpenChange={onOpenChange}
      >
        <p>obsah</p>
      </BookPanel>,
    ),
  );
  return { onSelect, onClose, onOpenChange };
}

const tabEl = (tab: BookTab): HTMLButtonElement | null =>
  host.querySelector<HTMLButtonElement>(`[data-testid="book-tab-${tab}"]`);

describe('BookPanel', () => {
  it('osm záložek jako ikony, Upozornění první, vybraná zvýrazněná, obsah pod nimi', () => {
    render({ tab: 'world' });
    expect(
      [...host.querySelectorAll('[role="tab"]')].map((el) => el.getAttribute('data-testid')),
    ).toEqual([
      'book-tab-notices',
      'book-tab-chronicle',
      'book-tab-world',
      'book-tab-house',
      'book-tab-vassals',
      'book-tab-domain',
      'book-tab-war',
      'book-tab-contact',
    ]);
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
    expect(tabEl('house')?.querySelector('img')?.getAttribute('src')).toBe(
      '/icons/house/banner.png',
    );
    expect(tabEl('house')?.getAttribute('aria-label')).toBe('Rod');
    expect(tabEl('vassals')?.querySelector('img')?.getAttribute('src')).toBe(
      '/icons/house/shield.png',
    );
    expect(tabEl('vassals')?.getAttribute('aria-label')).toBe('Vazalové');
    expect(tabEl('domain')?.querySelector('img')?.getAttribute('src')).toBe(
      '/icons/resources/manor.png',
    );
    expect(tabEl('domain')?.getAttribute('aria-label')).toBe('Doména');
    expect(tabEl('war')?.querySelector('img')?.getAttribute('src')).toBe('/icons/house/spears.png');
    expect(tabEl('war')?.getAttribute('aria-label')).toBe('Válka');
    expect(tabEl('contact')?.querySelector('img')?.getAttribute('src')).toBe(
      '/icons/house/pen.png',
    );
    expect(tabEl('contact')?.getAttribute('aria-label')).toBe('Kontakt');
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
    expect(tip('notices')?.textContent).toBe('Upozornění [U]');
    expect(tip('house')?.textContent).toBe('Rod');
    expect(tip('vassals')?.textContent).toBe('Vazalové');
    // válka zkratku nemá (oštěpy v liště ji neměly)
    expect(tip('war')?.textContent).toBe('Válka');
  });

  it('Válka: nadpis kapitoly na levé stránce a název dialogu', () => {
    render({ tab: 'war' });
    expect(host.querySelector('[data-testid="book-title"]')?.textContent).toBe('Válka');
    expect(host.querySelector('[data-testid="book-panel"]')?.getAttribute('aria-label')).toBe(
      'Válka',
    );
    expect(tabEl('war')?.getAttribute('aria-selected')).toBe('true');
  });

  it('Vazalové: počet vazalů u štítu, pečeť jen když něco čeká; Rod je nemá', () => {
    render({ tab: 'vassals', vassals: 2 });
    expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Vazalové');
    expect(tabEl('vassals')?.querySelector('[data-testid="house-vassal-count"]')?.textContent).toBe(
      '2',
    );
    expect(host.querySelector('[data-testid="book-tab-waiting"]')).toBeNull();
    render({ tab: 'house', vassals: 2, waiting: 3 });
    expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Rod');
    expect(tabEl('vassals')?.querySelector('[data-testid="book-tab-waiting"]')?.textContent).toBe(
      '3',
    );
    expect(tabEl('house')?.querySelector('[data-testid="house-vassal-count"]')).toBeNull();
    expect(tabEl('house')?.querySelector('[data-testid="book-tab-waiting"]')).toBeNull();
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
    expect(tabEl('house')).not.toBeNull();
    expect(tabEl('vassals')).not.toBeNull();
    expect(tabEl('war')).not.toBeNull();
  });

  it('křížek, Esc i klik mimo knihu zavřou', () => {
    const { onClose } = render();
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="book-close"]')!.click());
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })));
    act(() => host.querySelector<HTMLElement>('[data-testid="book-backdrop"]')!.click());
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('s dialogem z rodu nad knihou (Odvody, Odúmrť) Esc knihu nezavře – patří tomu dialogu', () => {
    const onClose = vi.fn();
    act(() =>
      root.render(
        <BookPanel
          tab="house"
          tabs={ALL}
          unread={0}
          vassals={0}
          waiting={0}
          onSelect={() => {}}
          onClose={onClose}
          closeOnEscape={false}
        >
          <p>obsah</p>
        </BookPanel>,
      ),
    );
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('kniha je samostatná obrazovka: otevření a zmizení oznámí volajícímu (scéna pod ní stojí)', () => {
    const { onOpenChange } = render();
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    act(() => root.render(<p>nic</p>));
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });

  describe('stránkování', () => {
    // jsdom nemá rozložení: obsah má 5× šířku okna = 3 rozložení (šířka 500, mezera 56)
    function mockLayout(scrollWidth: number): void {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(scrollWidth);
    }
    afterEach(() => vi.restoreAllMocks());
    const number = (): string | undefined =>
      host.querySelector('[data-testid="book-page-number"]')?.textContent?.replace(/\s/g, '');

    it('šipky a klávesy ←/→ listují po rozloženích, na krajích se vypnou', () => {
      mockLayout(500 * 3 + 56 * 2);
      render();
      expect(number()).toBe('1–2/6');
      const prev = host.querySelector<HTMLButtonElement>('[data-testid="book-prev"]')!;
      const next = host.querySelector<HTMLButtonElement>('[data-testid="book-next"]')!;
      expect(prev.disabled).toBe(true);
      act(() => next.click());
      expect(number()).toBe('3–4/6');
      act(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' })));
      expect(number()).toBe('5–6/6');
      expect(next.disabled).toBe(true);
      act(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft' })));
      expect(number()).toBe('3–4/6');
    });

    it('kolečko listuje a jiná záložka začíná na první stránce', () => {
      mockLayout(500 * 3 + 56 * 2);
      render();
      const flow = host.querySelector('[data-testid="book-content"]')!;
      act(() =>
        flow.dispatchEvent(
          new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }),
        ),
      );
      expect(number()).toBe('3–4/6');
      render({ tab: 'world' });
      expect(number()).toBe('1–2/6');
    });

    it('krátký obsah má jedno rozložení a šipky jsou zašedlé', () => {
      mockLayout(500);
      render();
      expect(number()).toBe('1–2/2');
      expect(host.querySelector<HTMLButtonElement>('[data-testid="book-next"]')!.disabled).toBe(
        true,
      );
    });
  });
});
