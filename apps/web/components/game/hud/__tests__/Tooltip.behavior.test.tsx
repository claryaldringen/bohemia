// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Tooltip, tooltipStyle } from '../Tooltip';

// Popisek se kreslí jako `position: fixed`, takže ho neořízne `overflow: hidden` předka
// (okraj knihy) – poloha vychází z obdélníku kotvy při najetí.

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

const rect = { left: 100, right: 140, top: 50, bottom: 70, width: 40, height: 20 } as DOMRect;

describe('Tooltip', () => {
  it('bublina v kontejneru s overflow: hidden je fixní, tedy mimo ořez', async () => {
    await act(async () => {
      root.render(
        <div style={{ overflow: 'hidden' }}>
          <Tooltip content="Obilí">
            <button type="button">x</button>
          </Tooltip>
        </div>,
      );
    });
    const tip = host.querySelector('[role="tooltip"]') as HTMLElement;
    expect(tip.className.split(' ')).toContain('fixed');
    expect(tip.className.split(' ')).not.toContain('absolute');
  });

  it('při najetí si bublina vezme polohu podle kotvy', async () => {
    await act(async () => {
      root.render(
        <Tooltip content="Obilí" placement="above">
          <button type="button">x</button>
        </Tooltip>,
      );
    });
    const anchor = host.querySelector('.tooltip-host') as HTMLElement;
    anchor.getBoundingClientRect = (): DOMRect => rect;
    await act(async () => {
      anchor.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      anchor.dispatchEvent(new MouseEvent('mouseenter'));
      host.querySelector('button')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    const tip = host.querySelector('[role="tooltip"]') as HTMLElement;
    expect(tip.style.left).toBe('120px');
    expect(tip.style.top).toBe('44px');
  });

  it('tooltipStyle: všechna umístění', () => {
    expect(tooltipStyle('below', rect)).toMatchObject({ left: 120, top: 76 });
    expect(tooltipStyle('below-right', rect)).toMatchObject({ left: 100, top: 76 });
    expect(tooltipStyle('below-left', rect)).toMatchObject({ left: 140, top: 76 });
    expect(tooltipStyle('above-left', rect)).toMatchObject({ left: 140, top: 44 });
    expect(tooltipStyle('left', rect)).toMatchObject({ left: 92, top: 60 });
  });
});
