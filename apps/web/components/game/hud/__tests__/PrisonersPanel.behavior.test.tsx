// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { PrisonerView } from '@/lib/manor-view';
import { PrisonersPanel } from '../PrisonersPanel';

// Panel zajatců (groups.md, řádky 40 a 41; plán 2026-12-08-captives-forest-herds – Úloha 9): držet,
// popravit (druhým stiskem), u pohana prodat; tlačítko Propustit není.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const view = (id: string, pagan: boolean): PrisonerView => ({
  id,
  name: null,
  noble: false,
  pagan,
  homeVillageId: 'brod',
});

let root: Root | null = null;
let host: HTMLElement | null = null;

function mount(
  prisoners: PrisonerView[],
  onDecide = vi.fn(() => Promise.resolve(null)),
): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<PrisonersPanel prisoners={prisoners} onDecide={onDecide} />));
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

it('Prodat jen u pohana, Propustit u nikoho', () => {
  const el = mount([view('journey:j1:brod:2', true), view('journey:j1:brod:3', false)]);
  const rows = [...el.querySelectorAll('[data-testid="prisoner"]')];
  expect(rows).toHaveLength(2);
  expect(rows[0]!.querySelector('[data-testid="prisoner-sell"]')).not.toBeNull();
  expect(rows[1]!.querySelector('[data-testid="prisoner-sell"]')).toBeNull();
  expect(el.querySelector('[data-testid="prisoner-release"]')).toBeNull();
});

it('Prodat pošle sell; poprava až druhým stiskem', async () => {
  const onDecide = vi.fn(() => Promise.resolve(null));
  const el = mount([view('journey:j1:brod:2', true)], onDecide);
  await act(async () => {
    el.querySelector<HTMLButtonElement>('[data-testid="prisoner-sell"]')!.click();
  });
  expect(onDecide).toHaveBeenLastCalledWith('journey:j1:brod:2', 'sell');
  const execute = el.querySelector<HTMLButtonElement>('[data-testid="prisoner-execute"]')!;
  act(() => execute.click());
  expect(onDecide).toHaveBeenCalledTimes(1);
  await act(async () => {
    execute.click();
  });
  expect(onDecide).toHaveBeenLastCalledWith('journey:j1:brod:2', 'execute');
});
