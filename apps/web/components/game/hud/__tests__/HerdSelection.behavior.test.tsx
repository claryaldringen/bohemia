// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { SelectionDetails } from '@/lib/selection-details';
import { SelectionPanel } from '../SelectionPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Druh vybraného dobytka v panelu výběru (Martin 9. 12. 2026: „A zároveň chci vidět druh
// dobytka“): ikona druhu s počtem kusů, jméno druhu jen v popisku – jako v 0 A.D.

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function show(details: SelectionDetails): HTMLElement {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<SelectionPanel details={details} />));
  return host;
}

/** Ikona druhu v panelu – obrázek, číslo a popisek obalu `Tooltip`. */
function herdIcon(el: HTMLElement, species: string): { src: string; count: string; tip: string } {
  const count = el.querySelector(`[data-testid="selection-herd-${species}"]`);
  const tooltip = count?.closest('.tooltip-host');
  return {
    src: tooltip?.querySelector('img')?.getAttribute('src') ?? '',
    count: count?.textContent ?? '',
    tip: tooltip?.querySelector('[role="tooltip"]')?.textContent ?? '',
  };
}

const people = (herd: Record<string, number>): SelectionDetails => ({
  kind: 'people',
  people: [{ id: 1, portrait: 'man', role: 'Sedlák' }],
  strength: 1,
  foodDays: null,
  carts: [],
  herd,
  states: [],
});

describe('druh vybraného dobytka v panelu výběru', () => {
  it('vybrané ovce – ikona ovce s počtem, popisek „Ovce“; portrét i název podle druhu', () => {
    const el = show({ kind: 'herd', herd: { sheep: 3 } });
    expect(herdIcon(el, 'sheep')).toEqual({
      src: '/icons/resources/sheep.png',
      count: '3',
      tip: 'Ovce',
    });
    expect(el.querySelector('h2')?.textContent).toBe('Ovce (3)');
    expect(el.querySelector('img')?.getAttribute('src')).toBe('/icons/resources/sheep.png');
  });

  it('víc druhů – ikona každého druhu s počtem a jménem v popisku, název Dobytek', () => {
    const el = show({ kind: 'herd', herd: { goat: 2, cow: 1 } });
    expect(herdIcon(el, 'goat')).toEqual({
      src: '/icons/resources/goat.png',
      count: '2',
      tip: 'Kozy',
    });
    expect(herdIcon(el, 'cow')).toEqual({
      src: '/icons/resources/cow.png',
      count: '1',
      tip: 'Krávy',
    });
    expect(el.querySelector('[data-testid="selection-herd-sheep"]')).toBeNull();
    expect(el.querySelector('h2')?.textContent).toBe('Dobytek (3)');
  });

  it('dobytek vybraný s lidmi – ikona druhu s počtem a popiskem u lidí', () => {
    const el = show(people({ pig: 4 }));
    expect(herdIcon(el, 'pig')).toEqual({
      src: '/icons/resources/pig.png',
      count: '4',
      tip: 'Prasata',
    });
  });
});
