// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { premiumIntroNotice } from '@/lib/premium-view';
import { NOTICE_MS, NoticeLines, type NoticeLine } from '../NoticeLines';

// Představení prémiové krajiny při prvním vstupu do hry (premium-landscapes.md – Co hráč vidí):
// mizející řádek s ikonou typu – jediné místo se slovy.

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe('hláška při prvním vstupu do hry', () => {
  it('řádek s ikonou typu a jednou větou, po NOTICE_MS zmizí', () => {
    const intro = premiumIntroNotice('confluence', false);
    expect(intro).not.toBeNull();
    let notices: NoticeLine[] = [{ ...intro!, id: 1 }];
    const draw = (): void =>
      root.render(
        <NoticeLines
          notices={notices}
          status={null}
          onExpire={(id) => {
            notices = notices.filter((n) => n.id !== id);
            draw();
          }}
        />,
      );
    act(draw);
    const line = host.querySelector('[data-testid="village-notice"]');
    expect(line?.getAttribute('data-kind')).toBe('premium-intro');
    expect(line?.textContent).toBe(
      'Krajina rodu: Soutok dvou toků – dvě údolí s loukami, ostrožna.',
    );
    expect(host.querySelector('[data-testid="village-notice-icon"]')).toBeNull();
    act(() => vi.advanceTimersByTime(NOTICE_MS));
    expect(host.querySelector('[data-testid="village-notice"]')).toBeNull();
  });

  it('ves už založená – žádná hláška', () => {
    expect(premiumIntroNotice('confluence', true)).toBeNull();
  });
});

// Upozornění mimo ves (journey.md – Scéna cizí mapy, web-ui.md – Řádky upozornění): řádky jsou i na
// cizí mapě; panely vsi tam nejsou, a tak klik napřed vrátí scénu domů (`away`, jako ⌂) a pak otevře,
// kam upozornění vede (návrh Clauda).
describe('upozornění mimo ves', () => {
  const click = (testId: string): void => {
    const target = host.querySelector(`[data-testid="${testId}"]`);
    const button = target?.tagName === 'BUTTON' ? target : target?.querySelector('button');
    expect(button).toBeTruthy();
    act(() => (button as HTMLButtonElement).click());
  };

  it('klik na řádek napřed vrátí scénu domů, pak otevře panel', () => {
    const calls: string[] = [];
    act(() =>
      root.render(
        <NoticeLines
          notices={[
            {
              id: -7,
              kind: 'party-attacked',
              tone: 'warn',
              text: 'Bořivoj napadl naše lidi!',
              onOpen: () => calls.push('open'),
            },
          ]}
          status={null}
          away={() => calls.push('home')}
          onExpire={() => undefined}
        />,
      ),
    );
    click('village-notice');
    expect(calls).toEqual(['home', 'open']);
  });

  it('trvalé upozornění mimo ves také napřed vrátí scénu domů', () => {
    const calls: string[] = [];
    act(() =>
      root.render(
        <NoticeLines
          notices={[]}
          status={null}
          pinned={{
            kind: 'line-name',
            text: 'Syn vojvody čeká na jméno',
            count: 1,
            onOpen: () => calls.push('open'),
          }}
          away={() => calls.push('home')}
          onExpire={() => undefined}
        />,
      ),
    );
    click('pinned-notice');
    expect(calls).toEqual(['home', 'open']);
  });

  it('řádek bez cíle zůstane textem i mimo ves; ve vsi klik jen otevře', () => {
    const calls: string[] = [];
    act(() =>
      root.render(
        <NoticeLines
          notices={[
            { id: 1, kind: 'error', tone: 'error', text: 'Akce selhala.' },
            {
              id: -8,
              kind: 'war-declared',
              tone: 'warn',
              text: 'Válka',
              onOpen: () => calls.push('open'),
            },
          ]}
          status={null}
          onExpire={() => undefined}
        />,
      ),
    );
    const [plain, war] = host.querySelectorAll('[data-testid="village-notice"]');
    expect(plain?.querySelector('button')).toBeNull();
    act(() => war!.querySelector('button')!.click());
    expect(calls).toEqual(['open']);
  });
});
