// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FamilyView } from '@/lib/family-view';
import type { HouseLinkView, HouseView } from '@/lib/house-view';
import { FamilyPanel } from '../FamilyPanel';

// Záložka Rod (family-tree.md – Záložky knihy, Rod – rodokmen): rodokmen, jehož osou je kmen (hlavy
// s roky vlády), pečeť nástupnictví bez losu s počtem a Jídlo domény; řádky vazalství jsou
// v záložce Vazalové. Jako v 0 A.D. – portréty a čísla, slova jen v popiscích.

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
  treeAbove: [],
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

// Děd (531–558) ├ Otec (558–590) │ ├ Vratislav (dnes) s manželkou │ └ Ludmila └ spojka └ senior
const FAMILY: FamilyView = {
  unknownHeads: [{ reign: '500–531', label: 'Krok, vládl 500–531' }],
  rows: [
    {
      kind: 'head',
      depth: 0,
      guides: [],
      person: null,
      reign: '531–558',
      label: 'Bořivoj, vládl 531–558',
      lord: false,
      senior: false,
      wives: [],
    },
    {
      kind: 'head',
      depth: 1,
      guides: ['tee'],
      person: null,
      reign: '558–590',
      label: 'Vládl 558–590',
      lord: false,
      senior: false,
      wives: [],
    },
    {
      kind: 'living',
      depth: 2,
      guides: ['pipe', 'tee'],
      person: { icon: 'man', age: 41 },
      reign: '590–',
      label: 'Vratislav, vládne od 590',
      lord: true,
      senior: false,
      wives: [{ icon: 'woman', age: 38, label: 'Drahomíra' }],
    },
    {
      kind: 'living',
      depth: 2,
      guides: ['pipe', 'last'],
      person: { icon: 'child', age: 12 },
      reign: null,
      label: 'Ludmila',
      lord: false,
      senior: false,
      wives: [],
    },
    {
      kind: 'connector',
      depth: 1,
      guides: ['last'],
      person: null,
      reign: null,
      label: null,
      lord: false,
      senior: false,
      wives: [],
    },
    {
      kind: 'living',
      depth: 2,
      guides: ['blank', 'last'],
      person: { icon: 'elder', age: 70 },
      reign: null,
      label: null,
      lord: false,
      senior: true,
      wives: [],
    },
  ],
};

const render = (over: Partial<Parameters<typeof FamilyPanel>[0]> = {}): void => {
  act(() => root.render(<FamilyPanel view={VIEW} family={FAMILY} error={null} {...over} />));
};

const all = (testId: string): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
];

/** Viditelný text prvku – bez popisků (`Tooltip`). */
const visibleText = (el: HTMLElement): string => {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[role="tooltip"]').forEach((t) => t.remove());
  return copy.textContent ?? '';
};

const q = (testId: string): HTMLElement | null =>
  host.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

describe('FamilyPanel', () => {
  it('bez dat jen čeká', () => {
    render({ view: null });
    expect(q('family-panel')?.querySelector('[aria-busy]')).not.toBeNull();
    expect(q('house-own')).toBeNull();
  });

  it('pečeť nástupnictví bez losu s počtem', () => {
    render();
    expect(q('family-panel')).not.toBeNull();
    const seal = q('house-succession-credits');
    expect(seal?.textContent).toBe('2');
    expect(seal?.getAttribute('aria-label')).toBe('Nástupnictví bez losu');
  });

  it('rodokmen: žijící členové odsazení pod otcem s portrétem a věkem, manželka vedle muže', () => {
    render();
    const members = all('family-member');
    expect(members.map((m) => m.getAttribute('data-depth'))).toEqual(['2', '2', '2']);
    expect(members.map((m) => m.querySelector('[data-testid="family-age"]')?.textContent)).toEqual([
      '41',
      '12',
      '70',
    ]);
    expect(members[1]?.querySelector('img')?.getAttribute('src')).toBe(
      '/icons/resources/child.png',
    );
    const wives = members[0]!.querySelectorAll('[data-testid="family-wife"]');
    expect(wives).toHaveLength(1);
    expect(wives[0]?.getAttribute('aria-label')).toBe('Drahomíra');
    expect(wives[0]?.querySelector('[data-testid="family-age"]')?.textContent).toBe('38');
    // čáry stromu po patrech: svislice předka a odbočka k dítěti
    expect(
      [...members[0]!.querySelectorAll('[data-guide]')].map((g) => g.getAttribute('data-guide')),
    ).toEqual(['pipe', 'tee']);
  });

  it('hlavy rodu s roky vlády; dnešní s praporcem, zemřelé zašedlé', () => {
    render();
    const heads = all('family-head');
    expect(heads.map((h) => h.getAttribute('data-depth'))).toEqual(['0', '1']);
    expect(heads.map((h) => h.querySelector('[data-testid="family-reign"]')?.textContent)).toEqual([
      '531–558',
      '558–590',
    ]);
    expect(heads[0]?.getAttribute('aria-label')).toBe('Bořivoj, vládl 531–558');
    expect(heads[0]?.getAttribute('data-dead')).toBe('true');
    const lord = all('family-member')[0]!;
    expect(lord.getAttribute('aria-label')).toBe('Vratislav, vládne od 590');
    expect(lord.querySelector('[data-testid="family-reign"]')?.textContent).toBe('590–');
    expect(lord.querySelector('[data-testid="family-lord-mark"]')).not.toBeNull();
    expect(all('family-lord-mark')).toHaveLength(1);
  });

  it('spojka zašedlá, bez jména bez popisku; stolec u seniora', () => {
    render();
    const connector = q('family-connector');
    expect(connector?.getAttribute('data-dead')).toBe('true');
    expect(connector?.getAttribute('aria-label')).toBeNull();
    expect(connector?.closest('.tooltip-host')).toBeNull();
    const senior = all('family-member')[2]!;
    expect(senior.querySelector('[data-testid="family-senior-mark"]')).not.toBeNull();
    expect(all('family-senior-mark')).toHaveLength(1);
  });

  it('hlavy, které strom nezná, v řadě nad stromem s roky', () => {
    render();
    const unknown = q('family-unknown-head');
    expect(unknown?.getAttribute('aria-label')).toBe('Krok, vládl 500–531');
    expect(unknown?.querySelector('[data-testid="family-reign"]')?.textContent).toBe('500–531');
    const tree = q('family-tree')!;
    expect(
      unknown!.compareDocumentPosition(tree.querySelector('[data-testid="family-head"]')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('klik nikam nepřepíná a slova jen v popiscích – vidět jsou jen čísla', () => {
    render();
    const tree = q('family-tree')!;
    expect(tree.querySelector('button')).toBeNull();
    expect(visibleText(tree)).toMatch(/^[\d–\s]+$/);
    expect(tree.textContent).toContain('Ludmila');
  });

  it('rodokmen se načítá – čeká; prázdný rodokmen – bez stromu', () => {
    render({ family: null });
    expect(q('family-tree')?.getAttribute('aria-busy')).toBe('true');
    expect(q('family-member')).toBeNull();
    render({ family: { unknownHeads: [], rows: [] } });
    expect(q('family-member')).toBeNull();
    expect(q('house-succession-credits')).not.toBeNull();
  });

  it('chyba načtení česky pod řadou', () => {
    render({ error: 'Svět teď neběží.' });
    expect(q('family-error')?.textContent).toBe('Svět teď neběží.');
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
