// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LevyDialogView } from '@bohemia/game';
import { emptyBundle, withBundleValue } from '@/lib/terms-view';
import { LevyDialog, coinCover, redistribute, splitTotal } from '../LevyDialog';

// Dialog Odvody: posuvník mění číslo a přerozdělí ves, součet hlídaný, Odeslat pošle lines i split.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const grain = (n: number) => withBundleValue(emptyBundle(), 'grainKg', n);
const DIALOG: LevyDialogView = {
  dialogId: 'd-1',
  kind: 'levy',
  vassalageId: 'va-1',
  lordHouseId: 'h-l',
  lordName: 'Boleslav',
  years: 1,
  agreed: grain(150),
  villages: [
    { villageId: 'v-a', name: 'Dub', suggested: grain(100), corveeHands: 4 },
    { villageId: 'v-b', name: 'Lípa', suggested: grain(50), corveeHands: 0 },
  ],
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

const el = <T extends HTMLElement>(testId: string): T => {
  const found = host.querySelector<T>(`[data-testid="${testId}"]`);
  if (!found) throw new Error(`chybí ${testId}`);
  return found;
};
/** React sleduje hodnotu přes nativní setter – bez něj by `change` nic nezměnil. */
const setValue = (input: HTMLInputElement, value: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

type Answer = (
  input: AnswerInput,
) => Promise<{ ok: true; arrivesDay: number | null } | { error: string }>;
type AnswerInput = Parameters<Parameters<typeof LevyDialog>[0]['onAnswer']>[0];

const render = (
  onAnswer: Answer = async () => ({ ok: true, arrivesDay: 40 }),
  dialog: LevyDialogView = DIALOG,
) => {
  const spy = vi.fn(onAnswer);
  act(() => root.render(<LevyDialog dialogs={[dialog]} onAnswer={spy} onClose={() => {}} />));
  return spy;
};

describe('LevyDialog', () => {
  it('předvyplní domluvené číslo podle návrhu a posuvník přerozdělí vsi se zachovaným součtem', () => {
    render();
    expect(el('levy-d-1-total-grainKg').textContent).toContain('150');
    setValue(el<HTMLInputElement>('levy-d-1-slider-grainKg'), '90');
    expect(el('levy-d-1-total-grainKg').textContent).toContain('90');
    const a = Number(el<HTMLInputElement>('levy-d-1-grainKg-v-a').value);
    const b = Number(el<HTMLInputElement>('levy-d-1-grainKg-v-b').value);
    expect(a + b).toBe(90);
    expect(a).toBe(60);
  });

  it('úprava vsi změní součet u posuvníku', () => {
    render();
    setValue(el<HTMLInputElement>('levy-d-1-grainKg-v-b'), '10');
    expect(el('levy-d-1-total-grainKg').textContent).toContain('110');
  });

  it('Odeslat pošle řádky a rozdělení se stejným součtem, vzkaz a ukáže den příjezdu', async () => {
    const onAnswer = render();
    setValue(el<HTMLInputElement>('levy-d-1-slider-grainKg'), '100');
    const message = el<HTMLTextAreaElement>('levy-d-1-message');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    act(() => {
      setter.call(message, 'Špatná úroda');
      message.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => el('levy-d-1-send').click());
    expect(onAnswer).toHaveBeenCalledTimes(1);
    const call = onAnswer.mock.calls[0]![0];
    expect(call.dialogId).toBe('d-1');
    expect(call.lines).toEqual([{ good: 'grainKg', amount: 100 }]);
    expect(call.message).toBe('Špatná úroda');
    expect(call.split['v-a']!.grainKg + call.split['v-b']!.grainKg).toBe(100);
    expect(host.querySelector('[data-testid="levy-d-1-sent"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="levy-d-1-send"]')).toBeNull();
  });

  it('robota: řádek dní a u vsi lidé × nejvýš dní, ves bez lidí varuje; Odeslat pošle robotu', async () => {
    const labor = (n: number) => withBundleValue(emptyBundle(), 'laborDays', n);
    const onAnswer = render(undefined, {
      ...DIALOG,
      agreed: labor(70),
      villages: [
        { ...DIALOG.villages[0]!, suggested: labor(70) },
        { ...DIALOG.villages[1]!, suggested: labor(0) },
      ],
    });
    expect(el('levy-d-1-total-laborDays').textContent).toContain('70');
    // 70 člověkodní po nejvýš 30 dnech = 3 lidé (24, 23, 23 dní)
    expect(el('levy-d-1-corvee-v-a').textContent).toBe('3 × 24');
    expect(host.querySelector('[data-testid="levy-d-1-corvee-v-b"]')).toBeNull();
    setValue(el<HTMLInputElement>('levy-d-1-laborDays-v-b'), '10');
    expect(el('levy-d-1-corvee-v-b').getAttribute('aria-label')).toContain('nemá tolik lidí');
    await act(async () => el('levy-d-1-send').click());
    const call = onAnswer.mock.calls[0]![0];
    expect(call.lines).toEqual([{ good: 'laborDays', amount: 80 }]);
    expect(call.split['v-a']!.laborDays).toBe(70);
  });

  it('chybu serveru ukáže a dialog nechá otevřený', async () => {
    render(async () => ({ error: 'Nemáš dost obilí.' }));
    await act(async () => el('levy-d-1-send').click());
    expect(el('levy-d-1-error').textContent).toBe('Nemáš dost obilí.');
    expect(host.querySelector('[data-testid="levy-d-1-send"]')).not.toBeNull();
  });
});

describe('napřed mince (vassalage.md – Makrokomodity, Napřed mince)', () => {
  // ves zaplatí 120 kg obilí 40 mincemi (⅓ mince za kg), zbytek 30 kg obilím
  const coinsAndGrain = withBundleValue(grain(30), 'coins', 40);
  const COINS: LevyDialogView = {
    ...DIALOG,
    villages: [
      {
        villageId: 'v-a',
        name: 'Dub',
        suggested: coinsAndGrain,
        corveeHands: 0,
        coinPrices: { grainKg: 1 / 3 },
      },
    ],
  };

  it('ukáže řádek mincí, i když mince domluvené nejsou, a u obilí díl zaplacený mincemi', () => {
    render(undefined, COINS);
    expect(el('levy-d-1-total-coins').textContent).toContain('40');
    expect(el('levy-d-1-total-grainKg').textContent).toContain('30');
    expect(el('levy-d-1-coins-grainKg').textContent).toContain('+120');
    expect(el('levy-d-1-coins-grainKg').getAttribute('aria-label')).toBe(
      'Mincemi: 120 kg za 40 mincí',
    );
    // míň mincí – mince zaplatí míň obilí
    setValue(el<HTMLInputElement>('levy-d-1-slider-coins'), '10');
    expect(el('levy-d-1-coins-grainKg').textContent).toContain('+30');
  });

  it('coinCover počítá jako server; bez cen (obchod) mince zboží neplatí', () => {
    expect(coinCover(COINS, { 'v-a': coinsAndGrain })).toEqual({
      grainKg: { coins: 40, units: 120 },
    });
    const trade: LevyDialogView = {
      ...COINS,
      kind: 'trade-send',
      villages: [{ villageId: 'v-a', name: 'Dub', suggested: coinsAndGrain, corveeHands: 0 }],
    };
    expect(coinCover(trade, { 'v-a': coinsAndGrain })).toEqual({});
  });
});

describe('redistribute', () => {
  it('celá čísla, součet vždy sedí, nulové díly padnou na návrh', () => {
    const suggested = { a: grain(1), b: grain(1), c: grain(1) };
    const zero = { a: grain(0), b: grain(0), c: grain(0) };
    const out = redistribute(zero, suggested, 'grainKg', 10);
    expect(splitTotal(out, 'grainKg')).toBe(10);
    for (const bundle of Object.values(out)) {
      expect(Number.isInteger(bundle.grainKg)).toBe(true);
    }
  });
});
