// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultChurchDims, type ExpeditionCommand } from '@bohemia/game';
import type { SelectionDetails } from '@/lib/selection-details';
import { ChurchBody } from '../selection/church';
import { DwellingBody } from '../selection/dwelling';
import { ForeignBuildingPanel } from '../selection/foreign';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Cizí budova (building-capture.md – Zapálit): k dispozici výpravě má v panelu tlačítko Zapálit
// (pošle `set-fire`), mimo ni žádné; Vyjít mají vlastní lidé uvnitř (`inside`).

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const dwelling = (over: Partial<Extract<SelectionDetails, { kind: 'dwelling' }>> = {}) =>
  ({
    kind: 'dwelling',
    id: 5,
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
    ...over,
  }) as Extract<SelectionDetails, { kind: 'dwelling' }>;

const church: Extract<SelectionDetails, { kind: 'church' }> = {
  kind: 'church',
  id: 1,
  type: 'rotunda',
  dims: defaultChurchDims('rotunda'),
  built: true,
  decorated: false,
  capacity: 44,
  coverage: 0.6,
  graves: { used: 0, total: 60 },
};

const foreign = (atHand: boolean, sent: ExpeditionCommand[]) => ({
  villageId: 'v',
  atHand,
  onCommand: (c: ExpeditionCommand): void => void sent.push(c),
});

const burn = (): HTMLButtonElement | null =>
  container.querySelector<HTMLButtonElement>('button[aria-label="Zapálit"]');

describe('cizí budova v panelu', () => {
  it('obydlí k dispozici – Zapálit pošle set-fire; mimo atHand tlačítko není', () => {
    const sent: ExpeditionCommand[] = [];
    act(() => root.render(<DwellingBody details={dwelling()} foreign={foreign(true, sent)} />));
    expect(burn()?.textContent).toBe('');
    act(() => burn()!.click());
    expect(sent).toEqual([
      { kind: 'set-fire', villageId: 'v', building: { kind: 'dwelling', dwellingId: 5 } },
    ]);
    act(() => root.render(<DwellingBody details={dwelling()} foreign={foreign(false, sent)} />));
    expect(burn()).toBeNull();
  });

  it('kostel k dispozici – Zapálit pošle set-fire na kostel; bez foreign tlačítko není', () => {
    const sent: ExpeditionCommand[] = [];
    act(() => root.render(<ChurchBody details={church} foreign={foreign(true, sent)} />));
    act(() => burn()!.click());
    expect(sent).toEqual([
      { kind: 'set-fire', villageId: 'v', building: { kind: 'church', churchId: 1 } },
    ]);
    act(() => root.render(<ChurchBody details={church} />));
    expect(burn()).toBeNull();
  });

  it('vlastní ozbrojení uvnitř domu – Vyjít (i bez zajatců)', () => {
    const onExitHouse = vi.fn();
    act(() =>
      root.render(<DwellingBody details={dwelling({ inside: 2 })} onExitHouse={onExitHouse} />),
    );
    const exit = container.querySelector<HTMLButtonElement>('[data-testid="house-exit"]')!;
    act(() => exit.click());
    expect(onExitHouse).toHaveBeenCalledWith(5, expect.objectContaining({ x: expect.any(Number) }));
  });
});

describe('vybraná cizí budova (plán Dobývání budov – Úloha 11)', () => {
  it('k dispozici – počet lidí uvnitř a Zapálit; mimo atHand jen počet', () => {
    const sent: ExpeditionCommand[] = [];
    act(() =>
      root.render(
        <ForeignBuildingPanel
          foreign={foreign(true, sent)}
          building={{ kind: 'church', churchId: 3 }}
          inside={2}
        />,
      ),
    );
    expect(container.querySelector('[data-testid="selection-foreign-inside"]')?.textContent).toBe(
      '2',
    );
    act(() => burn()!.click());
    expect(sent).toEqual([
      { kind: 'set-fire', villageId: 'v', building: { kind: 'church', churchId: 3 } },
    ]);
    act(() =>
      root.render(
        <ForeignBuildingPanel
          foreign={foreign(false, sent)}
          building={{ kind: 'dwelling', dwellingId: 5 }}
          inside={0}
        />,
      ),
    );
    expect(burn()).toBeNull();
    expect(container.querySelector('[data-testid="selection-foreign-inside"]')).toBeNull();
  });
});
