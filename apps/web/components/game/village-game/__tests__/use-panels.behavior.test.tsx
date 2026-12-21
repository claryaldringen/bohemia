// @vitest-environment jsdom
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MarketVillage } from '@bohemia/game';
import type { ProtectionView } from '@/lib/protection';
import type { VillageView } from '@/lib/village-view';
import { usePanels, type Panels } from '../use-panels';
import { CONNECTION_FAILED } from '../village-data';

// Panel Trh (markets.md – Pravidla 8): zavření všech panelů zavře i trh a zpožděná odpověď
// staršího otevření nepřepíše novější stav ani zavřený panel. Záložky Rod a Vazalové
// (family-tree.md – Záložky knihy) se střídají; odúmrti načte jen Vazalové, rodokmen jen Rod.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const getMarketOverview = vi.fn();
const getMarketPeople = vi.fn();
const protectionView = vi.fn();
const familyTree = vi.fn();
vi.mock('@/app/game/actions', () => ({
  familyTree: (): Promise<unknown> => familyTree(),
  getMarketOverview: (input: unknown): Promise<unknown> => getMarketOverview(input),
  getMarketPeople: (input: unknown): Promise<unknown> => getMarketPeople(input),
  levyDialogs: vi.fn(),
  passagesToAnswer: vi.fn(),
  protectionView: (input: unknown): Promise<unknown> => protectionView(input),
}));

let panels: Panels | null = null;
let root: Root;
const loads: string[] = [];
const houseErrors: (string | null)[] = [];
const first = { id: 'v1', stamp: 'v1@1' } as VillageView;
const viewRef = { current: first };

function Host({ view = first }: { view?: VillageView }): ReactElement | null {
  panels = usePanels({
    refreshHouse: () => (loads.push('rod'), Promise.resolve()),
    refreshEscheats: () => (loads.push('odúmrti'), Promise.resolve()),
    setHouseError: (error) => void houseErrors.push(error),
    view,
    viewRef,
  });
  return null;
}

const village = (name: string): MarketVillage => ({
  villageId: name,
  name,
  houseName: null,
  own: false,
  cells: 1,
  stages: [2584, 2584],
  travelDays: 6,
  blocked: null,
  news: null,
  seen: null,
});

/** Odpověď, kterou test splní sám a v libovolném pořadí. */
function deferred(): { promise: Promise<unknown>; resolve: (value: unknown) => void } {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  getMarketOverview.mockReset();
  getMarketPeople.mockReset();
  protectionView.mockReset();
  familyTree.mockReset();
  familyTree.mockImplementation(() => (loads.push('rodokmen'), new Promise(() => undefined)));
  loads.length = 0;
  houseErrors.length = 0;
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Host />));
});

afterEach(() => {
  act(() => root.unmount());
});

describe('usePanels – záložky Rod a Vazalové', () => {
  it('Rod načte rod a rodokmen bez odúmrtí, Vazalové rod i odúmrti; jedna zavře druhou i Válku', () => {
    act(() => panels!.openHouse());
    expect(panels!.houseOpen).toBe(true);
    expect(loads).toEqual(['rod', 'rodokmen']);
    loads.length = 0;
    act(() => panels!.openVassals());
    expect(panels!.vassalsOpen).toBe(true);
    expect(panels!.houseOpen).toBe(false);
    expect(loads).toEqual(['rod', 'odúmrti']);
    act(() => panels!.openWar());
    expect(panels!.warOpen).toBe(true);
    expect(panels!.vassalsOpen).toBe(false);
    act(() => panels!.openVassals());
    expect(panels!.warOpen).toBe(false);
    act(() => panels!.closeAll());
    expect(panels!.vassalsOpen).toBe(false);
    act(() => panels!.openVassals());
    act(() => panels!.closeVassals());
    expect(panels!.vassalsOpen).toBe(false);
  });

  it('rodokmen z odpovědi; pozdní odpověď staršího otevření nepřepíše novější', async () => {
    expect(panels!.family).toBeNull();
    const older = deferred();
    const newer = deferred();
    familyTree.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    act(() => panels!.openHouse());
    act(() => panels!.openHouse());
    const fresh = { unknownHeads: [], rows: [] };
    await act(async () => newer.resolve(fresh));
    expect(panels!.family).toBe(fresh);
    await act(async () =>
      older.resolve({ unknownHeads: [{ reign: '500–', label: 'x' }], rows: [] }),
    );
    expect(panels!.family).toBe(fresh);
  });

  it('chyba rodokmenu česky, nedostupný server je chyba spojení', async () => {
    familyTree.mockResolvedValueOnce({ error: 'Svět teď neběží.' });
    await act(async () => panels!.openHouse());
    expect(houseErrors).toEqual([null, 'Svět teď neběží.']);
    houseErrors.length = 0;
    familyTree.mockRejectedValueOnce(new Error('síť'));
    await act(async () => panels!.openHouse());
    expect(houseErrors).toEqual([null, CONNECTION_FAILED]);
  });
});

