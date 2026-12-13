// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupTradeView } from '@bohemia/game';
import type { TradeTarget } from '@/lib/expedition-buttons';
import { GroupTrade } from '../GroupTrade';

// Dialog Obchodu skupiny ve vsi (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade –
// Úloha 7): sloupce Dáš / Dostaneš, rozdíl v mincích z jádra, důvod u zašedlého Potvrdit.

const target: TradeTarget = { home: 'v-1', hostId: 'v-2', name: 'Lhota', people: [1, 2] };

const view = (over: Partial<GroupTradeView> = {}): GroupTradeView => ({
  prices: { grain: 0.1, meat: 1, cheese: 2 },
  sells: { grain: 500 },
  buys: { meat: 40 },
  carried: { meat: 30, cheese: 5 },
  coins: 100,
  hostCoins: 50,
  room: 200,
  ...over,
});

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

async function mount(
  quote: GroupTradeView | { error: string },
  onConfirm: (order: unknown) => void = vi.fn(),
  onClose: () => void = vi.fn(),
): Promise<void> {
  await act(async () => {
    root.render(
      <GroupTrade
        target={target}
        loadQuote={() => Promise.resolve(quote)}
        onConfirm={onConfirm}
        onClose={onClose}
      />,
    );
  });
}

const q = (id: string): HTMLElement | null => document.body.querySelector(`[data-testid="${id}"]`);
const click = async (id: string, times = 1): Promise<void> => {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      q(id)?.click();
    });
  }
};
const tip = (id: string): string =>
  q(id)?.parentElement?.querySelector('[role="tooltip"]')?.textContent ?? '';

describe('GroupTrade', () => {
  it('ukáže jen zboží, které skupina nese a ves koupí (Dáš) a které ves prodá (Dostaneš)', async () => {
    await mount(view());
    expect(q('group-trade-give-meat-plus')).not.toBeNull();
    expect(q('group-trade-give-cheese-plus')).toBeNull(); // ves sýr neshání
    expect(q('group-trade-want-grain-plus')).not.toBeNull();
    expect(q('group-trade-want-meat-plus')).toBeNull(); // ves maso neprodává
    expect(document.body.textContent).toContain('Dáš');
    expect(document.body.textContent).toContain('Dostaneš');
  });

  it('rozdíl v mincích: nákup nad prodej platí rod, prodej nad nákup platí ves', async () => {
    await mount(view());
    await click('group-trade-want-grain-plus', 11); // 110 kg obilí po 10 = 11 mincí
    expect(q('group-trade-diff')?.dataset.payer).toBe('house');
    expect(q('group-trade-diff')?.textContent).toContain('11');
    await click('group-trade-want-grain-minus', 11);
    await click('group-trade-give-meat-plus', 2); // 20 kg masa = 20 mincí
    expect(q('group-trade-diff')?.dataset.payer).toBe('village');
    expect(q('group-trade-diff')?.textContent).toContain('20');
  });

  it('prázdný výběr, málo mincí rodu a nosnost: Potvrdit zašedlé s důvodem', async () => {
    await mount(view({ coins: 2, room: 30 }));
    expect((q('group-trade-confirm') as HTMLButtonElement).disabled).toBe(true);
    await click('group-trade-want-grain-plus', 3); // 30 kg obilí, 3 mince – rod má 2
    expect((q('group-trade-confirm') as HTMLButtonElement).disabled).toBe(true);
    expect(tip('group-trade-confirm')).toContain('Rod na to nemá mince.');
  });

  it('nosnost: nákup nad volné místo se nepotvrdí', async () => {
    await mount(view({ room: 20 }));
    await click('group-trade-want-grain-plus', 3);
    expect((q('group-trade-confirm') as HTMLButtonElement).disabled).toBe(true);
    expect(tip('group-trade-confirm')).toContain('Skupina to neunese.');
  });

  it('potvrzení pošle příkaz s maxCoins podle náhledu a dialog zavře', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    await mount(view(), onConfirm, onClose);
    await click('group-trade-want-grain-plus', 5); // 50 kg obilí = 5 mincí
    await click('group-trade-confirm');
    expect(onConfirm).toHaveBeenCalledWith(
      { give: {}, wants: { grain: 50 }, maxCoins: 5 },
      expect.anything(),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('odmítnutý náhled ukáže důvod', async () => {
    await mount({ error: 'Tady se neobchoduje.' });
    expect(q('group-trade-error')?.textContent).toBe('Tady se neobchoduje.');
  });
});

describe('GroupTrade – režim odvozu (plán Dobývání budov – Úloha 11)', () => {
  const take = {
    home: 'lhota',
    villageId: 'knezice',
    name: 'Kněžice',
    atHand: { goods: { coins: 12, ironBars: 40 }, raw: { oreKg: 30, timber: 4 } },
    carried: {},
    room: 75,
  };
  async function mountTake(room = 75, onTake: (o: unknown) => void = vi.fn()): Promise<void> {
    await act(async () => {
      root.render(
        <GroupTrade
          target={{ ...target, take: { ...take, room } }}
          loadQuote={() => Promise.reject(new Error('Odvoz se na cenu neptá'))}
          onConfirm={vi.fn()}
          onTake={onTake}
          onClose={vi.fn()}
        />,
      );
    });
  }

  it('Dáš je prázdná, Dostaneš nabízí vybavení i suroviny, volné místo je vidět', async () => {
    await mountTake();
    expect(q('group-trade-give-column')?.querySelectorAll('button')).toHaveLength(0);
    for (const id of ['coins', 'ironBars', 'oreKg', 'timber']) {
      expect(q(`group-trade-want-${id}-plus`)).not.toBeNull();
    }
    expect(q('group-trade-want-grain-plus')).toBeNull();
    expect(q('group-take-room')?.textContent).toContain('75');
  });

  it('víc, než skupina unese, a prázdný výběr nejdou potvrdit; vejde-li se, pošle objednávku', async () => {
    const onTake = vi.fn();
    await mountTake(30, onTake);
    expect((q('group-trade-confirm') as HTMLButtonElement).disabled).toBe(true);
    await click('group-trade-want-ironBars-plus', 3); // 30 kg vejde
    await click('group-trade-want-ironBars-plus'); // 40 kg – nad 30
    expect((q('group-trade-confirm') as HTMLButtonElement).disabled).toBe(true);
    expect(tip('group-trade-confirm')).toContain('Skupina to neunese.');
    await click('group-trade-want-ironBars-minus');
    await click('group-trade-want-timber-plus', 2);
    await click('group-trade-want-timber-minus', 2);
    await click('group-trade-confirm');
    expect(onTake).toHaveBeenCalledWith({ wants: { ironBars: 30 } }, expect.anything());
  });
});
