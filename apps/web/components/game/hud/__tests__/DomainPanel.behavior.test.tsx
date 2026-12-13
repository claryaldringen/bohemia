// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DomainSpareMode, MacroSpare } from '@bohemia/game';
import { BUNDLE_SLOTS, emptyBundle, formatAmount } from '@/lib/terms-view';
import { DomainPanel, type DomainSpareView } from '../DomainPanel';

// Záložka Doména (Martin 13. 12. 2026): tabulka – sloupce komodity, řádky sídla, dole součet;
// přepínač zásoba × roční přebytek; schodek červeně; slova jen v popiscích.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

type Load = (mode: DomainSpareMode) => Promise<DomainSpareView | null>;

async function render(load: Load): Promise<void> {
  await act(async () => {
    root.render(<DomainPanel load={load} />);
  });
}

const SPARE: MacroSpare = {
  ...emptyBundle(),
  grainKg: 1234,
  logs: 7,
  cattle: { cows: 3, youngOxen: 0, trainedOxen: 2 },
  coins: 0,
  people: { families: 0, men: 4, women: 0 },
  laborDays: 90,
};

const VIEW: DomainSpareView = {
  mode: 'stock',
  spare: SPARE,
  villages: [
    { villageId: 'v1', name: 'Vlkov', spare: { ...emptyBundle(), grainKg: 1000, logs: 5 } },
    { villageId: 'v2', name: 'Lhota', spare: { ...emptyBundle(), grainKg: 234, logs: 2 } },
  ],
};

const YEARLY: DomainSpareView = {
  mode: 'yearly',
  spare: null,
  villages: VIEW.villages.map((v) => ({ ...v, spare: null })),
};

const cellsOf = (el: Element | null | undefined): Element[] => [
  ...(el?.querySelectorAll('[data-testid="domain-spare-item"]') ?? []),
];

describe('DomainPanel', () => {
  it('tabulka: záhlaví komodit, řádek každého sídla a řádek součtu', async () => {
    const load = vi.fn<Load>(async () => VIEW);
    await render(load);
    expect(load).toHaveBeenCalledWith('stock');
    // záhlaví: jedna ikona na každou komoditu (název jen v popisku), jedna tabulka přes celý list
    const heads = [...host.querySelectorAll('thead th[data-slot]')];
    expect(heads.map((h) => h.getAttribute('data-slot'))).toEqual(BUNDLE_SLOTS.map((s) => s.key));
    expect(heads[0]?.querySelector('[aria-label="Obilí"]')).not.toBeNull();
    expect(host.querySelectorAll('[data-testid="domain-table"]')).toHaveLength(1);
    // 16 sloupců komodit + první sloupec sídla
    expect(host.querySelectorAll('thead th')).toHaveLength(BUNDLE_SLOTS.length + 1);
    expect(BUNDLE_SLOTS).toHaveLength(16);
    // sídla pod sebou
    const rows = [...host.querySelectorAll('[data-testid="domain-village-row"]')];
    expect(rows.map((r) => r.getAttribute('data-village'))).toEqual(['v1', 'v2']);
    expect(rows[0]?.textContent).toContain('Vlkov');
    // jedna buňka na komoditu a řádek, celkem 3 řádky × 16 komodit
    expect(host.querySelectorAll('[data-testid="domain-spare-item"]')).toHaveLength(
      BUNDLE_SLOTS.length * 3,
    );
    const own = (id: string, key: string): string | null =>
      host.querySelector(`[data-village="${id}"] [data-slot="${key}"]`)?.textContent ?? null;
    expect(own('v1', 'grainKg')).toBe(formatAmount(1000));
    expect(own('v2', 'logs')).toBe('2');
    // součet: všech 16 komodit (jeden řádek)
    const totalRows = [...host.querySelectorAll('[data-testid="domain-total-row"]')];
    expect(totalRows).toHaveLength(1);
    const totals = totalRows.flatMap(cellsOf);
    expect(totals.map((c) => c.getAttribute('data-slot'))).toEqual(BUNDLE_SLOTS.map((s) => s.key));
    const text = (key: string): string | null =>
      totals.find((c) => c.getAttribute('data-slot') === key)?.textContent ?? null;
    expect(text('grainKg')).toBe(formatAmount(1234));
    expect(text('logs')).toBe('7');
    expect(text('coins')).toBe('0');
    expect(text('men')).toBe('4');
    expect(totals[0]?.getAttribute('aria-label')).toBe(
      `Přebytek domény: obilí ${formatAmount(1234)} kg`,
    );
    // čísla jsou zarovnaná vpravo ve sloupci a nula je ztlumená
    expect(totals[0]?.className).toContain('text-right');
    expect(totals.find((c) => c.getAttribute('data-slot') === 'coins')?.className).toContain(
      'opacity-50',
    );
    // žádný nadpis textem a žádné záporné číslo
    expect(host.textContent).not.toContain('-');
  });

  it('schodek ukáže jako záporné číslo červeně', async () => {
    const poor: DomainSpareView = {
      ...VIEW,
      villages: [
        { villageId: 'v1', name: 'Vlkov', spare: { ...emptyBundle(), grainKg: -1500, logs: 5 } },
      ],
      spare: { ...SPARE, grainKg: -1500 },
    };
    await render(async () => poor);
    const cell = host.querySelector('[data-village="v1"] [data-slot="grainKg"]');
    expect(cell?.textContent).toBe(formatAmount(-1500));
    expect(cell?.className).toContain('text-red-400');
    expect(cell?.getAttribute('aria-label')).toContain(formatAmount(-1500));
    const logs = host.querySelector('[data-village="v1"] [data-slot="logs"]');
    expect(logs?.className).not.toContain('text-red');
  });

  it('přepínač přepne režim a zavolá načtení s režimem; roční režim ukáže pomlčky', async () => {
    const load = vi.fn<Load>(async (mode) => (mode === 'yearly' ? YEARLY : VIEW));
    await render(load);
    const modes = [...host.querySelectorAll('[data-testid="domain-mode"]')];
    expect(modes.map((m) => m.getAttribute('data-mode'))).toEqual(['stock', 'yearly']);
    expect(modes[0]?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      (modes[1] as HTMLElement).click();
    });
    expect(load).toHaveBeenLastCalledWith('yearly');
    expect(
      host
        .querySelector('[data-testid="domain-mode"][data-mode="yearly"]')
        ?.getAttribute('aria-pressed'),
    ).toBe('true');
    const items = [...host.querySelectorAll('[data-testid="domain-spare-item"]')];
    expect(items).toHaveLength(BUNDLE_SLOTS.length * 3);
    expect(items.every((c) => c.hasAttribute('data-pending') && c.textContent === '–')).toBe(true);
    expect(items[0]?.getAttribute('aria-label')).toContain('Počítá se.');
    await act(async () => {
      (modes[0] as HTMLElement).click();
    });
    expect(load).toHaveBeenLastCalledWith('stock');
    expect(host.querySelector('[data-village="v1"] [data-slot="grainKg"]')?.textContent).toBe(
      formatAmount(1000),
    );
  });

  it('při selhání ukáže chybu', async () => {
    await render(async () => null);
    expect(host.querySelector('[data-testid="domain-error"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="domain-spare-item"]')).toBeNull();
  });
});