describe('usePanels – záložka Kontakt', () => {
  it('střídá se s ostatními záložkami a nabídkou, closeAll ji zavře', () => {
    act(() => panels!.openHouse());
    act(() => panels!.openContact());
    expect(panels!.contactOpen).toBe(true);
    expect(panels!.houseOpen).toBe(false);
    act(() => panels!.openDomain());
    expect(panels!.domainOpen).toBe(true);
    expect(panels!.contactOpen).toBe(false);
    act(() => panels!.openContact());
    expect(panels!.domainOpen).toBe(false);
    act(() => panels!.showMenu());
    expect(panels!.contactOpen).toBe(false);
    act(() => panels!.openContact());
    expect(panels!.menuOpen).toBe(false);
    act(() => panels!.closeAll());
    expect(panels!.contactOpen).toBe(false);
    act(() => panels!.openContact());
    act(() => panels!.closeContact());
    expect(panels!.contactOpen).toBe(false);
  });
});

describe('usePanels – panel Trh', () => {
  it('closeAll zavře i panel Trh', async () => {
    getMarketOverview.mockResolvedValue([village('Lhota')]);
    await act(async () => {
      await panels!.openMarket();
    });
    expect(panels!.market.open).toBe(true);
    act(() => panels!.closeAll());
    expect(panels!.market.open).toBe(false);
  });

  it('zpožděná odpověď staršího otevření nepřepíše novější', async () => {
    const first = deferred();
    const second = deferred();
    getMarketOverview.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    let opening: Promise<void>[] = [];
    await act(async () => {
      opening = [panels!.openMarket(), panels!.openMarket()];
    });
    await act(async () => {
      second.resolve([village('Nová')]);
      await opening[1];
    });
    await act(async () => {
      first.resolve([village('Stará')]);
      await opening[0];
    });
    expect(panels!.market.villages?.map((v) => v.name)).toEqual(['Nová']);
  });

  it('odpověď po zavření panelu nic nezmění', async () => {
    const late = deferred();
    getMarketOverview.mockReturnValueOnce(late.promise);
    let opening: Promise<void> = Promise.resolve();
    await act(async () => {
      opening = panels!.openMarket();
    });
    act(() => panels!.closeMarket());
    await act(async () => {
      late.resolve([village('Pozdě')]);
      await opening;
    });
    expect(panels!.market.villages).toBeNull();
  });
});

describe('usePanels – lidé na prodej pro náhled výpravy (plán 3, Úloha 11)', () => {
  it('askPeople se zeptá serveru na vybrané počty zobrazené vsi', async () => {
    const answer = { stock: { families: 0, men: 1, women: 0 }, adults: 5 };
    getMarketPeople.mockResolvedValueOnce(answer);
    const people = { families: 0, men: 1, women: 0 };
    await expect(panels!.market.askPeople(people)).resolves.toEqual(answer);
    expect(getMarketPeople).toHaveBeenCalledWith({ villageId: 'v1', ...people });
  });

  it('nedostupný server je chyba spojení, ne výjimka', async () => {
    getMarketPeople.mockRejectedValueOnce(new Error('offline'));
    await expect(panels!.market.askPeople({ families: 1, men: 0, women: 0 })).resolves.toEqual({
      error: CONNECTION_FAILED,
    });
  });
});

describe('usePanels – strážní pána v panelu války (vassalage.md – Ochrana vojskem)', () => {
  const guarded = (guards: number): { protection: ProtectionView } => ({
    protection: { lords: [], guards, vassalVillages: [], serviceMen: 0 },
  });
  /** Nová data vsi ze serveru (událost nebo `pollVillage`) – jiný otisk pohledu. */
  const rerender = async (view: VillageView): Promise<void> => {
    await act(async () => root.render(<Host view={view} />));
  };

  it('otevřený panel války obnoví strážné s novými daty vsi', async () => {
    protectionView.mockResolvedValueOnce(guarded(0)).mockResolvedValueOnce(guarded(1));
    await act(async () => panels!.openWar());
    expect(panels!.protection?.guards).toBe(0);
    // muž pána do vsi dorazil – ves se uložila s novou verzí, panel zůstal otevřený
    await rerender({ id: 'v1', stamp: 'v1@2' } as VillageView);
    expect(panels!.protection?.guards).toBe(1);
    expect(protectionView).toHaveBeenCalledTimes(2);
    expect(protectionView).toHaveBeenLastCalledWith({ villageId: 'v1' });
  });

  it('zavřený panel války se s novými daty vsi na ochranu neptá', async () => {
    await rerender({ id: 'v1', stamp: 'v1@2' } as VillageView);
    expect(protectionView).not.toHaveBeenCalled();
  });

  it('týž pohled znovu (trasy vozů dopočtené v prohlížeči) se na ochranu znovu neptá', async () => {
    protectionView.mockResolvedValue(guarded(0));
    await act(async () => panels!.openWar());
    await rerender({ ...first });
    expect(protectionView).toHaveBeenCalledTimes(1);
  });

  it('pozdní odpověď staršího dotazu nepřepíše novější', async () => {
    let late!: (value: unknown) => void;
    protectionView
      .mockReturnValueOnce(new Promise((resolve) => (late = resolve)))
      .mockResolvedValueOnce(guarded(1));
    await act(async () => panels!.openWar());
    await rerender({ id: 'v1', stamp: 'v1@2' } as VillageView);
    expect(panels!.protection?.guards).toBe(1);
    await act(async () => late(guarded(0)));
    expect(panels!.protection?.guards).toBe(1);
  });
});
