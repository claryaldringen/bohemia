// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MacroSpare } from '@bohemia/game';
import { BUNDLE_SLOTS, emptyBundle, formatAmount } from '@/lib/terms-view';
import { DomainPanel, type DomainSpareView } from '../DomainPanel';

// Záložka Doména (Martin 13. 12. 2026): jen přebytek vlastních vsí rodu, u všech komodit; ikony
// s čísly, slova jen v popiscích.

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

async function render(load: () => Promise<DomainSpareView | null>): Promise<void> {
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
  spare: SPARE,
  villages: [
    { villageId: 'v1', name: 'Vlkov', spare: { ...emptyBundle(), grainKg: 1000, logs: 5 } },
    { villageId: 'v2', name: 'Lhota', spare: { ...emptyBundle(), grainKg: 234, logs: 2 } },
  ],
};

describe('DomainPanel', () => {
  it('ukáže přebytek všech komodit jako ikony s čísly', async () => {
    const load = vi.fn(async () => VIEW);
    await render(load);
    expect(load).toHaveBeenCalledTimes(1);
    // řádek každého sídla a řádek součtu, v každém ikona na každé políčko svazku (i s nulou)
    const rows = [...host.querySelectorAll('[data-testid="domain-village-row"]')];
    expect(rows.map((r) => r.getAttribute('data-village'))).toEqual(['v1', 'v2']);
    expect(rows[0]?.textContent).toContain('Vlkov');
    const own = (id: string, key: string): string | null =>
      host.querySelector(`[data-village="${id}"] [data-slot="${key}"]`)?.textContent ?? null;
    expect(own('v1', 'grainKg')).toBe(formatAmount(1000));
    expect(own('v2', 'logs')).toBe('2');
    const totalRow = host.querySelector('[data-testid="domain-total-row"]');
    expect(totalRow?.querySelectorAll('[data-testid="domain-spare-item"]')).toHaveLength(
      BUNDLE_SLOTS.length,
    );
    expect(host.querySelectorAll('[data-testid="domain-spare-item"]')).toHaveLength(
      BUNDLE_SLOTS.length * 3,
    );
    const text = (key: string): string | null =>
      totalRow?.querySelector(`[data-slot="${key}"]`)?.textContent ?? null;
    expect(text('grainKg')).toBe(formatAmount(1234));
    expect(text('logs')).toBe('7');
    expect(text('coins')).toBe('0');
    expect(text('men')).toBe('4');
    expect(totalRow?.querySelector('[data-slot="grainKg"]')?.getAttribute('aria-label')).toBe(
      `Přebytek domény: obilí ${formatAmount(1234)} kg`,
    );
    // žádný nadpis textem a žádné záporné číslo
    expect(host.textContent).not.toContain('-');
  });

  it('při selhání ukáže chybu', async () => {
    await render(async () => null);
    expect(host.querySelector('[data-testid="domain-error"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="domain-spare-item"]')).toBeNull();
  });
});
