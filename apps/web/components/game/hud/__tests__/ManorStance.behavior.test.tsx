// @vitest-environment jsdom
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import type { VillageManor } from '@/lib/manor-view';
import { ManorUpgrades } from '../ManorPanel';

// Dvorec bez přepínače postoje vsi (groups.md, řádek 52 – postoj vsi je zrušený) a bez tlačítka
// Zavřít ves.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const manor = (): VillageManor => ({
  dwellingId: 1,
  look: { name: 'Dvorec vojvody', icon: 'dvorec' },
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

describe('zavření vsi ve dvorci není (patrols.md – Pravidla 10)', () => {
  it('tlačítko Zavřít ves zmizelo – ves zavírají hlídky, i zavřená ves ho nemá', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const base = manor();
    await act(async () => {
      root.render(<ManorUpgrades manor={{ ...base, market: { ...base.market, closed: true } }} />);
    });
    expect(host.querySelector('[data-testid="manor-closed"]')).toBeNull();
    await act(async () => root.unmount());
    host.remove();
  });
});

describe('postoj vsi ve dvorci není (groups.md, řádek 52)', () => {
  it('přepínač Obrana / Evakuace zmizel – ves řídí hráč, za nepřítomného správce', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(<ManorUpgrades manor={manor()} />);
    });
    expect(host.querySelector('[data-testid="manor-stance"]')).toBeNull();
    await act(async () => root.unmount());
    host.remove();
  });
});
