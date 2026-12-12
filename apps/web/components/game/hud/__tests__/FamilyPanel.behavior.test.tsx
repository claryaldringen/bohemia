// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HouseLinkView, HouseView } from '@/lib/house-view';
import { FamilyPanel } from '../FamilyPanel';

// Záložka Rod (family-tree.md – Záložky knihy): muži rodu (místo pro rodokmen), pečeť nástupnictví
// bez losu s počtem a Jídlo domény; řádky vazalství jsou v záložce Vazalové.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const link = (houseId: string): HouseLinkView => ({
  houseId,
  icon: 'man',
  lordName: 'Boleslav',
  men: 3,
  distance: 4,
  language: 'cs',
  label: 'Boleslav – 3 muži',
});
const VIEW: HouseView = {
  hasHouse: true,
  ownHouseId: 'h-me',
  isolated: false,
  inviteReason: null,
  stewardships: [],
  wars: [],
  disputes: [],
  fellows: [],
  domainFood: null,
  agreements: [],
  tree: [],
  status: {},
  negotiations: [],
  own: [
    {
      icon: 'elder',
      name: null,
      age: 62,
      label: '62 let',
      villageId: 'v-1',
      senior: true,
      lord: false,
    },
    {
      icon: 'man',
      name: 'Jan',
      age: 34,
      label: 'Jan, 34 roky',
      villageId: 'v-2',
      senior: false,
      lord: true,
    },
  ],
  successionCredits: 2,
  lords: [link('h-l')],
  vassals: [link('h-v')],
  others: [link('h-o')],
  invites: [],
  freeInviteSlots: 2,
  waiting: 1,
};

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

const render = (over: Partial<Parameters<typeof FamilyPanel>[0]> = {}): void => {
  act(() => root.render(<FamilyPanel view={VIEW} {...over} />));
};

const q = (testId: string): HTMLElement | null =>
  host.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

describe('FamilyPanel', () => {
  it('bez dat jen čeká', () => {
    render({ view: null });
    expect(q('family-panel')?.querySelector('[aria-busy]')).not.toBeNull();
    expect(q('house-own')).toBeNull();
  });

  it('muži rodu s pečetí nástupnictví bez losu a počtem; klik na muže přepne ves', () => {
    const onSelectVillage = vi.fn();
    render({ onSelectVillage });
    expect(q('family-panel')).not.toBeNull();
    expect(host.querySelectorAll('[data-testid="house-own-man"]')).toHaveLength(2);
    const seal = q('house-succession-credits');
    expect(seal?.textContent).toBe('2');
    expect(seal?.getAttribute('aria-label')).toBe('Nástupnictví bez losu');
    act(() => host.querySelectorAll<HTMLElement>('[data-testid="house-own-man"]')[1]!.click());
    expect(onSelectVillage).toHaveBeenCalledWith('v-2');
  });

  it('bez nástupnictví bez losu pečeť chybí', () => {
    render({ view: { ...VIEW, successionCredits: 0 } });
    expect(q('house-succession-credits')).toBeNull();
  });

  it('jídlo domény: sídla, vazal s popiskem Domluveno a součet; bez dat řada chybí', () => {
    render();
    expect(q('house-food')).toBeNull();
    render({
      view: {
        ...VIEW,
        domainFood: {
          villages: [
            { villageId: 'v-1', name: 'Libice', growsKg: 5000, needsKg: 4000, balanceKg: 1000 },
            { villageId: 'v-2', name: 'Ves', growsKg: 3000, needsKg: 3400.4, balanceKg: -400.4 },
          ],
          vassals: [{ houseId: 'h-v', house: link('h-v'), grainKg: 300, cattle: 2 }],
          totalKg: -150.4,
        },
      },
    });
    expect(host.querySelectorAll('[data-testid="house-food-village"]')).toHaveLength(2);
    const bal = host.querySelectorAll('[data-testid="house-food-balance"]');
    expect(bal[0]?.textContent).toBe('+1000');
    expect(bal[0]?.getAttribute('data-bad')).toBeNull();
    expect(bal[1]?.textContent).toBe('-400');
    expect(bal[1]?.getAttribute('data-bad')).toBe('true');
    expect(q('house-food-agreed')?.getAttribute('aria-label')).toBe('Domluveno – nemusí přijít');
    expect(q('house-food-vassal-house')).not.toBeNull();
    const total = q('house-food-total');
    expect(total?.textContent).toBe('-150');
    expect(total?.getAttribute('data-bad')).toBe('true');
    expect(total?.getAttribute('aria-label')).toContain('Doména – chybí');
  });

  it('řádky vazalství (páni, vazalové, hráči, pozvánky) v Rodu nejsou', () => {
    render();
    for (const testId of [
      'house-panel',
      'house-lords',
      'house-vassals',
      'house-others',
      'house-invites',
    ]) {
      expect(q(testId)).toBeNull();
    }
  });
});
