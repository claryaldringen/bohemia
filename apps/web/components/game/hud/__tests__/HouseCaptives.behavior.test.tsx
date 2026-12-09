// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { SelectionDetails } from '@/lib/selection-details';
import { DwellingBody } from '../selection/dwelling';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Zajatci v domě (groups.md, řádky 41–45 – garrison v 0 A.D.): panel domu ukáže pouta s počtem
// a Vyjít (ikona, slovo jen v popisku); klik pošle Vyjít pro tento dům.

const house = (captives?: number): Extract<SelectionDetails, { kind: 'dwelling' }> => ({
  kind: 'dwelling',
  id: 3,
  type: 'zemnice',
  occupants: 4,
  family: { men: 1, women: 1, boys: 1, girls: 1, elderMen: 0, elderWomen: 0, couples: 1 },
  capacity: 6,
  ages: [],
  residents: [],
  condition: 0.9,
  ageYears: 4,
  full: false,
  overcrowded: false,
  rebuild: null,
  workshop: null,
  manor: null,
  leave: null,
  ...(captives === undefined ? {} : { captives }),
});

it('dům se zajatci: pouta s počtem a Vyjít – klik pošle Vyjít pro tento dům', () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const onExitHouse = vi.fn();
  act(() => root.render(<DwellingBody details={house(2)} onExitHouse={onExitHouse} />));
  expect(host.querySelector('[data-testid="selection-house-captives"]')?.textContent).toBe('2');
  const exit = host.querySelector<HTMLButtonElement>('button[data-testid="house-exit"]')!;
  expect(exit.getAttribute('aria-label')).toBe('Vyjít');
  expect(exit.textContent).toBe('');
  act(() => exit.click());
  expect(onExitHouse).toHaveBeenCalledWith(3, expect.objectContaining({ x: expect.any(Number) }));
  // bez zajatců ani pouta, ani Vyjít
  act(() => root.render(<DwellingBody details={house()} onExitHouse={onExitHouse} />));
  expect(host.querySelector('[data-testid="selection-house-captives"]')).toBeNull();
  expect(host.querySelector('[data-testid="house-exit"]')).toBeNull();
  act(() => root.unmount());
  host.remove();
});
