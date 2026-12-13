// @vitest-environment jsdom
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { StoneManorView, VillageManor } from '@/lib/manor-view';
import { ManorUpgrades } from '../ManorPanel';

// Přestavět na kámen a Postavit střechu u dvorce (manor.md – Rozhraní): ikona s popiskem a cenou,
// zašedlé s důvodem, klik pošle příkaz.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const manor = (stone?: StoneManorView): VillageManor => ({
  dwellingId: 1,
  look: { name: 'Dvorec vojvody', icon: 'dvorec-srub' },
  ...(stone ? { stone } : {}),
  market: {
    stock: {},
    homeCarts: [],
    oxenHome: 0,
    adults: 0,
    day: 0,
    trips: [],
    merchantsDay: null,
    coinGrams: 2.4,
    arms: [],
    merchantsArrived: null,
    slaveSale: null,
  },
  huntDenied: null,
});

const READY: StoneManorView = {
  blocked: null,
  laborManDays: 639.4,
  limeT: 38.5,
  stoneM3: 119.2,
  logs: 90,
};

async function render(
  m: VillageManor,
  props: { onRebuildInStone?: () => Promise<void>; onRoofManor?: () => Promise<void> },
): Promise<{ host: HTMLElement; done: () => Promise<void> }> {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<ManorUpgrades manor={m} {...props} />));
  return {
    host,
    done: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

describe('Přestavět na kámen', () => {
  it('bez stone se tlačítko neukáže', async () => {
    const { host, done } = await render(manor(), {});
    expect(host.querySelector('[data-testid="manor-stone"]')).toBeNull();
    await done();
  });

  it('s cenou v popisku, ikona kamenného dvorce; klik pošle příkaz', async () => {
    const onRebuildInStone = vi.fn(() => Promise.resolve());
    const { host, done } = await render(manor(READY), { onRebuildInStone });
    const button = host.querySelector<HTMLButtonElement>('[data-testid="manor-stone"]')!;
    expect(button.disabled).toBe(false);
    expect(button.querySelector('img')!.getAttribute('src')).toBe('/icons/build/dvorec-kamen.png');
    expect(host.textContent).toContain('640 čd');
    expect(host.textContent).toContain('38,5 t vápna');
    expect(host.textContent).toContain('120 m³ kamene');
    await act(async () => button.click());
    expect(onRebuildInStone).toHaveBeenCalledTimes(1);
    await done();
  });

  it('se blocked je zašedlé a popisek ukáže důvod', async () => {
    const onRebuildInStone = vi.fn(() => Promise.resolve());
    const { host, done } = await render(manor({ ...READY, blocked: 'Bez huti to nejde.' }), {
      onRebuildInStone,
    });
    const button = host.querySelector<HTMLButtonElement>('[data-testid="manor-stone"]')!;
    expect(button.disabled).toBe(true);
    expect(host.textContent).toContain('Bez huti to nejde.');
    await done();
  });
});

describe('Postavit střechu kamenného dvorce', () => {
  const roof: StoneManorView = {
    ...READY,
    limeT: 0,
    stoneM3: 0,
    laborManDays: 91.2,
    logs: 25,
    roof: true,
  };

  it('místo Přestavět – cena střechy, klik pošle příkaz střechy', async () => {
    const onRebuildInStone = vi.fn(() => Promise.resolve());
    const onRoofManor = vi.fn(() => Promise.resolve());
    const { host, done } = await render(manor(roof), { onRebuildInStone, onRoofManor });
    expect(host.querySelector('[data-testid="manor-stone"]')).toBeNull();
    const button = host.querySelector<HTMLButtonElement>('[data-testid="manor-roof"]')!;
    expect(host.textContent).toContain('Postavit střechu – 92 čd');
    await act(async () => button.click());
    expect(onRoofManor).toHaveBeenCalledTimes(1);
    expect(onRebuildInStone).not.toHaveBeenCalled();
    await done();
  });
});
