// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { HappinessParts } from '@bohemia/game';
import type { VillageView } from '@/lib/village-view';
import { HappinessBreakdown, happinessRows } from '../TopBar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Martin 7. 12. 2026: „Když v panelu rozkliknu ikonku štěstí, chtěl bych vidět panýlek, ve kterém
// bude nějaký přehled co štěstí přidává a co ubírá“ (happiness.md – Co hráč vidí).

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const q = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
const click = (el: Element | null): void => {
  act(() => {
    (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
};
const press = (key: string): void => {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
};

const ZERO: HappinessParts = {
  base: 50,
  stores: 0,
  fruit: 0,
  meat: 0,
  honey: 0,
  wine: 0,
  sacred: 0,
  church: 0,
  hunger: 0,
  deaths: 0,
  crowding: 0,
  toil: 0,
  wool: 0,
  linen: 0,
  desecration: 0,
  clamp: 0,
};

// ves se čtvrtinou křesťanů: posvátná místa 20 × 0,75, znesvěcení 8 × 0,75, kostel 12 × 0,25
const MIXED: HappinessParts = {
  ...ZERO,
  stores: 5,
  fruit: 3.4,
  meat: 1.2,
  honey: 0.6,
  sacred: 15,
  church: 3,
  hunger: -4,
  deaths: -3.2,
  crowding: -1.5,
  wool: -0.7,
  desecration: -6,
};

const happiness = (over: Partial<VillageView['happiness']> = {}): VillageView['happiness'] => ({
  value: 58.4,
  target: 62.6,
  laborFactor: 1.02,
  christianShare: 0.25,
  desecration: 8,
  parts: MIXED,
  ...over,
});

it('řádky: základ, plusy, minusy; body se znaménkem, nuly vynechané, součet je cíl', () => {
  const rows = happinessRows(happiness());
  expect(rows.map((r) => [r.key, r.amount])).toEqual([
    ['base', 50],
    ['stores', 5],
    ['fruit', 3],
    ['meat', 1],
    ['honey', 1],
    ['sacred', 15],
    ['church', 3],
    ['hunger', -4],
    ['deaths', -3],
    ['crowding', -1],
    ['wool', -1],
    ['desecration', -6],
  ]);
  // zaokrouhleno největšími zbytky – součet řádků je zaokrouhlený cíl 62,6
  expect(rows.reduce((total, r) => total + r.amount, 0)).toBe(63);
  // úmrtí a dřina mají vlastní ikony (Martin 7. 12. 2026) – hrob a shrbený vesničan s potem
  expect(rows.find((r) => r.key === 'deaths')?.icon).toBe('resources/death');
  const toil = happinessRows(happiness({ parts: { ...ZERO, toil: -2 } }));
  expect(toil.find((r) => r.key === 'toil')?.icon).toBe('resources/toil');
});

it('posvátná místa a znesvěcení jen pohanům, kostel jen křesťanům – podíl v popisku', () => {
  const rows = happinessRows(happiness());
  const name = (key: string): string | undefined => rows.find((r) => r.key === key)?.name;
  expect(name('sacred')).toBe('Posvátná místa – pohané (75 % lidí)');
  expect(name('desecration')).toBe('Zničená posvátná místa – pohané (75 % lidí)');
  expect(name('church')).toBe('Kostel s knězem – křesťané (25 % lidí)');
  // pohanská ves: posvátná místa bez podílu
  const pagan = happinessRows(
    happiness({ christianShare: undefined, parts: { ...ZERO, sacred: 12 } }),
  );
  expect(pagan.find((r) => r.key === 'sacred')?.name).toBe('Posvátná místa');
  expect(pagan.map((r) => r.key)).toEqual(['base', 'sacred']);
});

it('klik na štěstí otevře panýlek – ikony a čísla, slova jen v popiscích; Esc ho zavře', () => {
  act(() => root.render(<HappinessBreakdown happiness={happiness()} />));
  expect(q('village-happiness')?.textContent).toBe('58');
  expect(q('village-happiness-panel')).toBeNull();
  click(q('village-happiness-toggle'));
  const panel = q('village-happiness-panel');
  expect(panel).not.toBeNull();
  expect(q('village-happiness-base')?.textContent).toBe('50');
  expect(q('village-happiness-fruit')?.textContent).toBe('+3');
  expect(q('village-happiness-hunger')?.textContent).toBe('−4');
  expect(q('village-happiness-church')?.textContent).toBe('+3');
  expect(q('village-happiness-toil')).toBeNull();
  // ikona řádku a popisek
  const fruit = q('village-happiness-fruit')?.closest('.tooltip-host');
  expect(fruit?.querySelector('img')?.getAttribute('src')).toBe('/icons/resources/apples.png');
  expect(fruit?.querySelector('[role="tooltip"]')?.textContent).toBe('Ovoce');
  // dole cíl a dnešní štěstí se šipkou, kam se posouvá
  expect(q('village-happiness-target')?.textContent).toBe('= 63');
  expect(q('village-happiness-today')?.textContent).toBe('58 ▲');
  expect(
    q('village-happiness-today')?.closest('.tooltip-host')?.querySelector('[role="tooltip"]')
      ?.textContent,
  ).toBe('Štěstí dnes – roste k cíli');
  // mimo popisky v panelu jen čísla, znaménka a šipky (UI jako 0 A.D.)
  const visible = panel!.cloneNode(true) as HTMLElement;
  visible.querySelectorAll('[role="tooltip"]').forEach((t) => t.remove());
  expect(visible.textContent).toMatch(/^[\d+−=▲▼ ]+$/);
  press('Escape');
  expect(q('village-happiness-panel')).toBeNull();
});

it('štěstí nad cílem klesá; ořez na 0–100 je jen v popisku cíle, když se uplatní', () => {
  act(() =>
    root.render(
      <HappinessBreakdown
        happiness={happiness({
          value: 100,
          target: 100,
          christianShare: undefined,
          parts: { ...ZERO, sacred: 40, stores: 5, fruit: 5, meat: 3, honey: 2, clamp: -5 },
        })}
      />,
    ),
  );
  click(q('village-happiness-toggle'));
  expect(q('village-happiness-target')?.textContent).toBe('= 100');
  expect(q('village-happiness-today')?.textContent).toBe('100');
  const tooltip = (id: string): string | null | undefined =>
    q(id)?.closest('.tooltip-host')?.querySelector('[role="tooltip"]')?.textContent;
  expect(tooltip('village-happiness-target')).toBe(
    'Cíl – k němu se štěstí pomalu posouvá; víc než 100 nejde',
  );
  expect(tooltip('village-happiness-today')).toBe('Štěstí dnes – drží se cíle');
  act(() => root.render(<HappinessBreakdown happiness={happiness({ value: 70.2 })} />));
  expect(q('village-happiness-today')?.textContent).toBe('70 ▼');
  expect(tooltip('village-happiness-today')).toBe('Štěstí dnes – klesá k cíli');
  expect(tooltip('village-happiness-target')).toBe('Cíl – k němu se štěstí pomalu posouvá');
});

it('kostel bez svíček neslouží – řádek kostela zůstane s nulou a popiskem (souhrn `candles.missing`)', () => {
  const unlit = happiness({ parts: { ...MIXED, church: 0 } });
  expect(happinessRows(unlit).some((r) => r.key === 'church')).toBe(false);
  const church = happinessRows(unlit, true).find((r) => r.key === 'church');
  expect(church).toMatchObject({ amount: 0, name: 'Kostel s knězem – bez svíček neslouží' });
  // pohanská ves kostel nemá – bez řádku i bez svíček
  const pagan = happiness({ christianShare: undefined, parts: { ...ZERO, sacred: 12 } });
  expect(happinessRows(pagan, true).some((r) => r.key === 'church')).toBe(false);
  act(() => root.render(<HappinessBreakdown happiness={unlit} candlesMissing />));
  click(q('village-happiness-toggle'));
  expect(q('village-happiness-church')?.textContent).toBe('0');
});
