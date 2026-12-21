// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactPanel } from '../ContactPanel';

// Záložka Kontakt (Martin 21. 12. 2026): zpráva provozovateli hry – pole, Odeslat, potvrzení.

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

type Send = (message: string) => Promise<{ ok: true } | { error: string }>;

function render(onSend: Send): void {
  act(() => root.render(<ContactPanel onSend={onSend} />));
}

const el = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);

function type(text: string): void {
  const field = el('contact-message') as HTMLTextAreaElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function send(): Promise<void> {
  await act(async () => {
    el('contact-send')!.click();
  });
}

describe('ContactPanel', () => {
  it('odešle zprávu, pole zmizí a zůstane potvrzení', async () => {
    const onSend = vi.fn<Send>(async () => ({ ok: true }));
    render(onSend);
    expect(el('contact-sent')).toBeNull();
    type('Dobrý den, mám nápad.');
    await send();
    expect(onSend).toHaveBeenCalledExactlyOnceWith('Dobrý den, mám nápad.');
    expect(el('contact-sent')?.textContent).toBe('Zpráva odeslána.');
    expect(el('contact-message')).toBeNull();
    expect(el('contact-send')).toBeNull();
    expect(el('contact-error')).toBeNull();
  });

  it('prázdnou zprávu (ani jen mezery) neodešle a řekne proč', async () => {
    const onSend = vi.fn<Send>(async () => ({ ok: true }));
    render(onSend);
    await send();
    expect(el('contact-error')?.textContent).toBe('Napiš zprávu.');
    type('  \n ');
    await send();
    expect(onSend).not.toHaveBeenCalled();
    expect(el('contact-error')?.textContent).toBe('Napiš zprávu.');
    expect(el('contact-sent')).toBeNull();
    // psaní chybu schová
    type('ahoj');
    expect(el('contact-error')).toBeNull();
  });

  it('chybu serveru ukáže u formuláře, text zůstane a jde poslat znovu', async () => {
    const onSend = vi
      .fn<Send>()
      .mockResolvedValueOnce({ error: 'Dnes už jsi poslal dost zpráv – zkus to zítra.' })
      .mockResolvedValueOnce({ ok: true });
    render(onSend);
    type('Zpráva');
    await send();
    expect(el('contact-error')?.textContent).toBe('Dnes už jsi poslal dost zpráv – zkus to zítra.');
    expect((el('contact-message') as HTMLTextAreaElement).value).toBe('Zpráva');
    expect(el('contact-sent')).toBeNull();
    await send();
    expect(el('contact-error')).toBeNull();
    expect(el('contact-sent')).not.toBeNull();
  });

  it('během odesílání je tlačítko vypnuté – dvojklik pošle zprávu jednou', async () => {
    let finish: (result: { ok: true }) => void = () => undefined;
    const onSend = vi.fn<Send>(() => new Promise((resolve) => (finish = resolve)));
    render(onSend);
    type('Zpráva');
    await send();
    expect((el('contact-send') as HTMLButtonElement).disabled).toBe(true);
    await send();
    expect(onSend).toHaveBeenCalledTimes(1);
    await act(async () => finish({ ok: true }));
    expect(el('contact-sent')).not.toBeNull();
  });
});
