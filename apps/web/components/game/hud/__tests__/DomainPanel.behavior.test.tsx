// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MacroSpare } from '@bohemia/game';
import { BUNDLE_SLOTS, emptyBundle, formatAmount } from '@/lib/terms-view';
import { DomainPanel } from '../DomainPanel';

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

async function render(load: () => Promise<MacroSpare | null>): Promise<void> {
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

describe('DomainPanel', () => {
  it('ukáže přebytek všech komodit jako ikony s čísly', async () => {
    const load = vi.fn(async () => SPARE);
    await render(load);
    expect(load).toHaveBeenCalledTimes(1);
    const items = [...host.querySelectorAll('[data-testid="domain-spare-item"]')];
    // jedna ikona na každé políčko svazku (komodity, lidé, robota) – i s nulou
    expect(items).toHaveLength(BUNDLE_SLOTS.length);
    const text = (key: string): string | null =>
      host.querySelector(`[data-slot="${key}"]`)?.textContent ?? null;
    expect(text('grainKg')).toBe(formatAmount(1234));
    expect(text('logs')).toBe('7');
    expect(text('coins')).toBe('0');
    expect(text('men')).toBe('4');
    expect(host.querySelector('[data-slot="grainKg"]')?.getAttribute('aria-label')).toBe(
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
