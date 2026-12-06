// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PatrolSettings } from '@bohemia/game';
import { OPEN_PATROL } from '@/lib/expedition-buttons';
import { PatrolRows } from '../selection/patrol';

// Nastavení hlídky (patrols.md – Co hráč vidí, Rozhraní hlídky): závora, poplatek se šipkami
// a vlastní lidé po směrech. Klik pošle celé nové nastavení.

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

const q = (id: string): HTMLButtonElement =>
  host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;
const tip = (id: string): string =>
  q(id).closest('.tooltip-host')?.querySelector('[role="tooltip"]')?.textContent ?? '';

function mount(settings: PatrolSettings, disabled = false): ReturnType<typeof vi.fn> {
  const onChange = vi.fn();
  act(() =>
    root.render(<PatrolRows settings={settings} onChange={onChange} disabled={disabled} />),
  );
  return onChange;
}

const guarded: PatrolSettings = {
  inward: { blocked: true, feeCoins: 4, ownPass: true },
  outward: OPEN_PATROL.outward,
};

describe('PatrolRows', () => {
  it('závora dovnitř zapne hlídání a v nehlídaném směru jsou poplatek a vlastní lidé zašedlé', () => {
    const onChange = mount(OPEN_PATROL);
    expect(q('patrol-inward-up').disabled).toBe(true);
    expect(q('patrol-inward-own').disabled).toBe(true);
    expect(q('patrol-inward-blocked').getAttribute('aria-pressed')).toBe('false');
    expect(tip('patrol-inward-blocked')).toBe('Hlídat cestu dovnitř');
    expect(tip('patrol-outward-blocked')).toBe('Hlídat cestu ven');
    act(() => q('patrol-inward-blocked').click());
    expect(onChange).toHaveBeenCalledWith(
      { inward: { blocked: true, feeCoins: 0, ownPass: true }, outward: OPEN_PATROL.outward },
      expect.anything(),
    );
  });

  it('šipky mění poplatek o 1, se Shiftem o 10, nejméně 0', () => {
    const onChange = mount(guarded);
    expect(q('patrol-inward-fee').textContent).toBe('4');
    act(() => q('patrol-inward-up').click());
    expect(onChange.mock.calls.at(-1)?.[0].inward.feeCoins).toBe(5);
    act(() =>
      q('patrol-inward-down').dispatchEvent(
        new MouseEvent('click', { bubbles: true, shiftKey: true }),
      ),
    );
    expect(onChange.mock.calls.at(-1)?.[0].inward.feeCoins).toBe(0);
    act(() =>
      q('patrol-inward-up').dispatchEvent(
        new MouseEvent('click', { bubbles: true, shiftKey: true }),
      ),
    );
    expect(onChange.mock.calls.at(-1)?.[0].inward.feeCoins).toBe(14);
    expect(tip('patrol-inward-fee')).toBe('Poplatek za průchod (Shift ±10)');
  });

  it('vlastní lidé: přepínač ownPass s popiskem podle stavu', () => {
    const onChange = mount(guarded);
    expect(tip('patrol-inward-own')).toBe('Vlastní lidé projdou');
    act(() => q('patrol-inward-own').click());
    expect(onChange.mock.calls.at(-1)?.[0].inward).toEqual({
      blocked: true,
      feeCoins: 4,
      ownPass: false,
    });
    mount({ ...guarded, inward: { ...guarded.inward, ownPass: false } });
    expect(tip('patrol-inward-own')).toBe('Vlastní lidé neprojdou');
  });

  it('během odesílání jsou přepínače zašedlé', () => {
    mount(guarded, true);
    expect(q('patrol-inward-blocked').disabled).toBe(true);
    expect(q('patrol-outward-blocked').disabled).toBe(true);
    expect(q('patrol-inward-up').disabled).toBe(true);
  });
});
