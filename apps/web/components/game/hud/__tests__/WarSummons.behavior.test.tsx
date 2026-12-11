// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HouseView } from '@/lib/house-view';
import type { SummonsPanelView } from '@/lib/summons';
import { SummonList, type SummonsChoice } from '../WarSummons';

// Svolání u pána (groups.md – 12j, 12l a bod 29): počet nebo maximum po vazalovi, odhad v jezdcích,
// na koho se čeká a muži ze služby ve vsi.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const node = (vassalageId: string, lordName: string, service?: { men: number; days: number }) => ({
  depth: 1,
  vassalageId,
  house: { lordName },
  terms: service ? { service } : {},
  shield: { low: 6, high: 8 },
});

const VIEW = {
  tree: [node('v1', 'Ctibor', { men: 2, days: 20 }), node('v2', 'Radim')],
} as unknown as HouseView;

const PANEL: SummonsPanelView = {
  riders: true,
  waits: [
    {
      vassalageId: 'v1',
      waits: [
        { villageId: 'dub', name: 'Dub', stage: 'road', men: 2, arrivesDay: 40 },
        { villageId: 'bor', name: 'Bor', stage: 'messenger' },
      ],
    },
  ],
  serviceGuests: { men: 3, untilDay: 60 },
};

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

const q = <T extends HTMLElement>(testId: string, scope: ParentNode = host): T[] => [
  ...scope.querySelectorAll<T>(`[data-testid="${testId}"]`),
];

async function render(
  onSummon: (
    w: string,
    ids: string[],
    men?: Record<string, SummonsChoice>,
  ) => Promise<{ ok: true }>,
  onLead = vi.fn(() => Promise.resolve({ ok: true as const })),
): Promise<void> {
  await act(async () =>
    root.render(
      <SummonList
        view={VIEW}
        warId="w1"
        onSummon={onSummon}
        load={() => Promise.resolve(PANEL)}
        onLeadServiceMen={onLead}
      />,
    ),
  );
}

describe('SummonList – svolání u pána', () => {
  it('štít do roku 1350 v jezdcích s rozpětím, výchozí domluvený počet; ∞ pošle maximum', async () => {
    const onSummon = vi.fn(() => Promise.resolve({ ok: true as const }));
    await render(onSummon);
    const [shield] = q('war-vassal-shield');
    expect(shield!.dataset.riders).toBe('true');
    expect(shield!.textContent).toBe('6–8');
    expect(shield!.querySelector('img')!.getAttribute('src')).toBe('/icons/resources/horse.png');
    const [count, noService] = q<HTMLInputElement>('war-summon-count');
    expect(count!.value).toBe('2');
    // vazal bez domluvené služby – volba i roh zašedlé
    expect(noService!.disabled).toBe(true);
    expect(q<HTMLButtonElement>('war-summon-vassal')[1]!.disabled).toBe(true);

    const toggle = q<HTMLButtonElement>('war-summon-max')[0]!;
    expect(toggle.textContent).toBe('∞');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    // při maximu pole počtu u vazala není (∞ jen jednou)
    const [first] = q('war-summon-row');
    expect(q('war-summon-count', first!)).toEqual([]);
    await act(async () => q('war-summon-vassal')[0]!.click());
    expect(onSummon).toHaveBeenCalledWith('w1', ['v1'], { v1: 'max' });
  });

  it('zvolený počet se pošle po vazalovi', async () => {
    const onSummon = vi.fn(() => Promise.resolve({ ok: true as const }));
    await render(onSummon);
    const input = q<HTMLInputElement>('war-summon-count')[0]!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, '5');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => q('war-summon-vassal')[0]!.click());
    expect(onSummon).toHaveBeenCalledWith('w1', ['v1'], { v1: 5 });
  });

  it('pod svolaným vazalem sídla, na která se čeká; nesvolaný vazal je nemá', async () => {
    await render(() => Promise.resolve({ ok: true }));
    const rows = q('war-summon-row');
    const waits = q('war-summon-wait', rows[0]!);
    expect(waits.map((w) => [w.dataset.stage, w.textContent])).toEqual([
      ['road', 'Dub2'],
      ['messenger', 'Bor'],
    ]);
    expect(q('war-summon-waits', rows[1]!)).toEqual([]);
  });

  it('muži ze služby ve vsi – počet, konec služby a vzít do výpravy', async () => {
    const onLead = vi.fn(() => Promise.resolve({ ok: true as const }));
    await render(() => Promise.resolve({ ok: true }), onLead);
    expect(q('war-service-guests-men')[0]!.textContent).toBe('3');
    expect(q('war-service-guests-until')[0]!.textContent).not.toBe('');
    await act(async () => q('war-service-lead')[0]!.click());
    expect(onLead).toHaveBeenCalledTimes(1);
  });
});
