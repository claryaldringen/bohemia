// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SummonsDialogView } from '@/lib/summons';
import { LevyDialog } from '../LevyDialog';

// Slib míru a žádost o pomoc v dialogu Odvody (plán 2026-12-11-peace-pledge – Úloha 6).

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

const PLEDGE = { dialogId: 'p-1', attackerName: 'Bořivoj', defenderName: 'Ctibor' };
const HELP: SummonsDialogView = {
  dialogId: 'h-1',
  lordName: 'Ctibor',
  targetName: 'Lhota',
  men: 0,
  days: 30,
  help: true,
  candidates: [{ villageId: 'v-1', personId: 7, name: 'Vojta', age: 30, strength: 5 }],
  picked: [],
};

describe('slib míru v dialogu', () => {
  it('ukáže jména rodů a tři volby bez výchozí; odpověď pošle verdikt', async () => {
    const onAnswerPledge = vi.fn(async () => ({ ok: true as const }));
    act(() =>
      root.render(
        <LevyDialog
          dialogs={[]}
          pledges={[PLEDGE]}
          onAnswerPledge={onAnswerPledge}
          onAnswer={async () => ({ error: 'x' })}
          onClose={() => {}}
        />,
      ),
    );
    expect(el('pledge-row').textContent).toContain('Bořivoj');
    expect(el('pledge-row').textContent).toContain('Ctibor');
    expect(el('pledge-attacker').getAttribute('aria-label')).toBe('Vypovědět Bořivojovi');
    expect(el('pledge-defender').getAttribute('aria-label')).toBe('Vypovědět Ctiborovi');
    expect(el('pledge-none').getAttribute('aria-label')).toBe('Nechat být');
    expect(onAnswerPledge).not.toHaveBeenCalled();
    await act(async () => el('pledge-attacker').click());
    expect(onAnswerPledge).toHaveBeenCalledWith({ dialogId: 'p-1', verdict: 'attacker' });
    expect(el('pledge-done')).toBeTruthy();
  });

  it('chybu odpovědi ukáže a volby ponechá', async () => {
    act(() =>
      root.render(
        <LevyDialog
          dialogs={[]}
          pledges={[PLEDGE]}
          onAnswerPledge={async () => ({ error: 'Už jsi rozhodl.' })}
          onAnswer={async () => ({ error: 'x' })}
          onClose={() => {}}
        />,
      ),
    );
    await act(async () => el('pledge-none').click());
    expect(el('pledge-row').textContent).toContain('Už jsi rozhodl.');
    expect(el('pledge-none')).toBeTruthy();
  });
});

describe('žádost o pomoc v dialogu', () => {
  const render = (
    onAnswerHelp = vi.fn(async () => ({ ok: true as const, sent: 1, arrivesDay: 5 })),
    onDeclineHelp = vi.fn(async () => ({ ok: true as const })),
  ) => {
    act(() =>
      root.render(
        <LevyDialog
          dialogs={[]}
          summons={[HELP]}
          onAnswerHelp={onAnswerHelp}
          onDeclineHelp={onDeclineHelp}
          onAnswer={async () => ({ error: 'x' })}
          onClose={() => {}}
        />,
      ),
    );
    return { onAnswerHelp, onDeclineHelp };
  };

  it('Pošlu muže pošle vybrané muže, bez tlačítka Povedu je sám a bez vzkazu', async () => {
    const { onAnswerHelp } = render();
    expect(host.querySelector('[data-testid="summons-lead"]')).toBeNull();
    expect(host.querySelector('textarea')).toBeNull();
    act(() => el<HTMLInputElement>('summons-man').click());
    await act(async () => el('summons-send').click());
    expect(onAnswerHelp).toHaveBeenCalledWith(
      expect.objectContaining({ dialogId: 'h-1', men: [{ villageId: 'v-1', personId: 7 }] }),
    );
  });

  it('Nepošlu žádost odmítne', async () => {
    const { onDeclineHelp, onAnswerHelp } = render();
    await act(async () => el('help-decline').click());
    expect(onDeclineHelp).toHaveBeenCalledWith({ dialogId: 'h-1' });
    expect(onAnswerHelp).not.toHaveBeenCalled();
    expect(el('help-declined')).toBeTruthy();
  });
});

describe('svolání na maximum v dialogu (groups.md – 12j)', () => {
  it('pán chce všechny – místo domluveného počtu „vše“, předvybraní jsou všichni', () => {
    const summons: SummonsDialogView = {
      dialogId: 's-1',
      lordName: 'Bořivoj',
      targetName: 'Lhota',
      men: 2,
      max: true,
      riders: true,
      days: 20,
      stewardDay: 40,
      candidates: [
        { villageId: 'v-1', personId: 7, name: 'Vojta', age: 30, strength: 5, rider: true },
        { villageId: 'v-1', personId: 8, name: 'Bolek', age: 25, strength: 4, rider: true },
      ],
      picked: ['v-1:7', 'v-1:8'],
    };
    act(() =>
      root.render(
        <LevyDialog
          dialogs={[]}
          summons={[summons]}
          onAnswerSummons={async () => ({ error: 'x' })}
          onAnswer={async () => ({ error: 'x' })}
          onClose={() => {}}
        />,
      ),
    );
    const count = el('summons-count');
    expect(count.dataset.max).toBe('true');
    expect(count.textContent).toBe('2/vše');
  });
});
