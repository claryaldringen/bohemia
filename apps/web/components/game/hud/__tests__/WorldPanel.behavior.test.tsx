// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorldPanel } from '../WorldPanel';

// Panel Svět (world-description.md): úseky s tučným nadpisem, načítání, chyba, Esc zavře.

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(props: Partial<Parameters<typeof WorldPanel>[0]>): ReturnType<typeof vi.fn> {
  const onClose = vi.fn();
  act(() => root.render(<WorldPanel sections={null} error={null} onClose={onClose} {...props} />));
  return onClose;
}

const q = (id: string): NodeListOf<Element> => document.querySelectorAll(`[data-testid="${id}"]`);

describe('WorldPanel', () => {
  it('úseky: tučný nadpis a věty', () => {
    render({
      sections: [
        { heading: 'Na sever:', text: 'Den cesty odtud po stezce leží ves Hrušov.' },
        { heading: 'Na jih:', text: 'Nikdo z nás tam nebyl.' },
      ],
    });
    expect(document.querySelector('[data-testid="world-panel"]')).not.toBeNull();
    expect([...q('world-heading')].map((e) => e.textContent)).toEqual(['Na sever:', 'Na jih:']);
    expect(q('world-heading')[0]?.tagName).toBe('STRONG');
    expect(q('world-text')[1]?.textContent).toBe('Nikdo z nás tam nebyl.');
  });

  it('načítání: bez úseků jen tři tečky', () => {
    render({ sections: null });
    expect(q('world-sections')).toHaveLength(0);
    expect(document.querySelector('[aria-busy]')).not.toBeNull();
  });

  it('chyba: text chyby a žádné načítání', () => {
    render({ error: 'Kolem je jen odříznutá krajina.' });
    expect(q('world-error')[0]?.textContent).toBe('Kolem je jen odříznutá krajina.');
    expect(document.querySelector('[aria-busy]')).toBeNull();
  });

  it('Esc panel zavře', () => {
    const onClose = render({ sections: [] });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
